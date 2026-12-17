"""Адаптер отзывов о пиве с otzovik.com.

Категория пива отдаёт карточки товаров, а отзывы лежат на страницах
``/reviews/<slug>/`` в schema.org-разметке. Товары без отзывов пропускаются:
у них нет счётчика и открывать их незачем.
"""

from __future__ import annotations

import re
import sys
import time
from typing import Callable
from urllib.parse import urljoin

from bs4 import BeautifulSoup, Tag

from .base import ParsedReview, clean_text, parse_iso_date
from .snapshot import save_snapshot

SOURCE = "otzovik.com"
BASE_URL = "https://otzovik.com"
LIST_URL = f"{BASE_URL}/food/alcohol/beer/"

# Страница товара весит около 80 КБ; за один запуск берём несколько самых
# свежих карточек, чтобы не создавать лишнюю нагрузку на сайт.
MAX_PRODUCT_PAGES = 4
PRODUCT_DELAY_SECONDS = 0.4

_DIGITS = re.compile(r"\d+")


def _product_name(soup: BeautifulSoup) -> str | None:
    node = soup.select_one('h1 [itemprop="name"]') or soup.select_one("h1")
    name = clean_text(node.get_text(" ")) if node else ""
    return name or None


def _infer_style(name: str | None) -> str | None:
    """Стиль, который можно понять по названию товара (иначе пусто)."""
    lowered = (name or "").casefold()
    if "медовух" in lowered or "mead" in lowered:
        return "медовуха"
    if "пивной напиток" in lowered:
        return "пивной напиток"
    return None


def _review_text(review: Tag) -> str:
    title_el = review.select_one(".review-title")
    teaser_el = review.select_one('.review-teaser[itemprop="description"]')
    parts: list[str] = []
    title = clean_text(title_el.get_text(" ")) if title_el else ""
    if title:
        parts.append(title)
    body = clean_text(teaser_el.get_text(" ")) if teaser_el else ""
    if body:
        parts.append(body)
    for selector in (".review-plus", ".review-minus"):
        node = review.select_one(selector)
        extra = clean_text(node.get_text(" ")) if node else ""
        if extra:
            parts.append(extra)
    if title and len(parts) > 1:
        return f"{title}\n\n" + "\n".join(parts[1:])
    return "\n\n".join(parts)


def _review_url(review: Tag, base_url: str, fallback: str | None) -> str:
    link = review.find("link", attrs={"itemprop": "url"})
    href = link.get("href") if link is not None else None
    if not href:
        title_link = review.select_one("a.review-title[href]")
        href = title_link.get("href") if title_link is not None else None
    if href:
        return urljoin(base_url, str(href))
    return fallback or f"{base_url}/food/alcohol/beer/"


def parse(html: str, base_url: str = BASE_URL) -> list[ParsedReview]:
    """Разбирает страницу товара с отзывами ``[itemprop="review"]``."""
    soup = BeautifulSoup(html, "html.parser")
    nodes = soup.select('[itemprop="review"]')
    if not nodes:
        return []

    name = _product_name(soup)
    canonical = soup.select_one('link[rel="canonical"][href]')
    beer_url = urljoin(base_url, str(canonical["href"])) if canonical else None
    style = _infer_style(name)
    reviews: list[ParsedReview] = []

    for node in nodes:
        author_node = node.select_one('[itemprop="author"] [itemprop="name"]')
        author = clean_text(author_node.get_text(" ")) if author_node else ""
        if not author:
            author = "Посетитель"

        rating_node = node.select_one('[itemprop="reviewRating"] meta[itemprop="ratingValue"]')
        rating: float | None = None
        if rating_node is not None and rating_node.get("content") is not None:
            try:
                rating = float(str(rating_node["content"]).replace(",", "."))
            except ValueError:
                rating = None

        date_node = node.select_one('[itemprop="datePublished"]')
        date_raw = None
        if date_node is not None:
            date_raw = date_node.get("content") or date_node.get_text(" ")

        text = _review_text(node)
        if not text and rating is None:
            continue

        image = node.select_one(".review-thumbs img[src]")
        reviews.append(
            ParsedReview(
                source=SOURCE,
                author=author,
                text=text,
                source_url=_review_url(node, base_url, beer_url),
                rating=rating,
                published_at=parse_iso_date(clean_text(date_raw) if date_raw else None),
                beer_name=name,
                beer_url=beer_url,
                image_url=urljoin(base_url, str(image["src"])) if image else None,
                style=style,
            )
        )

    return reviews


def product_links(html: str, base_url: str = BASE_URL) -> list[str]:
    """Ссылки на товары категории, у которых есть хотя бы один отзыв."""
    soup = BeautifulSoup(html, "html.parser")
    links: list[str] = []
    seen: set[str] = set()

    for card in soup.select(".product-list .item"):
        link = card.select_one("a.product-name[href]")
        if link is None:
            continue
        counter = card.select_one("a.reviews-counter")
        if counter is None:
            continue
        match = _DIGITS.search(clean_text(counter.get_text(" ")).replace("\u00a0", " "))
        if match is None or int(match.group(0)) <= 0:
            continue
        url = urljoin(base_url, str(link["href"]))
        key = url.rstrip("/").lower()
        if key in seen:
            continue
        seen.add(key)
        links.append(url)

    return links


def collect_live(
    fetch_html: Callable[[str], str],
    *,
    refresh: bool = False,
    max_products: int = MAX_PRODUCT_PAGES,
    delay: float = PRODUCT_DELAY_SECONDS,
) -> list[ParsedReview]:
    """Обходит категорию пива и страницы товаров с отзывами."""
    category = fetch_html(LIST_URL)
    links = product_links(category)[:max_products]
    if not links:
        raise RuntimeError("В категории пива не найдено товаров с отзывами.")

    items: list[ParsedReview] = []
    first_html: str | None = None
    loaded = 0

    for index, url in enumerate(links):
        if index and delay > 0:
            time.sleep(delay)
        try:
            product_html = fetch_html(url)
        except Exception as exc:  # noqa: BLE001 — один товар может не открыться
            print(f"{SOURCE}: не удалось загрузить {url} ({exc})", file=sys.stderr)
            continue
        loaded += 1
        if first_html is None:
            first_html = product_html
        items.extend(parse(product_html))

    if loaded == 0:
        raise RuntimeError("Не удалось загрузить ни одну страницу товара otzovik.com.")

    if refresh and first_html is not None:
        save_snapshot(SOURCE, first_html)

    return items
