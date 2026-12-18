'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApp } from '@/components/app-provider';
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
import {
  backendCreateUser,
  backendDeleteUser,
  backendListUsers,
  backendUpdateUser,
  getBackendConfig,
  type BackendRole,
  type BackendUser,
} from '@/lib/backend-api';
import { confirmDialog } from '@/lib/dialogs';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ROLE_OPTIONS: { value: BackendRole; label: string; description: string }[] = [
  {
    value: 'master',
    label: 'Maestro',
    description: 'Control total: usuarios, configuración y todos los datos.',
  },
  {
    value: 'replica',
    label: 'Réplica',
    description: 'Dispositivo secundario para sincronizar datos con el maestro.',
  },
  {
    value: 'client',
    label: 'Cliente',
    description: 'Acceso de cliente: solo consulta sus propios pedidos.',
  },
];

const ROLE_LABEL: Record<BackendRole, string> = {
  master: 'Maestro',
  replica: 'Réplica',
  client: 'Cliente',
};

type Status = { text: string; error?: boolean };

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function UsuariosPage() {
  const { user: sessionUser } = useApp();
  const token = getBackendConfig().token;

  const [usuarios, setUsuarios] = useState<BackendUser[] | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const [saving, setSaving] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const loadErrorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    statusRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [status]);
  useEffect(() => {
    loadErrorRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [loadError]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<BackendRole>('replica');
  const [customerId, setCustomerId] = useState('');
  const [active, setActive] = useState(true);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  const loadUsers = useCallback(async () => {
    if (!token) return;
    try {
      const result = await backendListUsers(token);
      setUsuarios(Array.isArray(result.users) ? result.users : []);
      setLoadError('');
    } catch (error) {
      setLoadError(messageFrom(error, 'No se pudieron cargar los usuarios del backend.'));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void (async () => {
      try {
        const result = await backendListUsers(token);
        if (cancelled) return;
        setUsuarios(Array.isArray(result.users) ? result.users : []);
        setLoadError('');
      } catch (error) {
        if (cancelled) return;
        setLoadError(messageFrom(error, 'No se pudieron cargar los usuarios del backend.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const openNew = () => {
    setEditingId(null);
    setEmail('');
    setName('');
    setRole('replica');
    setCustomerId('');
    setActive(true);
    setPassword('');
    setConfirm('');
    setStatus(null);
    setFormOpen(true);
  };

  const openEdit = (target: BackendUser) => {
    setEditingId(target.id);
    setEmail(target.email);
    setName(target.name);
    setRole(target.role);
    setCustomerId(target.customer_id ?? '');
    setActive(target.active);
    setPassword('');
    setConfirm('');
    setStatus(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setPassword('');
    setConfirm('');
  };

  const isSelf = (target: BackendUser) =>
    Boolean(sessionUser && sessionUser.username.toLowerCase() === target.email.toLowerCase());

  const saveUser = async () => {
    if (saving || !token) return;
    setStatus(null);

    const normalizedEmail = email.trim().toLowerCase();
    const nombre = name.trim();

    if (!editingId) {
      if (!EMAIL_PATTERN.test(normalizedEmail)) {
        setStatus({ text: 'Escribe un correo electrónico válido.', error: true });
        return;
      }
      if (usuarios?.some((item) => item.email.toLowerCase() === normalizedEmail)) {
        setStatus({ text: `Ya existe un usuario con el correo "${normalizedEmail}".`, error: true });
        return;
      }
    }
    if (!nombre) {
      setStatus({ text: 'Escribe el nombre de la persona.', error: true });
      return;
    }
    if (password.length > 256) {
      setStatus({ text: 'La contraseña no puede tener más de 256 caracteres.', error: true });
      return;
    }
    if (!editingId || password) {
      if (password.length < 8) {
        setStatus({ text: 'La contraseña debe tener al menos 8 caracteres.', error: true });
        return;
      }
      if (password !== confirm) {
        setStatus({ text: 'Las dos contraseñas no coinciden.', error: true });
        return;
      }
    }

    const target = editingId ? usuarios?.find((item) => item.id === editingId) ?? null : null;
    if (editingId && !target) {
      setStatus({ text: 'El usuario que intentas editar ya no existe en la lista.', error: true });
      return;
    }
    if (target && isSelf(target) && !active) {
      setStatus({ text: 'No puedes desactivar tu propia cuenta.', error: true });
      return;
    }

    setSaving(true);
    try {
      if (target) {
        const patch: { name: string; role: BackendRole; active: boolean; password?: string } = {
          name: nombre,
          role,
          active,
        };
        if (password) patch.password = password;
        await backendUpdateUser(target.id, patch, token);
        setStatus({ text: `Usuario "${nombre}" actualizado en el backend.` });
      } else {
        await backendCreateUser(
          {
            email: normalizedEmail,
            password,
            name: nombre,
            role,
            ...(role === 'client' && customerId.trim() ? { customer_id: customerId.trim() } : {}),
          },
          token,
        );
        setStatus({ text: `Usuario "${nombre}" creado en el backend.` });
      }
      closeForm();
      await loadUsers();
    } catch (error) {
      setStatus({ text: messageFrom(error, 'No se pudo guardar el usuario.'), error: true });
    } finally {
      setSaving(false);
    }
  };

  const deactivateUser = async (target: BackendUser) => {
    if (saving || !token) return;
    if (isSelf(target)) {
      setStatus({ text: 'No puedes desactivar tu propia cuenta.', error: true });
      return;
    }
    if (
      !(await confirmDialog(
        'Desactivar usuario',
        `¿Desactivar al usuario "${target.name}" (${target.email})? No podrá iniciar sesión.`,
      ))
    ) {
      return;
    }
    setStatus(null);
    setSaving(true);
    try {
      await backendDeleteUser(target.id, token);
      if (editingId === target.id) closeForm();
      setStatus({ text: `Usuario "${target.email}" desactivado.` });
      await loadUsers();
    } catch (error) {
      setStatus({ text: messageFrom(error, 'No se pudo desactivar el usuario.'), error: true });
    } finally {
      setSaving(false);
    }
  };

  if (!token) {
    return (
      <Screen>
        <SectionTitle>Usuarios</SectionTitle>
        <Card>
          <p className="text-sm text-muted">
            La gestión de usuarios usa el backend y esta sesión no está conectada a él. Vuelve a
            iniciar sesión con tu correo del backend o conecta el backend en Configuración.
          </p>
          <Link
            href="/configuracion"
            className="mt-3 inline-flex rounded-xl border border-line bg-surface px-4 py-2 text-sm font-bold text-primary-dark hover:bg-primary-light/60"
          >
            Ir a Configuración
          </Link>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <SectionTitle>Usuarios</SectionTitle>
      <p className="mb-4 text-sm text-muted">
        Alta, edición y baja de las personas que pueden entrar a Yogurt Pro. Los usuarios se
        guardan en el backend y se usan para iniciar sesión. Solo el rol administrador puede abrir
        esta pantalla.
      </p>

      {status ? (
        <p
          ref={statusRef}
          role={status.error ? 'alert' : 'status'}
          className={`mb-4 rounded-xl px-3 py-2 text-sm font-semibold ${
            status.error ? 'bg-[#FDEDEC] text-danger' : 'bg-primary-light text-primary-dark'
          }`}
        >
          {status.text}
        </p>
      ) : null}

      {formOpen ? (
        <Card>
          <SectionTitle>{editingId ? 'Editar usuario' : 'Nuevo usuario'}</SectionTitle>
          <Field
            label="Correo electrónico (para iniciar sesión)"
            value={email}
            onChangeText={setEmail}
            placeholder="persona@correo.com"
            editable={!editingId}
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
                    <span className="mt-0.5 block text-xs text-muted">{option.description}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {role === 'client' ? (
            <Field
              label="ID del cliente (opcional)"
              value={customerId}
              onChangeText={setCustomerId}
              placeholder="Identificador del cliente en el backend"
              autoCapitalize="none"
            />
          ) : null}

          <Field
            label={
              editingId
                ? 'Nueva contraseña (déjala vacía para no cambiarla)'
                : 'Contraseña (mínimo 8 caracteres)'
            }
            value={password}
            onChangeText={setPassword}
            placeholder={editingId ? 'Sin cambios' : 'Al menos 8 caracteres'}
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

          {editingId ? (
            <SwitchField
              label="Cuenta activa"
              value={active}
              onValueChange={setActive}
              description="Si la desactivas, esa persona no podrá iniciar sesión."
            />
          ) : null}

          <Button
            title={editingId ? 'Guardar cambios' : 'Crear usuario'}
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
            onClick={() => {
              setLoading(true);
              void loadUsers();
            }}
            className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-primary-dark transition-colors hover:bg-primary-light/60 disabled:opacity-50"
          >
            {loading ? 'Cargando…' : 'Recargar'}
          </button>
        </div>

        {loadError ? (
          <p
            ref={loadErrorRef}
            className="rounded-xl bg-[#FDEDEC] px-3 py-2 text-sm font-semibold text-danger"
          >
            {loadError}
          </p>
        ) : loading && usuarios === null ? (
          <p className="text-sm text-muted">Cargando usuarios desde el backend…</p>
        ) : usuarios && usuarios.length === 0 ? (
          <EmptyState message="No hay usuarios en el backend. Crea el primero con Nuevo usuario." />
        ) : usuarios ? (
          usuarios.map((item) => {
            const self = isSelf(item);
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 py-2.5 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">
                    {item.name}
                    {self ? (
                      <span className="ml-1.5 text-xs font-semibold text-muted">(tú)</span>
                    ) : null}
                  </p>
                  <p className="truncate text-xs text-muted">{item.email}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Badge tone={item.role === 'master' ? 'primary' : 'neutral'}>
                      {ROLE_LABEL[item.role] ?? item.role}
                    </Badge>
                    {!item.active ? <Badge tone="amber">Inactivo</Badge> : null}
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
                  {!self && item.active ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void deactivateUser(item)}
                      className="rounded-lg border border-[#F5D5D1] bg-[#FDEDEC] px-3 py-1.5 text-xs font-bold text-danger transition-colors hover:brightness-95 disabled:opacity-50"
                    >
                      Desactivar
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })
        ) : null}
      </Card>

      <p className="rounded-xl bg-app-bg px-3 py-2 text-xs leading-[17px] text-muted">
        Los usuarios y contraseñas se guardan en el backend. Para iniciar sesión usa tu correo y
        contraseña; el rol define qué pantallas puedes abrir.
      </p>
    </Screen>
  );
}
