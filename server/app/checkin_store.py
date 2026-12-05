from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from .models import Checkin, User, now_ms
from .schemas import CheckinIn


def _is_unchanged(existing: Checkin, payload: CheckinIn) -> bool:
    """Совпадает ли присланный чекин с уже сохранённым.

    Клиент отправляет всю локальную историю на каждый ``/sync``. Если считать
    такую отправку изменением, ``updated_at`` обновляется у всех записей, и
    сервер возвращает клиенту всю историю вместо одной изменённой строки —
    отсюда лишний трафик и полная перерисовка списка после каждого чекина.
    """
    return (
        existing.beer_name == payload.beer_name
        and existing.volume_ml == payload.volume_ml
        and existing.abv == payload.abv
        and existing.rating == payload.rating
        and existing.glass_type == payload.glass_type
        and existing.beer_type == payload.beer_type
        and list(existing.taste_tags or []) == list(payload.taste_tags)
        and existing.timestamp == payload.timestamp
        and existing.barcode == payload.scanned_barcode
        and existing.beer_id == payload.beer_id
        and existing.brewery == payload.brewery
        and existing.note == payload.note
        and existing.place_name == payload.place_name
        and existing.lat == payload.lat
        and existing.lon == payload.lon
        and existing.deleted_at == payload.deleted_at
    )


def upsert_checkin(
    db: Session,
    user: User,
    payload: CheckinIn,
    *,
    commit: bool = True,
) -> Checkin:
    """Идемпотентно применяет чекин клиента: повторная отправка не создаёт дубль.

    ``commit=False`` позволяет пакетной синхронизации сделать один коммит на
    весь запрос вместо транзакции на каждый чекин.
    """
    existing = db.get(Checkin, payload.id)

    if existing is not None:
        if existing.user_id != user.id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Checkin belongs to another user")
        # Клиент прислал заведомо устаревшую версию — оставляем серверную
        if payload.updated_at is not None and payload.updated_at < existing.updated_at:
            return existing
        # Та же версия уже сохранена: не трогаем updated_at
        if _is_unchanged(existing, payload):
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

    if commit:
        db.commit()
        db.refresh(checkin)
    else:
        db.flush()
    return checkin
