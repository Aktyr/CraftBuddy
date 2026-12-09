import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useId, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { ClipPath, Defs, Ellipse, G, Path } from "react-native-svg";
import {
  COMPANION_PATTERNS,
  COMPANION_SKINS,
  CompanionSkin,
  getCompanionExpression,
} from "../lib/companionVisual";
import { CompanionState } from "../types";

/** SVG-группа, у которой можно анимировать матрицу из Reanimated. */
const AnimatedG = Animated.createAnimatedComponent(G);

/**
 * Кадр с запасом под анимацию: голова наклоняется и уши выходят за прежние
 * границы рисунка. Без запаса SVG обрезал верх и правый край во время наливания.
 */
const VIEWBOX = { x: -50, y: -45, width: 670, height: 841 };
/** Матрица SVG `matrix(a b c d e f)` из шести чисел. */
type SvgMatrix = [number, number, number, number, number, number];

/**
 * Матрица поворота вокруг точки (cx, cy) в формате SVG `matrix(a b c d e f)`.
 *
 * Reanimated на нативе умеет разбирать только `rotate(angle)` без центра,
 * поэтому центр поворота закладываем в матрицу сами.
 */
function rotateMatrix(angleDeg: number, cx: number, cy: number): SvgMatrix {
  "worklet";
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [
    cos,
    sin,
    -sin,
    cos,
    cx - cx * cos + cy * sin,
    cy - cx * sin - cy * cos,
  ];
}

/**
 * На нативе Reanimated пишет анимированные пропсы прямо в `RNSVGGroup`,
 * где матрица называется `matrix`. На вебе тот же массив чисел принимает
 * `transform` и превращает его в CSS `matrix(...)`.
 */
const IS_WEB = Platform.OS === "web";

function svgMatrixProps(matrix: SvgMatrix): {
  transform?: SvgMatrix;
  matrix?: SvgMatrix;
} {
  "worklet";
  return IS_WEB ? { transform: matrix } : { matrix };
}

const RATIO = VIEWBOX.height / VIEWBOX.width;

/**
 * Лапы, руки и ноги в исходнике — одна и та же дуга с разными матрицами.
 * Держим путь отдельно, чтобы не дублировать километровый `d`.
 */
const LIMB = `m 651.96848,1275.5905 c 0,38.1002 -4.51007,72.6891 -11.84771,98.1584 -8.14713,28.2791 -53.19683,28.2791 -61.34396,0 -7.33763,-25.4693 -11.8477,-60.0582 -11.8477,-98.1584 0,-78.2766 19.03671,-141.7323 42.51968,-141.7323 23.48297,0 42.51969,63.4557 42.51969,141.7323 z`;
const LIMB_PAW = `m 846.64889,1405.7396 c -2.3e-4,19.0989 -56.6927,19.0989 -56.69292,0 0,0 0,0 0,0 56.69292,0 56.69292,0 56.69292,0 z`;

