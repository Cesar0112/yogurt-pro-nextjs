/**
 * Utilidades de autenticación compartidas entre el proxy (edge) y las
 * Server Actions (Node). Usa Web Crypto para que funcione en ambos entornos.
 *
 * Seguridad:
 * - Contraseñas: PBKDF2-SHA256 con sal aleatoria por usuario (~210.000 iteraciones).
 * - Sesión: cookie firmada con HMAC-SHA256 y fecha de caducidad.
 */

export const SESSION_COOKIE = 'yp_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;
export const PBKDF2_ITERATIONS = 210_000;
const MIN_SECRET_LENGTH = 16;

export type UserRole = 'admin' | 'operador';

export type SessionUser = {
  username: string;
  name: string;
  role: UserRole;
  /** Sesión iniciada contra el backend: token guardado solo en la cookie firmada. */
  backendToken?: string;
  backendUserId?: string;
  backendRole?: string;
};

/** Usuario tal como se guarda en data/usuarios.json. */
export type StoredUser = {
  usuario: string;
  nombre: string;
  rol: UserRole;
  activo: boolean;
  passwordHash: string;
  createdAt?: string;
  updatedAt?: string;
};

export type SessionPayload = SessionUser & {
  iat: number;
  exp: number;
};

export function isUserRole(value: unknown): value is UserRole {
  return value === 'admin' || value === 'operador';
}

/** Secreto para firmar las sesiones. En producción es obligatorio definirlo en AUTH_SECRET. */
export function getAuthSecret(): string | null {
  const value = process.env.AUTH_SECRET?.trim();
  if (value && value.length >= MIN_SECRET_LENGTH) return value;
  if (process.env.NODE_ENV !== 'production') return 'yogurt-pro-secreto-local-solo-desarrollo';
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(text: string): Uint8Array | null {
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  return base64ToBytes(padded + '='.repeat((4 - (padded.length % 4)) % 4));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function derivePasswordBytes(
  password: string,
  salt: Uint8Array,
  iterations: number,
  lengthBytes: number,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      iterations,
    },
    keyMaterial,
    lengthBytes * 8,
  );
  return new Uint8Array(bits);
}

/** Crea un hash de contraseña con formato: pbkdf2$iteraciones$sal$hash (base64). */
export async function hashPassword(
  password: string,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePasswordBytes(password, salt, iterations, 32);
  return `pbkdf2$${iterations}$${bytesToBase64(salt)}$${bytesToBase64(hash)}`;
}

/** Compara una contraseña con su hash en tiempo constante. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 2_000_000) return false;
  const salt = base64ToBytes(parts[2]);
  const expected = base64ToBytes(parts[3]);
  if (!salt || !expected || expected.length < 16) return false;

  const actual = await derivePasswordBytes(password, salt, iterations, expected.length);
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index += 1) {
    difference |= actual[index] ^ expected[index];
  }
  return difference === 0;
}

let dummyHashPromise: Promise<string> | null = null;

/** Hash de relleno para gastar el mismo tiempo cuando el usuario no existe. */
export function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('relleno-para-tiempo-constante-' + Math.random());
  }
  return dummyHashPromise;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/** Firma una sesión: payload en base64url + firma HMAC-SHA256. */
export async function signSession(
  user: SessionUser,
  secret: string,
  nowMs: number = Date.now(),
): Promise<string> {
  const now = Math.floor(nowMs / 1000);
  const payload: SessionPayload = {
    username: user.username,
    name: user.name,
    role: user.role,
    ...(user.backendToken ? { backendToken: user.backendToken } : {}),
    ...(user.backendUserId ? { backendUserId: user.backendUserId } : {}),
    ...(user.backendRole ? { backendRole: user.backendRole } : {}),
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    'HMAC',
    await hmacKey(secret),
    new TextEncoder().encode(body),
  );
  return `${body}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

/** Verifica firma, formato y caducidad del token de sesión. */
export async function verifySessionToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): Promise<SessionPayload | null> {
  if (!token || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, signatureText] = parts;
  const signature = base64UrlToBytes(signatureText);
  if (!signature) return null;

  const valid = await crypto.subtle.verify(
    'HMAC',
    await hmacKey(secret),
    toArrayBuffer(signature),
    new TextEncoder().encode(body),
  );
  if (!valid) return null;

  const payloadBytes = base64UrlToBytes(body);
  if (!payloadBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const data = parsed as Record<string, unknown>;
  if (typeof data.username !== 'string' || !data.username) return null;
  if (typeof data.name !== 'string') return null;
  if (!isUserRole(data.role)) return null;
  if (typeof data.iat !== 'number' || typeof data.exp !== 'number') return null;

  const now = Math.floor(nowMs / 1000);
  if (data.exp <= now) return null;
  if (data.iat > now + 300) return null;
  if (data.exp - data.iat > SESSION_TTL_SECONDS + 60) return null;

  const backendToken =
    typeof data.backendToken === 'string' && data.backendToken.length <= 2048
      ? data.backendToken
      : undefined;
  return {
    username: data.username,
    name: data.name,
    role: data.role,
    ...(backendToken ? { backendToken } : {}),
    ...(typeof data.backendUserId === 'string' && data.backendUserId
      ? { backendUserId: data.backendUserId }
      : {}),
    ...(typeof data.backendRole === 'string' && data.backendRole
      ? { backendRole: data.backendRole }
      : {}),
    iat: data.iat,
    exp: data.exp,
  };
}
