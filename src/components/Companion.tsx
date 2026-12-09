import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CompanionSkin, DEFAULT_COMPANION_SKIN } from "../lib/companionVisual";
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
  /** Идёт наливание: кот реагирует на поднимающийся уровень пива. */
  pouring?: boolean;
}

export default memo(function Companion({
  state,
  skin = DEFAULT_COMPANION_SKIN,
  pouring = false,
}: Props) {
  const message = MESSAGES[state] ?? MESSAGES.idle;

  return (
    <View style={styles.container}>
      <View style={styles.bubble}>
        <Text style={styles.text}>{message}</Text>
        <View style={styles.bubbleTail} />
      </View>
      <CompanionCat state={state} skin={skin} size={168} pouring={pouring} />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    flexShrink: 1,
    marginVertical: 8,
  },
  bubble: {
    maxWidth: 170,
    width: "100%",
    marginBottom: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  // Квадрат, повёрнутый на 45°, образует хвостик пузыря в сторону кота.
  bubbleTail: {
    position: "absolute",
    bottom: -7,
    left: "50%",
    marginLeft: -7,
    width: 14,
    height: 14,
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.borderWarm,
    transform: [{ rotate: "45deg" }],
  },
  text: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary,
    textAlign: "center",
  },
});
