import {
  BackendError,
  DEFAULT_BACKEND_URL,
  normalizeBackendUrl,
  type BackendLoginResult,
} from '@/lib/backend-api';

/**
 * Llamadas al backend desde el servidor (login y cierre de sesión).
 * La URL se toma de BACKEND_API_URL o usa la de Railway por defecto.
 */

export function backendBaseUrl(): string {
  return normalizeBackendUrl(process.env.BACKEND_API_URL ?? '') || DEFAULT_BACKEND_URL;
}

function errorMessage(status: number, data: unknown): string {
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    if (typeof record.error === 'string') return record.error;
    if (typeof record.message === 'string') return record.message;
  }
  if (status === 401) return 'Correo o contraseña incorrectos.';
  if (status === 403) return 'Sin permisos para esta operación.';
  return `Error HTTP ${status} del backend.`;
}

// El backend gratuito se duerme y la primera petición lo despierta: puede
// tardar más de 15 s. Damos hasta 60 s y un reintento si se agota el tiempo.
const BACKEND_TIMEOUT_MS = 60_000;
const BACKEND_TIMEOUT_RETRIES = 1;

async function backendPost(
  path: string,
  body: Record<string, unknown>,
  token?: string,
): Promise<unknown> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  for (let attempt = 0; ; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);
    try {
      const response = await fetch(`${backendBaseUrl()}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: 'no-store',
      });
      const text = await response.text();
      let data: unknown = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }
      if (!response.ok) throw new BackendError(response.status, errorMessage(response.status, data));
      return data;
    } catch (error) {
      if (error instanceof BackendError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        if (attempt < BACKEND_TIMEOUT_RETRIES) {
          console.warn(`El backend agotó ${BACKEND_TIMEOUT_MS / 1000} s; reintentando.`);
          continue;
        }
        throw new BackendError(0, 'El backend tardó demasiado en responder.');
      }
      throw new BackendError(0, 'No se pudo conectar con el backend.');
    } finally {
      clearTimeout(timeout);
    }
  }
}

export async function backendServerLogin(
  email: string,
  password: string,
): Promise<BackendLoginResult> {
  return (await backendPost('/api/v1/auth/login', { email, password })) as BackendLoginResult;
}

export async function backendServerLogout(token: string): Promise<void> {
  await backendPost('/api/v1/auth/logout', {}, token);
}
