from __future__ import annotations

import json

import httpx
import pytest

from app.parsers import supabase_ingest
from app.parsers.base import ParsedReview
from app.parsers.supabase_ingest import SupabaseReviewSink
from app.postgrest import auth_headers, project_host


def test_supabase_sink_inserts_then_skips_unchanged_review():
    beers: list[dict] = []
    reviews: dict[str, dict] = {}
    sent_requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent_requests.append(request)
        table = request.url.path.rsplit("/", 1)[-1]
        if request.method == "GET" and table == "beers":
            return httpx.Response(200, json=beers)
        if request.method == "GET" and table == "reviews":
            ids = request.url.params["id"][4:-1].split(",")
            return httpx.Response(
                200, json=[reviews[review_id] for review_id in ids if review_id in reviews]
            )
        if request.method == "POST" and table in {"beers", "reviews"}:
            rows = json.loads(request.content)
            target = beers if table == "beers" else None
            if target is not None:
                target.extend(rows)
            else:
                reviews.update((row["id"], row) for row in rows)
            return httpx.Response(201, json=rows)
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    client = httpx.Client(
        base_url="https://example.supabase.co/rest/v1/",
        transport=httpx.MockTransport(handler),
    )
    review = ParsedReview(
        source="winestyle.ru",
        author="Аноним",
        text="Хорошее пиво",
        source_url="https://example.test/beer",
        rating=4.5,
        published_at=1_700_000_000_000,
        beer_name="Тестовое пиво",
    )

    with SupabaseReviewSink(
        "https://example.supabase.co", "test-service-key", client=client
    ) as sink:
        assert sink.upsert([review]).created == 1
        assert sink.upsert([review]).unchanged == 1

    client.close()
    assert len(beers) == 1
    assert len(reviews) == 1
    assert all(
        request.headers.get("Prefer") == "resolution=merge-duplicates,return=minimal"
        for request in sent_requests
        if request.method == "POST"
    )


def test_supabase_sink_fills_missing_beer_fields_without_overwriting():
    beers = [
        {
            "id": "beer-1",
            "name": "Petrus Red",
            "source": "winestyle.ru",
            "brewery": "Старая пивоварня",
            "style": "",
            "abv": 5.0,
            "source_url": "",
            "image_url": "",
            "volume_ml": None,
        }
    ]
    patches: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        table = request.url.path.rsplit("/", 1)[-1]
        if request.method == "GET" and table == "beers":
            return httpx.Response(200, json=beers)
        if request.method == "GET" and table == "reviews":
            return httpx.Response(200, json=[])
        if request.method == "PATCH" and table == "beers":
            assert request.url.params["id"] == "eq.beer-1"
            payload = json.loads(request.content)
            patches.append(payload)
            beers[0].update(payload)
            return httpx.Response(204)
        if request.method == "POST" and table == "reviews":
            return httpx.Response(201, json=[])
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    client = httpx.Client(
        base_url="https://example.supabase.co/rest/v1/",
        transport=httpx.MockTransport(handler),
    )
    review = ParsedReview(
        source="winestyle.ru",
        author="Аноним",
        text="Отзыв",
        source_url="https://winestyle.ru/products/Petrus-Red.html",
        beer_name="Petrus Red",
        beer_url="https://winestyle.ru/products/Petrus-Red.html",
        brewery="De Brabandere",
        style="Эль, Фландрский Красный Эль",
        abv=8.5,
        volume_ml=330,
        image_url="https://winestyle.ru/image.webp",
    )

    with SupabaseReviewSink(
        "https://example.supabase.co", "test-service-key", client=client
    ) as sink:
        assert sink.upsert([review]).created == 1
    client.close()

    assert len(patches) == 1
    assert "id" not in patches[0]
    assert "name" not in patches[0]
    assert patches[0]["style"] == "Эль, Фландрский Красный Эль"
    assert patches[0]["volume_ml"] == 330
    assert patches[0]["source_url"] == "https://winestyle.ru/products/Petrus-Red.html"
    # Уже заполненные поля не затираются.
    assert beers[0]["brewery"] == "Старая пивоварня"
    assert beers[0]["abv"] == 5.0


