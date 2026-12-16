import {
  DAILY_RETAIL_GOAL_KEY,
  DEFAULT_YOGURT_PRICE_KEY,
  MILK_LITERS_PER_MOTHER_LITER,
  MILK_LOSS_RATE,
  ORDER_VOLUME_LITERS,
  type EntityTable,
} from './constants';
import type { AppDb, Row } from './store';
import { parseDateInput, toDateInputValue } from './format';
import { getWeekday, parseWeekdays } from './weekdays';
import type {
  Customer,
  DashboardSummary,
  Expense,
  MilkSupplier,
  MotherSupplier,
  Order,
  OrderStatus,
  ProductionBatch,
  ProductionMilkLine,
  ProductionMotherLine,
} from './types';

export type EntityInput = Record<string, string | number | null>;

export type MilkLineInput = {
  supplier_id: string | null;
  milk_liters: number;
  cost_per_liter: number;
};

export type MotherLineInput = {
  supplier_id: string | null;
  mother_liters: number;
  cost_per_liter: number;
};

export type ExpenseInput = {
  expense_date: string;
  concept: string;
  provider: string | null;
  quantity: number;
  unit: string;
  unit_price: number;
  notes: string | null;
};

export type BatchExpenseInput = Omit<ExpenseInput, 'expense_date'>;

/* ---------- Cálculos ---------- */

export function calculateOrderTotals(
  quantity: number,
  unitPrice: number,
): { volumeLiters: number; totalPrice: number } {
  const units = Number.isFinite(quantity) && quantity >= 1 ? Math.floor(quantity) : 1;
  return {
    volumeLiters: units * ORDER_VOLUME_LITERS,
    totalPrice: Math.round(units * unitPrice * 100) / 100,
  };
}

export function calculateExpenseTotal(quantity: number, unitPrice: number): number {
  const safeQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  return Math.round(safeQuantity * unitPrice * 100) / 100;
}

export function calculateProductionTotals(milkLiters: number) {
  const safeLiters = Number.isFinite(milkLiters) && milkLiters > 0 ? milkLiters : 0;
  const producedLiters = safeLiters * (1 - MILK_LOSS_RATE);
  return {
    milkLiters: safeLiters,
    producedLiters,
    producedUnits: producedLiters / ORDER_VOLUME_LITERS,
    suggestedMotherLiters: producedLiters / MILK_LITERS_PER_MOTHER_LITER,
  };
}

/* ---------- Operaciones base ---------- */

function recordChange(
  db: AppDb,
  change: {
    table_name: EntityTable;
    row_id: string;
    operation: 'upsert' | 'delete';
    payload: string;
  },
  deviceId: string,
): void {
  db.recordChange({
    change_id: db.newId(),
    table_name: change.table_name,
    row_id: change.row_id,
    operation: change.operation,
    payload: change.payload,
    origin_device_id: deviceId,
    created_at: new Date().toISOString(),
    applied_at: null,
  });
}

function insertEntity(
  db: AppDb,
  table: EntityTable,
  input: EntityInput,
  deviceId: string,
  forcedId?: string,
): string {
  const id = forcedId ?? db.newId();
  const now = new Date().toISOString();
  const row: Row = { id, ...input, created_at: now, updated_at: now, deleted_at: null };
  db.rows(table).push(row);
  recordChange(db, { table_name: table, row_id: id, operation: 'upsert', payload: JSON.stringify(row) }, deviceId);
  db.persist();
  return id;
}

function updateEntity(
  db: AppDb,
  table: EntityTable,
  id: string,
  input: EntityInput,
  deviceId: string,
): void {
  const keys = Object.keys(input);
  if (keys.length === 0) return;
  const row = db.find(table, id);
  if (!row || row.deleted_at != null) return;
  const now = new Date().toISOString();
  Object.assign(row, input, { updated_at: now });
  recordChange(db, { table_name: table, row_id: id, operation: 'upsert', payload: JSON.stringify(row) }, deviceId);
  db.persist();
}

function softDeleteEntity(db: AppDb, table: EntityTable, id: string, deviceId: string): void {
  const row = db.find(table, id);
  if (!row) return;
  const now = new Date().toISOString();
  row.deleted_at = now;
  row.updated_at = now;
  recordChange(
    db,
    { table_name: table, row_id: id, operation: 'delete', payload: JSON.stringify({ id, deleted_at: now, updated_at: now }) },
    deviceId,
  );
  db.persist();
}

