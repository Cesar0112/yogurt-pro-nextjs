import { SYNC_TABLES, type EntityTable } from './constants';
import type { AppDb, Row, StoredChange } from './store';
import {
  DEVICE_NAME_KEY,
  DEVICE_ROLE_KEY,
  LAST_SYNC_KEY,
  MASTER_IP_KEY,
  SYNC_PORT,
  isSyncChange,
  type DeviceRole,
  type PushResponse,
  type SnapshotResponse,
  type SyncChange,
} from './sync-protocol';

const COLUMNS: Record<string, string[]> = {
  mother_suppliers: ['name', 'phone', 'notes', 'price_per_liter', 'created_at', 'updated_at', 'deleted_at'],
  milk_suppliers: ['name', 'phone', 'notes', 'price_per_liter', 'created_at', 'updated_at', 'deleted_at'],
  customers: [
    'name',
    'phone',
    'price_per_order',
    'is_wholesale',
    'sends_sms',
    'delivery_days',
    'habitual_quantity',
    'notas',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  orders: [
    'customer_id',
    'order_date',
    'status',
    'volume_liters',
    'quantity',
    'unit_price',
    'total_price',
    'notes',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  production_batches: [
    'batch_date',
    'milk_supplier_id',
    'mother_supplier_id',
    'milk_liters',
    'mother_liters',
    'milk_cost_per_liter',
    'mother_cost_per_liter',
    'liters_produced',
    'produced_units',
    'notes',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  production_milk_lines: [
    'batch_id',
    'supplier_id',
    'milk_liters',
    'cost_per_liter',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  production_mother_lines: [
    'batch_id',
    'supplier_id',
    'mother_liters',
    'cost_per_liter',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  expenses: [
    'batch_id',
    'expense_date',
    'concept',
    'provider',
    'quantity',
    'unit',
    'unit_price',
    'total_price',
    'notes',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  app_settings: ['value', 'created_at', 'updated_at', 'deleted_at'],
};

const DELETE_ORDER: EntityTable[] = [
  'app_settings',
  'expenses',
  'production_mother_lines',
  'production_milk_lines',
  'production_batches',
  'orders',
  'customers',
  'milk_suppliers',
  'mother_suppliers',
];

/* ---------- Ajustes del dispositivo ---------- */

export function getSetting(db: AppDb, key: string): string | null {
  return db.getSetting(key);
}

export function setSetting(db: AppDb, key: string, value: string): void {
  db.setSettingRow(key, value);
}

export function getDeviceRole(db: AppDb): DeviceRole | null {
  const value = getSetting(db, DEVICE_ROLE_KEY);
  return value === 'master' || value === 'replica' || value === 'client' ? value : null;
}

export function setDeviceRole(db: AppDb, role: DeviceRole): void {
  setSetting(db, DEVICE_ROLE_KEY, role);
}

export function getMasterIp(db: AppDb): string {
  return getSetting(db, MASTER_IP_KEY) ?? '';
}

export function setMasterIp(db: AppDb, ip: string): void {
  setSetting(db, MASTER_IP_KEY, ip.trim());
}

export function getDeviceName(db: AppDb): string {
  return getSetting(db, DEVICE_NAME_KEY) ?? '';
}

export function setDeviceName(db: AppDb, name: string): void {
  setSetting(db, DEVICE_NAME_KEY, name.trim());
}

/* ---------- Historial de cambios ---------- */

/** Snapshot del estado actual de las tablas de negocio, con bajas lógicas. */
export function getSnapshot(db: AppDb): SyncChange[] {
  const changes: SyncChange[] = [];
  for (const table of SYNC_TABLES) {
    for (const row of db.rows(table)) {
      const id = String(row.id);
      const updatedAt =
        typeof row.updated_at === 'string' ? row.updated_at : '1970-01-01T00:00:00.000Z';
      changes.push({
        change_id: `snapshot:${table}:${id}:${updatedAt}`,
        table_name: table,
        row_id: id,
        operation: 'upsert',
        payload: JSON.stringify(row),
        origin_device_id: 'snapshot',
        created_at: updatedAt,
      });
    }
  }
  return changes;
}

export function getPendingChanges(db: AppDb): SyncChange[] {
  return db.state.syncChanges
    .filter((change) => change.applied_at == null)
    .map((change) => ({
      change_id: change.change_id,
      table_name: change.table_name,
      row_id: change.row_id,
      operation: change.operation,
      payload: change.payload,
      origin_device_id: change.origin_device_id,
      created_at: change.created_at,
    }));
}

function applySingleChange(db: AppDb, change: SyncChange): void {
  const columns = COLUMNS[change.table_name];
  if (!columns) return;
  const rows = db.rows(change.table_name);

  if (change.operation === 'delete') {
    const row = db.find(change.table_name, change.row_id);
    if (row) {
      const now = new Date().toISOString();
      row.deleted_at = row.deleted_at ?? now;
      row.updated_at = now;
    }
    return;
  }

  const payload = JSON.parse(change.payload) as Row;
  const existingIndex = rows.findIndex((row) => String(row.id) === change.row_id);
  const next: Row = existingIndex >= 0 ? rows[existingIndex] : { id: change.row_id };
  if (typeof next.created_at !== 'string') next.created_at = new Date().toISOString();
  for (const column of columns) {
    if (payload[column] === undefined) continue;
    const value = payload[column];
    next[column] =
      value === null || typeof value === 'string' || typeof value === 'number'
        ? value
        : String(value);
  }
  if (existingIndex >= 0) rows[existingIndex] = next;
  else rows.push(next);
}

/** Aplica cambios recibidos (no se guardan en el historial local). */
export function applyChanges(db: AppDb, changes: SyncChange[]): number {
  let applied = 0;
  for (const change of changes) {
    if (!isSyncChange(change)) continue;
    applySingleChange(db, change);
    applied += 1;
  }
  db.persist();
  return applied;
}

/** Reemplaza por completo las tablas de negocio con el snapshot recibido. */
export function replaceDatabaseSnapshot(db: AppDb, changes: SyncChange[]): number {
  for (const table of DELETE_ORDER) db.state.tables[table] = [];
  db.state.syncChanges = [];
  let applied = 0;
  for (const change of changes) {
    if (!isSyncChange(change) || change.operation !== 'upsert') continue;
    applySingleChange(db, change);
    applied += 1;
  }
  db.persist();
  return applied;
}

export function countPendingChanges(db: AppDb): number {
  return db.state.syncChanges.filter((change) => change.applied_at == null).length;
}

export function clearChangeHistory(db: AppDb): void {
  db.state.syncChanges = [];
  db.persist();
}

/* ---------- Comunicación con el maestro por red local ---------- */

function baseUrl(ip: string): string {
  const clean = ip.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return `http://${clean}:${SYNC_PORT}`;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const json = (await response.json()) as T & { error?: string };
    if (!response.ok) throw new Error(json?.error ?? `Error HTTP ${response.status}`);
    return json;
  } finally {
    clearTimeout(timeout);
  }
}

export async function checkMaster(ip: string): Promise<boolean> {
  try {
    const response = await requestJson<{ ok: boolean }>(`${baseUrl(ip)}/health`);
    return response.ok === true;
  } catch {
    return false;
  }
}

export async function pushChanges(db: AppDb, masterIp: string): Promise<number> {
  const changes = getPendingChanges(db);
  if (changes.length === 0) return 0;
  const response = await requestJson<PushResponse>(`${baseUrl(masterIp)}/changes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes }),
  });
  const sent = new Set(changes.map((change) => change.change_id));
  db.state.syncChanges = db.state.syncChanges.filter((change) => !sent.has(change.change_id));
  db.persist();
  return response.received;
}

export async function pullSnapshot(db: AppDb, masterIp: string): Promise<number> {
  const response = await requestJson<SnapshotResponse>(`${baseUrl(masterIp)}/snapshot`);
  if (!Array.isArray(response.changes)) {
    throw new Error('El maestro devolvió un snapshot inválido');
  }
  const applied = applyChanges(db, response.changes);
  setSetting(db, LAST_SYNC_KEY, new Date().toISOString());
  return applied;
}

export async function syncWithMaster(db: AppDb): Promise<number> {
  const masterIp = getMasterIp(db);
  if (!masterIp) throw new Error('Configura la IP del maestro primero');
  await pushChanges(db, masterIp);
  return pullSnapshot(db, masterIp);
}

export type { StoredChange };
