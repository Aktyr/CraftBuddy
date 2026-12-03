import { GlassId } from "../types";

/** Форма бокала: набор SVG-путей для отрисовки. */
export interface GlassShape {
  /** Внешний контур в координатах бокала (100x140). По нему же обрезается жидкость. */
  outline: string;
  /** Границы горлышка по оси X: по ним пена может подниматься над краем. */
  mouth: { left: number; right: number };
  /** Путь ручки (только для mug), в координатах бокала (100x140). */
  handlePath?: string;
  /** Путь блика на стекле, в координатах бокала (100x140). */
  highlightPath: string;
}

const PINT: GlassShape = {
  outline: "M 22 10 L 78 10 L 72 130 L 28 130 Z",
  mouth: { left: 22, right: 78 },
  highlightPath: "M 28 20 L 34 120",
};

const TULIP: GlassShape = {
  outline:
    "M 30 10 Q 18 50, 30 80 Q 38 100, 35 130 L 65 130 Q 62 100, 70 80 Q 82 50, 70 10 Z",
  mouth: { left: 30, right: 70 },
  highlightPath: "M 34 15 Q 26 50, 34 75",
};

const SNIFTER: GlassShape = {
  outline: "M 25 10 Q 10 50, 35 80 L 40 130 L 60 130 L 65 80 Q 90 50, 75 10 Z",
  mouth: { left: 25, right: 75 },
  highlightPath: "M 28 15 Q 18 45, 38 70",
};

const MUG: GlassShape = {
  outline: "M 20 10 L 65 10 L 65 130 L 20 130 Z",
  mouth: { left: 20, right: 65 },
  handlePath: "M 65 30 Q 90 30, 90 70 Q 90 110, 65 110",
  highlightPath: "M 26 20 L 26 120",
};

const WEIZEN: GlassShape = {
  outline: "M 25 10 L 75 10 L 65 130 L 35 130 Z",
  mouth: { left: 25, right: 75 },
  highlightPath: "M 30 15 L 40 120",
};

const SHAPES: Record<GlassId, GlassShape> = {
  pint: PINT,
  tulip: TULIP,
  snifter: SNIFTER,
  mug: MUG,
  weizen: WEIZEN,
};

/** Возвращает SVG-форму бокала по идентификатору. */
export function getGlassShape(id: GlassId): GlassShape {
  return SHAPES[id] ?? PINT;
}
