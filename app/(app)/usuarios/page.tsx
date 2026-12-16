'use client';

import { useEffect, useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Screen,
  SectionTitle,
  SwitchField,
} from '@/components/ui';
import { hashPassword, isUserRole, type StoredUser, type UserRole } from '@/lib/auth-core';
import { confirmDialog } from '@/lib/dialogs';
import type { GithubConfig } from '@/lib/github-sync';
import {
  getUsuariosGithubConfig,
  isUsuariosGithubConfigured,
  loadUsuariosFromGithub,
  saveUsuariosToGithub,
  setUsuariosGithubConfig,
} from '@/lib/usuarios-sync';

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

const ROLE_OPTIONS: { value: UserRole; label: string; description: string }[] = [
  {
    value: 'admin',
    label: 'Administrador',
    description: 'Accede a todo: Configuración, Sincronización, Usuarios y el resto de pantallas.',
  },
  {
    value: 'operador',
    label: 'Operador',
    description: 'Usa Pedidos, Clientes, Producción y el resto de pantallas, sin administración.',
  },
];

type Status = { text: string; error?: boolean };

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function UsuariosPage() {
  const db = useDb();
  const { user: sessionUser } = useApp();

  const [savedConfig, setSavedConfig] = useState<GithubConfig>(() => getUsuariosGithubConfig(db));
  const [config, setConfig] = useState<GithubConfig>(() => getUsuariosGithubConfig(db));
  const configured = isUsuariosGithubConfigured(savedConfig);
  const hasUnsavedChanges =
    config.repoUrl !== savedConfig.repoUrl ||
    config.user !== savedConfig.user ||
    config.token !== savedConfig.token ||
    config.branch !== savedConfig.branch;

  const [usuarios, setUsuarios] = useState<StoredUser[] | null>(null);
  const [loading, setLoading] = useState(configured);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const [saving, setSaving] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUsername, setEditingUsername] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('operador');
  const [active, setActive] = useState(true);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    loadUsuariosFromGithub(savedConfig)
      .then((list) => {
        if (!cancelled) setUsuarios(list);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(messageFrom(error, 'No se pudieron cargar los usuarios.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [savedConfig, configured]);

  const saveConfig = () => {
    if (!config.repoUrl.trim() || !config.user.trim() || !config.token.trim()) {
      setStatus({ text: 'Completa la URL del repositorio, el usuario y el token.', error: true });
      return;
    }
    setUsuariosGithubConfig(db, config);
    setSavedConfig({ ...config });
    setUsuarios(null);
    setLoading(true);
    setLoadError('');
    setStatus({ text: 'Conexión guardada en este dispositivo. Cargando usuarios…' });
  };

  const reload = async () => {
    if (hasUnsavedChanges) {
      setStatus({
        text: 'Guarda la conexión para cargar los usuarios con los datos nuevos.',
        error: true,
      });
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      setUsuarios(await loadUsuariosFromGithub(savedConfig));
    } catch (error) {
      setLoadError(messageFrom(error, 'No se pudieron cargar los usuarios.'));
    } finally {
      setLoading(false);
    }
  };

  const openNew = () => {
    setEditingUsername(null);
    setUsername('');
    setName('');
    setRole('operador');
    setActive(true);
    setPassword('');
    setConfirm('');
    setStatus(null);
    setFormOpen(true);
  };

  const openEdit = (target: StoredUser) => {
    setEditingUsername(target.usuario);
    setUsername(target.usuario);
    setName(target.nombre);
    setRole(target.rol);
    setActive(target.activo);
    setPassword('');
    setConfirm('');
    setStatus(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingUsername(null);
    setPassword('');
    setConfirm('');
  };

  const isSelf = (target: StoredUser) =>
    Boolean(sessionUser && sessionUser.username.toLowerCase() === target.usuario.toLowerCase());

  const saveUser = async () => {
    if (saving || !usuarios) return;
    setStatus(null);
    if (hasUnsavedChanges) {
      setStatus({ text: 'Guarda la conexión antes de guardar usuarios.', error: true });
      return;
    }

    const normalized = username.trim().toLowerCase();
    const nombre = name.trim() || normalized;

    if (!USERNAME_PATTERN.test(normalized)) {
      setStatus({
        text: 'El usuario debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.',
        error: true,
      });
      return;
    }
    if (!isUserRole(role)) {
      setStatus({ text: 'Elige un rol válido.', error: true });
      return;
    }
    if (!editingUsername && usuarios.some((item) => item.usuario === normalized)) {
      setStatus({ text: `Ya existe un usuario "${normalized}".`, error: true });
      return;
    }
    if (password.length > 256) {
      setStatus({ text: 'La contraseña no puede tener más de 256 caracteres.', error: true });
      return;
    }
    if (!editingUsername || password) {
      if (password.length < 8) {
        setStatus({ text: 'La contraseña debe tener al menos 8 caracteres.', error: true });
        return;
      }
      if (password !== confirm) {
        setStatus({ text: 'Las dos contraseñas no coinciden.', error: true });
        return;
      }
    }

    const target = editingUsername
      ? usuarios.find((item) => item.usuario === editingUsername) ?? null
      : null;
    if (editingUsername && !target) {
      setStatus({ text: 'El usuario que intentas editar ya no existe en la lista.', error: true });
      return;
    }
    if (target && isSelf(target) && !active) {
      setStatus({ text: 'No puedes desactivar tu propia cuenta.', error: true });
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const passwordHash = password ? await hashPassword(password) : target?.passwordHash ?? '';

      const next = usuarios.slice();
      if (target) {
        const index = next.indexOf(target);
        next[index] = {
          ...target,
          nombre,
          rol: role,
          activo: active,
          passwordHash,
          updatedAt: now,
        };
      } else {
        next.push({
          usuario: normalized,
          nombre,
          rol: role,
          activo: true,
          passwordHash,
          createdAt: now,
          updatedAt: now,
        });
      }

      const activeAdmins = next.filter((item) => item.activo && item.rol === 'admin').length;
      if (activeAdmins === 0) {
        throw new Error('Debe quedar al menos un administrador activo.');
      }

      await saveUsuariosToGithub(savedConfig, next);
      setUsuarios(next);
      closeForm();
      setStatus({
        text: 'Usuario guardado en GitHub. Netlify aplicará el cambio en el próximo despliegue (tarda 1-2 minutos).',
      });
    } catch (error) {
      setStatus({ text: messageFrom(error, 'No se pudo guardar el usuario.'), error: true });
    } finally {
      setSaving(false);
    }
  };

  const deleteUser = async (target: StoredUser) => {
    if (saving || !usuarios) return;
    if (hasUnsavedChanges) {
      setStatus({ text: 'Guarda la conexión antes de eliminar usuarios.', error: true });
      return;
    }
    if (isSelf(target)) {
      setStatus({ text: 'No puedes eliminar tu propia cuenta.', error: true });
      return;
    }
    if (!(await confirmDialog('Eliminar usuario', `¿Eliminar al usuario "${target.nombre}" (${target.usuario})?`))) {
      return;
    }

    setStatus(null);
    setSaving(true);
    try {
      const next = usuarios.filter((item) => item.usuario !== target.usuario);
      const activeAdmins = next.filter((item) => item.activo && item.rol === 'admin').length;
      if (activeAdmins === 0) {
        throw new Error('Debe quedar al menos un administrador activo.');
      }
      await saveUsuariosToGithub(savedConfig, next);
      setUsuarios(next);
      if (editingUsername === target.usuario) closeForm();
      setStatus({
        text: `Usuario "${target.usuario}" eliminado en GitHub. Netlify aplicará el cambio en el próximo despliegue.`,
      });
    } catch (error) {
      setStatus({ text: messageFrom(error, 'No se pudo eliminar el usuario.'), error: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <SectionTitle>Usuarios</SectionTitle>
      <p className="mb-4 text-sm text-muted">
        Alta, edición y baja de las personas que pueden entrar a Yogurt Pro. Solo el rol
        administrador puede abrir esta pantalla.
      </p>

      {status ? (
        <p
          role={status.error ? 'alert' : 'status'}
          className={`mb-4 rounded-xl px-3 py-2 text-sm font-semibold ${
            status.error ? 'bg-[#FDEDEC] text-danger' : 'bg-primary-light text-primary-dark'
          }`}
        >
          {status.text}
        </p>
      ) : null}

      <Card>
        <SectionTitle>Conexión con el repositorio de la app</SectionTitle>
        <p className="mb-3 text-[13px] leading-[19px] text-muted">
          Este es el repositorio del frontend, donde está <strong>data/usuarios.json</strong>. Es
          independiente del repositorio de Sincronización. Usa un token con permiso de lectura y
          escritura sobre este repositorio; el token se guarda solo en este dispositivo.
        </p>
        <Field
          label="URL del repositorio"
          value={config.repoUrl}
          onChangeText={(value) => setConfig((current) => ({ ...current, repoUrl: value }))}
          placeholder="https://github.com/usuario/yogurt-pro-nextjs"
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
          disabled={saving || !hasUnsavedChanges}
          onPress={saveConfig}
        />
        {configured && hasUnsavedChanges ? (
          <p className="mt-2 text-xs text-muted">
            Guarda la conexión para cargar y editar los usuarios.
          </p>
        ) : null}
      </Card>

      {configured ? (
        <>
          {formOpen ? (
            <Card>
              <SectionTitle>{editingUsername ? 'Editar usuario' : 'Nuevo usuario'}</SectionTitle>
              <Field
                label="Usuario (para iniciar sesión)"
                value={username}
                onChangeText={(value) => setUsername(value)}
                placeholder="Ej.: maria"
                editable={!editingUsername}
                autoCapitalize="none"
              />
              <Field
                label="Nombre"
                value={name}
                onChangeText={setName}
                placeholder="Nombre de la persona"
              />

              <p className="mb-1.5 text-[13px] font-semibold text-muted">Rol</p>
              <div className="mb-4">
                {ROLE_OPTIONS.map((option) => {
                  const selected = role === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={saving}
                      onClick={() => setRole(option.value)}
                      className={`flex w-full items-center gap-3 border-b border-line py-2.5 text-left last:border-b-0 ${
                        selected ? 'bg-primary-light/60' : ''
                      }`}
                    >
                      <span className={`text-xl ${selected ? 'text-primary' : 'text-muted'}`}>
                        {selected ? '◉' : '○'}
                      </span>
                      <span className="flex-1">
                        <span className="block text-[15px] font-semibold text-ink">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted">
                          {option.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <Field
                label={
                  editingUsername
                    ? 'Nueva contraseña (déjala vacía para no cambiarla)'
                    : 'Contraseña (mínimo 8 caracteres)'
                }
                value={password}
                onChangeText={setPassword}
                placeholder={editingUsername ? 'Sin cambios' : 'Al menos 8 caracteres'}
                secureTextEntry
                autoCapitalize="none"
              />
              <Field
                label="Repite la contraseña"
                value={confirm}
                onChangeText={setConfirm}
                placeholder="Repite la contraseña"
                secureTextEntry
                autoCapitalize="none"
              />

              {editingUsername ? (
                <SwitchField
                  label="Cuenta activa"
                  value={active}
                  onValueChange={setActive}
                  description="Si la desactivas, esa persona no podrá iniciar sesión."
                />
              ) : null}

              <Button
                title={editingUsername ? 'Guardar cambios' : 'Crear usuario'}
                loading={saving}
                disabled={saving}
                onPress={() => void saveUser()}
              />
              <Button
                title="Cancelar"
                variant="secondary"
                disabled={saving}
                onPress={closeForm}
              />
            </Card>
          ) : (
            <Button
              title="Nuevo usuario"
              disabled={loading || Boolean(loadError) || saving}
              onPress={openNew}
            />
          )}

          <Card>
            <div className="mb-3 flex items-center justify-between gap-3">
              <SectionTitle className="mb-0">Cuentas con acceso</SectionTitle>
              <button
                type="button"
                disabled={loading || saving}
                onClick={() => void reload()}
                className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-primary-dark transition-colors hover:bg-primary-light/60 disabled:opacity-50"
              >
                {loading ? 'Cargando…' : 'Recargar'}
              </button>
            </div>

            {loadError ? (
              <p className="rounded-xl bg-[#FDEDEC] px-3 py-2 text-sm font-semibold text-danger">
                {loadError}
              </p>
            ) : loading && usuarios === null ? (
              <p className="text-sm text-muted">Cargando usuarios desde GitHub…</p>
            ) : usuarios && usuarios.length === 0 ? (
              <EmptyState message="No hay usuarios en data/usuarios.json. Crea el primero con Nuevo usuario." />
            ) : usuarios ? (
              usuarios.map((item) => {
                const self = isSelf(item);
                return (
                  <div
                    key={item.usuario}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 py-2.5 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">
                        {item.nombre}
                        {self ? <span className="ml-1.5 text-xs font-semibold text-muted">(tú)</span> : null}
                      </p>
                      <p className="truncate text-xs text-muted">{item.usuario}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <Badge tone={item.rol === 'admin' ? 'primary' : 'neutral'}>
                          {item.rol === 'admin' ? 'Administrador' : 'Operador'}
                        </Badge>
                        {!item.activo ? <Badge tone="amber">Inactivo</Badge> : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => openEdit(item)}
                        className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-primary-dark transition-colors hover:bg-primary-light/60 disabled:opacity-50"
                      >
                        Editar
                      </button>
                      {!self ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void deleteUser(item)}
                          className="rounded-lg border border-[#F5D5D1] bg-[#FDEDEC] px-3 py-1.5 text-xs font-bold text-danger transition-colors hover:brightness-95 disabled:opacity-50"
                        >
                          Eliminar
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })
            ) : null}
          </Card>

          <p className="rounded-xl bg-app-bg px-3 py-2 text-xs leading-[17px] text-muted">
            Las contraseñas se guardan cifradas. Los cambios se publican en GitHub y Netlify los
            aplica al desplegar; después, las sesiones nuevas usan el rol y el estado actuales de la
            cuenta.
          </p>
        </>
      ) : null}
    </Screen>
  );
}
