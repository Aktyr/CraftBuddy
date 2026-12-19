"""Импорт цен магазинов в Supabase из JSON или CSV.

Формат строки — объект JSON или строка CSV с колонками:

* ``barcode``    — штрихкод товара из каталога (обязательно, только цифры);
* ``store``      — название магазина (обязательно, ключ магазина);
* ``price``      — цена, больше нуля (обязательно);
* ``volume_ml``  — объём упаковки; если не указан, берётся из каталога;
* ``url``        — ссылка на товар (http/https);
* ``in_stock``   — наличие: true/false, 1/0, да/нет; по умолчанию true;
* ``currency``   — валюта, по умолчанию RUB;
* ``city``       — город магазина;
* ``store_type`` — online или offline.

Запуск::

    python -m app.prices --feed prices.csv
    python -m app.prices --feed prices.json --dry-run
    python -m app.prices --url https://example.test/prices.csv

Товар ищется по штрихкоду: цены для неизвестных штрихкодов пропускаются,
потому что реальный фид магазина всегда шире нашего каталога.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
import uuid
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import urlsplit

import httpx

from .config import settings
from .postgrest import BATCH_SIZE, PostgrestClient

_NAMESPACE = uuid.NAMESPACE_URL
_MIN_BARCODE = 6
_MAX_BARCODE = 14
_MAX_SHOWN_UNKNOWN = 10
_FEED_TIMEOUT_SECONDS = 30.0
_MAX_FEED_BYTES = 10 * 1024 * 1024
_TRUE_VALUES = {"true", "1", "yes", "y", "да"}
_FALSE_VALUES = {"false", "0", "no", "n", "нет"}
_STORE_TYPES = {"online", "offline"}
_REQUIRED_COLUMNS = ("barcode", "store", "price")


@dataclass(frozen=True)
class PriceRow:
    """Одна строка фида после проверки."""

    barcode: str
    store: str
    price: Decimal
    volume_ml: int | None = None
    url: str | None = None
    in_stock: bool = True
    currency: str = "RUB"
    city: str | None = None
    store_type: str = "online"


@dataclass(frozen=True)
class ImportCounts:
    """Итог импорта: что создано, обновлено, не изменилось и пропущено."""

    created: int = 0
    updated: int = 0
    unchanged: int = 0
    skipped: int = 0
    unknown: tuple[str, ...] = field(default=())


def _text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _price(value: Any) -> Decimal:
    raw = _text(value).replace(",", ".")
    if not raw:
        raise ValueError("не указана цена")
    try:
        price = Decimal(raw)
    except InvalidOperation as exc:
        raise ValueError(f"цена «{raw}» не является числом") from exc
    if not price.is_finite() or price <= 0:
        raise ValueError(f"цена «{raw}» должна быть больше нуля")
    return price.quantize(Decimal("0.01"))


def _volume(value: Any) -> int | None:
    raw = _text(value)
    if not raw:
        return None
    try:
        volume = int(raw)
    except ValueError as exc:
        raise ValueError(f"объём «{raw}» должен быть целым числом миллилитров") from exc
    if volume <= 0:
        raise ValueError(f"объём «{raw}» должен быть больше нуля")
    return volume


def _flag(value: Any) -> bool:
    raw = _text(value).lower()
    if not raw or raw in _TRUE_VALUES:
        return True
    if raw in _FALSE_VALUES:
        return False
    raise ValueError(f"наличие «{raw}» непонятно: используйте true/false или 1/0")


def _barcode(value: Any) -> str:
    raw = _text(value)
    if not raw.isdigit() or not _MIN_BARCODE <= len(raw) <= _MAX_BARCODE:
        raise ValueError(
            f"штрихкод «{raw}» должен состоять из "
            f"{_MIN_BARCODE}–{_MAX_BARCODE} цифр"
        )
    return raw


def parse_row(raw: dict[str, Any], *, line: int) -> PriceRow:
    """Проверяет одну строку фида и приводит её к :class:`PriceRow`."""
    try:
        store = _text(raw.get("store"))
        if not store:
            raise ValueError("не указан магазин")

        url = _text(raw.get("url")) or None
        if url is not None and not url.startswith(("http://", "https://")):
            raise ValueError(f"ссылка «{url}» должна начинаться с http:// или https://")

        currency = _text(raw.get("currency")).upper() or "RUB"
        if len(currency) != 3 or not currency.isalpha():
            raise ValueError(f"валюта «{currency}» должна быть кодом из трёх букв")

        store_type = _text(raw.get("store_type")).lower() or "online"
        if store_type not in _STORE_TYPES:
            raise ValueError(
                f"тип магазина «{store_type}»: ожидается online или offline"
            )

        return PriceRow(
            barcode=_barcode(raw.get("barcode")),
            store=store,
            price=_price(raw.get("price")),
            volume_ml=_volume(raw.get("volume_ml")),
            url=url,
            in_stock=_flag(raw.get("in_stock")),
            currency=currency,
            city=_text(raw.get("city")) or None,
            store_type=store_type,
        )
    except ValueError as exc:
        raise ValueError(f"строка {line}: {exc}") from exc


def _read_csv_text(text: str) -> list[tuple[int, dict[str, Any]]]:
    with io.StringIO(text, newline="") as handle:
        sample = handle.read(4096)
        handle.seek(0)
        try:
            dialect: Any = csv.Sniffer().sniff(sample, delimiters=",;")
        except csv.Error:
            dialect = csv.excel
        reader = csv.DictReader(handle, dialect=dialect)
        columns = {_text(name).lower() for name in reader.fieldnames or []}
        missing = [name for name in _REQUIRED_COLUMNS if name not in columns]
        if missing:
            raise ValueError(f"в CSV нет колонок: {', '.join(missing)}")
        rows: list[tuple[int, dict[str, Any]]] = []
        for raw in reader:
            normalized = {
                _text(key).lower(): value for key, value in raw.items() if key
            }
            rows.append((reader.line_num, normalized))
    return rows


def _read_json_text(text: str) -> list[tuple[int, dict[str, Any]]]:
    data = json.loads(text)
    if isinstance(data, dict):
        data = data.get("offers")
    if not isinstance(data, list):
        raise ValueError(
            "JSON должен быть массивом предложений или объектом с ключом offers"
        )
    rows: list[tuple[int, dict[str, Any]]] = []
    for index, item in enumerate(data, start=1):
        if not isinstance(item, dict):
            raise ValueError(f"элемент {index}: ожидался объект с полями предложения")
        rows.append((index, item))
    return rows


def _parse_feed_text(text: str, format_name: str) -> list[PriceRow]:
    if format_name == "csv":
        raw_rows = _read_csv_text(text)
    elif format_name == "json":
        raw_rows = _read_json_text(text)
    else:
        raise ValueError("поддерживаются форматы csv и json")
    return [parse_row(raw, line=line) for line, raw in raw_rows]


def read_feed(path: Path) -> list[PriceRow]:
    """Читает и проверяет локальный фид; при ошибке сообщает номер строки."""
    if not path.is_file():
        raise FileNotFoundError(f"файл не найден: {path}")
    suffix = path.suffix.lower()
    if suffix == ".csv":
        format_name = "csv"
    elif suffix == ".json":
        format_name = "json"
    else:
        raise ValueError("поддерживаются файлы .csv и .json")
    return _parse_feed_text(path.read_text(encoding="utf-8-sig"), format_name)


def _detect_remote_format(
    response: httpx.Response, url: str, text: str
) -> str:
    content_type = response.headers.get("content-type", "").lower()
    if "json" in content_type:
        return "json"
    if "csv" in content_type:
        return "csv"
    path = urlsplit(url).path.lower()
    if path.endswith(".json"):
        return "json"
    if path.endswith(".csv"):
        return "csv"
    # Неизвестный URL без расширения и Content-Type: sniffится первая
    # непустая скобка JSON, иначе считаем CSV с заголовком.
    return "json" if text.lstrip().startswith(("[", "{")) else "csv"


def read_feed_url(
    url: str,
    *,
    format_hint: str | None = None,
    client: httpx.Client | None = None,
) -> list[PriceRow]:
    """Скачивает фид цен по http/https и проверяет его до записи."""
    raw_url = url.strip()
    if not raw_url.startswith(("http://", "https://")):
        raise ValueError("URL фида должен начинаться с http:// или https://")
    if format_hint not in (None, "csv", "json"):
        raise ValueError("поддерживаются форматы csv и json")

    own_client = client is None
    if client is None:
        client = httpx.Client(
            follow_redirects=True,
            timeout=_FEED_TIMEOUT_SECONDS,
            headers={"User-Agent": "CraftBuddy/1.0 (price feed importer)"},
        )

    try:
        try:
            response = client.get(raw_url)
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            raise ValueError(
                f"не удалось скачать фид: HTTP {exc.response.status_code}"
            ) from exc
        except httpx.HTTPError as exc:
            raise ValueError(
                f"не удалось скачать фид: {type(exc).__name__}"
            ) from exc

        content = response.content
        if len(content) > _MAX_FEED_BYTES:
            raise ValueError(
                f"фид больше {_MAX_FEED_BYTES // (1024 * 1024)} МБ"
            )
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValueError("фид должен быть в кодировке UTF-8") from exc

        format_name = format_hint or _detect_remote_format(
            response, raw_url, text
        )
        return _parse_feed_text(text, format_name)
    finally:
        if own_client:
            client.close()


def _chunks(values: list[str], size: int = BATCH_SIZE) -> Iterator[list[str]]:
    for offset in range(0, len(values), size):
        yield values[offset : offset + size]


class PriceSink(PostgrestClient):
    """Публикация магазинов и цен в Supabase."""

    def _load_barcodes(
        self, barcodes: list[str]
    ) -> dict[str, tuple[str, int | None]]:
        catalog: dict[str, tuple[str, int | None]] = {}
        for batch in _chunks(barcodes):
            rows = self.get_rows(
                "beer_barcodes",
                params={
                    "select": "barcode,beer_id,volume_ml",
                    "barcode": f"in.({','.join(batch)})",
                },
            )
            for row in rows:
                barcode = row.get("barcode")
                beer_id = row.get("beer_id")
                if not isinstance(barcode, str) or not isinstance(beer_id, str):
                    continue
                volume = row.get("volume_ml")
                catalog[barcode] = (
                    beer_id,
                    volume if isinstance(volume, int) else None,
                )
        return catalog

    def _load_stores(self) -> dict[str, str]:
        rows = self.get_rows(
            "stores", params={"select": "id,name", "limit": "10000"}
        )
        stores: dict[str, str] = {}
        for row in rows:
            store_id = row.get("id")
            name = row.get("name")
            if isinstance(store_id, str) and isinstance(name, str):
                stores.setdefault(name.strip().casefold(), store_id)
        return stores

    def _load_offers(
        self, beer_ids: list[str]
    ) -> dict[tuple[str, str, int | None], dict[str, Any]]:
        offers: dict[tuple[str, str, int | None], dict[str, Any]] = {}
        for batch in _chunks(beer_ids):
            rows = self.get_rows(
                "offers",
                params={
                    "select": (
                        "id,beer_id,store_id,volume_ml,price,currency,url,in_stock"
                    ),
                    "beer_id": f"in.({','.join(batch)})",
                    "limit": "10000",
                },
            )
            for row in rows:
                beer_id = row.get("beer_id")
                store_id = row.get("store_id")
                if not isinstance(beer_id, str) or not isinstance(store_id, str):
                    continue
                volume = row.get("volume_ml")
                key = (beer_id, store_id, volume if isinstance(volume, int) else None)
                offers.setdefault(key, row)
        return offers

    def upsert(self, rows: list[PriceRow], *, dry_run: bool = False) -> ImportCounts:
        if not rows:
            return ImportCounts()

        catalog = self._load_barcodes(sorted({row.barcode for row in rows}))
        stores = self._load_stores()
        pending_stores: dict[str, dict[str, Any]] = {}
        desired: dict[tuple[str, str, int | None], dict[str, Any]] = {}
        unknown: list[str] = []
        skipped = 0

        for row in rows:
            match = catalog.get(row.barcode)
            if match is None:
                skipped += 1
                if row.barcode not in unknown:
                    unknown.append(row.barcode)
                continue
            beer_id, catalog_volume = match
            volume = row.volume_ml if row.volume_ml is not None else catalog_volume

            store_key = row.store.casefold()
            store_id = stores.get(store_key)
            if store_id is None:
                pending = pending_stores.get(store_key)
                if pending is None:
                    pending = {
                        "id": str(
                            uuid.uuid5(_NAMESPACE, f"craftbuddy:store:{store_key}")
                        ),
                        "name": row.store,
                        "type": row.store_type,
                        "url": None,
                        "city": row.city,
                    }
                    pending_stores[store_key] = pending
                    stores[store_key] = pending["id"]
                store_id = pending["id"]

            key = (beer_id, store_id, volume)
            desired[key] = {
                "id": str(
                    uuid.uuid5(
                        _NAMESPACE,
                        "craftbuddy:offer:"
                        f"{beer_id}:{store_id}:"
                        f"{volume if volume is not None else 'na'}",
                    )
                ),
                "beer_id": beer_id,
                "store_id": store_id,
                "price": str(row.price),
                "currency": row.currency,
                "volume_ml": volume,
                "url": row.url,
                "in_stock": row.in_stock,
            }

        existing = self._load_offers(sorted({key[0] for key in desired}))
        changed: list[dict[str, Any]] = []
        created = 0
        updated = 0
        unchanged = 0

        for key, offer in desired.items():
            old = existing.get(key)
            if old is None:
                created += 1
                changed.append(offer)
                continue
            # Повторяем id существующей строки: уникальность (beer_id,
            # store_id, volume_ml) в схеме главнее вычисленного UUID.
            offer["id"] = old["id"]
            if _same_offer(old, offer):
                unchanged += 1
            else:
                updated += 1
                changed.append(offer)

        if not dry_run:
            if pending_stores:
                self.post_rows("stores", list(pending_stores.values()))
            if changed:
                self.post_rows("offers", changed)

        return ImportCounts(
            created=created,
            updated=updated,
            unchanged=unchanged,
            skipped=skipped,
            unknown=tuple(unknown),
        )


def _same_offer(existing: dict[str, Any], desired: dict[str, Any]) -> bool:
    """Сравнивает предложение: цена приходит из БД числом, поэтому через Decimal."""
    try:
        price = Decimal(str(existing.get("price")))
    except InvalidOperation:
        return False
    return (
        price == Decimal(desired["price"])
        and existing.get("currency") == desired["currency"]
        and existing.get("url") == desired["url"]
        and existing.get("in_stock") == desired["in_stock"]
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.prices",
        description="Импорт цен магазинов в Supabase.",
    )
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument(
        "--feed",
        type=Path,
        help="локальный файл .json или .csv с предложениями",
    )
    source.add_argument(
        "--url",
        help="http/https URL фида .json или .csv (например, из CI-секрета)",
    )
    parser.add_argument(
        "--format",
        choices=("csv", "json"),
        help="формат удалённого фида, если его не видно по URL/Content-Type",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="посчитать изменения, но ничего не записывать",
    )
    args = parser.parse_args(argv)

    try:
        if args.url:
            rows = read_feed_url(args.url, format_hint=args.format)
        else:
            if args.format:
                raise ValueError("--format используется только вместе с --url")
            rows = read_feed(args.feed)
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"Не удалось прочитать фид: {exc}", file=sys.stderr)
        return 1

    key = settings.supabase_service_role_key.get_secret_value()
    try:
        sink = PriceSink(settings.supabase_url, key)
    except ValueError as exc:
        print(f"Ошибка конфигурации Supabase: {exc}", file=sys.stderr)
        return 1

    with sink:
        # Хост печатаем до запросов: если имя не резолвится, сразу видно, куда
        # приложение пыталось пойти. Секретный ключ в лог не попадает.
        print(f"Supabase: {sink.host}")
        print(f"Строк в фиде: {len(rows)}")
        try:
            counts = sink.upsert(rows, dry_run=args.dry_run)
        except Exception as exc:
            print(f"Импорт не выполнен: {exc}", file=sys.stderr)
            return 1

    print(
        f"новых {counts.created}, обновлено {counts.updated}, "
        f"без изменений {counts.unchanged}, пропущено {counts.skipped}"
    )
    if counts.unknown:
        shown = ", ".join(counts.unknown[:_MAX_SHOWN_UNKNOWN])
        tail = " …" if len(counts.unknown) > _MAX_SHOWN_UNKNOWN else ""
        print(f"Нет в каталоге: {shown}{tail}", file=sys.stderr)
    if args.dry_run:
        print("Режим проверки: данные не записаны.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
