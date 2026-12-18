import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { ApiReview } from "./api";
import {
  isBeerOffer,
  sortOffersByPrice,
  type BeerOffer,
  type OfferStore,
} from "./offers";

export type SupabaseOffer = BeerOffer;

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  /^https?:\/\//i.test(supabaseUrl ?? "");

// Переиспользуемое соединение с Supabase зависает после нескольких запросов
// подряд, поэтому просим сервер закрывать его после каждого ответа.
const supabaseFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  headers.set("Connection", "close");
  return fetch(input, { ...init, headers });
};

export const supabase: SupabaseClient | null =
  isSupabaseConfigured && supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: { fetch: supabaseFetch },
      })
    : null;

export interface SupabaseBeer {
  id: string;
  name: string;
  brewery: string;
  style: string;
  abv: number | null;
  ibu: number | null;
  image_url: string | null;
  updated_at: string;
}

interface SupabaseOfferRow {
  id: string;
  beer_id: string;
  price: number | string;
  currency: string;
  volume_ml: number | null;
  url: string | null;
  in_stock: boolean;
  updated_at: string;
  stores: OfferStore | OfferStore[] | null;
}

export function mapSupabaseOffer(row: SupabaseOfferRow): BeerOffer {
  const store = Array.isArray(row.stores)
    ? (row.stores[0] ?? null)
    : row.stores;

  return {
    id: row.id,
    beer_id: row.beer_id,
    price: Number(row.price),
    currency: row.currency,
    volume_ml: row.volume_ml,
    url: row.url,
    in_stock: row.in_stock,
    updated_at: row.updated_at,
    stores: store ? { ...store } : null,
  };
}

export interface SupabaseReviewRow {
  id: string;
  beer_id: string | null;
  source: string;
  author: string;
  rating: number | null;
  text: string;
  published_at: string | null;
  source_url: string;
  beers:
    | BeerJoin
    | BeerJoin[]
    | null;
}

interface BeerJoin {
  name: string;
  brewery?: string | null;
  style?: string | null;
}

export function mapSupabaseReview(row: SupabaseReviewRow): ApiReview {
  const beer = Array.isArray(row.beers) ? row.beers[0] : row.beers;
  const publishedAt =
    row.published_at === null ? null : Date.parse(row.published_at);

  if (publishedAt !== null && !Number.isFinite(publishedAt)) {
    throw new Error(`Некорректная дата отзыва ${row.id} из Supabase.`);
  }

  const brewery = beer?.brewery?.trim() || null;
  const style = beer?.style?.trim() || null;

  return {
    id: row.id,
    beerId: row.beer_id,
    beerName: beer?.name ?? null,
    brewery,
    style,
    source: row.source,
    author: row.author,
    rating: row.rating,
    text: row.text,
    publishedAt,
    sourceUrl: row.source_url,
  };
}

export async function findSupabaseBeerByBarcode(barcode: string): Promise<{
  beer: SupabaseBeer;
  volumeMl: number | null;
} | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("beer_barcodes")
    .select("volume_ml, beers(id,name,brewery,style,abv,ibu,image_url,updated_at)")
    .eq("barcode", barcode)
    .maybeSingle();

  if (error) throw error;
  if (!data?.beers) return null;

  const beer = Array.isArray(data.beers) ? data.beers[0] : data.beers;
  if (!beer) return null;
  return { beer: beer as SupabaseBeer, volumeMl: data.volume_ml };
}

/**
 * Размер страницы отзывов. Ответ на 20 строк весит около 10 КБ и приходит
 * целиком, а пачки от 50 строк (~25 КБ) зависают на сетевом пути и уходят
 * в таймаут.
 */
const REVIEW_PAGE_SIZE = 20;

/**
 * Предел ожидания одной страницы отзывов. Без него подвисший ответ держит
 * экран в состоянии «Загружаем отзывы…» вечно: ошибка не приходит и запасной
 * снимок из `reviews.ts` не включается.
 */
