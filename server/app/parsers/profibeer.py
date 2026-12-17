"""Новости и статьи о пиве с profibeer.ru через RSS-ленту портала."""

from __future__ import annotations

from .base import ParsedReview
from .rss import parse_feed

SOURCE = "profibeer.ru"
BASE_URL = "https://profibeer.ru"
LIST_URL = f"{BASE_URL}/rss/general/"
AUTHOR = "Редакция Profibeer"


def parse(xml: str) -> list[ParsedReview]:
    return parse_feed(xml, source=SOURCE, author=AUTHOR)
