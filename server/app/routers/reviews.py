from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Beer, BeerReview
from ..schemas import BeerReviewsOut, ReviewOut, ReviewStatsOut

router = APIRouter(prefix="/reviews", tags=["reviews"])

# Сколько отзывов максимум отдаём за один запрос
MAX_LIMIT = 200


def _search_pattern(query: str) -> str:
    """LIKE-шаблон по тексту в нижнем регистре (см. ``register_sqlite_functions``)."""
    return f"%{query.strip().casefold()}%"


@router.get("", response_model=list[ReviewOut])
def list_reviews(
    beer_id: str | None = None,
    source: str | None = None,
    q: str | None = Query(default=None, max_length=100),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=MAX_LIMIT),
    db: Session = Depends(get_db),
) -> list[ReviewOut]:
    """Лента отзывов парсера с поиском и постраничной выдачей.

    Свежие сверху, обзоры без даты — в конце: иначе журнальные обзоры
    pivo.by с пустым ``published_at`` вытеснили бы отзывы с датами.
    Название сорта подтягивается из каталога, чтобы клиенту не нужен был
    отдельный запрос за каждым отзывом.
    """
    stmt = (
        select(BeerReview, Beer.name, Beer.brewery, Beer.style)
        .outerjoin(Beer, Beer.id == BeerReview.beer_id)
        .order_by(
            BeerReview.published_at.is_(None),
            BeerReview.published_at.desc(),
            BeerReview.id,
        )
        .offset(offset)
        .limit(limit)
    )
    if beer_id:
        stmt = stmt.where(BeerReview.beer_id == beer_id)
    if source:
        stmt = stmt.where(BeerReview.source == source)
    if q and q.strip():
        pattern = _search_pattern(q)
        stmt = stmt.where(
            or_(
                func.casefold(BeerReview.text).like(pattern),
                func.casefold(BeerReview.author).like(pattern),
                func.casefold(Beer.name).like(pattern),
            )
        )

    return [
        ReviewOut.model_validate(review).model_copy(
            update={
                "beer_name": beer_name,
                "brewery": brewery or None,
                "style": style or None,
            }
        )
        for review, beer_name, brewery, style in db.execute(stmt)
    ]


@router.get("/stats", response_model=ReviewStatsOut)
def review_stats(db: Session = Depends(get_db)) -> ReviewStatsOut:
    """Сколько отзывов спарсено: всего и по каждому источнику."""
    rows = db.execute(
        select(BeerReview.source, func.count(BeerReview.id)).group_by(
            BeerReview.source
        )
    ).all()
    by_source = {source: count for source, count in rows}
    return ReviewStatsOut(total=sum(by_source.values()), by_source=by_source)


@router.get("/beers", response_model=list[BeerReviewsOut])
def review_beers(
    q: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=100, ge=1, le=MAX_LIMIT),
    db: Session = Depends(get_db),
) -> list[BeerReviewsOut]:
    """Сорта, о которых есть отзывы, со средней оценкой и количеством.

    В группы попадают только отзывы, привязанные к каталогу: журнальные
    обзоры pivo.by рассказывают о рынке в целом, а не о конкретном сорте.
    """
    last_published = func.max(BeerReview.published_at)
    stmt = (
        select(
            Beer.id,
            Beer.name,
            Beer.brewery,
            Beer.style,
            func.count(BeerReview.id),
            func.avg(BeerReview.rating),
            last_published,
        )
        .join(Beer, Beer.id == BeerReview.beer_id)
        .group_by(Beer.id, Beer.name, Beer.brewery, Beer.style)
        .order_by(last_published.is_(None), last_published.desc(), Beer.name)
        .limit(limit)
    )
    if q and q.strip():
        stmt = stmt.where(func.casefold(Beer.name).like(_search_pattern(q)))

    return [
        BeerReviewsOut(
            beer_id=beer_id,
            beer_name=beer_name,
            brewery=brewery or None,
            style=style or None,
            review_count=review_count,
            avg_rating=float(avg_rating) if avg_rating is not None else None,
            last_published_at=last_published_at,
        )
        for (
            beer_id,
            beer_name,
            brewery,
            style,
            review_count,
            avg_rating,
            last_published_at,
        ) in db.execute(stmt)
    ]