const TORSO = `m 962.90068,653.01673 c -11.11487,17.18808 -31.03967,26.07611 -49.32408,31.59891 -31.52469,9.52204 -66.41009,10.27445 -97.94377,0.78999 -18.3543,-5.52046 -38.10906,-15.04705 -49.148,-32.3889 -18.69028,-29.36213 -20.19103,-69.99872 -19.20117,-106.0538 0.983,-35.80437 2.6024,-78.0467 24.809,-103.80231 22.40485,-25.98553 60.27527,-31.57184 92.51205,-31.59889 32.396,-0.027 70.3147,5.68282 93.01125,31.59889 21.74562,24.83016 24.23458,65.67033 25.36668,100.44495 1.21152,37.20973 -0.58781,79.26543 -20.08196,109.41116 z`;
const STOMACH = `m 923.80636,591.23762 c -6.66887,11.45866 -18.62376,17.38401 -29.59445,21.0659 -18.9148,6.34799 -39.84605,6.84965 -58.76625,0.52668 -11.01255,-3.68031 -22.86545,-10.03138 -29.4888,-21.59258 -11.21415,-19.57476 -12.11463,-46.66584 -11.52069,-70.70258 0.5898,-23.86953 1.5614,-52.03111 14.88536,-69.20152 13.44293,-17.3237 36.1652,-21.0479 55.50727,-21.06595 19.4376,-0.0181 42.18884,3.78852 55.80676,21.06595 13.04736,16.55347 14.54073,43.78025 15.22,66.9633 0.72689,24.80653 -0.35271,52.84361 -12.0492,72.9408 z`;
const HEAD = `m 4313.0562,1224.9693 c -2.1211,0.3329 -4.2962,0.2406 -6.3887,0.7965 -0.4533,0.302 -0.8084,0.7411 -1.1696,1.1565 -9.3848,10.7705 -15.2437,24.5341 -19.2228,38.5548 -4.6129,16.7736 -6.528,34.3431 -6.3629,51.8203 0.2693,25.4159 4.9998,50.7668 13.7949,74.3327 0.3072,0.6179 0.082,1.2769 -0.18,1.8569 -12.0065,27.8014 -19.118,57.9266 -22.0288,88.4084 -7.5484,58.7044 -0.3332,115.4431 42.1263,157.5859 16.9141,16.4269 38.0908,26.1708 59.1448,35.1531 12.4045,5.292 25.6028,8.9794 38.9366,10.7669 74.3363,9.9645 150.6375,9.5147 224.9314,-0.7753 13.2165,-1.8306 26.3366,-5.4012 38.5972,-10.7504 20.2657,-8.8418 40.5121,-18.6986 56.6434,-34.7787 38.4571,-41.1803 42.1526,-108.2966 39.8779,-162.3325 -3.6905,-27.4343 -11.3408,-54.2475 -22.6593,-79.1211 -0.818,-1.2837 0.238,-2.6289 0.6277,-3.8611 11.0239,-28.3745 15.9572,-59.5055 14.3436,-90.2311 -0.9608,-15.833 -3.5165,-31.6523 -8.7159,-46.5311 -3.922,-11.1824 -9.302,-21.9701 -17.038,-30.6227 -0.2949,-0.2747 -0.5677,-0.6387 -0.9609,-0.7176 -2.0196,-0.4874 -4.1024,-0.381 -6.1377,-0.7104 h -6.3191 c -9.2732,0.532 -18.3949,2.9486 -27.028,6.6106 -12.3363,5.2034 -23.7788,12.6275 -34.4663,21.0333 l -26.1878,23.823 v 2e-4 c -0.6531,-0.2918 -1.2936,-0.6078 -1.9182,-0.9544 -28.9813,-15.2703 -60.7077,-24.2972 -92.8434,-26.7786 -14.0324,-1.1019 -28.1347,-0.899 -42.1607,0.1891 -29.1048,2.2788 -57.9816,9.0883 -85.0445,20.9913 -3.3892,1.4349 -6.674,3.1511 -10.0507,4.603 -1.9244,-1.7334 -3.684,-3.6695 -5.5767,-5.4439 -12.8277,-12.3493 -26.7113,-23.5832 -42.034,-32.0539 -10.8209,-5.8865 -22.4374,-10.4202 -34.5486,-11.7072 -1.2235,-0.075 -2.4503,-0.138 -3.6648,-0.3127 z`;
const WHISKERS = `m -137.81667,1127.5887 h 509.73035 v 10.6084 h -509.73035 z m -1.37281,0.1808 492.3617,-131.92794 2.74564,10.24684 -492.36171,131.9279 z m -1.27926,0.5299 441.43943,-254.86521 5.30415,9.18706 -441.43943,254.86515 z m -661.92971,-0.7107 h -509.73035 v 10.6084 h 509.73035 z m 1.37281,0.1808 -492.36166,-131.92794 -2.7457,10.24684 492.36173,131.9279 z m 1.27926,0.5299 -441.43942,-254.86521 -5.3042,9.18706 441.43947,254.86515 z`;
const NOSE = `m 4500.3194,1563.8442 c 6.81,-3.3154 14.3969,-4.4003 21.8157,-4.2115 7.438,-0.2094 15.0123,0.9371 21.8604,4.1977 0.057,0.7037 -0.5232,1.1774 -0.8528,1.7094 -3.8553,5.0659 -8.0752,9.8782 -13.0212,13.7118 -2.4475,1.8431 -5.0693,3.5558 -7.9864,4.3419 -4.3877,-1.2598 -8.1257,-4.2732 -11.5592,-7.3761 -3.2148,-3.0203 -6.1445,-6.3804 -8.8648,-9.9226 -0.4469,-0.7928 -1.4869,-1.4758 -1.3917,-2.4506 z`;
const TONGUE = `m 4520.6199,1624.8735 c 1.0144,-0.083 2.0321,-0.073 3.05,0 3.1132,5.2203 7.4124,9.6446 12.5201,12.5173 0.3931,0.278 1.1699,0.4566 0.9259,1.1567 -0.9228,5.804 -3.5988,11.227 -7.346,15.4694 -1.7344,1.8567 -3.6619,3.6382 -6.0177,4.479 -1.804,0.7141 -3.6523,-0.3774 -5.2091,-1.294 -5.71,-3.9712 -9.67,-10.5748 -11.2171,-17.6761 -0.093,-0.6453 -0.504,-1.6477 0.3394,-1.8845 5.2817,-2.8933 9.7428,-7.3998 12.9545,-12.7678 z`;
const MUZZLE = `m 4301.4586,1612.8365 c 36.6757,-0.048 73.3517,0 110.0276,-0.021 16.068,0.019 32.1389,-0.037 48.21,0.027 1.17,5.9824 3.7064,11.6595 7.422,16.2759 4.4704,5.6802 10.6401,9.7612 17.3361,11.5219 5.374,1.4795 11.03,1.2907 16.4072,-0.064 1.7787,8.5808 6.344,16.5643 12.9864,21.7058 2.8755,2.1419 6.3216,3.8477 9.8948,3.3979 3.9376,-0.6313 7.33,-3.233 10.1424,-6.1505 4.8255,-5.1142 8.0848,-11.8277 9.546,-18.9394 3.6748,0.8067 7.4476,1.4177 11.2015,0.9542 6.3028,-0.5218 12.4314,-3.0991 17.4565,-7.242 6.398,-5.2137 10.846,-13.0186 12.52,-21.4792 52.8835,0 105.7668,-0.02 158.6531,0.015 -3.348,5.5534 -7.4031,10.5784 -11.6039,15.3937 -8.5572,9.5108 -18.4964,17.5114 -29.1903,23.9882 -11.5565,7.0466 -23.9498,12.3597 -36.6061,16.5882 -28.03,9.2122 -57.2839,13.0804 -86.4237,15.1878 -8.8456,0.5561 -17.6943,1.0605 -26.5559,1.2458 -7.4917,0.4153 -15.0057,0.1959 -22.5037,0.484 -4.4387,-0.015 -8.8775,-0.015 -13.316,-0.015 -8.6647,-0.2231 -17.3392,-0.1579 -26.0011,-0.5423 -30.3,-1.0709 -60.6889,-3.6759 -90.374,-10.6263 -13.4808,-3.216 -26.8029,-7.3623 -39.5956,-13.0151 -11.2679,-4.994 -22.1332,-11.1653 -32.0313,-18.8639 -10.6147,-8.227 -20.0786,-18.2631 -27.602,-29.8297 z`;

