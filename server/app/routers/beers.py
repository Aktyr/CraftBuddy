from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Beer
from ..schemas import BeerOut

router = APIRouter(prefix="/beers", tags=["beers"])


@router.get("", response_model=BeerOut)
def by_barcode(barcode: str, db: Session = Depends(get_db)) -> Beer:
    beer = db.scalar(select(Beer).where(Beer.barcode == barcode))
    if beer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Beer not found")
    return beer


@router.get("/search", response_model=list[BeerOut])
def search(
    q: str = Query(min_length=1, max_length=100),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> list[Beer]:
    pattern = f"%{q.strip().lower()}%"
    stmt = (
        select(Beer)
        .where(func.lower(Beer.name).like(pattern))
        .order_by(Beer.rating.desc().nullslast(), Beer.name)
        .limit(limit)
    )
    return list(db.scalars(stmt))
