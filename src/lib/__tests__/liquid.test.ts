import { Checkin, UserProfile } from "../../types";
import { calculateCheckinBac, calculateCheckinProjectedBac } from "../bac";
import { BAC_LIMIT } from "../constants";
import { buildLiquidLayers, MAX_LIQUID_LAYERS } from "../liquid";

const NOW = 1_700_000_000_000;
const MINUTE = 60_000;

const profile: UserProfile = {
  weightKg: 70,
  gender: "male",
  preferredGlass: "pint",
};

const makeCheckin = (overrides: Partial<Checkin> = {}): Checkin => ({
  id: "c1",
  beerName: "Test",
  volumeMl: 500,
  abv: 5,
  rating: 4,
  glassType: "pint",
  beerType: "light",
  tasteTags: [],
  timestamp: NOW - 120 * MINUTE,
  ...overrides,
});

describe("buildLiquidLayers", () => {
  it("возвращает пустой список без чекинов", () => {
    expect(buildLiquidLayers([], profile, NOW)).toEqual([]);
  });

  it("делает один слой на один чекин", () => {
    const checkin = makeCheckin();
    const layers = buildLiquidLayers([checkin], profile, NOW);

    expect(layers).toHaveLength(1);
    expect(layers[0].id).toBe(checkin.id);
    expect(layers[0].beerType).toBe("light");
    expect(layers[0].heightRatio).toBeCloseTo(
      calculateCheckinProjectedBac(checkin, profile, NOW) / BAC_LIMIT,
      10,
    );
  });

  it("заполняет бокал сразу до прогнозируемого уровня", () => {
    // Пиво только что добавлено: по кривой всасывания BAC ещё нулевой,
    // но бокал уже должен стоять на уровне, который даст эта доза
    const justPoured = makeCheckin({ timestamp: NOW });
    const layers = buildLiquidLayers([justPoured], profile, NOW);

    expect(calculateCheckinBac(justPoured, profile, NOW)).toBe(0);
    expect(layers).toHaveLength(1);
    expect(layers[0].heightRatio).toBeGreaterThan(0);
    expect(layers[0].heightRatio).toBeCloseTo(
      calculateCheckinProjectedBac(justPoured, profile, NOW) / BAC_LIMIT,
      10,
    );
  });

  it("не пересчитывает уже налитые слои при добавлении чекина", () => {
    const first = makeCheckin({ id: "a", timestamp: NOW - 120 * MINUTE });
    const second = makeCheckin({
      id: "b",
      abv: 4,
      timestamp: NOW - 60 * MINUTE,
    });

    const before = buildLiquidLayers([first], profile, NOW);
    const after = buildLiquidLayers([first, second], profile, NOW);

    expect(after).toHaveLength(2);
    expect(after[0].id).toBe("a");
    expect(after[0].heightRatio).toBeCloseTo(before[0].heightRatio, 10);
  });

  it("уменьшает слой со временем", () => {
    const checkin = makeCheckin();
    const now = buildLiquidLayers([checkin], profile, NOW)[0].heightRatio;
    const later = buildLiquidLayers(
      [checkin],
      profile,
      NOW + 30 * MINUTE,
    )[0].heightRatio;

    expect(later).toBeLessThan(now);
  });

  it("выбрасывает полностью выветрившиеся чекины", () => {
    const fresh = makeCheckin({ id: "fresh", timestamp: NOW - 60 * MINUTE });
    const expired = makeCheckin({ id: "old", timestamp: NOW - 48 * 60 * MINUTE });

    const layers = buildLiquidLayers([expired, fresh], profile, NOW);

    expect(layers.map((l) => l.id)).toEqual(["fresh"]);
  });

  it("сортирует слои по порядку употребления и сохраняет id между тиками", () => {
    const late = makeCheckin({ id: "late", timestamp: NOW - 30 * MINUTE });
    const early = makeCheckin({ id: "early", timestamp: NOW - 90 * MINUTE });

    const layers = buildLiquidLayers([late, early], profile, NOW);
    const nextTick = buildLiquidLayers([late, early], profile, NOW + 5_000);

    expect(layers.map((l) => l.id)).toEqual(["early", "late"]);
    expect(nextTick.map((l) => l.id)).toEqual(["early", "late"]);
  });

  it("не переполняет бокал при большом количестве пива", () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      makeCheckin({
        id: `c${i}`,
        abv: 9,
        timestamp: NOW - (20 - i) * 10 * MINUTE,
      }),
    );

    const layers = buildLiquidLayers(many, profile, NOW);
    const total = layers.reduce((sum, layer) => sum + layer.heightRatio, 0);

    expect(layers).toHaveLength(MAX_LIQUID_LAYERS);
    expect(total).toBeLessThanOrEqual(1 + 1e-9);
    expect(layers.every((layer) => layer.heightRatio > 0)).toBe(true);
  });

  it("не отдаёт NaN при некорректном весе профиля", () => {
    const broken: UserProfile = { ...profile, weightKg: 0 };

    expect(buildLiquidLayers([makeCheckin()], broken, NOW)).toEqual([]);
  });

  it("не рисует слой для чекина из будущего", () => {
    const future = makeCheckin({ id: "future", timestamp: NOW + 60 * MINUTE });

    expect(buildLiquidLayers([future], profile, NOW)).toEqual([]);
  });
});