const EYES = {
  left: { cx: 4409.93, cy: 1495.07 },
  right: { cx: 4634.53, cy: 1495.07 },
  rx: 64,
  ry: 64,
  pupilRx: 45.7,
  pupilRy: 45.7,
};

const MOUTH = { cx: 4520, cy: 1640 };
const SWEAT = `M 4709 1360 C 4720 1382 4726 1394 4726 1404 A 17 17 0 0 1 4692 1404 C 4692 1394 4698 1382 4709 1360 Z`;
const STAR = `M 0 -1 L 0.22 -0.22 L 1 0 L 0.22 0.22 L 0 1 L -0.22 0.22 L -1 0 L -0.22 -0.22 Z`;

/** Румяные щёчки под глазами: мягкие эллипсы, как в аниме. */
const BLUSH = {
  left: { cx: 4362, cy: 1600 },
  right: { cx: 4682, cy: 1600 },
  rx: 34,
  ry: 22,
};

/**
 * Хвост рисуется толстым штрихом: так по нему удобно пускать кольца
 * полосок и тёмный кончик, не вырезая отдельные сегменты.
 */
const TAIL = "M 772 665 C 700 690 660 630 672 565";

/** Внутренняя часть ушей: большие уши без неё выглядят плоскими. */
const EARS = {
  left: { cx: 4346, cy: 1282, rx: 34, ry: 52, rotate: -12 },
  right: { cx: 4694, cy: 1282, rx: 34, ry: 52, rotate: 12 },
};

