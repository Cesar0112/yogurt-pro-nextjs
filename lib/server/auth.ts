import { cookies } from 'next/headers';

import usuariosData from '@/data/usuarios.json';
import {
  getAuthSecret,
  getDummyPasswordHash,
  isUserRole,
  SESSION_COOKIE,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
  type SessionUser,
} from '@/lib/auth-core';

type StoredUser = {
  usuario: string;
  nombre: string;
  rol: string;
  activo?: boolean;
  passwordHash: string;
};

function loadUsers(): StoredUser[] {
  const raw = (usuariosData as { usuarios?: unknown }).usuarios;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is StoredUser => Boolean(item && typeof item === 'object' && 'usuario' in item),
  );
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

/** Comprueba usuario y contraseña contra data/usuarios.json. */
export async function verifyCredentials(
  username: string,
  password: string,
): Promise<SessionUser | null> {
  const normalized = normalizeUsername(username);
  const user = loadUsers().find(
    (item) => normalizeUsername(String(item.usuario ?? '')) === normalized && item.activo !== false,
  );

  if (!user || typeof user.passwordHash !== 'string' || !isUserRole(user.rol)) {
    // Gastamos el mismo tiempo que con un usuario real para no revelar si existe.
    await verifyPassword(password, await getDummyPasswordHash());
    return null;
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;

  return {
    username: normalized,
    name: String(user.nombre || normalized),
    role: user.rol,
  };
}

/** Devuelve la sesión actual si la cookie es válida y no está caducada. */
export async function getSession(): Promise<SessionPayload | null> {
  const secret = getAuthSecret();
  if (!secret) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token, secret);
}

/** Para usar en Server Actions: lanza un error si no hay sesión válida. */
export async function requireSession(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) throw new Error('No autorizado. Inicia sesión de nuevo.');
  return session;
}
