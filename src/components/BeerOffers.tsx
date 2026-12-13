import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  fetchSupabaseOffers,
  findSupabaseBeerByBarcode,
  isSupabaseConfigured,
  SupabaseOffer,
} from "../lib/supabase";
import { colors } from "../lib/theme";

type OffersResult =
  | { status: "loading" }
  | { status: "loaded"; offers: SupabaseOffer[]; warning?: string }
  | { status: "error"; message: string };

const OFFER_CACHE_TTL_MS = 5 * 60 * 1000;

interface StoredOffers {
  fetchedAt: number;
  offers: SupabaseOffer[];
}

function isOffer(value: unknown): value is SupabaseOffer {
  if (typeof value !== "object" || value === null) return false;
  const offer = value as Record<string, unknown>;
  return (
    typeof offer.id === "string" &&
    typeof offer.beer_id === "string" &&
    typeof offer.price === "number" &&
    typeof offer.currency === "string" &&
    (typeof offer.volume_ml === "number" || offer.volume_ml === null) &&
    (typeof offer.url === "string" || offer.url === null) &&
    typeof offer.in_stock === "boolean" &&
    typeof offer.updated_at === "string" &&
    (offer.stores === null ||
      (typeof offer.stores === "object" &&
        typeof (offer.stores as Record<string, unknown>).id === "string" &&
        typeof (offer.stores as Record<string, unknown>).name === "string"))
  );
}

