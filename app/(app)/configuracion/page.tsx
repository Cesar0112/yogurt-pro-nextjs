'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import { Button, Card, Field, Row, Screen, SectionTitle } from '@/components/ui';
import {
  backendHealth,
  connectBackend,
  disconnectBackend,
  getBackendConfig,
  getBackendLastSync,
  isBackendConnected,
  type BackendConfig,
} from '@/lib/backend-api';
import { pullBackendBootstrap } from '@/lib/backend-sync';
import { grantConfigAccess, hasConfigAccess } from '@/lib/config-access';
import { formatDate, parsePositiveNumber } from '@/lib/format';
import { getGithubConfig, isGithubConfigured } from '@/lib/github-sync';
import {
  getDailyRetailGoal,
  getDefaultYogurtPrice,
  setDailyRetailGoal,
  setDefaultYogurtPrice,
} from '@/lib/repository';
import { getDeviceName, setDeviceName } from '@/lib/sync';
import { isLockedRole, type DeviceRole } from '@/lib/sync-protocol';

const ROLE_OPTIONS: { value: DeviceRole; label: string; description: string }[] = [
  {
    value: 'master',
    label: 'Maestro',
    description: 'Equipo principal. Publica todos los datos en master-json.json.',
  },
  {
    value: 'replica',
    label: 'Secundario',
    description: 'Publica solo clientes y pedidos y se actualiza desde el maestro.',
  },
  {
    value: 'client',
    label: 'Cliente',
    description: 'Muestra solo la vista de pedido del cliente.',
  },
];

const DEVICE_ROLE_LABEL: Record<DeviceRole, string> = {
  master: 'Maestro',
  replica: 'Secundario',
  client: 'Cliente',
};

const USER_ROLE_LABEL: Record<string, string> = {
  admin: 'Administrador',
  operador: 'Operador',
};

