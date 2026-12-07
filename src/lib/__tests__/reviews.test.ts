jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

import {
  fetchReviewGroups,
  fetchReviewStats,
  fetchReviews,
} from "../reviews";

describe("локальная лента отзывов", () => {
  it("возвращает весь закоммиченный снапшот", async () => {
    const reviews = await fetchReviews({ limit: 200 });
    expect(reviews).toHaveLength(12);

    // Свежие сверху, обзоры без даты — в конце.
    const dates = reviews.map((review) => review.publishedAt);
    const firstNull = dates.indexOf(null);
    expect(firstNull).toBeGreaterThan(0);
    expect(dates.slice(firstNull).every((value) => value === null)).toBe(true);
  });

  it("фильтрует по источнику", async () => {
    const pivo = await fetchReviews({ source: "pivo.by" });
    expect(pivo).toHaveLength(4);
    expect(pivo.every((review) => review.source === "pivo.by")).toBe(true);
  });

  it("ищет по названию, автору и тексту", async () => {
    const byName = await fetchReviews({ q: "Leffe" });
    expect(byName).toHaveLength(2);

    const byText = await fetchReviews({ q: "бельгийское" });
    expect(byText).toHaveLength(1);
  });

  it("фильтрует по сорту и уважает пагинацию", async () => {
    const petrus = await fetchReviews({ beerId: "petrus-red-0-33-л" });
    expect(petrus).toHaveLength(2);

    const firstPage = await fetchReviews({ limit: 5, offset: 0 });
    const secondPage = await fetchReviews({ limit: 5, offset: 5 });
    expect(firstPage).toHaveLength(5);
    expect(secondPage).toHaveLength(5);
    expect(firstPage[0].id).not.toBe(secondPage[0].id);
  });

  it("считает статистику по источникам", async () => {
    const stats = await fetchReviewStats();
    expect(stats.total).toBe(12);
    expect(stats.bySource).toEqual({
      "winestyle.ru": 8,
      "pivo.by": 4,
    });
  });

  it("группирует отзывы по сортам каталога", async () => {
    const groups = await fetchReviewGroups();
    expect(groups).toHaveLength(4);

    const petrus = groups.find(
      (group) => group.beerId === "petrus-red-0-33-л",
    );
    expect(petrus?.reviewCount).toBe(2);
    expect(petrus?.avgRating).toBe(5);

    const filtered = await fetchReviewGroups("Leffe");
    expect(filtered).toHaveLength(1);
    expect(filtered[0].beerName).toContain("Leffe");
  });
});
