import {
  ACHIEVEMENTS,
  computeAchievementStats,
  getAchievementProgress,
  getUnlockedAchievements,
} from "../achievements";
import { Checkin } from "../../types";

/** Чекин с предсказуемыми полями: тесту важны только пороги. */
function checkin(overrides: Partial<Checkin> = {}): Checkin {
  return {
    id: Math.random().toString(36).slice(2),
    beerName: "Лагер",
    volumeMl: 500,
    abv: 5,
    rating: 4,
    glassType: "pint",
    beerType: "light",
    tasteTags: [],
    timestamp: 1_700_000_000_000,
    ...overrides,
  };
}

describe("ACHIEVEMENTS", () => {
  it("содержит уникальные id и положительные цели", () => {
    const ids = new Set(ACHIEVEMENTS.map((item) => item.id));
    expect(ids.size).toBe(ACHIEVEMENTS.length);
    for (const item of ACHIEVEMENTS) {
      expect(item.target).toBeGreaterThan(0);
    }
  });

  it("расширенный список покрывает дегустацию, воду и сканер", () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(12);
    const ids = ACHIEVEMENTS.map((item) => item.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "connoisseur",
        "legend",
        "collector",
        "aquaman",
        "critic",
        "strong",
        "big_gulp",
        "scanner",
      ]),
    );
  });
});

describe("computeAchievementStats", () => {
  it("считает уникальные сорта и типы без повторов", () => {
    const stats = computeAchievementStats(
      [
        checkin({ beerName: "Лагер", beerType: "light" }),
        checkin({ beerName: "лагер", beerType: "light" }),
        checkin({ beerName: "Стаут", beerType: "stout" }),
      ],
      2,
    );

    expect(stats.checkins).toBe(3);
    expect(stats.uniqueBeers).toBe(2);
    expect(stats.beerTypes).toBe(2);
    expect(stats.water).toBe(2);
  });

  it("считает оценку, крепость, объём и сканирование", () => {
    const stats = computeAchievementStats(
      [
        checkin({ rating: 5, abv: 12, volumeMl: 1000, scannedBarcode: "123" }),
        checkin({ rating: 4 }),
      ],
      0,
    );

    expect(stats.perfectRatings).toBe(1);
    expect(stats.strongBeers).toBe(1);
    expect(stats.bigPours).toBe(1);
    expect(stats.scanned).toBe(1);
  });
});

describe("getUnlockedAchievements", () => {
  it("открывает достижения только по достижении цели", () => {
    const unlocked = getUnlockedAchievements([checkin()], 0);
    expect(unlocked.has("first_beer")).toBe(true);
    expect(unlocked.has("taster")).toBe(false);
    expect(unlocked.has("scanner")).toBe(false);
    expect(unlocked.has("teetotaler")).toBe(false);
  });

  it("открывает водные достижения по счётчику", () => {
    expect(getUnlockedAchievements([], 5).has("teetotaler")).toBe(true);
    expect(getUnlockedAchievements([], 19).has("aquaman")).toBe(false);
    expect(getUnlockedAchievements([], 20).has("aquaman")).toBe(true);
  });
});

describe("getAchievementProgress", () => {
  it("не показывает прогресс выше цели", () => {
    const progress = getAchievementProgress(
      "gourmet",
      Array.from({ length: 8 }, (_, index) =>
        checkin({ beerName: `Сорт ${index}` }),
      ),
      0,
    );

    expect(progress).toEqual({ current: 5, target: 5 });
  });

  it("возвращает текущий прогресс и цель", () => {
    const progress = getAchievementProgress(
      "scanner",
      [checkin({ scannedBarcode: "4600000000000" })],
      0,
    );

    expect(progress).toEqual({ current: 1, target: 1 });
  });
});
