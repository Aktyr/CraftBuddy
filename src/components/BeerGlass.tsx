import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from "react-native-svg";
import { getBeerAccent } from "../lib/beerColor";
import { getGlassShape } from "../lib/glassShapes";
import { colors } from "../lib/theme";
import { GlassId } from "../types";
import { LiquidLayer } from "../types/LiquidLayer";

const VIEWBOX_WIDTH = 100;
const VIEWBOX_HEIGHT = 140;
const GLASS_TOP = 10;
const GLASS_BOTTOM = 130;
const GLASS_INNER_HEIGHT = GLASS_BOTTOM - GLASS_TOP;
/** Подъём жидкости при первом показе бокала. */
const POUR_DURATION_MS = 600;
/** Плавное изменение уровня: выветривание и новые чекины. */
const LEVEL_DURATION_MS = 900;
const OVERLAP_PX = 3;
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedG = Animated.createAnimatedComponent(G);

/** Пена на поверхности пива. */
const FOAM_COLOR = "#FFF8E7";
const FOAM_HEIGHT = 7;
/** Полный подъём пузырька от дна до поверхности. */
const BUBBLE_RISE_MS = 3400;

/** Пузырьки в пиве: phase разводит их по времени, чтобы они не всплывали синхронно. */
const BUBBLES = [
  { cx: 36, radius: 2.2, phase: 0 },
  { cx: 48, radius: 1.5, phase: 0.24 },
  { cx: 58, radius: 2.6, phase: 0.42 },
  { cx: 42, radius: 1.3, phase: 0.61 },
  { cx: 54, radius: 1.9, phase: 0.83 },
];

/** Кружки пены в координатах относительно поверхности жидкости. */
const FOAM_BUMPS = [
  { cx: 6, cy: -1, radius: 5 },
  { cx: 19, cy: -3, radius: 6 },
  { cx: 33, cy: -1.5, radius: 5 },
  { cx: 47, cy: -4, radius: 6.5 },
  { cx: 61, cy: -2, radius: 5.5 },
  { cx: 75, cy: -4, radius: 6 },
  { cx: 89, cy: -1.5, radius: 5 },
];

/** Нижняя кромка пены: кружки свисают в пиво и делают край неровным. */
const FOAM_DRIPS = [
  { cx: 14, cy: 5, radius: 2.5 },
  { cx: 30, cy: 4.5, radius: 2 },
  { cx: 52, cy: 5.5, radius: 3 },
  { cx: 68, cy: 4.5, radius: 2.2 },
  { cx: 84, cy: 5, radius: 2.6 },
];

interface LayerGeometry {
  id: string;
  targetY: number;
  targetHeight: number;
  color: string;
}

/**
 * Раскладывает слои снизу вверх: первый чекин у дна, последний — сверху.
 * Координаты считаются от дна бокала (0..GLASS_INNER_HEIGHT).
 * Чистая функция, чтобы геометрия не зависела от мутаций в теле рендера.
 */
function buildLayerGeometry(layers: LiquidLayer[]): LayerGeometry[] {
  const geometry: LayerGeometry[] = [];
  let currentY = GLASS_INNER_HEIGHT;

  layers.forEach((layer, index) => {
    const layerHeight = GLASS_INNER_HEIGHT * layer.heightRatio;
    currentY -= layerHeight;
    // Перекрытие только между слоями, не для первого
    const overlap = index > 0 ? OVERLAP_PX : 0;
    geometry.push({
      id: layer.id,
      targetY: currentY - overlap,
      targetHeight: layerHeight + overlap,
      color: getBeerAccent(layer.beerType),
    });
  });

  return geometry;
}

interface LiquidRectProps {
  targetY: number;
  targetHeight: number;
  color: string;
  /** Высота жидкости от дна бокала в единицах viewBox. */
  fillLevel: SharedValue<number>;
}

/**
 * Слой жидкости. Собственной анимации у слоя нет: он просто обрезается
 * по общему уровню жидкости. Поэтому слои не «проявляются» по отдельности
 * посреди бокала — столб поднимается снизу как единое целое.
 */
