from __future__ import annotations

import re
import sys
import time
from dataclasses import dataclass, replace
from typing import Callable
from urllib.parse import urljoin

from bs4 import BeautifulSoup, Tag

from .base import ParsedReview, clean_text, parse_iso_date
from .snapshot import save_snapshot

SOURCE = "winestyle.ru"
BASE_URL = "https://winestyle.ru"
LIST_URL = f"{BASE_URL}/beer/reviews/"

# Сколько страниц товаров дочитываем за один live-запуск и какая пауза между
# ними: сайт отдаёт параметры только на странице товара, но не любит частые
# запросы и после серии отвечает 403. Ошибка одного товара не валит остальные.
MAX_PRODUCT_PAGES = 8
PRODUCT_DELAY_SECONDS = 0.5

_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
_SPACE_BEFORE_PUNCT = re.compile(r"\s+([,;])")


@dataclass(frozen=True)
class ProductInfo:
    """Параметры товара со страницы winestyle.ru."""

    name: str | None = None
    beer_url: str | None = None
    image_url: str | None = None
    brewery: str | None = None
    style: str | None = None
    abv: float | None = None
    volume_ml: int | None = None


def _meta(scope: Tag, prop: str) -> str | None:
    """Значение из schema.org-разметки: сайт кладёт его в meta content."""
    node = scope.select_one(f'meta[itemprop="{prop}"]')
    if node is not None and node.get("content"):
        return str(node["content"])
    holder = scope.select_one(f'[itemprop="{prop}"]')
    return clean_text(holder.get_text()) if holder else None


def _author(review: Tag) -> str:
    """Имя автора лежит в meta внутри span[itemprop=author], а не в тексте."""
    name = review.select_one('[itemprop="author"] meta[itemprop="name"]')
    if name is not None and name.get("content"):
        return clean_text(str(name["content"]))
    holder = review.select_one('[itemprop="author"]')
    return clean_text(holder.get_text()) if holder else ""


def _rating(review: Tag) -> float | None:
    node = review.select_one('[itemprop="reviewRating"] meta[itemprop="ratingValue"]')
    raw = node.get("content") if node else None
    try:
        return float(raw) if raw is not None else None
    except ValueError:
        return None


def _join_values(values: list[str]) -> str | None:
    cleaned = [clean_text(value) for value in values if clean_text(value)]
    if not cleaned:
        return None
    return _SPACE_BEFORE_PUNCT.sub(r"\1", ", ".join(cleaned))


def _row_values(row: Tag) -> list[str]:
    """Значения строки параметров: meta[itemprop=value] или текст li."""
    values: list[str] = []
    for item in row.select("li"):
        meta = item.select_one('meta[itemprop="value"]')
        value = clean_text(str(meta.get("content"))) if meta and meta.get("content") else ""
        if not value:
            value = clean_text(item.get_text(" "))
        if value:
            values.append(value)
    return values


def _dot_values(soup: BeautifulSoup, label: str) -> list[str]:
    """Строка ``tr.m-params.dot`` с подписью ``label`` (дубль основных строк)."""
    for row in soup.select("tr.m-params.dot"):
        name = row.select_one('th meta[itemprop="name"]')
        if name is None or clean_text(str(name.get("content"))) != label:
            continue
        values = _row_values(row)
        if values:
            return values
    return []


def _abv(raw: str | None) -> float | None:
    if not raw:
        return None
    match = _NUMBER.search(raw.replace("\u00a0", " "))
    if not match:
        return None
    return float(match.group(0).replace(",", "."))


def _volume_ml(raw: str | None) -> int | None:
    """``0.33 л`` / ``330 мл`` → миллилитры."""
    if not raw:
        return None
    lowered = raw.lower().replace("\u00a0", " ")
    match = _NUMBER.search(lowered)
    if not match:
        return None
    value = float(match.group(0).replace(",", "."))
    if "мл" in lowered or "ml" in lowered:
        return int(round(value))
    if "л" in lowered or "l" in lowered:
        return int(round(value * 1000))
    return None


def _url_key(url: str) -> str:
    return url.strip().rstrip("/").lower()


def _product_info(soup: BeautifulSoup, base_url: str) -> ProductInfo:
    canonical = soup.select_one('link[rel="canonical"][href]')
    beer_url = urljoin(base_url, str(canonical["href"])) if canonical else None

    og_title = soup.select_one('meta[property="og:title"]')
    name = clean_text(str(og_title.get("content"))) if og_title and og_title.get("content") else ""
    if not name:
        h1 = soup.select_one("h1")
        name = clean_text(h1.get_text(" ")) if h1 else ""

    brewery_values = _dot_values(soup, "Производитель") or _dot_values(soup, "Бренд")
    if not brewery_values:
        for cls in ("manufacturer", "brand"):
            row = soup.select_one(f"tr.m-params.{cls}")
            if row is not None:
                brewery_values = _row_values(row)
                if brewery_values:
                    break

    style_values = _dot_values(soup, "Стиль")
    if not style_values:
        row = soup.select_one("tr.m-params.style")
        if row is not None:
            style_values = _row_values(row)

    abv_values = _dot_values(soup, "Крепость")
    if not abv_values:
        row = soup.select_one("tr.m-params.alcohol")
        if row is not None:
            abv_values = _row_values(row)

    volume_values = _dot_values(soup, "Объем") or _dot_values(soup, "Объём")

    image = soup.select_one('img[itemprop="image"][src]')
    if image is None:
        image = soup.select_one(".m-productpage__image img[src]")

    return ProductInfo(
        name=name or None,
        beer_url=beer_url,
        image_url=urljoin(base_url, str(image["src"])) if image else None,
        brewery=_join_values(brewery_values),
        style=_join_values(style_values),
        abv=_abv(abv_values[0]) if abv_values else None,
        volume_ml=_volume_ml(volume_values[0]) if volume_values else None,
    )


