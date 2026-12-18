import type { AppDb } from './store';
import { invalidateBackendBootstrapCache } from './backend-api';
import { publishRemainingAvailability } from './availability-auto';
import type { DeviceRole } from './sync-protocol';
import {
  autoPublishOrders,
  autoSyncOrdersFromGithub,
  getGithubConfig,
  isGithubConfigured,
} from './github-sync';

const COOLDOWN_MS = 45_000;
let lastSyncAt = 0;
let inFlight = false;

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'Error desconocido';
}

export type PublishOrdersResult = { ok: boolean; message: string };

/** Se llama al abrir Pedidos (o Pedidos mayoristas). Devuelve un aviso o null. */
export async function syncOrdersOnOpen(
  db: AppDb,
  role: DeviceRole | null,
  deviceId: string,
): Promise<string | null> {
  if (role !== 'master' && role !== 'replica') return null;

  const config = getGithubConfig(db);
  if (!isGithubConfigured(config)) {
    return 'GitHub no está configurado: no se pudo sincronizar pedidos. Ve a Configuración.';
  }

  const now = Date.now();
  if (inFlight) return null;
  if (now - lastSyncAt < COOLDOWN_MS) {
    const wait = Math.ceil((COOLDOWN_MS - (now - lastSyncAt)) / 1000);
    return `Sincronización reciente: espera ${wait}s para volver a comprobar.`;
  }

  inFlight = true;
  lastSyncAt = now;
  try {
    const result = await autoSyncOrdersFromGithub(db, config, role, deviceId);
    if (role === 'master' || role === 'replica') {
      await publishRemainingAvailability(db);
    }
    const details = [
      `${result.filesProcessed} archivos procesados`,
      `${result.customersAdded} clientes nuevos`,
      `${result.ordersAdded} pedidos nuevos`,
      `${result.ordersSkipped} pedidos ya existentes`,
    ];
    if (result.errors > 0) details.push(`${result.errors} incidencias`);
    return `Sincronización: ${details.join(' · ')}.`;
  } catch (error) {
    return `No se pudo sincronizar: ${describeError(error)}`;
  } finally {
    inFlight = false;
  }
}

/** Se llama después de crear, editar o eliminar pedidos. */
export async function publishOrdersOnChange(
  db: AppDb,
  role: DeviceRole | null,
  deviceId: string,
): Promise<PublishOrdersResult> {
  const config = getGithubConfig(db);
  if (!isGithubConfigured(config)) {
    return {
      ok: false,
      message: 'Pedido guardado localmente, pero GitHub no está configurado: no se pudo subir.',
    };
  }

  try {
    await autoPublishOrders(db, role ?? 'master', deviceId);
    if (role === 'master' || role === 'replica') {
      await publishRemainingAvailability(db);
    }
    // La mutación invalida la caché del bootstrap: la próxima carga vuelve a descargar.
    invalidateBackendBootstrapCache();
    return { ok: true, message: 'Pedido guardado y publicado en GitHub.' };
  } catch (error) {
    return {
      ok: false,
      message: `Pedido guardado localmente, pero no se pudo publicar: ${describeError(error)}`,
    };
  }
}
