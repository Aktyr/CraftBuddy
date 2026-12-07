import reviewData from "../data/reviews.json";
import {
  ApiBeerReviews,
  ApiReview,
  ApiReviewStats,
  fetchReviewGroups as fetchRemoteGroups,
  fetchReviewStats as fetchRemoteStats,
  fetchReviews as fetchRemoteReviews,
} from "./api";
import { SERVER_ENABLED } from "./server";

export type { ApiBeerReviews, ApiReview, ApiReviewStats };

/**
 * Снимок отзывов, собранный парсером и закоммиченный в репозиторий.
 *
 * В локальном режиме сервер не нужен: приложение читает этот файл и само
 * фильтрует ленту. Данные обновляются скриптом `server/app/parsers`, а не
 * запросами из приложения.
 */
const LOCAL_REVIEWS: ApiReview[] = (reviewData as unknown[]).filter(
  isReview,
);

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

  return [review.beerName ?? "", review.author, review.text].some((value) =>
    fold(value).includes(needle),
  );
}

function queryReviews(options: {
  source?: string;
  beerId?: string;
  q?: string;
  limit?: number;
  offset?: number;
}): ApiReview[] {
  const offset = options.offset ?? 0;
  const limit = options.limit ?? 50;

  return LOCAL_REVIEWS.filter(
    (review) =>
      (!options.source || review.source === options.source) &&
      (!options.beerId || review.beerId === options.beerId) &&
      (!options.q || matches(review, options.q)),
  )
    .sort(byPublishedAt)
    .slice(offset, offset + limit);
}

/**
 * Лента отзывов. При заданном `EXPO_PUBLIC_API_URL` берёт данные с сервера,
 * иначе — из закоммиченного снапшота.
 */
export function fetchReviews(
  options: {
    source?: string;
    beerId?: string;
    q?: string;
    limit?: number;
    offset?: number;
  } = {},
): Promise<ApiReview[]> {
  if (SERVER_ENABLED) return fetchRemoteReviews(options);
  return Promise.resolve(queryReviews(options));
}

/** Сколько отзывов всего и по источникам. */
export function fetchReviewStats(): Promise<ApiReviewStats> {
  if (SERVER_ENABLED) return fetchRemoteStats();

  const bySource: Record<string, number> = {};
  for (const review of LOCAL_REVIEWS) {
    bySource[review.source] = (bySource[review.source] ?? 0) + 1;
  }

  return Promise.resolve({ total: LOCAL_REVIEWS.length, bySource });
}

/** Отзывы, сгруппированные по сорту из каталога. */
export function fetchReviewGroups(q?: string): Promise<ApiBeerReviews[]> {
  if (SERVER_ENABLED) return fetchRemoteGroups(q);

  const needle = q ? fold(q) : "";
  const groups = new Map<
    string,
    {
      beerId: string;
      beerName: string;
      count: number;
      ratingSum: number;
      ratedCount: number;
      lastPublishedAt: number | null;
    }
  >();

  for (const review of LOCAL_REVIEWS) {
    if (!review.beerId || !review.beerName) continue;
    if (needle && !fold(review.beerName).includes(needle)) continue;

    const group = groups.get(review.beerId) ?? {
      beerId: review.beerId,
      beerName: review.beerName,
      count: 0,
      ratingSum: 0,
      ratedCount: 0,
      lastPublishedAt: null,
    };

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

  return Promise.resolve(
    [...groups.values()]
      .sort((a, b) => {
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
        reviewCount: group.count,
        avgRating:
          group.ratedCount > 0 ? group.ratingSum / group.ratedCount : null,
        lastPublishedAt: group.lastPublishedAt,
      })),
  );
}
