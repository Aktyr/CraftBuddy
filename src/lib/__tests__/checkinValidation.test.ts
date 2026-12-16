import { MAX_ABV_PERCENT, MAX_VOLUME_ML } from "../constants";
import { validateCheckinForm } from "../checkinValidation";

describe("validateCheckinForm", () => {
  it("принимает корректные поля и нормализует значения", () => {
    const result = validateCheckinForm({
      name: "  Hazy IPA ",
      volume: "500",
      abv: "6,5",
      rating: 4,
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual({});
    expect(result.parsed).toEqual({
      name: "Hazy IPA",
      volumeMl: 500,
      abv: 6.5,
      rating: 4,
    });
  });

  it("объясняет пустые и некорректные значения", () => {
    const result = validateCheckinForm({
      name: "   ",
      volume: "abc",
      abv: "крепкое",
      rating: 0,
    });

    expect(result.valid).toBe(false);
    expect(result.parsed).toBeNull();
    expect(result.errors.name).toBe("Укажите название сорта.");
    expect(result.errors.volume).toContain("целым числом");
    expect(result.errors.abv).toContain("числом");
    expect(result.errors.rating).toContain("от 1 до 5");
  });

  it("проверяет границы объёма и крепости", () => {
    const tooMuch = validateCheckinForm({
      name: "Пиво",
      volume: String(MAX_VOLUME_ML + 1),
      abv: String(MAX_ABV_PERCENT + 0.1),
      rating: 5,
    });
    expect(tooMuch.errors.volume).toContain(`до ${MAX_VOLUME_ML} мл`);
    expect(tooMuch.errors.abv).toContain(`до ${MAX_ABV_PERCENT}%`);

    const zero = validateCheckinForm({
      name: "Пиво",
      volume: "0",
      abv: "0",
      rating: 5,
    });
    expect(zero.errors.volume).toContain("от 1");
    expect(zero.errors.abv).toContain("от 0,1");
  });

  it("принимает крайние допустимые значения", () => {
    const result = validateCheckinForm({
      name: "Пиво",
      volume: String(MAX_VOLUME_ML),
      abv: String(MAX_ABV_PERCENT),
      rating: 5,
    });
    expect(result.valid).toBe(true);
    expect(result.parsed?.volumeMl).toBe(MAX_VOLUME_ML);
    expect(result.parsed?.abv).toBe(MAX_ABV_PERCENT);
  });
});
