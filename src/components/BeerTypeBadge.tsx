import { StyleSheet, Text, View } from "react-native";
import { getBeerAccent } from "../lib/beerColor";
import { mapStyleToBeerType } from "../lib/beers";
import { TYPE_LABELS } from "../lib/constants";
import { colors } from "../lib/theme";
import { BeerType } from "../types";

interface Props {
  /** Готовый тип пива, если он уже известен (чекин, скан). */
  type?: BeerType | null;
  /** Стиль из каталога: переводится в тип по тем же правилам, что и при скане. */
  style?: string | null;
  size?: "sm" | "md";
}

/**
 * Бейдж типа пива: цветная точка и название категории.
 * Ничего не рисует, если тип определить не удалось.
 */
export default function BeerTypeBadge({ type, style, size = "sm" }: Props) {
  const resolved = type ?? mapStyleToBeerType(style);
  if (!resolved) return null;

  const accent = getBeerAccent(resolved);
  const label = TYPE_LABELS[resolved];

  return (
    <View
      style={[
        styles.badge,
        size === "md" && styles.badgeMd,
        { borderColor: accent, backgroundColor: `${accent}1F` },
      ]}
      accessibilityLabel={`Тип пива: ${label}`}
    >
      <View style={[styles.dot, { backgroundColor: accent }]} />
      <Text
        style={[styles.text, size === "md" && styles.textMd]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    maxWidth: "100%",
  },
  badgeMd: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 5,
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  textMd: {
    fontSize: 13,
  },
});
