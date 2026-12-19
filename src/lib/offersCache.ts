import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isBeerOffer,
  type BeerOfferSummary,
} from "./offers";

/** Свежие цены не запрашиваем повторно при каждом входе на экран. */
export const OFFER_SUMMARY_CACHE_TTL_MS = 5 * 60 * 1000;

const CACHE_PREFIX = "craftbuddy-offer-summary-v1:";

export interface CachedOfferSummary {
  fetchedAt: number;
  summary: BeerOfferSummary;
}

function cacheKey(beerId: string): string {
  return `${CACHE_PREFIX}${beerId}`;
}

function isCachedOfferSummary(value: unknown): value is CachedOfferSummary {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  const summary = entry.summary;
  if (typeof summary !== "object" || summary === null) return false;
  const summaryRecord = summary as Record<string, unknown>;
  return (
    typeof entry.fetchedAt === "number" &&
    Number.isFinite(entry.fetchedAt) &&
    isBeerOffer(summaryRecord.cheapest) &&
    typeof summaryRecord.count === "number" &&
    Number.isInteger(summaryRecord.count) &&
    summaryRecord.count > 0
  );
}

/** Читает сохранённые минимальные цены по сортам; битые записи пропускает. */
export async function loadCachedOfferSummaries(
  beerIds: string[],
): Promise<Record<string, CachedOfferSummary>> {
  const unique = [...new Set(beerIds.filter(Boolean))];
  if (unique.length === 0) return {};

  try {
    const pairs = await AsyncStorage.multiGet(unique.map(cacheKey));
    const result: Record<string, CachedOfferSummary> = {};
    for (const [storageKey, raw] of pairs) {
      if (!raw || !storageKey.startsWith(CACHE_PREFIX)) continue;
      const beerId = storageKey.slice(CACHE_PREFIX.length);
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isCachedOfferSummary(parsed)) {
          result[beerId] = parsed;
        } else {
          console.warn("Сохранённая цена имеет неверный формат:", beerId);
        }
      } catch (error) {
        console.warn("Не удалось прочитать сохранённую цену:", error);
      }
    }
    return result;
  } catch (error) {
    console.warn("Не удалось прочитать кэш цен:", error);
    return {};
  }
}

/** Сохраняет минимальные цены после успешного ответа Supabase. */
export async function saveCachedOfferSummaries(
  summaries: Record<string, BeerOfferSummary>,
  fetchedAt = Date.now(),
): Promise<void> {
  const pairs = Object.entries(summaries).map(
    ([beerId, summary]) =>
      [
        cacheKey(beerId),
        JSON.stringify({ fetchedAt, summary }),
      ] as [string, string],
  );
  if (pairs.length === 0) return;

  try {
    await AsyncStorage.multiSet(pairs);
  } catch (error) {
    console.warn("Не удалось сохранить кэш цен:", error);
  }
}

/** Убирает цены сортов, у которых предложения больше не пришли. */
export async function removeCachedOfferSummaries(
  beerIds: string[],
): Promise<void> {
  const keys = [...new Set(beerIds.filter(Boolean))].map(cacheKey);
  if (keys.length === 0) return;

  try {
    await AsyncStorage.multiRemove(keys);
  } catch (error) {
    console.warn("Не удалось очистить кэш цен:", error);
  }
}