function listActive<T>(db: AppDb, table: EntityTable): T[] {
  return db
    .activeRows(table)
    .slice()
    .sort((a, b) => {
      const nameA = String(a.name ?? '');
      const nameB = String(b.name ?? '');
      return nameA.localeCompare(nameB) || String(a.id).localeCompare(String(b.id));
    }) as unknown as T[];
}

/* ---------- Configuración general ---------- */

function getAppSetting(db: AppDb, key: string): number {
  const row = db.find('app_settings', key);
  if (!row || row.deleted_at != null) return 0;
  const value = Number(row.value ?? 0);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function setAppSetting(db: AppDb, key: string, value: number, deviceId: string): void {
  const now = new Date().toISOString();
  const existing = db.find('app_settings', key);
  const row: Row = existing ?? { id: key, created_at: now };
  row.value = String(value);
  row.updated_at = now;
  row.deleted_at = null;
  if (!existing) db.rows('app_settings').push(row);
  recordChange(db, { table_name: 'app_settings', row_id: key, operation: 'upsert', payload: JSON.stringify(row) }, deviceId);
  db.persist();
}

export function getDefaultYogurtPrice(db: AppDb): number {
  return getAppSetting(db, DEFAULT_YOGURT_PRICE_KEY);
}

export function setDefaultYogurtPrice(db: AppDb, price: number, deviceId: string): void {
  setAppSetting(db, DEFAULT_YOGURT_PRICE_KEY, price, deviceId);
}

export function getDailyRetailGoal(db: AppDb): number {
  return getAppSetting(db, DAILY_RETAIL_GOAL_KEY);
}

export function setDailyRetailGoal(db: AppDb, goal: number, deviceId: string): void {
  setAppSetting(db, DAILY_RETAIL_GOAL_KEY, Math.max(0, Math.floor(goal)), deviceId);
}

/* ---------- Proveedores de madre ---------- */

export function listMotherSuppliers(db: AppDb): MotherSupplier[] {
  return listActive<MotherSupplier>(db, 'mother_suppliers');
}

export function createMotherSupplier(db: AppDb, input: EntityInput, deviceId: string): string {
  return insertEntity(db, 'mother_suppliers', input, deviceId);
}

export function updateMotherSupplier(db: AppDb, id: string, input: EntityInput, deviceId: string): void {
  updateEntity(db, 'mother_suppliers', id, input, deviceId);
}

export function deleteMotherSupplier(db: AppDb, id: string, deviceId: string): void {
  softDeleteEntity(db, 'mother_suppliers', id, deviceId);
}

/* ---------- Proveedores de leche ---------- */

export function listMilkSuppliers(db: AppDb): MilkSupplier[] {
  return listActive<MilkSupplier>(db, 'milk_suppliers');
}

export function createMilkSupplier(db: AppDb, input: EntityInput, deviceId: string): string {
  return insertEntity(db, 'milk_suppliers', input, deviceId);
}

export function updateMilkSupplier(db: AppDb, id: string, input: EntityInput, deviceId: string): void {
  updateEntity(db, 'milk_suppliers', id, input, deviceId);
}

export function deleteMilkSupplier(db: AppDb, id: string, deviceId: string): void {
  softDeleteEntity(db, 'milk_suppliers', id, deviceId);
}

/* ---------- Clientes ---------- */

function normalizeCustomerInput(input: EntityInput): EntityInput {
  const next = { ...input };
  for (const key of ['is_wholesale', 'sends_sms']) {
    const value = next[key];
    next[key] = value === 1 || value === '1' || value === 'true' ? 1 : 0;
  }
  if (Object.prototype.hasOwnProperty.call(next, 'delivery_days')) {
    next.delivery_days = JSON.stringify(parseWeekdays(next.delivery_days));
  }
  if (Object.prototype.hasOwnProperty.call(next, 'habitual_quantity')) {
    const quantity = Number(next.habitual_quantity);
    next.habitual_quantity = Number.isInteger(quantity) && quantity >= 1 ? quantity : 1;
  }
  return next;
}

export function listCustomers(db: AppDb): Customer[] {
  const rows = listActive<Row>(db, 'customers');
  return rows.map((row) => ({
    ...(row as unknown as Customer),
    is_wholesale: Number(row.is_wholesale) === 1,
    sends_sms: Number(row.sends_sms) === 1,
    delivery_days: parseWeekdays(row.delivery_days),
  }));
}

export function createCustomer(db: AppDb, input: EntityInput, deviceId: string): string {
  return insertEntity(db, 'customers', normalizeCustomerInput(input), deviceId);
}

export function updateCustomer(db: AppDb, id: string, input: EntityInput, deviceId: string): void {
  updateEntity(db, 'customers', id, normalizeCustomerInput(input), deviceId);
}

export function deleteCustomer(db: AppDb, id: string, deviceId: string): void {
  softDeleteEntity(db, 'customers', id, deviceId);
}

export function updateCustomersBulk(
  db: AppDb,
  ids: string[],
  patch: { price_per_order?: number; is_wholesale?: boolean; sends_sms?: boolean },
  deviceId: string,
): number {
  let updated = 0;
  for (const id of [...new Set(ids)]) {
    const next: EntityInput = {};
    if (patch.price_per_order != null) next.price_per_order = patch.price_per_order;
    if (patch.is_wholesale != null) next.is_wholesale = patch.is_wholesale ? 1 : 0;
    if (patch.sends_sms != null) next.sends_sms = patch.sends_sms ? 1 : 0;
    if (Object.keys(next).length === 0) continue;
    updateCustomer(db, id, next, deviceId);
    updated += 1;
  }
  return updated;
}

/* ---------- Pedidos ---------- */

function customerOf(db: AppDb, customerId: string): Row | undefined {
  return db.find('customers', customerId);
}

function orderWithCustomer(db: AppDb, row: Row): Order {
  const customer = customerOf(db, String(row.customer_id));
  return { ...(row as unknown as Order), customer_name: customer ? String(customer.name) : undefined };
}

export function listOrders(db: AppDb): Order[] {
  return db
    .activeRows('orders')
    .slice()
    .sort((a, b) => {
      const dateA = String(a.order_date ?? '');
      const dateB = String(b.order_date ?? '');
      return dateB.localeCompare(dateA) || String(b.id).localeCompare(String(a.id));
    })
    .map((row) => orderWithCustomer(db, row));
}

export function listRetailOrders(db: AppDb): Order[] {
  return listOrders(db).filter((order) => {
    const customer = customerOf(db, order.customer_id);
    return Number(customer?.is_wholesale ?? 0) === 0;
  });
}

export function getOrder(db: AppDb, id: string): Order | null {
  const row = db.find('orders', id);
  if (!row || row.deleted_at != null) return null;
  return orderWithCustomer(db, row);
}

export function createOrder(
  db: AppDb,
  input: {
    customer_id: string;
    order_date: string;
    status: OrderStatus;
    quantity: number;
    unit_price: number;
    notes: string | null;
  },
  deviceId: string,
): string {
  const { volumeLiters, totalPrice } = calculateOrderTotals(input.quantity, input.unit_price);
  return insertEntity(
    db,
    'orders',
    {
      customer_id: input.customer_id,
      order_date: input.order_date,
      status: input.status,
      volume_liters: volumeLiters,
      quantity: Math.floor(input.quantity),
      unit_price: input.unit_price,
      total_price: totalPrice,
      notes: input.notes,
    },
    deviceId,
  );
}

export function updateOrder(db: AppDb, id: string, input: EntityInput, deviceId: string): void {
  updateEntity(db, 'orders', id, input, deviceId);
}

export function deleteOrder(db: AppDb, id: string, deviceId: string): void {
  softDeleteEntity(db, 'orders', id, deviceId);
}

export function createBulkOrders(
  db: AppDb,
  input: {
    customer_ids: string[];
    order_date: string;
    status: OrderStatus;
    quantity: number;
    notes: string | null;
  },
  deviceId: string,
): { created: number; skipped: number } {
  const uniqueIds = [...new Set(input.customer_ids.filter(Boolean))];
  let created = 0;
  let skipped = 0;
  for (const customerId of uniqueIds) {
    const customer = customerOf(db, customerId);
    if (!customer || customer.deleted_at != null || !(Number(customer.price_per_order) > 0)) {
      skipped += 1;
      continue;
    }
    createOrder(
      db,
      {
        customer_id: customerId,
        order_date: input.order_date,
        status: input.status,
        quantity: input.quantity,
        unit_price: Number(customer.price_per_order),
        notes: input.notes,
      },
      deviceId,
    );
    created += 1;
  }
  return { created, skipped };
}

export function updateOrdersBulk(
  db: AppDb,
  ids: string[],
  patch: { order_date?: string; quantity?: number },
  deviceId: string,
): number {
  let updated = 0;
  for (const id of [...new Set(ids)]) {
    const existing = getOrder(db, id);
    if (!existing) continue;
    const nextPatch: EntityInput = {};
    if (patch.order_date) nextPatch.order_date = patch.order_date;
    if (patch.quantity != null) {
      const quantity = patch.quantity ?? existing.quantity ?? 1;
      const totals = calculateOrderTotals(quantity, existing.unit_price);
      nextPatch.quantity = quantity;
      nextPatch.volume_liters = totals.volumeLiters;
      nextPatch.total_price = totals.totalPrice;
    }
    if (Object.keys(nextPatch).length === 0) continue;
    updateOrder(db, id, nextPatch, deviceId);
    updated += 1;
  }
  return updated;
}

/** Pedidos de un día en el orden de la cola (campo sort_order; si falta, por creación). */
export function listDayOrders(db: AppDb, date: string): Order[] {
  const sortValue = (row: Row): number => {
    const value = Number(row.sort_order);
    return row.sort_order != null && Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
  };
  return db
    .activeRows('orders')
    .filter((row) => row.order_date === date)
    .filter((row) => Number(customerOf(db, String(row.customer_id))?.is_wholesale ?? 0) === 0)
    .slice()
    .sort((a, b) => {
      return (
        sortValue(a) - sortValue(b) ||
        String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) ||
        String(a.id).localeCompare(String(b.id))
      );
    })
    .map((row) => orderWithCustomer(db, row));
}

