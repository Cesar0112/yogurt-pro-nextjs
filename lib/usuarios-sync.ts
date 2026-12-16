import { isUserRole, type StoredUser } from '@/lib/auth-core';
import {
  downloadGithubFile,
  GithubRequestError,
  isGithubConfigured,
  uploadGithubFile,
  type GithubConfig,
} from '@/lib/github-sync';
import { getSetting, setSetting } from '@/lib/sync';
import {
  USUARIOS_BRANCH_KEY,
  USUARIOS_REPO_URL_KEY,
  USUARIOS_TOKEN_KEY,
  USUARIOS_USER_KEY,
} from '@/lib/sync-protocol';
import type { AppDb } from '@/lib/store';

export const USUARIOS_FILE = 'data/usuarios.json';

/** Conexión al repositorio del frontend; es independiente de la conexión de Sincronización. */
export function getUsuariosGithubConfig(db: AppDb): GithubConfig {
  return {
    repoUrl: getSetting(db, USUARIOS_REPO_URL_KEY) ?? '',
    user: getSetting(db, USUARIOS_USER_KEY) ?? '',
    token: getSetting(db, USUARIOS_TOKEN_KEY) ?? '',
    branch: getSetting(db, USUARIOS_BRANCH_KEY) ?? '',
  };
}

export function setUsuariosGithubConfig(db: AppDb, config: GithubConfig): void {
  setSetting(db, USUARIOS_REPO_URL_KEY, config.repoUrl.trim());
  setSetting(db, USUARIOS_USER_KEY, config.user.trim());
  setSetting(db, USUARIOS_TOKEN_KEY, config.token.trim());
  setSetting(db, USUARIOS_BRANCH_KEY, config.branch.trim());
}

export function isUsuariosGithubConfigured(config: GithubConfig): boolean {
  return isGithubConfigured(config);
}

/** Lee data/usuarios.json del repositorio. Si el archivo no existe, devuelve lista vacía. */
export async function loadUsuariosFromGithub(config: GithubConfig): Promise<StoredUser[]> {
  let raw: string;
  try {
    raw = await downloadGithubFile(config, USUARIOS_FILE);
  } catch (error) {
    if (error instanceof GithubRequestError && error.status === 404) return [];
    throw error;
  }
  return parseUsuariosFile(raw);
}

/** Guarda data/usuarios.json en el repositorio (crea un commit en GitHub). */
export async function saveUsuariosToGithub(
  config: GithubConfig,
  usuarios: StoredUser[],
): Promise<void> {
  const content = `${JSON.stringify({ usuarios }, null, 2)}\n`;
  await uploadGithubFile(config, USUARIOS_FILE, content);
}

export function parseUsuariosFile(raw: string): StoredUser[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('data/usuarios.json no contiene JSON válido.');
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { usuarios?: unknown }).usuarios)) {
    throw new Error('data/usuarios.json no tiene una lista "usuarios" válida.');
  }
  const list = (parsed as { usuarios: unknown[] }).usuarios;
  const usuarios: StoredUser[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const usuario = String(record.usuario ?? '').trim().toLowerCase();
    if (!usuario) continue;
    if (seen.has(usuario)) {
      throw new Error(`El usuario "${usuario}" está repetido en data/usuarios.json.`);
    }
    if (!isUserRole(record.rol)) {
      throw new Error(`El usuario "${usuario}" tiene un rol no válido en data/usuarios.json.`);
    }
    if (typeof record.passwordHash !== 'string' || !record.passwordHash) {
      throw new Error(`El usuario "${usuario}" no tiene contraseña guardada en data/usuarios.json.`);
    }
    seen.add(usuario);
    usuarios.push({
      usuario,
      nombre: String(record.nombre || usuario),
      rol: record.rol,
      activo: record.activo !== false,
      passwordHash: record.passwordHash,
      ...(typeof record.createdAt === 'string' ? { createdAt: record.createdAt } : {}),
      ...(typeof record.updatedAt === 'string' ? { updatedAt: record.updatedAt } : {}),
    });
  }
  return usuarios;
}
