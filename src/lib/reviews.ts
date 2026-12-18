import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ApiBeerReviews,
  ApiReview,
  ApiReviewStats,
  fetchReviewGroups as fetchRemoteGroups,
  fetchReviewStats as fetchRemoteStats,
  fetchReviews as fetchRemoteReviews,
} from "./api";
import {
  fetchSupabaseReviews,
  isSupabaseConfigured,
} from "./supabase";
import {
  isRatingRangeActive,
  RATING_MAX,
  RATING_MIN,
} from "./ratingRange";
import { SERVER_ENABLED } from "./server";

export type { ApiBeerReviews, ApiReview, ApiReviewStats };

export type ReviewSortMode = "fresh" | "brewery";

const REVIEW_CACHE_KEY = "craftbuddy-supabase-reviews-v1";
const REVIEW_CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Сколько отзывов храним на устройстве. Полная лента весит около 160 КБ,
 * а для офлайн-просмотра достаточно свежей страницы: кэш остаётся небольшим
 * и не раздувает AsyncStorage.
 */
const REVIEW_CACHE_LIMIT = 100;

interface StoredReviewSnapshot {
  fetchedAt: number;
  reviews: ApiReview[];
}

let memorySnapshot: StoredReviewSnapshot | null = null;
let snapshotRequest: Promise<ApiReview[]> | null = null;
let reviewDataNotice: string | null = null;

function isReview(item: unknown): item is ApiReview {
  const value = item as Record<string, unknown>;
  return (
    typeof value.id === "string" &&
    typeof value.source === "string" &&
    typeof value.author === "string" &&
    typeof value.text === "string" &&
    typeof value.sourceUrl === "string" &&
    (typeof value.beerId === "string" || value.beerId === null) &&
    (typeof value.beerName === "string" || value.beerName === null) &&
    (value.brewery === undefined ||
      value.brewery === null ||
      typeof value.brewery === "string") &&
    (value.style === undefined ||
      value.style === null ||
      typeof value.style === "string") &&
    (typeof value.rating === "number" || value.rating === null) &&
    (typeof value.publishedAt === "number" || value.publishedAt === null)
  );
}

/** Приводит текст к нижнему регистру так же, как серверный casefold. */
function fold(value: string): string {
  return value.toLocaleLowerCase("ru");
}

/** Свежие сверху, обзоры без даты — в конце. */
function byPublishedAt(a: ApiReview, b: ApiReview): number {
  if (a.publishedAt === null && b.publishedAt === null) {
    return a.id.localeCompare(b.id);
  }
  if (a.publishedAt === null) return 1;
  if (b.publishedAt === null) return -1;
  return b.publishedAt - a.publishedAt || a.id.localeCompare(b.id);
}

function matches(review: ApiReview, query: string): boolean {
  const needle = fold(query);
  if (!needle) return true;

  return [
    review.beerName ?? "",
    review.brewery ?? "",
    review.author,
    review.text,
  ].some((value) => fold(value).includes(needle));
}

/** Пустые пивоварни уходят в конец при сортировке по пивоварне. */
function compareBrewery(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  const left = (a ?? "").trim();
  const right = (b ?? "").trim();
  if (!left && right) return 1;
  if (left && !right) return -1;
  return left.localeCompare(right, "ru", { sensitivity: "base" });
}

interface RatingRangeOptions {
  minRating?: number;
  maxRating?: number;
}

/** Приводит опции оценки к диапазону 1–5; полный диапазон = без фильтра. */
function resolveRatingRange(options: RatingRangeOptions): {
  min: number;
  max: number;
  active: boolean;
} {
  const min = Math.max(RATING_MIN, options.minRating ?? RATING_MIN);
  const max = Math.min(RATING_MAX, options.maxRating ?? RATING_MAX);
  return { min, max, active: isRatingRangeActive(min, max) };
}

function matchesRating(
  rating: number | null,
  range: { min: number; max: number; active: boolean },
): boolean {
  if (!range.active) return true;
  return rating !== null && rating >= range.min && rating <= range.max;
}