const REVIEW_REQUEST_TIMEOUT_MS = 10_000;

/**
 * Собирает все страницы отзывов, пока очередная страница приходит полной.
 * Вынесено отдельно от сети, чтобы пагинацию можно было проверить тестом.
 */
export async function fetchAllReviewPages(
  fetchPage: (offset: number, limit: number) => Promise<SupabaseReviewRow[]>,
): Promise<ApiReview[]> {
  const reviews: ApiReview[] = [];

  for (let offset = 0; ; offset += REVIEW_PAGE_SIZE) {
    const rows = await fetchPage(offset, REVIEW_PAGE_SIZE);
    reviews.push(...rows.map(mapSupabaseReview));

    if (rows.length < REVIEW_PAGE_SIZE) break;
  }

  return reviews;
}

export async function fetchSupabaseReviews(): Promise<ApiReview[]> {
  if (!supabase) return [];

  return fetchAllReviewPages(async (offset, limit) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REVIEW_REQUEST_TIMEOUT_MS);

    try {
      const { data, error } = await supabase
        .from("reviews")
        .select(
          "id,beer_id,source,author,rating,text,published_at,source_url,beers(name,brewery,style)",
        )
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: true })
        .range(offset, offset + limit - 1)
        .abortSignal(controller.signal);

      if (error) throw error;

      return (data ?? []) as SupabaseReviewRow[];
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error(
          `Supabase не ответил за ${REVIEW_REQUEST_TIMEOUT_MS / 1000} с.`,
        );
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  });
}

const OFFER_REQUEST_TIMEOUT_MS = 10_000;
const OFFER_BEER_CHUNK = 20;

async function fetchSupabaseOfferChunk(
  beerIds: string[],
): Promise<BeerOffer[]> {
  if (!supabase) return [];

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    OFFER_REQUEST_TIMEOUT_MS,
  );

  try {
    const { data, error } = await supabase
      .from("offers")
      .select(
        "id,beer_id,price,currency,volume_ml,url,in_stock,updated_at,stores(id,name,type,url,city)",
      )
      .in("beer_id", beerIds)
      .eq("in_stock", true)
      .order("price", { ascending: true })
      .limit(500)
      .abortSignal(controller.signal);

    if (error) throw error;
    return ((data ?? []) as SupabaseOfferRow[])
      .map(mapSupabaseOffer)
      .filter(isBeerOffer);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(
        `Supabase не ответил за ${OFFER_REQUEST_TIMEOUT_MS / 1000} с.`,
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSupabaseOffers(
  beerId: string,
): Promise<SupabaseOffer[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("offers")
    .select(
      "id,beer_id,price,currency,volume_ml,url,in_stock,updated_at,stores(id,name,type,url,city)",
    )
    .eq("beer_id", beerId)
    .eq("in_stock", true)
    .order("price", { ascending: true });

  if (error) throw error;
  return sortOffersByPrice(
    ((data ?? []) as SupabaseOfferRow[])
      .map(mapSupabaseOffer)
      .filter(isBeerOffer),
  );
}

/**
 * Цены для карточек отзывов: один запрос на пачку сортов, чтобы не делать
 * отдельный запрос на каждый отзыв. Возвращает все предложения в наличии,
 * отсортированные по цене.
 */
export async function fetchSupabaseOffersForBeers(
  beerIds: string[],
): Promise<SupabaseOffer[]> {
  if (!supabase) return [];

  const unique = [...new Set(beerIds.filter(Boolean))];
  if (unique.length === 0) return [];

  const offers: SupabaseOffer[] = [];
  for (let offset = 0; offset < unique.length; offset += OFFER_BEER_CHUNK) {
    const batch = unique.slice(offset, offset + OFFER_BEER_CHUNK);
    offers.push(...(await fetchSupabaseOfferChunk(batch)));
  }
  return sortOffersByPrice(offers);
}
