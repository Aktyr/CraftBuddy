import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppHeader from "../../components/AppHeader";
import BeerTypeBadge from "../../components/BeerTypeBadge";
import BreweryBadge from "../../components/BreweryBadge";
import ReviewsFilterModal from "../../components/ReviewsFilterModal";
import {
  inferBreweryFromName,
  mapStyleToBeerType,
} from "../../lib/beers";
import {
  isRatingRangeActive,
  RATING_MAX,
  RATING_MIN,
} from "../../lib/ratingRange";
import {
  ApiBeerReviews,
  ApiReview,
  ApiReviewStats,
  fetchReviewGroups,
  fetchReviewStats,
  fetchReviews,
  getReviewDataNotice,
} from "../../lib/reviews";
import {
  formatOfferPrice,
  offerLinkUrl,
  offerStoreName,
  summarizeOffersByBeer,
  type BeerOfferSummary,
} from "../../lib/offers";
import {
  loadCachedOfferSummaries,
  OFFER_SUMMARY_CACHE_TTL_MS,
  removeCachedOfferSummaries,
  saveCachedOfferSummaries,
} from "../../lib/offersCache";
import type { ReviewSortMode } from "../../lib/reviews";
import {
  fetchSupabaseOffersForBeers,
  isSupabaseConfigured,
} from "../../lib/supabase";
import { colors } from "../../lib/theme";

type ViewMode = "list" | "beers";

/** Сколько отзывов запрашиваем за раз и как часто применяем поиск. */
const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE = 350;

/**
 * Фильтр по источнику: у сайтов разный формат обзоров, и смешивать их
 * в одной ленте неудобно. `null` — все источники.
 */
const SOURCES: { key: string | null; label: string }[] = [
  { key: null, label: "Все" },
  { key: "winestyle.ru", label: "Отзывы покупателей" },
  { key: "otzovik.com", label: "Отзывы Otzovik" },
  { key: "pivo.by", label: "Обзоры Pivo.by" },
  { key: "profibeer.ru", label: "Новости Profibeer" },
  { key: "beernews.ru", label: "Новости BeerNews" },
];

const SOURCE_LABELS: Record<string, string> = {
  "winestyle.ru": "Winestyle",
  "otzovik.com": "Otzovik",
  "pivo.by": "Pivo.by",
  "profibeer.ru": "Profibeer",
  "beernews.ru": "BeerNews",
};

const PREVIEW_LENGTH = 220;

/** Русское склонение: 1 отзыв, 2 отзыва, 5 отзывов. */
function pluralReviews(count: number): string {
  return pluralRu(count, "отзыв", "отзыва", "отзывов");
}

function pluralRu(
  count: number,
  one: string,
  few: string,
  many: string,
): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  let word = many;
  if (mod10 === 1 && mod100 !== 11) word = one;
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    word = few;
  }
  return `${count} ${word}`;
}

function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