/** Guarda el nuevo orden de la cola: la posición en la lista pasa a sort_order. */
export function reorderOrders(db: AppDb, orderedIds: string[], deviceId: string): void {
  const now = new Date().toISOString();
  orderedIds.forEach((id, position) => {
    const row = db.find('orders', id);
    if (!row || row.deleted_at != null) return;
    if (row.sort_order != null && Number(row.sort_order) === position) return;
    row.sort_order = position;
    row.updated_at = now;
    recordChange(
      db,
      { table_name: 'orders', row_id: id, operation: 'upsert', payload: JSON.stringify(row) },
      deviceId,
    );
  });
  db.persist();
}

export type HabitualOrderCreated = {
  order_id: string;
  customer_id: string;
  customer_name: string;
  phone: string | null;
  sends_sms: boolean;
  quantity: number;
  total: number;
  order_date: string;
};

export type RegisterHabitualResult = {
  created: HabitualOrderCreated[];
  skipped: string[];
  totalHabitual: number;
};

export function registerHabitualOrders(
  db: AppDb,
  date: string,
  deviceId: string,
): RegisterHabitualResult {
  const parsedDate = parseDateInput(date);
  const weekday = getWeekday(parsedDate ?? new Date());
  const customers = listCustomers(db);
  const habitual = customers.filter(
    (customer) => !customer.is_wholesale && customer.delivery_days.includes(weekday),
  );
  const alreadyRegistered = new Set(
    db
      .activeRows('orders')
      .filter((row) => row.order_date === date && row.status !== 'cancelado')
      .map((row) => String(row.customer_id)),
  );

  const created: HabitualOrderCreated[] = [];
  const skipped: string[] = [];
  for (const customer of habitual) {
    if (alreadyRegistered.has(customer.id)) {
      skipped.push(customer.name);
      continue;
    }
    const quantity = customer.habitual_quantity || 1;
    const orderId = createOrder(
      db,
      {
        customer_id: customer.id,
        order_date: date,
        status: 'pendiente',
        quantity,
        unit_price: customer.price_per_order,
        notes: 'Pedido habitual',
      },
      deviceId,
    );
    created.push({
      order_id: orderId,
      customer_id: customer.id,
      customer_name: customer.name,
      phone: customer.phone,
      sends_sms: customer.sends_sms,
      quantity,
      total: calculateOrderTotals(quantity, customer.price_per_order).totalPrice,
      order_date: date,
    });
  }
  return { created, skipped, totalHabitual: habitual.length };
}

