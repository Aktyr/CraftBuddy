import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ApiReview } from "../api";
import { fetchSupabaseReviews } from "../supabase";
import {
  fetchReviewGroups,
  fetchReviewStats,
  fetchReviews,
  getReviewDataNotice,
} from "../reviews";

jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("../supabase", () => ({
  isSupabaseConfigured: true,
  fetchSupabaseReviews: jest.fn(),
}));

const REVIEW_CACHE_KEY = "craftbuddy-supabase-reviews-v1";

const mockedFetchSupabaseReviews = jest.mocked(fetchSupabaseReviews);

/** Небольшая лента с двумя сортами, двумя источниками и отзывом без даты. */
const REVIEWS: ApiReview[] = [
  {
    id: "review-1",
    beerId: "beer-a",
    beerName: "Leffe Blonde",
    brewery: "Zeta Brew",
    style: "blonde",
    source: "winestyle.ru",
    author: "Анна",
    rating: 5,
    text: "Бельгийское пиво с мягким вкусом.",
    publishedAt: Date.parse("2026-12-10T00:00:00.000Z"),
    sourceUrl: "https://example.test/review-1",
  },
  {
    id: "review-2",
    beerId: "beer-a",
    beerName: "Leffe Blonde",
    brewery: "Zeta Brew",
    style: "blonde",
    source: "winestyle.ru",
    author: "Игорь",
    rating: 4,
    text: "Плотное, с карамельным оттенком.",
    publishedAt: Date.parse("2026-12-09T00:00:00.000Z"),
    sourceUrl: "https://example.test/review-2",
  },
  {
    id: "review-3",
    beerId: null,
    beerName: null,
    source: "pivo.by",
    author: "Редакция",
    rating: null,
    text: "Обзор без привязки к сорту.",
    publishedAt: null,
    sourceUrl: "https://example.test/review-3",
  },
  {
    id: "review-4",
    beerId: "beer-b",
    beerName: "Petrus Red",
    brewery: "Alpha Brew",
    style: "red ale",
    source: "winestyle.ru",
    author: "Мария",
    rating: 4,
    text: "Кисловатый вкус и вишнёвый аромат.",
    publishedAt: Date.parse("2026-12-08T00:00:00.000Z"),
    sourceUrl: "https://example.test/review-4",
  },
  {
    id: "review-5",
    beerId: null,
    beerName: null,
    source: "pivo.by",
    author: "Редакция",
    rating: null,
    text: "Свежий обзор рынка.",
    publishedAt: Date.parse("2026-11-01T00:00:00.000Z"),
    sourceUrl: "https://example.test/review-5",
  },
  {
    id: "review-6",
    beerId: "beer-b",
    beerName: "Petrus Red",
    brewery: "Alpha Brew",
    style: "red ale",
    source: "winestyle.ru",
    author: "Пётр",
    rating: 5,
    text: "Яркий сорт для дегустации.",
    publishedAt: Date.parse("2026-12-07T00:00:00.000Z"),
    sourceUrl: "https://example.test/review-6",
  },
];

