import {
  backendBootstrap,
  getBackendConfig,
  isBackendBootstrapFresh,
  setBackendLastSync,
} from './backend-api';
import { SYNC_TABLES } from './constants';
import type { AppDb, Row } from './store';

/**
 * Descarga el estado completo del negocio desde el backend
 * (`GET /api/v1/bootstrap`) y reemplaza las tablas locales del navegador.
 * Los ajustes propios del dispositivo (rol, nombre, conexiones) no se tocan.
 */

const DAY_NAMES: Record<string, number> = {
  lunes: 1,
  martes: 2,
  miercoles: 3,
  miércoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
  sábado: 6,
  domingo: 7,
};

function toFlag(value: unknown): number {
  return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0;
}

/** El backend guarda los días como lista de nombres o números; la app usa [1..7]. */
function normalizeDeliveryDays(value: unknown): string {
  let list: unknown[] = [];
  if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === 'string' && value.trim()) {
    const text = value.trim();
    if (text.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    } else {
      list = text.split(',');
    }
  }
  const days = list
    .map((item) => {
      if (typeof item === 'number') return item;
      const text = String(item).trim().toLowerCase();
      const numeric = Number(text);
      if (Number.isInteger(numeric)) return numeric;
      return DAY_NAMES[text] ?? 0;
    })
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);
  return JSON.stringify([...new Set(days)].sort((a, b) => a - b));
}

function normalizeRow(table: string, raw: Row): Row {
  const row: Row = { ...raw };
  if (row.deleted_at === undefined) row.deleted_at = null;
  if (row.created_at === undefined) row.created_at = new Date().toISOString();
  if (row.updated_at === undefined) row.updated_at = row.created_at;

  if (table === 'customers') {
    row.is_wholesale = toFlag(row.is_wholesale);
    row.sends_sms = toFlag(row.sends_sms);
    row.delivery_days = normalizeDeliveryDays(row.delivery_days);
    const quantity = Number(row.habitual_quantity);
    row.habitual_quantity = Number.isInteger(quantity) && quantity >= 1 ? quantity : 1;
    if (row.notas === undefined) row.notas = null;
  }
  return row;
}

export type BootstrapResult = {
  serverCursor?: number;
  counts: Record<string, number>;
  total: number;
};

export async function pullBackendBootstrapIfNeeded(
  db: AppDb,
  force = false,
): Promise<BootstrapResult | null> {
  if (!force && isBackendBootstrapFresh()) return null;
  return pullBackendBootstrap(db);
}

export async function pullBackendBootstrap(db: AppDb): Promise<BootstrapResult> {
  if (!getBackendConfig().token) {
    throw new Error('El backend no está conectado. Conéctalo en Configuración.');
  }
  const result = await backendBootstrap();
  if (!result || typeof result !== 'object' || !result.tables) {
    throw new Error('El backend no devolvió los datos esperados (bootstrap).');
  }

  const counts: Record<string, number> = {};
  let total = 0;
  for (const table of SYNC_TABLES) {
    const incoming = Array.isArray(result.tables[table]) ? result.tables[table] : [];
    db.state.tables[table] = incoming.map((raw) => normalizeRow(table, raw as Row));
    counts[table] = incoming.length;
    total += incoming.length;
  }
  // El servidor es la fuente de verdad: se descarta el historial de cambios local.
  db.state.syncChanges = [];
  db.persist();
  setBackendLastSync(new Date().toISOString());

  return { serverCursor: result.server_cursor, counts, total };
}