export type WholesaleOrderRow = Order & {
  phone: string | null;
  sends_sms: number;
};

export type WholesaleDistributionStatus = {
  producedPomos: number;
  reservedPomos: number;
  availablePomos: number;
  wholesalePomos: number;
  exceeded: boolean;
  difference: number;
};

export type WholesaleDistributionResult = {
  created: number;
  updated: number;
  removed: number;
};

export function listWholesaleOrders(db: AppDb): WholesaleOrderRow[] {
  const rows = db
    .activeRows('orders')
    .slice()
    .sort((a, b) => {
      const dateA = String(a.order_date ?? '');
      const dateB = String(b.order_date ?? '');
      const nameA = String(customerOf(db, String(a.customer_id))?.name ?? '');
      const nameB = String(customerOf(db, String(b.customer_id))?.name ?? '');
      return (
        dateB.localeCompare(dateA) ||
        nameA.localeCompare(nameB) ||
        String(b.id).localeCompare(String(a.id))
      );
    });
  return rows
    .filter((row) => Number(customerOf(db, String(row.customer_id))?.is_wholesale ?? 0) === 1)
    .map((row) => {
      const customer = customerOf(db, String(row.customer_id));
      return {
        ...orderWithCustomer(db, row),
        phone: customer && typeof customer.phone === 'string' ? customer.phone : null,
        sends_sms: Number(customer?.sends_sms ?? 0),
      };
    });
}

