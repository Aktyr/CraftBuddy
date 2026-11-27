import { Checkin, UserProfile } from "../types";
import { LiquidLayer } from "../types/LiquidLayer";
import { calculateCheckinProjectedBac } from "./bac";
import { BAC_LIMIT } from "./constants";

/** Ниже этого вклада доза считается выветрившейся: слой не рисуется. */
const LAYER_EPSILON = 1e-6;

/**
 * Сколько слоёв максимум отдаём в рендер.
 * Старые дозы почти выветрились, а количество SVG-узлов должно оставаться предсказуемым.
 */
export const MAX_LIQUID_LAYERS = 12;

/**
 * Собирает слои жидкости в бокале.
 *
 * Высота слоя считается по прогнозируемому вкладу дозы (см.
 * {@link calculateCheckinProjectedBac}), поэтому бокал встаёт на нужный уровень сразу
 * после чекина и дальше только опускается. Кривую всасывания бокал не повторяет.
 *
 * Каждый чекин — отдельный слой с идентификатором чекина, поэтому:
 * - высота слоя зависит только от своей дозы и текущего времени (аддитивность);
 * - добавление новой дозы не пересчитывает старые слои;
 * - слой исчезает плавно, когда доза полностью выветрилась.
 *
 * Суммарная высота соответствует отношению прогнозируемого BAC к BAC_LIMIT.
 * Если он выше лимита, бокал просто полный, а слои масштабируются пропорционально.
 *
 * @param checkins Активные чекины (уже отфильтрованные по метке сброса BAC)
 * @param profile Параметры пользователя
 * @param now Текущее время в миллисекундах
 * @returns Слои снизу вверх, по порядку употребления
 */
export function buildLiquidLayers(
  checkins: Checkin[],
  profile: UserProfile,
  now: number = Date.now(),
): LiquidLayer[] {
  if (checkins.length === 0) return [];

  const sorted = [...checkins].sort((a, b) => a.timestamp - b.timestamp);

  const contributions = sorted
    .map((checkin) => ({
      id: checkin.id,
      beerType: checkin.beerType,
      ratio: calculateCheckinProjectedBac(checkin, profile, now) / BAC_LIMIT,
    }))
    .filter((layer) => layer.ratio > LAYER_EPSILON);

  if (contributions.length === 0) return [];

  const totalRatio = contributions.reduce((sum, layer) => sum + layer.ratio, 0);
  const scale = totalRatio > 1 ? 1 / totalRatio : 1;

  return contributions.slice(-MAX_LIQUID_LAYERS).map((layer) => ({
    id: layer.id,
    beerType: layer.beerType,
    heightRatio: layer.ratio * scale,
  }));
}
