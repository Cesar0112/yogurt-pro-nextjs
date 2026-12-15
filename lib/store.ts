import {
  DAILY_RETAIL_GOAL_KEY,
  DEFAULT_YOGURT_PRICE_KEY,
  SYNC_TABLES,
  type EntityTable,
} from './constants';

export type Row = Record<string, unknown>;

export type StoredChange = {
  change_id: string;
  table_name: EntityTable;
  row_id: string;
  operation: 'upsert' | 'delete';
  payload: string;
  origin_device_id: string;
  created_at: string;
  applied_at: string | null;
};

type State = {
  tables: Record<EntityTable, Row[]>;
  deviceSettings: Record<string, string>;
  syncChanges: StoredChange[];
};

const STORAGE_KEY = 'yogurt-pro-web-db-v1';

function nowIso(): string {
  return new Date().toISOString();
}

function emptyState(): State {
  const tables = {} as Record<EntityTable, Row[]>;
  for (const table of SYNC_TABLES) tables[table] = [];
  const ts = nowIso();
  tables.app_settings.push(
    {
      id: DEFAULT_YOGURT_PRICE_KEY,
      value: '0',
      created_at: ts,
      updated_at: ts,
      deleted_at: null,
    },
    {
      id: DAILY_RETAIL_GOAL_KEY,
      value: '0',
      created_at: ts,
      updated_at: ts,
      deleted_at: null,
    },
  );
  return { tables, deviceSettings: {}, syncChanges: [] };
}

function normalizeState(raw: unknown): State {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Partial<State>;
  for (const table of SYNC_TABLES) {
    const rows = data.tables?.[table];
    if (Array.isArray(rows)) base.tables[table] = rows as Row[];
  }
  if (data.deviceSettings && typeof data.deviceSettings === 'object') {
    base.deviceSettings = { ...data.deviceSettings };
  }
  if (Array.isArray(data.syncChanges)) {
    base.syncChanges = data.syncChanges as StoredChange[];
  }
  return base;
}

/**
 * Almacén local del navegador. Sustituye a la base SQLite de la app nativa:
 * guarda las mismas tablas de negocio, los ajustes del dispositivo y el
 * historial de cambios pendientes en localStorage.
 */
export class AppDb {
  state: State;

  constructor(state?: State) {
    this.state = state ?? emptyState();
  }

  static open(): AppDb {
    if (typeof window === 'undefined') return new AppDb();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return new AppDb(raw ? normalizeState(JSON.parse(raw)) : undefined);
    } catch {
      return new AppDb();
    }
  }

  persist(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Sin espacio o sin almacenamiento: los datos siguen en memoria.
    }
  }

  rows(table: EntityTable): Row[] {
    return this.state.tables[table];
  }

  activeRows(table: EntityTable): Row[] {
    return this.state.tables[table].filter((row) => row.deleted_at == null);
  }

  find(table: EntityTable, id: string): Row | undefined {
    return this.state.tables[table].find((row) => String(row.id) === id);
  }

  newId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
      const random = (Math.random() * 16) | 0;
      const value = char === 'x' ? random : (random & 0x3) | 0x8;
      return value.toString(16);
    });
  }

  getSetting(key: string): string | null {
    const value = this.state.deviceSettings[key];
    return value === undefined ? null : value;
  }

  setSettingRow(key: string, value: string): void {
    this.state.deviceSettings[key] = value;
    this.persist();
  }

  recordChange(change: StoredChange): void {
    const index = this.state.syncChanges.findIndex(
      (item) => item.change_id === change.change_id,
    );
    if (index >= 0) this.state.syncChanges[index] = change;
    else this.state.syncChanges.push(change);
  }
}

let singleton: AppDb | null = null;

/** Instancia única del almacén en el navegador. */
export function getDb(): AppDb {
  if (!singleton) singleton = AppDb.open();
  return singleton;
}
