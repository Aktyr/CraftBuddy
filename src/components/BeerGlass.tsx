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
/** Сверху оставляем место, чтобы пена могла подняться над краем бокала. */
const VIEWBOX_TOP = -16;
const VIEWBOX_HEIGHT = 156;
const GLASS_TOP = 10;
const GLASS_BOTTOM = 130;
const GLASS_INNER_HEIGHT = GLASS_BOTTOM - GLASS_TOP;
/** Подъём жидкости при первом показе бокала. */
const POUR_DURATION_MS = 600;
/** Плавное изменение уровня: выветривание и новые чекины. */
const LEVEL_DURATION_MS = 900;
const OVERLAP_PX = 4;
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Пена на поверхности пива. */
const FOAM_COLOR = "#FFFFFF";
/** Тёплая обводка отделяет белую пену от светлого фона приложения. */
const FOAM_EDGE_COLOR = "#BF7A1E";
/** Высота полосы пены в единицах viewBox: на маленьком бокале пена должна читаться. */
const FOAM_HEIGHT = 13;
/** Полный подъём пузырька от дна до поверхности. */
const BUBBLE_RISE_MS = 2600;

/** Пузырьки в пиве: phase разводит их по времени и высоте, speed задаёт разную скорость подъёма. */
const BUBBLES = [
  { cx: 42, radius: 2.1, phase: 0, speed: 1 },
  { cx: 52, radius: 1.4, phase: 0.16, speed: 2 },
  { cx: 58, radius: 2.5, phase: 0.33, speed: 1 },
  { cx: 46, radius: 1.2, phase: 0.49, speed: 3 },
  { cx: 55, radius: 1.8, phase: 0.66, speed: 1 },
  { cx: 49, radius: 1.5, phase: 0.82, speed: 2 },
];

/**
 * Силуэт пены: волнистая верхняя кромка, полоса и свисающие капли.
 * Волны заданы относительными командами, поэтому высоту полосы можно менять
 * без пересборки пути: в кадре анимируется только `d`.
 */
const FOAM_WAVES = 9;
const FOAM_WAVE_STEP = VIEWBOX_WIDTH / FOAM_WAVES;
const FOAM_WAVE_HALF = FOAM_WAVE_STEP / 2;
const FOAM_TOP_WAVES = Array.from(
  { length: FOAM_WAVES },
  () => `q ${FOAM_WAVE_HALF} -5 ${FOAM_WAVE_STEP} 0`,
).join(" ");
const FOAM_BOTTOM_WAVES = Array.from(
  { length: FOAM_WAVES },
  () => `q -${FOAM_WAVE_HALF} 4 -${FOAM_WAVE_STEP} 0`,
).join(" ");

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
      // Обводка тем же цветом закрывает волосяной зазор на стыке слоёв,
      // который появляется из-за сглаживания соседних SVG-прямоугольников.
      stroke={color}
      strokeWidth={1}
      animatedProps={animatedProps}
    />
  );
}

/**
 * Пена у поверхности пива для неполного бокала.
 *
 * Путь пены собирается из `M 0 <top>` и статичного силуэта: так двигается один
 * SVG-атрибут `d`, а не `transform` группы. Анимированный `transform` на
 * `<g>` в react-native-svg не обновляется в вебе, из-за чего пена оставалась
 * за краем бокала и была не видна.
 */
function Foam({ fillLevel }: { fillLevel: SharedValue<number> }) {
  // Заливка и обводка — разные пути. Обводка по нижней кромке рисовала
  // тёмную линию поверх пива, поэтому контуром обводим только верхнюю кромку.
  const fillProps = useAnimatedProps(() => {
    const surface = GLASS_TOP + GLASS_INNER_HEIGHT - fillLevel.value;
    // Низ пены заходит на две единицы в пиво: между пеной и жидкостью
    // не должно быть светлой щели.
    const top = surface - FOAM_HEIGHT;
    const height = FOAM_HEIGHT + 2;

    return {
      d: `M 0 ${top} ${FOAM_TOP_WAVES} v ${height} ${FOAM_BOTTOM_WAVES} z`,
      opacity: fillLevel.value > 1 ? 1 : 0,
    };
  });
  const edgeProps = useAnimatedProps(() => {
    const surface = GLASS_TOP + GLASS_INNER_HEIGHT - fillLevel.value;
    const top = surface - FOAM_HEIGHT;

    return {
      d: `M 0 ${top} ${FOAM_TOP_WAVES}`,
      opacity: fillLevel.value > 1 ? 1 : 0,
    };
  });

  return (
    <>
      <AnimatedPath
        d={`M 0 ${GLASS_TOP - FOAM_HEIGHT} ${FOAM_TOP_WAVES} v ${
          FOAM_HEIGHT + 2
        } ${FOAM_BOTTOM_WAVES} z`}
        fill={FOAM_COLOR}
        animatedProps={fillProps}
      />
      <AnimatedPath
        d={`M 0 ${GLASS_TOP - FOAM_HEIGHT} ${FOAM_TOP_WAVES}`}
        fill="none"
        stroke={FOAM_EDGE_COLOR}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        animatedProps={edgeProps}
      />
    </>
  );
}

