from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

_SPACES = re.compile(r"\s+")


def clean_text(value: str | None) -> str:
    """Схлопывает переносы и повторные пробелы: в HTML их бывает сколько угодно."""
    if not value:
        return ""
    return _SPACES.sub(" ", value).strip()


def parse_iso_date(value: str | None) -> int | None:
    """ISO-дата из разметки → миллисекунды UTC. Без времени берём полночь."""
    if not value:
        return None
    raw = value.strip()
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return int(parsed.timestamp() * 1000)


def parse_rfc2822_date(value: str | None) -> int | None:
    """Дата из RSS (``Wed, 16 Dec 2026 11:22:55 +0300``) → миллисекунды UTC."""
    if not value:
        return None
    try:
        parsed = parsedate_to_datetime(value.strip())
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return int(parsed.timestamp() * 1000)


@dataclass(frozen=True)
class ParsedReview:
    """Отзыв в виде, не зависящем от источника.

    ``beer_name`` заполняют каталоги вроде winestyle, где отзыв привязан к
    конкретному товару; для журнальных обзоров он остаётся пустым.
    Параметры сорта (``brewery``, ``style``, ``abv``, ``volume_ml``) приходят
    со страницы товара и заполняются, только если их удалось найти.
    """

    source: str
    author: str
    text: str
    source_url: str
    rating: float | None = None
    published_at: int | None = None
    beer_name: str | None = None
    beer_url: str | None = None
    image_url: str | None = None
    brewery: str | None = None
    style: str | None = None
    abv: float | None = None
    volume_ml: int | None = None

    @property
    def key(self) -> str:
        """Стабильный id: повторный парсинг той же страницы не плодит дубли."""
        payload = "|".join(
            (self.source, self.source_url, self.author, self.text)
        ).encode("utf-8")
        return hashlib.sha1(payload).hexdigest()[:32]
