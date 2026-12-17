"""Общий разбор RSS-лент (stdlib xml.etree + BeautifulSoup для очистки HTML)."""

from __future__ import annotations

import xml.etree.ElementTree as ET

from bs4 import BeautifulSoup

from .base import ParsedReview, clean_text, parse_rfc2822_date

_DESCRIPTION_LIMIT = 600


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _children(item: ET.Element, names: set[str]) -> list[ET.Element]:
    return [child for child in item if _local(child.tag) in names]


def _first_text(item: ET.Element, names: set[str]) -> str:
    for child in _children(item, names):
        text = (child.text or "").strip()
        if text:
            return text
    return ""


def _plain_text(html: str) -> str:
    if not html:
        return ""
    text = BeautifulSoup(html, "html.parser").get_text(" ")
    return clean_text(text)[:_DESCRIPTION_LIMIT]


def _image_url(item: ET.Element, html: str) -> str | None:
    for child in item:
        if _local(child.tag) == "enclosure" and child.get("url"):
            return str(child.get("url"))
        if _local(child.tag) == "content" and child.get("url"):
            return str(child.get("url"))
    if html:
        img = BeautifulSoup(html, "html.parser").select_one("img[src]")
        if img is not None and img.get("src"):
            return str(img["src"])
    return None


def parse_feed(
    xml: str,
    *,
    source: str,
    author: str,
    limit: int = 20,
) -> list[ParsedReview]:
    """RSS-лента → отзывы-обзоры: заголовок первой строкой, затем анонс."""
    root = ET.fromstring(xml)
    items = [node for node in root.iter() if _local(node.tag) == "item"][:limit]
    reviews: list[ParsedReview] = []

    for item in items:
        title = clean_text(_first_text(item, {"title"}))
        link = clean_text(_first_text(item, {"link", "guid"}))
        if not link:
            continue

        description = _first_text(item, {"description", "encoded"})
        summary = _plain_text(description)
        if title and summary and summary != title:
            text = f"{title}\n\n{summary}"
        else:
            text = title or summary
        if not text:
            continue

        reviews.append(
            ParsedReview(
                source=source,
                author=author,
                text=text,
                source_url=link,
                published_at=parse_rfc2822_date(_first_text(item, {"pubDate", "date"})),
                image_url=_image_url(item, description),
            )
        )

    return reviews
