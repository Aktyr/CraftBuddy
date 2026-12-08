import { CompanionState } from "../types";

/**
 * Выражение лица компаньона. Держим его отдельно от компонента, чтобы
 * состояния можно было проверить тестами без рендера SVG.
 */
export type CompanionMouth = "none" | "smile" | "frown" | "open";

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
  /** Непрозрачность румяных щёчек: 0 — нет, 1 — ярко. */
  blush: number;
}

const EXPRESSIONS: Record<CompanionState, CompanionExpression> = {
  idle: {
    eyeOpen: 1,
    pupilShift: 0,
    tongue: true,
    mouth: "none",
    sweat: false,
    stars: false,
    blush: 0.22,
  },
  happy: {
    eyeOpen: 0.55,
    pupilShift: 0,
    tongue: false,
    mouth: "smile",
    sweat: false,
    stars: false,
    blush: 0.5,
  },
  cheerful: {
    eyeOpen: 0.35,
    pupilShift: 0,
    tongue: false,
    mouth: "smile",
    sweat: false,
    stars: false,
    blush: 0.62,
  },
  warning: {
    eyeOpen: 0.75,
    pupilShift: 0,
    tongue: false,
    mouth: "frown",
    sweat: true,
    stars: false,
    blush: 0.18,
  },
  critical: {
    eyeOpen: 1.15,
    pupilShift: 0,
    tongue: false,
    mouth: "open",
    sweat: false,
    stars: false,
    blush: 0.12,
  },
  forecast: {
    eyeOpen: 0.9,
    pupilShift: 6,
    tongue: false,
    mouth: "frown",
    sweat: true,
    stars: false,
    blush: 0.2,
  },
  levelUp: {
    eyeOpen: 0.4,
    pupilShift: 0,
    tongue: false,
    mouth: "smile",
    sweat: false,
    stars: true,
    blush: 0.55,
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
  /** Цвет румянца на щеках. */
  blush: string;
}

/**
 * Окрасы подобраны так, чтобы даже силуэт головы отличался: тёплый серый
 * табби, рыжий, снежный и чёрный смокинг с белой манишкой. Глаза тоже
 * контрастные — зелёные, янтарные и голубые.
 */
export const COMPANION_SKINS: Record<CompanionSkin, CompanionPalette> = {
  classic: {
    body: "#8D919B",
    belly: "#F7F1E6",
    eye: "#9ACD6B",
    pupil: "#233024",
    nose: "#D98C8C",
    tongue: "#C96B8E",
    detail: "#5B6270",
    blush: "#F0A3A3",
  },
  ginger: {
    body: "#D97706",
    belly: "#FEF3C7",
    eye: "#F7D154",
    pupil: "#3F2410",
    nose: "#C68282",
    tongue: "#CD6095",
    detail: "#92400E",
    blush: "#F28B82",
  },
  snow: {
    body: "#E9E4DC",
    belly: "#FFFFFF",
    eye: "#7FB5E8",
    pupil: "#2B3A4A",
    nose: "#F2A0B8",
    tongue: "#F472B6",
    detail: "#A8A29E",
    blush: "#F7A8B8",
  },
  tuxedo: {
    body: "#1F232B",
    belly: "#FFFFFF",
    eye: "#F5C542",
    pupil: "#121212",
    nose: "#E8A0A0",
    tongue: "#CD6095",
    detail: "#111827",
    blush: "#E58A8A",
  },
};
