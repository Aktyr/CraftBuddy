/** Диапазон оценок в фильтрах: целые звёзды от 1 до 5. */
export const RATING_MIN = 1;
export const RATING_MAX = 5;

/** Фильтр по оценке активен, только если диапазон уже полного 1–5. */
export function isRatingRangeActive(min: number, max: number): boolean {
  return min > RATING_MIN || max < RATING_MAX;
}

/** Подпись выбранного диапазона для заголовка фильтра. */
export function formatRatingRange(min: number, max: number): string {
  if (!isRatingRangeActive(min, max)) return "Любая";
  if (min === max) return `${min} ★`;
  return `${min}–${max} ★`;
}
