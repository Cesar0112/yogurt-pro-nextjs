'use client';

import { useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import { Button, Card, EmptyState, Field, Row, Screen, SectionTitle } from '@/components/ui';
import { publishRemainingAvailability } from '@/lib/availability-auto';
import { formatDate } from '@/lib/format';
import {
  autoSyncOrdersFromGithub,
  getGithubConfig,
  listGithubFiles,
  markGithubActivity,
  publishDeviceData,
  publishMasterData,
  setGithubConfig,
  syncFromGithubFile,
  syncFromMasterJson,
  type GithubConfig,
  type GithubFile,
} from '@/lib/github-sync';
import { countPendingChanges, getDeviceName } from '@/lib/sync';
import type { DeviceRole } from '@/lib/sync-protocol';

const DEVICE_ROLE_LABEL: Record<DeviceRole, string> = {
  master: 'Maestro',
  replica: 'Secundario',
  client: 'Cliente',
};

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatDateTime(value: string | null): string {
  if (!value) return 'Nunca';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return formatDate(value);
  return new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}

export default function SincronizacionPage() {
  const db = useDb();
  const { role, deviceId, lastSync, refreshLastSync } = useApp();

  const [savedConfig, setSavedConfig] = useState<GithubConfig>(() => getGithubConfig(db));
  const [config, setConfig] = useState<GithubConfig>(() => getGithubConfig(db));
  const [files, setFiles] = useState<GithubFile[] | null>(null);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState('');

  const configured = Boolean(
    savedConfig.repoUrl.trim() && savedConfig.user.trim() && savedConfig.token.trim(),
  );
  const hasUnsavedChanges =
    config.repoUrl !== savedConfig.repoUrl ||
    config.user !== savedConfig.user ||
    config.token !== savedConfig.token ||
    config.branch !== savedConfig.branch;

  const run = async (key: string, task: () => Promise<string>) => {
    if (busy) return;
    setBusy(key);
    setStatus(null);
    try {
      const message = await task();
      setStatus({ text: message });
    } catch (error) {
      setStatus({
        text: error instanceof Error ? error.message : 'No se pudo completar la operación.',
        error: true,
      });
    } finally {
      setBusy('');
    }
  };

  const saveConfig = () =>
    run('save', async () => {
      if (!config.repoUrl.trim() || !config.user.trim() || !config.token.trim()) {
        throw new Error('Completa la URL del repositorio, el usuario y el token.');
      }
      setGithubConfig(db, config);
      setSavedConfig({ ...config });
      return 'Conexión guardada en este dispositivo.';
    });

  const testConnection = () =>
    run('test', async () => {
      const list = await listGithubFiles(config);
      setFiles(list);
      return `Conexión correcta: ${list.length} archivos en la raíz del repositorio.`;
    });

  const publishNow = () =>
    run('publish', async () => {
      if (role === 'master') {
        const result = await publishMasterData(db, deviceId);
        markGithubActivity(db);
        try {
          await publishRemainingAvailability(db);
        } catch {
          // Si falla la disponibilidad, los datos del maestro ya se publicaron.
        }
        await refreshLastSync();
        return `Datos del maestro publicados en ${result.path} (${formatSize(result.size)}).`;
      }
      if (role === 'replica') {
        const result = await publishDeviceData(db, deviceId);
        markGithubActivity(db);
        await refreshLastSync();
        return `Datos del dispositivo publicados en ${result.path} (${formatSize(result.size)}).`;
      }
      throw new Error('El rol Cliente no publica datos. Cambia el rol en Configuración.');
    });

  const syncNow = () =>
    run('sync', async () => {
      if (role === 'master') {
        const result = await autoSyncOrdersFromGithub(db, config, 'master', deviceId);
        try {
          await publishRemainingAvailability(db);
        } catch {
          // La disponibilidad se reintenta en la próxima sincronización.
        }
        await refreshLastSync();
        const details = [
          `${result.filesProcessed} archivos procesados`,
          `${result.customersAdded} clientes nuevos`,
          `${result.ordersAdded} pedidos nuevos`,
          `${result.ordersSkipped} pedidos ya existentes`,
        ];
        if (result.errors > 0) details.push(`${result.errors} incidencias`);
        return `Sincronización completada: ${details.join(' · ')}.`;
      }
      if (role === 'replica') {
        const result = await syncFromMasterJson(db, config);
        await refreshLastSync();
        return `Datos actualizados desde ${result.sourceName}: ${result.customersAdded} clientes y ${result.ordersAdded} pedidos.`;
      }
      throw new Error('El rol Cliente no sincroniza desde esta pantalla.');
    });

  const loadFiles = () =>
    run('files', async () => {
      const list = await listGithubFiles(config);
      setFiles(list);
      return `${list.length} archivos cargados del repositorio.`;
    });

  const processFile = (file: GithubFile) =>
    run(`file:${file.path}`, async () => {
      const result = await syncFromGithubFile(db, config, file, deviceId);
      await refreshLastSync();
      const details = [
        `${result.customersAdded} clientes nuevos`,
        `${result.ordersAdded} pedidos nuevos`,
        `${result.ordersSkipped} pedidos ya existentes`,
      ];
      if (result.errors > 0) details.push(`${result.errors} incidencias`);
      if (result.fileDeleted) details.push('archivo eliminado del repositorio');
      if (result.deleteError) details.push(`no se pudo borrar el archivo: ${result.deleteError}`);
      try {
        setFiles(await listGithubFiles(config));
      } catch {
        // El listado se puede recargar a mano.
      }
      return `${result.sourceName}: ${details.join(' · ')}.`;
    });

  return (
    <Screen>
      <SectionTitle>Sincronización</SectionTitle>
      <p className="mb-4 text-sm text-muted">
        Conexión con GitHub para compartir clientes, pedidos y disponibilidad entre dispositivos.
      </p>

      <Card>
        <SectionTitle>Estado</SectionTitle>
        <Row label="Rol del dispositivo" value={role ? DEVICE_ROLE_LABEL[role] : 'Sin definir'} />
        <Row label="Nombre del dispositivo" value={getDeviceName(db) || 'Sin nombre'} />
        <Row label="Identificador" value={deviceId} />
        <Row label="Conexión con GitHub" value={configured ? 'Configurada' : 'Sin configurar'} />
        <Row label="Última sincronización" value={formatDateTime(lastSync)} />
        <Row label="Cambios locales pendientes" value={String(countPendingChanges(db))} />
      </Card>

      <Card>
        <SectionTitle>Conexión con GitHub</SectionTitle>
        <p className="mb-3 text-[13px] leading-[19px] text-muted">
          Usa un token con permiso de lectura y escritura sobre el repositorio. El token se guarda
          solo en este dispositivo.
        </p>
        <Field
          label="URL del repositorio"
          value={config.repoUrl}
          onChangeText={(value) => setConfig((current) => ({ ...current, repoUrl: value }))}
          placeholder="https://github.com/usuario/repositorio"
          autoCapitalize="none"
        />
        <Field
          label="Usuario"
          value={config.user}
          onChangeText={(value) => setConfig((current) => ({ ...current, user: value }))}
          placeholder="usuario"
          autoCapitalize="none"
        />
        <Field
          label="Token de acceso"
          value={config.token}
          onChangeText={(value) => setConfig((current) => ({ ...current, token: value }))}
          placeholder="Token con permisos de lectura y escritura"
          secureTextEntry
          autoCapitalize="none"
        />
        <Field
          label="Rama (opcional)"
          value={config.branch}
          onChangeText={(value) => setConfig((current) => ({ ...current, branch: value }))}
          placeholder="main (por defecto)"
          autoCapitalize="none"
        />
        <Button
          title="Guardar conexión"
          loading={busy === 'save'}
          disabled={Boolean(busy)}
          onPress={() => void saveConfig()}
        />
        <Button
          title="Probar conexión"
          variant="secondary"
          loading={busy === 'test'}
          disabled={Boolean(busy) || !configured || hasUnsavedChanges}
          onPress={() => void testConnection()}
        />
        {configured && hasUnsavedChanges ? (
          <p className="mt-2 text-xs text-muted">
            Guarda la conexión para poder probar o sincronizar con los datos nuevos.
          </p>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>Acciones</SectionTitle>
        <p className="mb-1 text-[13px] leading-[19px] text-muted">
          Al abrir Pedidos la sincronización se hace automáticamente. Desde aquí puedes forzarla
          cuando quieras.
        </p>
        {role === 'client' ? (
          <p className="mt-3 rounded-xl bg-app-bg px-3 py-2 text-xs leading-[17px] text-muted">
            Este dispositivo está en modo Cliente: la disponibilidad se descarga automáticamente
            desde la Vista cliente y aquí no se publican datos.
          </p>
        ) : (
          <>
            <Button
              title="Sincronizar ahora"
              loading={busy === 'sync'}
              disabled={Boolean(busy) || !configured || hasUnsavedChanges}
              onPress={() => void syncNow()}
            />
            <Button
              title={role === 'replica' ? 'Publicar datos del dispositivo' : 'Publicar datos del maestro'}
              variant="secondary"
              loading={busy === 'publish'}
              disabled={Boolean(busy) || !configured || hasUnsavedChanges}
              onPress={() => void publishNow()}
            />
          </>
        )}
      </Card>

      <Card>
        <SectionTitle>Archivos en el repositorio</SectionTitle>
        <Button
          title="Cargar archivos"
          variant="secondary"
          loading={busy === 'files'}
          disabled={Boolean(busy) || !configured || hasUnsavedChanges}
          onPress={() => void loadFiles()}
        />
        {files === null ? (
          <div className="mt-3">
            <EmptyState
              icon="cloudDownload"
              message="Pulsa Cargar archivos para ver el contenido del repositorio."
            />
          </div>
        ) : files.length === 0 ? (
          <div className="mt-3">
            <EmptyState message="El repositorio no tiene archivos en la raíz." />
          </div>
        ) : (
          <div className="mt-3">
            {files.map((file) => {
              const processable = role === 'master' && file.name.startsWith('pedidos-');
              return (
                <div
                  key={file.path}
                  className="flex items-center justify-between gap-3 border-b border-line/70 py-2.5 last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
                    <p className="text-xs text-muted">{formatSize(file.size)}</p>
                  </div>
                  {processable ? (
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => void processFile(file)}
                      className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-primary-dark disabled:opacity-50"
                    >
                      {busy === `file:${file.path}` ? 'Procesando…' : 'Procesar'}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {status ? (
        <p
          className={`mt-1 rounded-xl px-3 py-2 text-sm font-semibold ${
            status.error ? 'bg-[#FDEDEC] text-danger' : 'bg-primary-light text-primary-dark'
          }`}
        >
          {status.text}
        </p>
      ) : null}
    </Screen>
  );
}
