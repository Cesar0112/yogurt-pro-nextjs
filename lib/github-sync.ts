import type { AppDb, Row } from './store';
import type { AvailabilityDay } from './availability-types';
import { normalizeCustomerName } from './customer-name';
import { toFileTimeStamp } from './format';
import {
  applyChanges,
  getDeviceName,
  getSetting,
  getSnapshot,
  replaceDatabaseSnapshot,
  setSetting,
} from './sync';
import {
  GITHUB_BRANCH_KEY,
  GITHUB_REPO_URL_KEY,
  GITHUB_TOKEN_KEY,
  GITHUB_USER_KEY,
  LAST_SYNC_KEY,
  isSyncChange,
  type DeviceRole,
  type SyncChange,
} from './sync-protocol';
import type { EntityTable } from './constants';

export const MASTER_JSON_FILE = 'master-json.json';
export const AVAILABILITY_JSON_FILE = 'disponibilidad.json';

export type AvailabilityPayload = {
  app: 'Yogurt Pro';
  kind: 'availability';
  generatedAt: string;
  days: AvailabilityDay[];
};

export type GithubConfig = {
  repoUrl: string;
  user: string;
  token: string;
  /** Rama a usar. Vacío = rama por defecto del repositorio. */
  branch: string;
};

export type GithubFile = {
  name: string;
  path: string;
  sha: string;
  size: number;
};

export type GithubPublishResult = {
  path: string;
  size: number;
};

export type GithubSyncResult = {
  sourceName: string;
  customersAdded: number;
  customersSkipped: number;
  ordersAdded: number;
  ordersSkipped: number;
  errors: number;
  fileDeleted?: boolean;
  deleteError?: string;
};

const API_URL = 'https://api.github.com';
const TIMEOUT_MS = 20_000;

export class GithubRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GithubRequestError';
  }
}

export function getGithubConfig(db: AppDb): GithubConfig {
  return {
    repoUrl: getSetting(db, GITHUB_REPO_URL_KEY) ?? '',
    user: getSetting(db, GITHUB_USER_KEY) ?? '',
    token: getSetting(db, GITHUB_TOKEN_KEY) ?? '',
    branch: getSetting(db, GITHUB_BRANCH_KEY) ?? '',
  };
}

export function setGithubConfig(db: AppDb, config: GithubConfig): void {
  setSetting(db, GITHUB_REPO_URL_KEY, config.repoUrl.trim());
  setSetting(db, GITHUB_USER_KEY, config.user.trim());
  setSetting(db, GITHUB_TOKEN_KEY, config.token.trim());
  setSetting(db, GITHUB_BRANCH_KEY, config.branch.trim());
}

export function isGithubConfigured(config: GithubConfig): boolean {
  return Boolean(config.repoUrl.trim() && config.user.trim() && config.token.trim());
}

export function markGithubActivity(db: AppDb): void {
  setSetting(db, LAST_SYNC_KEY, new Date().toISOString());
}

export function isJsonFile(file: GithubFile): boolean {
  return file.name.toLowerCase().endsWith('.json');
}

function assertConfig(config: GithubConfig): void {
  if (!isGithubConfigured(config)) {
    throw new Error(
      'Configura la URL del repositorio, el usuario y el token de acceso en Configuración.',
    );
  }
}

function parseRepo(config: GithubConfig): { owner: string; repo: string } {
  const cleaned = config.repoUrl.trim().replace(/\.git$/, '').replace(/\/+$/, '');
  let owner = config.user.trim();
  let repo = '';

  const urlMatch = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)/i.exec(cleaned);
  const shortMatch = /^github\.com\/([^/]+)\/([^/]+)/i.exec(cleaned);
  const match = urlMatch ?? shortMatch;
  if (match) {
    owner = match[1];
    repo = match[2];
  } else {
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length >= 2) {
      owner = parts[0];
      repo = parts[1];
    } else {
      repo = parts[0] ?? '';
    }
  }

  repo = repo.replace(/\.git$/, '');
  if (!owner || !repo) {
    throw new Error('La URL del repositorio debe ser https://github.com/usuario/repositorio.');
  }
  return { owner, repo };
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

function branchQuery(config: GithubConfig): string {
  const branch = config.branch.trim();
  return branch ? `?ref=${encodeURIComponent(branch)}` : '';
}

