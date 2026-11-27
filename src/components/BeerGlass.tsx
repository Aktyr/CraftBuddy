import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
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
/** Длительность анимации налива нового слоя. */
const POUR_DURATION_MS = 600;
/** Пауза между наливом соседних слоёв при первом появлении. */
const POUR_STAGGER_MS = 80;
/** Максимальная суммарная задержка налива, чтобы каскад не растягивался. */
const POUR_MAX_STAGGER_MS = 640;
/** Длительность плавного изменения уровня уже налитого слоя. */
const LEVEL_DURATION_MS = 900;
const OVERLAP_PX = 3;
const AnimatedRect = Animated.createAnimatedComponent(Rect);

interface LayerGeometry {
  id: string;
  targetY: number;
  targetHeight: number;
  color: string;
  delay: number;
}

/**
 * Раскладывает слои снизу вверх: первый чекин у дна, последний — сверху.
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
      delay: Math.min(index * POUR_STAGGER_MS, POUR_MAX_STAGGER_MS),
    });
  });

  return geometry;
}

interface AnimatedLayerProps {
  targetY: number;
  targetHeight: number;
  color: string;
  /** Задержка налива при монтировании слоя. */
  delay: number;
  isFocused: boolean;
}

/**
 * Слой жидкости внутри бокала.
 *
 * Анимация налива выполняется ровно один раз — при монтировании слоя.
 * Дальнейшие изменения высоты (алкоголь выветривается) проигрываются как плавное
 * изменение уровня, без повторного «долива». Слой монтируется и размонтируется
 * по стабильному id чекина, поэтому тики времени не перезапускают налив.
 */
function AnimatedLayer({
  targetY,
  targetHeight,
  color,
  delay,
  isFocused,
}: AnimatedLayerProps) {
  const animatedHeight = useSharedValue(0);
  const animatedY = useSharedValue(targetY + targetHeight);
  const isFirstAppearance = useRef(true);

  useEffect(() => {
    const emptyY = targetY + targetHeight;

    if (!isFocused) {
      cancelAnimation(animatedHeight);
      cancelAnimation(animatedY);
      animatedHeight.value = 0;
      animatedY.value = emptyY;
      // При возврате на экран наливаем заново, как при первом показе
      isFirstAppearance.current = true;
      return;
    }

    if (isFirstAppearance.current) {
      isFirstAppearance.current = false;
      animatedHeight.value = 0;
      animatedY.value = emptyY;
      const timer = setTimeout(() => {
        const config = {
          duration: POUR_DURATION_MS,
          easing: Easing.out(Easing.cubic),
        };
        animatedHeight.value = withTiming(targetHeight, config);
        animatedY.value = withTiming(targetY, config);
      }, delay);
      return () => clearTimeout(timer);
    }

    const config = {
      duration: LEVEL_DURATION_MS,
      easing: Easing.inOut(Easing.quad),
    };
    animatedHeight.value = withTiming(targetHeight, config);
    animatedY.value = withTiming(targetY, config);
  }, [
    animatedHeight,
    animatedY,
    delay,
    isFocused,
    targetHeight,
    targetY,
  ]);

  const animatedProps = useAnimatedProps(() => ({
    y: animatedY.value,
    height: Math.max(0, animatedHeight.value),
  }));

  return (
    <AnimatedRect
      x={0}
      y={targetY + targetHeight}
      width={VIEWBOX_WIDTH}
      height={0}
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
  const unit = size / VIEWBOX_WIDTH;
  // Размеры для RN-вёрстки в px; координаты слоёв внутри SVG остаются в единицах viewBox
  const windowPxHeight = GLASS_INNER_HEIGHT * unit;
  const height = size * (VIEWBOX_HEIGHT / VIEWBOX_WIDTH);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, []),
  );

  const layerData = buildLayerGeometry(layers);

  return (
    <View
      style={{ width: size, height }}
      accessible={!!accessibilityLabel}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <View
        style={[
          styles.liquidWindow,
          { top: GLASS_TOP * unit, height: windowPxHeight },
        ]}
      >
        <Svg
          width={size}
          height={windowPxHeight}
          viewBox={`0 0 ${VIEWBOX_WIDTH} ${GLASS_INNER_HEIGHT}`}
        >
          <Defs>
            <ClipPath id={`glassClip-${glassId}`}>
              <Path d={shape.innerOutline} />
            </ClipPath>
          </Defs>
          <G clipPath={`url(#glassClip-${glassId})`}>
            {layerData.map((data) => (
              <AnimatedLayer
                key={data.id}
                targetY={data.targetY}
                targetHeight={data.targetHeight}
                color={data.color}
                delay={data.delay}
                isFocused={isFocused}
              />
            ))}
          </G>
        </Svg>
      </View>
      <View style={styles.overlay}>
        <Svg
          width={size}
          height={height}
          viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
        >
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
    </View>
  );
}

const styles = StyleSheet.create({
  liquidWindow: {
    position: "absolute",
    left: 0,
    right: 0,
    overflow: "hidden",
  },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: "none",
  },
});