describe("лента отзывов", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockedFetchSupabaseReviews.mockReset();
    mockedFetchSupabaseReviews.mockResolvedValue(REVIEWS);
  });

  it("возвращает отзывы и сортирует их по дате", async () => {
    const reviews = await fetchReviews({ limit: 300 }, true);
    expect(reviews.map((review) => review.id)).toEqual([
      "review-1",
      "review-2",
      "review-4",
      "review-6",
      "review-5",
      "review-3",
    ]);
    expect(getReviewDataNotice()).toBeNull();
  });

  it("фильтрует по источнику", async () => {
    const pivo = await fetchReviews({ source: "pivo.by" }, true);
    expect(pivo).toHaveLength(2);
    expect(pivo.every((review) => review.source === "pivo.by")).toBe(true);
  });

  it("ищет по названию, пивоварне, автору и тексту", async () => {
    const byName = await fetchReviews({ q: "Leffe" }, true);
    expect(byName).toHaveLength(2);
    expect(byName.every((review) => review.beerName === "Leffe Blonde")).toBe(
      true,
    );

    const byBrewery = await fetchReviews({ q: "alpha" }, true);
    expect(byBrewery.map((review) => review.id)).toEqual([
      "review-4",
      "review-6",
    ]);

    const byText = await fetchReviews({ q: "бельгийское" }, true);
    expect(byText.map((review) => review.id)).toEqual(["review-1"]);
  });

  it("сортирует по пивоварне и фильтрует по оценке", async () => {
    const byBrewery = await fetchReviews({ sort: "brewery", limit: 50 }, true);
    expect(byBrewery.map((review) => review.id)).toEqual([
      "review-4",
      "review-6",
      "review-1",
      "review-2",
      "review-5",
      "review-3",
    ]);

    const topRated = await fetchReviews({ minRating: 5 }, true);
    expect(topRated.map((review) => review.id)).toEqual([
      "review-1",
      "review-6",
    ]);

    const fourOnly = await fetchReviews({ minRating: 4, maxRating: 4 }, true);
    expect(fourOnly.map((review) => review.id)).toEqual([
      "review-2",
      "review-4",
    ]);

    const noFive = await fetchReviews({ minRating: 1, maxRating: 4 }, true);
    // При активном фильтре оценки отзывы без оценки не показываются.
    expect(noFive.map((review) => review.id)).toEqual([
      "review-2",
      "review-4",
    ]);
  });

  it("фильтрует по сорту и уважает пагинацию", async () => {
    const petrus = await fetchReviews({ beerId: "beer-b", limit: 50 }, true);
    expect(petrus.map((review) => review.id)).toEqual([
      "review-4",
      "review-6",
    ]);

    const firstPage = await fetchReviews({ limit: 2, offset: 0 }, true);
    const secondPage = await fetchReviews({ limit: 2, offset: 2 }, true);
    expect(firstPage.map((review) => review.id)).toEqual([
      "review-1",
      "review-2",
    ]);
    expect(secondPage.map((review) => review.id)).toEqual([
      "review-4",
      "review-6",
    ]);
  });

  it("считает статистику по источникам", async () => {
    const stats = await fetchReviewStats(true);
    expect(stats.total).toBe(6);
    expect(stats.bySource).toEqual({
      "winestyle.ru": 4,
      "pivo.by": 2,
    });
  });

  it("группирует отзывы по сортам каталога", async () => {
    const groups = await fetchReviewGroups(undefined, true);
    expect(groups).toHaveLength(2);

    const leffe = groups.find((group) => group.beerId === "beer-a");
    expect(leffe?.reviewCount).toBe(2);
    expect(leffe?.brewery).toBe("Zeta Brew");
    expect(leffe?.style).toBe("blonde");
    expect(leffe?.avgRating).toBe(4.5);
    expect(leffe?.lastPublishedAt).toBe(
      Date.parse("2026-12-10T00:00:00.000Z"),
    );

    const filtered = await fetchReviewGroups("Leffe", true);
    expect(filtered.map((group) => group.beerId)).toEqual(["beer-a"]);

    const byBrewery = await fetchReviewGroups(undefined, true, {
      sort: "brewery",
    });
    expect(byBrewery.map((group) => group.beerId)).toEqual([
      "beer-b",
      "beer-a",
    ]);

    const topRated = await fetchReviewGroups(undefined, true, {
      minRating: 5,
    });
    expect(topRated.every((group) => group.reviewCount === 1)).toBe(true);

    const fourOnly = await fetchReviewGroups(undefined, true, {
      minRating: 4,
      maxRating: 4,
    });
    expect(fourOnly.map((group) => group.beerId)).toEqual(["beer-a", "beer-b"]);
    expect(fourOnly.every((group) => group.reviewCount === 1)).toBe(true);
  });

  it("хранит на устройстве только свежую часть ленты", async () => {
    const many = Array.from({ length: 120 }, (_, index) => ({
      ...REVIEWS[0],
      id: `review-${index}`,
      publishedAt: Date.parse("2026-12-10T00:00:00.000Z") - index * 1000,
    }));
    mockedFetchSupabaseReviews.mockResolvedValueOnce(many);

    await fetchReviews({ limit: 1 }, true);

    const raw = await AsyncStorage.getItem(REVIEW_CACHE_KEY);
    expect(raw).not.toBeNull();
    const stored = JSON.parse(raw ?? "{}");
    expect(stored.reviews).toHaveLength(100);
    expect(stored.reviews[0].id).toBe("review-0");
  });

  it("при ошибке Supabase отдаёт сохранённый кэш и предупреждение", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    mockedFetchSupabaseReviews.mockResolvedValueOnce(REVIEWS);
    await fetchReviews({}, true);
    expect(getReviewDataNotice()).toBeNull();

    mockedFetchSupabaseReviews.mockRejectedValueOnce(
      new Error("Supabase не ответил за 10 с."),
    );
    const cached = await fetchReviews({}, true);
    expect(cached).toHaveLength(REVIEWS.length);
    expect(getReviewDataNotice()).toContain("сохранённый кэш");
    warn.mockRestore();
  });
});
