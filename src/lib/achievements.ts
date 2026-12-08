import { Achievement, AchievementId, Checkin } from "../types";

/** Сводные показатели, по которым считаются достижения. */
export interface AchievementStats {
  checkins: number;
  uniqueBeers: number;
  beerTypes: number;
  water: number;
  perfectRatings: number;
  strongBeers: number;
  bigPours: number;
  scanned: number;
}

export interface AchievementDefinition extends Achievement {
  /** Поле статистики, по которому открывается достижение. */
  metric: keyof AchievementStats;
  /** Сколько нужно набрать. */
  target: number;
}

/** Считаем сводку один раз: уникальные сорта и типы — через Set. */
export function computeAchievementStats(
  checkins: Checkin[],
  waterCount: number,
): AchievementStats {
  return {
    checkins: checkins.length,
    uniqueBeers: new Set(checkins.map((c) => c.beerName.toLowerCase())).size,
    beerTypes: new Set(checkins.map((c) => c.beerType)).size,
    water: waterCount,
    perfectRatings: checkins.filter((c) => c.rating >= 5).length,
    strongBeers: checkins.filter((c) => c.abv >= 10).length,
    bigPours: checkins.filter((c) => c.volumeMl >= 1000).length,
    scanned: checkins.filter((c) => !!c.scannedBarcode).length,
  };
}

/**
 * Достижения идут от простых к сложным: первые открываются за один чекин,
 * последние — за десятки. Порядок в массиве задаёт порядок карточек.
 */
export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: "first_beer",
    title: "Первое пиво",
    description: "Сделай первый чекин",
    emoji: "🍺",
    metric: "checkins",
    target: 1,
  },
  {
    id: "taster",
    title: "Дегустатор",
    description: "10 чекинов",
    emoji: "🏅",
    metric: "checkins",
    target: 10,
  },
  {
    id: "connoisseur",
    title: "Ценитель",
    description: "25 чекинов",
    emoji: "🎩",
    metric: "checkins",
    target: 25,
  },
  {
    id: "legend",
    title: "Легенда бара",
    description: "50 чекинов",
    emoji: "👑",
    metric: "checkins",
    target: 50,
  },
  {
    id: "gourmet",
    title: "Гурман",
    description: "5 уникальных сортов",
    emoji: "👨‍🍳",
    metric: "uniqueBeers",
    target: 5,
  },
  {
    id: "collector",
    title: "Коллекционер",
    description: "10 уникальных сортов",
    emoji: "📚",
    metric: "uniqueBeers",
    target: 10,
  },
  {
    id: "traveler",
    title: "Путешественник",
    description: "Попробуй все 5 типов пива",
    emoji: "🌍",
    metric: "beerTypes",
    target: 5,
  },
  {
    id: "teetotaler",
    title: "Трезвенник",
    description: "Нажми «Вода» 5 раз",
    emoji: "💧",
    metric: "water",
    target: 5,
  },
  {
    id: "aquaman",
    title: "Аквамен",
    description: "Нажми «Вода» 20 раз",
    emoji: "🌊",
    metric: "water",
    target: 20,
  },
  {
    id: "critic",
    title: "Критик",
    description: "3 пива с оценкой 5★",
    emoji: "⭐",
    metric: "perfectRatings",
    target: 3,
  },
  {
    id: "strong",
    title: "Крепкий орешек",
    description: "Пиво крепче 10%",
    emoji: "💪",
    metric: "strongBeers",
    target: 1,
  },
  {
    id: "big_gulp",
    title: "Большой глоток",
    description: "Чекин объёмом от литра",
    emoji: "🪣",
    metric: "bigPours",
    target: 1,
  },
  {
    id: "scanner",
    title: "Технолог",
    description: "Отсканируй штрихкод пива",
    emoji: "📷",
    metric: "scanned",
    target: 1,
  },
];

/** Текущий прогресс достижения и цель; `null` — неизвестный id. */
export function getAchievementProgress(
  id: AchievementId,
  checkins: Checkin[],
  waterCount: number,
): { current: number; target: number } | null {
  const definition = ACHIEVEMENTS.find((item) => item.id === id);
  if (!definition) return null;

  const stats = computeAchievementStats(checkins, waterCount);
  return {
    current: Math.min(stats[definition.metric], definition.target),
    target: definition.target,
  };
}

export function getUnlockedAchievements(
  checkins: Checkin[],
  waterCount: number,
): Set<AchievementId> {
  const stats = computeAchievementStats(checkins, waterCount);
  const unlocked = new Set<AchievementId>();

  for (const achievement of ACHIEVEMENTS) {
    if (stats[achievement.metric] >= achievement.target) {
      unlocked.add(achievement.id);
    }
  }

  return unlocked;
}
