from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    """Тело запросов и ответов — в camelCase, как в TypeScript-клиенте."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class ProfileOut(ApiModel):
    weight_kg: float
    gender: str
    preferred_glass: str
    xp: int
    level: int
    companion_skin: str
    updated_at: int


class UserOut(ApiModel):
    id: str
    first_name: str
    last_name: str
    birthday: str
    gender: str
    photo_url: str
    profile: ProfileOut | None = None


class CheckinIn(ApiModel):
    id: str = Field(min_length=1, max_length=64)
    beer_name: str
    volume_ml: float = Field(ge=0, le=5000)
    abv: float = Field(ge=0, le=100)
    rating: float = Field(default=0, ge=0, le=5)
    glass_type: str = "pint"
    beer_type: str = "light"
    taste_tags: list[str] = Field(default_factory=list)
    timestamp: int
    scanned_barcode: str | None = None
    beer_id: str | None = None
    brewery: str | None = None
    note: str | None = None
    place_name: str | None = None
    lat: float | None = None
    lon: float | None = None
    updated_at: int | None = None
    deleted_at: int | None = None


class CheckinOut(CheckinIn):
    updated_at: int
    deleted_at: int | None = None


class BeerOut(ApiModel):
    id: str
    barcode: str | None
    name: str
    brewery: str
    style: str
    abv: float
    ibu: float | None
    rating: float | None
    rating_count: int
    source: str
    source_url: str
    image_url: str


class ReviewOut(ApiModel):
    id: str
    beer_id: str | None
    # Название сорта из каталога: у журнальных обзоров его нет
    beer_name: str | None = None
    source: str
    author: str
    rating: float | None
    text: str
    published_at: int | None
    source_url: str


class ReviewStatsOut(ApiModel):
    """Сводка по всей ленте: сколько отзывов всего и по источникам."""

    total: int
    by_source: dict[str, int]


class BeerReviewsOut(ApiModel):
    """Отзывы, сгруппированные по сорту из каталога."""

    beer_id: str
    beer_name: str
    review_count: int
    avg_rating: float | None
    last_published_at: int | None


class StartRequest(ApiModel):
    # state и code_verifier генерирует сервер: клиенту они не нужны,
    # а verifier не должен попадать в браузер
    platform: Literal["native", "web"] = "native"
    # Адрес, куда вернуть пользователя после VK. Клиент знает его точнее
    # сервера (в Expo Go хост и порт динамические), но сервер проверяет его
    # по белому списку и без него берёт значение из настроек.
    return_url: str | None = Field(default=None, max_length=500)
    # "vk" — настоящий VK ID, "demo" — отладочный вход без VK (MOCK_VK).
    # Режим явный, чтобы демо-кнопка не подменяла реальный вход.
    mode: Literal["vk", "demo"] = "vk"


class StartResponse(ApiModel):
    authorize_url: str
    # Куда сервер вернёт пользователя. Клиент берёт адрес отсюда, чтобы
    # openAuthSessionAsync ждал ровно тот deep link, на который настроен сервер
    redirect_url: str


class TicketRequest(ApiModel):
    ticket: str = Field(min_length=8, max_length=64)


class NativeAuthRequest(ApiModel):
    """Код от VK ID Android SDK вместе с PKCE-параметрами клиента.

    ``device_id`` и ``state`` приходят из callback ``onAuthCode``; сервер
    использует их при обмене кода на access token.
    """

    code: str = Field(min_length=8, max_length=512)
    code_verifier: str = Field(min_length=43, max_length=128)
    device_id: str = Field(min_length=1, max_length=128)
    state: str | None = Field(default=None, max_length=128)


class RefreshRequest(ApiModel):
    refresh_token: str


class TokenResponse(ApiModel):
    access_token: str
    refresh_token: str
    user: UserOut


class ProfilePatch(ApiModel):
    weight_kg: float | None = Field(default=None, ge=30, le=300)
    gender: Literal["male", "female"] | None = None
    preferred_glass: str | None = Field(default=None, max_length=20)
    companion_skin: str | None = Field(default=None, max_length=40)


class SyncRequest(ApiModel):
    since: int = 0
    checkins: list[CheckinIn] = Field(default_factory=list)


class SyncResponse(ApiModel):
    server_time: int
    checkins: list[CheckinOut]