function queryReviews(
  reviews: ApiReview[],
  options: {
    source?: string;
    beerId?: string;
    q?: string;
    sort?: ReviewSortMode;
    minRating?: number;
    maxRating?: number;
    limit?: number;
    offset?: number;
  },
): ApiReview[] {
  const offset = options.offset ?? 0;
  const limit = options.limit ?? 50;
  const ratingRange = resolveRatingRange(options);

  return reviews
    .filter(
      (review) =>
        (!options.source || review.source === options.source) &&
        (!options.beerId || review.beerId === options.beerId) &&
        (!options.q || matches(review, options.q)) &&
        matchesRating(review.rating, ratingRange),
    )
    .sort((a, b) => {
      if (options.sort === "brewery") {
        const byBrewery = compareBrewery(a.brewery, b.brewery);
        if (byBrewery !== 0) return byBrewery;
      }
      return byPublishedAt(a, b);
    })
    .slice(offset, offset + limit);
}

async function loadStoredSnapshot(): Promise<StoredReviewSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(REVIEW_CACHE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("fetchedAt" in parsed) ||
      typeof parsed.fetchedAt !== "number" ||
      !("reviews" in parsed) ||
      !Array.isArray(parsed.reviews) ||
      !parsed.reviews.every(isReview)
    ) {
      throw new Error("Сохранённый кэш отзывов имеет неверный формат.");
    }

    return {
      fetchedAt: parsed.fetchedAt,
      reviews: parsed.reviews,
    };
  } catch (error) {
    if (error instanceof SyntaxError) {
      console.warn("Не удалось прочитать кэш отзывов:", error);
    } else if (error instanceof Error) {
      console.warn("Не удалось прочитать кэш отзывов:", error);
    }
    return null;
  }
}

async function saveSnapshot(snapshot: StoredReviewSnapshot): Promise<void> {
  try {
    await AsyncStorage.setItem(REVIEW_CACHE_KEY, JSON.stringify(snapshot));
  } catch (error) {
    reviewDataNotice =
      "Отзывы загружены, но не удалось сохранить офлайн-кэш на устройстве.";
    console.warn("Не удалось сохранить кэш отзывов:", error);
  }
}

async function getSupabaseSnapshot(forceRefresh = false): Promise<ApiReview[]> {
  if (!isSupabaseConfigured) {
    const stored = memorySnapshot ?? (await loadStoredSnapshot());
    memorySnapshot = stored;
    reviewDataNotice = stored
      ? "Supabase не настроен. Показан сохранённый кэш отзывов."
      : "Supabase не настроен. Отзывы недоступны.";
    return stored?.reviews ?? [];
  }

  if (!forceRefresh && memorySnapshot) {
    const fresh =
      Date.now() - memorySnapshot.fetchedAt < REVIEW_CACHE_TTL_MS;
    if (fresh) return memorySnapshot.reviews;
  }

  if (snapshotRequest) return snapshotRequest;

  snapshotRequest = (async () => {
    const stored = memorySnapshot ?? (await loadStoredSnapshot());
    if (
      !forceRefresh &&
      stored &&
      Date.now() - stored.fetchedAt < REVIEW_CACHE_TTL_MS
    ) {
      memorySnapshot = stored;
      reviewDataNotice = null;
      return stored.reviews;
    }

    try {
      const snapshot = {
        fetchedAt: Date.now(),
        reviews: await fetchSupabaseReviews(),
      };
      memorySnapshot = snapshot;
      reviewDataNotice = null;
      // В памяти держим всю ленту, а на диск кладём только свежую часть.
      await saveSnapshot({
        fetchedAt: snapshot.fetchedAt,
        reviews: snapshot.reviews.slice(0, REVIEW_CACHE_LIMIT),
      });
      return snapshot.reviews;
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : "неизвестная ошибка";
      reviewDataNotice = stored
        ? "Supabase недоступен. Показан сохранённый кэш отзывов."
        : "Supabase недоступен. Сохранённого кэша нет.";
      console.warn(`Не удалось обновить отзывы из Supabase: ${detail}`, error);
      memorySnapshot = stored;
      return stored?.reviews ?? [];
    }
  })().finally(() => {
    snapshotRequest = null;
  });

  return snapshotRequest;
}

export function getReviewDataNotice(): string | null {
  return reviewDataNotice;
}

async function getAllReviews(forceRefresh = false): Promise<ApiReview[]> {
  return getSupabaseSnapshot(forceRefresh);
}

