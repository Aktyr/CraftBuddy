from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import Profile, User, now_ms
from ..schemas import ProfileOut, ProfilePatch, UserOut
from ..serializers import user_to_out

router = APIRouter(tags=["profile"])


@router.get("/me", response_model=UserOut)
def read_me(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> UserOut:
    return user_to_out(user, db.get(Profile, user.id))


@router.patch("/me/profile", response_model=ProfileOut)
def update_profile(
    payload: ProfilePatch,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Profile:
    profile = db.get(Profile, user.id)
    if profile is None:
        profile = Profile(user_id=user.id)
        db.add(profile)

    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(profile, field, value)
    profile.updated_at = now_ms()

    # Пол в профиле и в аккаунте — один и тот же источник истины для формулы Видмарка
    if payload.gender is not None:
        user.gender = payload.gender

    db.commit()
    db.refresh(profile)
    return profile
