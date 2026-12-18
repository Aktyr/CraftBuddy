import { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { colors } from "../lib/theme";

const THUMB_SIZE = 22;
const TICK_STEP = 1;

interface Props {
  min?: number;
  max?: number;
  valueMin: number;
  valueMax: number;
  onChange: (valueMin: number, valueMax: number) => void;
  accentColor?: string;
}

type ActiveThumb = "min" | "max" | "both" | null;

/**
 * Двусторонний ползунок диапазона оценок.
 *
 * Оба бегунка двигаются по одной шкале: касание ближе к левому тянет минимум,
 * ближе к правому — максимум. Если бегунки совпали, направление первого
 * движения разводит их в нужную сторону. Значения целые, минимум не может
 * стать больше максимума. Доступность: у каждого бегунка есть действия
 * «увеличить» и «уменьшить».
 */
export default function RatingRangeSlider({
  min = 1,
  max = 5,
  valueMin,
  valueMax,
  onChange,
  accentColor = colors.primary,
}: Props) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const valuesRef = useRef({ min: valueMin, max: valueMax });
  const configRef = useRef({ min, max });
  const onChangeRef = useRef(onChange);
  const activeThumbRef = useRef<ActiveThumb>(null);

  // Синхронизируем refs с пропсами в эффектах: обработчики жестов читают их
  // в момент касания и не зависят от устаревших замыканий.
  useEffect(() => {
    valuesRef.current = { min: valueMin, max: valueMax };
  }, [valueMin, valueMax]);
  useEffect(() => {
    configRef.current = { min, max };
  }, [min, max]);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const valueAt = (x: number): number => {
    const w = widthRef.current;
    const { min: minValue, max: maxValue } = configRef.current;
    if (!w) return minValue;
    const ratio = Math.min(1, Math.max(0, x / w));
    return Math.round(minValue + ratio * (maxValue - minValue));
  };

  const apply = (thumb: "min" | "max", value: number) => {
    const { min: minValue, max: maxValue } = configRef.current;
    const current = valuesRef.current;
    let nextMin = current.min;
    let nextMax = current.max;
    if (thumb === "min") {
      nextMin = Math.min(Math.max(value, minValue), current.max);
    } else {
      nextMax = Math.max(Math.min(value, maxValue), current.min);
    }
    if (nextMin === current.min && nextMax === current.max) return;
    valuesRef.current = { min: nextMin, max: nextMax };
    onChangeRef.current(nextMin, nextMax);
  };

  const pickThumb = (value: number): "min" | "max" => {
    const { min: currentMin, max: currentMax } = valuesRef.current;
    const distanceToMin = Math.abs(value - currentMin);
    const distanceToMax = Math.abs(value - currentMax);
    if (distanceToMin === distanceToMax) {
      return value <= currentMin ? "min" : "max";
    }
    return distanceToMin < distanceToMax ? "min" : "max";
  };

  const handleGrant = (event: GestureResponderEvent) => {
    if (!widthRef.current) return;
    const current = valuesRef.current;
    if (current.min === current.max) {
      // Когда бегунки совпали, направление первого движения решает,
      // какой из них тянем: вправо — максимум, влево — минимум.
      activeThumbRef.current = "both";
      return;
    }
    const value = valueAt(event.nativeEvent.locationX);
    const thumb = pickThumb(value);
    activeThumbRef.current = thumb;
    apply(thumb, value);
  };

  const handleMove = (event: GestureResponderEvent) => {
    const active = activeThumbRef.current;
    if (!active) return;
    const value = valueAt(event.nativeEvent.locationX);
    if (active === "both") {
      const current = valuesRef.current.min;
      if (value === current) return;
      const thumb: "min" | "max" = value > current ? "max" : "min";
      activeThumbRef.current = thumb;
      apply(thumb, value);
      return;
    }
    apply(active, value);
  };

  const handleEnd = () => {
    activeThumbRef.current = null;
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    widthRef.current = nextWidth;
    setWidth(nextWidth);
  };

  const minOffset = width
    ? ((valueMin - min) / (max - min)) * width
    : 0;
  const maxOffset = width
    ? ((valueMax - min) / (max - min)) * width
    : 0;
  const ticks = Array.from(
    { length: Math.floor((max - min) / TICK_STEP) + 1 },
    (_, index) => min + index * TICK_STEP,
  );

  const adjustThumb = (thumb: "min" | "max", delta: number) => {
    if (thumb === "min") {
      const nextMin = Math.min(max, Math.max(min, valueMin + delta));
      if (nextMin > valueMax) return;
      onChange(nextMin, valueMax);
    } else {
      const nextMax = Math.max(min, Math.min(max, valueMax + delta));
      if (nextMax < valueMin) return;
      onChange(valueMin, nextMax);
    }
  };

  const onAccessibilityAction = (
    thumb: "min" | "max",
    event: AccessibilityActionEvent,
  ) => {
    if (event.nativeEvent.actionName === "increment") {
      adjustThumb(thumb, TICK_STEP);
    } else if (event.nativeEvent.actionName === "decrement") {
      adjustThumb(thumb, -TICK_STEP);
    }
  };

  return (
    <View style={styles.wrapper}>
      <View
        style={styles.touchArea}
        onLayout={handleLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleGrant}
        onResponderMove={handleMove}
        onResponderRelease={handleEnd}
        onResponderTerminate={handleEnd}
        onResponderTerminationRequest={() => false}
        accessible={false}
      >
        <View style={styles.track} pointerEvents="none" />
        <View
          pointerEvents="none"
          style={[
            styles.range,
            {
              left: minOffset,
              width: Math.max(0, maxOffset - minOffset),
              backgroundColor: accentColor,
            },
          ]}
        />
        <View
          pointerEvents="none"
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Минимальная оценка"
          accessibilityValue={{
            min,
            max,
            now: valueMin,
            text: `${valueMin} из ${max}`,
          }}
          accessibilityActions={[
            { name: "increment", label: "Увеличить" },
            { name: "decrement", label: "Уменьшить" },
          ]}
          onAccessibilityAction={(event) =>
            onAccessibilityAction("min", event)
          }
          style={[
            styles.thumb,
            { left: minOffset - THUMB_SIZE / 2, borderColor: accentColor },
          ]}
        />
        <View
          pointerEvents="none"
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Максимальная оценка"
          accessibilityValue={{
            min,
            max,
            now: valueMax,
            text: `${valueMax} из ${max}`,
          }}
          accessibilityActions={[
            { name: "increment", label: "Увеличить" },
            { name: "decrement", label: "Уменьшить" },
          ]}
          onAccessibilityAction={(event) =>
            onAccessibilityAction("max", event)
          }
          style={[
            styles.thumb,
            { left: maxOffset - THUMB_SIZE / 2, borderColor: accentColor },
          ]}
        />
      </View>
      <View style={styles.scale} pointerEvents="none">
        {ticks.map((tick) => (
          <Text
            key={tick}
            style={[
              styles.scaleText,
              tick >= valueMin && tick <= valueMax && styles.scaleTextActive,
            ]}
          >
            {tick}★
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 14,
  },
  touchArea: {
    height: 36,
    justifyContent: "center",
    marginHorizontal: THUMB_SIZE / 2,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.inactive,
  },
  range: {
    position: "absolute",
    height: 6,
    borderRadius: 3,
  },
  thumb: {
    position: "absolute",
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    borderWidth: 3,
    backgroundColor: colors.surface,
    top: (36 - THUMB_SIZE) / 2,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  scale: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 2,
    marginTop: 2,
  },
  scaleText: {
    fontSize: 11,
    color: colors.textLight,
  },
  scaleTextActive: {
    color: colors.textPrimary,
    fontWeight: "700",
  },
});
