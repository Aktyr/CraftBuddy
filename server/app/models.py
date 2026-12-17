from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    BigInteger,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def new_id() -> str:
    return uuid.uuid4().hex


def now_ms() -> int:
    return int(datetime.now(timezone.utc).timestamp() * 1000)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    vk_id: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    first_name: Mapped[str] = mapped_column(String(100), default="")
    last_name: Mapped[str] = mapped_column(String(100), default="")
    # Дата рождения из VK в формате DD.MM.YYYY — по ней сервер считает возраст
    birthday: Mapped[str] = mapped_column(String(10), default="")
    gender: Mapped[str] = mapped_column(String(10), default="male")
    photo_url: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[int] = mapped_column(BigInteger, default=now_ms)
    last_login_at: Mapped[int] = mapped_column(BigInteger, default=now_ms)


class Profile(Base):
    __tablename__ = "profiles"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    weight_kg: Mapped[float] = mapped_column(Float, default=70)
    gender: Mapped[str] = mapped_column(String(10), default="male")
    preferred_glass: Mapped[str] = mapped_column(String(20), default="tulip")
    xp: Mapped[int] = mapped_column(Integer, default=0)
    level: Mapped[int] = mapped_column(Integer, default=1)
    companion_skin: Mapped[str] = mapped_column(String(40), default="classic")
    updated_at: Mapped[int] = mapped_column(BigInteger, default=now_ms)


class Checkin(Base):
    __tablename__ = "checkins"

    # id приходит с клиента, поэтому запись идемпотентна при повторной отправке
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    beer_id: Mapped[str | None] = mapped_column(String(64))
    beer_name: Mapped[str] = mapped_column(String(200))
    brewery: Mapped[str | None] = mapped_column(String(200))
    beer_type: Mapped[str] = mapped_column(String(20), default="light")
    abv: Mapped[float] = mapped_column(Float, default=0)
    volume_ml: Mapped[float] = mapped_column(Float, default=0)
    rating: Mapped[float] = mapped_column(Float, default=0)
    glass_type: Mapped[str] = mapped_column(String(20), default="pint")
    taste_tags: Mapped[list] = mapped_column(JSON, default=list)
    note: Mapped[str | None] = mapped_column(Text)
    place_name: Mapped[str | None] = mapped_column(String(200))
    lat: Mapped[float | None] = mapped_column(Float)
    lon: Mapped[float | None] = mapped_column(Float)
    barcode: Mapped[str | None] = mapped_column(String(64))
    # Время употребления на клиенте
    timestamp: Mapped[int] = mapped_column(BigInteger, index=True)
    # Служебные поля синхронизации
    updated_at: Mapped[int] = mapped_column(BigInteger, default=now_ms)
    deleted_at: Mapped[int | None] = mapped_column(BigInteger)


class Beer(Base):
    __tablename__ = "beers"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=new_id)
    barcode: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200), index=True)
    brewery: Mapped[str] = mapped_column(String(200), default="")
    style: Mapped[str] = mapped_column(String(100), default="")
    abv: Mapped[float] = mapped_column(Float, default=0)
    # Объём бутылки в миллилитрах со страницы товара; для старых сортов пусто.
    volume_ml: Mapped[int | None] = mapped_column(Integer)
    ibu: Mapped[float | None] = mapped_column(Float)
    rating: Mapped[float | None] = mapped_column(Float)
    rating_count: Mapped[int] = mapped_column(Integer, default=0)
    source: Mapped[str] = mapped_column(String(50), default="")
    source_url: Mapped[str] = mapped_column(String(500), default="")
    image_url: Mapped[str] = mapped_column(String(500), default="")


class BeerReview(Base):
    __tablename__ = "beer_reviews"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=new_id)
    beer_id: Mapped[str | None] = mapped_column(
        ForeignKey("beers.id", ondelete="CASCADE"), index=True
    )
    source: Mapped[str] = mapped_column(String(50), default="")
    author: Mapped[str] = mapped_column(String(200), default="")
    rating: Mapped[float | None] = mapped_column(Float)
    text: Mapped[str] = mapped_column(Text, default="")
    published_at: Mapped[int | None] = mapped_column(BigInteger)
    source_url: Mapped[str] = mapped_column(String(500), default="")


class PkceSession(Base):
    """Связка state → code_verifier на время редиректа в VK."""

    __tablename__ = "pkce_sessions"

    state: Mapped[str] = mapped_column(String(128), primary_key=True)
    code_verifier: Mapped[str] = mapped_column(String(128))
    platform: Mapped[str] = mapped_column(String(20), default="native")
    # Адрес возврата, который клиент прислал при старте (уже проверенный)
    return_url: Mapped[str | None] = mapped_column(String(500))
    # "vk" — настоящий VK ID, "demo" — заглушка MOCK_VK. Callback не должен
    # угадывать режим по коду: так демо не подменит настоящий вход.
    mode: Mapped[str] = mapped_column(String(10), default="vk")
    created_at: Mapped[int] = mapped_column(BigInteger, default=now_ms)


class AuthTicket(Base):
    """Одноразовый тикет, чтобы не таскать JWT в URL при возврате из VK."""

    __tablename__ = "auth_tickets"

    ticket: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    platform: Mapped[str] = mapped_column(String(20), default="native")
    expires_at: Mapped[int] = mapped_column(BigInteger)
