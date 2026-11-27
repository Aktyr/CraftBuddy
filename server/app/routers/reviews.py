from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import BeerReview
from ..schemas import ReviewOut

router = APIRouter(prefix="/reviews", tags=["reviews"])


@router.get("", response_model=list[ReviewOut])
def list_reviews(
    beer_id: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[BeerReview]:
    stmt = select(BeerReview).order_by(BeerReview.published_at.desc()).limit(limit)
    if beer_id:
        stmt = stmt.where(BeerReview.beer_id == beer_id)
    return list(db.scalars(stmt))
