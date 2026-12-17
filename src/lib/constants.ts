import { BeerType, GlassId, TasteTag } from "../types";

export const LEVEL_XP = 50;
export const WATER_UNLOCK_MIN = 10;
export const BAC_LIMIT = 0.8;
export const BAC_HARD_LIMIT = 1.5;
export const BAC_HAPPY = 0.3;
export const BAC_DRUNK = 0.05;
export const XP_NEW_BEER = 15;
export const XP_DUPLICATE = 5;
export const XP_SCAN_BONUS = 5;
export const XP_PER_ACHIEVEMENT = 25;

export const PREVENTIVE_THRESHOLD = 0.7;
export const MAX_VOLUME_ML = 2000;
export const MAX_ABV_PERCENT = 60;

export const BEER_TYPES: BeerType[] = [
  "light",
  "wheat",
  "ipa",
  "dark",
  "stout",
  "mead",
  "beer_drink",
];

export const TYPE_LABELS: Record<BeerType, string> = {
  light: "Светлое",
  wheat: "Пшеничное",
  ipa: "IPA",
  dark: "Тёмное",
  stout: "Стаут",
  mead: "Медовуха",
  beer_drink: "Пивной напиток",
};

export const GLASSES: { id: GlassId; label: string; emoji: string }[] = [
  { id: "tulip", label: "Тюльпан", emoji: "🌷" },
  { id: "pint", label: "Пинта", emoji: "🍺" },
  { id: "snifter", label: "Снифтер", emoji: "🥃" },
  { id: "mug", label: "Кружка", emoji: "🍻" },
  { id: "weizen", label: "Вайцен", emoji: "🌾" },
];

export const TASTE_TAGS: TasteTag[] = [
  "Цитрус",
  "Хвойный",
  "Карамель",
  "Шоколад",
  "Кофе",
  "Фруктовый",
  "Травянистый",
  "Сладкий",
  "Горький",
  "Кислый",
  "Дымный",
  "Пряный",
];
