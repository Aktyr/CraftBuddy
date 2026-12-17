"""Пивные новости BeerNews.ru через стандартную RSS-ленту WordPress."""

from __future__ import annotations

from .base import ParsedReview
from .rss import parse_feed

SOURCE = "beernews.ru"
BASE_URL = "https://beernews.ru"
LIST_URL = f"{BASE_URL}/feed/"
AUTHOR = "Редакция BeerNews"


def parse(xml: str) -> list[ParsedReview]:
    return parse_feed(xml, source=SOURCE, author=AUTHOR)
