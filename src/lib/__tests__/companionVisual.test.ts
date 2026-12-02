import {
  COMPANION_SKINS,
  CompanionSkin,
  getCompanionExpression,
} from "../companionVisual";
import { CompanionState } from "../../types";

const STATES: CompanionState[] = [
  "idle",
  "happy",
  "cheerful",
  "warning",
  "critical",
  "forecast",
  "levelUp",
];

describe("getCompanionExpression", () => {
  it("возвращает выражение для каждого состояния", () => {
    for (const state of STATES) {
      expect(getCompanionExpression(state)).toBeDefined();
    }
  });

  it("держит глаза открытыми в обычном состоянии", () => {
    expect(getCompanionExpression("idle").eyeOpen).toBe(1);
  });

  it("прищуривает глаза при радости и подъёме уровня", () => {
    expect(getCompanionExpression("happy").eyeOpen).toBeLessThan(1);
    expect(getCompanionExpression("levelUp").eyeOpen).toBeLessThan(1);
  });

  it("округляет глаза при критическом уровне", () => {
    expect(getCompanionExpression("critical").eyeOpen).toBeGreaterThan(1);
  });

  it("показывает язык только в спокойном ожидании", () => {
    expect(getCompanionExpression("idle").tongue).toBe(true);
    expect(getCompanionExpression("happy").tongue).toBe(false);
    expect(getCompanionExpression("critical").tongue).toBe(false);
    expect(getCompanionExpression("warning").tongue).toBe(false);
  });

  it("улыбается в радостных состояниях и хмурится в тревожных", () => {
    expect(getCompanionExpression("happy").mouth).toBe("smile");
    expect(getCompanionExpression("cheerful").mouth).toBe("smile");
    expect(getCompanionExpression("levelUp").mouth).toBe("smile");
    expect(getCompanionExpression("warning").mouth).toBe("frown");
    expect(getCompanionExpression("forecast").mouth).toBe("frown");
    expect(getCompanionExpression("critical").mouth).toBe("open");
  });

  it("добавляет каплю пота при предупреждении и прогнозе", () => {
    expect(getCompanionExpression("warning").sweat).toBe(true);
    expect(getCompanionExpression("forecast").sweat).toBe(true);
    expect(getCompanionExpression("idle").sweat).toBe(false);
  });

  it("включает звёзды и праздничную ауру только на повышении уровня", () => {
    const levelUp = getCompanionExpression("levelUp");
    expect(levelUp.stars).toBe(true);
    expect(levelUp.aura).toBe("celebrate");

    for (const state of STATES.filter((s) => s !== "levelUp")) {
      expect(getCompanionExpression(state).stars).toBe(false);
      expect(getCompanionExpression(state).aura).not.toBe("celebrate");
    }
  });

  it("красная аура только у критического состояния", () => {
    expect(getCompanionExpression("critical").aura).toBe("danger");
  });

  it("сдвигает зрачки в сторону при прогнозе", () => {
    expect(getCompanionExpression("forecast").pupilShift).not.toBe(0);
    expect(getCompanionExpression("idle").pupilShift).toBe(0);
  });
});

describe("COMPANION_SKINS", () => {
  const SKINS: CompanionSkin[] = ["classic", "ginger", "snow", "tuxedo"];

  it("содержит полную палитру для каждого скина", () => {
    for (const skin of SKINS) {
      const palette = COMPANION_SKINS[skin];
      expect(palette).toBeDefined();
      for (const value of Object.values(palette)) {
        expect(value).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
    }
  });

  it("отличает основной цвет тела у разных скинов", () => {
    const bodies = new Set(SKINS.map((skin) => COMPANION_SKINS[skin].body));
    expect(bodies.size).toBe(SKINS.length);
  });
});
