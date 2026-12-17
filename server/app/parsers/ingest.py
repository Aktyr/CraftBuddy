from __future__ import annotations

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Beer, BeerReview, new_id
from . import beernews, otzovik, pivo, profibeer, winestyle
from .base import ParsedReview
from .snapshot import load_snapshot, save_snapshot

ADAPTERS = {
    pivo.SOURCE: pivo,
    winestyle.SOURCE: winestyle,
    otzovik.SOURCE: otzovik,
    profibeer.SOURCE: profibeer,
    beernews.SOURCE: beernews,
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


def fetch_url(url: str) -> str:
    """Тянет живую страницу по адресу. Ошибки сети пробрасываются вызывающему."""
    response = httpx.get(url, headers=HEADERS, timeout=30, follow_redirects=True)
    response.raise_for_status()
    return response.text


def fetch(source: str) -> str:
    """Тянет главную страницу источника (листинг, категорию или RSS)."""
    return fetch_url(ADAPTERS[source].LIST_URL)


def collect(source: str, *, live: bool = False, refresh: bool = False) -> list[ParsedReview]:
    """Возвращает отзывы источника: из сети или из коммитимого снапшота."""
    adapter = ADAPTERS[source]
    if live:
        # Источники вроде winestyle и otzovik обходят несколько страниц:
        # у них есть собственный сборщик, которому передаётся загрузчик.
        collect_live = getattr(adapter, "collect_live", None)
        if collect_live is not None:
            return collect_live(fetch_url, refresh=refresh)
        html = fetch(source)
        if refresh:
            save_snapshot(source, html)
        return adapter.parse(html)
    return adapter.parse(load_snapshot(source))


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
            brewery=item.brewery or "",
            style=item.style or "",
            abv=item.abv if item.abv is not None else 0,
            volume_ml=item.volume_ml,
        )
        db.add(beer)
        db.flush()
        return beer.id

    # Пустые поля дополняем, но никогда не затираем уже известные значения.
    if item.image_url and not beer.image_url:
        beer.image_url = item.image_url
    if item.brewery and not beer.brewery:
        beer.brewery = item.brewery
    if item.style and not beer.style:
        beer.style = item.style
    if item.abv is not None and not beer.abv:
        beer.abv = item.abv
    if item.volume_ml is not None and not beer.volume_ml:
        beer.volume_ml = item.volume_ml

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
