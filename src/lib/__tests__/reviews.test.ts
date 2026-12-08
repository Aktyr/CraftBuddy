jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

import {
  fetchReviewGroups,
  fetchReviewStats,
  fetchReviews,
} from "../reviews";

/** Сорт из каталога с несколькими отзывами: используется в проверках фильтра. */
const PETRUS_RED = "6f758c1e7954482f81b60cba7b72b246";

describe("локальная лента отзывов", () => {
  it("возвращает весь закоммиченный снапшот", async () => {
    const reviews = await fetchReviews({ limit: 300 });
    expect(reviews).toHaveLength(272);

    // Свежие сверху, обзоры без даты — в конце.
    const dates = reviews.map((review) => review.publishedAt);
    const firstNull = dates.indexOf(null);
    expect(firstNull).toBeGreaterThan(0);
    expect(dates.slice(firstNull).every((value) => value === null)).toBe(true);
  });

  it("фильтрует по источнику", async () => {
    const pivo = await fetchReviews({ source: "pivo.by" });
    expect(pivo).toHaveLength(20);
    expect(pivo.every((review) => review.source === "pivo.by")).toBe(true);
  });

  it("ищет по названию, автору и тексту", async () => {
    const byName = await fetchReviews({ q: "Leffe" });
    expect(byName.length).toBeGreaterThan(0);
    expect(
      byName.every((review) =>
        [review.beerName ?? "", review.author, review.text]
          .join(" ")
          .toLowerCase()
          .includes("leffe"),
      ),
    ).toBe(true);

    const byText = await fetchReviews({ q: "бельгийское" });
    expect(byText.length).toBeGreaterThan(0);
  });

  it("фильтрует по сорту и уважает пагинацию", async () => {
    const petrus = await fetchReviews({ beerId: PETRUS_RED, limit: 50 });
    expect(petrus).toHaveLength(10);
    expect(petrus.every((review) => review.beerId === PETRUS_RED)).toBe(true);

    const firstPage = await fetchReviews({ limit: 50, offset: 0 });
    const secondPage = await fetchReviews({ limit: 50, offset: 50 });
    expect(firstPage).toHaveLength(50);
    expect(secondPage).toHaveLength(50);
    expect(firstPage[0].id).not.toBe(secondPage[0].id);
  });

  it("считает статистику по источникам", async () => {
    const stats = await fetchReviewStats();
    expect(stats.total).toBe(272);
    expect(stats.bySource).toEqual({
      "winestyle.ru": 252,
      "pivo.by": 20,
    });
  });

  it("группирует отзывы по сортам каталога", async () => {
    const groups = await fetchReviewGroups();
    expect(groups).toHaveLength(36);

    const petrus = groups.find((group) => group.beerId === PETRUS_RED);
    expect(petrus?.reviewCount).toBe(10);
    expect(petrus?.avgRating).toBe(5);
    expect(petrus?.lastPublishedAt).not.toBeNull();

    const filtered = await fetchReviewGroups("Leffe");
    expect(filtered.length).toBeGreaterThan(0);
    expect(
      filtered.every((group) => group.beerName.toLowerCase().includes("leffe")),
    ).toBe(true);
  });
});