interface FoamHeadProps {
  fillLevel: SharedValue<number>;
  /** Левый и правый край горлышка. */
  left: number;
  right: number;
}

/**
 * Шапка пены над горлышком полного бокала.
 *
 * У пены собственный силуэт, а не обрезка прямоугольником: только так её
 * боковые контуры остаются видимыми. Шапка шире горлышка и нависает над
 * краем; верхняя кромка волнистая, нижняя свисает каплями в пиво.
 */
function FoamHead({ fillLevel, left, right }: FoamHeadProps) {
  const width = right - left;
  const mid = (left + right) / 2;
  // Верхняя кромка шапки: четыре мягких бугра.
  const topWaveWidth = width * 0.8;
  const topStep = topWaveWidth / 4;
  const topWaves = Array.from(
    { length: 4 },
    () => `q ${topStep / 2} -5 ${topStep} 0`,
  ).join(" ");
  // Нижняя кромка: капли, свисающие в пиво.
  const bottomStep = width / 4;
  const bottomWaves = Array.from(
    { length: 4 },
    () => `q -${bottomStep / 2} 4 -${bottomStep} 0`,
  ).join(" ");

  const fillProps = useAnimatedProps(() => {
    const surface = GLASS_TOP + GLASS_INNER_HEIGHT - fillLevel.value;
    const fullness = Math.min(1, fillLevel.value / GLASS_INNER_HEIGHT);
    const crown = 8 * Math.max(0, (fullness - 0.6) / 0.4);
    const top = surface - FOAM_HEIGHT - crown;
    const bottom = surface + 2;
    // Шапка нависает над горлышком тем сильнее, чем полнее бокал.
    const over = 5 * (crown / 8);
    const headLeft = left - over;
    const headRight = right + over;
    const topLeft = mid - topWaveWidth / 2;

    return {
      d:
        `M ${left} ${bottom} L ${left} ${surface} ` +
        `C ${headLeft} ${surface - 4}, ${headLeft} ${top + 8}, ${topLeft} ${top + 2} ` +
        `${topWaves} ` +
        `C ${headRight} ${top + 8}, ${headRight} ${surface - 4}, ${right} ${surface} ` +
        `L ${right} ${bottom} ${bottomWaves} z`,
      // Шапка проявляется, когда поверхность подходит к горлышку: при
      // неполном бокале её силуэт не должен висеть внутри стекла.
      opacity: Math.max(0, Math.min(1, (GLASS_TOP + 8 - surface) / 8)),
    };
  });
  // Внешний контур без нижней кромки: тёмная обводка по линии пива
  // выглядела как лишняя полоса под пеной.
  const edgeProps = useAnimatedProps(() => {
    const surface = GLASS_TOP + GLASS_INNER_HEIGHT - fillLevel.value;
    const fullness = Math.min(1, fillLevel.value / GLASS_INNER_HEIGHT);
    const crown = 8 * Math.max(0, (fullness - 0.6) / 0.4);
    const top = surface - FOAM_HEIGHT - crown;
    const over = 5 * (crown / 8);
    const headLeft = left - over;
    const headRight = right + over;
    const topLeft = mid - topWaveWidth / 2;

    return {
      d:
        `M ${left} ${surface} ` +
        `C ${headLeft} ${surface - 4}, ${headLeft} ${top + 8}, ${topLeft} ${top + 2} ` +
        `${topWaves} ` +
        `C ${headRight} ${top + 8}, ${headRight} ${surface - 4}, ${right} ${surface}`,
      opacity: Math.max(0, Math.min(1, (GLASS_TOP + 8 - surface) / 8)),
    };
  });

  return (
    <>
      <AnimatedPath
        d={`M ${left} ${GLASS_TOP + 2} L ${left} ${GLASS_TOP} C ${left} ${
          GLASS_TOP - 4
        }, ${left} ${GLASS_TOP - 5}, ${mid} ${GLASS_TOP - 5} C ${right} ${
          GLASS_TOP - 5
        }, ${right} ${GLASS_TOP - 4}, ${right} ${GLASS_TOP} L ${right} ${
          GLASS_TOP + 2
        } z`}
        fill={FOAM_COLOR}
        opacity={0}
        animatedProps={fillProps}
      />
      <AnimatedPath
        d={`M ${left} ${GLASS_TOP} C ${left} ${GLASS_TOP - 4}, ${left} ${
          GLASS_TOP - 5
        }, ${mid} ${GLASS_TOP - 5} C ${right} ${GLASS_TOP - 5}, ${right} ${
          GLASS_TOP - 4
        }, ${right} ${GLASS_TOP}`}
        fill="none"
        stroke={FOAM_EDGE_COLOR}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0}
        animatedProps={edgeProps}
      />
    </>
  );
}

