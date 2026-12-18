import { cookies } from 'next/headers';

import {
  getAuthSecret,
  SESSION_COOKIE,
  verifySessionToken,
  type SessionPayload,
} from '@/lib/auth-core';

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

  // Ya no hay cuentas locales respaldadas por archivos JSON: una sesión
  // sin token del backend no es válida.
  return null;
}

/** Para usar en Server Actions: lanza un error si no hay sesión válida. */
export async function requireSession(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) throw new Error('No autorizado. Inicia sesión de nuevo.');
  return session;
}
