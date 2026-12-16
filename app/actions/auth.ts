'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

import {
  getAuthSecret,
  isUserRole,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  signSession,
  type SessionUser,
} from '@/lib/auth-core';
import { normalizeUsername } from '@/lib/auth-users';
import { getSession, verifyCredentials } from '@/lib/server/auth';

export type LoginState = { error?: string };

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 10 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;

type AttemptRecord = { count: number; firstAt: number; lockedUntil: number };
const attempts = new Map<string, AttemptRecord>();

function pruneAttempts(now: number): void {
  if (attempts.size < 500) return;
  for (const [key, record] of attempts) {
    if (record.lockedUntil <= now && now - record.firstAt > WINDOW_MS) attempts.delete(key);
  }
}

function checkLock(key: string, now: number): string | null {
  const record = attempts.get(key);
  if (!record) return null;
  if (record.lockedUntil > now) {
    const minutes = Math.ceil((record.lockedUntil - now) / 60000);
    return `Demasiados intentos fallidos. Espera ${minutes} min antes de intentar de nuevo.`;
  }
  if (now - record.firstAt > WINDOW_MS) attempts.delete(key);
  return null;
}

function registerFailure(key: string, now: number): void {
  pruneAttempts(now);
  const record = attempts.get(key);
  if (!record || now - record.firstAt > WINDOW_MS) {
    attempts.set(key, { count: 1, firstAt: now, lockedUntil: 0 });
    return;
  }
  record.count += 1;
  if (record.count >= MAX_ATTEMPTS) {
    record.lockedUntil = now + LOCK_MS;
    record.count = 0;
    record.firstAt = now;
  }
}

async function clientIp(): Promise<string> {
  const list = await headers();
  const direct = list.get('x-nf-client-connection-ip') ?? list.get('x-real-ip');
  if (direct?.trim()) return direct.trim();
  const forwarded = list.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || 'desconocida';
}

export async function loginAction(
  _previousState: LoginState | undefined,
  formData: FormData,
): Promise<LoginState> {
  const secret = getAuthSecret();
  if (!secret) {
    return {
      error:
        'El acceso no está configurado en el servidor. Falta la variable de entorno AUTH_SECRET.',
    };
  }

  const username = normalizeUsername(String(formData.get('usuario') ?? ''));
  const password = String(formData.get('password') ?? '');
  if (!username || !password) {
    return { error: 'Escribe tu usuario y tu contraseña.' };
  }
  if (username.length > 64 || password.length > 256) {
    return { error: 'Usuario o contraseña incorrectos.' };
  }

  const now = Date.now();
  const key = `${await clientIp()}|${username}`;
  const locked = checkLock(key, now);
  if (locked) return { error: locked };

  let user: SessionUser | null = null;
  try {
    user = await verifyCredentials(username, password);
  } catch (error) {
    console.error('Error al verificar las credenciales:', error);
    return { error: 'No se pudo comprobar el acceso. Inténtalo de nuevo.' };
  }

  if (!user) {
    registerFailure(key, now);
    return { error: 'Usuario o contraseña incorrectos.' };
  }
  attempts.delete(key);

  const token = await signSession(user, secret, now);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });

  redirect('/');
}

/** Cierra la sesión actual borrando la cookie. */
export async function logoutAction(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

/** Datos públicos del usuario con sesión activa (para mostrar en la app). */
export async function getSessionInfo(): Promise<SessionUser | null> {
  const session = await getSession();
  if (!session || !isUserRole(session.role)) return null;
  return { username: session.username, name: session.name, role: session.role };
}