/**
 * Полоски табби на лбу. Координаты — в системе исходника, как и остальные
 * детали головы; за пределы силуэта их не выпускает clipPath.
 */
const FOREHEAD_STRIPES = [
  "M 4520 1298 C 4514 1330 4512 1358 4516 1384",
  "M 4472 1308 C 4462 1334 4456 1358 4458 1378",
  "M 4568 1308 C 4578 1334 4584 1358 4582 1378",
];

/** Цвет звёзд на повышении уровня. */
const STAR_COLOR = "#F59E0B";

/**
 * Амплитуда и темп движения конечностей для каждого состояния.
 * Углы в градусах: хвост качается вокруг основания, руки — вокруг плеча,
 * голова наклоняется у шеи. Спокойные состояния двигаются медленно,
 * радостные и критическое — быстрее.
 */
const LIMB_MOTION: Record<
  CompanionState,
  { tail: number; arm: number; head: number; duration: number }
> = {
  idle: { tail: 8, arm: 3, head: 1.5, duration: 2400 },
  happy: { tail: 18, arm: 8, head: 3, duration: 900 },
  cheerful: { tail: 24, arm: 12, head: 4, duration: 700 },
  warning: { tail: 5, arm: 3, head: 0, duration: 1600 },
  critical: { tail: 12, arm: 5, head: 0, duration: 900 },
  forecast: { tail: 5, arm: 2, head: 2, duration: 2000 },
  levelUp: { tail: 26, arm: 14, head: 5, duration: 500 },
};

interface Props {
  state: CompanionState;
  /** Ширина кота в точках. Высота считается по пропорции кадра. */
  size?: number;
  skin?: CompanionSkin;
  /** Идёт наливание: кот наклоняется к бокалу и двигается быстрее. */
  pouring?: boolean;
  /** Статичная миниатюра: анимации и мигание выключены. */
  animated?: boolean;
}

function Eye({
  cx,
  cy,
  open,
  shift,
  palette,
}: {
  cx: number;
  cy: number;
  open: number;
  shift: number;
  palette: (typeof COMPANION_SKINS)[CompanionSkin];
}) {
  const safeOpen = Math.max(open, 0.04);

  return (
    <G>
      <Ellipse
        cx={cx}
        cy={cy}
        rx={EYES.rx}
        ry={EYES.ry * safeOpen}
        fill={palette.eye}
      />
      <Ellipse
        cx={cx + shift}
        cy={cy}
        rx={EYES.pupilRx}
        ry={EYES.pupilRy * safeOpen}
        fill={palette.pupil}
      />
      {safeOpen > 0.6 && (
        <Ellipse
          cx={cx - 18}
          cy={cy - 18}
          rx={11}
          ry={11}
          fill="#FFFFFF"
          opacity={0.55}
        />
      )}
    </G>
  );
}

function Star({
  x,
  y,
  size,
  color,
}: {
  x: number;
  y: number;
  size: number;
  color: string;
}) {
  return (
    <G transform={`translate(${x},${y}) scale(${size})`}>
      <Path d={STAR} fill={color} />
    </G>
  );
}

