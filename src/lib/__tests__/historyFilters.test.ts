import { Checkin } from "../../types";
import {
  EMPTY_HISTORY_FILTERS,
  filterCheckins,
  hasActiveHistoryFilters,
} from "../historyFilters";

const NOW = Date.parse("2026-12-16T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

function checkin(overrides: Partial<Checkin>): Checkin {
  return {
    id: "c1",
    beerName: "Test",
    volumeMl: 500,
    abv: 5,
    rating: 4,
    glassType: "pint",
    beerType: "light",
    tasteTags: [],
    timestamp: NOW,
    ...overrides,
  };
}

const CHECKINS: Checkin[] = [
  checkin({
    id: "recent-ipa",
    beerType: "ipa",
    rating: 5,
    tasteTags: ["Цитрус", "Хвойный"],
    timestamp: NOW - 2 * DAY,
  }),
  checkin({
    id: "month-stout",
    beerType: "stout",
    rating: 3,
    tasteTags: ["Кофе"],
    timestamp: NOW - 20 * DAY,
  }),
  checkin({
    id: "old-wheat",
    beerType: "wheat",
    rating: 4,
    tasteTags: ["Фруктовый"],
    timestamp: NOW - 200 * DAY,
  }),
];

describe("история: фильтры", () => {
  it("без фильтров возвращает все чекины", () => {
    expect(filterCheckins(CHECKINS, EMPTY_HISTORY_FILTERS, NOW)).toHaveLength(
      3,
    );
    expect(hasActiveHistoryFilters(EMPTY_HISTORY_FILTERS)).toBe(false);
  });

  it("фильтрует по типу пива", () => {
    const result = filterCheckins(
      CHECKINS,
      { ...EMPTY_HISTORY_FILTERS, beerTypes: ["ipa", "stout"] },
      NOW,
    );
    expect(result.map((c) => c.id)).toEqual(["recent-ipa", "month-stout"]);
  });

  it("фильтрует по минимальной оценке", () => {
    const result = filterCheckins(
      CHECKINS,
      { ...EMPTY_HISTORY_FILTERS, minRating: 4 },
      NOW,
    );
    expect(result.map((c) => c.id)).toEqual(["recent-ipa", "old-wheat"]);
  });

  it("фильтрует по диапазону оценок с обеих сторон", () => {
    const onlyFour = filterCheckins(
      CHECKINS,
      { ...EMPTY_HISTORY_FILTERS, minRating: 4, maxRating: 4 },
      NOW,
    );
    expect(onlyFour.map((c) => c.id)).toEqual(["old-wheat"]);

    const threeToFour = filterCheckins(
      CHECKINS,
      { ...EMPTY_HISTORY_FILTERS, minRating: 3, maxRating: 4 },
      NOW,
    );
    expect(threeToFour.map((c) => c.id)).toEqual([
      "month-stout",
      "old-wheat",
    ]);

    const fullRange = filterCheckins(CHECKINS, EMPTY_HISTORY_FILTERS, NOW);
    expect(fullRange).toHaveLength(3);
  });

  it("фильтрует по периоду", () => {
    const week = filterCheckins(
      CHECKINS,
      { ...EMPTY_HISTORY_FILTERS, period: "week" },
      NOW,
    );
    expect(week.map((c) => c.id)).toEqual(["recent-ipa"]);

    const month = filterCheckins(
      CHECKINS,
      { ...EMPTY_HISTORY_FILTERS, period: "month" },
      NOW,
    );
    expect(month.map((c) => c.id)).toEqual(["recent-ipa", "month-stout"]);

    const year = filterCheckins(
      CHECKINS,
      { ...EMPTY_HISTORY_FILTERS, period: "year" },
      NOW,
    );
    expect(year.map((c) => c.id)).toEqual([
      "recent-ipa",
      "month-stout",
      "old-wheat",
    ]);
  });

  it("фильтрует по вкусовым тегам", () => {
    const result = filterCheckins(
      CHECKINS,
      { ...EMPTY_HISTORY_FILTERS, tasteTags: ["Кофе", "Цитрус"] },
      NOW,
    );
    expect(result.map((c) => c.id)).toEqual(["recent-ipa", "month-stout"]);
  });

  it("комбинирует категории фильтров", () => {
    const result = filterCheckins(
      CHECKINS,
      {
        beerTypes: ["ipa", "stout"],
        minRating: 4,
        maxRating: 5,
        period: "month",
        tasteTags: ["Цитрус"],
      },
      NOW,
    );
    expect(result.map((c) => c.id)).toEqual(["recent-ipa"]);
  });

  it("сообщает об активности любого фильтра", () => {
    expect(
      hasActiveHistoryFilters({
        ...EMPTY_HISTORY_FILTERS,
        minRating: 4,
      }),
    ).toBe(true);
  });
});
