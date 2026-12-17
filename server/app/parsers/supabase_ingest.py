"""Загрузка новых отзывов из адаптеров парсера в Supabase PostgREST.

Ключ service_role читается только из серверного окружения. Не запускайте
этот модуль из Expo-клиента и не добавляйте ключ в клиентские env-файлы.
"""

from __future__ import annotations

import argparse
import sys
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from ..config import settings
from ..postgrest import BATCH_SIZE as _BATCH_SIZE
from ..postgrest import PostgrestClient
from . import ingest
from .base import ParsedReview

_PAGE_SIZE = 1000


@dataclass(frozen=True)
class UpsertCounts:
    created: int = 0
    updated: int = 0
    unchanged: int = 0


def _beer_key(source: str, name: str) -> tuple[str, str]:
    return source, name.strip()


def _published_at(timestamp_ms: int | None) -> str | None:
    if timestamp_ms is None:
        return None
    return (
        datetime.fromtimestamp(timestamp_ms / 1000, tz=timezone.utc)
        .isoformat()
        .replace("+00:00", "Z")
    )


def _timestamp_key(value: str | None) -> datetime | None:
    if value is None:
        return None
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _same_review(existing: dict[str, Any], desired: dict[str, Any]) -> bool:
    fields = ("beer_id", "source", "author", "rating", "text", "source_url")
    return all(existing.get(field) == desired.get(field) for field in fields) and (
        _timestamp_key(existing.get("published_at"))
        == _timestamp_key(desired.get("published_at"))
    )


_BEER_COLUMNS = (
    "id,name,source,brewery,style,abv,source_url,image_url"
)
_BEER_COLUMNS_WITH_VOLUME = f"{_BEER_COLUMNS},volume_ml"


class SupabaseReviewSink(PostgrestClient):
    """Публикация каталога пива и отзывов в Supabase."""

    def _load_beer_catalog(
        self,
    ) -> dict[tuple[str, str], dict[str, Any]]:
        catalog: dict[tuple[str, str], dict[str, Any]] = {}
        rows = self._fetch_beers(_BEER_COLUMNS_WITH_VOLUME)
        if rows is None:
            self._volume_supported = False
            rows = self._fetch_beers(_BEER_COLUMNS)
            if rows is None:
                rows = []
        else:
            self._volume_supported = True

        for row in rows:
            if (
                isinstance(row.get("id"), str)
                and isinstance(row.get("name"), str)
                and isinstance(row.get("source"), str)
            ):
                catalog.setdefault(
                    _beer_key(row["source"], row["name"]), row
                )
        return catalog

    def _fetch_beers(self, select: str) -> list[dict[str, Any]] | None:
        """Читает каталог; ``None`` — если колонки объёма ещё нет в схеме."""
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
                # Миграция с beers.volume_ml могла ещё не применяться:
                # PostgREST отвечает 400 на неизвестную колонку в select.
                if "volume_ml" in select and "HTTP 400" in str(exc):
                    return None
                raise
            collected.extend(rows)
            if len(rows) < _PAGE_SIZE:
                return collected
        raise RuntimeError("Каталог Supabase превышает лимит безопасной загрузки.")

    def _resolve_beers(
        self, items: list[ParsedReview]
    ) -> dict[tuple[str, str], str]:
        named_items = [
            item for item in items if item.beer_name and item.beer_name.strip()
        ]
        if not named_items:
            return {}

        catalog = self._load_beer_catalog()
        pending: dict[tuple[str, str], dict[str, Any]] = {}
        patches: list[dict[str, Any]] = []

        for item in named_items:
            name = item.beer_name.strip()
            key = _beer_key(item.source, name)
            desired: dict[str, Any] = {}
            if item.brewery:
                desired["brewery"] = item.brewery.strip()
            if item.style:
                desired["style"] = item.style.strip()
            if item.abv is not None:
                desired["abv"] = item.abv
            if item.volume_ml is not None and getattr(
                self, "_volume_supported", False
            ):
                desired["volume_ml"] = item.volume_ml
            if item.image_url:
                desired["image_url"] = item.image_url
            url = item.beer_url or item.source_url
            if url:
                desired["source_url"] = url

            existing = catalog.get(key)
            if existing is None:
                beer_id = str(
                    uuid.uuid5(
                        uuid.NAMESPACE_URL,
                        f"craftbuddy:{item.source}:{name.casefold()}",
                    )
                )
                row: dict[str, Any] = {
                    "id": beer_id,
                    "name": name,
                    "brewery": "",
                    "style": "",
                    "source": item.source,
                    "source_url": url or "",
                    "image_url": "",
                }
                row.update(desired)
                pending[key] = row
                catalog[key] = row
                continue

            # Заполняем только пустые поля: уже известные данные не затираем
            # более бедной страницей листинга.
            updates: dict[str, Any] = {}
            for field, value in desired.items():
                current = existing.get(field)
                if field == "abv":
                    if current is None and value is not None:
                        updates[field] = value
                elif value and (current is None or current == ""):
                    updates[field] = value
            if updates:
                existing.update(updates)
                patches.append({"id": existing["id"], **updates})

        if pending:
            self.post_rows("beers", list(pending.values()))
        if patches:
            self.patch_rows("beers", patches)
        return {key: row["id"] for key, row in catalog.items()}

    def _load_existing_reviews(
        self, items: list[ParsedReview]
    ) -> dict[str, dict[str, Any]]:
        existing: dict[str, dict[str, Any]] = {}
        ids = [item.key for item in items]
        for offset in range(0, len(ids), _BATCH_SIZE):
            batch = ids[offset : offset + _BATCH_SIZE]
            if not batch:
                continue
            rows = self.get_rows(
                "reviews",
                params={
                    "select": (
                        "id,beer_id,source,author,rating,text,published_at,source_url"
                    ),
                    "id": f"in.({','.join(batch)})",
                    "limit": str(_BATCH_SIZE),
                },
            )
            existing.update(
                (row["id"], row) for row in rows if isinstance(row.get("id"), str)
            )
        return existing

    def upsert(self, items: list[ParsedReview]) -> UpsertCounts:
        if not items:
            return UpsertCounts()

        beer_ids = self._resolve_beers(items)
        desired: list[dict[str, Any]] = []
        for item in items:
            beer_id = (
                beer_ids.get(_beer_key(item.source, item.beer_name.strip()))
                if item.beer_name and item.beer_name.strip()
                else None
            )
            desired.append(
                {
                    "id": item.key,
                    "beer_id": beer_id,
                    "source": item.source,
                    "author": item.author,
                    "rating": item.rating,
                    "text": item.text,
                    "published_at": _published_at(item.published_at),
                    "source_url": item.source_url,
                }
            )

        existing = self._load_existing_reviews(items)
        changed: list[dict[str, Any]] = []
        created = 0
        updated = 0
        unchanged = 0
        for row in desired:
            old = existing.get(row["id"])
            if old is None:
                created += 1
                changed.append(row)
            elif _same_review(old, row):
                unchanged += 1
            else:
                updated += 1
                changed.append(row)

        if changed:
            self.post_rows("reviews", changed)
        return UpsertCounts(created, updated, unchanged)


