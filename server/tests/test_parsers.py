from app.models import Beer, BeerReview
from app.parsers import beernews, otzovik, pivo, profibeer, winestyle
from app.parsers.base import parse_iso_date, parse_rfc2822_date
from app.parsers.ingest import collect, seed_if_empty, upsert
from app.parsers.snapshot import load_snapshot

WINESTYLE_PRODUCT_HTML = """
<html><head>
<link rel="canonical" href="https://winestyle.ru/products/Petrus-Red.html" />
<meta property="og:title" content="«Petrus» Red" />
</head><body>
<h1><span>Пиво "Petrus" Red, 0.33 л</span></h1>
<table>
  <tr class="m-params style"><th>Стиль:</th><td><ul>
    <li><span>Эль</span><meta content="Эль" itemprop="value" /></li>
    <li><span>Бельгийский / Французский Эль</span><meta content="Бельгийский / Французский Эль" itemprop="value" /></li>
    <li><span>Фландрский Красный Эль</span><meta content="Фландрский Красный Эль" itemprop="value" /></li>
  </ul></td></tr>
  <tr class="m-params alcohol"><th>Крепость:</th><td><ul>
    <li><span>8.5 %</span><meta content="8.5 %" itemprop="value" /></li>
  </ul></td></tr>
  <tr class="m-params manufacturer"><th>Производитель:</th><td><ul>
    <li><span>De Brabandere</span><meta content="De Brabandere" itemprop="value" /></li>
  </ul></td></tr>
  <tr class="m-params dot"><th><span>Объем</span><meta content="Объем" itemprop="name" /></th><td><ul>
    <li><span>0.33 л</span><meta content="0.33 л" itemprop="value" /></li>
  </ul></td></tr>
</table>
<div class="m-productpage-review" itemprop="review">
  <span itemprop="author"><meta itemprop="name" content="Алексей" /> Алексей</span>
  <meta itemprop="datePublished" content="2024-02-13" />
  <span itemprop="reviewBody">Плотный вкус</span>
  <span itemprop="reviewRating"><meta itemprop="ratingValue" content="4" /></span>
</div>
</body></html>
"""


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


def test_winestyle_product_page_fills_brewery_style_abv_and_volume():
    info = winestyle.parse_product_info(WINESTYLE_PRODUCT_HTML)

    assert info.name == "«Petrus» Red"
    assert info.beer_url == "https://winestyle.ru/products/Petrus-Red.html"
    assert info.brewery == "De Brabandere"
    assert info.style == "Эль, Бельгийский / Французский Эль, Фландрский Красный Эль"
    assert info.abv == 8.5
    assert info.volume_ml == 330

    items = winestyle.parse(WINESTYLE_PRODUCT_HTML)
    assert len(items) == 1
    review = items[0]
    assert review.beer_name == "«Petrus» Red"
    assert review.brewery == "De Brabandere"
    assert review.style and "Красный Эль" in review.style
    assert review.abv == 8.5
    assert review.volume_ml == 330
    assert review.source_url == "https://winestyle.ru/products/Petrus-Red.html"


def test_winestyle_collect_live_enriches_listing_and_survives_product_failure():
    listing = load_snapshot("winestyle.ru")
    urls = winestyle.product_urls(listing)
    assert urls
    product_html = WINESTYLE_PRODUCT_HTML.replace(
        "https://winestyle.ru/products/Petrus-Red.html", urls[0]
    )

    def fake_fetch(url: str) -> str:
        if url == winestyle.LIST_URL:
            return listing
        if url == urls[0]:
            return product_html
        raise RuntimeError("403 Forbidden")

    items = winestyle.collect_live(fake_fetch, delay=0)

    assert len(items) == 9
    assert any(item.brewery == "De Brabandere" for item in items)
    assert all(
        item.brewery == "De Brabandere"
        for item in items
        if item.beer_url == urls[0]
    )


def test_otzovik_snapshot_parses_reviews():
    items = otzovik.parse(load_snapshot("otzovik.com"))

    assert len(items) == 2
    assert all(item.source == "otzovik.com" for item in items)
    first = items[0]
    assert first.beer_name == "Медовуха Secret Garden Mead Northern Berries"
    assert first.style == "медовуха"
    assert first.author == "pion27"
    assert first.rating == 4.0
    assert first.published_at is not None
    assert first.source_url.startswith("https://otzovik.com/review_")
    assert "Ароматный" in first.text


