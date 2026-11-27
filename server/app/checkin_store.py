from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from .models import Checkin, User, now_ms
from .schemas import CheckinIn


def upsert_checkin(db: Session, user: User, payload: CheckinIn) -> Checkin:
    """Идемпотентно применяет чекин клиента: повторная отправка не создаёт дубль."""
    existing = db.get(Checkin, payload.id)

    if existing is not None:
        if existing.user_id != user.id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Checkin belongs to another user")
        # Клиент прислал заведомо устаревшую версию — оставляем серверную
        if payload.updated_at is not None and payload.updated_at < existing.updated_at:
            return existing

    checkin = existing or Checkin(id=payload.id, user_id=user.id)
    checkin.beer_name = payload.beer_name
    checkin.volume_ml = payload.volume_ml
    checkin.abv = payload.abv
    checkin.rating = payload.rating
    checkin.glass_type = payload.glass_type
    checkin.beer_type = payload.beer_type
    checkin.taste_tags = list(payload.taste_tags)
    checkin.timestamp = payload.timestamp
    checkin.barcode = payload.scanned_barcode
    checkin.beer_id = payload.beer_id
    checkin.brewery = payload.brewery
    checkin.note = payload.note
    checkin.place_name = payload.place_name
    checkin.lat = payload.lat
    checkin.lon = payload.lon
    checkin.deleted_at = payload.deleted_at
    checkin.updated_at = now_ms()

    if existing is None:
        db.add(checkin)

    db.commit()
    db.refresh(checkin)
    return checkin