def parse_product_info(html: str, base_url: str = BASE_URL) -> ProductInfo:
    """Достаёт название, пивоварню, стиль, крепость и объём со страницы товара."""
    return _product_info(BeautifulSoup(html, "html.parser"), base_url)


def _review_node(
    node: Tag,
    *,
    base_url: str,
    beer_name: str | None,
    beer_url: str | None,
    image_url: str | None,
    brewery: str | None = None,
    style: str | None = None,
    abv: float | None = None,
    volume_ml: int | None = None,
) -> ParsedReview | None:
    text = clean_text(_meta(node, "reviewBody"))
    rating = _rating(node)
    if not text and rating is None:
        return None

    return ParsedReview(
        source=SOURCE,
        author=_author(node) or "Покупатель",
        text=text,
        source_url=beer_url or f"{base_url}/beer/reviews/",
        rating=rating,
        published_at=parse_iso_date(_meta(node, "datePublished")),
        beer_name=beer_name or None,
        beer_url=beer_url,
        image_url=image_url,
        brewery=brewery,
        style=style,
        abv=abv,
        volume_ml=volume_ml,
    )


def parse(html: str, base_url: str = BASE_URL) -> list[ParsedReview]:
    """Разбирает отзывы winestyle.ru: листинг или страницу отдельного товара.

    В листинге отзыв привязан к карточке товара, поэтому имя и ссылка сорта
    попадают в ``beer_name``/``beer_url``. На странице товара дополнительно
    доступны пивоварня, стиль, крепость и объём — они переносятся в отзывы,
    а ингестор сохраняет их в карточку Beer.
    """
    soup = BeautifulSoup(html, "html.parser")
    reviews: list[ParsedReview] = []

    cards = soup.select(".m-product-reviews")
    if cards:
        for card in cards:
            title_el = card.select_one(".m-product-reviews__title")
            beer_name = clean_text(title_el.get_text(" ") if title_el else "")

            link = card.select_one("a.m-product-reviews__image[href]") or card.select_one(
                "a[href*='/products/']"
            )
            beer_url = urljoin(base_url, link["href"]) if link else None

            image = card.select_one("img[src]")
            image_url = urljoin(base_url, image["src"]) if image else None

            for node in card.select(".m-productpage-review"):
                review = _review_node(
                    node,
                    base_url=base_url,
                    beer_name=beer_name,
                    beer_url=beer_url,
                    image_url=image_url,
                )
                if review is not None:
                    reviews.append(review)
        return reviews

    info = _product_info(soup, base_url)
    for node in soup.select(".m-productpage-review"):
        review = _review_node(
            node,
            base_url=base_url,
            beer_name=info.name,
            beer_url=info.beer_url,
            image_url=info.image_url,
            brewery=info.brewery,
            style=info.style,
            abv=info.abv,
            volume_ml=info.volume_ml,
        )
        if review is not None:
            reviews.append(review)
    return reviews


def product_urls(html: str, base_url: str = BASE_URL) -> list[str]:
    """Уникальные ссылки на товары из карточек листинга (в порядке появления)."""
    soup = BeautifulSoup(html, "html.parser")
    urls: list[str] = []
    seen: set[str] = set()
    for card in soup.select(".m-product-reviews"):
        link = card.select_one("a.m-product-reviews__image[href]") or card.select_one(
            "a[href*='/products/']"
        )
        if link is None:
            continue
        url = urljoin(base_url, str(link["href"]))
        key = _url_key(url)
        if key not in seen:
            seen.add(key)
            urls.append(url)
    return urls


def collect_live(
    fetch_html: Callable[[str], str],
    *,
    refresh: bool = False,
    max_products: int = MAX_PRODUCT_PAGES,
    delay: float = PRODUCT_DELAY_SECONDS,
) -> list[ParsedReview]:
    """Собирает листинг и добирает параметры товаров со страниц сортов.

    Сбой или 403 на странице товара не прерывает обход: отзывы листинга
    остаются, просто без дополнительных полей.
    """
    listing = fetch_html(LIST_URL)
    if refresh:
        save_snapshot(SOURCE, listing)

    merged: dict[str, ParsedReview] = {item.key: item for item in parse(listing)}
    infos: dict[str, ProductInfo] = {}

    for index, url in enumerate(product_urls(listing)[:max_products]):
        if index and delay > 0:
            time.sleep(delay)
        try:
            product_html = fetch_html(url)
        except Exception as exc:  # noqa: BLE001 — сайт может ответить 403/таймаутом
            print(f"{SOURCE}: не удалось загрузить {url} ({exc})", file=sys.stderr)
            continue
        info = parse_product_info(product_html)
        infos[_url_key(url)] = info
        for item in parse(product_html):
            merged[item.key] = item

    for key, item in list(merged.items()):
        if not item.beer_url:
            continue
        info = infos.get(_url_key(item.beer_url))
        if info is None:
            continue
        merged[key] = replace(
            item,
            brewery=info.brewery,
            style=info.style,
            abv=info.abv,
            volume_ml=info.volume_ml,
            image_url=item.image_url or info.image_url,
        )

    return list(merged.values())
