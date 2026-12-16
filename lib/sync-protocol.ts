import type { EntityTable } from './constants';

export const SYNC_PORT = 8787;
export const MASTER_IP_KEY = 'master_ip';
export const DEVICE_ID_KEY = 'device_id';
export const DEVICE_ROLE_KEY = 'device_role';
export const LAST_SYNC_KEY = 'last_sync_at';
export const GITHUB_REPO_URL_KEY = 'github_repo_url';
export const GITHUB_USER_KEY = 'github_user';
export const GITHUB_TOKEN_KEY = 'github_token';
export const GITHUB_BRANCH_KEY = 'github_branch';
/** Conexión aparte para el repositorio del frontend (donde vive data/usuarios.json). */
export const USUARIOS_REPO_URL_KEY = 'usuarios_repo_url';
export const USUARIOS_USER_KEY = 'usuarios_github_user';
export const USUARIOS_TOKEN_KEY = 'usuarios_github_token';
export const USUARIOS_BRANCH_KEY = 'usuarios_github_branch';
export const DEVICE_NAME_KEY = 'device_name';
export const HOME_SHORTCUTS_KEY = 'home_shortcuts';
export const CLIENT_PROFILE_KEY = 'client_profile';
export const AVAILABILITY_CONFIG_KEY = 'availability_config';
/** Habilita temporalmente la configuración completa tras validar el token. */
export const CONFIG_ACCESS_KEY = 'config_access_until';

export type DeviceRole = 'master' | 'replica' | 'client';

export function isLockedRole(role: DeviceRole | null): boolean {
  return role === 'replica' || role === 'client';
}

export type SyncChange = {
  change_id: string;
  table_name: EntityTable;
  row_id: string;
  operation: 'upsert' | 'delete';
  payload: string;
  origin_device_id: string;
  created_at: string;
};

export type SnapshotResponse = {
  app: 'Yogurt Pro';
  generatedAt: string;
  changes: SyncChange[];
};

export type PushResponse = {
  ok: true;
  received: number;
};

export function isEntityTable(value: unknown): value is EntityTable {
  return (
    value === 'mother_suppliers' ||
    value === 'milk_suppliers' ||
    value === 'customers' ||
    value === 'orders' ||
    value === 'production_batches' ||
    value === 'production_milk_lines' ||
    value === 'production_mother_lines' ||
    value === 'expenses' ||
    value === 'app_settings'
  );
}

export function isSyncChange(value: unknown): value is SyncChange {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.change_id === 'string' &&
    isEntityTable(item.table_name) &&
    typeof item.row_id === 'string' &&
    (item.operation === 'upsert' || item.operation === 'delete') &&
    typeof item.payload === 'string' &&
    typeof item.origin_device_id === 'string' &&
    typeof item.created_at === 'string'
  );
}