export function getWholesaleDistributionStatus(db: AppDb, date: string): WholesaleDistributionStatus {
  const goal = getDailyRetailGoal(db);
  const liters = db
    .activeRows('production_batches')
    .filter((row) => row.batch_date === date)
    .reduce((sum, row) => sum + Number(row.liters_produced ?? 0), 0);
  const assigned = db
    .activeRows('orders')
    .filter((row) => {
      if (row.order_date !== date || row.status === 'cancelado') return false;
      return Number(customerOf(db, String(row.customer_id))?.is_wholesale ?? 0) === 1;
    })
    .reduce((sum, row) => sum + Number(row.quantity ?? 0), 0);

  const producedPomos = Math.floor(liters / ORDER_VOLUME_LITERS);
  const availablePomos = Math.max(0, producedPomos - goal);
  return {
    producedPomos,
    reservedPomos: goal,
    availablePomos,
    wholesalePomos: assigned,
    exceeded: assigned > availablePomos,
    difference: Math.max(0, assigned - availablePomos),
  };
}

export function distributeWholesaleOrders(
  db: AppDb,
  date: string,
  quantities: Record<string, number>,
  deviceId: string,
): WholesaleDistributionResult {
  const customers = listCustomers(db).filter((customer) => customer.is_wholesale);
  if (customers.length === 0) return { created: 0, updated: 0, removed: 0 };

  const plannedPomos = customers.reduce((sum, customer) => {
    const quantity = quantities[customer.id] ?? 1;
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new Error(`Cantidad inválida para ${customer.name}.`);
    }
    return sum + quantity;
  }, 0);
  const availability = getWholesaleDistributionStatus(db, date);
  if (plannedPomos > availability.availablePomos) {
    throw new Error(
      `La distribución excede la disponibilidad por ${plannedPomos - availability.availablePomos} pomos.`,
    );
  }

  const existingByCustomer = new Map<string, string>();
  for (const row of db.activeRows('orders')) {
    if (row.order_date === date && row.status !== 'cancelado') {
      existingByCustomer.set(String(row.customer_id), String(row.id));
    }
  }

  const result: WholesaleDistributionResult = { created: 0, updated: 0, removed: 0 };
  for (const customer of customers) {
    const quantity = quantities[customer.id] ?? 1;
    const existingId = existingByCustomer.get(customer.id);

    if (quantity <= 0) {
      if (existingId) {
        deleteOrder(db, existingId, deviceId);
        result.removed += 1;
      }
      continue;
    }

    const totals = calculateOrderTotals(quantity, customer.price_per_order);
    if (existingId) {
      updateOrder(
        db,
        existingId,
        {
          quantity,
          unit_price: customer.price_per_order,
          volume_liters: totals.volumeLiters,
          total_price: totals.totalPrice,
          notes: 'Pedido mayorista',
        },
        deviceId,
      );
      result.updated += 1;
    } else {
      createOrder(
        db,
        {
          customer_id: customer.id,
          order_date: date,
          status: 'pendiente',
          quantity,
          unit_price: customer.price_per_order,
          notes: 'Pedido mayorista',
        },
        deviceId,
      );
      result.created += 1;
    }
  }
  return result;
}

