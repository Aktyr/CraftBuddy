import { mapSupabaseReview } from "../supabase";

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
        beers: { name: "Пиво" },
      }),
    ).toEqual({
      id: "review-1",
      beerId: "beer-1",
      beerName: "Пиво",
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
    expect(mapSupabaseReview(row).publishedAt).toBeNull();
    expect(() =>
      mapSupabaseReview({ ...row, published_at: "not-a-date" }),
    ).toThrow("Некорректная дата отзыва review-2");
  });
});
