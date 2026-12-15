import type { AppDb } from './store';
import { CLIENT_PROFILE_KEY } from './sync-protocol';
import { getSetting, setSetting } from './sync';

/** Cliente elegido por este dispositivo cuando actúa como Cliente. */
export type ClientProfile = {
  customerId: string;
  name: string;
  phone: string | null;
  unitPrice: number;
  habitualQuantity: number;
  /** Fila completa de master-json.json, necesaria para publicar el pedido. */
  customer: Record<string, unknown>;
};

export function getClientProfile(db: AppDb): ClientProfile | null {
  const raw = getSetting(db, CLIENT_PROFILE_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const profile = parsed as Record<string, unknown>;
    if (typeof profile.name !== 'string' || !profile.name.trim()) return null;
    return {
      customerId: String(profile.customerId ?? ''),
      name: profile.name,
      phone: typeof profile.phone === 'string' ? profile.phone : null,
      unitPrice: Number(profile.unitPrice) || 0,
      habitualQuantity: Math.max(1, Math.floor(Number(profile.habitualQuantity) || 1)),
      customer:
        profile.customer && typeof profile.customer === 'object'
          ? (profile.customer as Record<string, unknown>)
          : {},
    };
  } catch {
    return null;
  }
}

export function setClientProfile(db: AppDb, profile: ClientProfile): void {
  setSetting(db, CLIENT_PROFILE_KEY, JSON.stringify(profile));
}
