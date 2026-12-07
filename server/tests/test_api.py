from urllib.parse import parse_qs, urlparse

import pytest

from app import vk
from app.config import settings
from app.models import Beer, BeerReview, now_ms
from app.redirects import ReturnUrlError, resolve_return_url


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _state_from(url: str) -> str:
    return parse_qs(urlparse(url).query)["state"][0]


def _login(client, platform: str = "web") -> dict:
    start = client.post(
        "/auth/vk/start", json={"platform": platform, "mode": "demo"}
    )
    assert start.status_code == 200
    authorize_url = start.json()["authorizeUrl"]
    # В MOCK_VK сервер сразу отправляет на свой callback, минуя VK.
    # Хост берётся из запроса, чтобы телефон не уходил на localhost.
    expected = f"{str(client.base_url).rstrip('/')}/auth/vk/callback"
    assert authorize_url.startswith(expected)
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


def test_mock_start_uses_request_host(client):
    """Телефон должен получить callback на LAN-адрес, а не на localhost."""
    start = client.post(
        "/auth/vk/start",
        json={"platform": "native", "mode": "demo"},
        headers={"host": "192.168.1.65:8000"},
    )

    assert start.status_code == 200
    authorize_url = start.json()["authorizeUrl"]
    assert authorize_url.startswith(
        "http://192.168.1.65:8000/auth/vk/callback?"
    )


def test_start_builds_vk_url_in_real_mode(client, monkeypatch):
    monkeypatch.setattr(settings, "mock_vk", False)
    monkeypatch.setattr(settings, "vk_client_id", "test-client")

    start = client.post("/auth/vk/start", json={"platform": "web", "mode": "vk"})
    assert start.status_code == 200

    authorize_url = start.json()["authorizeUrl"]
    assert authorize_url.startswith(settings.vk_authorize_url)

    query = parse_qs(urlparse(authorize_url).query)
    assert query["response_type"] == ["code"]
    assert query["code_challenge_method"] == ["S256"]
    assert len(query["code_challenge"][0]) >= 43
    # Секрет PKCE остаётся на сервере
    assert "code_verifier" not in query


def test_real_start_requires_vk_client_id(client):
    """Настоящая кнопка не должна молча превращаться в демо-вход."""
    response = client.post("/auth/vk/start", json={"platform": "web", "mode": "vk"})

    assert response.status_code == 400
    assert "VK" in response.json()["detail"]


def test_demo_start_is_forbidden_when_mock_is_off(client, monkeypatch):
    monkeypatch.setattr(settings, "mock_vk", False)

    response = client.post(
        "/auth/vk/start", json={"platform": "web", "mode": "demo"}
    )

    assert response.status_code == 403


def test_real_session_never_falls_back_to_mock(client, monkeypatch):
    """Callback решает по режиму сессии, а не по глобальному MOCK_VK."""
    monkeypatch.setattr(settings, "vk_client_id", "test-client")

    async def fail_exchange(*_args, **_kwargs):
        raise vk.VkError("network disabled in tests")

    monkeypatch.setattr(vk, "exchange_code", fail_exchange)

    start = client.post("/auth/vk/start", json={"platform": "web", "mode": "vk"})
    state = _state_from(start.json()["authorizeUrl"])
    callback = client.get(
        "/auth/vk/callback",
        params={"code": "mock", "state": state, "device_id": "d"},
        follow_redirects=False,
    )

    assert callback.status_code == 302
    assert "error=vk_unavailable" in callback.headers["location"]


def test_demo_callback_after_mock_is_off_is_rejected(client, monkeypatch):
    start = client.post(
        "/auth/vk/start", json={"platform": "web", "mode": "demo"}
    )
    state = _state_from(start.json()["authorizeUrl"])

    monkeypatch.setattr(settings, "mock_vk", False)
    callback = client.get(
        "/auth/vk/callback",
        params={"code": "mock", "state": state, "device_id": "d"},
        follow_redirects=False,
    )

    assert callback.status_code == 302
    assert "error=demo_disabled" in callback.headers["location"]


def test_age_restricted_user_is_rejected(client, monkeypatch):
    monkeypatch.setattr(settings, "mock_vk_birthday", "01.01.2015")

    start = client.post(
        "/auth/vk/start", json={"platform": "web", "mode": "demo"}
    )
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


def _native_payload(**overrides) -> dict:
    payload = {
        "code": "auth-code-123",
        "codeVerifier": "v" * 43,
        "deviceId": "device-1",
        "state": "state-1",
    }
    payload.update(overrides)
    return payload


def test_native_login_requires_vk_client_id(client):
    response = client.post("/auth/vk/native", json=_native_payload())

    assert response.status_code == 400
    assert "VK" in response.json()["detail"]


