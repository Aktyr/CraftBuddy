import type { CompanionSkin } from "../lib/companionVisual";

export type Gender = "male" | "female";
export type BeerType =
  | "light"
  | "dark"
  | "ipa"
  | "wheat"
  | "stout"
  | "mead"
  | "beer_drink";
export type CompanionState =
  | "idle"
  | "happy"
  | "cheerful"
  | "warning"
  | "critical"
  | "forecast"
  | "levelUp";

export type GlassId = "tulip" | "pint" | "snifter" | "mug" | "weizen";
export type TasteTag =
  | "Цитрус"
  | "Хвойный"
  | "Карамель"
  | "Шоколад"
  | "Кофе"
  | "Фруктовый"
  | "Травянистый"
  | "Сладкий"
  | "Горький"
  | "Кислый"
  | "Дымный"
  | "Пряный";

export interface UserProfile {
  weightKg: number;
  gender: Gender;
  preferredGlass: GlassId;
  /** Скин компаньона. Необязателен: старые профили открываются с классическим. */
  catSkin?: CompanionSkin;
}
export interface Checkin {
  id: string;
  beerName: string;
  brewery?: string;
  volumeMl: number;
  abv: number;
  rating: number;
  glassType: GlassId;
  beerType: BeerType;
  tasteTags: TasteTag[];
  timestamp: number;
  scannedBarcode?: string;
}

export type AchievementId =
  | "first_beer"
  | "taster"
  | "gourmet"
  | "traveler"
  | "teetotaler"
  | "connoisseur"
  | "legend"
  | "collector"
  | "aquaman"
  | "critic"
  | "strong"
  | "big_gulp"
  | "scanner";

export interface Achievement {
  id: AchievementId;
  title: string;
  description: string;
  emoji: string;
}

export type SortMode = "fresh" | "old" | "rating" | "abv";
