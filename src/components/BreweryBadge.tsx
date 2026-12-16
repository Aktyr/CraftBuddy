import { StyleSheet, Text, View } from "react-native";
import { colors } from "../lib/theme";

interface Props {
  brewery?: string | null;
}

/** Бейдж пивоварни: одна строка под названием сорта в карточках. */
export default function BreweryBadge({ brewery }: Props) {
  const label = brewery?.trim();
  if (!label) return null;

  return (
    <View style={styles.badge} accessibilityLabel={`Пивоварня: ${label}`}>
      <Text style={styles.text} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    backgroundColor: colors.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: 4,
    maxWidth: "100%",
  },
  text: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.primaryDark,
  },
});
