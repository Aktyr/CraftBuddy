from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..checkin_store import upsert_checkin
from ..db import get_db
from ..deps import get_current_user
from ..models import Checkin, User, now_ms
from ..schemas import CheckinIn, CheckinOut
from ..serializers import checkin_to_out

router = APIRouter(prefix="/checkins", tags=["checkins"])


@router.get("", response_model=list[CheckinOut])
def list_checkins(
    since: int = 0,
    limit: int = 1000,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CheckinOut]:
    """Чекины пользователя, изменённые после `since`. Удалённые отдаём как tombstone."""
    stmt = (
        select(Checkin)
        .where(Checkin.user_id == user.id, Checkin.updated_at > since)
        .order_by(Checkin.timestamp.desc())
        .limit(min(limit, 5000))
    )
    return [checkin_to_out(checkin) for checkin in db.scalars(stmt)]


@router.post("", response_model=CheckinOut, status_code=status.HTTP_201_CREATED)
def create_checkin(
    payload: CheckinIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CheckinOut:
    return checkin_to_out(upsert_checkin(db, user, payload))


@router.delete("/{checkin_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_checkin(
    checkin_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Мягкое удаление: tombstone доедет до других устройств при синхронизации."""
    checkin = db.get(Checkin, checkin_id)
    if checkin is None or checkin.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Checkin not found")

    checkin.deleted_at = now_ms()
    checkin.updated_at = now_ms()
    db.commit()
    return None
