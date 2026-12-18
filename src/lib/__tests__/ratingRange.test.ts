import { formatRatingRange, isRatingRangeActive } from "../ratingRange";

describe("диапазон оценок", () => {
  it("считает полный диапазон 1–5 неактивным", () => {
    expect(isRatingRangeActive(1, 5)).toBe(false);
    expect(isRatingRangeActive(2, 5)).toBe(true);
    expect(isRatingRangeActive(1, 4)).toBe(true);
    expect(isRatingRangeActive(4, 4)).toBe(true);
  });

  it("подписывает выбранный диапазон", () => {
    expect(formatRatingRange(1, 5)).toBe("Любая");
    expect(formatRatingRange(4, 5)).toBe("4–5 ★");
    expect(formatRatingRange(1, 4)).toBe("1–4 ★");
    expect(formatRatingRange(4, 4)).toBe("4 ★");
  });
});
