import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";

/**
 * Текущее время для расчётов BAC и относительных подписей.
 *
 * Тикает только пока экран в фокусе, а после изменения `revision` (например,
 * списка активных чек-инов) время обновляется на ближайшем тике. Состояние
 * меняется из таймера, а не синхронно из эффекта: так React не запускает
 * каскадный рендер сразу после коммита.
 */
export function useNow(intervalMs: number, revision?: unknown): number {
  const [now, setNow] = useState(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => setNow(Date.now()), intervalMs);
      return () => clearInterval(timer);
    }, [intervalMs]),
  );

  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), 0);
    return () => clearTimeout(timer);
  }, [revision]);

  return now;
}
