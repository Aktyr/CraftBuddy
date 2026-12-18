import beersData from "../data/beers.json";
import { BeerType } from "../types";

export interface BeerRecord {
  id: string;
  barcode: string;
  barcodes?: string[];
  name: string;
  abv: number;
  type: BeerType;
  brewery: string;
}

function isValidBeerRecord(item: unknown): item is BeerRecord {
  const b = item as Record<string, unknown>;
  return (
    typeof b.id === "string" &&
    typeof b.barcode === "string" &&
    (b.barcodes === undefined ||
      (Array.isArray(b.barcodes) &&
        b.barcodes.every((value) => typeof value === "string"))) &&
    typeof b.name === "string" &&
    typeof b.abv === "number" &&
    typeof b.type === "string" &&
    typeof b.brewery === "string"
  );
}

export const BEERS: BeerRecord[] = (beersData as unknown[]).filter(
  isValidBeerRecord,
);

export function findBeerByBarcode(barcode: string): BeerRecord | null {
  return BEERS.find(
    (b) => b.barcode === barcode || b.barcodes?.includes(barcode),
  ) ?? null;
}

const STYLE_TYPE_MAP: Record<string, BeerType> = {
  // Канонические коды каталога Supabase
  light: "light",
  dark: "dark",
  ipa: "ipa",
  wheat: "wheat",
  stout: "stout",
  mead: "mead",
  "beer drink": "beer_drink",
  // Английские названия стилей
  lager: "light",
  pilsner: "light",
  pils: "light",
  helles: "light",
  hell: "light",
  "pale ale": "light",
  blonde: "light",
  ale: "light",
  weizen: "wheat",
  witbier: "wheat",
  hefeweizen: "wheat",
  "india pale ale": "ipa",
  neipa: "ipa",
  "double ipa": "ipa",
  porter: "dark",
  dunkel: "dark",
  schwarzbier: "stout",
  "imperial stout": "stout",
  "red ale": "dark",
  dipa: "ipa",
  // Русские стили winestyle.ru и «Отзовика»
  светлое: "light",
  лагер: "light",
  пильзнер: "light",
  пильсен: "light",
  "пейл эль": "light",
  блонд: "light",
  пшеничное: "wheat",
  вайцен: "wheat",
  витбир: "wheat",
  "индия пейл эль": "ipa",
  ипа: "ipa",
  тёмное: "dark",
  темное: "dark",
  портер: "dark",
  дункель: "dark",
  красное: "dark",
  "красный эль": "dark",
  стаут: "stout",
  медовуха: "mead",
  "пивной напиток": "beer_drink",
};

/**
 * Приводит стиль из каталога Supabase к типу пива приложения.
 * Понимает канонические коды, английские и русские названия стилей.
 * Неизвестный или пустой стиль возвращает `undefined`.
 */
export function mapStyleToBeerType(
  style: string | null | undefined,
): BeerType | undefined {
  const raw = style?.trim().toLowerCase();
  if (!raw) return undefined;

  const normalized = raw
    .replace(/ё/g, "е")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const exact = STYLE_TYPE_MAP[normalized];
  if (exact) return exact;

  // Новые категории проверяем раньше общих слов «эль» и «пиво»: иначе
  // «пивной напиток» или «медовуха» уйдут в светлое пиво.
  if (
    normalized.includes("медовух") ||
    normalized.includes("medovukha") ||
    /\bmead\b/.test(normalized)
  ) {
    return "mead";
  }
  if (
    normalized.includes("пивной напиток") ||
    normalized.includes("пивного напитка") ||
    normalized.includes("beer drink") ||
    normalized.includes("beer_drink") ||
    normalized.includes("beerdrink")
  ) {
    return "beer_drink";
  }
  if (normalized.includes("медовое") || normalized.includes("медовый")) {
    // «Медовое» пиво — это светлый сорт с мёдом, а не медовуха.
    return "light";
  }

  if (normalized.includes("стаут") || normalized.includes("stout")) {
    return "stout";
  }
  if (
    normalized.includes("ipa") ||
    normalized.includes("ипа") ||
    normalized.includes("india pale")
  ) {
    return "ipa";
  }
  if (
    normalized.includes("пшенич") ||
    normalized.includes("вайцен") ||
    normalized.includes("weizen") ||
    normalized.includes("weissbier") ||
    normalized.includes("weisse") ||
    normalized.includes("witbier") ||
    normalized.includes("витбир") ||
    normalized.includes("lambic") ||
    normalized.includes("ламбик") ||
    normalized.includes("kriek") ||
    normalized.includes("gose") ||
    normalized.includes("гозе")
  ) {
    return "wheat";
  }
  if (
    normalized.includes("портер") ||
    normalized.includes("porter") ||
    normalized.includes("темн") ||
    normalized.includes("dark") ||
    normalized.includes("dunkel") ||
    normalized.includes("дункель") ||
    normalized.includes("шварц") ||
    normalized.includes("schwarz") ||
    normalized.includes("красн") ||
    /\bred\b/.test(normalized) ||
    normalized.includes("amber") ||
    normalized.includes("brun") ||
    normalized.includes("brown") ||
    normalized.includes("квадрюпель") ||
    normalized.includes("quadrupel") ||
    normalized.includes("дюббель") ||
    normalized.includes("dubbel")
  ) {
    return "dark";
  }
  if (
    normalized.includes("светл") ||
    normalized.includes("lager") ||
    normalized.includes("лагер") ||
    normalized.includes("pilsner") ||
    normalized.includes("pils") ||
    normalized.includes("пильз") ||
    normalized.includes("пильс") ||
    normalized.includes("light") ||
    normalized.includes("blonde") ||
    normalized.includes("блонд") ||
    normalized.includes("pale ale") ||
    normalized.includes("пейл эль") ||
    normalized.includes("hell") ||
    normalized.includes("хелл") ||
    normalized.includes("marzen") ||
    normalized.includes("märzen") ||
    normalized.includes("vienna") ||
    normalized.includes("венск") ||
    normalized.includes("tripel") ||
    normalized.includes("трипель") ||
    normalized.includes("безалкогольн") ||
    normalized.includes("non alcoholic") ||
    normalized.includes("non-alcoholic") ||
    normalized.includes("alkoholfrei") ||
    normalized.includes("эль") ||
    normalized.includes("ale")
  ) {
    return "light";
  }
  return undefined;
}

/**
 * Достаёт название пивоварни/бренда из названия товара winestyle/отзовика,
 * если в базе поле ещё пустое.
 *
 * Названия вида «Jaws Brewery, "Atomnaya Prachechnaya" IPA, 0.5 л» дают
 * «Jaws Brewery», а «"Хамовники" Венское, ...» — «Хамовники». Для названий
 * без запятой или начинающихся с общего слова («Пиво светлое, ...») ничего
 * не выдумываем.
 */
export function inferBreweryFromName(
  name: string | null | undefined,
): string | undefined {
  const raw = name?.trim();
  if (!raw) return undefined;

  const firstSegment = raw.split(",")[0]?.trim() ?? "";
  const quoted = firstSegment.match(/^[«"„“']([^»"“”']+)[»"“”']/);
  if (quoted) {
    const value = quoted[1].trim();
    return value.length >= 2 && value.length <= 60 ? value : undefined;
  }

  if (!raw.includes(",")) return undefined;
  if (/^(пиво|напиток|медовуха|сидр)(?:\s|$)/i.test(firstSegment)) {
    return undefined;
  }
  if (firstSegment.length < 2 || firstSegment.length > 60) return undefined;
  return firstSegment;
}