def _collect(source: str, *, live: bool) -> list[ParsedReview]:
    """Читает источник, а при сбое live-загрузки откатывается на снапшот."""
    if not live:
        return ingest.collect(source, live=False)
    try:
        return ingest.collect(source, live=True)
    except Exception as exc:
        print(
            f"{source}: не удалось загрузить страницу ({exc}); беру снапшот.",
            file=sys.stderr,
        )
        return ingest.collect(source, live=False)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.parsers.supabase_ingest",
        description=__doc__,
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="получать текущие страницы источников, а не локальные снапшоты",
    )
    parser.add_argument(
        "--source",
        action="append",
        choices=sorted(ingest.ADAPTERS),
        help="ограничить источники (можно указать несколько раз)",
    )
    args = parser.parse_args(argv)

    sources = args.source or sorted(ingest.ADAPTERS)
    key = settings.supabase_service_role_key.get_secret_value()
    try:
        sink = SupabaseReviewSink(settings.supabase_url, key)
    except ValueError as exc:
        print(f"Ошибка конфигурации Supabase: {exc}", file=sys.stderr)
        return 1

    source_failures = 0
    with sink:
        # Хост печатаем до запросов: если имя не резолвится, сразу видно, куда
        # приложение пыталось пойти. Секретный ключ в лог не попадает.
        print(f"Supabase: {sink.host}")
        for source in sources:
            try:
                result = sink.upsert(_collect(source, live=args.live))
            except Exception as exc:
                source_failures += 1
                print(f"{source}: ошибка — {exc}", file=sys.stderr)
                continue
            print(
                f"{source}: новых {result.created}, обновлено {result.updated}, "
                f"без изменений {result.unchanged}"
            )

        # Даже если все источники недоступны, запрос к базе не даёт
        # Free-проекту Supabase уйти в паузу по неактивности.
        try:
            sink.ping()
        except Exception as exc:
            print(f"Не удалось проверить доступ к Supabase: {exc}", file=sys.stderr)
            return 1

    return 1 if source_failures == len(sources) else 0


if __name__ == "__main__":
    raise SystemExit(main())
