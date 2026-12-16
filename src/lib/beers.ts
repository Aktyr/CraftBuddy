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
  light: "light",
  lager: "light",
  pilsner: "light",
  "pale ale": "light",
  blonde: "light",
  wheat: "wheat",
  weizen: "wheat",
  witbier: "wheat",
  ipa: "ipa",
  "india pale ale": "ipa",
  neipa: "ipa",
  "double ipa": "ipa",
  dark: "dark",
  porter: "dark",
  dunkel: "dark",
  stout: "stout",
  "imperial stout": "stout",
};

/**
 * Приводит стиль из каталога Supabase к типу пива приложения.
 * Неизвестный или пустой стиль возвращает `undefined`.
 */
export function mapStyleToBeerType(
  style: string | null | undefined,
): BeerType | undefined {
  const normalized = style?.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (!normalized) return undefined;

  const exact = STYLE_TYPE_MAP[normalized];
  if (exact) return exact;

  if (normalized.includes("stout")) return "stout";
  if (normalized.includes("ipa")) return "ipa";
  if (
    normalized.includes("wheat") ||
    normalized.includes("weizen") ||
    normalized.includes("wit")
  ) {
    return "wheat";
  }
  if (
    normalized.includes("porter") ||
    normalized.includes("dark") ||
    normalized.includes("dunkel")
  ) {
    return "dark";
  }
  if (
    normalized.includes("lager") ||
    normalized.includes("pilsner") ||
    normalized.includes("light")
  ) {
    return "light";
  }
  return undefined;
}
