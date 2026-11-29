from urllib.parse import urljoin

from bs4 import BeautifulSoup

from .base import ParsedReview, clean_text

SOURCE = "pivo.by"
BASE_URL = "https://pivo.by"
LIST_URL = f"{BASE_URL}/articles/reviews"
AUTHOR = "Редакция Pivo.by"


def parse(html: str, base_url: str = BASE_URL) -> list[ParsedReview]:
    """Разбирает ленту обзоров pivo.by.

    Карточка списка не содержит автора и даты, поэтому автором считаем
    редакцию, а заголовок ставим первой строкой текста: отдельного поля под
    заголовок в модели отзыва нет.
    """
    soup = BeautifulSoup(html, "html.parser")
    cards = soup.select("main article") or soup.select("article")
    reviews: list[ParsedReview] = []

    for card in cards:
        link = card.select_one("a.entry-link[href]") or card.select_one(
            "a[rel='bookmark'][href]"
        )
        title_el = card.select_one(".entry-title")
        title = clean_text(title_el.get_text() if title_el else "")
        if link is None or not title:
            continue

        excerpt_el = card.select_one(".entry-content p") or card.select_one(".entry-content")
        excerpt = clean_text(excerpt_el.get_text(" ") if excerpt_el else "")
        text = f"{title}\n\n{excerpt}" if excerpt else title

        thumbnail = card.select_one(".entry-thumbnail[data-bg]")
        image = thumbnail.get("data-bg") if thumbnail else None

        reviews.append(
            ParsedReview(
                source=SOURCE,
                author=AUTHOR,
                text=text,
                source_url=urljoin(base_url, link["href"]),
                image_url=urljoin(base_url, image) if image else None,
            )
        )

    return reviews
