/** Предложение магазина на пиво из Supabase. */
export interface OfferStore {
  id: string;
  name: string;
  type?: string;
  url?: string | null;
  city?: string | null;
}

export interface BeerOffer {
  id: string;
  beer_id: string;
  price: number;
  currency: string;
  volume_ml: number | null;
  url: string | null;
  in_stock: boolean;
  updated_at: string;
  stores: OfferStore | null;
}

export interface BeerOfferSummary {
  /** Самое дешёвое предложение среди доступных. */
  cheapest: BeerOffer;
  /** Сколько разных магазинов продают этот сорт. */
  count: number;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  RUB: "₽",
  BYN: "Br",
  KZT: "₸",
  UAH: "₴",
  USD: "$",
  EUR: "€",
};

/** Проверяет строку предложения, сохранённую в кэше или полученную из сети. */
export function isBeerOffer(value: unknown): value is BeerOffer {
  if (typeof value !== "object" || value === null) return false;
  const offer = value as Record<string, unknown>;
  const stores = offer.stores;
  return (
    typeof offer.id === "string" &&
    typeof offer.beer_id === "string" &&
    typeof offer.price === "number" &&
    Number.isFinite(offer.price) &&
    typeof offer.currency === "string" &&
    (typeof offer.volume_ml === "number" || offer.volume_ml === null) &&
    (typeof offer.url === "string" || offer.url === null) &&
    typeof offer.in_stock === "boolean" &&
    typeof offer.updated_at === "string" &&
    (stores === null ||
      stores === undefined ||
      (typeof stores === "object" &&
        typeof (stores as Record<string, unknown>).id === "string" &&
        typeof (stores as Record<string, unknown>).name === "string"))
  );
}

/** Цена в компактном виде: «189 ₽», «249,9 ₽», для неизвестной валюты — код. */
export function formatOfferPrice(
  offer: Pick<BeerOffer, "price" | "currency">,
): string {
  const amount = offer.price.toLocaleString("ru-RU", {
    maximumFractionDigits: 2,
  });
  const currency = offer.currency.trim().toUpperCase();
  return `${amount} ${CURRENCY_SYMBOLS[currency] ?? currency}`;
}

/** Дата обновления цены в коротком формате. */
export function formatOfferUpdatedAt(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "дата неизвестна";
  return new Date(timestamp).toLocaleDateString("ru-RU");
}

export function offerStoreName(offer: BeerOffer): string {
  return offer.stores?.name.trim() || "Магазин";
}

/** Ссылка на товар в магазине: у предложения приоритет над ссылкой магазина. */
export function offerLinkUrl(offer: BeerOffer): string | null {
  for (const candidate of [offer.url, offer.stores?.url]) {
    const url = candidate?.trim();
    if (url && /^https?:\/\//i.test(url)) return url;
  }
  return null;
}

/** В наличии и дешевле сверху; при равной цене — по названию магазина. */
export function sortOffersByPrice(offers: BeerOffer[]): BeerOffer[] {
  return offers
    .filter((offer) => offer.in_stock)
    .sort((a, b) => {
      const byPrice = a.price - b.price;
      if (byPrice !== 0) return byPrice;
      const byStore = offerStoreName(a).localeCompare(offerStoreName(b), "ru");
      if (byStore !== 0) return byStore;
      return a.id.localeCompare(b.id);
    });
}

export function cheapestOffer(offers: BeerOffer[]): BeerOffer | null {
  return sortOffersByPrice(offers)[0] ?? null;
}

/** Группирует предложения по сорту и оставляет только доступные. */
export function groupOffersByBeer(
  offers: BeerOffer[],
): Record<string, BeerOffer[]> {
  const groups: Record<string, BeerOffer[]> = {};
  for (const offer of sortOffersByPrice(offers)) {
    (groups[offer.beer_id] ??= []).push(offer);
  }
  return groups;
}

/** Ключ магазина: один магазин может продавать несколько объёмов. */
function offerStoreKey(offer: BeerOffer): string {
  const store = offer.stores;
  if (store?.id) return `id:${store.id}`;
  const name = store?.name.trim().toLocaleLowerCase("ru");
  return name ? `name:${name}` : `offer:${offer.id}`;
}

/** Для каждой карточки сорта — самое дешёвое предложение и число магазинов. */
export function summarizeOffersByBeer(
  offers: BeerOffer[],
): Record<string, BeerOfferSummary> {
  const groups = groupOffersByBeer(offers);
  const summaries: Record<string, BeerOfferSummary> = {};
  for (const [beerId, beerOffers] of Object.entries(groups)) {
    const cheapest = beerOffers[0];
    if (cheapest) {
      summaries[beerId] = {
        cheapest,
        count: new Set(beerOffers.map(offerStoreKey)).size,
      };
    }
  }
  return summaries;
}
