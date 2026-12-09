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
  /**
   * Непрозрачность румяных щёчек: 0 — нет, 1 — ярко. Румянец — часть
   * состояния «подвыпил», а не постоянная деталь морды.
   */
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
    blush: 0,
  },
  happy: {
    eyeOpen: 0.55,
    pupilShift: 0,
    tongue: false,
    mouth: "smile",
    sweat: false,
    stars: false,
    blush: 0.46,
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
    blush: 0,
  },
  critical: {
    eyeOpen: 1.15,
    pupilShift: 0,
    tongue: false,
    mouth: "open",
    // Перепил: румянец уходит, остаётся только капля пота.
    sweat: true,
    stars: false,
    blush: 0,
  },
  forecast: {
    eyeOpen: 0.9,
    pupilShift: 6,
    tongue: false,
    mouth: "frown",
    sweat: true,
    stars: false,
    blush: 0,
  },
  levelUp: {
    eyeOpen: 0.4,
    pupilShift: 0,
    tongue: false,
    mouth: "smile",
    sweat: false,
    stars: true,
    blush: 0,
  },
};

export function getCompanionExpression(
  state: CompanionState,
): CompanionExpression {
  return EXPRESSIONS[state];
}

export type CompanionSkin = "classic" | "ginger" | "snow" | "tuxedo";

/** Тип окраса: от него зависит, какие отметины рисуются поверх тела. */
export type CompanionPattern = "tabby" | "tuxedo";

export interface CompanionPalette {
  /** Основной цвет шерсти. */
  body: string;
  /** Грудь, живот и морда. */
  belly: string;
  /** Полоски табби и другие отметины поверх шерсти. */
  marking: string;
  /** Внутренняя часть уха. */
  ear: string;
  eye: string;
  pupil: string;
  nose: string;
  tongue: string;
  /** Усы и мелкие детали. */
  detail: string;
  /** Цвет румянца на щеках. */
  blush: string;
  /** Контур силуэта: держит светлые окрасы на светлом фоне. */
  outline: string;
}

/**
 * Окрасы разведены по температуре и светлоте, чтобы коты читались даже
 * миниатюрами: тёплый дымчатый табби, рыжий, холодный серебристый табби
 * и классический смокинг. У каждого есть свой акцент — полоски, контрастная
 * манишка или белая морда, — за который цепляется глаз.
 */
export const COMPANION_SKINS: Record<CompanionSkin, CompanionPalette> = {
  classic: {
    body: "#8B8F98",
    belly: "#F5EFE4",
    marking: "#5C6270",
    ear: "#C58C8C",
    eye: "#8FC45A",
    pupil: "#222C21",
    nose: "#D98C8C",
    tongue: "#C96B8E",
    detail: "#4C525E",
    blush: "#F09A9A",
    outline: "#565C68",
  },
  ginger: {
    body: "#DE8A3A",
    belly: "#FBEDD6",
    marking: "#A95A18",
    ear: "#CE7A66",
    eye: "#F4C84F",
    pupil: "#3A2110",
    nose: "#C97B6E",
    tongue: "#CD6095",
    detail: "#8A4315",
    blush: "#F08A72",
    outline: "#A85A1B",
  },
  snow: {
    body: "#B7CADD",
    belly: "#FAFCFF",
    marking: "#6484A3",
    ear: "#D9A0AC",
    eye: "#3F86C9",
    pupil: "#1E2A38",
    nose: "#EBA3B4",
    tongue: "#E58FA8",
    detail: "#7E8FA2",
    blush: "#F2A7B4",
    outline: "#8CA0B5",
  },
  tuxedo: {
    body: "#232833",
    belly: "#FFFFFF",
    marking: "#FFFFFF",
    ear: "#C98A98",
    eye: "#F5C542",
    pupil: "#121212",
    nose: "#E8A0A0",
    tongue: "#CD6095",
    detail: "#111827",
    blush: "#E58A8A",
    outline: "#11151C",
  },
};

export const COMPANION_PATTERNS: Record<CompanionSkin, CompanionPattern> = {
  classic: "tabby",
  ginger: "tabby",
  snow: "tabby",
  tuxedo: "tuxedo",
};