/* ---------- Producción ---------- */

export function listProductionBatches(db: AppDb): ProductionBatch[] {
  return db
    .activeRows('production_batches')
    .slice()
    .sort((a, b) => {
      const dateA = String(a.batch_date ?? '');
      const dateB = String(b.batch_date ?? '');
      return dateB.localeCompare(dateA) || String(b.id).localeCompare(String(a.id));
    }) as unknown as ProductionBatch[];
}

export function listProductionMilkLines(db: AppDb): ProductionMilkLine[] {
  return db
    .activeRows('production_milk_lines')
    .slice()
    .sort(
      (a, b) =>
        String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) ||
        String(a.id).localeCompare(String(b.id)),
    ) as unknown as ProductionMilkLine[];
}

export function listProductionMotherLines(db: AppDb): ProductionMotherLine[] {
  return db
    .activeRows('production_mother_lines')
    .slice()
    .sort(
      (a, b) =>
        String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) ||
        String(a.id).localeCompare(String(b.id)),
    ) as unknown as ProductionMotherLine[];
}

export function listProductionLines(db: AppDb): {
  milk: ProductionMilkLine[];
  mother: ProductionMotherLine[];
} {
  return { milk: listProductionMilkLines(db), mother: listProductionMotherLines(db) };
}

function insertProductionLines(
  db: AppDb,
  batchId: string,
  milkLines: MilkLineInput[],
  motherLines: MotherLineInput[],
  deviceId: string,
): void {
  for (const line of milkLines) {
    insertEntity(
      db,
      'production_milk_lines',
      {
        batch_id: batchId,
        supplier_id: line.supplier_id,
        milk_liters: line.milk_liters,
        cost_per_liter: line.cost_per_liter,
      },
      deviceId,
    );
  }
  for (const line of motherLines) {
    insertEntity(
      db,
      'production_mother_lines',
      {
        batch_id: batchId,
        supplier_id: line.supplier_id,
        mother_liters: line.mother_liters,
        cost_per_liter: line.cost_per_liter,
      },
      deviceId,
    );
  }
}

function insertBatchExpenses(
  db: AppDb,
  batchId: string,
  batchDate: string,
  expenses: BatchExpenseInput[],
  deviceId: string,
): void {
  for (const expense of expenses) {
    insertEntity(
      db,
      'expenses',
      {
        batch_id: batchId,
        expense_date: batchDate,
        concept: expense.concept,
        provider: expense.provider,
        quantity: expense.quantity,
        unit: expense.unit,
        unit_price: expense.unit_price,
        total_price: calculateExpenseTotal(expense.quantity, expense.unit_price),
        notes: expense.notes,
      },
      deviceId,
    );
  }
}

export function createProductionBatchWithLines(
  db: AppDb,
  input: EntityInput,
  milkLines: MilkLineInput[],
  motherLines: MotherLineInput[],
  expenseLines: BatchExpenseInput[],
  deviceId: string,
): string {
  const batchId = insertEntity(db, 'production_batches', input, deviceId);
  insertProductionLines(db, batchId, milkLines, motherLines, deviceId);
  insertBatchExpenses(db, batchId, String(input.batch_date), expenseLines, deviceId);
  return batchId;
}

function softDeleteBatchChildren(db: AppDb, id: string, deviceId: string): void {
  for (const table of ['production_milk_lines', 'production_mother_lines', 'expenses'] as EntityTable[]) {
    for (const row of db.activeRows(table)) {
      if (row.batch_id === id) softDeleteEntity(db, table, String(row.id), deviceId);
    }
  }
}