function describeHttpError(status: number, data: unknown): string {
  const message =
    data && typeof data === 'object' && 'message' in data && typeof data.message === 'string'
      ? data.message
      : '';
  if (status === 401) return 'Token de GitHub inválido. Revisa el token de acceso.';
  if (status === 403) {
    return `Sin permisos en GitHub o límite de la API alcanzado.${message ? ` ${message}` : ''}`;
  }
  if (status === 404) {
    return 'No se encontró el repositorio o la ruta indicada. Revisa la URL y el token.';
  }
  if (status === 422) {
    if (/"?sha"?/i.test(message)) {
      return 'GitHub rechazó la operación: el archivo ya existe en esa rama, pero no se pudo leer su identificador (sha) antes de guardar. Revisa la rama configurada y el permiso Contenidos (lectura y escritura) del token.';
    }
    return `GitHub rechazó la operación: ${message || 'revisa la configuración del repositorio.'}`;
  }
  return message || `Error HTTP ${status} al comunicarse con GitHub.`;
}

async function githubRequest(
  config: GithubConfig,
  path: string,
  init: { method?: string; body?: string; accept?: string } = {},
): Promise<{ status: number; data: unknown }> {
  assertConfig(config);
  const { owner, repo } = parseRepo(config);
  const method = init.method ?? 'GET';
  const suffix = method === 'GET' || method === 'HEAD' ? branchQuery(config) : '';
  const url = `${API_URL}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodePath(path)}${suffix}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        Accept: init.accept ?? 'application/vnd.github+json',
        Authorization: `Bearer ${config.token.trim()}`,
        'X-GitHub-Api-Version': '2026-03-10',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body,
      signal: controller.signal,
    });
    const text = await response.text();
    let data: unknown = null;
    if (text) {
      const wantsRaw = init.accept === 'application/vnd.github.raw+json';
      if (wantsRaw) {
        data = text;
      } else {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }
    }
    if (!response.ok) {
      throw new GithubRequestError(response.status, describeHttpError(response.status, data));
    }
    return { status: response.status, data };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('La solicitud a GitHub tardó demasiado. Revisa tu conexión a internet.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function listGithubFiles(config: GithubConfig): Promise<GithubFile[]> {
  assertConfig(config);
  const { data } = await githubRequest(config, '');
  if (!Array.isArray(data)) {
    throw new Error('GitHub no devolvió un listado de archivos válido.');
  }
  return data
    .filter((item: unknown) => {
      if (!item || typeof item !== 'object') return false;
      const file = item as Record<string, unknown>;
      return file.type === 'file' && typeof file.name === 'string';
    })
    .map((item: unknown) => {
      const file = item as Record<string, unknown>;
      return {
        name: String(file.name),
        path: String(file.path ?? file.name),
        sha: String(file.sha ?? ''),
        size: Number(file.size ?? 0),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function downloadGithubFile(config: GithubConfig, path: string): Promise<string> {
  const { data } = await githubRequest(config, path, {
    accept: 'application/vnd.github.raw+json',
  });
  if (typeof data !== 'string') {
    throw new Error('No se pudo leer el contenido del archivo seleccionado.');
  }
  return data;
}

export async function uploadGithubFile(
  config: GithubConfig,
  path: string,
  content: string,
): Promise<GithubPublishResult> {
  let sha: string | undefined;
  try {
    const existing = await githubRequest(config, path);
    if (existing.data && typeof existing.data === 'object') {
      const file = existing.data as Record<string, unknown>;
      if (typeof file.sha === 'string' && file.sha) sha = file.sha;
    }
    if (!sha) {
      throw new Error(
        `GitHub no devolvió el identificador (sha) de ${path}. Revisa la URL del repositorio y la rama configurada.`,
      );
    }
  } catch (error) {
    if (!(error instanceof GithubRequestError && error.status === 404)) throw error;
  }

  const branch = config.branch.trim();
  await githubRequest(config, path, {
    method: 'PUT',
    body: JSON.stringify({
      message: `Yogurt Pro: actualizar ${path}`,
      content: toBase64(content),
      ...(sha ? { sha } : {}),
      ...(branch ? { branch } : {}),
    }),
  });

  return { path, size: new TextEncoder().encode(content).length };
}

export async function deleteGithubFile(
  config: GithubConfig,
  path: string,
  sha: string,
): Promise<void> {
  assertConfig(config);
  if (!sha) {
    throw new Error('GitHub no devolvió el identificador del archivo a borrar.');
  }
  const branch = config.branch.trim();
  await githubRequest(config, path, {
    method: 'DELETE',
    body: JSON.stringify({
      message: `Yogurt Pro: eliminar ${path}`,
      sha,
      ...(branch ? { branch } : {}),
    }),
  });
}

/** El maestro publica todas las tablas de negocio en master-json.json. */
export async function publishMasterData(
  db: AppDb,
  deviceId: string,
): Promise<GithubPublishResult> {
  const config = getGithubConfig(db);
  assertConfig(config);
  const changes = getSnapshot(db);
  const deviceName = getDeviceName(db);
  const payload = {
    app: 'Yogurt Pro',
    kind: 'master',
    generatedAt: new Date().toISOString(),
    deviceId,
    deviceName,
    changes,
  };
  return uploadGithubFile(config, MASTER_JSON_FILE, JSON.stringify(payload));
}

/** Un dispositivo secundario publica sólo clientes y pedidos. */
export async function publishDeviceData(
  db: AppDb,
  deviceId: string,
): Promise<GithubPublishResult> {
  const config = getGithubConfig(db);
  assertConfig(config);
  const customers = db
    .activeRows('customers')
    .slice()
    .sort((a, b) => String(a.name).localeCompare(String(b.name)) || String(a.id).localeCompare(String(b.id)));
  const orders = db
    .activeRows('orders')
    .slice()
    .sort(
      (a, b) =>
        String(b.order_date).localeCompare(String(a.order_date)) ||
        String(b.id).localeCompare(String(a.id)),
    );
  const deviceName = getDeviceName(db);
  const stamp = toFileTimeStamp(new Date());
  const name = deviceName.trim() || 'Secundario';
  const safeName = name.replace(/[^a-zA-Z0-9-]/g, '-').replace(/-+/g, '-').slice(0, 40);
  const path = `pedidos-${safeName}-${stamp}.json`;
  const payload = {
    app: 'Yogurt Pro',
    kind: 'device',
    generatedAt: new Date().toISOString(),
    deviceId,
    deviceName: name,
    customers,
    orders,
  };
  return uploadGithubFile(config, path, JSON.stringify(payload));
}

/** El maestro publica la ventana de 7 días con los días y cupos habilitados. */
export async function publishAvailability(
  config: GithubConfig,
  days: AvailabilityDay[],
): Promise<GithubPublishResult> {
  assertConfig(config);
  const payload: AvailabilityPayload = {
    app: 'Yogurt Pro',
    kind: 'availability',
    generatedAt: new Date().toISOString(),
    days,
  };
  return uploadGithubFile(config, AVAILABILITY_JSON_FILE, JSON.stringify(payload));
}

/** Los clientes obtienen la disponibilidad automáticamente desde GitHub. */
export async function downloadAvailability(config: GithubConfig): Promise<AvailabilityPayload> {
  const raw = await downloadGithubFile(config, AVAILABILITY_JSON_FILE);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('disponibilidad.json no contiene JSON válido.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El formato de disponibilidad.json no es reconocido.');
  }
  const data = parsed as Record<string, unknown>;
  if (!Array.isArray(data.days)) {
    throw new Error('disponibilidad.json no contiene días válidos.');
  }
  const days: AvailabilityDay[] = data.days
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const ordersByCustomer: Record<string, number> = {};
      if (item.ordersByCustomer && typeof item.ordersByCustomer === 'object') {
        for (const [key, value] of Object.entries(item.ordersByCustomer as Record<string, unknown>)) {
          const qty = Math.max(0, Math.floor(Number(value) || 0));
          if (key && qty > 0) ordersByCustomer[key] = qty;
        }
      }
      return {
        date: typeof item.date === 'string' ? item.date.slice(0, 10) : '',
        enabled: item.enabled === true,
        capacity: Number.isFinite(Number(item.capacity))
          ? Math.max(0, Math.floor(Number(item.capacity)))
          : 0,
        ...(Object.keys(ordersByCustomer).length > 0 ? { ordersByCustomer } : {}),
      };
    })
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day.date));
  if (days.length === 0) {
    throw new Error('disponibilidad.json no tiene fechas habilitadas.');
  }
  return {
    app: 'Yogurt Pro',
    kind: 'availability',
    generatedAt: typeof data.generatedAt === 'string' ? data.generatedAt : '',
    days,
  };
}

/** Filas de clientes/clientes+pedidos del snapshot publicado por el maestro. */
export async function listMasterRows(
  config: GithubConfig,
  table: 'customers' | 'orders',
): Promise<Row[]> {
  const raw = await downloadGithubFile(config, MASTER_JSON_FILE);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('master-json.json no contiene JSON válido.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El formato de master-json.json no es reconocido.');
  }
  const data = parsed as Record<string, unknown>;
  if (!Array.isArray(data.changes)) {
    throw new Error('master-json.json no contiene un snapshot válido.');
  }
  return rowsFromPayload(data)
    .filter((item) => item.table === table)
    .map((item) => item.row);
}

/** El cliente envía su pedido como un archivo nuevo que el maestro procesa y borra. */
export async function publishClientOrder(
  config: GithubConfig,
  customerName: string,
  customer: Row,
  order: Row,
): Promise<GithubPublishResult> {
  assertConfig(config);
  const name = customerName.trim() || 'Cliente';
  const safeName = name.replace(/[^a-zA-Z0-9-]/g, '-').replace(/-+/g, '-').slice(0, 40);
  const path = `pedidos-cliente-${safeName}-${toFileTimeStamp(new Date())}.json`;
  const payload = {
    app: 'Yogurt Pro',
    kind: 'device',
    generatedAt: new Date().toISOString(),
    deviceName: name,
    customers: [customer],
    orders: [order],
  };
  return uploadGithubFile(config, path, JSON.stringify(payload));
}

function isRow(value: unknown): value is Row {
  return Boolean(value && typeof value === 'object');
}

function customerIdentityKeys(name: unknown, phone: unknown, notas: unknown): string[] {
  const normalizedName = typeof name === 'string' ? normalizeCustomerName(name) : '';
  if (!normalizedName) return [];
  const digits = typeof phone === 'string' ? phone.replace(/\D/g, '') : '';
  const normalizedNotas = typeof notas === 'string' ? normalizeCustomerName(notas) : '';

  if (normalizedNotas) {
    return digits
      ? [`${normalizedName}|${digits}|${normalizedNotas}`, `${normalizedName}|${normalizedNotas}`]
      : [`${normalizedName}|${normalizedNotas}`];
  }
  return digits ? [`${normalizedName}|${digits}`] : [normalizedName];
}

function findExistingCustomerId(
  keys: string[],
  byIdentity: Map<string, string>,
): string | undefined {
  for (const key of keys) {
    const match = byIdentity.get(key);
    if (match) return match;
  }
  return undefined;
}

function normalizeDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
}

function rowsFromPayload(data: Record<string, unknown>): { table: EntityTable; row: Row }[] {
  const rows: { table: EntityTable; row: Row }[] = [];

  if (Array.isArray(data.customers) || Array.isArray(data.orders)) {
    for (const row of Array.isArray(data.customers) ? data.customers : []) {
      if (isRow(row) && row.deleted_at == null) rows.push({ table: 'customers', row });
    }
    for (const row of Array.isArray(data.orders) ? data.orders : []) {
      if (isRow(row) && row.deleted_at == null) rows.push({ table: 'orders', row });
    }
    return rows;
  }

  if (Array.isArray(data.changes)) {
    for (const change of data.changes) {
      if (!change || typeof change !== 'object') continue;
      const item = change as Record<string, unknown>;
      if (item.operation !== 'upsert' || typeof item.payload !== 'string') continue;
      if (item.table_name !== 'customers' && item.table_name !== 'orders') continue;
      try {
        const row = JSON.parse(item.payload);
        if (isRow(row) && row.deleted_at == null) {
          rows.push({ table: item.table_name, row });
        }
      } catch {
        // Se ignoran las filas que no se puedan interpretar.
      }
    }
  }

  return rows;
}

type MergeStats = {
  customersAdded: number;
  customersSkipped: number;
  ordersAdded: number;
  ordersSkipped: number;
  errors: number;
  applied: number;
};

function mergeIncomingRows(
  db: AppDb,
  incoming: { table: EntityTable; row: Row }[],
  sourceName: string,
): MergeStats {
  const localCustomers = db.activeRows('customers');
  const localOrders = db.activeRows('orders');

  const customersByIdentity = new Map<string, string>();
  const localCustomerIds = new Set<string>();
  for (const row of localCustomers) {
    const id = String(row.id);
    localCustomerIds.add(id);
    for (const key of customerIdentityKeys(row.name, row.phone, row.notas)) {
      if (!customersByIdentity.has(key)) customersByIdentity.set(key, id);
    }
  }
  const orderKeys = new Set(
    localOrders.map((row) => `${String(row.customer_id)}|${normalizeDate(row.order_date)}`),
  );

  const sourceToLocalCustomer = new Map<string, string>();
  const changes: SyncChange[] = [];
  const now = new Date().toISOString();
  let customersIncoming = 0;
  let customersAdded = 0;
  let ordersAdded = 0;
  let ordersSkipped = 0;
  let ordersWithoutCustomer = 0;
  let invalidRows = 0;

  for (const { row } of incoming.filter((item) => item.table === 'customers')) {
    customersIncoming += 1;
    const sourceId = String(row.id ?? '');
    const keys = customerIdentityKeys(row.name, row.phone, row.notas);
    if (keys.length === 0) {
      invalidRows += 1;
      continue;
    }
    const matched = findExistingCustomerId(keys, customersByIdentity);
    if (matched) {
      sourceToLocalCustomer.set(sourceId, matched);
      continue;
    }
    const newId = db.newId();
    sourceToLocalCustomer.set(sourceId, newId);
    localCustomerIds.add(newId);
    for (const key of keys) {
      if (!customersByIdentity.has(key)) customersByIdentity.set(key, newId);
    }
    customersAdded += 1;
    changes.push({
      change_id: db.newId(),
      table_name: 'customers',
      row_id: newId,
      operation: 'upsert',
      payload: JSON.stringify(row),
      origin_device_id: sourceName,
      created_at: now,
    });
  }

  for (const { row } of incoming.filter((item) => item.table === 'orders')) {
    const sourceCustomerId = String(row.customer_id ?? '');
    const customerId = sourceToLocalCustomer.get(sourceCustomerId) ?? sourceCustomerId;
    const date = normalizeDate(row.order_date);
    if (!customerId || !localCustomerIds.has(customerId) || !date) {
      ordersWithoutCustomer += 1;
      continue;
    }
    const key = `${customerId}|${date}`;
    if (orderKeys.has(key)) {
      ordersSkipped += 1;
      continue;
    }
    orderKeys.add(key);
    ordersAdded += 1;
    changes.push({
      change_id: db.newId(),
      table_name: 'orders',
      row_id: db.newId(),
      operation: 'upsert',
      payload: JSON.stringify({ ...row, customer_id: customerId }),
      origin_device_id: sourceName,
      created_at: now,
    });
  }

  const applied = changes.length > 0 ? applyChanges(db, changes) : 0;
  return {
    customersAdded,
    customersSkipped: customersIncoming - customersAdded - invalidRows,
    ordersAdded,
    ordersSkipped,
    errors: ordersWithoutCustomer + invalidRows + (changes.length - applied),
    applied,
  };
}

/** El maestro descarga un archivo de un secundario e incorpora clientes y pedidos nuevos. */
export async function syncFromGithubFile(
  db: AppDb,
  config: GithubConfig,
  file: GithubFile,
  deviceId: string,
): Promise<GithubSyncResult> {
  assertConfig(config);
  const path = file.path;
  const raw = await downloadGithubFile(config, path);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('El archivo seleccionado no contiene JSON válido.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El formato del archivo no es reconocido.');
  }
  const data = parsed as Record<string, unknown>;
  const sourceName =
    (typeof data.deviceName === 'string' && data.deviceName.trim()) ||
    (typeof data.deviceId === 'string' && data.deviceId) ||
    'GitHub';
  const incoming = rowsFromPayload(data);
  if (incoming.length === 0) {
    throw new Error('El archivo no contiene clientes ni pedidos para sincronizar.');
  }

  const stats = mergeIncomingRows(db, incoming, sourceName);

  await publishMasterData(db, deviceId);
  markGithubActivity(db);

  let fileDeleted = false;
  let deleteError: string | undefined;
  if (path !== MASTER_JSON_FILE) {
    try {
      await deleteGithubFile(config, path, file.sha);
      fileDeleted = true;
    } catch (error) {
      deleteError = error instanceof Error ? error.message : 'No se pudo borrar el archivo';
    }
  }

  return {
    sourceName,
    customersAdded: stats.customersAdded,
    customersSkipped: stats.customersSkipped,
    ordersAdded: stats.ordersAdded,
    ordersSkipped: stats.ordersSkipped,
    errors: stats.errors,
    fileDeleted,
    deleteError,
  };
}

/** Los secundarios se actualizan únicamente desde master-json.json. */
export async function syncFromMasterJson(
  db: AppDb,
  config: GithubConfig,
): Promise<GithubSyncResult> {
  assertConfig(config);
  const raw = await downloadGithubFile(config, MASTER_JSON_FILE);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('master-json.json no contiene JSON válido.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El formato de master-json.json no es reconocido.');
  }
  const data = parsed as Record<string, unknown>;
  if (!Array.isArray(data.changes)) {
    throw new Error('master-json.json no contiene un snapshot válido.');
  }

  const changes: SyncChange[] = data.changes
    .filter(isSyncChange)
    .filter((change) => change.operation === 'upsert');
  if (changes.length === 0) {
    throw new Error('master-json.json no tiene registros para aplicar.');
  }

  const applied = replaceDatabaseSnapshot(db, changes);
  markGithubActivity(db);

  const sourceName = (typeof data.deviceName === 'string' && data.deviceName.trim()) || 'Maestro';
  return {
    sourceName,
    customersAdded: changes.filter((change) => change.table_name === 'customers').length,
    customersSkipped: 0,
    ordersAdded: changes.filter((change) => change.table_name === 'orders').length,
    ordersSkipped: 0,
    errors: changes.length - applied,
  };
}

export type AutoSyncResult = {
  filesProcessed: number;
  customersAdded: number;
  ordersAdded: number;
  ordersSkipped: number;
  errors: number;
};

function sourceNameFrom(data: Record<string, unknown>, fallback: string): string {
  const name =
    (typeof data.deviceName === 'string' && data.deviceName.trim()) ||
    (typeof data.deviceId === 'string' && data.deviceId) ||
    '';
  return name || fallback;
}

/** Sincronización automática al abrir Pedidos. */
export async function autoSyncOrdersFromGithub(
  db: AppDb,
  config: GithubConfig,
  role: DeviceRole,
  deviceId: string,
): Promise<AutoSyncResult> {
  assertConfig(config);
  const result: AutoSyncResult = {
    filesProcessed: 0,
    customersAdded: 0,
    ordersAdded: 0,
    ordersSkipped: 0,
    errors: 0,
  };

  const consume = async (raw: string, fallback: string): Promise<void> => {
    const data = JSON.parse(raw) as Record<string, unknown>;
    const incoming = rowsFromPayload(data);
    if (incoming.length === 0) {
      result.errors += 1;
      return;
    }
    const stats = mergeIncomingRows(db, incoming, sourceNameFrom(data, fallback));
    result.filesProcessed += 1;
    result.customersAdded += stats.customersAdded;
    result.ordersAdded += stats.ordersAdded;
    result.ordersSkipped += stats.ordersSkipped;
    result.errors += stats.errors;
  };

  if (role === 'master') {
    const files = (await listGithubFiles(config)).filter(
      (file) => isJsonFile(file) && file.name.startsWith('pedidos-'),
    );
    for (const file of files) {
      try {
        await consume(await downloadGithubFile(config, file.path), file.name);
        try {
          await deleteGithubFile(config, file.path, file.sha);
        } catch {
          result.errors += 1;
        }
      } catch {
        result.errors += 1;
      }
    }
    await publishMasterData(db, deviceId);
    markGithubActivity(db);
    return result;
  }

  try {
    await consume(await downloadGithubFile(config, MASTER_JSON_FILE), 'Maestro');
  } catch {
    result.errors += 1;
  }
  try {
    const files = (await listGithubFiles(config)).filter(
      (file) => isJsonFile(file) && file.name.startsWith('pedidos-'),
    );
    for (const file of files) {
      try {
        await consume(await downloadGithubFile(config, file.path), file.name);
      } catch {
        result.errors += 1;
      }
    }
  } catch {
    result.errors += 1;
  }
  markGithubActivity(db);
  return result;
}

/** Publicación inmediata tras crear, editar o borrar pedidos. */
export async function autoPublishOrders(
  db: AppDb,
  role: DeviceRole,
  deviceId: string,
): Promise<void> {
  const config = getGithubConfig(db);
  if (!isGithubConfigured(config)) return;
  if (role === 'master') {
    await publishMasterData(db, deviceId);
  } else if (role === 'replica') {
    await publishDeviceData(db, deviceId);
  } else {
    return;
  }
  markGithubActivity(db);
}
