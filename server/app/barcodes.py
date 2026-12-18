"""Импорт штрихкодов и недостающих сортов пива в Supabase из JSON или CSV.

Формат строки — объект JSON или строка CSV с колонками:

* ``barcode``    — штрихкод EAN-8/EAN-13/UPC-A/GTIN-14 с верной контрольной
  цифрой (обязательно);
* ``name``       — название сорта (обязательно);
* ``brewery``    — пивоварня;
* ``style``      — стиль;
* ``abv``        — крепость в процентах, от 0 до 100;
* ``volume_ml``  — объём упаковки в миллилитрах;
* ``source``     — источник записи, по умолчанию ``manual``;
* ``source_url`` — ссылка на страницу сорта;
* ``image_url``  — ссылка на изображение.

Существующий сорт ищется по названию и пивоварне без учёта регистра; пустые
поля дополняются, уже известные значения не затираются. Повторный импорт того же
штрихкода не создаёт дубль, а попытка привязать занятый штрихкод к другому сорту
пропускается с предупреждением.

Запуск::

    python -m app.barcodes --file barcodes.csv
    python -m app.barcodes --file barcodes.json --dry-run
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import uuid
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Iterator

from .config import settings
from .postgrest import BATCH_SIZE, PostgrestClient

_NAMESPACE = uuid.NAMESPACE_URL
_BARCODE_LENGTHS = {8, 12, 13, 14}
_MAX_TEXT = 200
_MAX_VOLUME_ML = 100_000
_MAX_SHOWN_CONFLICTS = 10
_REQUIRED_COLUMNS = ("barcode", "name")
_PAGE_SIZE = 1000


@dataclass(frozen=True)
class BarcodeRow:
    """Одна проверенная строка импорта."""

    barcode: str
    name: str
    brewery: str = ""
    style: str = ""
    abv: float | None = None
    volume_ml: int | None = None
    source: str = "manual"
    source_url: str | None = None
    image_url: str | None = None


@dataclass(frozen=True)
class ImportCounts:
    """Итог импорта штрихкодов."""

    beers_created: int = 0
    barcodes_created: int = 0
    barcodes_updated: int = 0
    unchanged: int = 0
    skipped: int = 0
    conflicts: tuple[str, ...] = field(default=())


def _text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def fold(value: str) -> str:
    """Регистронезависимый ключ сорта; совпадает с casefold в Python."""
    return value.strip().casefold()


def ean_check_digit(digits_without_check: str) -> int:
    """Контрольная цифра GS1 для EAN-8/UPC-A/EAN-13/GTIN-14."""
    total = 0
    for index, char in enumerate(reversed(digits_without_check)):
        total += int(char) * (3 if index % 2 == 0 else 1)
    return (10 - total % 10) % 10


def is_valid_barcode(barcode: str) -> bool:
    if not barcode.isdigit() or len(barcode) not in _BARCODE_LENGTHS:
        return False
    return ean_check_digit(barcode[:-1]) == int(barcode[-1])


def _barcode(value: Any) -> str:
    raw = _text(value)
    if not raw.isdigit() or len(raw) not in _BARCODE_LENGTHS:
        raise ValueError(
            f"штрихкод «{raw}» должен состоять из 8, 12, 13 или 14 цифр"
        )
    if not is_valid_barcode(raw):
        raise ValueError(
            f"штрихкод «{raw}» не проходит проверку контрольной цифры"
        )
    return raw


def _bounded_text(value: Any, field_name: str) -> str:
    raw = _text(value)
    if len(raw) > _MAX_TEXT:
        raise ValueError(f"поле «{field_name}» длиннее {_MAX_TEXT} символов")
    return raw


def _abv(value: Any) -> float | None:
    raw = _text(value).replace(",", ".")
    if not raw:
        return None
    try:
        abv = Decimal(raw)
    except InvalidOperation as exc:
        raise ValueError(f"крепость «{raw}» не является числом") from exc
    if not abv.is_finite() or abv < 0 or abv > 100:
        raise ValueError(f"крепость «{raw}» должна быть от 0 до 100")
    return float(abv.quantize(Decimal("0.01")))


def _volume(value: Any) -> int | None:
    raw = _text(value)
    if not raw:
        return None
    try:
        volume = int(raw)
    except ValueError as exc:
        raise ValueError(
            f"объём «{raw}» должен быть целым числом миллилитров"
        ) from exc
    if volume <= 0 or volume > _MAX_VOLUME_ML:
        raise ValueError(
            f"объём «{raw}» должен быть от 1 до {_MAX_VOLUME_ML} мл"
        )
    return volume


def _url(value: Any, field_name: str) -> str | None:
    url = _text(value)
    if not url:
        return None
    if not url.startswith(("http://", "https://")):
        raise ValueError(
            f"ссылка «{url}» в поле {field_name} должна начинаться с http:// или https://"
        )
    return url


def parse_row(raw: dict[str, Any], *, line: int) -> BarcodeRow:
    """Проверяет одну строку файла и приводит её к :class:`BarcodeRow`."""
    try:
        name = _bounded_text(raw.get("name"), "name")
        if not name:
            raise ValueError("не указано название сорта")
        source = _bounded_text(raw.get("source"), "source") or "manual"
        return BarcodeRow(
            barcode=_barcode(raw.get("barcode")),
            name=name,
            brewery=_bounded_text(raw.get("brewery"), "brewery"),
            style=_bounded_text(raw.get("style"), "style"),
            abv=_abv(raw.get("abv")),
            volume_ml=_volume(raw.get("volume_ml")),
            source=source,
            source_url=_url(raw.get("source_url"), "source_url"),
            image_url=_url(raw.get("image_url"), "image_url"),
        )
    except ValueError as exc:
        raise ValueError(f"строка {line}: {exc}") from exc


def _read_csv(path: Path) -> list[tuple[int, dict[str, Any]]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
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


def _read_json(path: Path) -> list[tuple[int, dict[str, Any]]]:
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if isinstance(data, dict):
        data = data.get("barcodes")
    if not isinstance(data, list):
        raise ValueError(
            "JSON должен быть массивом штрихкодов или объектом с ключом barcodes"
        )
    rows: list[tuple[int, dict[str, Any]]] = []
    for index, item in enumerate(data, start=1):
        if not isinstance(item, dict):
            raise ValueError(f"элемент {index}: ожидался объект с полями штрихкода")
        rows.append((index, item))
    return rows


def read_file(path: Path) -> list[BarcodeRow]:
    """Читает и проверяет JSON/CSV; ошибка указывает номер строки."""
    if not path.is_file():
        raise FileNotFoundError(f"файл не найден: {path}")
    suffix = path.suffix.lower()
    if suffix == ".csv":
        raw_rows = _read_csv(path)
    elif suffix == ".json":
        raw_rows = _read_json(path)
    else:
        raise ValueError("поддерживаются файлы .csv и .json")
    return [parse_row(raw, line=line) for line, raw in raw_rows]


def _chunks(values: list[str], size: int = BATCH_SIZE) -> Iterator[list[str]]:
    for offset in range(0, len(values), size):
        yield values[offset : offset + size]


class BarcodeSink(PostgrestClient):
    """Публикация сортов и штрихкодов в Supabase."""

    def _fetch_beers(self, select: str) -> list[dict[str, Any]] | None:
        collected: list[dict[str, Any]] = []
        for offset in range(0, 100_000, _PAGE_SIZE):
            try:
                rows = self.get_rows(
                    "beers",
                    params={
                        "select": select,
                        "order": "id.asc",
                        "limit": str(_PAGE_SIZE),
                        "offset": str(offset),
                    },
                )
            except RuntimeError as exc:
                if "volume_ml" in select and "HTTP 400" in str(exc):
                    return None
                raise
            collected.extend(rows)
            if len(rows) < _PAGE_SIZE:
                return collected
        raise RuntimeError("Каталог Supabase превышает лимит безопасной загрузки.")

    def _load_catalog(self) -> list[dict[str, Any]]:
        select = (
            "id,name,brewery,style,abv,volume_ml,source,source_url,image_url"
        )
        rows = self._fetch_beers(select)
        if rows is None:
            self._volume_supported = False
            rows = self._fetch_beers(
                "id,name,brewery,style,abv,source,source_url,image_url"
            )
            if rows is None:
                rows = []
        else:
            self._volume_supported = True
        return [
            row
            for row in rows
            if isinstance(row.get("id"), str) and isinstance(row.get("name"), str)
        ]

    def _load_barcodes(
        self, barcodes: list[str]
    ) -> dict[str, tuple[str, int | None]]:
        existing: dict[str, tuple[str, int | None]] = {}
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
                existing[barcode] = (
                    beer_id,
                    volume if isinstance(volume, int) else None,
                )
        return existing

    @staticmethod
    def _resolve_existing(
        catalog: list[dict[str, Any]], row: BarcodeRow
    ) -> dict[str, Any] | None:
        name_key = fold(row.name)
        brewery_key = fold(row.brewery)
        by_name = [
            beer for beer in catalog if fold(str(beer.get("name", ""))) == name_key
        ]

        for beer in by_name:
            if fold(str(beer.get("brewery") or "")) == brewery_key:
                return beer

        # Пустая пивоварня в существующей карточке или в строке импорта:
        # сопоставляем, только если название однозначно указывает на один сорт.
        if len(by_name) == 1:
            existing_brewery = fold(str(by_name[0].get("brewery") or ""))
            if not existing_brewery or not brewery_key:
                return by_name[0]
        return None

    @staticmethod
    def _new_beer_id(row: BarcodeRow) -> str:
        return str(
            uuid.uuid5(
                _NAMESPACE,
                f"craftbuddy:{row.source}:{fold(row.name)}:{fold(row.brewery)}",
            )
        )

    def _create_beer(self, row: BarcodeRow) -> dict[str, Any]:
        beer: dict[str, Any] = {
            "id": self._new_beer_id(row),
            "name": row.name,
            "brewery": row.brewery,
            "style": row.style,
            "source": row.source,
            "source_url": row.source_url or "",
            "image_url": row.image_url or "",
        }
        if row.abv is not None:
            beer["abv"] = row.abv
        if row.volume_ml is not None and getattr(self, "_volume_supported", False):
            beer["volume_ml"] = row.volume_ml
        return beer

    def _enrich_beer(
        self, existing: dict[str, Any], row: BarcodeRow
    ) -> dict[str, Any] | None:
        """Дополняет только пустые поля карточки, не затирая известные."""
        desired: dict[str, Any] = {
            "brewery": row.brewery,
            "style": row.style,
            "source_url": row.source_url,
            "image_url": row.image_url,
        }
        updates: dict[str, Any] = {}
        for field_name, value in desired.items():
            current = existing.get(field_name)
            if value and (current is None or current == ""):
                updates[field_name] = value
        if row.abv is not None and existing.get("abv") is None:
            updates["abv"] = row.abv
        if (
            row.volume_ml is not None
            and existing.get("volume_ml") is None
            and getattr(self, "_volume_supported", False)
        ):
            updates["volume_ml"] = row.volume_ml
        if not updates:
            return None
        for key, value in updates.items():
            existing[key] = value
        return {"id": existing["id"], **updates}

    def upsert(
        self, rows: list[BarcodeRow], *, dry_run: bool = False
    ) -> ImportCounts:
        if not rows:
            return ImportCounts()

        catalog = self._load_catalog()
        existing_barcodes = self._load_barcodes(
            sorted({row.barcode for row in rows})
        )
        new_beers: dict[str, dict[str, Any]] = {}
        beer_patches: list[dict[str, Any]] = []
        new_barcodes: dict[str, dict[str, Any]] = {}
        barcode_patches: list[dict[str, Any]] = []
        conflicts: list[str] = []
        unchanged = 0
        skipped = 0

        for row in rows:
            beer = self._resolve_existing(catalog, row)
            if beer is None:
                beer = new_beers.get(self._new_beer_id(row))
                if beer is None:
                    beer = self._create_beer(row)
                    new_beers[beer["id"]] = beer
                    catalog.append(beer)
            else:
                patch = self._enrich_beer(beer, row)
                if patch is not None:
                    beer_patches.append(patch)

            beer_id = beer["id"]
            existing = existing_barcodes.get(row.barcode)
            if existing is None:
                row_data: dict[str, Any] = {
                    "barcode": row.barcode,
                    "beer_id": beer_id,
                    "volume_ml": row.volume_ml,
                }
                new_barcodes[row.barcode] = row_data
                existing_barcodes[row.barcode] = (beer_id, row.volume_ml)
                continue

            existing_beer_id, existing_volume = existing
            if existing_beer_id != beer_id:
                skipped += 1
                if row.barcode not in conflicts:
                    conflicts.append(row.barcode)
                continue
            if existing_volume is None and row.volume_ml is not None:
                barcode_patches.append(
                    {"barcode": row.barcode, "volume_ml": row.volume_ml}
                )
                existing_barcodes[row.barcode] = (beer_id, row.volume_ml)
            else:
                unchanged += 1

        if not dry_run:
            if new_beers:
                self.post_rows("beers", list(new_beers.values()))
            if beer_patches:
                self.patch_rows("beers", beer_patches)
            if new_barcodes:
                self.post_rows(
                    "beer_barcodes",
                    list(new_barcodes.values()),
                    on_conflict="barcode",
                )
            if barcode_patches:
                self.patch_rows(
                    "beer_barcodes", barcode_patches, key="barcode"
                )

        return ImportCounts(
            beers_created=len(new_beers),
            barcodes_created=len(new_barcodes),
            barcodes_updated=len(barcode_patches),
            unchanged=unchanged,
            skipped=skipped,
            conflicts=tuple(conflicts),
        )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.barcodes",
        description="Импорт штрихкодов и сортов пива в Supabase.",
    )
    parser.add_argument(
        "--file",
        required=True,
        type=Path,
        help="файл .json или .csv со штрихкодами",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="посчитать изменения, но ничего не записывать",
    )
    args = parser.parse_args(argv)

    try:
        rows = read_file(args.file)
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"Не удалось прочитать файл: {exc}", file=sys.stderr)
        return 1

    key = settings.supabase_service_role_key.get_secret_value()
    try:
        sink = BarcodeSink(settings.supabase_url, key)
    except ValueError as exc:
        print(f"Ошибка конфигурации Supabase: {exc}", file=sys.stderr)
        return 1

    with sink:
        print(f"Supabase: {sink.host}")
        print(f"Строк в файле: {len(rows)}")
        try:
            counts = sink.upsert(rows, dry_run=args.dry_run)
        except Exception as exc:
            print(f"Импорт не выполнен: {exc}", file=sys.stderr)
            return 1

    print(
        f"новых сортов {counts.beers_created}, новых штрихкодов "
        f"{counts.barcodes_created}, обновлено штрихкодов "
        f"{counts.barcodes_updated}, без изменений {counts.unchanged}, "
        f"пропущено {counts.skipped}"
    )
    if counts.conflicts:
        shown = ", ".join(counts.conflicts[:_MAX_SHOWN_CONFLICTS])
        tail = " …" if len(counts.conflicts) > _MAX_SHOWN_CONFLICTS else ""
        print(
            f"Штрихкоды, уже привязанные к другому сорту: {shown}{tail}. "
            "Они не перезаписаны.",
            file=sys.stderr,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
