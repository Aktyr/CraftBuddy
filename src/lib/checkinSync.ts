import { Checkin } from "../types";

export interface RemoteCheckin extends Checkin {
  /** Момент удаления на сервере: запись остаётся как tombstone для синхронизации. */
  deletedAt?: number | null;
}

/**
 * Сливает серверные чекины с локальными: серверная версия побеждает,
 * tombstone удаляет запись. Порядок — по времени употребления.
 *
 * Чистая функция: сеть и стор не трогает, поэтому её легко тестировать.
 */
export function mergeCheckins(
  local: Checkin[],
  remote: RemoteCheckin[],
): Checkin[] {
  const byId = new Map(local.map((checkin) => [checkin.id, checkin]));

  for (const item of remote) {
    if (item.deletedAt) {
      byId.delete(item.id);
      continue;
    }
    const { deletedAt: _deletedAt, ...checkin } = item;
    byId.set(item.id, checkin);
  }

  return [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
}
