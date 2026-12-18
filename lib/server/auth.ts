import { cookies } from 'next/headers';

import {
  findActiveSessionUser,
  loadAuthUsers,
  normalizeUsername,
  sessionUserFromAuthUser,
} from '@/lib/auth-users';
import {
  getAuthSecret,
  getDummyPasswordHash,
  SESSION_COOKIE,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
  type SessionUser,
} from '@/lib/auth-core';

/** Comprueba usuario y contraseña contra data/usuarios.json. */
export async function verifyCredentials(
  username: string,
  password: string,
): Promise<SessionUser | null> {
  const normalized = normalizeUsername(username);
  const user = loadAuthUsers().find((item) => item.usuario === normalized);
  const sessionUser = user ? sessionUserFromAuthUser(user) : null;

  if (!user || !sessionUser) {
    // Gastamos el mismo tiempo que con un usuario real para no revelar si existe.
    await verifyPassword(password, await getDummyPasswordHash());
    return null;
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;

  return sessionUser;
}

/** Devuelve la sesión actual si la cookie es válida, no caducó y la cuenta sigue activa. */
export async function getSession(): Promise<SessionPayload | null> {
  const secret = getAuthSecret();
  if (!secret) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token, secret);
  if (!payload) return null;

  // Las sesiones del backend confían en la cookie firmada; el backend
  // rechaza el token si la cuenta se desactiva o el token caduca.
  if (payload.backendToken) return payload;

  // Usa el nombre y el rol actuales del archivo de usuarios.
  const current = findActiveSessionUser(payload.username);
  if (!current) return null;
  return { ...payload, name: current.name, role: current.role };
}

/** Para usar en Server Actions: lanza un error si no hay sesión válida. */
export async function requireSession(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) throw new Error('No autorizado. Inicia sesión de nuevo.');
  return session;
}
