from urllib.parse import parse_qs, urlparse

from app.config import settings
from app.models import Beer, BeerReview, now_ms


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _state_from(url: str) -> str:
    return parse_qs(urlparse(url).query)["state"][0]


def _login(client, platform: str = "web") -> dict:
    start = client.post("/auth/vk/start", json={"platform": platform})
    assert start.status_code == 200
    authorize_url = start.json()["authorizeUrl"]
    # В MOCK_VK сервер сразу отправляет на свой callback, минуя VK
    assert authorize_url.startswith(settings.vk_redirect_uri)
    state = _state_from(authorize_url)

    callback = client.get(
        "/auth/vk/callback",
        params={"code": "mock-code", "state": state, "device_id": "device-1"},
        follow_redirects=False,
    )
    assert callback.status_code == 302
    location = callback.headers["location"]
    assert "ticket=" in location

    ticket = location.split("ticket=")[1].split("&")[0]
    response = client.post("/auth/vk/ticket", json={"ticket": ticket})
    assert response.status_code == 200
    return response.json()


def _checkin_payload(checkin_id: str = "c1", **overrides) -> dict:
    payload = {
        "id": checkin_id,
        "beerName": "Hazy IPA",
        "volumeMl": 500,
        "abv": 6.5,
        "rating": 4.5,
        "glassType": "pint",
        "beerType": "ipa",
        "tasteTags": ["Цитрус"],
        "timestamp": now_ms(),
    }
    payload.update(overrides)
    return payload


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_age_gate_helpers():
    from datetime import date

    from app.age import calculate_age, is_adult, parse_birthday

    assert parse_birthday("01.01.2000") == date(2000, 1, 1)
    assert parse_birthday("2000-01-01") is None
    assert calculate_age(date(2000, 5, 10), date(2026, 5, 9)) == 25
    assert is_adult(date(2008, 1, 1), date(2026, 1, 1)) is True
    assert is_adult(date(2010, 1, 1), date(2026, 1, 1)) is False


def test_login_returns_user_and_profile(client):
    tokens = _login(client)

    assert tokens["accessToken"]
    assert tokens["refreshToken"]
    assert tokens["user"]["profile"]["preferredGlass"] == "tulip"

    me = client.get("/me", headers=_auth(tokens["accessToken"]))
    assert me.status_code == 200
    assert me.json()["birthday"] == settings.mock_vk_birthday


def test_me_requires_token(client):
    assert client.get("/me").status_code == 401


def test_start_builds_vk_url_in_real_mode(client, monkeypatch):
    monkeypatch.setattr(settings, "mock_vk", False)

    start = client.post("/auth/vk/start", json={"platform": "web"})
    assert start.status_code == 200

    authorize_url = start.json()["authorizeUrl"]
    assert authorize_url.startswith(settings.vk_authorize_url)

    query = parse_qs(urlparse(authorize_url).query)
    assert query["response_type"] == ["code"]
    assert query["code_challenge_method"] == ["S256"]
    assert len(query["code_challenge"][0]) >= 43
    # Секрет PKCE остаётся на сервере
    assert "code_verifier" not in query


def test_age_restricted_user_is_rejected(client, monkeypatch):
    monkeypatch.setattr(settings, "mock_vk_birthday", "01.01.2015")

    start = client.post("/auth/vk/start", json={"platform": "web"})
    state = _state_from(start.json()["authorizeUrl"])
    callback = client.get(
        "/auth/vk/callback",
        params={"code": "mock", "state": state, "device_id": "d"},
        follow_redirects=False,
    )

    assert callback.status_code == 302
    assert "error=age_restricted" in callback.headers["location"]


def test_expired_or_unknown_ticket_is_rejected(client):
    assert client.post("/auth/vk/ticket", json={"ticket": "nope-nope"}).status_code == 400


