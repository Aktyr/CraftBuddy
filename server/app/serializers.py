from .models import Checkin, Profile, User
from .schemas import CheckinOut, ProfileOut, UserOut


def user_to_out(user: User, profile: Profile | None) -> UserOut:
    return UserOut(
        id=user.id,
        first_name=user.first_name,
        last_name=user.last_name,
        birthday=user.birthday,
        gender=user.gender,
        photo_url=user.photo_url,
        profile=ProfileOut.model_validate(profile) if profile else None,
    )


def checkin_to_out(checkin: Checkin) -> CheckinOut:
    return CheckinOut(
        id=checkin.id,
        beer_name=checkin.beer_name,
        volume_ml=checkin.volume_ml,
        abv=checkin.abv,
        rating=checkin.rating,
        glass_type=checkin.glass_type,
        beer_type=checkin.beer_type,
        taste_tags=checkin.taste_tags or [],
        timestamp=checkin.timestamp,
        scanned_barcode=checkin.barcode,
        beer_id=checkin.beer_id,
        brewery=checkin.brewery,
        note=checkin.note,
        place_name=checkin.place_name,
        lat=checkin.lat,
        lon=checkin.lon,
        updated_at=checkin.updated_at,
        deleted_at=checkin.deleted_at,
    )
