'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';

import { getBackendSession, getSessionInfo } from '@/app/actions/auth';
import { DialogHost } from '@/components/dialog-host';
import type { SessionUser } from '@/lib/auth-core';
import type { AppDb } from '@/lib/store';
import { getDb } from '@/lib/store';
import { seedDbFromActions } from '@/lib/seed';
import { getBackendConfig, saveBackendConfig } from '@/lib/backend-api';
import { pullBackendBootstrap } from '@/lib/backend-sync';
import { hasConfigAccess, revokeConfigAccess } from '@/lib/config-access';
import {
  getDeviceRole,
  getMasterIp,
  getSetting,
  setDeviceRole,
  setMasterIp,
  setSetting,
} from '@/lib/sync';
import {
  DEVICE_ID_KEY,
  DEVICE_ROLE_KEY,
  LAST_SYNC_KEY,
  isLockedRole,
  type DeviceRole,
} from '@/lib/sync-protocol';

type AppContextValue = {
  db: AppDb | null;
  deviceId: string;
  role: DeviceRole | null;
  ready: boolean;
  user: SessionUser | null;
  masterIp: string;
  lastSync: string | null;
  changingRole: boolean;
  setRole: (role: DeviceRole) => Promise<void>;
  setMasterAddress: (ip: string) => Promise<void>;
  refreshLastSync: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: PropsWithChildren) {
  const [db, setDb] = useState<AppDb | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const [role, setRoleState] = useState<DeviceRole | null>('master');
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [masterIp, setMasterIpState] = useState('');
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [changingRole, setChangingRole] = useState(false);

  const refreshLastSync = useCallback(async () => {
    if (!db) return;
    setLastSync(getSetting(db, LAST_SYNC_KEY));
  }, [db]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      void getSessionInfo()
        .then((info) => {
          if (!cancelled) setUser(info);
        })
        .catch(() => {
          // Si falla la consulta de sesión se muestra la app igualmente.
        });
      const store = getDb();
      try {
        await seedDbFromActions(store);
      } catch (error) {
        console.error('No se pudieron cargar los datos de prueba:', error);
      }
      try {
        const serverBackend = await getBackendSession();
        if (serverBackend) {
          saveBackendConfig({
            url: serverBackend.url,
            email: serverBackend.user.email,
            token: serverBackend.token,
            user: serverBackend.user,
          });
        }
      } catch (error) {
        console.error('No se pudo leer la sesión del backend:', error);
      }
      if (getBackendConfig().token) {
        try {
          await pullBackendBootstrap(store);
        } catch (error) {
          console.error('No se pudieron cargar los datos del backend:', error);
        }
      }
      if (cancelled) return;
      let id = getSetting(store, DEVICE_ID_KEY);
      if (!id) {
        id = store.newId();
        setSetting(store, DEVICE_ID_KEY, id);
      }
      let currentRole = getDeviceRole(store);
      if (!currentRole) {
        setSetting(store, DEVICE_ROLE_KEY, 'master');
        currentRole = 'master';
      }
      setDb(store);
      setDeviceId(id);
      setRoleState(currentRole);
      setMasterIpState(getMasterIp(store));
      setLastSync(getSetting(store, LAST_SYNC_KEY));
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setRole = useCallback(
    async (nextRole: DeviceRole) => {
      if (!db) throw new Error('Base de datos no lista');
      if (isLockedRole(role)) {
        if (role === nextRole) return;
        if (!hasConfigAccess(db)) {
          throw new Error(
            'Este rol está bloqueado. Desbloquea la configuración con el token para cambiarlo.',
          );
        }
      }
      setChangingRole(true);
      try {
        setDeviceRole(db, nextRole);
        revokeConfigAccess(db);
        setRoleState(nextRole);
      } finally {
        setChangingRole(false);
      }
    },
    [db, role],
  );

  const setMasterAddress = useCallback(
    async (ip: string) => {
      if (!db) return;
      setMasterIp(db, ip);
      setMasterIpState(ip.trim());
    },
    [db],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      db,
      deviceId,
      role,
      ready,
      user,
      masterIp,
      lastSync,
      changingRole,
      setRole,
      setMasterAddress,
      refreshLastSync,
    }),
    [
      db,
      deviceId,
      role,
      ready,
      user,
      masterIp,
      lastSync,
      changingRole,
      setRole,
      setMasterAddress,
      refreshLastSync,
    ],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <DialogHost />
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp debe usarse dentro de AppProvider');
  return context;
}

/** Base de datos lista para usar en pantallas que solo se muestran cuando la app cargó. */
export function useDb(): AppDb {
  const { db } = useApp();
  if (!db) throw new Error('La base de datos aún no está lista');
  return db;
}