def test_supabase_sink_skips_volume_column_before_migration():
    requests: list[httpx.Request] = []
    posted: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        table = request.url.path.rsplit("/", 1)[-1]
        if request.method == "GET" and table == "beers":
            if "volume_ml" in request.url.params.get("select", ""):
                return httpx.Response(
                    400, json={"message": "column beers.volume_ml does not exist"}
                )
            return httpx.Response(200, json=[])
        if request.method == "POST" and table == "beers":
            posted.extend(json.loads(request.content))
            return httpx.Response(201, json=[])
        if request.method == "GET" and table == "reviews":
            return httpx.Response(200, json=[])
        if request.method == "POST" and table == "reviews":
            return httpx.Response(201, json=[])
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    client = httpx.Client(
        base_url="https://example.supabase.co/rest/v1/",
        transport=httpx.MockTransport(handler),
    )
    review = ParsedReview(
        source="winestyle.ru",
        author="Аноним",
        text="Отзыв",
        source_url="https://example.test/beer",
        beer_name="Новый сорт",
        style="стаут",
        volume_ml=500,
    )
    with SupabaseReviewSink(
        "https://example.supabase.co", "test-service-key", client=client
    ) as sink:
        sink.upsert([review])
    client.close()

    assert len(posted) == 1
    assert "volume_ml" not in posted[0]
    assert posted[0]["style"] == "стаут"


def test_supabase_sink_leaves_unmatched_article_without_beer():
    request_tables: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        table = request.url.path.rsplit("/", 1)[-1]
        request_tables.append(table)
        if request.method == "GET":
            return httpx.Response(200, json=[])
        if request.method == "POST" and table == "reviews":
            row = json.loads(request.content)[0]
            assert row["beer_id"] is None
            return httpx.Response(201, json=[])
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    client = httpx.Client(
        base_url="https://example.supabase.co/rest/v1/",
        transport=httpx.MockTransport(handler),
    )
    review = ParsedReview(
        source="pivo.by",
        author="Редакция",
        text="Обзор",
        source_url="https://example.test/article",
    )

    with SupabaseReviewSink(
        "https://example.supabase.co", "test-service-key", client=client
    ) as sink:
        result = sink.upsert([review])
    client.close()

    assert result.created == 1
    assert "beers" not in request_tables


def test_supabase_sink_ping_touches_beer_table():
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=[])

    client = httpx.Client(
        base_url="https://example.supabase.co/rest/v1/",
        transport=httpx.MockTransport(handler),
    )
    with SupabaseReviewSink(
        "https://example.supabase.co", "test-service-key", client=client
    ) as sink:
        sink.ping()
    client.close()

    assert [(r.method, r.url.path.rsplit("/", 1)[-1]) for r in requests] == [
        ("GET", "beers")
    ]
    assert requests[0].url.params["limit"] == "1"


def test_secret_key_is_sent_only_in_apikey_header():
    headers = auth_headers("sb_secret_example")

    assert headers["apikey"] == "sb_secret_example"
    assert "Authorization" not in headers


def test_sink_trims_url_and_key_copied_from_secret_store():
    sink = SupabaseReviewSink(" https://example.supabase.co/\n", "test-service-key\n")

    assert str(sink._client.base_url) == "https://example.supabase.co/rest/v1/"
    assert sink._client.headers["apikey"] == "test-service-key"
    sink.close()


def test_http_error_includes_status_and_body():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"message": "Invalid API key"})

    client = httpx.Client(
        base_url="https://example.supabase.co/rest/v1/",
        transport=httpx.MockTransport(handler),
    )
    with SupabaseReviewSink(
        "https://example.supabase.co", "test-service-key", client=client
    ) as sink:
        with pytest.raises(RuntimeError) as error:
            sink.ping()
    client.close()

    assert "HTTP 401" in str(error.value)
    assert "Invalid API key" in str(error.value)


def test_host_is_extracted_from_project_url():
    assert (
        project_host(' https://abc.supabase.co/\n')
        == "abc.supabase.co"
    )


def test_url_is_rejected_without_https_scheme():
    with pytest.raises(ValueError, match="SUPABASE_URL"):
        project_host("abc.supabase.co")


def test_legacy_jwt_is_sent_in_both_headers():
    token = "header.payload.signature"
    headers = auth_headers(token)

    assert headers["apikey"] == token
    assert headers["Authorization"] == f"Bearer {token}"


def test_collect_falls_back_to_snapshot_when_live_fails(monkeypatch):
    calls: list[bool] = []

    def fake_collect(source: str, *, live: bool = False) -> list[ParsedReview]:
        calls.append(live)
        if live:
            raise RuntimeError("network down")
        return []

    monkeypatch.setattr(supabase_ingest.ingest, "collect", fake_collect)

    assert supabase_ingest._collect("winestyle.ru", live=True) == []
    assert calls == [True, False]
