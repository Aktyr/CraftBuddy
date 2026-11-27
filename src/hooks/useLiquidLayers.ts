import { useMemo } from "react";
import { buildLiquidLayers } from "../lib/liquid";
import { useAppStore } from "../store/useAppStore";
import { LiquidLayer } from "../types/LiquidLayer";
import { useActiveCheckins } from "./useActiveCheckins";

/**
 * Готовит слои жидкости для бокала на текущий момент.
 * Вся математика вынесена в {@link buildLiquidLayers}, чтобы её можно было покрыть тестами.
 * @param now Текущее время в миллисекундах. Передавайте из родительского компонента:
 * значение по умолчанию сделало бы хук нечистым и ломало бы мемоизацию.
 */
export function useLiquidLayers(now: number): LiquidLayer[] {
  const activeCheckins = useActiveCheckins();
  const profile = useAppStore((s) => s.profile);

  return useMemo(
    () => (profile ? buildLiquidLayers(activeCheckins, profile, now) : []),
    [activeCheckins, profile, now],
  );
}
