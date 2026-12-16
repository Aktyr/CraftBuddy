import { MAX_ABV_PERCENT, MAX_VOLUME_ML } from "./constants";

export interface CheckinFormInput {
  name: string;
  volume: string;
  abv: string;
  rating: number;
}

export interface CheckinFormErrors {
  name?: string;
  volume?: string;
  abv?: string;
  rating?: string;
}

export interface ParsedCheckinForm {
  name: string;
  volumeMl: number;
  abv: number;
  rating: number;
}

export interface CheckinFormValidation {
  valid: boolean;
  errors: CheckinFormErrors;
  parsed: ParsedCheckinForm | null;
}

const VOLUME_PATTERN = /^\d+$/;
const ABV_PATTERN = /^\d+(?:[.,]\d+)?$/;

/**
 * Проверяет поля формы чекина и объясняет пользователю, что исправить.
 * `parsed` заполнен только для полностью валидной формы.
 */
export function validateCheckinForm(
  input: CheckinFormInput,
): CheckinFormValidation {
  const errors: CheckinFormErrors = {};

  const name = input.name.trim();
  if (!name) {
    errors.name = "Укажите название сорта.";
  }

  const volumeText = input.volume.trim();
  const volumeMl = Number(volumeText);
  if (!VOLUME_PATTERN.test(volumeText)) {
    errors.volume = "Введите объём целым числом, например 500.";
  } else if (volumeMl < 1 || volumeMl > MAX_VOLUME_ML) {
    errors.volume = `Объём должен быть от 1 до ${MAX_VOLUME_ML} мл.`;
  }

  const abvText = input.abv.trim();
  const abv = Number(abvText.replace(",", "."));
  if (!ABV_PATTERN.test(abvText)) {
    errors.abv = "Введите крепость числом, например 5.0.";
  } else if (abv < 0.1 || abv > MAX_ABV_PERCENT) {
    errors.abv = `Крепость должна быть от 0,1 до ${MAX_ABV_PERCENT}%.`;
  }

  if (!Number.isFinite(input.rating) || input.rating < 1 || input.rating > 5) {
    errors.rating = "Поставьте оценку от 1 до 5 звёзд.";
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    parsed: valid ? { name, volumeMl, abv, rating: input.rating } : null,
  };
}
