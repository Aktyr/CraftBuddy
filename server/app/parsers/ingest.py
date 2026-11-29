from __future__ import annotations

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Beer, BeerReview, new_id
from . import pivo, winestyle
from .base import ParsedReview
from .snapshot import load_snapshot, save_snapshot

ADAPTERS = {
    pivo.SOURCE: pivo,
    winestyle.SOURCE: winestyle,
}

# Сайты отдают полную страницу только браузерному клиенту:
# без User-Agent winestyle.ru отвечает 403
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
    ),
    "Accept-Language": "ru-RU,ru;q=0.9",
}


def fetch(source: str) -> str:
    """Тянет живую страницу источника. Ошибки сети пробрасываются вызывающему."""
    adapter = ADAPTERS[source]
    response = httpx.get(adapter.LIST_URL, headers=HEADERS, timeout=30, follow_redirects=True)
    response.raise_for_status()
    return response.text


def collect(source: str, *, live: bool = False, refresh: bool = False) -> list[ParsedReview]:
    """Возвращает отзывы источника: из сети или из коммитимого снапшота."""
    if live:
        html = fetch(source)
        if refresh:
            save_snapshot(source, html)
    else:
        html = load_snapshot(source)
    return ADAPTERS[source].parse(html)


def _resolve_beer(db: Session, item: ParsedReview) -> str | None:
    """Каталог привязывает отзыв к товару: находим сорт или заводим новый."""
    if not item.beer_name:
        return None

    beer = db.scalar(
        select(Beer).where(Beer.name == item.beer_name, Beer.source == item.source)
    )
    if beer is None:
        beer = Beer(
            id=new_id(),
            name=item.beer_name,
            source=item.source,
            source_url=item.beer_url or item.source_url,
            image_url=item.image_url or "",
        )
        db.add(beer)
        db.flush()
    elif item.image_url and not beer.image_url:
        beer.image_url = item.image_url

    return beer.id


def upsert(db: Session, items: list[ParsedReview]) -> tuple[int, int]:
    """Идемпотентно применяет отзывы. Возвращает (новые, обновлённые)."""
    created = 0
    updated = 0

    for item in items:
        review = db.get(BeerReview, item.key)
        beer_id = _resolve_beer(db, item)

        if review is None:
            db.add(
                BeerReview(
                    id=item.key,
                    beer_id=beer_id,
                    source=item.source,
                    author=item.author,
                    rating=item.rating,
                    text=item.text,
                    published_at=item.published_at,
                    source_url=item.source_url,
                )
            )
            created += 1
            continue

        changed = False
        for field, value in (
            ("beer_id", beer_id),
            ("rating", item.rating),
            ("text", item.text),
            ("published_at", item.published_at),
            ("source_url", item.source_url),
        ):
            if value is not None and getattr(review, field) != value:
                setattr(review, field, value)
                changed = True
        updated += int(changed)

    db.commit()
    return created, updated


def ingest(
    db: Session,
    sources: list[str] | None = None,
    *,
    live: bool = False,
    refresh: bool = False,
) -> dict[str, tuple[int, int]]:
    result: dict[str, tuple[int, int]] = {}
    for source in sources or list(ADAPTERS):
        result[source] = upsert(db, collect(source, live=live, refresh=refresh))
    return result


def seed_if_empty(db: Session) -> bool:
    """Первый запуск: наполняем ленту из снапшотов, чтобы /reviews не был пустым."""
    if db.scalar(select(BeerReview.id).limit(1)) is not None:
        return False
    ingest(db)
    return True
