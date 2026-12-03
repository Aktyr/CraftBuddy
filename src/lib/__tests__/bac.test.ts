import { Checkin, UserProfile } from "../../types";
import { calculateBac, calculateProjectedBac } from "../bac";

const profile: UserProfile = {
  weightKg: 70,
  gender: "male",
  preferredGlass: "pint",
};

const makeCheckin = (
  volumeMl: number,
  abv: number,
  minutesAgo: number,
): Checkin => ({
  id: "x",
  beerName: "Test",
  volumeMl,
  abv,
  rating: 4,
  glassType: "pint",
  beerType: "light",
  tasteTags: [],
  timestamp: Date.now() - minutesAgo * 60_000,
});

describe("calculateBac", () => {
  it("возвращает 0 при пустом списке", () => {
    expect(calculateBac([], profile)).toBe(0);
  });

  it("растёт в фазе всасывания", () => {
    const now = Date.now();
    const start = calculateBac([makeCheckin(500, 5, 0)], profile, now);
    const mid = calculateBac([makeCheckin(500, 5, 22)], profile, now);
    expect(mid).toBeGreaterThan(start);
  });

  it("падает после пика всасывания", () => {
    const now = Date.now();
    const peak = calculateBac([makeCheckin(500, 5, 45)], profile, now);
    const later = calculateBac([makeCheckin(500, 5, 120)], profile, now);
    expect(later).toBeLessThan(peak);
  });

  it("полностью выветривается", () => {
    expect(calculateBac([makeCheckin(500, 5, 2000)], profile)).toBe(0);
  });

  it("женский BAC выше при тех же параметрах", () => {
    const female: UserProfile = {
      weightKg: 70,
      gender: "female",
      preferredGlass: "pint",
    };
    const now = Date.now();
    const maleBac = calculateBac([makeCheckin(500, 5, 60)], profile, now);
    const femaleBac = calculateBac([makeCheckin(500, 5, 60)], female, now);
    expect(femaleBac).toBeGreaterThan(maleBac);
  });

  it("суммируется от нескольких чекинов", () => {
    const now = Date.now();
    const single = calculateBac([makeCheckin(500, 5, 60)], profile, now);
    const double = calculateBac(
      [makeCheckin(500, 5, 60), makeCheckin(500, 5, 60)],
      profile,
      now,
    );
    expect(double).toBeGreaterThan(single);
  });

  it("не уходит в минус", () => {
    expect(calculateBac([makeCheckin(100, 4, 10_000)], profile)).toBe(0);
  });

  it("не учитывает чекин, который ещё не случился", () => {
    const now = Date.now();
    const future = makeCheckin(500, 5, -120);

    expect(calculateBac([future], profile, now)).toBe(0);
  });

  it("новый чекин не поднимает кривую прошлого", () => {
    const now = Date.now();
    const past = makeCheckin(500, 5, 120);
    const future = makeCheckin(500, 5, -60);
    const moment = now - 30 * 60_000;

    const before = calculateBac([past], profile, moment);
    const after = calculateBac([past, future], profile, moment);

    expect(before).toBeGreaterThan(0);
    expect(after).toBeCloseTo(before, 12);
  });
});

describe("calculateProjectedBac", () => {
  it("учитывает свежую дозу сразу, без задержки всасывания", () => {
    const fresh = makeCheckin(500, 8, 0);
    const now = fresh.timestamp;

    expect(calculateBac([fresh], profile, now)).toBe(0);
    expect(calculateProjectedBac([fresh], profile, now)).toBeGreaterThan(0.5);
  });

  it("суммирует вклады всех доз", () => {
    const now = Date.now();
    const first = makeCheckin(500, 5, 60);
    const second = makeCheckin(500, 5, 60);

    const combined = calculateProjectedBac([first, second], profile, now);
    const single = calculateProjectedBac([first], profile, now);

    expect(combined).toBeCloseTo(single * 2, 10);
  });

  it("не учитывает чекин из будущего", () => {
    const now = Date.now();
    expect(calculateProjectedBac([makeCheckin(500, 5, -60)], profile, now)).toBe(
      0,
    );
  });
});
