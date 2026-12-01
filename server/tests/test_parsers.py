from app.models import Beer, BeerReview
from app.parsers import pivo, winestyle
from app.parsers.base import parse_iso_date
from app.parsers.ingest import collect, seed_if_empty, upsert
from app.parsers.snapshot import load_snapshot


def test_pivo_snapshot_parses_articles():
    items = pivo.parse(load_snapshot("pivo.by"))

    assert len(items) == 4
    first = items[0]
    assert first.source == "pivo.by"
    assert first.author == "Редакция Pivo.by"
    assert first.source_url.startswith("https://pivo.by/articles/reviews/")
    # Заголовок карточки идёт первой строкой: отдельного поля под него нет
    assert "\n\n" in first.text
    assert first.rating is None
    assert first.published_at is None


def test_pivo_skips_cards_without_link_or_title():
    html = """
    <main>
      <article><div class="entry-content"><p>Без ссылки</p></div></article>
      <article><a class="entry-link" href="/articles/reviews/x"><h2 class="entry-title">Есть</h2></a></article>
    </main>
    """
    items = pivo.parse(html, base_url="https://pivo.by")

    assert [item.text for item in items] == ["Есть"]
    assert items[0].source_url == "https://pivo.by/articles/reviews/x"


def test_winestyle_snapshot_parses_reviews():
    items = winestyle.parse(load_snapshot("winestyle.ru"))

    assert len(items) == 8
    assert all(item.source == "winestyle.ru" for item in items)
    assert all(item.rating is not None and 1 <= item.rating <= 5 for item in items)
    assert all(item.published_at and item.published_at > 0 for item in items)
    assert all(item.beer_name for item in items)
    assert items[0].source_url.endswith(".html")
    assert items[0].text


def test_winestyle_skips_empty_review_without_rating():
    html = """
    <div class="m-product-reviews">
      <p class="m-product-reviews__title">Пустое</p>
      <div class="m-productpage-review">
        <span itemprop="author"><meta itemprop="name" content="Аноним"></span>
      </div>
      <div class="m-productpage-review">
        <span itemprop="author"><meta itemprop="name" content="Аноним"></span>
        <span itemprop="reviewBody">Нормальное пиво</span>
        <span itemprop="reviewRating"><meta itemprop="ratingValue" content="4"></span>
      </div>
    </div>
    """
    items = winestyle.parse(html)

    assert len(items) == 1
    assert items[0].author == "Аноним"
    assert items[0].rating == 4.0
    assert items[0].text == "Нормальное пиво"


def test_parse_iso_date():
    assert parse_iso_date("2024-02-13") == 1707782400000
    assert parse_iso_date("2024-02-13T10:30:00+03:00") == 1707809400000
    assert parse_iso_date("13.02.2024") is None
    assert parse_iso_date(None) is None


def test_upsert_is_idempotent(session):
    items = collect("pivo.by")

    assert upsert(session, items) == (4, 0)
    assert upsert(session, items) == (0, 0)
    assert session.query(BeerReview).count() == 4


def test_winestyle_reviews_link_to_beer(session):
    items = collect("winestyle.ru")
    upsert(session, items)

    products = {item.beer_name for item in items}
    beers = session.query(Beer).all()
    assert len(beers) == len(products)
    assert all(beer.source == "winestyle.ru" for beer in beers)
    assert all(review.beer_id for review in session.query(BeerReview).all())


def test_seed_if_empty_fills_feed_once(session):
    assert seed_if_empty(session) is True
    assert session.query(BeerReview).count() == 12
    assert seed_if_empty(session) is False


def test_reviews_endpoint_returns_parsed_feed(client, session):
    upsert(session, collect("winestyle.ru"))

    body = client.get("/reviews").json()

    assert len(body) == 8
    assert body[0]["source"] == "winestyle.ru"
    assert body[0]["beerId"]
    # winestyle привязывает отзыв к товару — название должно дойти до клиента
    assert body[0]["beerName"]
