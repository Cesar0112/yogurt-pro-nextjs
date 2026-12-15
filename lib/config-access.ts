import type { AppDb } from './store';
import { CONFIG_ACCESS_KEY } from './sync-protocol';
import { getSetting, setSetting } from './sync';

/** 30 minutos de acceso a la configuración completa tras validar el token. */
const ACCESS_DURATION_MS = 30 * 60 * 1000;

export function grantConfigAccess(db: AppDb): void {
  setSetting(db, CONFIG_ACCESS_KEY, String(Date.now() + ACCESS_DURATION_MS));
}

export function hasConfigAccess(db: AppDb): boolean {
  const raw = getSetting(db, CONFIG_ACCESS_KEY);
  if (!raw) return false;
  const until = Number(raw);
  if (!Number.isFinite(until) || until <= Date.now()) {
    setSetting(db, CONFIG_ACCESS_KEY, '0');
    return false;
  }
  return true;
}

export function revokeConfigAccess(db: AppDb): void {
  setSetting(db, CONFIG_ACCESS_KEY, '0');
}
