'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

import {
  BackendError,
  type BackendRole,
  type BackendUser,
} from '@/lib/backend-api';
import {
  getAuthSecret,
  isUserRole,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  signSession,
  type SessionUser,
  type UserRole,
} from '@/lib/auth-core';
import { normalizeUsername } from '@/lib/auth-users';
import { getSession, verifyCredentials } from '@/lib/server/auth';
import {
  backendBaseUrl,
  backendServerLogin,
  backendServerLogout,
} from '@/lib/server/backend';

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

/** Los roles del backend se traducen a los roles de la app. */
function appRoleFromBackend(role: BackendRole): UserRole {
  return role === 'client' ? 'operador' : 'admin';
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

  const email = normalizeUsername(
    String(formData.get('email') ?? formData.get('usuario') ?? ''),
  );
  const password = String(formData.get('password') ?? '');
  if (!email || !password) {
    return { error: 'Escribe tu correo y tu contraseña.' };
  }
  if (email.length > 254 || password.length > 256) {
    return { error: 'Correo o contraseña incorrectos.' };
  }

  const now = Date.now();
  const key = `${await clientIp()}|${email}`;
  const locked = checkLock(key, now);
  if (locked) return { error: locked };

  let user: SessionUser | null = null;
  let backendRejected = false;
  try {
    const result = await backendServerLogin(email, password);
    const backendUser = result.user;
    user = {
      username: backendUser.email.toLowerCase(),
      name: backendUser.name || backendUser.email,
      role: appRoleFromBackend(backendUser.role),
      backendToken: result.token,
      backendUserId: backendUser.id,
      backendRole: backendUser.role,
    };
  } catch (error) {
    if (error instanceof BackendError) {
      backendRejected = error.status === 401 || error.status === 400 || error.status === 403;
      if (!backendRejected) console.error('No se pudo consultar el backend:', error.message);
    } else {
      console.error('Error al consultar el backend:', error);
    }
  }

  // Sin respuesta útil del backend (o credenciales locales), prueba las cuentas
  // guardadas en data/usuarios.json para poder entrar sin conexión.
  if (!user) {
    try {
      user = await verifyCredentials(email, password);
    } catch (error) {
      console.error('Error al verificar las credenciales locales:', error);
      return { error: 'No se pudo comprobar el acceso. Inténtalo de nuevo.' };
    }
  }

  if (!user) {
    registerFailure(key, now);
    return {
      error: backendRejected
        ? 'Correo o contraseña incorrectos.'
        : 'No se pudo conectar con el servidor. Revisa tu conexión o usa un usuario local.',
    };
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

/** Cierra la sesión actual: avisa al backend (si aplica) y borra la cookie. */
export async function logoutAction(): Promise<void> {
  const session = await getSession();
  if (session?.backendToken) {
    try {
      await backendServerLogout(session.backendToken);
    } catch {
      // Si el token ya caducó, la sesión local se cierra igualmente.
    }
  }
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

export type BackendSessionInfo = {
  url: string;
  token: string;
  user: BackendUser;
};

/**
 * Devuelve la conexión al backend de la sesión actual para guardarla en el
 * navegador (token, URL y usuario). Solo funciona con cookie de sesión válida.
 */
export async function getBackendSession(): Promise<BackendSessionInfo | null> {
  const session = await getSession();
  if (!session?.backendToken) return null;
  const role: BackendRole =
    session.backendRole === 'replica' || session.backendRole === 'client'
      ? session.backendRole
      : 'master';
  return {
    url: backendBaseUrl(),
    token: session.backendToken,
    user: {
      id: session.backendUserId ?? session.username,
      email: session.username,
      name: session.name,
      role,
      active: true,
    },
  };
}
