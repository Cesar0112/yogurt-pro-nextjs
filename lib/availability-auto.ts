import type { AppDb } from './store';
import { getConfiguredAvailabilityDays } from './availability';
import type { AvailabilityDay } from './availability-types';
import { getGithubConfig, isGithubConfigured, publishAvailability } from './github-sync';
import { getDailyRetailGoal } from './repository';

/** El cupo configurado es el total del día; los pedidos activos se descuentan. */
export function availabilityWithRemainingCapacity(
  days: AvailabilityDay[],
  ordersByDate: Map<string, number>,
  ordersByDateCustomer?: Map<string, Record<string, number>>,
): AvailabilityDay[] {
  return days.map((day) => {
    const total = Math.max(0, Math.floor(day.capacity));
    const used = Math.max(0, ordersByDate.get(day.date) ?? 0);
    const ordersByCustomer = ordersByDateCustomer?.get(day.date);
    return {
      ...day,
      capacity: Math.max(0, total - used),
      ...(ordersByCustomer && Object.keys(ordersByCustomer).length > 0 ? { ordersByCustomer } : {}),
    };
  });
}

/** Pedidos activos agrupados por fecha, contando los pomos de cada pedido. */
export function getOrderedPomosByDate(db: AppDb): Map<string, number> {
  const result = new Map<string, number>();
  for (const row of db.activeRows('orders')) {
    if (row.status === 'cancelado') continue;
    const date = String(row.order_date ?? '');
    result.set(date, (result.get(date) ?? 0) + Math.max(0, Number(row.quantity) || 0));
  }
  return result;
}

/** Pedidos activos por fecha y cliente (para que el cliente vea su pedido registrado). */
export function getOrderedPomosByDateAndCustomer(db: AppDb): Map<string, Record<string, number>> {
  const result = new Map<string, Record<string, number>>();
  for (const row of db.activeRows('orders')) {
    if (row.status === 'cancelado') continue;
    const date = String(row.order_date ?? '');
    const customerId = String(row.customer_id ?? '');
    const qty = Math.max(0, Number(row.quantity) || 0);
    if (!date || !customerId || qty <= 0) continue;
    const byCustomer = result.get(date) ?? {};
    byCustomer[customerId] = (byCustomer[customerId] ?? 0) + qty;
    result.set(date, byCustomer);
  }
  return result;
}

/** Calcula el saldo real de cada día a partir de la meta diaria y pedidos ya hechos. */
export function getRemainingAvailabilityDays(db: AppDb): AvailabilityDay[] {
  const configured = getConfiguredAvailabilityDays(db);
  const ordered = getOrderedPomosByDate(db);
  const orderedByCustomer = getOrderedPomosByDateAndCustomer(db);
  const goal = getDailyRetailGoal(db);
  const days = configured.map((day) => ({ ...day, capacity: Math.max(0, goal) }));
  return availabilityWithRemainingCapacity(days, ordered, orderedByCustomer);
}

/** Publica automáticamente disponibilidad.json con el cupo restante. */
export async function publishRemainingAvailability(db: AppDb): Promise<void> {
  const config = await getGithubConfig(db);
  if (!isGithubConfigured(config)) return;
  const remaining = getRemainingAvailabilityDays(db);
  await publishAvailability(config, remaining);
}
