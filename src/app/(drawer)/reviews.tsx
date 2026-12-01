import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppHeader from "../../components/AppHeader";
import { ApiReview, fetchReviews } from "../../lib/api";
import { colors } from "../../lib/theme";

/**
 * Фильтр по источнику: у сайтов разный формат обзоров, и смешивать их
 * в одной ленте неудобно. `null` — все источники.
 */
const SOURCES: { key: string | null; label: string }[] = [
  { key: null, label: "Все" },
  { key: "winestyle.ru", label: "Отзывы покупателей" },
  { key: "pivo.by", label: "Обзоры Pivo.by" },
];

const SOURCE_LABELS: Record<string, string> = {
  "winestyle.ru": "Winestyle",
  "pivo.by": "Pivo.by",
};

const PREVIEW_LENGTH = 220;

function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

/**
 * Разделяет заголовок и текст.
 *
 * У winestyle заголовок — это сорт из каталога. У pivo.by отдельного поля
 * заголовка в модели нет: парсер кладёт его первой строкой текста.
 */
function splitReview(review: ApiReview): { title: string; body: string } {
  if (review.beerName) {
    return { title: review.beerName, body: review.text };
  }

  const [first, ...rest] = review.text.split("\n\n");
  if (rest.length > 0) {
    return { title: first, body: rest.join("\n\n") };
  }
  return { title: first || "Обзор", body: "" };
}

/** Дата отзыва без времени: у winestyle в разметке только день. */
function reviewDate(timestamp: number | null): string | null {
  if (!timestamp) return null;
  return new Date(timestamp).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function ReviewsScreen() {
  const insets = useSafeAreaInsets();
  const [source, setSource] = useState<string | null>(null);
  const [reviews, setReviews] = useState<ApiReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (mode === "refresh") {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const data = await fetchReviews({
          source: source ?? undefined,
          limit: 100,
        });
        setReviews(data);
        setError(null);
      } catch (failure) {
        setError(
          failure instanceof Error
            ? failure.message
            : "Не удалось загрузить отзывы",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [source],
  );

  // load зависит от фильтра, поэтому при его смене лента перезапрашивается
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const toggleExpanded = useCallback((id: string) => {
    setExpanded((current) => ({ ...current, [id]: !current[id] }));
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: ApiReview }) => {
      const { title, body } = splitReview(item);
      const date = reviewDate(item.publishedAt);
      const isOpen = !!expanded[item.id];
      const isLong = body.length > PREVIEW_LENGTH;

      return (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.heading}>
              <Text style={styles.title} numberOfLines={2}>
                {title}
              </Text>
              <Text style={styles.meta}>
                {sourceLabel(item.source)} · {item.author}
                {date ? ` · ${date}` : ""}
              </Text>
            </View>
            {item.rating !== null && (
              <View
                style={styles.ratingBadge}
                accessibilityLabel={`Оценка ${item.rating.toFixed(1)} из 5`}
              >
                <Text style={styles.ratingText}>
                  {item.rating.toFixed(1)} ★
                </Text>
              </View>
            )}
          </View>

          {body.length > 0 && (
            <Text style={styles.body} numberOfLines={isOpen ? undefined : 5}>
              {body}
            </Text>
          )}

          {isLong && (
            <Pressable
              onPress={() => toggleExpanded(item.id)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={isOpen ? "Свернуть отзыв" : "Читать целиком"}
            >
              <Text style={styles.more}>
                {isOpen ? "Свернуть" : "Читать целиком"}
              </Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              void Linking.openURL(item.sourceUrl);
            }}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel={`Открыть источник: ${sourceLabel(item.source)}`}
          >
            <Text style={styles.link}>Открыть источник ↗</Text>
          </Pressable>
        </View>
      );
    },
    [expanded, toggleExpanded],
  );

  const showSpinner = loading && reviews.length === 0;
  const showError = error !== null && reviews.length === 0;

  return (
    <View style={styles.container}>
      <AppHeader title="Отзывы" />

      <View
        style={styles.filters}
        accessibilityRole="radiogroup"
        accessibilityLabel="Источник отзывов"
      >
        {SOURCES.map((option) => {
          const active = source === option.key;
          return (
            <Pressable
              key={option.label}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setSource(option.key)}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {showSpinner ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.emptyText}>Загружаем отзывы…</Text>
        </View>
      ) : showError ? (
        <View style={styles.centered}>
          <Text style={styles.emptyEmoji}>📡</Text>
          <Text style={styles.emptyText}>Не удалось загрузить отзывы</Text>
          <Text style={styles.errorDetail}>{error}</Text>
          <Pressable
            style={styles.retry}
            onPress={() => {
              void load();
            }}
            accessibilityRole="button"
            accessibilityLabel="Повторить загрузку"
          >
            <Text style={styles.retryText}>Повторить</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={reviews}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void load("refresh");
              }}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            reviews.length > 0 ? (
              <Text style={styles.subtitle}>
                Отзывов в ленте: {reviews.length}
              </Text>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>🍻</Text>
              <Text style={styles.emptyText}>
                Пока нет отзывов — загляните позже или обновите ленту.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  filters: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  chipText: { fontSize: 13, color: colors.textMuted },
  chipTextActive: { color: colors.textPrimary, fontWeight: "700" },
  list: { paddingHorizontal: 24, paddingTop: 16 },
  subtitle: { fontSize: 14, color: colors.textSecondary, marginBottom: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    padding: 14,
    marginBottom: 12,
  },
  cardHeader: { flexDirection: "row", alignItems: "flex-start", marginBottom: 6 },
  heading: { flex: 1, paddingRight: 8 },
  title: { fontSize: 16, fontWeight: "bold", color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 3 },
  ratingBadge: {
    backgroundColor: colors.primarySoft,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  ratingText: { fontSize: 13, fontWeight: "700", color: colors.primaryDark },
  body: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
    marginTop: 6,
  },
  more: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.infoText,
    marginTop: 8,
  },
  link: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.infoText,
    marginTop: 10,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    paddingHorizontal: 16,
  },
  emptyEmoji: { fontSize: 56, marginBottom: 12 },
  emptyText: {
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: 12,
  },
  errorDetail: {
    fontSize: 13,
    color: colors.textLight,
    textAlign: "center",
    marginTop: 6,
  },
  retry: {
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  retryText: { fontSize: 14, fontWeight: "700", color: colors.surface },
});