interface BubbleProps {
  cx: number;
  radius: number;
  /** Сдвиг по фазе, чтобы пузырьки всплывали вразнобой. */
  phase: number;
  /** Целое число: за один оборот прогресса пузырёк проходит столько циклов. */
  speed: number;
  fillLevel: SharedValue<number>;
  progress: SharedValue<number>;
}

/** Пузырёк поднимается от дна к поверхности и гаснет у кромки пены. */
function Bubble({ cx, radius, phase, speed, fillLevel, progress }: BubbleProps) {
  const animatedProps = useAnimatedProps(() => {
    const surface = GLASS_TOP + GLASS_INNER_HEIGHT - fillLevel.value;
    const floor = GLASS_TOP + GLASS_INNER_HEIGHT - 6;
    // Доводим пузырёк до самой пены: раньше он останавливался за 10 единиц
    // до поверхности и выглядел «застрявшим» у верха.
    const ceiling = surface + 1;
    const travel = Math.max(0, floor - ceiling);
    // Умножение на целое число сохраняет бесшовность: при переходе прогресса
    // из 1 в 0 модуль даёт то же значение, поэтому пузырьки не «прыгают».
    const t = (progress.value * speed + phase) % 1;
    // Мягко появляется у дна и плавно гаснет в верхней четверти подъёма.
    const fadeIn = Math.min(1, t / 0.12);
    const fadeOut = t > 0.75 ? Math.max(0, (1 - t) / 0.25) : 1;
    // Лёгкое покачивание по горизонтали: подъём выглядит живым, а не рельсовым.
    const sway = Math.sin(t * Math.PI * 2) * 0.7;

    return {
      cx: cx + sway,
      cy: floor - travel * t,
      opacity: fillLevel.value > 12 ? 0.55 * Math.min(fadeIn, fadeOut) : 0,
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
  glassId?: GlassId;
  /** Сообщает родителю, что бокал начал или закончил наполняться. */
  onPourStateChange?: (pouring: boolean) => void;
}

export default function BeerGlass({
  layers,
  size = 130,
  accessibilityLabel,
  glassId = "pint",
  onPourStateChange,
}: Props) {
  const shape = getGlassShape(glassId);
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
  // Уровень жидкости — верхняя кромка самого верхнего слоя. Перекрытие
  // слоёв не должно поднимать жидкость выше горлышка.
  const targetFill = layerData.length
    ? Math.min(
        GLASS_INNER_HEIGHT,
        GLASS_INNER_HEIGHT - layerData[layerData.length - 1].targetY,
      )
    : 0;

  // Цикл пузырьков не привязан к фокусу: при возврате на экран он продолжается
  // с той же точки, а не начинается заново. Фазы и скорости разводят пузырьки,
  // поэтому переход прогресса из 1 в 0 незаметен.
  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(bubbleProgress);
      bubbleProgress.value = 0.35;
      return;
    }

    bubbleProgress.value = 0;
    bubbleProgress.value = withRepeat(
      withTiming(1, { duration: BUBBLE_RISE_MS, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(bubbleProgress);
  }, [bubbleProgress, reducedMotion]);

  useEffect(() => {
    if (!isFocused) {
      // Пока экран скрыт, сразу доводим уровень до цели: при возврате бокал
      // уже полный, без повторного наливания и «прыжка» пузырьков. Первый
      // показ не трогаем — иначе не будет анимации наполнения.
      cancelAnimation(fillLevel);
      if (!isFirstFill.current) {
        fillLevel.value = targetFill;
        previousFillRef.current = targetFill;
      }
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
        viewBox={`0 ${VIEWBOX_TOP} ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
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
              speed={bubble.speed}
              fillLevel={fillLevel}
              progress={bubbleProgress}
            />
          ))}
          <Foam fillLevel={fillLevel} />
        </G>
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
        {/* Шапка рисуется поверх фона и обводки: у полного бокала она
            поднимается над горлышком. Собственный силуэт (а не клип) нужен,
            чтобы её боковые контуры не пропадали. */}
        <FoamHead
          fillLevel={fillLevel}
          left={shape.mouth.left}
          right={shape.mouth.right}
        />
      </Svg>
    </View>
  );
}