def test_checkin_crud(client):
    tokens = _login(client)
    headers = _auth(tokens["accessToken"])

    created = client.post("/checkins", json=_checkin_payload(), headers=headers)
    assert created.status_code == 201
    assert created.json()["beerName"] == "Hazy IPA"
    assert created.json()["updatedAt"] > 0

    listed = client.get("/checkins", headers=headers).json()
    assert [item["id"] for item in listed] == ["c1"]

    assert client.delete("/checkins/c1", headers=headers).status_code == 204
    tombstone = client.get("/checkins", headers=headers).json()[0]
    assert tombstone["deletedAt"] is not None


def test_checkin_upsert_is_idempotent(client):
    tokens = _login(client)
    headers = _auth(tokens["accessToken"])

    client.post("/checkins", json=_checkin_payload(), headers=headers)
    client.post("/checkins", json=_checkin_payload(rating=5), headers=headers)

    listed = client.get("/checkins", headers=headers).json()
    assert len(listed) == 1
    assert listed[0]["rating"] == 5


def test_sync_pushes_and_pulls(client):
    tokens = _login(client)
    headers = _auth(tokens["accessToken"])

    pushed = client.post(
        "/sync",
        json={"since": 0, "checkins": [_checkin_payload("a"), _checkin_payload("b")]},
        headers=headers,
    )
    assert pushed.status_code == 200
    body = pushed.json()
    assert {item["id"] for item in body["checkins"]} == {"a", "b"}

    # Повторная синхронизация не должна ничего терять; записи, изменённые
    # в ту же миллисекунду, могут прийти ещё раз — merge идемпотентен
    repeated = client.post(
        "/sync", json={"since": body["serverTime"], "checkins": []}, headers=headers
    ).json()
    assert {item["id"] for item in repeated["checkins"]} <= {"a", "b"}

    # Новый чекин появляется в следующей выдаче
    client.post("/checkins", json=_checkin_payload("c"), headers=headers)
    after = client.post(
        "/sync", json={"since": body["serverTime"], "checkins": []}, headers=headers
    ).json()
    assert "c" in {item["id"] for item in after["checkins"]}


def test_sync_tombstone_is_pulled(client):
    tokens = _login(client)
    headers = _auth(tokens["accessToken"])

    first = client.post(
        "/sync", json={"since": 0, "checkins": [_checkin_payload("a")]}, headers=headers
    ).json()

    removed = client.post(
        "/sync",
        json={
            "since": first["serverTime"],
            "checkins": [{**_checkin_payload("a"), "deletedAt": now_ms()}],
        },
        headers=headers,
    ).json()

    tombstone = next(item for item in removed["checkins"] if item["id"] == "a")
    assert tombstone["deletedAt"] is not None


def test_profile_patch(client):
    tokens = _login(client)
    headers = _auth(tokens["accessToken"])

    response = client.patch(
        "/me/profile",
        json={"weightKg": 82, "preferredGlass": "mug", "gender": "female"},
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()["weightKg"] == 82
    assert response.json()["preferredGlass"] == "mug"

    me = client.get("/me", headers=headers).json()
    assert me["profile"]["weightKg"] == 82
    assert me["gender"] == "female"


def test_beer_lookup_by_barcode(client, session):
    session.add(
        Beer(
            id="beer-1",
            barcode="4600000000017",
            name="Hazy IPA",
            brewery="Craft Lab",
            style="IPA",
            abv=6.5,
            rating=4.2,
        )
    )
    session.commit()

    found = client.get("/beers", params={"barcode": "4600000000017"})
    assert found.status_code == 200
    assert found.json()["brewery"] == "Craft Lab"

    assert client.get("/beers", params={"barcode": "0000000000000"}).status_code == 404

    search = client.get("/beers/search", params={"q": "hazy"}).json()
    assert [item["id"] for item in search] == ["beer-1"]


def test_reviews_feed(client, session):
    session.add(Beer(id="beer-1", name="Hazy IPA", barcode="4600000000017"))
    session.add(
        BeerReview(
            id="review-1",
            beer_id="beer-1",
            source="pivo.by",
            author="Редакция",
            rating=4.5,
            text="Плотный цитрус и мягкая горечь.",
            published_at=now_ms(),
            source_url="https://pivo.by/articles/reviews/example",
        )
    )
    session.commit()

    reviews = client.get("/reviews").json()
    assert [item["id"] for item in reviews] == ["review-1"]
