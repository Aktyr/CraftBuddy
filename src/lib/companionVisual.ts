import { CompanionState } from "../types";

/**
 * Выражение лица компаньона. Держим его отдельно от компонента, чтобы
 * состояния можно было проверить тестами без рендера SVG.
 */
export type CompanionMouth = "none" | "smile" | "frown" | "open";
export type CompanionAura = "danger" | "info" | "celebrate" | null;

export interface CompanionExpression {
  /** Насколько открыты глаза: 1 — обычные, 0 — закрыты, >1 — широко. */
  eyeOpen: number;
  /** Смещение зрачков по горизонтали: компаньон смотрит в сторону. */
  pupilShift: number;
  /** Высунут ли язык. */
  tongue: boolean;
  mouth: CompanionMouth;
  /** Капля пота у виска. */
  sweat: boolean;
  /** Звёзды вокруг головы на повышении уровня. */
  stars: boolean;
  aura: CompanionAura;
}

const EXPRESSIONS: Record<CompanionState, CompanionExpression> = {
  idle: {
    eyeOpen: 1,
    pupilShift: 0,
    tongue: true,
    mouth: "none",
    sweat: false,
    stars: false,
    aura: null,
  },
  happy: {
    eyeOpen: 0.55,
    pupilShift: 0,
    tongue: false,
    mouth: "smile",
    sweat: false,
    stars: false,
    aura: null,
  },
  cheerful: {
    eyeOpen: 0.35,
    pupilShift: 0,
    tongue: false,
    mouth: "smile",
    sweat: false,
    stars: false,
    aura: null,
  },
  warning: {
    eyeOpen: 0.75,
    pupilShift: 0,
    tongue: false,
    mouth: "frown",
    sweat: true,
    stars: false,
    aura: "info",
  },
  critical: {
    eyeOpen: 1.15,
    pupilShift: 0,
    tongue: false,
    mouth: "open",
    sweat: false,
    stars: false,
    aura: "danger",
  },
  forecast: {
    eyeOpen: 0.9,
    pupilShift: 6,
    tongue: false,
    mouth: "frown",
    sweat: true,
    stars: false,
    aura: "info",
  },
  levelUp: {
    eyeOpen: 0.4,
    pupilShift: 0,
    tongue: false,
    mouth: "smile",
    sweat: false,
    stars: true,
    aura: "celebrate",
  },
};

export function getCompanionExpression(
  state: CompanionState,
): CompanionExpression {
  return EXPRESSIONS[state];
}

export type CompanionSkin = "classic" | "ginger" | "snow" | "tuxedo";

export interface CompanionPalette {
  body: string;
  belly: string;
  eye: string;
  pupil: string;
  nose: string;
  tongue: string;
  /** Цвет усов и других мелких деталей. */
  detail: string;
}

export const COMPANION_SKINS: Record<CompanionSkin, CompanionPalette> = {
  classic: {
    body: "#0C090A",
    belly: "#FFFFFF",
    eye: "#F2D267",
    pupil: "#0C090A",
    nose: "#C68282",
    tongue: "#CD6095",
    detail: "#0C090A",
  },
  ginger: {
    body: "#D97706",
    belly: "#FEF3C7",
    eye: "#FDE68A",
    pupil: "#3F2410",
    nose: "#C68282",
    tongue: "#CD6095",
    detail: "#7C2D12",
  },
  snow: {
    body: "#E7E5E4",
    belly: "#FFFFFF",
    eye: "#93C5FD",
    pupil: "#1F2937",
    nose: "#F9A8D4",
    tongue: "#F472B6",
    detail: "#6B7280",
  },
  tuxedo: {
    body: "#111827",
    belly: "#FFFFFF",
    eye: "#FCD34D",
    pupil: "#111827",
    nose: "#C68282",
    tongue: "#CD6095",
    detail: "#111827",
  },
};
