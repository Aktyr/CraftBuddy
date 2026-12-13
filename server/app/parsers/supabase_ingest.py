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
from urllib.parse import urlsplit

import httpx

from ..config import settings
from . import ingest
from .base import ParsedReview

_PAGE_SIZE = 1000
_BATCH_SIZE = 100


@dataclass(frozen=True)
class UpsertCounts:
    created: int = 0
    updated: int = 0
    unchanged: int = 0


def _auth_headers(key: str) -> dict[str, str]:
    """Заголовки PostgREST для legacy-JWT и новых secret-ключей.

    Новые ключи ``sb_secret_...`` передаются только в ``apikey``: они не JWT,
    и Supabase не рекомендует отправлять их в ``Authorization``.
    """
    headers = {"apikey": key, "Accept": "application/json"}
    if key.count(".") == 2:
        headers["Authorization"] = f"Bearer {key}"
    return headers


def _supabase_host(url: str) -> str:
    """Возвращает хост проекта и отсекает типичные ошибки копирования.

    Значение секрета часто приходит с лишними кавычками, пробелом или без
    схемы. В таком случае httpx падает на резолве имени, поэтому лучше сказать
    об этом прямо, чем показывать «Name or service not known».
    """
    parts = urlsplit(url.strip().strip('"').strip("'"))
    if parts.scheme != "https" or not parts.hostname:
        raise ValueError(
            "SUPABASE_URL должен быть вида https://<project-ref>.supabase.co "
            f"(получено {len(url.strip())} символов без корректного хоста)."
        )
    return parts.hostname


def _raise_for_status(response: httpx.Response, table: str) -> None:
    """Поднимает ошибку с телом ответа: лог Actions должен объяснять причину."""
    if response.is_success:
        return
    body = " ".join(response.text.split())[:300]
    raise RuntimeError(
        f"Supabase {table}: HTTP {response.status_code} — {body or 'пустой ответ'}"
    )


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


class SupabaseReviewSink:
    """Минимальный PostgREST-клиент для публикации каталога и отзывов."""

    def __init__(
        self,
        url: str,
        service_role_key: str,
        *,
        client: httpx.Client | None = None,
    ) -> None:
        if not url.strip():
            raise ValueError("SUPABASE_URL не задан.")
        if not service_role_key.strip():
            raise ValueError("SUPABASE_SERVICE_ROLE_KEY не задан.")

        self.host = _supabase_host(url)
        self._owns_client = client is None
        self._client = client or httpx.Client(
            # Ключи и URL из секретов GitHub часто приходят с переводом строки:
            # такой заголовок httpx отвергает ещё до запроса.
            base_url=f"{url.strip().rstrip('/')}/rest/v1/",
            headers=_auth_headers(service_role_key.strip()),
            timeout=30,
        )

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    def __enter__(self) -> SupabaseReviewSink:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def _get_rows(
        self, table: str, *, params: dict[str, str] | None = None
    ) -> list[dict[str, Any]]:
        response = self._client.get(table, params=params)
        _raise_for_status(response, table)
        rows = response.json()
        if not isinstance(rows, list) or not all(
            isinstance(row, dict) for row in rows
        ):
            raise ValueError(f"Supabase вернул неверный формат для {table}.")
        return rows

    def _post_rows(self, table: str, rows: list[dict[str, Any]]) -> None:
        for offset in range(0, len(rows), _BATCH_SIZE):
            batch = rows[offset : offset + _BATCH_SIZE]
            response = self._client.post(
                table,
                params={"on_conflict": "id"},
                json=batch,
                headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
            )
            _raise_for_status(response, table)

    def ping(self) -> None:
        """Проверяет доступ к базе и создаёт активность для Free-плана."""
        self._get_rows("beers", params={"select": "id", "limit": "1"})

    def _load_beer_catalog(self) -> dict[tuple[str, str], str]:
        catalog: dict[tuple[str, str], str] = {}
        for offset in range(0, 100_000, _PAGE_SIZE):
            rows = self._get_rows(
                "beers",
                params={
                    "select": "id,name,source",
                    "order": "id.asc",
                    "limit": str(_PAGE_SIZE),
                    "offset": str(offset),
                },
            )
            for row in rows:
                if (
                    isinstance(row.get("id"), str)
                    and isinstance(row.get("name"), str)
                    and isinstance(row.get("source"), str)
                ):
                    catalog.setdefault(
                        _beer_key(row["source"], row["name"]), row["id"]
                    )
            if len(rows) < _PAGE_SIZE:
                return catalog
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
        for item in named_items:
            name = item.beer_name.strip()
            key = _beer_key(item.source, name)
            if key in catalog or key in pending:
                continue

            beer_id = str(
                uuid.uuid5(
                    uuid.NAMESPACE_URL,
                    f"craftbuddy:{item.source}:{name.casefold()}",
                )
            )
            pending[key] = {
                "id": beer_id,
                "name": name,
                "brewery": "",
                "style": "",
                "source": item.source,
                "source_url": item.beer_url or item.source_url,
                "image_url": item.image_url or "",
            }
            catalog[key] = beer_id

        if pending:
            self._post_rows("beers", list(pending.values()))
        return catalog

    def _load_existing_reviews(
        self, items: list[ParsedReview]
    ) -> dict[str, dict[str, Any]]:
        existing: dict[str, dict[str, Any]] = {}
        ids = [item.key for item in items]
        for offset in range(0, len(ids), _BATCH_SIZE):
            batch = ids[offset : offset + _BATCH_SIZE]
            if not batch:
                continue
            rows = self._get_rows(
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
            self._post_rows("reviews", changed)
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
