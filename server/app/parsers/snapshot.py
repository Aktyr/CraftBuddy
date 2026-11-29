from pathlib import Path

from bs4 import BeautifulSoup

SNAPSHOT_DIR = Path(__file__).parent / "snapshots"

# Сколько карточек оставляем в снапшоте: хватает для демо и тестов,
# а файл остаётся маленьким и читаемым в диффе
MAX_CARDS = 4
MAX_REVIEWS_PER_CARD = 2

_WRAPPER = (
    '<!doctype html>\n<html lang="ru">\n<head><meta charset="utf-8">'
    "<title>{title}</title></head>\n<body>\n{body}\n</body>\n</html>\n"
)


def snapshot_path(source: str) -> Path:
    return SNAPSHOT_DIR / f"{source.replace('.', '_')}.html"


def load_snapshot(source: str) -> str:
    """Снапшот коммитится в репозиторий: парсер работает без сети."""
    return snapshot_path(source).read_text(encoding="utf-8")


def trim(source: str, html: str) -> str:
    """Вырезает из живой страницы только карточки — без меню, скриптов и цен."""
    soup = BeautifulSoup(html, "html.parser")

    if source == "pivo.by":
        main = soup.select_one("main") or soup
        cards = main.select("article")[:MAX_CARDS]
        body = "\n".join(str(card) for card in cards)
        return _WRAPPER.format(title="Pivo.by — обзоры", body=body)

    cards = soup.select(".m-product-reviews")[:MAX_CARDS]
    for card in cards:
        for selector in (
            ".m-product-reviews__controls",
            ".m-description",
            ".m-product-reviews__price",
            ".text-collapse__buttons",
        ):
            for node in card.select(selector):
                node.decompose()
        for picture in card.select("picture"):
            for node in picture.select("source"):
                node.decompose()
            for img in picture.select("img"):
                img.attrs.pop("srcset", None)
                img.attrs.pop("data-nuxt-img", None)
        for extra in card.select(".m-productpage-review")[MAX_REVIEWS_PER_CARD:]:
            extra.decompose()

    body = "\n".join(str(card) for card in cards)
    return _WRAPPER.format(title="WineStyle — отзывы о пиве", body=body)


def save_snapshot(source: str, html: str) -> Path:
    path = snapshot_path(source)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(trim(source, html), encoding="utf-8")
    return path