def test_native_login_exchanges_code_and_returns_tokens(client, monkeypatch):
    monkeypatch.setattr(settings, "vk_client_id", "test-client")
    calls: dict = {}

    async def fake_exchange(
        code, code_verifier, device_id, redirect_uri=None, state=None
    ):
        calls.update(
            code=code,
            code_verifier=code_verifier,
            device_id=device_id,
            redirect_uri=redirect_uri,
            state=state,
        )
        return "vk-access-token"

    async def fake_fetch(access_token, device_id):
        calls.update(access_token=access_token, fetch_device_id=device_id)
        return vk.VkUser(
            vk_id="42",
            first_name="Иван",
            last_name="Петров",
            birthday="01.01.1990",
            gender="male",
            photo_url="",
        )

    monkeypatch.setattr(vk, "exchange_code", fake_exchange)
    monkeypatch.setattr(vk, "fetch_user", fake_fetch)

    response = client.post("/auth/vk/native", json=_native_payload())

    assert response.status_code == 200
    body = response.json()
    assert body["accessToken"]
    assert body["user"]["firstName"] == "Иван"
    # VK ждёт redirect URI нативного SDK, а не https-адрес веб-потока
    assert calls["redirect_uri"] == "vktest-client://vk.ru/blank.html"
    assert calls["device_id"] == "device-1"
    assert calls["access_token"] == "vk-access-token"


def test_native_login_rejects_underage_user(client, monkeypatch):
    monkeypatch.setattr(settings, "vk_client_id", "test-client")

    async def fake_exchange(*_args, **_kwargs):
        return "vk-access-token"

    async def fake_fetch(*_args, **_kwargs):
        return vk.VkUser(
            vk_id="7",
            first_name="",
            last_name="",
            birthday="01.01.2015",
            gender="male",
            photo_url="",
        )

    monkeypatch.setattr(vk, "exchange_code", fake_exchange)
    monkeypatch.setattr(vk, "fetch_user", fake_fetch)

    response = client.post("/auth/vk/native", json=_native_payload())

    assert response.status_code == 403
    assert response.json()["detail"] == "age_restricted"


def test_native_login_maps_vk_error(client, monkeypatch):
    monkeypatch.setattr(settings, "vk_client_id", "test-client")

    async def fail_exchange(*_args, **_kwargs):
        raise vk.VkError("VK is down")

    monkeypatch.setattr(vk, "exchange_code", fail_exchange)

    response = client.post("/auth/vk/native", json=_native_payload())

    assert response.status_code == 502
    assert response.json()["detail"] == "vk_unavailable"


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


def test_sync_resending_unchanged_history_keeps_updated_at(client):
    tokens = _login(client)
    headers = _auth(tokens["accessToken"])
    payload = [_checkin_payload("a"), _checkin_payload("b")]

    client.post("/sync", json={"since": 0, "checkins": payload}, headers=headers)
    before = {
        item["id"]: item["updatedAt"]
        for item in client.get("/checkins", headers=headers).json()
    }

    # Клиент отправляет историю целиком на каждый /sync. Неизменённые записи
    # не должны считаться изменёнными: иначе сервер возвращает всю историю,
    # а клиент после каждого чекина перерисовывает весь список.
    client.post("/sync", json={"since": 0, "checkins": payload}, headers=headers)
    after = {
        item["id"]: item["updatedAt"]
        for item in client.get("/checkins", headers=headers).json()
    }

    assert after == before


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
    # Название сорта приходит из каталога, чтобы клиент показал его без доп. запроса
    assert reviews[0]["beerName"] == "Hazy IPA"

    # Фильтр по источнику нужен экрану отзывов: у каждого сайта свой формат
    assert client.get("/reviews", params={"source": "pivo.by"}).json()
    assert client.get("/reviews", params={"source": "winestyle.ru"}).json() == []


def _seed_review_feed(session) -> None:
    session.add_all(
        [
            Beer(id="beer-1", name="Hazy IPA"),
            Beer(id="beer-2", name="Stout Night"),
            BeerReview(
                id="r1",
                beer_id="beer-1",
                source="winestyle.ru",
                author="Анна",
                rating=4.0,
                text="Плотный цитрус",
                published_at=3000,
                source_url="https://winestyle.ru/r1",
            ),
            BeerReview(
                id="r2",
                beer_id="beer-1",
                source="winestyle.ru",
                author="Борис",
                rating=5.0,
                text="Мягкая горечь",
                published_at=2000,
                source_url="https://winestyle.ru/r2",
            ),
            BeerReview(
                id="r3",
                beer_id="beer-2",
                source="winestyle.ru",
                author="Вера",
                rating=3.5,
                text="Шоколад и кофе",
                published_at=1000,
                source_url="https://winestyle.ru/r3",
            ),
            BeerReview(
                id="r4",
                beer_id=None,
                source="pivo.by",
                author="Редакция",
                text="Обзор рынка",
                source_url="https://pivo.by/r4",
            ),
        ]
    )
    session.commit()


