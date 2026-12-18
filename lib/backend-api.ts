/**
 * Cliente de la API del backend (colección Bruno "Yogurt Pro API").
 *
 * Se usa desde el navegador: el backend permite CORS y la conexión
 * (URL, correo, contraseña y token) se guarda solo en este dispositivo,
 * igual que la conexión de GitHub.
 */

export const DEFAULT_BACKEND_URL =
  'https://backend-yogourt-sincronization-production.up.railway.app';

export type BackendRole = 'master' | 'replica' | 'client';

export type BackendUser = {
  id: string;
  email: string;
  name: string;
  role: BackendRole;
  active: boolean;
  customer_id?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type BackendConfig = {
  url: string;
  email: string;
  password: string;
  token: string;
  user: BackendUser | null;
};

const KEYS = {
  url: 'yp_backend_url',
  email: 'yp_backend_email',
  password: 'yp_backend_password',
  token: 'yp_backend_token',
  user: 'yp_backend_user',
  lastSync: 'yp_backend_last_sync',
} as const;

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function read(key: string): string {
  return storage()?.getItem(key) ?? '';
}

function write(key: string, value: string): void {
  storage()?.setItem(key, value);
}

function remove(key: string): void {
  storage()?.removeItem(key);
}

export function normalizeBackendUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function getBackendConfig(): BackendConfig {
  let user: BackendUser | null = null;
  const rawUser = read(KEYS.user);
  if (rawUser) {
    try {
      user = JSON.parse(rawUser) as BackendUser;
    } catch {
      user = null;
    }
  }
  return {
    url: read(KEYS.url) || DEFAULT_BACKEND_URL,
    email: read(KEYS.email),
    password: read(KEYS.password),
    token: read(KEYS.token),
    user,
  };
}

export function saveBackendConfig(next: Partial<BackendConfig>): void {
  if (next.url !== undefined) write(KEYS.url, normalizeBackendUrl(next.url) || DEFAULT_BACKEND_URL);
  if (next.email !== undefined) write(KEYS.email, next.email.trim());
  if (next.password !== undefined) write(KEYS.password, next.password);
  if (next.token !== undefined) write(KEYS.token, next.token);
  if (next.user !== undefined) {
    if (next.user) write(KEYS.user, JSON.stringify(next.user));
    else remove(KEYS.user);
  }
}

export function clearBackendSession(): void {
  remove(KEYS.token);
  remove(KEYS.user);
  remove(KEYS.lastSync);
}

export function isBackendConnected(): boolean {
  return Boolean(read(KEYS.token));
}

export function getBackendLastSync(): string | null {
  return read(KEYS.lastSync) || null;
}

export function setBackendLastSync(value: string): void {
  write(KEYS.lastSync, value);
}

/** Indica si la última descarga del backend es reciente (por defecto 5 minutos). */
export function isBackendBootstrapFresh(maxAgeMs = 5 * 60 * 1000): boolean {
  const last = getBackendLastSync();
  if (!last) return false;
  const time = Date.parse(last);
  if (Number.isNaN(time)) return false;
  return Date.now() - time < maxAgeMs;
}

/** Marca la caché del bootstrap como inválida para que la próxima carga vuelva a descargar. */
export function invalidateBackendBootstrapCache(): void {
  remove(KEYS.lastSync);
}

/* ---------- Peticiones ---------- */

export class BackendError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'BackendError';
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  token?: string | null;
  /** false para endpoints públicos (health, login). */
  auth?: boolean;
};

function errorMessage(status: number, data: unknown): string {
  let message = '';
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    if (typeof record.error === 'string') message = record.error;
    else if (typeof record.message === 'string') message = record.message;
  }
  if (status === 401) return message || 'No autorizado. Vuelve a iniciar sesión.';
  if (status === 403) return message || 'Sin permisos para esta operación.';
  if (status === 404) return message || 'Registro no encontrado.';
  if (status === 409) return message || 'El registro ya existe.';
  if (status >= 500) return message || 'El backend devolvió un error interno.';
  return message || `Error HTTP ${status} del backend.`;
}

async function backendRequest<T>(
  path: string,
  options: RequestOptions = {},
  baseUrlOverride?: string,
): Promise<T> {
  const config = getBackendConfig();
  const baseUrl = normalizeBackendUrl(baseUrlOverride || config.url) || DEFAULT_BACKEND_URL;
  const method = options.method ?? 'GET';
  const token = options.auth === false ? null : (options.token ?? config.token);

  if (options.auth !== false && !token) {
    throw new BackendError(401, 'El backend no está conectado. Conéctalo en Configuración.');
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new BackendError(0, 'El backend tardó demasiado en responder. Revisa tu conexión.');
      }
      throw new BackendError(0, `No se pudo conectar con el backend (${baseUrl}). Revisa la URL.`);
    }

    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!response.ok) {
      throw new BackendError(response.status, errorMessage(response.status, data));
    }
    return data as T;
  } finally {
    clearTimeout(timeout);
  }
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

