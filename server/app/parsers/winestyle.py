from urllib.parse import urljoin

from bs4 import BeautifulSoup, Tag

from .base import ParsedReview, clean_text, parse_iso_date

SOURCE = "winestyle.ru"
BASE_URL = "https://winestyle.ru"
LIST_URL = f"{BASE_URL}/beer/reviews/"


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


def parse(html: str, base_url: str = BASE_URL) -> list[ParsedReview]:
    """Разбирает отзывы покупателей winestyle.ru.

    Отзыв привязан к товару, поэтому имя и ссылка сорта попадают в
    ``beer_name``/``beer_url``: по ним ингестор находит или создаёт Beer.
    """
    soup = BeautifulSoup(html, "html.parser")
    reviews: list[ParsedReview] = []

    for card in soup.select(".m-product-reviews"):
        title_el = card.select_one(".m-product-reviews__title")
        beer_name = clean_text(title_el.get_text(" ") if title_el else "")

        link = card.select_one("a.m-product-reviews__image[href]") or card.select_one(
            "a[href*='/products/']"
        )
        beer_url = urljoin(base_url, link["href"]) if link else None

        image = card.select_one("img[src]")
        image_url = urljoin(base_url, image["src"]) if image else None

        for node in card.select(".m-productpage-review"):
            text = clean_text(_meta(node, "reviewBody"))
            rating = _rating(node)
            if not text and rating is None:
                continue

            author = _author(node) or "Покупатель"
            published = parse_iso_date(_meta(node, "datePublished"))

            reviews.append(
                ParsedReview(
                    source=SOURCE,
                    author=author,
                    text=text,
                    source_url=beer_url or f"{base_url}/beer/reviews/",
                    rating=rating,
                    published_at=published,
                    beer_name=beer_name or None,
                    beer_url=beer_url,
                    image_url=image_url,
                )
            )

    return reviews