export function updateProductionBatchWithLines(
  db: AppDb,
  id: string,
  input: EntityInput,
  milkLines: MilkLineInput[],
  motherLines: MotherLineInput[],
  expenseLines: BatchExpenseInput[],
  deviceId: string,
): void {
  updateEntity(db, 'production_batches', id, input, deviceId);
  softDeleteBatchChildren(db, id, deviceId);
  insertProductionLines(db, id, milkLines, motherLines, deviceId);
  insertBatchExpenses(db, id, String(input.batch_date), expenseLines, deviceId);
}

export function deleteProductionBatch(db: AppDb, id: string, deviceId: string): void {
  softDeleteEntity(db, 'production_batches', id, deviceId);
  softDeleteBatchChildren(db, id, deviceId);
}

/* ---------- Otros gastos ---------- */

export function listExpenses(db: AppDb): Expense[] {
  return db
    .activeRows('expenses')
    .filter((row) => row.batch_id == null)
    .slice()
    .sort(
      (a, b) =>
        String(b.expense_date ?? '').localeCompare(String(a.expense_date ?? '')) ||
        String(b.id).localeCompare(String(a.id)),
    ) as unknown as Expense[];
}

export function listAllExpenses(db: AppDb): Expense[] {
  return db
    .activeRows('expenses')
    .slice()
    .sort(
      (a, b) =>
        String(b.expense_date ?? '').localeCompare(String(a.expense_date ?? '')) ||
        String(b.id).localeCompare(String(a.id)),
    ) as unknown as Expense[];
}

export function listBatchExpenses(db: AppDb, batchId: string): Expense[] {
  return db
    .activeRows('expenses')
    .filter((row) => row.batch_id === batchId)
    .slice()
    .sort((a, b) => String(a.id).localeCompare(String(b.id))) as unknown as Expense[];
}

export function createExpense(db: AppDb, input: ExpenseInput, deviceId: string): string {
  return insertEntity(
    db,
    'expenses',
    {
      expense_date: input.expense_date,
      concept: input.concept,
      provider: input.provider,
      quantity: input.quantity,
      unit: input.unit,
      unit_price: input.unit_price,
      total_price: calculateExpenseTotal(input.quantity, input.unit_price),
      notes: input.notes,
    },
    deviceId,
  );
}

export function updateExpense(db: AppDb, id: string, input: ExpenseInput, deviceId: string): void {
  updateEntity(
    db,
    'expenses',
    id,
    {
      expense_date: input.expense_date,
      concept: input.concept,
      provider: input.provider,
      quantity: input.quantity,
      unit: input.unit,
      unit_price: input.unit_price,
      total_price: calculateExpenseTotal(input.quantity, input.unit_price),
      notes: input.notes,
    },
    deviceId,
  );
}

export function deleteExpense(db: AppDb, id: string, deviceId: string): void {
  softDeleteEntity(db, 'expenses', id, deviceId);
}

export function clearBusinessMovements(db: AppDb, deviceId: string): void {
  const tables: EntityTable[] = [
    'orders',
    'production_batches',
    'production_milk_lines',
    'production_mother_lines',
    'expenses',
  ];
  for (const table of tables) {
    for (const row of [...db.activeRows(table)]) {
      softDeleteEntity(db, table, String(row.id), deviceId);
    }
  }
}

/* ---------- Resumen, seguimiento e informes ---------- */

export type TodayOrderProgress = {
  goal: number;
  delivered: number;
  pending: number;
  total: number;
  remaining: number;
};

export function getTodayOrderProgress(db: AppDb, date?: string): TodayOrderProgress {
  const targetDate = date || toDateInputValue(new Date());
  const goal = getDailyRetailGoal(db);
  const rows = db
    .activeRows('orders')
    .filter((row) => row.order_date === targetDate);
  let delivered = 0;
  let pending = 0;
  let total = 0;
  for (const row of rows) {
    const quantity = Number(row.quantity ?? 0);
    if (row.status === 'entregado') delivered += quantity;
    if (row.status === 'pendiente') pending += quantity;
    if (row.status !== 'cancelado') total += quantity;
  }
  return { goal, delivered, pending, total, remaining: Math.max(0, goal - total) };
}