function LiquidRect({
  targetY,
  targetHeight,
  color,
  fillLevel,
}: LiquidRectProps) {
  const animatedProps = useAnimatedProps(() => {
    // Координаты слоя считаются от дна, а viewBox бокала начинается выше
    const layerTop = targetY + GLASS_TOP;
    const layerBottom = layerTop + targetHeight;
    const topEdge = GLASS_TOP + GLASS_INNER_HEIGHT - fillLevel.value;
    const visibleTop = Math.max(layerTop, topEdge);

    return {
      y: visibleTop,
      height: Math.max(0, layerBottom - visibleTop),
    };
  });

  return (
    <AnimatedRect
      x={0}
      y={targetY + GLASS_TOP}
      width={VIEWBOX_WIDTH}
      height={targetHeight}
      fill={color}
      animatedProps={animatedProps}
    />
  );
}

/**
 * Пена следует за уровнем жидкости: группа целиком сдвигается к поверхности.
 * Так пена не отстаёт от слоёв при наливании и выветривании.
 */
function Foam({ fillLevel }: { fillLevel: SharedValue<number> }) {
  const animatedProps = useAnimatedProps(() => ({
    transform: `translate(0, ${GLASS_TOP + GLASS_INNER_HEIGHT - fillLevel.value})`,
    opacity: fillLevel.value > 0.5 ? 1 : 0,
  }));

  return (
    <AnimatedG animatedProps={animatedProps}>
      <Rect
        x={0}
        y={-2}
        width={VIEWBOX_WIDTH}
        height={FOAM_HEIGHT}
        rx={3}
        fill={FOAM_COLOR}
      />
      {FOAM_DRIPS.map((drip) => (
        <Circle
          key={`drip-${drip.cx}`}
          cx={drip.cx}
          cy={drip.cy}
          r={drip.radius}
          fill={FOAM_COLOR}
        />
      ))}
      {FOAM_BUMPS.map((bump) => (
        <Circle
          key={`${bump.cx}-${bump.cy}`}
          cx={bump.cx}
          cy={bump.cy}
          r={bump.radius}
          fill={FOAM_COLOR}
        />
      ))}
    </AnimatedG>
  );
}

interface BubbleProps {
  cx: number;
  radius: number;
  /** Сдвиг по фазе, чтобы пузырьки всплывали вразнобой. */
  phase: number;
  fillLevel: SharedValue<number>;
  progress: SharedValue<number>;
}

/** Пузырёк поднимается от дна к поверхности и гаснет у кромки пены. */
function Bubble({ cx, radius, phase, fillLevel, progress }: BubbleProps) {
  const animatedProps = useAnimatedProps(() => {
    const surface = GLASS_TOP + GLASS_INNER_HEIGHT - fillLevel.value;
    const floor = GLASS_TOP + GLASS_INNER_HEIGHT - 8;
    const travel = Math.max(0, floor - surface - 10);
    const t = (progress.value + phase) % 1;
    const fade = t > 0.8 ? Math.max(0, (1 - t) / 0.2) : 1;

    return {
      cy: floor - travel * t,
      opacity: fillLevel.value > 10 ? 0.6 * fade : 0,
    };
  });

  return (
    <AnimatedCircle
      cx={cx}
      r={radius}
      fill="#FFFFFF"
      animatedProps={animatedProps}
    />
  );
}

interface Props {
  layers: LiquidLayer[];
  size?: number;
  accessibilityLabel?: string;
  backgroundColor?: string;
  glassId?: GlassId;
  /** Сообщает родителю, что бокал начал или закончил наполняться. */
  onPourStateChange?: (pouring: boolean) => void;
}