export default function CompanionCat({
  state,
  size = 124,
  skin = "classic",
  pouring = false,
  animated = true,
}: Props) {
  const palette = COMPANION_SKINS[skin];
  const pattern = COMPANION_PATTERNS[skin];
  // Один и тот же кот может быть отрисован несколько раз на экране скинов,
  // поэтому id клипа должен быть уникальным для инстанса.
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const headClipId = `catHead-${instanceId}`;
  const expression = getCompanionExpression(state);
  const reducedMotion = useReducedMotion();
  // Экран остаётся смонтированным в стеке/дровере, поэтому на блюре
  // анимации нужно останавливать: иначе кот продолжает грузить UI-поток
  // и переходы по другим экранам начинают тормозить.
  const [isFocused, setIsFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, []),
  );
  const [blink, setBlink] = useState(false);

  const bob = useSharedValue(0);
  const tilt = useSharedValue(0);
  const scale = useSharedValue(1);
  const tailSwing = useSharedValue(0);
  const armSwing = useSharedValue(0);
  const headTilt = useSharedValue(0);
  // Румянец при подвыпившем состоянии мягко «дышит», а не висит статично.
  const blushPulse = useSharedValue(1);

  useEffect(() => {
    cancelAnimation(bob);
    cancelAnimation(tilt);
    cancelAnimation(scale);
    cancelAnimation(tailSwing);
    cancelAnimation(armSwing);
    cancelAnimation(headTilt);
    cancelAnimation(blushPulse);

    if (!animated || !isFocused || reducedMotion) {
      bob.value = 0;
      tilt.value = 0;
      scale.value = 1;
      tailSwing.value = 0;
      armSwing.value = 0;
      headTilt.value = 0;
      blushPulse.value = 1;
      return;
    }

    // Румянец заметен только когда кот подвыпил: в трезвом и в перепившем
    // состоянии щёки остаются обычными.
    blushPulse.value =
      expression.blush > 0 && !pouring
        ? withRepeat(
            withTiming(1.22, {
              duration: 1800,
              easing: Easing.inOut(Easing.sin),
            }),
            -1,
            true,
          )
        : 1;

    // Конечности двигаются всегда: даже в ожидании кот дышит и машет хвостом.
    // Reanimated обновляет SVG-матрицы на UI-потоке, поэтому анимация не
    // конкурирует с обработкой нажатий.
    const motion = LIMB_MOTION[state];
    const limbTiming = {
      duration: motion.duration,
      easing: Easing.inOut(Easing.sin),
    };
    tailSwing.value = withRepeat(
      withTiming(motion.tail, limbTiming),
      -1,
      true,
    );
    armSwing.value = withRepeat(withTiming(motion.arm, limbTiming), -1, true);
    headTilt.value = withRepeat(
      withTiming(motion.head, limbTiming),
      -1,
      true,
    );

    // Во время наливания кот наклоняется к бокалу и двигается заметно
    // быстрее: это отдельный режим, который перекрывает движение состояния.
    if (pouring) {
      const pourTiming = { duration: 260, easing: Easing.inOut(Easing.quad) };
      tailSwing.value = withRepeat(withTiming(24, pourTiming), -1, true);
      armSwing.value = withRepeat(withTiming(18, pourTiming), -1, true);
      headTilt.value = withRepeat(withTiming(-8, pourTiming), -1, true);
      bob.value = withRepeat(
        withSequence(
          withTiming(-7, { duration: 140, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) }),
        ),
        -1,
        false,
      );
      tilt.value = withTiming(0, { duration: 160 });
      scale.value = withTiming(1.03, { duration: 160 });
      return;
    }

    switch (state) {
      case "idle":
        bob.value = withTiming(0, { duration: 200 });
        tilt.value = withTiming(0, { duration: 200 });
        // Спокойное дыхание: кот не «дёргается», а мягко покачивается.
        scale.value = withRepeat(
          withTiming(1.018, {
            duration: 2200,
            easing: Easing.inOut(Easing.quad),
          }),
          -1,
          true,
        );
        break;
      case "happy":
        scale.value = withTiming(1, { duration: 200 });
        tilt.value = withTiming(0, { duration: 200 });
        bob.value = withRepeat(
          withSequence(
            withTiming(-4, {
              duration: 220,
              easing: Easing.out(Easing.quad),
            }),
            withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }),
            // Пауза между прыжками: без неё кот выглядит заведённым.
            withDelay(500, withTiming(0, { duration: 1 })),
          ),
          -1,
          false,
        );
        break;
      case "cheerful":
        scale.value = withTiming(1, { duration: 200 });
        bob.value = withRepeat(
          withSequence(
            withTiming(-7, {
              duration: 240,
              easing: Easing.out(Easing.quad),
            }),
            withTiming(0, { duration: 280, easing: Easing.in(Easing.quad) }),
            withDelay(220, withTiming(0, { duration: 1 })),
          ),
          -1,
          false,
        );
        tilt.value = withRepeat(
          withTiming(3, { duration: 800, easing: Easing.inOut(Easing.sin) }),
          -1,
          true,
        );
        break;
      case "warning":
        bob.value = withTiming(0, { duration: 200 });
        tilt.value = withTiming(0, { duration: 200 });
        scale.value = withTiming(1, { duration: 200 });
        // Медленное «нет» с паузами вместо быстрой тряски: так кот
        // показывает тревогу, а не панику.
        headTilt.value = withRepeat(
          withSequence(
            withTiming(-6, { duration: 450, easing: Easing.inOut(Easing.sin) }),
            withDelay(
              300,
              withTiming(6, { duration: 500, easing: Easing.inOut(Easing.sin) }),
            ),
            withDelay(
              300,
              withTiming(0, { duration: 450, easing: Easing.inOut(Easing.sin) }),
            ),
            withDelay(1100, withTiming(0, { duration: 1 })),
          ),
          -1,
          false,
        );
        break;
      case "critical":
        bob.value = withTiming(0, { duration: 200 });
        tilt.value = withTiming(0, { duration: 200 });
        // Частое дыхание и широко раскрытые глаза передают тревогу без тряски.
        scale.value = withRepeat(
          withTiming(1.045, {
            duration: 650,
            easing: Easing.inOut(Easing.quad),
          }),
          -1,
          true,
        );
        break;
      case "forecast":
        bob.value = withTiming(0, { duration: 200 });
        scale.value = withTiming(1, { duration: 200 });
        tilt.value = withTiming(0, { duration: 200 });
        // Взгляд в сторону и медленный наклон: кот «прикидывает» последствия.
        headTilt.value = withRepeat(
          withTiming(-3, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
          -1,
          true,
        );
        break;
      case "levelUp":
        tilt.value = withTiming(0, { duration: 150 });
        bob.value = withSequence(
          withTiming(-16, {
            duration: 160,
            easing: Easing.out(Easing.quad),
          }),
          withSpring(0, { damping: 6, stiffness: 120 }),
        );
        scale.value = withSequence(
          withTiming(1.06, { duration: 160 }),
          withTiming(1, { duration: 220 }),
        );
        break;
    }
  }, [
    animated,
    armSwing,
    blushPulse,
    bob,
    expression.blush,
    headTilt,
    isFocused,
    pouring,
    reducedMotion,
    scale,
    state,
    tailSwing,
    tilt,
  ]);

  useEffect(() => {
    if (!animated || !isFocused || reducedMotion) {
      setBlink(false);
      return;
    }

    let openTimer: ReturnType<typeof setTimeout>;
    let closeTimer: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      openTimer = setTimeout(
        () => {
          setBlink(true);
          closeTimer = setTimeout(() => {
            setBlink(false);
            schedule();
          }, 110);
        },
        3000 + Math.random() * 3000,
      );
    };

    schedule();
    return () => {
      clearTimeout(openTimer);
      if (closeTimer) clearTimeout(closeTimer);
    };
  }, [animated, isFocused, reducedMotion, state]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: bob.value },
      { rotate: `${tilt.value}deg` },
      { scale: scale.value },
    ],
  }));

  // SVG-группы не принимают useAnimatedStyle: анимируем матрицу трансформации.
  // Строку `rotate(angle,cx,cy)` Reanimated на нативе не умеет разбирать
  // (только один аргумент), поэтому центр поворота закладываем в матрицу.
  const tailProps = useAnimatedProps(() =>
    svgMatrixProps(rotateMatrix(tailSwing.value, 772, 665)),
  );
  const leftArmProps = useAnimatedProps(() =>
    svgMatrixProps(rotateMatrix(-14 + armSwing.value, 854.6, 499.1)),
  );
  const rightArmProps = useAnimatedProps(() =>
    svgMatrixProps(rotateMatrix(14 - armSwing.value, 863.6, 499.1)),
  );
  const headProps = useAnimatedProps(() => {
    // Голова дополнительно сдвинута: translate(-4239.1282, -1224.9691)
    // применяется после поворота вокруг (4520, 1980).
    const m = rotateMatrix(headTilt.value, 4520, 1980);
    return svgMatrixProps([
      m[0],
      m[1],
      m[2],
      m[3],
      m[4] - 4239.1282,
      m[5] - 1224.9691,
    ]);
  });

  // Прозрачность румянца пульсирует в такт дыханию: это часть анимации
  // состояния «подвыпил», а не статичная раскраска щёк.
  const blushProps = useAnimatedProps(() => ({
    opacity: Math.min(1, expression.blush * blushPulse.value),
  }));

  // Во время наливания глаза широко открыты: кот следит за уровнем пива.
  const eyeOpen = blink
    ? 0.05
    : pouring
      ? Math.max(expression.eyeOpen, 1.1)
      : expression.eyeOpen;
  // Бокал стоит слева, поэтому зрачки смещаются в его сторону.
  const pupilShift = pouring ? -7 : expression.pupilShift;

  return (
    <Animated.View
      style={[styles.root, animatedStyle]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Компаньон, состояние: ${state}`}
    >
      <Svg
        width={size}
        height={size * RATIO}
        viewBox={`${VIEWBOX.x} ${VIEWBOX.y} ${VIEWBOX.width} ${VIEWBOX.height}`}
      >
        <G transform="translate(-581.56731,14.873521)">
          {/* Хвост рисуем первым: тело и лапы перекрывают его основание. */}
          <AnimatedG animatedProps={tailProps}>
            <Path
              d={TAIL}
              stroke={palette.outline}
              strokeWidth={33}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={TAIL}
              stroke={palette.body}
              strokeWidth={26}
              strokeLinecap="round"
              fill="none"
            />
            {pattern === "tabby" && (
              <Path
                d={TAIL}
                stroke={palette.marking}
                strokeWidth={26}
                strokeLinecap="butt"
                strokeDasharray="13 21"
                opacity={0.9}
                fill="none"
              />
            )}
          </AnimatedG>

          <G>
            <Path d={LIMB} transform="matrix(0.55555557,0,0,0.71642556,476.00636,-223.39114)" fill={palette.body} stroke={palette.outline} strokeWidth={8} />
            <Path d={LIMB_PAW} transform="matrix(0.47919155,0,0,0.992428,422.39531,-636.8734)" fill={palette.belly} />
          </G>
          <G>
            <Path d={LIMB} transform="matrix(0.55555557,0,0,0.71642556,578.04575,-223.39114)" fill={palette.body} stroke={palette.outline} strokeWidth={8} />
            <Path d={LIMB_PAW} transform="matrix(0.47919155,0,0,0.992428,524.43468,-636.8734)" fill={palette.belly} />
          </G>

          {/* Руки опущены из T-позы и мягко покачиваются вокруг плеча. */}
          <AnimatedG animatedProps={leftArmProps}>
            <G transform="rotate(90,1111.9696,-532.71228)">
              <Path d={LIMB} transform="matrix(0.43993458,0,0,0.72376982,1881.6552,-1101.8355)" fill={palette.body} stroke={palette.outline} strokeWidth={8} />
              <Path d={LIMB_PAW} transform="matrix(0.37946325,0,0,1.0026018,1839.2017,-1519.5566)" fill={palette.belly} />
            </G>
          </AnimatedG>
          <AnimatedG animatedProps={rightArmProps}>
            <G transform="rotate(-90,1244.5786,1122.8265)">
              <Path d={LIMB} transform="matrix(0.43993458,0,0,0.72376982,1594.1965,-72.515109)" fill={palette.body} stroke={palette.outline} strokeWidth={8} />
              <Path d={LIMB_PAW} transform="matrix(0.37946325,0,0,1.0026018,1551.7429,-490.23611)" fill={palette.belly} />
            </G>
          </AnimatedG>

          <Path d={TORSO} fill={palette.body} stroke={palette.outline} strokeWidth={6} />
          <Path d={STOMACH} fill={palette.belly} />
        </G>

        <AnimatedG animatedProps={headProps}>
          <Defs>
            <ClipPath id={headClipId}>
              <Path d={HEAD} />
            </ClipPath>
          </Defs>
          <Path d={WHISKERS} transform="matrix(-0.33664776,0,0,-0.32289901,4364.3322,1910.206)" fill={palette.detail} />
          <Path d={HEAD} fill={palette.body} stroke={palette.outline} strokeWidth={6} strokeLinejoin="round" />

          {/* Отметины держим внутри силуэта головы: клип не даёт полоскам
              и поинтам вылезти за уши и щёки при анимации. */}
          <G clipPath={`url(#${headClipId})`}>
            <Ellipse
              cx={EARS.left.cx}
              cy={EARS.left.cy}
              rx={EARS.left.rx}
              ry={EARS.left.ry}
              fill={palette.ear}
              opacity={0.95}
              transform={`rotate(${EARS.left.rotate} ${EARS.left.cx} ${EARS.left.cy})`}
            />
            <Ellipse
              cx={EARS.right.cx}
              cy={EARS.right.cy}
              rx={EARS.right.rx}
              ry={EARS.right.ry}
              fill={palette.ear}
              opacity={0.95}
              transform={`rotate(${EARS.right.rotate} ${EARS.right.cx} ${EARS.right.cy})`}
            />
            {pattern === "tabby" && (
              <G
                stroke={palette.marking}
                strokeWidth={14}
                strokeLinecap="round"
                opacity={0.9}
              >
                {FOREHEAD_STRIPES.map((d) => (
                  <Path key={d} d={d} fill="none" />
                ))}
              </G>
            )}
          </G>
          {/* Румянец рисуем до морды, чтобы её край мягко перекрывал щёки. */}
          {expression.blush > 0 && (
            <AnimatedG animatedProps={blushProps}>
              <Ellipse
                cx={BLUSH.left.cx}
                cy={BLUSH.left.cy}
                rx={BLUSH.rx}
                ry={BLUSH.ry}
                fill={palette.blush}
              />
              <Ellipse
                cx={BLUSH.right.cx}
                cy={BLUSH.right.cy}
                rx={BLUSH.rx}
                ry={BLUSH.ry}
                fill={palette.blush}
              />
            </AnimatedG>
          )}
          <Path d={NOSE} fill={palette.nose} stroke={palette.nose} strokeWidth={0.0309426} />
          {expression.tongue && (
            <Path d={TONGUE} fill={palette.tongue} stroke={palette.tongue} strokeWidth={0.0309426} />
          )}
          <Path d={MUZZLE} fill={palette.belly} stroke={palette.belly} strokeWidth={0.0309426} />

          <Eye
            cx={EYES.left.cx}
            cy={EYES.left.cy}
            open={eyeOpen}
            shift={pupilShift}
            palette={palette}
          />
          <Eye
            cx={EYES.right.cx}
            cy={EYES.right.cy}
            open={eyeOpen}
            shift={pupilShift}
            palette={palette}
          />

          {expression.mouth === "smile" && (
            <Path
              d={`M ${MOUTH.cx - 16} ${MOUTH.cy - 6} Q ${MOUTH.cx} ${MOUTH.cy + 8} ${MOUTH.cx + 16} ${MOUTH.cy - 6}`}
              stroke={palette.tongue}
              strokeWidth={4}
              strokeLinecap="round"
              fill="none"
            />
          )}
          {expression.mouth === "frown" && (
            <Path
              d={`M ${MOUTH.cx - 16} ${MOUTH.cy + 8} Q ${MOUTH.cx} ${MOUTH.cy - 6} ${MOUTH.cx + 16} ${MOUTH.cy + 8}`}
              stroke={palette.tongue}
              strokeWidth={4}
              strokeLinecap="round"
              fill="none"
            />
          )}
          {expression.mouth === "open" && (
            <Ellipse
              cx={MOUTH.cx}
              cy={MOUTH.cy}
              rx={12}
              ry={15}
              fill={palette.tongue}
            />
          )}

          {expression.sweat && <Path d={SWEAT} fill="#60A5FA" />}
        </AnimatedG>

        {expression.stars && (
          <G>
            <Star x={55} y={130} size={16} color={STAR_COLOR} />
            <Star x={525} y={95} size={12} color={STAR_COLOR} />
            <Star x={540} y={300} size={10} color={STAR_COLOR} />
            <Star x={45} y={360} size={12} color={STAR_COLOR} />
          </G>
        )}
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: "center",
    justifyContent: "center",
  },
});
