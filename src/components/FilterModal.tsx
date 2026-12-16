import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BEER_TYPES, TYPE_LABELS } from "../lib/constants";
import {
  EMPTY_HISTORY_FILTERS,
  HISTORY_PERIOD_OPTIONS,
  HISTORY_RATING_OPTIONS,
  hasActiveHistoryFilters,
  HistoryFilters,
} from "../lib/historyFilters";
import { colors } from "../lib/theme";
import { BeerType, SortMode } from "../types";
import SortChips from "./SortChips";
import TasteChips from "./TasteChips";

interface Props {
  visible: boolean;
  onClose: () => void;
  sort: SortMode;
  onSortChange: (mode: SortMode) => void;
  grouped: boolean;
  onGroupedChange: (v: boolean) => void;
  filters: HistoryFilters;
  onFiltersChange: (filters: HistoryFilters) => void;
}

export default function FilterModal({
  visible,
  onClose,
  sort,
  onSortChange,
  grouped,
  onGroupedChange,
  filters,
  onFiltersChange,
}: Props) {
  const filtersActive = hasActiveHistoryFilters(filters);

  const toggleType = (type: BeerType) => {
    const beerTypes = filters.beerTypes.includes(type)
      ? filters.beerTypes.filter((value) => value !== type)
      : [...filters.beerTypes, type];
    onFiltersChange({ ...filters, beerTypes });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop} accessibilityViewIsModal>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть фильтры"
        />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Фильтры</Text>
            <View style={styles.headerActions}>
              {filtersActive && (
                <Pressable
                  onPress={() => onFiltersChange(EMPTY_HISTORY_FILTERS)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Сбросить фильтры"
                >
                  <Text style={styles.resetBtn}>Сбросить</Text>
                </Pressable>
              )}
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Закрыть"
              >
                <Text style={styles.closeBtn}>✕</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.sectionLabel}>Сортировка</Text>
            <View style={styles.sortChipsWrap}>
              <SortChips value={sort} onChange={onSortChange} />
            </View>
            <View style={styles.groupToggle}>
              <Text style={styles.groupLabel}>Объединять по сортам</Text>
              <Pressable
                style={[styles.toggle, grouped && styles.toggleActive]}
                onPress={() => onGroupedChange(!grouped)}
                accessibilityRole="switch"
                accessibilityState={{ checked: grouped }}
                accessibilityLabel="Объединять по сортам"
              >
                <View
                  style={[
                    styles.toggleTrack,
                    grouped && styles.toggleTrackActive,
                  ]}
                >
                  <View
                    style={[
                      styles.toggleThumb,
                      grouped && styles.toggleThumbActive,
                    ]}
                  />
                </View>
              </Pressable>
            </View>

            <Text style={styles.sectionLabel}>Тип пива</Text>
            <View style={styles.chips}>
              <Pressable
                style={[
                  styles.chip,
                  filters.beerTypes.length === 0 && styles.chipActive,
                ]}
                onPress={() =>
                  onFiltersChange({ ...filters, beerTypes: [] })
                }
                accessibilityRole="button"
                accessibilityLabel="Любой тип"
                accessibilityState={{
                  selected: filters.beerTypes.length === 0,
                }}
              >
                <Text
                  style={[
                    styles.chipText,
                    filters.beerTypes.length === 0 && styles.chipTextActive,
                  ]}
                >
                  Любой
                </Text>
              </Pressable>
              {BEER_TYPES.map((type) => {
                const active = filters.beerTypes.includes(type);
                return (
                  <Pressable
                    key={type}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => toggleType(type)}
                    accessibilityRole="checkbox"
                    accessibilityLabel={TYPE_LABELS[type]}
                    accessibilityState={{ checked: active }}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {TYPE_LABELS[type]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>Оценка</Text>
            <View style={styles.chips}>
              {HISTORY_RATING_OPTIONS.map((option) => {
                const active = filters.minRating === option.value;
                return (
                  <Pressable
                    key={option.value}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() =>
                      onFiltersChange({ ...filters, minRating: option.value })
                    }
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>Период</Text>
            <View style={styles.chips}>
              {HISTORY_PERIOD_OPTIONS.map((option) => {
                const active = filters.period === option.value;
                return (
                  <Pressable
                    key={option.value}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() =>
                      onFiltersChange({ ...filters, period: option.value })
                    }
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>Вкусовые теги</Text>
            <TasteChips
              selected={filters.tasteTags}
              onChange={(tasteTags) =>
                onFiltersChange({ ...filters, tasteTags })
              }
            />
          </ScrollView>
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
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    maxHeight: "88%",
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 16 },
  resetBtn: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.infoText,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  closeBtn: {
    fontSize: 20,
    color: colors.textMuted,
    paddingHorizontal: 4,
  },
  scroll: { flexShrink: 1 },
  scrollContent: { paddingBottom: 4 },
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
  groupToggle: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    marginTop: 4,
    marginBottom: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  groupLabel: {
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  toggle: { padding: 4 },
  toggleActive: {},
  toggleTrack: {
    width: 44,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.inactive,
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  toggleTrackActive: { backgroundColor: colors.primary },
  toggleThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#fff",
  },
  toggleThumbActive: { marginLeft: 20 },
  sortChipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
});