def test_otzovik_category_skips_products_without_reviews():
    html = """
    <div class="product-list">
      <div class="item"><a class="product-name" href="/reviews/one/">Сорт</a>
        <a class="reviews-counter" href="/reviews/one/">3 отзыва</a></div>
      <div class="item"><a class="product-name" href="/reviews/two/">Без отзывов</a></div>
      <div class="item"><a class="product-name" href="/reviews/three/">Ноль</a>
        <a class="reviews-counter" href="/reviews/three/">0 отзывов</a></div>
    </div>
    """
    assert otzovik.product_links(html) == ["https://otzovik.com/reviews/one/"]


def test_otzovik_collect_live_tolerates_broken_product_page():
    category = """
    <div class="product-list">
      <div class="item"><a class="product-name" href="/reviews/one/">Сорт</a>
        <a class="reviews-counter" href="/reviews/one/">3 отзыва</a></div>
      <div class="item"><a class="product-name" href="/reviews/two/">Второй</a>
        <a class="reviews-counter" href="/reviews/two/">1 отзыв</a></div>
    </div>
    """
    product = """
    <link rel="canonical" href="https://otzovik.com/reviews/one/" />
    <h1><span itemprop="name">Сорт</span></h1>
    <div itemprop="review">
      <span itemprop="author"><span itemprop="name">Автор</span></span>
      <meta itemprop="datePublished" content="2026-09-20T22:01:29+03:00" />
      <a class="review-title" href="/review_1.html">Заголовок</a>
      <div class="review-teaser" itemprop="description">Текст отзыва</div>
      <span itemprop="reviewRating"><meta itemprop="ratingValue" content="5" /></span>
      <link itemprop="url" href="https://otzovik.com/review_1.html" />
    </div>
    """

    def fake_fetch(url: str) -> str:
        if url == otzovik.LIST_URL:
            return category
        if url.endswith("/reviews/one/"):
            return product
        raise RuntimeError("timeout")

    items = otzovik.collect_live(fake_fetch, delay=0)
    assert len(items) == 1
    assert items[0].source_url == "https://otzovik.com/review_1.html"
    assert items[0].text.startswith("Заголовок\n\nТекст отзыва")


def test_rss_sources_parse_snapshots():
    profibeer_items = profibeer.parse(load_snapshot("profibeer.ru"))
    beernews_items = beernews.parse(load_snapshot("beernews.ru"))

    assert len(profibeer_items) == 4
    assert len(beernews_items) == 4
    first = profibeer_items[0]
    assert first.source == "profibeer.ru"
    assert first.author == "Редакция Profibeer"
    assert first.published_at == parse_rfc2822_date("Wed, 16 Dec 2026 11:22:55 +0300")
    assert "\n\n" in first.text
    assert first.source_url.startswith("https://profibeer.ru/")
    assert first.image_url and first.image_url.startswith("https://")

    news = beernews_items[0]
    assert news.source == "beernews.ru"
    assert news.author == "Редакция BeerNews"
    assert news.published_at is not None
    assert "<p>" not in news.text
    assert news.source_url.startswith("https://beernews.ru/")


def test_parse_iso_date():
    assert parse_iso_date("2024-02-13") == 1707782400000
    assert parse_iso_date("2024-02-13T10:30:00+03:00") == 1707809400000
    assert parse_iso_date("13.02.2024") is None
    assert parse_iso_date(None) is None


def test_parse_rfc2822_date():
    assert parse_rfc2822_date("Wed, 16 Dec 2026 11:22:55 +0300") == 1797409375000
    assert parse_rfc2822_date("not a date") is None
    assert parse_rfc2822_date(None) is None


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
    assert session.query(BeerReview).count() == 22
    assert seed_if_empty(session) is False


def test_reviews_endpoint_returns_parsed_feed(client, session):
    upsert(session, collect("winestyle.ru"))

    body = client.get("/reviews").json()

    assert len(body) == 8
    assert body[0]["source"] == "winestyle.ru"
    assert body[0]["beerId"]
    # winestyle привязывает отзыв к товару — название должно дойти до клиента
    assert body[0]["beerName"]
