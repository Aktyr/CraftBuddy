from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest

from app.barcodes import BarcodeSink, is_valid_barcode, read_file

VALID_A = "4600000000015"
VALID_B = "4600000000022"
VALID_C = "4600000000039"


def test_validates_ean_check_digit():
    assert is_valid_barcode(VALID_A)
    assert is_valid_barcode("4600000000268")
    assert not is_valid_barcode("4600000000016")
    assert not is_valid_barcode("460000000001")
    assert not is_valid_barcode("460000000001a")


def test_reads_csv_and_json(tmp_path: Path):
    csv_path = tmp_path / "barcodes.csv"
    csv_path.write_text(
        "barcode;name;brewery;style;abv;volume_ml;source;source_url;image_url\n"
        f"{VALID_A};Хмельный;Пивоварня;IPA;5,5;500;manual;"
        "https://example.test/beer;https://example.test/beer.png\n",
        encoding="utf-8-sig",
    )
    rows = read_file(csv_path)
    assert len(rows) == 1
    assert rows[0].barcode == VALID_A
    assert rows[0].name == "Хмельный"
    assert rows[0].brewery == "Пивоварня"
    assert rows[0].style == "IPA"
    assert rows[0].abv == 5.5
    assert rows[0].volume_ml == 500
    assert rows[0].source == "manual"
    assert rows[0].source_url == "https://example.test/beer"

    json_path = tmp_path / "barcodes.json"
    json_path.write_text(
        json.dumps(
            {
                "barcodes": [
                    {
                        "barcode": VALID_B,
                        "name": "Второй сорт",
                        "source": "openfoodfacts",
                    }
                ]
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    json_rows = read_file(json_path)
    assert json_rows[0].name == "Второй сорт"
    assert json_rows[0].source == "openfoodfacts"
    assert json_rows[0].abv is None
    assert json_rows[0].source_url is None


def test_sample_file_is_valid():
    sample = Path(__file__).parents[1] / "examples" / "barcodes.sample.csv"
    rows = read_file(sample)
    assert len(rows) == 2
    assert all(row.barcode and row.name for row in rows)


def test_rejects_invalid_check_digit_and_points_to_line(tmp_path: Path):
    path = tmp_path / "barcodes.csv"
    path.write_text(
        "barcode;name\n"
        f"{VALID_A};Нормальный\n"
        "4600000000016;Ошибочный\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="строка 3:.*контрольной цифры"):
        read_file(path)


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        ("name", "", "не указано название"),
        ("abv", "101", "от 0 до 100"),
        ("volume_ml", "0", "от 1 до 100000"),
        ("source_url", "ftp://example.test", "http:// или https://"),
        ("image_url", "javascript:alert(1)", "http:// или https://"),
    ],
)
def test_rejects_invalid_fields(tmp_path: Path, field: str, value: str, message: str):
    path = tmp_path / "barcodes.json"
    row = {"barcode": VALID_A, "name": "Сорт", field: value}
    path.write_text(json.dumps([row], ensure_ascii=False), encoding="utf-8")
    with pytest.raises(ValueError, match=message):
        read_file(path)


def _sink(handler) -> tuple[BarcodeSink, httpx.Client]:
    client = httpx.Client(
        base_url="https://example.supabase.co/rest/v1/",
        transport=httpx.MockTransport(handler),
    )
    return (
        BarcodeSink("https://example.supabase.co", "test-service-key", client=client),
        client,
    )


def _handler(
    beers: list[dict],
    barcodes: list[dict],
    writes: dict[str, list[dict]],
    *,
    volume_supported: bool = True,
):
    def handler(request: httpx.Request) -> httpx.Response:
        table = request.url.path.rsplit("/", 1)[-1]
        if request.method == "GET":
            if table == "beers":
                select = request.url.params.get("select", "")
                if not volume_supported and "volume_ml" in select:
                    return httpx.Response(
                        400,
                        json={"message": "column beers.volume_ml does not exist"},
                    )
                return httpx.Response(200, json=beers)
            if table == "beer_barcodes":
                return httpx.Response(200, json=barcodes)
        if request.method == "POST":
            writes.setdefault(table, []).append(
                {
                    "params": dict(request.url.params),
                    "rows": json.loads(request.content),
                }
            )
            return httpx.Response(201)
        if request.method == "PATCH":
            writes.setdefault(table, []).append(
                {
                    "params": dict(request.url.params),
                    "rows": [json.loads(request.content)],
                }
            )
            return httpx.Response(204)
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    return handler


def _write_rows(tmp_path: Path, rows: list[dict]) -> Path:
    path = tmp_path / "barcodes.json"
    path.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return path


def test_import_creates_beer_and_barcode(tmp_path: Path):
    writes: dict[str, list[dict]] = {}
    sink, client = _sink(_handler([], [], writes))
    rows = read_file(
        _write_rows(
            tmp_path,
            [
                {
                    "barcode": VALID_A,
                    "name": "Новый сорт",
                    "brewery": "Лавка",
                    "style": "IPA",
                    "abv": 5.5,
                    "volume_ml": 500,
                    "source": "openfoodfacts",
                    "source_url": "https://example.test/beer",
                    "image_url": "https://example.test/beer.png",
                }
            ],
        )
    )

    with sink:
        counts = sink.upsert(rows)
    client.close()

    assert counts.beers_created == 1
    assert counts.barcodes_created == 1
    assert counts.skipped == 0

    beer_post = writes["beers"][0]
    assert beer_post["params"]["on_conflict"] == "id"
    beer = beer_post["rows"][0]
    assert beer["name"] == "Новый сорт"
    assert beer["brewery"] == "Лавка"
    assert beer["style"] == "IPA"
    assert beer["abv"] == 5.5
    assert beer["volume_ml"] == 500
    assert beer["source"] == "openfoodfacts"

    barcode_post = writes["beer_barcodes"][0]
    assert barcode_post["params"]["on_conflict"] == "barcode"
    barcode = barcode_post["rows"][0]
    assert barcode["barcode"] == VALID_A
    assert barcode["beer_id"] == beer["id"]
    assert barcode["volume_ml"] == 500


def test_import_matches_existing_beer_and_enriches_missing_fields(tmp_path: Path):
    writes: dict[str, list[dict]] = {}
    existing = {
        "id": "beer-1",
        "name": "Хмельный",
        "brewery": "",
        "style": "",
        "abv": None,
        "volume_ml": None,
        "source": "winestyle.ru",
        "source_url": "",
        "image_url": "",
    }
    sink, client = _sink(_handler([existing], [], writes))
    rows = read_file(
        _write_rows(
            tmp_path,
            [
                {
                    "barcode": VALID_B,
                    "name": "хмельный",
                    "brewery": "Пивоварня",
                    "style": "IPA",
                    "abv": 5.5,
                    "volume_ml": 500,
                    "source_url": "https://example.test/beer",
                }
            ],
        )
    )

    with sink:
        counts = sink.upsert(rows)
    client.close()

    assert counts.beers_created == 0
    assert counts.barcodes_created == 1
    assert "beers" in writes
    patched = writes["beers"][0]
    assert patched["params"]["id"] == "eq.beer-1"
    assert patched["rows"][0] == {
        "brewery": "Пивоварня",
        "style": "IPA",
        "source_url": "https://example.test/beer",
        "abv": 5.5,
        "volume_ml": 500,
    }
    barcode = writes["beer_barcodes"][0]["rows"][0]
    assert barcode["beer_id"] == "beer-1"


def test_existing_barcode_for_another_beer_is_not_reassigned(tmp_path: Path):
    writes: dict[str, list[dict]] = {}
    beers = [
        {"id": "beer-1", "name": "Первый", "brewery": "Лавка"},
        {"id": "beer-2", "name": "Второй", "brewery": "Лавка"},
    ]
    barcodes = [{"barcode": VALID_A, "beer_id": "beer-2", "volume_ml": 500}]
    sink, client = _sink(_handler(beers, barcodes, writes))
    rows = read_file(
        _write_rows(
            tmp_path,
            [{"barcode": VALID_A, "name": "Первый", "brewery": "Лавка"}],
        )
    )

    with sink:
        counts = sink.upsert(rows)
    client.close()

    assert counts.skipped == 1
    assert counts.conflicts == (VALID_A,)
    assert counts.barcodes_created == 0
    assert writes == {}


def test_existing_barcode_fills_missing_volume_and_unchanged_is_noop(tmp_path: Path):
    writes: dict[str, list[dict]] = {}
    beers = [
        {"id": "beer-1", "name": "Первый", "brewery": "Лавка", "volume_ml": 500}
    ]
    barcodes = [{"barcode": VALID_A, "beer_id": "beer-1", "volume_ml": None}]
    sink, client = _sink(_handler(beers, barcodes, writes))
    rows = read_file(
        _write_rows(
            tmp_path,
            [
                {
                    "barcode": VALID_A,
                    "name": "Первый",
                    "brewery": "Лавка",
                    "volume_ml": 500,
                }
            ],
        )
    )

    with sink:
        counts = sink.upsert(rows)
    client.close()

    assert counts.barcodes_updated == 1
    patched = writes["beer_barcodes"][0]
    assert patched["params"]["barcode"] == f"eq.{VALID_A}"
    assert patched["rows"][0] == {"volume_ml": 500}

    writes.clear()
    barcodes[0]["volume_ml"] = 500
    sink, client = _sink(_handler(beers, barcodes, writes))
    with sink:
        counts = sink.upsert(rows)
    client.close()
    assert counts.unchanged == 1
    assert counts.barcodes_updated == 0
    assert writes == {}


def test_dry_run_reports_without_writing(tmp_path: Path):
    writes: dict[str, list[dict]] = {}
    sink, client = _sink(_handler([], [], writes))
    rows = read_file(
        _write_rows(tmp_path, [{"barcode": VALID_C, "name": "Новый сорт"}])
    )

    with sink:
        counts = sink.upsert(rows, dry_run=True)
    client.close()

    assert counts.beers_created == 1
    assert counts.barcodes_created == 1
    assert writes == {}


def test_without_volume_column_skips_volume_on_beer(tmp_path: Path):
    writes: dict[str, list[dict]] = {}
    sink, client = _sink(_handler([], [], writes, volume_supported=False))
    rows = read_file(
        _write_rows(
            tmp_path,
            [
                {
                    "barcode": VALID_A,
                    "name": "Новый сорт",
                    "volume_ml": 500,
                }
            ],
        )
    )

    with sink:
        counts = sink.upsert(rows)
    client.close()

    assert counts.beers_created == 1
    beer = writes["beers"][0]["rows"][0]
    assert "volume_ml" not in beer
    # В beer_barcodes объём есть всегда: он нужен для выбора упаковки.
    assert writes["beer_barcodes"][0]["rows"][0]["volume_ml"] == 500