export default function ConfiguracionPage() {
  const db = useDb();
  const router = useRouter();
  const { role, deviceId, lastSync, setRole, changingRole, user } = useApp();
  const isMasterUser = (user?.backendRole ?? getBackendConfig().user?.role) === 'master';

  const [price, setPrice] = useState(() => {
    const value = getDefaultYogurtPrice(db);
    return value > 0 ? String(value) : '';
  });
  const [goal, setGoal] = useState(() => {
    const value = getDailyRetailGoal(db);
    return value > 0 ? String(value) : '';
  });
  const [deviceName, setDeviceNameState] = useState(() => getDeviceName(db));
  const [status, setStatus] = useState('');
  const [statusError, setStatusError] = useState(false);
  const [saving, setSaving] = useState(false);

  const [selectedRole, setSelectedRole] = useState<DeviceRole | null>(role);
  const [roleStatus, setRoleStatus] = useState('');
  const [roleError, setRoleError] = useState(false);
  const [unlocked, setUnlocked] = useState(() => hasConfigAccess(db));
  const [tokenInput, setTokenInput] = useState('');

  const [backend, setBackend] = useState<BackendConfig>(() => getBackendConfig());
  const [backendConnected, setBackendConnected] = useState(() => isBackendConnected());
  const [backendLastSync, setBackendLastSync] = useState(() => getBackendLastSync());
  const [backendBusy, setBackendBusy] = useState('');
  const [backendStatus, setBackendStatus] = useState<{ text: string; error?: boolean } | null>(
    null,
  );

  const githubConfigured = isGithubConfigured(getGithubConfig(db));
  const roleLocked = isLockedRole(role);

  const showStatus = (message: string, error = false) => {
    setStatus(message);
    setStatusError(error);
  };

  const saveSettings = () => {
    setSaving(true);
    try {
      const parsedPrice = parsePositiveNumber(price);
      if (parsedPrice === null) {
        showStatus('Escribe un precio válido (0 o más).', true);
        return;
      }
      const parsedGoal = parsePositiveNumber(goal);
      if (parsedGoal === null || !Number.isInteger(parsedGoal)) {
        showStatus('La meta diaria debe ser un número entero (0 o más).', true);
        return;
      }
      setDefaultYogurtPrice(db, parsedPrice, deviceId);
      setDailyRetailGoal(db, parsedGoal, deviceId);
      setDeviceName(db, deviceName);
      showStatus('Ajustes guardados en este dispositivo. Se publicarán con la próxima sincronización.');
    } catch (error) {
      showStatus(error instanceof Error ? error.message : 'No se pudieron guardar los ajustes.', true);
    } finally {
      setSaving(false);
    }
  };

  const showRoleStatus = (message: string, error = false) => {
    setRoleStatus(message);
    setRoleError(error);
  };

  const applyRole = async () => {
    if (!selectedRole || selectedRole === role) return;
    setRoleStatus('');
    try {
      await setRole(selectedRole);
      setUnlocked(hasConfigAccess(db));
      showRoleStatus(`Rol cambiado a ${DEVICE_ROLE_LABEL[selectedRole]}.`);
    } catch (error) {
      showRoleStatus(error instanceof Error ? error.message : 'No se pudo cambiar el rol.', true);
    }
  };

  const unlock = () => {
    const savedConfig = getGithubConfig(db);
    if (!savedConfig.token.trim()) {
      showRoleStatus(
        'No hay token guardado en este dispositivo. Configura GitHub en Sincronización.',
        true,
      );
      return;
    }
    if (tokenInput.trim() === savedConfig.token.trim()) {
      grantConfigAccess(db);
      setUnlocked(true);
      setTokenInput('');
      showRoleStatus('Acceso desbloqueado durante 30 minutos.');
    } else {
      showRoleStatus('El token no coincide con el guardado.', true);
    }
  };

  const showBackendStatus = (message: string, error = false) => {
    setBackendStatus({ text: message, error });
  };

  const backendErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : 'No se pudo completar la conexión con el backend.';

  const testBackend = async () => {
    setBackendBusy('test');
    setBackendStatus(null);
    try {
      const health = await backendHealth(backend.url.trim());
      showBackendStatus(
        `Conexión correcta con ${health.app ?? 'el backend'}${health.service ? ` (${health.service})` : ''}.`,
      );
    } catch (error) {
      showBackendStatus(backendErrorMessage(error), true);
    } finally {
      setBackendBusy('');
    }
  };

  const connectToBackend = async () => {
    if (!backend.url.trim() || !backend.email.trim() || !backend.password) {
      showBackendStatus('Completa la URL, el correo y la contraseña del backend.', true);
      return;
    }
    setBackendBusy('connect');
    setBackendStatus(null);
    try {
      const session = await connectBackend({
        url: backend.url,
        email: backend.email,
        password: backend.password,
      });
      const result = await pullBackendBootstrap(db);
      setBackend(getBackendConfig());
      setBackendConnected(true);
      setBackendLastSync(getBackendLastSync());
      setPrice(String(getDefaultYogurtPrice(db) || ''));
      setGoal(String(getDailyRetailGoal(db) || ''));
      showBackendStatus(
        `Conectado como ${session.user.name}. Se descargaron ${result.total} registros del backend.`,
      );
    } catch (error) {
      setBackendConnected(isBackendConnected());
      showBackendStatus(backendErrorMessage(error), true);
    } finally {
      setBackendBusy('');
    }
  };

  const disconnectFromBackend = async () => {
    setBackendBusy('disconnect');
    setBackendStatus(null);
    try {
      await disconnectBackend();
      showBackendStatus('Backend desconectado. Los datos locales se mantienen.');
    } finally {
      setBackend(getBackendConfig());
      setBackendConnected(false);
      setBackendBusy('');
    }
  };

  return (
    <Screen>
      <SectionTitle>Configuración</SectionTitle>
      <p className="mb-4 text-sm text-muted">
        Ajustes del negocio y del dispositivo. Los cambios se guardan en este dispositivo.
      </p>

      <Card>
        <SectionTitle>Ajustes del negocio y del dispositivo</SectionTitle>
        <Field
          label="Precio por defecto del yogur ($ por pedido)"
          value={price}
          onChangeText={setPrice}
          placeholder="Ej.: 8,5"
          type="decimal-pad"
        />
        <Field
          label="Meta diaria de pedidos (pomos)"
          value={goal}
          onChangeText={setGoal}
          placeholder="Ej.: 40"
          type="numeric"
        />
        <Field
          label="Nombre del dispositivo"
          value={deviceName}
          onChangeText={setDeviceNameState}
          placeholder="Ej.: Móvil tienda, Portátil fábrica"
        />
        <p className="mb-1 text-xs leading-[17px] text-muted">
          La meta diaria marca el cupo que se publica para los clientes. El nombre del dispositivo
          se usa en los archivos que se suben a GitHub.
        </p>
        <Button title="Guardar ajustes" loading={saving} disabled={saving} onPress={saveSettings} />
        {status ? (
          <p
            className={`mt-3 text-sm font-semibold ${statusError ? 'text-danger' : 'text-primary-dark'}`}
          >
            {status}
          </p>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>Rol del dispositivo</SectionTitle>
        <Row
          label="Rol actual"
          value={role ? DEVICE_ROLE_LABEL[role] : 'Sin definir'}
        />
        <p className="mt-2 mb-2 text-[13px] leading-[19px] text-muted">
          Elige qué papel tiene este dispositivo en la sincronización.
        </p>
        {ROLE_OPTIONS.map((option) => {
          const active = selectedRole === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setSelectedRole(option.value)}
              className={`flex w-full items-center gap-3 border-b border-line py-2.5 text-left last:border-b-0 ${
                active ? 'bg-primary-light/60' : ''
              }`}
            >
              <span className={`text-xl ${active ? 'text-primary' : 'text-muted'}`}>
                {active ? '◉' : '○'}
              </span>
              <span className="flex-1">
                <span className="block text-[15px] font-semibold text-ink">{option.label}</span>
                <span className="mt-0.5 block text-xs text-muted">{option.description}</span>
              </span>
            </button>
          );
        })}

        {roleLocked && !unlocked ? (
          <div className="mt-4 rounded-xl border border-line bg-app-bg/60 p-3">
            <p className="mb-2 text-xs leading-[17px] text-muted">
              Este rol está bloqueado. Escribe el token de GitHub guardado en este dispositivo para
              poder cambiarlo.
            </p>
            <Field
              label="Token de acceso"
              value={tokenInput}
              onChangeText={setTokenInput}
              placeholder="Token de GitHub"
              secureTextEntry
              autoCapitalize="none"
            />
            <Button title="Desbloquear" variant="secondary" onPress={unlock} />
          </div>
        ) : null}

        <Button
          title="Aplicar rol"
          loading={changingRole}
          disabled={changingRole || !selectedRole || selectedRole === role}
          onPress={() => void applyRole()}
        />
        {roleStatus ? (
          <p
            className={`mt-3 text-sm font-semibold ${roleError ? 'text-danger' : 'text-primary-dark'}`}
          >
            {roleStatus}
          </p>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>Backend (API)</SectionTitle>
        <p className="mb-3 text-[13px] leading-[19px] text-muted">
          Conexión con la API del negocio. Al conectar se descargan clientes, proveedores, pedidos,
          producción, gastos y ajustes del backend y se reemplazan los datos locales del navegador.
        </p>
        <Field
          label="URL del backend"
          value={backend.url}
          onChangeText={(value) => setBackend((current) => ({ ...current, url: value }))}
          placeholder="https://backend..."
          autoCapitalize="none"
        />
        <Field
          label="Correo"
          value={backend.email}
          onChangeText={(value) => setBackend((current) => ({ ...current, email: value }))}
          placeholder="correo@ejemplo.com"
          type="email-address"
          autoCapitalize="none"
        />
        <Field
          label="Contraseña"
          value={backend.password}
          onChangeText={(value) => setBackend((current) => ({ ...current, password: value }))}
          placeholder="Contraseña del backend"
          secureTextEntry
          autoCapitalize="none"
        />
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          <Button
            title="Probar conexión"
            variant="secondary"
            loading={backendBusy === 'test'}
            disabled={Boolean(backendBusy)}
            onPress={() => void testBackend()}
          />
          <Button
            title={backendConnected ? 'Reconectar y actualizar datos' : 'Conectar y descargar datos'}
            loading={backendBusy === 'connect'}
            disabled={Boolean(backendBusy)}
            onPress={() => void connectToBackend()}
          />
        </div>
        {backendConnected ? (
          <>
            <Row
              label="Estado"
              value={`Conectado${backend.user ? ` como ${backend.user.name} (${backend.user.email})` : ''}`}
            />
            <Row
              label="Última descarga"
              value={backendLastSync ? formatDate(backendLastSync) : 'Nunca'}
            />
            <Button
              title="Desconectar backend"
              variant="secondary"
              loading={backendBusy === 'disconnect'}
              disabled={Boolean(backendBusy)}
              onPress={() => void disconnectFromBackend()}
            />
          </>
        ) : (
          <Row label="Estado" value="Sin conectar" />
        )}
        {backendStatus ? (
          <p
            className={`mt-3 text-sm font-semibold ${backendStatus.error ? 'text-danger' : 'text-primary-dark'}`}
          >
            {backendStatus.text}
          </p>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>Cuenta y conexión</SectionTitle>
        {user ? (
          <>
            <Row label="Usuario" value={user.name} />
            <Row label="Rol de acceso" value={USER_ROLE_LABEL[user.role] ?? user.role} />
          </>
        ) : null}
        <Row label="Conexión con GitHub" value={githubConfigured ? 'Configurada' : 'Sin configurar'} />
        <Row label="Conexión con el backend" value={backendConnected ? 'Conectada' : 'Sin conectar'} />
        <Row label="Última sincronización" value={lastSync ? formatDate(lastSync) : 'Nunca'} />
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Button
            title="Ir a Sincronización"
            variant="secondary"
            onPress={() => router.push('/sincronizacion')}
          />
          {isMasterUser ? (
            <Button
              title="Gestionar usuarios"
              variant="secondary"
              onPress={() => router.push('/usuarios')}
            />
          ) : null}
          <Button
            title="Configurar accesos de Home"
            variant="secondary"
            onPress={() => router.push('/configurar-home')}
          />
        </div>
      </Card>
    </Screen>
  );
}
