from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Beer, BeerReview
from ..schemas import ReviewOut

router = APIRouter(prefix="/reviews", tags=["reviews"])


@router.get("", response_model=list[ReviewOut])
def list_reviews(
    beer_id: str | None = None,
    source: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[ReviewOut]:
    """Лента отзывов парсера.

    Свежие сверху, обзоры без даты — в конце: иначе журнальные обзоры
    pivo.by с пустым ``published_at`` вытеснили бы отзывы с датами.
    Название сорта подтягивается из каталога, чтобы клиенту не нужен был
    отдельный запрос за каждым отзывом.
    """
    stmt = (
        select(BeerReview, Beer.name)
        .outerjoin(Beer, Beer.id == BeerReview.beer_id)
        .order_by(
            BeerReview.published_at.is_(None),
            BeerReview.published_at.desc(),
        )
        .limit(limit)
    )
    if beer_id:
        stmt = stmt.where(BeerReview.beer_id == beer_id)
    if source:
        stmt = stmt.where(BeerReview.source == source)

    return [
        ReviewOut.model_validate(review).model_copy(
            update={"beer_name": beer_name}
        )
        for review, beer_name in db.execute(stmt)
    ]
