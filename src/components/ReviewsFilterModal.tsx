import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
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
  source: string | null;
  onSourceChange: (source: string | null) => void;
  sources: ReviewSourceOption[];
  /** Количество отзывов по источнику; `undefined` — счётчик ещё грузится. */
  sourceCounts: Record<string, number | undefined>;
  total: number | undefined;
}

/** Модалка фильтров «Отзывов»: режим ленты и источник в одном месте. */
export default function ReviewsFilterModal({
  visible,
  onClose,
  view,
  onViewChange,
  source,
  onSourceChange,
  sources,
  sourceCounts,
  total,
}: Props) {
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
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="funnel" size={18} color={colors.primaryDark} />
              <Text style={styles.title}>Фильтры</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Закрыть"
            >
              <Text style={styles.close}>✕</Text>
            </Pressable>
          </View>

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

          <Text style={styles.sectionLabel}>Источник</Text>
          <View style={styles.chips}>
            {sources.map((option) => {
              const active = source === option.key;
              const count =
                option.key === null ? total : sourceCounts[option.key];
              return (
                <Pressable
                  key={option.label}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => onSourceChange(option.key)}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[styles.chipText, active && styles.chipTextActive]}
                  >
                    {option.label}
                    {count !== undefined ? ` · ${count}` : ""}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            style={styles.apply}
            onPress={onClose}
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
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  close: {
    fontSize: 20,
    color: colors.textMuted,
    paddingHorizontal: 4,
  },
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
  apply: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: colors.primary,
  },
  applyText: { fontSize: 16, fontWeight: "700", color: "#FFFFFF" },
});