export function getProductionOrderBalance(db: AppDb): {
  soldLiters: number;
  producedLiters: number;
  difference: number;
} {
  const soldLiters = db
    .activeRows('orders')
    .filter((row) => row.status !== 'cancelado')
    .reduce((sum, row) => sum + Number(row.volume_liters ?? 0), 0);
  const producedLiters = db
    .activeRows('production_batches')
    .reduce((sum, row) => sum + Number(row.liters_produced ?? 0), 0);
  return { soldLiters, producedLiters, difference: producedLiters - soldLiters };
}

export type DailyReportData = {
  date: string;
  orders: Order[];
  batches: ProductionBatch[];
  milkLines: ProductionMilkLine[];
  motherLines: ProductionMotherLine[];
  expenses: Expense[];
  revenue: number;
  litersSold: number;
  litersProduced: number;
  otherCost: number;
};

export function getDailyReportData(db: AppDb, date: string): DailyReportData {
  const allOrders = listOrders(db);
  const allBatches = listProductionBatches(db);
  const allExpenses = listAllExpenses(db);
  const lines = listProductionLines(db);

  const orders = allOrders.filter((order) => order.order_date === date);
  const batches = allBatches.filter((batch) => batch.batch_date === date);
  const batchIds = new Set(batches.map((batch) => batch.id));
  const expenses = allExpenses.filter((expense) => expense.expense_date === date);
  const revenue = orders
    .filter((order) => order.status !== 'cancelado')
    .reduce((sum, order) => sum + order.total_price, 0);
  const litersSold = orders
    .filter((order) => order.status !== 'cancelado')
    .reduce((sum, order) => sum + order.volume_liters, 0);
  const litersProduced = batches.reduce((sum, batch) => sum + batch.liters_produced, 0);
  const otherCost = expenses.reduce((sum, expense) => sum + expense.total_price, 0);

  return {
    date,
    orders,
    batches,
    milkLines: lines.milk.filter((line) => batchIds.has(line.batch_id)),
    motherLines: lines.mother.filter((line) => batchIds.has(line.batch_id)),
    expenses,
    revenue,
    litersSold,
    litersProduced,
    otherCost,
  };
}

export function getDashboardSummary(db: AppDb): DashboardSummary {
  const dailyRetailGoal = getDailyRetailGoal(db);
  const today = toDateInputValue(new Date());
  const activeOrders = db.activeRows('orders');
  const activeBatches = db.activeRows('production_batches');
  const todayOrders = activeOrders.filter(
    (row) => row.order_date === today && row.status !== 'cancelado',
  );

  let milkCost = 0;
  for (const row of db.activeRows('production_milk_lines')) {
    milkCost += Number(row.milk_liters ?? 0) * Number(row.cost_per_liter ?? 0);
  }
  let motherCost = 0;
  for (const row of db.activeRows('production_mother_lines')) {
    motherCost += Number(row.mother_liters ?? 0) * Number(row.cost_per_liter ?? 0);
  }
  let otherCost = 0;
  for (const row of db.activeRows('expenses')) {
    otherCost += Number(row.total_price ?? 0);
  }

  const revenue = activeOrders
    .filter((row) => row.status !== 'cancelado')
    .reduce((sum, row) => sum + Number(row.total_price ?? 0), 0);
  const litersSold = activeOrders
    .filter((row) => row.status !== 'cancelado')
    .reduce((sum, row) => sum + Number(row.volume_liters ?? 0), 0);
  const litersProduced = activeBatches.reduce(
    (sum, row) => sum + Number(row.liters_produced ?? 0),
    0,
  );
  const productionCost = milkCost + motherCost + otherCost;

  return {
    customers: db.activeRows('customers').length,
    pendingOrders: activeOrders.filter((row) => row.status === 'pendiente').length,
    deliveredOrders: activeOrders.filter((row) => row.status === 'entregado').length,
    todayDelivered: todayOrders.filter((row) => row.status === 'entregado').length,
    todayPending: todayOrders.filter((row) => row.status === 'pendiente').length,
    todayOrders: todayOrders.length,
    litersSold,
    litersProduced,
    revenue,
    milkCost,
    motherCost,
    otherCost,
    productionCost,
    margin: revenue - productionCost,
    dailyRetailGoal,
  };
}
