import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { ReviewSortMode } from "../lib/reviews";
import { colors } from "../lib/theme";

export type ReviewsViewMode = "list" | "beers";

export interface ReviewSourceOption {
  key: string | null;
  label: string;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  view: ReviewsViewMode;
  onViewChange: (view: ReviewsViewMode) => void;
  sort: ReviewSortMode;
  onSortChange: (sort: ReviewSortMode) => void;
  minRating: number;
  onMinRatingChange: (rating: number) => void;
  source: string | null;
  onSourceChange: (source: string | null) => void;
  sources: ReviewSourceOption[];
  /** Количество отзывов по источнику; `undefined` — счётчик ещё грузится. */
  sourceCounts: Record<string, number | undefined>;
  total: number | undefined;
}

const SORT_OPTIONS: { key: ReviewSortMode; label: string }[] = [
  { key: "fresh", label: "Свежие" },
  { key: "brewery", label: "По пивоварне" },
];

const RATING_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Любая" },
  { value: 4, label: "4 и выше" },
  { value: 5, label: "5" },
];

/** Модалка фильтров «Отзывов»: вид ленты, сортировка, оценка и источник. */
export default function ReviewsFilterModal({
  visible,
  onClose,
  view,
  onViewChange,
  sort,
  onSortChange,
  minRating,
  onMinRatingChange,
  source,
  onSourceChange,
  sources,
  sourceCounts,
  total,
}: Props) {
  const [sourceOpen, setSourceOpen] = useState(false);
  const filtersActive =
    view !== "list" || sort !== "fresh" || minRating > 0 || source !== null;

  const closeModal = () => {
    setSourceOpen(false);
    onClose();
  };

  const countFor = (key: string | null) =>
    key === null ? total : sourceCounts[key];
  const selectedSource =
    sources.find((option) => option.key === source) ?? sources[0];
  const selectedCount = countFor(selectedSource?.key ?? null);

  const resetFilters = () => {
    onViewChange("list");
    onSortChange("fresh");
    onMinRatingChange(0);
    onSourceChange(null);
    setSourceOpen(false);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={closeModal}
      statusBarTranslucent
    >
      <View style={styles.backdrop} accessibilityViewIsModal>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={closeModal}
          accessibilityRole="button"
          accessibilityLabel="Закрыть фильтры"
        />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="funnel" size={18} color={colors.primaryDark} />
              <Text style={styles.title}>Фильтры</Text>
            </View>
            <View style={styles.headerActions}>
              {filtersActive && (
                <Pressable
                  onPress={resetFilters}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Сбросить фильтры"
                >
                  <Text style={styles.reset}>Сбросить</Text>
                </Pressable>
              )}
              <Pressable
                onPress={closeModal}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Закрыть"
              >
                <Text style={styles.close}>✕</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.sectionLabel}>Вид</Text>
            <View style={styles.chips}>
              {(
                [
                  { key: "list", label: "Список отзывов" },
                  { key: "beers", label: "По пиву" },
                ] as { key: ReviewsViewMode; label: string }[]
              ).map((option) => {
                const active = view === option.key;
                return (
                  <Pressable
                    key={option.key}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => onViewChange(option.key)}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>Сортировка</Text>
            <View style={styles.chips}>
              {SORT_OPTIONS.map((option) => {
                const active = sort === option.key;
                return (
                  <Pressable
                    key={option.key}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => onSortChange(option.key)}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>Оценка</Text>
            <View style={styles.chips}>
              {RATING_OPTIONS.map((option) => {
                const active = minRating === option.value;
                return (
                  <Pressable
                    key={option.value}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => onMinRatingChange(option.value)}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>Источник</Text>
            <Pressable
              style={styles.select}
              onPress={() => setSourceOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityLabel="Выбрать источник"
              accessibilityState={{ expanded: sourceOpen }}
            >
              <Text style={styles.selectText} numberOfLines={1}>
                {selectedSource?.label ?? "Все"}
                {selectedCount !== undefined ? ` · ${selectedCount}` : ""}
              </Text>
              <Text style={styles.selectChevron}>{sourceOpen ? "▲" : "▼"}</Text>
            </Pressable>
            {sourceOpen && (
              <View style={styles.dropdown}>
                <ScrollView
                  nestedScrollEnabled
                  style={styles.dropdownList}
                  showsVerticalScrollIndicator={false}
                >
                  {sources.map((option) => {
                    const active = source === option.key;
                    const count = countFor(option.key);
                    return (
                      <Pressable
                        key={option.key ?? "all"}
                        style={[
                          styles.option,
                          active && styles.optionActive,
                        ]}
                        onPress={() => {
                          onSourceChange(option.key);
                          setSourceOpen(false);
                        }}
                        accessibilityRole="radio"
                        accessibilityLabel={option.label}
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.optionText,
                            active && styles.optionTextActive,
                          ]}
                        >
                          {option.label}
                          {count !== undefined ? ` · ${count}` : ""}
                        </Text>
                        {active && (
                          <Text style={styles.optionCheck}>✓</Text>
                        )}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}
          </ScrollView>

          <Pressable
            style={styles.apply}
            onPress={closeModal}
            accessibilityRole="button"
            accessibilityLabel="Показать отзывы"
          >
            <Text style={styles.applyText}>Показать</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "center",
    padding: 24,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    maxHeight: "88%",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 16 },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  reset: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.infoText,
  },
  close: {
    fontSize: 20,
    color: colors.textMuted,
    paddingHorizontal: 4,
  },
  scroll: { flexShrink: 1 },
  scrollContent: { paddingBottom: 8 },
  sectionLabel: {
    fontSize: 13,
    color: colors.textMuted,
    marginBottom: 8,
    fontWeight: "600",
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 18,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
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
  select: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  selectText: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  selectChevron: { fontSize: 12, color: colors.textMuted, marginLeft: 8 },
  dropdown: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    overflow: "hidden",
    marginBottom: 12,
  },
  dropdownList: { maxHeight: 180 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  optionActive: { backgroundColor: colors.primarySoft },
  optionText: { fontSize: 14, color: colors.textSecondary },
  optionTextActive: { color: colors.textPrimary, fontWeight: "700" },
  optionCheck: { fontSize: 14, color: colors.primaryDark, fontWeight: "700" },
  apply: {
    marginTop: 8,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: colors.primary,
  },
  applyText: { fontSize: 16, fontWeight: "700", color: "#FFFFFF" },
});
