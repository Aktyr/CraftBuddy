import {
  fetchAllReviewPages,
  mapSupabaseOffer,
  mapSupabaseReview,
} from "../supabase";
import type { SupabaseReviewRow } from "../supabase";

function makeRow(index: number): SupabaseReviewRow {
  return {
    id: `review-${index}`,
    beer_id: "beer-1",
    source: "winestyle.ru",
    author: "Автор",
    rating: 5,
    text: "Отзыв",
    published_at: "2026-12-11T00:00:00.000Z",
    source_url: "https://example.test/review",
    beers: { name: "Пиво" },
  };
}

describe("Supabase review mapping", () => {
  it("maps a joined beer and timestamp to the client review shape", () => {
    expect(
      mapSupabaseReview({
        id: "review-1",
        beer_id: "beer-1",
        source: "winestyle.ru",
        author: "Автор",
        rating: 4.5,
        text: "Отзыв",
        published_at: "2026-12-11T00:00:00.000Z",
        source_url: "https://example.test/review",
        beers: { name: "Пиво", brewery: "Craft Lab", style: "stout" },
      }),
    ).toEqual({
      id: "review-1",
      beerId: "beer-1",
      beerName: "Пиво",
      brewery: "Craft Lab",
      style: "stout",
      source: "winestyle.ru",
      author: "Автор",
      rating: 4.5,
      text: "Отзыв",
      publishedAt: Date.parse("2026-12-11T00:00:00.000Z"),
      sourceUrl: "https://example.test/review",
    });
  });

  it("accepts an unlinked review and rejects an invalid timestamp", () => {
    const row = {
      id: "review-2",
      beer_id: null,
      source: "pivo.by",
      author: "",
      rating: null,
      text: "Обзор",
      published_at: null,
      source_url: "https://example.test/article",
      beers: null,
    };
    expect(mapSupabaseReview(row).beerName).toBeNull();
    expect(mapSupabaseReview(row).brewery).toBeNull();
    expect(mapSupabaseReview(row).style).toBeNull();
    expect(mapSupabaseReview(row).publishedAt).toBeNull();
    expect(() =>
      mapSupabaseReview({ ...row, published_at: "not-a-date" }),
    ).toThrow("Некорректная дата отзыва review-2");
  });
});

describe("Supabase review pagination", () => {
  it("приводит вложенный магазин предложения к одному объекту", () => {
    const base = {
      id: "offer-1",
      beer_id: "beer-1",
      currency: "RUB",
      volume_ml: 500,
      url: null,
      in_stock: true,
      updated_at: "2026-12-18T10:00:00.000Z",
    };
    const store = { id: "store-1", name: "Лавка", type: "online" };

    expect(mapSupabaseOffer({ ...base, price: 189, stores: [store] })).toEqual(
      { ...base, price: 189, stores: store },
    );
    expect(
      mapSupabaseOffer({ ...base, price: "249.90", stores: [] }).stores,
    ).toBeNull();
  });

  it("останавливается на неполной странице и склеивает все отзывы", async () => {
    const all = Array.from({ length: 150 }, (_, i) => makeRow(i));
    const calls: [number, number][] = [];

    const reviews = await fetchAllReviewPages(async (offset, limit) => {
      calls.push([offset, limit]);
      return all.slice(offset, offset + limit);
    });

    expect(calls).toEqual([
      [0, 20],
      [20, 20],
      [40, 20],
      [60, 20],
      [80, 20],
      [100, 20],
      [120, 20],
      [140, 20],
    ]);
    expect(reviews).toHaveLength(150);
    expect(reviews[149].id).toBe("review-149");
  });

  it("читает ещё одну страницу, если предыдущая пришла полной", async () => {
    const full = Array.from({ length: 20 }, (_, i) => makeRow(i));
    const calls: number[] = [];

    const reviews = await fetchAllReviewPages(async (offset, limit) => {
      calls.push(offset);
      return offset === 0 ? full.slice(0, limit) : [];
    });

    expect(calls).toEqual([0, 20]);
    expect(reviews).toHaveLength(20);
  });

  it("пробрасывает ошибку страницы, чтобы вызывающий код взял кэш", async () => {
    await expect(
      fetchAllReviewPages(async () => {
        throw new Error("Supabase не ответил за 10 с.");
      }),
    ).rejects.toThrow("Supabase не ответил за 10 с.");
  });
});