/* ---------- Salud y autenticación ---------- */

export type BackendHealth = { ok: boolean; app?: string; service?: string };

export async function backendHealth(url?: string): Promise<BackendHealth> {
  return backendRequest<BackendHealth>('/health', { auth: false }, url);
}

export type BackendLoginResult = {
  ok: boolean;
  token: string;
  expires_at?: string;
  user: BackendUser;
};

export async function backendLogin(email: string, password: string): Promise<BackendLoginResult> {
  return backendRequest<BackendLoginResult>(
    '/api/v1/auth/login',
    { method: 'POST', auth: false, body: { email, password } },
  );
}

export async function backendLogout(token?: string): Promise<void> {
  await backendRequest('/api/v1/auth/logout', { method: 'POST', token: token ?? null });
}

export type BackendMeResult = { ok: boolean; user: BackendUser };

export async function backendMe(token?: string): Promise<BackendMeResult> {
  return backendRequest<BackendMeResult>('/api/v1/auth/me', { token: token ?? null });
}

export async function backendUpdateMe(
  patch: { name?: string },
  token?: string,
): Promise<BackendMeResult> {
  return backendRequest<BackendMeResult>('/api/v1/auth/me', {
    method: 'PATCH',
    body: patch,
    token: token ?? null,
  });
}

export async function backendRegisterClient(payload: {
  email: string;
  password: string;
  name: string;
  customer: Record<string, unknown>;
}): Promise<BackendLoginResult> {
  return backendRequest<BackendLoginResult>('/api/v1/auth/register', {
    method: 'POST',
    auth: false,
    body: payload,
  });
}

/** Prueba la URL, inicia sesión y guarda la conexión en este dispositivo. */
export async function connectBackend(input: {
  url: string;
  email: string;
  password: string;
}): Promise<BackendLoginResult> {
  const url = normalizeBackendUrl(input.url) || DEFAULT_BACKEND_URL;
  const health = await backendHealth(url);
  if (!health.ok) throw new BackendError(0, 'El backend respondió pero no está disponible.');
  saveBackendConfig({ url, email: input.email, password: input.password });
  const result = await backendLogin(input.email.trim(), input.password);
  saveBackendConfig({ token: result.token, user: result.user });
  return result;
}

/** Cierra la sesión en el backend (si se puede) y borra el token local. */
export async function disconnectBackend(): Promise<void> {
  const config = getBackendConfig();
  if (config.token) {
    try {
      await backendLogout(config.token);
    } catch {
      // Si el token ya caducó igualmente se limpia la conexión local.
    }
  }
  clearBackendSession();
}

/* ---------- Bootstrap y reportes ---------- */

export type BackendBootstrap = {
  ok: boolean;
  server_cursor?: number;
  tables: Record<string, Record<string, unknown>[]>;
};

export async function backendBootstrap(token?: string): Promise<BackendBootstrap> {
  return backendRequest<BackendBootstrap>('/api/v1/bootstrap', { token: token ?? null });
}

export type BackendDashboard = {
  ok: boolean;
  summary: Record<string, number | string>;
};

export async function backendDashboard(token?: string): Promise<BackendDashboard> {
  return backendRequest<BackendDashboard>('/api/v1/dashboard', { token: token ?? null });
}

export type BackendAvailabilitySummary = {
  ok: boolean;
  price?: number;
  goal?: number;
  days: { date: string; enabled: boolean; capacity: number; used: number; remaining: number }[];
};

export async function backendAvailabilitySummary(
  from?: string,
  days = 7,
  token?: string,
): Promise<BackendAvailabilitySummary> {
  return backendRequest<BackendAvailabilitySummary>(
    `/api/v1/availability${query({ from, days })}`,
    { token: token ?? null },
  );
}

/* ---------- Recursos CRUD ---------- */

export type BackendResource =
  | 'customers'
  | 'milk_suppliers'
  | 'mother_suppliers'
  | 'orders'
  | 'production_batches'
  | 'production_milk_lines'
  | 'production_mother_lines'
  | 'expenses'
  | 'app_settings'
  | 'availability_days';

export type BackendRow = Record<string, unknown> & { id: string };

export async function listResource<T = BackendRow>(
  resource: BackendResource,
  params: { limit?: number; offset?: number } = {},
  token?: string,
): Promise<{ count: number; items: T[] }> {
  return backendRequest<{ count: number; items: T[] }>(
    `/api/v1/${resource}${query({ limit: params.limit ?? 500, offset: params.offset })}`,
    { token: token ?? null },
  );
}

export async function getResource<T = BackendRow>(
  resource: BackendResource,
  id: string,
  token?: string,
): Promise<T> {
  return backendRequest<T>(`/api/v1/${resource}/${encodeURIComponent(id)}`, {
    token: token ?? null,
  });
}

export async function createResource<T = BackendRow>(
  resource: BackendResource,
  data: Record<string, unknown>,
  token?: string,
): Promise<T> {
  return backendRequest<T>(`/api/v1/${resource}`, {
    method: 'POST',
    body: data,
    token: token ?? null,
  });
}

