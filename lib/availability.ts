import type { AppDb } from './store';
import { getRollingDates } from './format';
import { AVAILABILITY_CONFIG_KEY } from './sync-protocol';
import type { AvailabilityDay } from './availability-types';
import { getSetting, setSetting } from './sync';

/** Ventana móvil de 7 días: por defecto seleccionados (hoy + 6 días). */
export function defaultAvailabilityDays(): AvailabilityDay[] {
  return getRollingDates(7).map((date) => ({ date, enabled: true, capacity: 0 }));
}

function normalizeDays(value: unknown): AvailabilityDay[] {
  const byDate = new Map<string, AvailabilityDay>();
  if (Array.isArray(value)) {
    for (const item of value) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      if (typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
      const capacity = Number(row.capacity);
      byDate.set(row.date, {
        date: row.date,
        enabled: row.enabled === true,
        capacity: Number.isFinite(capacity) ? Math.max(0, Math.floor(capacity)) : 0,
      });
    }
  }
  return getRollingDates(7).map((date) => byDate.get(date) ?? { date, enabled: true, capacity: 0 });
}

/** Cupo total que el maestro configura, antes de descontar pedidos. */
export function getConfiguredAvailabilityDays(db: AppDb): AvailabilityDay[] {
  const raw = getSetting(db, AVAILABILITY_CONFIG_KEY);
  if (!raw) return defaultAvailabilityDays();
  try {
    return normalizeDays(JSON.parse(raw));
  } catch {
    return defaultAvailabilityDays();
  }
}

export function getAvailabilityDays(db: AppDb): AvailabilityDay[] {
  return getConfiguredAvailabilityDays(db);
}

export function setAvailabilityDays(db: AppDb, days: AvailabilityDay[]): void {
  setSetting(db, AVAILABILITY_CONFIG_KEY, JSON.stringify(normalizeDays(days)));
}
