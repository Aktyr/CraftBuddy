/** Минимальный возраст для входа в приложение. */
export const ADULT_AGE = 18;

/** Разобранная дата рождения из профиля VK. */
export interface Birthday {
  day: number;
  month: number;
  year: number;
}

const BIRTHDAY_PATTERN = /^(\d{2})\.(\d{2})\.(\d{4})$/;

/**
 * Разбирает дату рождения VK формата `DD.MM.YYYY`.
 *
 * Возвращает `null` для пустого значения, неполной даты (VK иногда скрывает
 * год) и несуществующих дней вроде 31.02. Проверять возраст по такой дате
 * нельзя, поэтому вызывающая сторона обязана обработать `null`.
 */
export function parseBirthday(value: string | null | undefined): Birthday | null {
  if (!value) return null;

  const match = BIRTHDAY_PATTERN.exec(value.trim());
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (year < 1900 || year > 2100) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1) return null;

  // Date сам переносит 31.02 на март, поэтому сверяем компоненты обратно.
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return { day, month, year };
}

/** Полных лет на указанную дату. */
export function calculateAge(birthday: Birthday, today: Date): number {
  const month = today.getMonth() + 1;
  const day = today.getDate();
  const hadBirthday =
    month > birthday.month ||
    (month === birthday.month && day >= birthday.day);

  return today.getFullYear() - birthday.year - (hadBirthday ? 0 : 1);
}

/** Проверяет, что дата рождения существует и человеку уже исполнилось 18. */
export function isAdult(
  value: string | null | undefined,
  today: Date = new Date(),
): boolean {
  const birthday = parseBirthday(value);
  if (birthday === null) return false;

  return calculateAge(birthday, today) >= ADULT_AGE;
}
