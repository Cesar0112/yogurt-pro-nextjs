import usuariosData from '@/data/usuarios.json';
import { isUserRole, type SessionUser } from '@/lib/auth-core';

/**
 * Lectura de las cuentas de acceso incluidas en el paquete del servidor.
 * El archivo se importa en tiempo de build: los cambios hechos desde la página
 * de Usuarios se aplican cuando Netlify publica el nuevo despliegue.
 */

type RawUser = {
  usuario?: unknown;
  nombre?: unknown;
  rol?: unknown;
  activo?: unknown;
  passwordHash?: unknown;
};

export type AuthUser = {
  usuario: string;
  nombre: string;
  rol: string;
  activo: boolean;
  passwordHash: string;
};

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function loadAuthUsers(): AuthUser[] {
  const raw = (usuariosData as { usuarios?: unknown }).usuarios;
  if (!Array.isArray(raw)) return [];
  const users: AuthUser[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as RawUser;
    const usuario = normalizeUsername(String(record.usuario ?? ''));
    if (!usuario || typeof record.passwordHash !== 'string') continue;
    users.push({
      usuario,
      nombre: String(record.nombre || usuario),
      rol: String(record.rol ?? ''),
      activo: record.activo !== false,
      passwordHash: record.passwordHash,
    });
  }
  return users;
}

/** Convierte una cuenta almacenada en usuario de sesión si está activa y tiene rol válido. */
export function sessionUserFromAuthUser(user: AuthUser): SessionUser | null {
  if (!user.activo || !isUserRole(user.rol)) return null;
  return { username: user.usuario, name: user.nombre, role: user.rol };
}

/** Devuelve el usuario actual según data/usuarios.json; null si no existe o está inactivo. */
export function findActiveSessionUser(username: string): SessionUser | null {
  const normalized = normalizeUsername(username);
  if (!normalized) return null;
  const found = loadAuthUsers().find((user) => user.usuario === normalized);
  return found ? sessionUserFromAuthUser(found) : null;
}