/** Первая буква названия для аватара: кавычки и пробелы пропускаем. */
function beerInitial(name: string): string {
  const match = name.match(/[0-9A-Za-zА-Яа-яЁё]/);
  return match ? match[0].toUpperCase() : "🍺";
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

/** Дата отзыва без времени: в разметке источника только день. */
function reviewDate(timestamp: number | null): string | null {
  if (!timestamp) return null;
  return new Date(timestamp).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** Строка цены в карточке отзыва или сорта: «от 189 ₽ · Лавка ↗». */
function OfferPriceLine({ summary }: { summary: BeerOfferSummary }) {
  const { cheapest, count } = summary;
  const url = offerLinkUrl(cheapest);
  const label =
    `от ${formatOfferPrice(cheapest)} · ${offerStoreName(cheapest)}` +
    (count > 1
      ? ` · ${pluralRu(count, "магазин", "магазина", "магазинов")}`
      : "");
  const content = (
    <Text style={styles.offerPrice}>
      {label}
      {url ? " ↗" : ""}
    </Text>
  );

  if (!url) return <View style={styles.offerLine}>{content}</View>;

  return (
    <Pressable
      onPress={() => {
        void Linking.openURL(url).catch((error: unknown) => {
          Alert.alert(
            "Не удалось открыть магазин",
            error instanceof Error
              ? error.message
              : "Проверьте ссылку и подключение к интернету.",
          );
        });
      }}
      hitSlop={6}
      accessibilityRole="link"
      accessibilityLabel={`Купить дешевле: ${label}`}
      style={styles.offerLine}
    >
      {content}
    </Pressable>
  );
}

export default function ReviewsScreen() {
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<ViewMode>("list");
  const [source, setSource] = useState<string | null>(null);
  const [sort, setSort] = useState<ReviewSortMode>("fresh");
  const [minRating, setMinRating] = useState(RATING_MIN);
  const [maxRating, setMaxRating] = useState(RATING_MAX);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const searchInputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const [stats, setStats] = useState<ApiReviewStats | null>(null);
  const [reviews, setReviews] = useState<ApiReview[]>([]);
  const [groups, setGroups] = useState<ApiBeerReviews[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dataNotice, setDataNotice] = useState<string | null>(null);

  // Развёрнутые тексты отзывов и раскрытые группы по сортам
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [openBeer, setOpenBeer] = useState<string | null>(null);
  const [beerReviews, setBeerReviews] = useState<
    Record<string, ApiReview[]>
  >({});
  const [expandingBeer, setExpandingBeer] = useState<string | null>(null);

  // Самое дешёвое предложение по каждому сорту для карточек отзывов
  const [offerSummaries, setOfferSummaries] = useState<
    Record<string, BeerOfferSummary>
  >({});
  const requestedOfferBeers = useRef<Set<string>>(new Set());

  // Не фильтруем на каждую букву: пересчёт снапшота идёт после паузы
  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedQuery(query.trim()),
      SEARCH_DEBOUNCE,
    );
    return () => clearTimeout(timer);
  }, [query]);

  /** Догружает цены для показанных сортов и держит последний кэш офлайн. */
  const ensureOffers = useCallback(
    async (beerIds: (string | null | undefined)[], force = false) => {
      if (force) requestedOfferBeers.current.clear();

      const missing = [
        ...new Set(
          beerIds.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          ),
        ),
      ].filter((id) => !requestedOfferBeers.current.has(id));
      if (missing.length === 0) return;

      missing.forEach((id) => requestedOfferBeers.current.add(id));
      const cached = await loadCachedOfferSummaries(missing);
      const cachedSummaries: Record<string, BeerOfferSummary> = {};
      for (const id of missing) {
        if (cached[id]) cachedSummaries[id] = cached[id].summary;
      }
      if (Object.keys(cachedSummaries).length > 0) {
        setOfferSummaries((current) => ({ ...current, ...cachedSummaries }));
      }
      if (!isSupabaseConfigured) return;

      const now = Date.now();
      const toFetch = missing.filter((id) => {
        const entry = cached[id];
        return (
          force ||
          !entry ||
          now - entry.fetchedAt >= OFFER_SUMMARY_CACHE_TTL_MS
        );
      });
      if (toFetch.length === 0) return;

      try {
        const offers = await fetchSupabaseOffersForBeers(toFetch);
        const summaries = summarizeOffersByBeer(offers);
        setOfferSummaries((current) => {
          const next = { ...current };
          for (const id of toFetch) delete next[id];
          return { ...next, ...summaries };
        });
        const absent = toFetch.filter((id) => !summaries[id]);
        await Promise.all([
          saveCachedOfferSummaries(summaries),
          removeCachedOfferSummaries(absent),
        ]);
      } catch (error) {
        toFetch.forEach((id) => requestedOfferBeers.current.delete(id));
        console.warn("Не удалось загрузить цены для отзывов:", error);
      }
    },
    [],
  );

  const loadList = useCallback(
    async (
      offset: number,
      forceRefresh = false,
    ): Promise<ApiReview[]> => {
      const data = await fetchReviews(
        {
          source: source ?? undefined,
          q: debouncedQuery || undefined,
          sort,
          minRating,
          maxRating,
          limit: PAGE_SIZE,
          offset,
        },
        forceRefresh,
      );
      setReviews((current) => (offset === 0 ? data : [...current, ...data]));
      setHasMore(data.length === PAGE_SIZE);
      setMoreError(null);
      return data;
    },
    [source, debouncedQuery, sort, minRating, maxRating],
  );

  const loadGroups = useCallback(
    async (forceRefresh = false): Promise<ApiBeerReviews[]> => {
      const data = await fetchReviewGroups(
        debouncedQuery || undefined,
        forceRefresh,
        {
          sort,
          minRating,
          maxRating,
          source: source ?? undefined,
        },
      );
      setGroups(data);
      return data;
    },
    [debouncedQuery, sort, minRating, maxRating, source],
  );

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (mode === "refresh") {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        if (view === "beers") {
          const nextGroups = await loadGroups(mode === "refresh");
          void ensureOffers(
            nextGroups.map((group) => group.beerId),
            mode === "refresh",
          );
        } else {
          const nextReviews = await loadList(0, mode === "refresh");
          void ensureOffers(
            nextReviews.map((review) => review.beerId),
            mode === "refresh",
          );
        }
        setDataNotice(getReviewDataNotice());
        setError(null);
      } catch (failure) {
        setDataNotice(getReviewDataNotice());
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
    [view, loadGroups, loadList, ensureOffers],
  );

  const loadStats = useCallback(async () => {
    try {
      setStats(await fetchReviewStats());
      setDataNotice(getReviewDataNotice());
    } catch {
      setDataNotice(getReviewDataNotice());
    }
  }, []);

  // load зависит от режима, фильтра и поиска — экран перезапрашивает ленту
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useFocusEffect(
    useCallback(() => {
      void loadStats();
    }, [loadStats]),
  );

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextReviews = await loadList(reviews.length);
      void ensureOffers(nextReviews.map((review) => review.beerId));
    } catch (failure) {
      setMoreError(
        failure instanceof Error ? failure.message : "Не удалось догрузить",
      );
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, loadList, ensureOffers, reviews.length]);

  const toggleExpanded = useCallback((id: string) => {
    setExpanded((current) => ({ ...current, [id]: !current[id] }));
  }, []);

  const toggleBeer = useCallback(
    async (beerId: string) => {
      if (openBeer === beerId) {
        setOpenBeer(null);
        return;
      }
      setOpenBeer(beerId);
      if (beerReviews[beerId]) return;

      setExpandingBeer(beerId);
      try {
        const data = await fetchReviews({ beerId, limit: 200 });
        setBeerReviews((current) => ({ ...current, [beerId]: data }));
      } catch {
        setBeerReviews((current) => ({ ...current, [beerId]: [] }));
      } finally {
        setExpandingBeer(null);
      }
    },
    [openBeer, beerReviews],
  );

  const sourceOptions = useMemo(() => {
    const options = [...SOURCES];
    const known = new Set(
      SOURCES.map((option) => option.key).filter(
        (key): key is string => key !== null,
      ),
    );
    for (const key of Object.keys(stats?.bySource ?? {})) {
      if (!known.has(key)) {
        options.push({ key, label: sourceLabel(key) });
      }
    }
    return options;
  }, [stats]);

  const renderReview = useCallback(
    ({ item }: { item: ApiReview }) => {
      const { title, body } = splitReview(item);
      const date = reviewDate(item.publishedAt);
      const isOpen = !!expanded[item.id];
      const isLong = body.length > PREVIEW_LENGTH;
      // В базе brewery/style заполнены не у всех сортов (страницы товаров
      // winestyle часто отвечают 403), поэтому бейджи выводим и по названию.
      const brewery =
        item.brewery?.trim() || inferBreweryFromName(item.beerName);
      const styleSource = item.style?.trim() || item.beerName;
      const beerType = mapStyleToBeerType(styleSource);
      const hasBadges = !!brewery || !!beerType;
      const offerSummary = item.beerId
        ? offerSummaries[item.beerId]
        : undefined;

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
              {hasBadges && (
                <View style={styles.badges}>
                  {!!brewery && <BreweryBadge brewery={brewery} />}
                  {!!beerType && (
                    <View style={styles.typeBadge}>
                      <BeerTypeBadge type={beerType} />
                    </View>
                  )}
                </View>
              )}
              {offerSummary && <OfferPriceLine summary={offerSummary} />}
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
    [expanded, toggleExpanded, offerSummaries],
  );

  const renderGroup = useCallback(
    ({ item }: { item: ApiBeerReviews }) => {
      const isOpen = openBeer === item.beerId;
      const itemReviews = beerReviews[item.beerId];
      const lastSeen = reviewDate(item.lastPublishedAt);
      const brewery =
        item.brewery?.trim() || inferBreweryFromName(item.beerName);
      const styleSource = item.style?.trim() || item.beerName;
      const beerType = mapStyleToBeerType(styleSource);
      const hasBadges = !!brewery || !!beerType;
      const offerSummary = offerSummaries[item.beerId];

      return (
        <View style={styles.groupCard}>
          <Pressable
            style={styles.groupHeader}
            onPress={() => {
              void toggleBeer(item.beerId);
            }}
            accessibilityRole="button"
            accessibilityState={{ expanded: isOpen }}
            accessibilityLabel={`${item.beerName}, ${pluralReviews(
              item.reviewCount,
            )}, средняя оценка ${item.avgRating?.toFixed(1) ?? "нет"}`}
          >
            <View style={styles.groupCachet}>
              <Text style={styles.groupCachetText}>
                {beerInitial(item.beerName)}
              </Text>
            </View>
            <View style={styles.heading}>
              <Text style={styles.title} numberOfLines={2}>
                {item.beerName}
              </Text>
              <Text style={styles.meta}>
                {pluralReviews(item.reviewCount)}
                {lastSeen ? ` · последний ${lastSeen}` : ""}
              </Text>
              {hasBadges && (
                <View style={styles.badges}>
                  {!!brewery && <BreweryBadge brewery={brewery} />}
                  {!!beerType && (
                    <View style={styles.typeBadge}>
                      <BeerTypeBadge type={beerType} />
                    </View>
                  )}
                </View>
              )}
              {offerSummary && <OfferPriceLine summary={offerSummary} />}
            </View>
            {item.avgRating !== null && (
              <View
                style={styles.ratingBadge}
                accessibilityLabel={`Средняя оценка ${item.avgRating.toFixed(
                  1,
                )} из 5`}
              >
                <Text style={styles.ratingText}>
                  {item.avgRating.toFixed(1)} ★
                </Text>
              </View>
            )}
            <Text style={styles.chevron}>{isOpen ? "▲" : "▼"}</Text>
          </Pressable>

          {isOpen &&
            (expandingBeer === item.beerId ? (
              <ActivityIndicator
                style={styles.groupLoader}
                color={colors.primary}
              />
            ) : itemReviews && itemReviews.length > 0 ? (
              <View style={styles.groupReviews}>
                {itemReviews.map((review) => (
                  <View key={review.id} style={styles.nestedReview}>
                    <Text style={styles.nestedMeta}>
                      {review.author}
                      {review.rating !== null
                        ? ` · ${review.rating.toFixed(1)} ★`
                        : ""}
                      {reviewDate(review.publishedAt)
                        ? ` · ${reviewDate(review.publishedAt)}`
                        : ""}
                    </Text>
                    <Text style={styles.nestedText} numberOfLines={4}>
                      {review.text}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.groupEmpty}>Отзывы не загрузились</Text>
            ))}
        </View>
      );
    },
    [openBeer, beerReviews, expandingBeer, toggleBeer, offerSummaries],
  );

  const isBeerView = view === "beers";
  const shownCount = isBeerView ? groups.length : reviews.length;
  const showSpinner = loading && shownCount === 0;
  const showError = error !== null && shownCount === 0;
  const filtersActive =
    view !== "list" ||
    source !== null ||
    sort !== "fresh" ||
    isRatingRangeActive(minRating, maxRating);

  const statsLine =
    stats && stats.total > 0
      ? `Всего в базе: ${pluralReviews(stats.total)}`
      : null;

  return (
    <View style={styles.container}>
      <AppHeader
        title="Отзывы"
        rightActions={[
          {
            key: "search",
            icon: searchOpen ? "close" : "search",
            onPress: () => {
              if (searchOpen) {
                setSearchOpen(false);
                setQuery("");
              } else {
                setSearchOpen(true);
                setTimeout(() => searchInputRef.current?.focus(), 100);
              }
            },
            label: searchOpen ? "Закрыть поиск" : "Поиск",
          },
          {
            key: "filters",
            icon: filtersActive ? "funnel" : "funnel-outline",
            onPress: () => setFiltersOpen(true),
            label: filtersActive ? "Фильтры (активны)" : "Фильтры",
          },
        ]}
      />

      {searchOpen && (
        <View style={styles.searchBar}>
          <TextInput
            ref={searchInputRef}
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={
              isBeerView
                ? "Название сорта или пивоварня"
                : "Пиво, пивоварня, автор или текст"
            }
            placeholderTextColor={colors.textLight}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
      )}

      {statsLine && (
        <Text style={styles.stats}>
          {statsLine}
          {!isBeerView && reviews.length > 0
            ? ` · показано ${reviews.length}`
            : ""}
          {isBeerView && groups.length > 0
            ? ` · сортов: ${groups.length}`
            : ""}
        </Text>
      )}
      {dataNotice && (
        <Text style={styles.dataNotice} accessibilityRole="alert">
          {dataNotice}
        </Text>
      )}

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
      ) : isBeerView ? (
        <FlatList
          data={groups}
          keyExtractor={(item) => item.beerId}
          renderItem={renderGroup}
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
            groups.length > 0 ? (
              <Text style={styles.note}>
                Группировка по сорту из каталога; средняя оценка считается по
                всем отзывам сорта.
              </Text>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>🍺</Text>
              <Text style={styles.emptyText}>
                {debouncedQuery
                  ? `Ничего не найдено по запросу «${debouncedQuery}»`
                  : "Пока нет отзывов, привязанных к конкретному сорту."}
              </Text>
            </View>
          }
        />
      ) : (
        <FlatList
          data={reviews}
          keyExtractor={(item) => item.id}
          renderItem={renderReview}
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
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>🍻</Text>
              <Text style={styles.emptyText}>
                {debouncedQuery
                  ? `Ничего не найдено по запросу «${debouncedQuery}»`
                  : "Пока нет отзывов — загляните позже или обновите ленту."}
              </Text>
            </View>
          }
          ListFooterComponent={
            reviews.length > 0 ? (
              <View style={styles.footer}>
                {moreError && (
                  <Text style={styles.footerError}>{moreError}</Text>
                )}
                {hasMore ? (
                  <Pressable
                    style={styles.moreButton}
                    onPress={() => {
                      void loadMore();
                    }}
                    disabled={loadingMore}
                    accessibilityRole="button"
                    accessibilityLabel="Показать ещё отзывы"
                    accessibilityState={{ disabled: loadingMore }}
                  >
                    {loadingMore ? (
                      <ActivityIndicator color={colors.textPrimary} />
                    ) : (
                      <Text style={styles.moreButtonText}>Показать ещё</Text>
                    )}
                  </Pressable>
                ) : (
                  <Text style={styles.footerNote}>
                    Это все отзывы по выбранному фильтру
                  </Text>
                )}
              </View>
            ) : undefined
          }
        />
      )}

      <ReviewsFilterModal
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        view={view}
        onViewChange={setView}
        sort={sort}
        onSortChange={setSort}
        minRating={minRating}
        maxRating={maxRating}
        onRatingChange={(nextMin, nextMax) => {
          setMinRating(nextMin);
          setMaxRating(nextMax);
        }}
        source={source}
        onSourceChange={setSource}
        sources={sourceOptions}
        sourceCounts={stats?.bySource ?? {}}
        total={stats?.total}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  searchBar: {
    marginTop: 12,
    marginHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 12,
  },
  searchInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.textPrimary,
  },
  stats: {
    fontSize: 13,
    color: colors.textMuted,
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  dataNotice: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.primaryDark,
    backgroundColor: colors.primarySoft,
    marginHorizontal: 24,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  list: { paddingHorizontal: 24, paddingTop: 12 },
  note: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: 12,
    lineHeight: 19,
  },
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
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  typeBadge: { marginTop: 4 },
  offerLine: { marginTop: 6, alignSelf: "flex-start" },
  offerPrice: { fontSize: 13, fontWeight: "700", color: colors.primaryDark },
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
  groupCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    marginBottom: 12,
    overflow: "hidden",
  },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
  },
  groupCachet: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  groupCachetText: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  chevron: { fontSize: 12, color: colors.textMuted, marginLeft: 8 },
  groupLoader: { paddingVertical: 16 },
  groupReviews: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 6,
  },
  nestedReview: {
    borderLeftWidth: 3,
    borderLeftColor: colors.primarySoft,
    paddingLeft: 10,
    paddingVertical: 8,
  },
  nestedMeta: { fontSize: 12, color: colors.textMuted },
  nestedText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    marginTop: 3,
  },
  groupEmpty: {
    fontSize: 13,
    color: colors.textLight,
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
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
  footer: { alignItems: "center", paddingVertical: 16 },
  footerNote: { fontSize: 13, color: colors.textLight },
  footerError: { fontSize: 13, color: colors.danger, marginBottom: 8 },
  moreButton: {
    minWidth: 180,
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  moreButtonText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.textPrimary,
  },
});
