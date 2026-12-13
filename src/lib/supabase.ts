import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { ApiReview } from "./api";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  /^https?:\/\//i.test(supabaseUrl ?? "");

export const supabase: SupabaseClient | null =
  isSupabaseConfigured && supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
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

export interface SupabaseOffer {
  id: string;
  beer_id: string;
  price: number;
  currency: string;
  volume_ml: number | null;
  url: string | null;
  in_stock: boolean;
  updated_at: string;
  stores: {
    id: string;
    name: string;
    type: string;
    url: string | null;
    city: string | null;
  } | null;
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
  beers: { name: string } | { name: string }[] | null;
}

export function mapSupabaseReview(row: SupabaseReviewRow): ApiReview {
  const beer = Array.isArray(row.beers) ? row.beers[0] : row.beers;
  const publishedAt =
    row.published_at === null ? null : Date.parse(row.published_at);

  if (publishedAt !== null && !Number.isFinite(publishedAt)) {
    throw new Error(`Некорректная дата отзыва ${row.id} из Supabase.`);
  }

  return {
    id: row.id,
    beerId: row.beer_id,
    beerName: beer?.name ?? null,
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

export async function fetchSupabaseReviews(): Promise<ApiReview[]> {
  if (!supabase) return [];

  const pageSize = 500;
  const reviews: ApiReview[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("reviews")
      .select(
        "id,beer_id,source,author,rating,text,published_at,source_url,beers(name)",
      )
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;

    const rows = (data ?? []) as SupabaseReviewRow[];
    reviews.push(...rows.map(mapSupabaseReview));

    if (rows.length < pageSize) break;
  }

  return reviews;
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
  return (data ?? []).map((offer) => ({
    ...offer,
    stores: Array.isArray(offer.stores) ? (offer.stores[0] ?? null) : offer.stores,
  })) as unknown as SupabaseOffer[];
}
