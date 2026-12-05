from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..checkin_store import upsert_checkin
from ..db import get_db
from ..deps import get_current_user
from ..models import Checkin, User, now_ms
from ..schemas import SyncRequest, SyncResponse
from ..serializers import checkin_to_out

router = APIRouter(tags=["sync"])


@router.post("/sync", response_model=SyncResponse)
def sync(
    payload: SyncRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SyncResponse:
    """Двусторонняя синхронизация: применяет локальные изменения и отдаёт серверные.

    `since` — момент последней успешной синхронизации. Всё, что изменилось позже,
    включая tombstones, вернётся клиенту.
    """
    # Курсор фиксируем до записи: всё, что изменено в этот же миллисекунд,
    # клиент получит ещё раз (merge идемпотентен), но ничего не потеряется
    sync_start = now_ms()

    for incoming in payload.checkins:
        upsert_checkin(db, user, incoming, commit=False)
    # Один коммит на весь пакет: клиент присылает историю целиком
    db.commit()

    rows = db.scalars(
        select(Checkin)
        .where(Checkin.user_id == user.id, Checkin.updated_at >= payload.since)
        .order_by(Checkin.updated_at)
    ).all()

    return SyncResponse(
        server_time=sync_start,
        checkins=[checkin_to_out(checkin) for checkin in rows],
    )
