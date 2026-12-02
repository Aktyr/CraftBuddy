import { StyleSheet, Text, View } from "react-native";
import { CompanionSkin } from "../lib/companionVisual";
import { colors } from "../lib/theme";
import { CompanionState } from "../types";
import CompanionCat from "./CompanionCat";

/** Реплики компаньона держим рядом с разметкой: они не зависят от анимации. */
const MESSAGES: Record<CompanionState, string> = {
  idle: "Ждёт чекина 🍺",
  happy: "Отличный выбор! 🍻",
  cheerful: "Cheers! 🎉",
  warning: "Пора замедлиться 💧",
  critical: "Критический уровень! ⚠️",
  forecast: "Вы пьёте слишком быстро 💧",
  levelUp: "Новый уровень! 🎊",
};

interface Props {
  state: CompanionState;
  skin?: CompanionSkin;
}

export default function Companion({ state, skin = "classic" }: Props) {
  const message = MESSAGES[state] ?? MESSAGES.idle;

  return (
    <View style={styles.container}>
      <CompanionCat state={state} skin={skin} size={108} />
      <View style={styles.bubble}>
        <View style={styles.bubbleTail} />
        <Text style={styles.text}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    marginVertical: 8,
  },
  bubble: {
    flex: 1,
    marginLeft: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  // Квадрат, повёрнутый на 45°, образует хвостик пузыря в сторону кота.
  bubbleTail: {
    position: "absolute",
    left: -7,
    top: "50%",
    marginTop: -7,
    width: 14,
    height: 14,
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.borderWarm,
    transform: [{ rotate: "45deg" }],
  },
  text: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.textPrimary,
  },
});
