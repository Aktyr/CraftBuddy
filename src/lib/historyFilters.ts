import { BeerType, Checkin, TasteTag } from "../types";

export type HistoryPeriod = "all" | "week" | "month" | "year";

export interface HistoryFilters {
  beerTypes: BeerType[];
  minRating: number;
  period: HistoryPeriod;
  tasteTags: TasteTag[];
}

export const EMPTY_HISTORY_FILTERS: HistoryFilters = {
  beerTypes: [],
  minRating: 0,
  period: "all",
  tasteTags: [],
};

export const HISTORY_PERIOD_OPTIONS: { value: HistoryPeriod; label: string }[] =
  [
    { value: "all", label: "Всё время" },
    { value: "week", label: "Неделя" },
    { value: "month", label: "Месяц" },
    { value: "year", label: "Год" },
  ];

export const HISTORY_RATING_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Любая" },
  { value: 4, label: "4 и выше" },
  { value: 5, label: "5" },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_MS: Record<Exclude<HistoryPeriod, "all">, number> = {
  week: 7 * DAY_MS,
  month: 30 * DAY_MS,
  year: 365 * DAY_MS,
};

export function hasActiveHistoryFilters(filters: HistoryFilters): boolean {
  return (
    filters.beerTypes.length > 0 ||
    filters.minRating > 0 ||
    filters.period !== "all" ||
    filters.tasteTags.length > 0
  );
}

/**
 * Фильтрует чекины по типу, оценке, периоду и вкусовым тегам.
 * Несколько выбранных типов или тегов объединяются по «или»,
 * разные категории фильтров — по «и».
 */
export function filterCheckins(
  checkins: Checkin[],
  filters: HistoryFilters,
  now: number,
): Checkin[] {
  const since =
    filters.period === "all" ? null : now - PERIOD_MS[filters.period];

  return checkins.filter((checkin) => {
    if (
      filters.beerTypes.length > 0 &&
      !filters.beerTypes.includes(checkin.beerType)
    ) {
      return false;
    }
    if (filters.minRating > 0 && checkin.rating < filters.minRating) {
      return false;
    }
    if (since !== null && checkin.timestamp < since) {
      return false;
    }
    if (
      filters.tasteTags.length > 0 &&
      !filters.tasteTags.some((tag) => checkin.tasteTags.includes(tag))
    ) {
      return false;
    }
    return true;
  });
}
