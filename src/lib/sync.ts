import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAppStore } from "../store/useAppStore";
import { Checkin } from "../types";
import { ApiCheckin, CheckinPayload, syncRequest } from "./api";
import { mergeCheckins, RemoteCheckin } from "./checkinSync";
import { SERVER_ENABLED } from "./server";

const SINCE_PREFIX = "craftbuddy-sync-since-";

function sinceKey(userId: string): string {
  return `${SINCE_PREFIX}${userId}`;
}

function toPayload(checkin: Checkin): CheckinPayload {
  return {
    id: checkin.id,
    beerName: checkin.beerName,
    brewery: checkin.brewery,
    volumeMl: checkin.volumeMl,
    abv: checkin.abv,
    rating: checkin.rating,
    glassType: checkin.glassType,
    beerType: checkin.beerType,
    tasteTags: checkin.tasteTags,
    timestamp: checkin.timestamp,
    scannedBarcode: checkin.scannedBarcode,
  };
}

function toRemote(row: ApiCheckin): RemoteCheckin {
  return {
    id: row.id,
    beerName: row.beerName,
    brewery: row.brewery ?? undefined,
    volumeMl: row.volumeMl,
    abv: row.abv,
    rating: row.rating,
    glassType: row.glassType,
    beerType: row.beerType,
    tasteTags: row.tasteTags,
    timestamp: row.timestamp,
    scannedBarcode: row.scannedBarcode ?? undefined,
    deletedAt: row.deletedAt ?? null,
  };
}

let activeUserId: string | null = null;
let inFlight: Promise<void> | null = null;
let rerunRequested = false;

/** Запоминает пользователя, чьи данные синхронизируем; null — после выхода. */
export function setSyncUser(userId: string | null): void {
  activeUserId = userId;
  if (!userId) {
    inFlight = null;
    rerunRequested = false;
  }
}

/**
 * Синхронизация после локального изменения. Если запрос уже идёт,
 * помечаем, что нужен ещё один проход — иначе правка потеряется до
 * следующего открытия экрана.
 */
export function requestSync(): void {
  // Локальный режим: данные уже сохранены в AsyncStorage, отправлять некуда.
  if (!SERVER_ENABLED || !activeUserId) return;
  if (inFlight) {
    rerunRequested = true;
    return;
  }
  void runSync(activeUserId);
}

/**
 * Двусторонняя синхронизация: отправляет локальные чекины и забирает
 * изменения с сервера. Ошибки не пробрасываются наружу — офлайн-режим
 * важнее, а следующий вызов догонит.
 */
export function syncCheckins(userId: string | null | undefined): Promise<void> {
  if (!SERVER_ENABLED || !userId) return Promise.resolve();
  setSyncUser(userId);
  if (inFlight) return inFlight;
  return runSync(userId);
}

function runSync(userId: string): Promise<void> {
  if (inFlight) return inFlight;

  inFlight = doSync(userId)
    .catch((error) => {
      console.warn("Не удалось синхронизировать чекины:", error);
    })
    .finally(() => {
      inFlight = null;
      if (rerunRequested) {
        rerunRequested = false;
        requestSync();
      }
    });

  return inFlight;
}

async function doSync(userId: string): Promise<void> {
  const stored = await AsyncStorage.getItem(sinceKey(userId));
  const since = stored ? Number(stored) || 0 : 0;
  const local = useAppStore.getState().checkins;

  const response = await syncRequest(since, local.map(toPayload));
  await AsyncStorage.setItem(sinceKey(userId), String(response.serverTime));

  if (response.checkins.length === 0) return;

  const merged = mergeCheckins(
    useAppStore.getState().checkins,
    response.checkins.map(toRemote),
  );
  useAppStore.getState().setCheckins(merged);
}

export async function clearSyncState(userId: string): Promise<void> {
  await AsyncStorage.removeItem(sinceKey(userId));
}

/**
 * Отправляет tombstone по всем локальным чекинам, чтобы «Сбросить историю»
 * не вернуло их с сервера при следующем входе.
 */
export async function resetRemoteHistory(userId: string): Promise<void> {
  if (!SERVER_ENABLED) return;

  const local = useAppStore.getState().checkins;
  if (local.length > 0) {
    const deletedAt = Date.now();
    await syncRequest(
      0,
      local.map((checkin) => ({ ...toPayload(checkin), deletedAt })),
    );
  }
  await clearSyncState(userId);
}
