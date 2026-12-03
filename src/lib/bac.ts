import { Checkin, UserProfile } from "../types";

const ALCOHOL_DENSITY = 0.789;
/** Средняя скорость элиминации алкоголя (промилле в час) по формуле Видмарка */
const ELIMINATION_RATE = 0.15;
/** Время полного всасывания дозы, минут */
const ABSORPTION_MIN = 45;
/** Коэффициент Видмарка: доля воды в теле */
const WIDMARK_R = { male: 0.68, female: 0.55 } as const;

/**
 * «Сырой» вклад дозы в BAC, без учёта времени: столько промилле даст весь алкоголь
 * из этого объёма, если он уже полностью всосался.
 */
function rawBacOf(checkin: Checkin, profile: UserProfile): number {
  const r = WIDMARK_R[profile.gender];
  const alcoholGrams = checkin.volumeMl * (checkin.abv / 100) * ALCOHOL_DENSITY;
  return alcoholGrams / (profile.weightKg * r);
}

/**
 * Вклад одного чекина в текущий BAC.
 * Зависит только от самого чекина, профиля и момента времени — не от остальной истории.
 * Благодаря этому вклады аддитивны: добавление нового чекина не меняет уже налитые слои бокала.
 * @param checkin Запись о выпитом пиве
 * @param profile Параметры пользователя (вес, пол)
 * @param now Текущее время в миллисекундах
 * @returns Остаточный BAC от этой дозы в промилле, не меньше нуля
 */
export function calculateCheckinBac(
  checkin: Checkin,
  profile: UserProfile,
  now: number = Date.now(),
): number {
  // Некорректный вес дал бы деление на ноль и NaN в геометрии бокала
  if (!(profile.weightKg > 0)) return 0;

  const minutesPassed = (now - checkin.timestamp) / 60_000;
  // Доза ещё не выпита на этот момент: вклада быть не может.
  // Без этой проверки график прошлого рос бы с каждым новым чекином.
  if (minutesPassed < 0) return 0;

  const rawBac = rawBacOf(checkin, profile);

  // Квадратичная кривая всасывания: 0 в момент 0, 1 в момент ABSORPTION_MIN
  let absorptionFactor = 1;
  if (minutesPassed < ABSORPTION_MIN) {
    const t = Math.max(0, minutesPassed) / ABSORPTION_MIN;
    absorptionFactor = t * (2 - t);
  }

  const hoursPassed = minutesPassed / 60;
  return Math.max(
    0,
    rawBac * absorptionFactor - ELIMINATION_RATE * hoursPassed,
  );
}

/**
 * Прогнозируемый вклад дозы: как если бы она уже полностью всосалась.
 * Используется для заполнения бокала — он должен встать на уровень, который даст
 * выпитое пиво, сразу после чекина, а не подрастать 45 минут вместе с кривой всасывания.
 * @returns Прогнозируемый BAC от этой дозы в промилле, не меньше нуля
 */
export function calculateCheckinProjectedBac(
  checkin: Checkin,
  profile: UserProfile,
  now: number = Date.now(),
): number {
  if (!(profile.weightKg > 0)) return 0;

  const elapsedMs = now - checkin.timestamp;
  if (elapsedMs < 0) return 0;

  return Math.max(
    0,
    rawBacOf(checkin, profile) - ELIMINATION_RATE * (elapsedMs / 3_600_000),
  );
}

/**
 * Рассчитывает текущую концентрацию алкоголя в крови (BAC).
 * Включает модель всасывания: пик достигается через ABSORPTION_MIN после чекина.
 * @param checkins История чекинов
 * @param profile Параметры пользователя (вес, пол)
 * @param now Текущее время в миллисекундах
 * @returns Текущий уровень BAC в промилле
 */
export function calculateBac(
  checkins: Checkin[],
  profile: UserProfile,
  now: number = Date.now(),
): number {
  return checkins.reduce(
    (total, checkin) => total + calculateCheckinBac(checkin, profile, now),
    0,
  );
}

/**
 * Суммарный BAC с учётом каждой дозы сразу после чекина.
 *
 * Именно это значение видит пользователь и именно оно задаёт уровень в бокале:
 * после добавления пива цифра поднимается мгновенно, а не растёт 45 минут.
 * Кривая всасывания остаётся только для превентивного прогноза
 * ({@link calculatePeakBac}).
 *
 * @param checkins История чекинов
 * @param profile Параметры пользователя (вес, пол)
 * @param now Текущее время в миллисекундах
 * @returns Суммарный учтённый BAC в промилле
 */
export function calculateProjectedBac(
  checkins: Checkin[],
  profile: UserProfile,
  now: number = Date.now(),
): number {
  return checkins.reduce(
    (total, checkin) =>
      total + calculateCheckinProjectedBac(checkin, profile, now),
    0,
  );
}

/**
 * Рассчитывает прогнозируемый пик BAC в ближайшие 2 часа.
 * Используется для мгновенного заполнения стакана при чекине.
 */
export function calculatePeakBac(
  checkins: Checkin[],
  profile: UserProfile,
  now: number = Date.now(),
): number {
  let peak = 0;
  for (let t = now; t <= now + 2 * 60 * 60 * 1000; t += 5 * 60 * 1000) {
    const bac = calculateBac(checkins, profile, t);
    if (bac > peak) peak = bac;
  }
  return peak;
}
