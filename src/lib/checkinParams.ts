import { Checkin } from "../types";

export interface RepeatCheckinOptions {
  returnTo?: string;
  scanKey?: string;
}

/**
 * Параметры экрана чекина для повтора существующего чекина.
 *
 * Оценка передаётся обязательно: в режиме повтора поля и звёзды
 * заблокированы, а без оценки `validateCheckinForm` не пропускает форму
 * и кнопка «Повторить» остаётся неактивной.
 */
export function buildRepeatCheckinParams(
  source: Checkin,
  options: RepeatCheckinOptions = {},
): Record<string, string | undefined> {
  return {
    scannedName: source.beerName,
    scannedBrewery: source.brewery,
    scannedType: source.beerType,
    scannedBarcode: source.scannedBarcode,
    scannedAbv: String(source.abv),
    scannedVolume: String(source.volumeMl),
    scannedTasteTags: JSON.stringify(source.tasteTags),
    scannedRating: String(source.rating),
    ...(options.returnTo ? { returnTo: options.returnTo } : {}),
    ...(options.scanKey ? { _scanKey: options.scanKey } : {}),
  };
}