async function loadCachedOffers(barcode: string): Promise<StoredOffers | null> {
  try {
    const raw = await AsyncStorage.getItem(`craftbuddy-offers-v1:${barcode}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("fetchedAt" in parsed) ||
      typeof parsed.fetchedAt !== "number" ||
      !("offers" in parsed) ||
      !Array.isArray(parsed.offers) ||
      !parsed.offers.every(isOffer)
    ) {
      throw new Error("Сохранённый кэш цен имеет неверный формат.");
    }
    return { fetchedAt: parsed.fetchedAt, offers: parsed.offers };
  } catch (error) {
    console.warn("Не удалось прочитать кэш цен:", error);
    return null;
  }
}

function formatPrice(offer: SupabaseOffer): string {
  return `${offer.price.toLocaleString("ru-RU")} ${offer.currency}`;
}

function formatUpdatedAt(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "дата неизвестна";
  return new Date(timestamp).toLocaleDateString("ru-RU");
}

export default function BeerOffers({ barcode }: { barcode?: string }) {
  const [result, setResult] = useState<{
    barcode: string | null;
    state: OffersResult;
  }>({ barcode: null, state: { status: "loading" } });

  const loadOffers = useCallback(async (): Promise<OffersResult> => {
    if (!barcode || !isSupabaseConfigured) {
      return { status: "loaded", offers: [] };
    }

    const cached = await loadCachedOffers(barcode);
    if (
      cached &&
      Date.now() - cached.fetchedAt < OFFER_CACHE_TTL_MS
    ) {
      return { status: "loaded", offers: cached.offers };
    }

    try {
      const match = await findSupabaseBeerByBarcode(barcode);
      if (!match) {
        return { status: "loaded", offers: [] };
      }

      const offers = await fetchSupabaseOffers(match.beer.id);
      try {
        await AsyncStorage.setItem(
          `craftbuddy-offers-v1:${barcode}`,
          JSON.stringify({ fetchedAt: Date.now(), offers }),
        );
      } catch (error) {
        console.warn("Не удалось сохранить кэш цен:", error);
      }
      return { status: "loaded", offers };
    } catch (error) {
      console.warn("Не удалось загрузить цены из Supabase:", error);
      if (cached) {
        return {
          status: "loaded",
          offers: cached.offers,
          warning: "Нет подключения. Показаны сохранённые цены.",
        };
      }
      // Пользователю показываем нейтральный текст: сообщения PostgREST вроде
      // "Could not find the table ..." ничего не говорят и пугают.
      return {
        status: "error",
        message: "Цены сейчас недоступны. Проверьте подключение к интернету.",
      };
    }
  }, [barcode]);

  useEffect(() => {
    let active = true;
    void loadOffers().then((state) => {
      if (active) setResult({ barcode: barcode ?? null, state });
    });
    return () => {
      active = false;
    };
  }, [barcode, loadOffers]);

  if (!barcode || !isSupabaseConfigured) return null;
  const state =
    result.barcode === barcode ? result.state : { status: "loading" as const };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Где купить</Text>
      {state.status === "loading" ? (
        <View style={styles.status}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.statusText}>Ищем предложения…</Text>
        </View>
      ) : state.status === "error" ? (
        <View style={styles.status}>
          <Text style={styles.errorText}>{state.message}</Text>
          <Pressable
            onPress={() => {
              setResult({ barcode, state: { status: "loading" } });
              void loadOffers().then((nextState) =>
                setResult({ barcode, state: nextState }),
              );
            }}
            accessibilityRole="button"
          >
            <Text style={styles.retry}>Повторить</Text>
          </Pressable>
        </View>
      ) : state.offers.length === 0 ? (
        <>
          {state.warning && (
            <Text style={styles.warning}>{state.warning}</Text>
          )}
          <Text style={styles.statusText}>Предложения пока не добавлены.</Text>
        </>
      ) : (
        <>
          {state.warning && (
            <Text style={styles.warning}>{state.warning}</Text>
          )}
          <Text style={styles.cheapest}>
            Дешевле всего: {formatPrice(state.offers[0])}
            {state.offers[0].stores?.name
              ? ` · ${state.offers[0].stores.name}`
              : ""}
          </Text>
          {state.offers.map((offer) => {
            const storeUrl = offer.url ?? offer.stores?.url;
            return (
              <View key={offer.id} style={styles.offer}>
                <View style={styles.offerInfo}>
                  <Text style={styles.storeName}>
                    {offer.stores?.name ?? "Магазин"}
                    {offer.stores?.city ? ` · ${offer.stores.city}` : ""}
                  </Text>
                  <Text style={styles.offerMeta}>
                    {offer.volume_ml ? `${offer.volume_ml} мл · ` : ""}
                    Обновлено {formatUpdatedAt(offer.updated_at)}
                  </Text>
                </View>
                <View style={styles.offerAction}>
                  <Text style={styles.price}>{formatPrice(offer)}</Text>
                  {storeUrl && (
                    <Pressable
                      onPress={() => {
                        void Linking.openURL(storeUrl).catch((error: unknown) => {
                          Alert.alert(
                            "Не удалось открыть магазин",
                            error instanceof Error
                              ? error.message
                              : "Проверьте ссылку и подключение к интернету.",
                          );
                        });
                      }}
                      accessibilityRole="link"
                      accessibilityLabel={`Открыть магазин ${offer.stores?.name ?? ""}`}
                    >
                      <Text style={styles.link}>Открыть ↗</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 24,
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: 8,
  },
  status: { gap: 8, alignItems: "flex-start" },
  statusText: { fontSize: 13, color: colors.textSecondary },
  warning: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.primaryDark,
    marginBottom: 8,
  },
  errorText: { fontSize: 13, lineHeight: 18, color: colors.dangerText },
  retry: { fontSize: 13, fontWeight: "700", color: colors.infoText },
  cheapest: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.primaryDark,
    marginBottom: 8,
  },
  offer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  offerInfo: { flex: 1 },
  storeName: { fontSize: 14, fontWeight: "600", color: colors.textPrimary },
  offerMeta: { fontSize: 11, color: colors.textMuted, marginTop: 3 },
  offerAction: { alignItems: "flex-end", gap: 4 },
  price: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  link: { fontSize: 12, fontWeight: "600", color: colors.infoText },
});
