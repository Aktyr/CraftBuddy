from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path

import httpx
import pytest

from app.prices import PriceSink, read_feed, read_feed_url


def test_reads_csv_with_bom_and_semicolon(tmp_path: Path):
    feed = tmp_path / "prices.csv"
    feed.write_text(
        "barcode;store;price;volume_ml;in_stock;url\n"
        "4600000000017;Лавка;249,90;500;да;https://example.test/p/1\n"
        "4600000000024;Лавка;319;500;0;\n",
        encoding="utf-8-sig",
    )

    rows = read_feed(feed)

    assert [row.barcode for row in rows] == ["4600000000017", "4600000000024"]
    assert rows[0].price == Decimal("249.90")
    assert rows[0].volume_ml == 500
    assert rows[0].in_stock is True
    assert rows[0].url == "https://example.test/p/1"
    assert rows[1].in_stock is False
    assert rows[1].url is None


def test_reads_json_wrapped_in_offers_key(tmp_path: Path):
    feed = tmp_path / "prices.json"
    feed.write_text(
        json.dumps(
            {
                "offers": [
                    {
                        "barcode": "4600000000031",
                        "store": "Тестовый магазин",
                        "price": 149.9,
                        "city": "Казань",
                        "store_type": "offline",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    rows = read_feed(feed)

    assert len(rows) == 1
    assert rows[0].price == Decimal("149.90")
    assert rows[0].city == "Казань"
    assert rows[0].store_type == "offline"
    assert rows[0].currency == "RUB"


def test_rejects_row_and_points_to_its_line(tmp_path: Path):
    feed = tmp_path / "prices.csv"
    feed.write_text(
        "barcode,store,price\n"
        "4600000000017,Лавка,249.90\n"
        "4600000000024,,319\n",
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="строка 3: не указан магазин"):
        read_feed(feed)


def test_rejects_negative_price(tmp_path: Path):
    feed = tmp_path / "prices.json"
    feed.write_text(
        json.dumps(
            [{"barcode": "4600000000017", "store": "Лавка", "price": -1}]
        ),
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="больше нуля"):
        read_feed(feed)


def _remote_client(handler) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(handler))


def test_reads_remote_csv_by_content_type_and_url_without_extension():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url == "https://feeds.example.test/export"
        body = (
            "barcode;store;price;volume_ml\n"
            "4600000000017;Лавка;249,90;500\n"
        ).encode("utf-8")
        return httpx.Response(
            200, content=body, headers={"content-type": "text/csv; charset=utf-8"}
        )

    client = _remote_client(handler)
    rows = read_feed_url("https://feeds.example.test/export", client=client)
    client.close()
    assert len(rows) == 1
    assert rows[0].price == Decimal("249.90")
    assert rows[0].volume_ml == 500


def test_reads_remote_json_by_url_extension_and_sniffs_without_extension():
    body = json.dumps(
        [{"barcode": "4600000000017", "store": "Лавка", "price": 189}]
    ).encode("utf-8")

    def by_extension(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            content=body,
            headers={"content-type": "application/octet-stream"},
        )

    client = _remote_client(by_extension)
    rows = read_feed_url("https://feeds.example.test/prices.json", client=client)
    client.close()
    assert rows[0].price == Decimal("189.00")

    def sniffed(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, content=body, headers={"content-type": "text/plain"}
        )

    client = _remote_client(sniffed)
    rows = read_feed_url("https://feeds.example.test/download", client=client)
    client.close()
    assert rows[0].store == "Лавка"


def test_remote_csv_uses_explicit_format_hint():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            content="barcode,store,price\n4600000000017,Лавка,210\n".encode("utf-8"),
            headers={"content-type": "text/plain"},
        )

    client = _remote_client(handler)
    rows = read_feed_url(
        "https://feeds.example.test/download",
        format_hint="csv",
        client=client,
    )
    client.close()
    assert rows[0].price == Decimal("210.00")


def test_remote_feed_reports_http_error_invalid_row_and_bad_url():
    def not_found(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404)

    client = _remote_client(not_found)
    with pytest.raises(ValueError, match="HTTP 404"):
        read_feed_url("https://feeds.example.test/prices.json", client=client)
    client.close()

    with pytest.raises(ValueError, match="http:// или https://"):
        read_feed_url("ftp://feeds.example.test/prices.json")
    with pytest.raises(ValueError, match="csv и json"):
        read_feed_url(
            "https://feeds.example.test/prices.json", format_hint="xml"
        )

    def bad_row(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json=[
                {"barcode": "4600000000017", "store": "Лавка", "price": 189},
                {"barcode": "4600000000017", "store": "", "price": 189},
            ],
        )

    client = _remote_client(bad_row)
    with pytest.raises(ValueError, match="строка 2: не указан магазин"):
        read_feed_url("https://feeds.example.test/prices.json", client=client)
    client.close()


def _sink(handler, **kwargs) -> tuple[PriceSink, httpx.Client]:
    client = httpx.Client(
        base_url="https://example.supabase.co/rest/v1/",
        transport=httpx.MockTransport(handler),
    )
    sink = PriceSink(
        "https://example.supabase.co", "test-service-key", client=client, **kwargs
    )
    return sink, client


def _feed_handler(posted: dict[str, list[list[dict]]]):
    barcodes = [
        {"barcode": "4600000000017", "beer_id": "beer-1", "volume_ml": None}
    ]
    stores = [{"id": "store-x", "name": "Лавка"}]
    offers = [
        {
            "id": "offer-x",
            "beer_id": "beer-1",
            "store_id": "store-x",
            "volume_ml": None,
            "price": 189.0,
            "currency": "RUB",
            "url": None,
            "in_stock": True,
        }
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        table = request.url.path.rsplit("/", 1)[-1]
        if request.method == "GET":
            data = {"beer_barcodes": barcodes, "stores": stores, "offers": offers}
            return httpx.Response(200, json=data[table])
        if request.method == "POST":
            posted.setdefault(table, []).append(json.loads(request.content))
            return httpx.Response(201)
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    return handler


def test_upsert_updates_existing_offer_and_creates_new_store(tmp_path: Path):
    feed = tmp_path / "prices.json"
    feed.write_text(
        json.dumps(
            [
                {"barcode": "4600000000017", "store": "Лавка", "price": 199},
                {"barcode": "4600000000017", "store": "Новый", "price": 210},
                {"barcode": "9999999999999", "store": "Новый", "price": 100},
            ]
        ),
        encoding="utf-8",
    )
    posted: dict[str, list[list[dict]]] = {}
    sink, client = _sink(_feed_handler(posted))

    with sink:
        counts = sink.upsert(read_feed(feed))
    client.close()

    assert (counts.created, counts.updated, counts.unchanged) == (1, 1, 0)
    assert counts.skipped == 1
    assert counts.unknown == ("9999999999999",)

    assert len(posted["stores"]) == 1 and len(posted["stores"][0]) == 1
    store = posted["stores"][0][0]
    assert store["name"] == "Новый"
    assert store["type"] == "online"

    offers = {row["store_id"]: row for row in posted["offers"][0]}
    assert offers["store-x"]["id"] == "offer-x"
    assert offers["store-x"]["price"] == "199.00"
    assert store["id"] in offers
    assert offers[store["id"]]["price"] == "210.00"


def test_dry_run_reports_changes_without_writing(tmp_path: Path):
    feed = tmp_path / "prices.json"
    feed.write_text(
        json.dumps([{"barcode": "4600000000017", "store": "Новый", "price": 210}]),
        encoding="utf-8",
    )
    posted: dict[str, list[list[dict]]] = {}
    sink, client = _sink(_feed_handler(posted))

    with sink:
        counts = sink.upsert(read_feed(feed), dry_run=True)
    client.close()

    assert counts.created == 1
    assert posted == {}


def test_unchanged_offer_is_not_sent(tmp_path: Path):
    feed = tmp_path / "prices.json"
    feed.write_text(
        json.dumps([{"barcode": "4600000000017", "store": "Лавка", "price": 189}]),
        encoding="utf-8",
    )
    posted: dict[str, list[list[dict]]] = {}
    sink, client = _sink(_feed_handler(posted))

    with sink:
        counts = sink.upsert(read_feed(feed))
    client.close()

    assert (counts.created, counts.updated, counts.unchanged) == (0, 0, 1)
    assert posted == {}


def test_volume_falls_back_to_catalog_entry(tmp_path: Path):
    feed = tmp_path / "prices.json"
    feed.write_text(
        json.dumps([{"barcode": "4600000000017", "store": "Лавка", "price": 189}]),
        encoding="utf-8",
    )
    posted: dict[str, list[list[dict]]] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        table = request.url.path.rsplit("/", 1)[-1]
        if request.method == "GET" and table == "beer_barcodes":
            return httpx.Response(
                200,
                json=[
                    {
                        "barcode": "4600000000017",
                        "beer_id": "beer-1",
                        "volume_ml": 500,
                    }
                ],
            )
        if request.method == "GET" and table == "stores":
            return httpx.Response(200, json=[{"id": "store-x", "name": "Лавка"}])
        if request.method == "GET" and table == "offers":
            return httpx.Response(200, json=[])
        if request.method == "POST":
            posted.setdefault(table, []).append(json.loads(request.content))
            return httpx.Response(201)
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    sink, client = _sink(handler)
    with sink:
        sink.upsert(read_feed(feed))
    client.close()

    assert posted["offers"][0][0]["volume_ml"] == 500