def test_reviews_search_and_pagination(client, session):
    _seed_review_feed(session)

    first = client.get("/reviews", params={"limit": 2}).json()
    assert [item["id"] for item in first] == ["r1", "r2"]

    # Обзоры без даты идут последними, а не первыми
    second = client.get("/reviews", params={"limit": 2, "offset": 2}).json()
    assert [item["id"] for item in second] == ["r3", "r4"]

    assert [item["id"] for item in client.get("/reviews", params={"q": "цитрус"}).json()] == ["r1"]
    assert [item["id"] for item in client.get("/reviews", params={"q": "анна"}).json()] == ["r1"]
    # Поиск смотрит и на название сорта из каталога
    assert [item["id"] for item in client.get("/reviews", params={"q": "stout"}).json()] == ["r3"]


def test_reviews_stats_and_grouping(client, session):
    _seed_review_feed(session)

    stats = client.get("/reviews/stats").json()
    assert stats["total"] == 4
    assert stats["bySource"] == {"winestyle.ru": 3, "pivo.by": 1}

    groups = client.get("/reviews/beers").json()
    assert [group["beerName"] for group in groups] == ["Hazy IPA", "Stout Night"]

    hazy = groups[0]
    assert hazy["reviewCount"] == 2
    assert hazy["avgRating"] == 4.5

    # Журнальные обзоры без сорта в группы не попадают
    assert all(group["beerId"] for group in groups)

    filtered = client.get("/reviews/beers", params={"q": "stout"}).json()
    assert [group["beerId"] for group in filtered] == ["beer-2"]


def test_start_returns_to_expo_go_address(client):
    """Expo Go выбирает хост и порт в момент запуска — адрес присылает клиент."""
    return_url = "exp://192.168.1.50:8081/--/auth/vk"

    start = client.post(
        "/auth/vk/start",
        json={"platform": "native", "returnUrl": return_url, "mode": "demo"},
    )
    assert start.status_code == 200
    assert start.json()["redirectUrl"] == return_url

    state = _state_from(start.json()["authorizeUrl"])
    callback = client.get(
        "/auth/vk/callback",
        params={"code": "mock", "state": state, "device_id": "d"},
        follow_redirects=False,
    )
    assert callback.headers["location"].startswith(return_url + "?ticket=")


def test_start_returns_to_custom_web_port(client):
    return_url = "http://localhost:8099/auth/callback"

    start = client.post(
        "/auth/vk/start",
        json={"platform": "web", "returnUrl": return_url, "mode": "demo"},
    )
    assert start.status_code == 200
    assert start.json()["redirectUrl"] == return_url


def test_start_without_return_url_uses_settings(client):
    start = client.post(
        "/auth/vk/start", json={"platform": "web", "mode": "demo"}
    )

    assert start.json()["redirectUrl"] == settings.app_web_url


@pytest.mark.parametrize(
    "return_url",
    [
        "craftbuddy://auth/vk",
        "exp://10.0.0.2:8081/--/auth/vk",
        "exps://10.0.0.2:8081/--/auth/vk",
    ],
)
def test_native_return_url_is_allowed(return_url):
    assert resolve_return_url(return_url, "native") == return_url


@pytest.mark.parametrize(
    "return_url",
    [
        "http://localhost:8081/auth/callback",
        "http://127.0.0.1:19006/auth/callback",
        "https://aktyr.github.io/CraftBuddy/auth/callback",
    ],
)
def test_web_return_url_is_allowed(return_url):
    assert resolve_return_url(return_url, "web") == return_url


@pytest.mark.parametrize(
    ("return_url", "platform"),
    [
        # чужой адрес в вебе — открытый редирект
        ("https://evil.example/auth/callback", "web"),
        ("http://localhost:8081/login", "web"),
        # сервер сам дописывает ?ticket=, чужие параметры несовместимы
        ("http://localhost:8081/auth/callback?next=evil", "web"),
        ("craftbuddy://auth/vk?x=1", "native"),
        # нативные схемы в вебе и наоборот
        ("https://evil.example/auth/vk", "native"),
        ("craftbuddy://other/vk", "native"),
        ("craftbuddy://auth/login", "native"),
        ("exp://10.0.0.2:8081/auth/vk", "native"),
        ("http://10.0.0.2:8081/auth/callback", "web"),
    ],
)
def test_untrusted_return_url_is_rejected(return_url, platform):
    with pytest.raises(ReturnUrlError):
        resolve_return_url(return_url, platform)


def test_untrusted_return_url_is_rejected_by_api(client):
    response = client.post(
        "/auth/vk/start",
        json={"platform": "web", "returnUrl": "https://evil.example/auth/callback"},
    )

    assert response.status_code == 400


def test_upgrade_schema_adds_missing_column(tmp_path, monkeypatch):
    """Старая база не должна требовать удаления после появления новой колонки."""
    from sqlalchemy import create_engine, inspect, text

    from app import db as db_module

    old = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with old.begin() as connection:
        connection.execute(text("CREATE TABLE pkce_sessions (state VARCHAR(128) PRIMARY KEY)"))

    monkeypatch.setattr(db_module, "engine", old)
    db_module._upgrade_schema()

    columns = {column["name"] for column in inspect(old).get_columns("pkce_sessions")}
    assert {"return_url", "mode"} <= columns

    # Повторный запуск на уже обновлённой базе ничего не ломает
    db_module._upgrade_schema()
