import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { ClipPath, Defs, G, Path, Rect } from "react-native-svg";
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

interface Props {
  layers: LiquidLayer[];
  size?: number;
  accessibilityLabel?: string;
  backgroundColor?: string;
  glassId?: GlassId;
}

export default function BeerGlass({
  layers,
  size = 130,
  accessibilityLabel,
  backgroundColor = colors.bg,
  glassId = "pint",
}: Props) {
  const shape = getGlassShape(glassId);
  const outsideGlass = `M 0 0 H ${VIEWBOX_WIDTH} V ${VIEWBOX_HEIGHT} H 0 Z ${shape.outline}`;
  const [isFocused, setIsFocused] = useState(false);
  const fillLevel = useSharedValue(0);
  const isFirstFill = useRef(true);
  const height = size * (VIEWBOX_HEIGHT / VIEWBOX_WIDTH);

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
    if (!isFocused) {
      cancelAnimation(fillLevel);
      fillLevel.value = 0;
      // При возврате на экран наливаем заново, как при первом показе
      isFirstFill.current = true;
      return;
    }

    const config = isFirstFill.current
      ? { duration: POUR_DURATION_MS, easing: Easing.out(Easing.cubic) }
      : { duration: LEVEL_DURATION_MS, easing: Easing.inOut(Easing.quad) };

    isFirstFill.current = false;
    fillLevel.value = withTiming(targetFill, config);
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