export default function BeerGlass({
  layers,
  size = 130,
  accessibilityLabel,
  backgroundColor = colors.bg,
  glassId = "pint",
  onPourStateChange,
}: Props) {
  const shape = getGlassShape(glassId);
  const outsideGlass = `M 0 0 H ${VIEWBOX_WIDTH} V ${VIEWBOX_HEIGHT} H 0 Z ${shape.outline}`;
  const [isFocused, setIsFocused] = useState(false);
  const fillLevel = useSharedValue(0);
  const bubbleProgress = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const isFirstFill = useRef(true);
  /** Предыдущий целевой уровень: наливаем только когда он растёт. */
  const previousFillRef = useRef(0);
  // Колбэк храним в ref: родитель может передать новую функцию на каждом
  // рендере, но это не должно перезапускать анимацию наполнения.
  const onPourStateChangeRef = useRef(onPourStateChange);
  const height = size * (VIEWBOX_HEIGHT / VIEWBOX_WIDTH);

  useEffect(() => {
    onPourStateChangeRef.current = onPourStateChange;
  }, [onPourStateChange]);

  // На экране скинов одновременно живёт несколько бокалов, и у выбранного
  // id клипа совпадал бы с бокалом на главном экране. Повторяющийся id ломает
  // клип на нативной стороне, поэтому делаем его уникальным для инстанса.
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clipId = `glassClip-${glassId}-${instanceId}`;

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, []),
  );

  const layerData = buildLayerGeometry(layers);
  // Уровень жидкости — верхняя кромка самого верхнего слоя
  const targetFill = layerData.length
    ? GLASS_INNER_HEIGHT - layerData[layerData.length - 1].targetY
    : 0;

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(bubbleProgress);
      bubbleProgress.value = 0.45;
      return;
    }

    bubbleProgress.value = withRepeat(
      withTiming(1, { duration: BUBBLE_RISE_MS, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(bubbleProgress);
  }, [bubbleProgress, reducedMotion]);

  useEffect(() => {
    if (!isFocused) {
      cancelAnimation(fillLevel);
      fillLevel.value = 0;
      // При возврате на экран наливаем заново, как при первом показе
      isFirstFill.current = true;
      previousFillRef.current = 0;
      onPourStateChangeRef.current?.(false);
      return;
    }

    const duration = isFirstFill.current
      ? POUR_DURATION_MS
      : LEVEL_DURATION_MS;
    const config = isFirstFill.current
      ? { duration: POUR_DURATION_MS, easing: Easing.out(Easing.cubic) }
      : { duration: LEVEL_DURATION_MS, easing: Easing.inOut(Easing.quad) };

    isFirstFill.current = false;
    fillLevel.value = withTiming(targetFill, config);

    // Выветривание опускает уровень каждые несколько секунд: это не наливание,
    // поэтому кот реагирует только на заметный подъём.
    const isPouring = targetFill > previousFillRef.current + 0.5;
    previousFillRef.current = targetFill;

    if (!isPouring) {
      onPourStateChangeRef.current?.(false);
      return;
    }

    onPourStateChangeRef.current?.(true);
    const timer = setTimeout(
      () => onPourStateChangeRef.current?.(false),
      duration,
    );
    return () => clearTimeout(timer);
  }, [fillLevel, isFocused, targetFill]);

  return (
    <View
      style={{ width: size, height }}
      accessible={!!accessibilityLabel}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Svg
        width={size}
        height={height}
        viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
      >
        <Defs>
          {/* Клип по внешнему контуру: жидкость уходит под обводку бокала,
              поэтому между ней и стенкой не остаётся светлой щели */}
          <ClipPath id={clipId}>
            <Path d={shape.outline} />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#${clipId})`}>
          {layerData.map((data) => (
            <LiquidRect
              key={data.id}
              targetY={data.targetY}
              targetHeight={data.targetHeight}
              color={data.color}
              fillLevel={fillLevel}
            />
          ))}
          {BUBBLES.map((bubble) => (
            <Bubble
              key={bubble.cx}
              cx={bubble.cx}
              radius={bubble.radius}
              phase={bubble.phase}
              fillLevel={fillLevel}
              progress={bubbleProgress}
            />
          ))}
          <Foam fillLevel={fillLevel} />
        </G>
        <Path d={outsideGlass} fill={backgroundColor} fillRule="evenodd" />
        <Path
          d={shape.outline}
          fill="none"
          stroke={colors.textPrimary}
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {shape.handlePath && (
          <Path
            d={shape.handlePath}
            fill="none"
            stroke={colors.textPrimary}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        <Path
          d={shape.highlightPath}
          fill="none"
          stroke={colors.surface}
          strokeWidth="2"
          opacity="0.4"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}