export async function updateResource<T = BackendRow>(
  resource: BackendResource,
  id: string,
  data: Record<string, unknown>,
  token?: string,
): Promise<T> {
  return backendRequest<T>(`/api/v1/${resource}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: data,
    token: token ?? null,
  });
}

export async function deleteResource(
  resource: BackendResource,
  id: string,
  token?: string,
): Promise<void> {
  await backendRequest(`/api/v1/${resource}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token ?? null,
  });
}

export type BackendProductionFull = {
  batch: BackendRow;
  milk_lines?: BackendRow[];
  mother_lines?: BackendRow[];
  expenses?: BackendRow[];
};

export async function backendCreateProductionBatchFull(
  data: Record<string, unknown>,
  token?: string,
): Promise<BackendProductionFull> {
  return backendRequest<BackendProductionFull>('/api/v1/production_batches/full', {
    method: 'POST',
    body: data,
    token: token ?? null,
  });
}

export async function backendGetProductionBatchFull(
  id: string,
  token?: string,
): Promise<BackendProductionFull> {
  return backendRequest<BackendProductionFull>(
    `/api/v1/production_batches/${encodeURIComponent(id)}/full`,
    { token: token ?? null },
  );
}

/* ---------- Usuarios ---------- */

export async function backendListUsers(token?: string): Promise<{ users: BackendUser[] }> {
  return backendRequest<{ users: BackendUser[] }>('/api/v1/users', { token: token ?? null });
}

export async function backendCreateUser(
  data: {
    email: string;
    password: string;
    name: string;
    role: BackendRole;
    customer_id?: string;
  },
  token?: string,
): Promise<{ ok: boolean; user: BackendUser }> {
  return backendRequest<{ ok: boolean; user: BackendUser }>('/api/v1/users', {
    method: 'POST',
    body: data,
    token: token ?? null,
  });
}

export async function backendUpdateUser(
  id: string,
  data: { name?: string; role?: BackendRole; active?: boolean; password?: string },
  token?: string,
): Promise<{ ok: boolean; user: BackendUser }> {
  return backendRequest<{ ok: boolean; user: BackendUser }>(
    `/api/v1/users/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: data, token: token ?? null },
  );
}

export async function backendDeleteUser(id: string, token?: string): Promise<void> {
  await backendRequest(`/api/v1/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token ?? null,
  });
}

/* ---------- Sincronización ---------- */

export type BackendSyncChange = {
  change_id: string;
  table_name: string;
  row_id: string;
  operation: 'upsert' | 'delete';
  payload: string;
  origin_device_id: string;
  created_at: string;
};

export async function backendPushChanges(
  changes: BackendSyncChange[],
  token?: string,
): Promise<{ ok: boolean; received?: number; cursor?: number }> {
  return backendRequest('/api/v1/sync/changes', {
    method: 'POST',
    body: { changes },
    token: token ?? null,
  });
}

export async function backendPullChanges(
  since = 0,
  limit = 500,
  token?: string,
): Promise<{
  app: string;
  changes: BackendSyncChange[];
  cursor: number;
  has_more?: boolean;
  server_cursor?: number;
}> {
  return backendRequest(`/api/v1/sync/changes${query({ since, limit })}`, {
    token: token ?? null,
  });
}

export async function backendSnapshot(token?: string): Promise<{
  app: string;
  generatedAt: string;
  changes: BackendSyncChange[];
}> {
  return backendRequest('/api/v1/sync/snapshot', { token: token ?? null });
}

export async function backendSyncState(token?: string): Promise<{
  ok: boolean;
  app: string;
  changes: number;
  cursor: number;
  devices: number;
  rows: number;
}> {
  return backendRequest('/api/v1/sync/state', { token: token ?? null });
}

/* ---------- JSON legado ---------- */

export async function backendGetMasterJson(token?: string): Promise<unknown> {
  return backendRequest('/api/v1/json-master', { token: token ?? null });
}

export async function backendSaveMasterJson(
  payload: Record<string, unknown>,
  token?: string,
): Promise<unknown> {
  return backendRequest('/api/v1/json-master', {
    method: 'POST',
    body: payload,
    token: token ?? null,
  });
}

export async function backendListSlaveJson(token?: string): Promise<unknown> {
  return backendRequest('/api/v1/json-slave', { token: token ?? null });
}

export async function backendSaveSlaveJson(
  device: string,
  payload: Record<string, unknown>,
  token?: string,
): Promise<unknown> {
  return backendRequest(`/api/v1/json-slave/${encodeURIComponent(device)}`, {
    method: 'POST',
    body: payload,
    token: token ?? null,
  });
}

export async function backendGetSlaveJson(device: string, token?: string): Promise<unknown> {
  return backendRequest(`/api/v1/json-slave/${encodeURIComponent(device)}`, {
    token: token ?? null,
  });
}