function groupReviews(
  reviews: ApiReview[],
  query?: string,
  options: {
    sort?: ReviewSortMode;
    minRating?: number;
    maxRating?: number;
    source?: string;
  } = {},
): ApiBeerReviews[] {
  const needle = query ? fold(query) : "";
  const ratingRange = resolveRatingRange(options);
  const groups = new Map<
    string,
    {
      beerId: string;
      beerName: string;
      brewery: string | null;
      style: string | null;
      count: number;
      ratingSum: number;
      ratedCount: number;
      lastPublishedAt: number | null;
    }
  >();

  for (const review of reviews) {
    if (!review.beerId || !review.beerName) continue;
    if (options.source && review.source !== options.source) continue;
    if (!matchesRating(review.rating, ratingRange)) continue;
    if (
      needle &&
      !fold(review.beerName).includes(needle) &&
      !fold(review.brewery ?? "").includes(needle)
    ) {
      continue;
    }

    const group = groups.get(review.beerId) ?? {
      beerId: review.beerId,
      beerName: review.beerName,
      brewery: review.brewery?.trim() || null,
      style: review.style?.trim() || null,
      count: 0,
      ratingSum: 0,
      ratedCount: 0,
      lastPublishedAt: null,
    };

    if (!group.brewery && review.brewery?.trim()) {
      group.brewery = review.brewery.trim();
    }
    if (!group.style && review.style?.trim()) {
      group.style = review.style.trim();
    }
    group.count += 1;
    if (review.rating !== null) {
      group.ratingSum += review.rating;
      group.ratedCount += 1;
    }
    if (
      review.publishedAt !== null &&
      (group.lastPublishedAt === null ||
        review.publishedAt > group.lastPublishedAt)
    ) {
      group.lastPublishedAt = review.publishedAt;
    }

    groups.set(review.beerId, group);
  }

  return [...groups.values()]
    .sort((a, b) => {
      if (options.sort === "brewery") {
        const byBrewery = compareBrewery(a.brewery, b.brewery);
        if (byBrewery !== 0) return byBrewery;
      }
      if (a.lastPublishedAt === null && b.lastPublishedAt === null) {
        return a.beerName.localeCompare(b.beerName, "ru");
      }
      if (a.lastPublishedAt === null) return 1;
      if (b.lastPublishedAt === null) return -1;
      return (
        b.lastPublishedAt - a.lastPublishedAt ||
        a.beerName.localeCompare(b.beerName, "ru")
      );
    })
    .map((group) => ({
      beerId: group.beerId,
      beerName: group.beerName,
      brewery: group.brewery,
      style: group.style,
      reviewCount: group.count,
      avgRating:
        group.ratedCount > 0 ? group.ratingSum / group.ratedCount : null,
      lastPublishedAt: group.lastPublishedAt,
    }));
}

/**
 * Лента отзывов. При заданном `EXPO_PUBLIC_API_URL` берёт данные с сервера,
 * иначе — из Supabase или сохранённого на устройстве кэша.
 */
export function fetchReviews(
  options: {
    source?: string;
    beerId?: string;
    q?: string;
    sort?: ReviewSortMode;
    minRating?: number;
    maxRating?: number;
    limit?: number;
    offset?: number;
  } = {},
  forceRefresh = false,
): Promise<ApiReview[]> {
  if (!isSupabaseConfigured && SERVER_ENABLED) {
    return fetchRemoteReviews(options);
  }
  return getAllReviews(forceRefresh).then((reviews) =>
    queryReviews(reviews, options),
  );
}

/** Сколько отзывов всего и по источникам. */
export async function fetchReviewStats(
  forceRefresh = false,
): Promise<ApiReviewStats> {
  if (!isSupabaseConfigured && SERVER_ENABLED) return fetchRemoteStats();

  const reviews = await getAllReviews(forceRefresh);
  const bySource: Record<string, number> = {};
  for (const review of reviews) {
    bySource[review.source] = (bySource[review.source] ?? 0) + 1;
  }

  return { total: reviews.length, bySource };
}

/** Отзывы, сгруппированные по сорту из каталога. */
export async function fetchReviewGroups(
  q?: string,
  forceRefresh = false,
  options: {
    sort?: ReviewSortMode;
    minRating?: number;
    maxRating?: number;
    source?: string;
  } = {},
): Promise<ApiBeerReviews[]> {
  if (!isSupabaseConfigured && SERVER_ENABLED) return fetchRemoteGroups(q);
  return groupReviews(await getAllReviews(forceRefresh), q, options);
}
