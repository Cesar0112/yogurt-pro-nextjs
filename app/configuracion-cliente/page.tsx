'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useDb } from '@/components/app-provider';
import { Button, Card, EmptyState, Field, Screen, SectionTitle } from '@/components/ui';
import { grantConfigAccess, hasConfigAccess } from '@/lib/config-access';
import { getClientProfile, setClientProfile, type ClientProfile } from '@/lib/client-profile';
import { getGithubConfig, listMasterRows, setGithubConfig, type GithubConfig } from '@/lib/github-sync';
import { moneyWithSymbolPrefix } from '@/lib/sms';

type CustomerRow = Record<string, unknown>;

export default function ConfiguracionClientePage() {
  const db = useDb();
  const router = useRouter();
  const [savedConfig, setSavedConfig] = useState<GithubConfig>({
    repoUrl: '',
    user: '',
    token: '',
    branch: '',
  });
  const [config, setConfig] = useState<GithubConfig>({ repoUrl: '', user: '', token: '', branch: '' });
  const [tokenInput, setTokenInput] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [editing, setEditing] = useState(false);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRow | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const stored = getGithubConfig(db);
    const access = hasConfigAccess(db);
    const currentProfile = getClientProfile(db);
    setSavedConfig(stored);
    setConfig(stored);
    setProfile(currentProfile);
    setUnlocked(access || !stored.token.trim());
    setEditing(!currentProfile);
    setCustomers(db.activeRows('customers').slice() as CustomerRow[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unlock = () => {
    if (!savedConfig.token.trim()) {
      setStatus('No hay un token guardado en este dispositivo.');
      return;
    }
    if (tokenInput.trim() === savedConfig.token.trim()) {
      grantConfigAccess(db);
      setUnlocked(true);
      setStatus('Acceso desbloqueado. Ya puedes cambiar la configuración.');
    } else {
      setStatus('El token no coincide con el guardado.');
    }
  };

  const loadFromMaster = async () => {
    setBusy(true);
    setStatus('');
    try {
      const rows = await listMasterRows(config, 'customers');
      setCustomers(rows);
      setStatus(
        rows.length
          ? `${rows.length} clientes cargados del maestro.`
          : 'El maestro no tiene clientes publicados.',
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudieron cargar los clientes');
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    setBusy(true);
    setStatus('');
    try {
      if (!config.repoUrl.trim() || !config.user.trim() || !config.token.trim()) {
        throw new Error('Completa la URL del repositorio, el usuario y el token.');
      }
      const source = selectedCustomer ?? profile?.customer ?? null;
      if (!source) {
        throw new Error('Elige el cliente que eres en la lista.');
      }
      setGithubConfig(db, config);
      const savedProfile: ClientProfile = {
        customerId: String(source.id ?? profile?.customerId ?? ''),
        name: String(source.name ?? profile?.name ?? '').trim(),
        phone:
          typeof source.phone === 'string' && source.phone.trim()
            ? source.phone.trim()
            : profile?.phone ?? null,
        unitPrice: Number(source.price_per_order) || profile?.unitPrice || 0,
        habitualQuantity: Math.max(
          1,
          Math.floor(Number(source.habitual_quantity) || profile?.habitualQuantity || 1),
        ),
        customer: source,
      };
      setClientProfile(db, savedProfile);
      setProfile(savedProfile);
      setSavedConfig({ ...config });
      setEditing(false);
      setStatus('Configuración guardada. Ya puedes hacer tu pedido.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo guardar');
    } finally {
      setBusy(false);
    }
  };

  const summaryCard = profile ? (
    <Card>
      <p className="mb-2.5 text-[13px] leading-[19px] text-muted">Cliente configurado en este dispositivo:</p>
      <p className="text-[15px] font-bold text-ink">{profile.name}</p>
      <p className="mt-0.5 text-xs text-muted">
        {moneyWithSymbolPrefix(profile.unitPrice)} por pedido · {profile.habitualQuantity} pomos
        habituales
      </p>
    </Card>
  ) : null;

  if (!unlocked) {
    return (
      <Screen>
        <SectionTitle>Configuración</SectionTitle>
        {summaryCard}
        <Card>
          <p className="mb-2.5 text-[13px] leading-[19px] text-muted">
            Escribe el token de acceso guardado en este dispositivo para poder ver y cambiar la
            configuración.
          </p>
          <Field
            label="Token de acceso"
            value={tokenInput}
            onChangeText={setTokenInput}
            placeholder="Token de GitHub"
            secureTextEntry
            autoCapitalize="none"
          />
          <Button title="Desbloquear" onPress={unlock} />
          {status ? <p className="mt-3 font-semibold text-danger">{status}</p> : null}
        </Card>
      </Screen>
    );
  }

  const configured = Boolean(profile && savedConfig.repoUrl.trim() && savedConfig.token.trim());

  if (configured && !editing && profile) {
    return (
      <Screen>
        <SectionTitle>Configuración</SectionTitle>
        <Card>
          <p className="mb-2.5 text-[13px] leading-[19px] text-muted">Cliente identificado</p>
          <p className="text-[15px] font-bold text-ink">{profile.name}</p>
          <p className="mt-0.5 text-xs text-muted">
            {moneyWithSymbolPrefix(profile.unitPrice)} por pedido · {profile.habitualQuantity}{' '}
            pomos habituales
          </p>
        </Card>
        {!unlocked ? (
          <Card>
            <p className="mb-2.5 text-[13px] leading-[19px] text-muted">
              Para cambiar la configuración, escribe el token de acceso guardado en este
              dispositivo.
            </p>
            <Field
              label="Token de acceso"
              value={tokenInput}
              onChangeText={setTokenInput}
              placeholder="Token de GitHub"
              secureTextEntry
              autoCapitalize="none"
            />
            <Button title="Desbloquear" onPress={unlock} />
            {status ? <p className="mt-3 font-semibold text-danger">{status}</p> : null}
          </Card>
        ) : (
          <Card>
            <p className="mb-2.5 text-[13px] leading-[19px] text-muted">Acceso desbloqueado.</p>
            <Button title="Editar configuración" variant="secondary" onPress={() => setEditing(true)} />
          </Card>
        )}
      </Screen>
    );
  }

  const q = search.trim().toLowerCase();
  const filtered = customers.filter((customer) => {
    if (!q) return true;
    return String(customer.name ?? '').toLowerCase().includes(q);
  });

  return (
    <Screen>
      <SectionTitle>Configuración del cliente</SectionTitle>

      {profile ? (
        <Card>
          <p className="mb-2.5 text-[13px] leading-[19px] text-muted">Cliente identificado</p>
          <p className="text-[15px] font-bold text-ink">{profile.name}</p>
          <p className="mt-0.5 text-xs text-muted">
            {moneyWithSymbolPrefix(profile.unitPrice)} por pedido · {profile.habitualQuantity}{' '}
            pomos habituales
          </p>
        </Card>
      ) : null}

      <Card>
        <p className="mb-2.5 text-[13px] leading-[19px] text-muted">
          {profile
            ? 'Puedes cambiar el cliente identificado o la conexión.'
            : 'Primero elige con qué cliente te identificas.'}{' '}
          La lista se descarga de master-json; si todavía no hay conexión se muestran los clientes
          guardados en el dispositivo.
        </p>
        <Button
          title="Cargar clientes del maestro"
          variant="secondary"
          loading={busy}
          disabled={busy}
          onPress={() => void loadFromMaster()}
        />
        <p className="mt-2.5 mb-1.5 text-xs font-semibold text-muted">Buscar cliente</p>
        <input
          className="mb-2 w-full rounded-[10px] border border-line bg-white px-2.5 py-2 text-[15px] text-ink outline-none focus:border-primary"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Escribe un nombre"
        />
        {customers.length === 0 ? (
          <EmptyState message="No hay clientes disponibles." />
        ) : filtered.length === 0 ? (
          <EmptyState message="No hay clientes con ese nombre." />
        ) : (
          filtered.map((customer) => {
            const id = String(customer.id ?? '');
            const activeId = String((selectedCustomer ?? profile?.customer)?.id ?? '');
            const active = activeId === id && Boolean(activeId);
            const price = Number(customer.price_per_order) || 0;
            return (
              <button
                key={id || String(customer.name)}
                type="button"
                onClick={() => setSelectedCustomer(customer)}
                className={`flex w-full items-center gap-2.5 border-b border-line px-2 py-2.5 text-left ${
                  active ? 'bg-primary-light' : ''
                }`}
              >
                <span className={active ? 'text-xl text-primary' : 'text-xl text-muted'}>
                  {active ? '◉' : '○'}
                </span>
                <span className="flex-1">
                  <span className="block text-[15px] font-bold text-ink">
                    {String(customer.name ?? '')}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {moneyWithSymbolPrefix(price)} por pedido ·{' '}
                    {String(customer.habitual_quantity ?? 1)} pomos habituales
                  </span>
                </span>
              </button>
            );
          })
        )}
      </Card>

      <Card>
        <SectionTitle>Conexión con GitHub</SectionTitle>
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
        <Button title="Guardar configuración" loading={busy} disabled={busy} onPress={save} />
        {profile ? (
          <div className="mt-2.5">
            <Button
              title="Cancelar"
              variant="secondary"
              onPress={() => {
                setConfig(savedConfig);
                setEditing(false);
              }}
            />
          </div>
        ) : null}
        {status ? <p className="mt-3 font-semibold text-primary-dark">{status}</p> : null}
      </Card>

      <Card>
        <p className="mb-2.5 text-[13px] leading-[19px] text-muted">
          Con el acceso desbloqueado puedes abrir la configuración completa del dispositivo,
          incluido el cambio de rol.
        </p>
        <Button
          title="Abrir configuración completa"
          variant="secondary"
          onPress={() => router.push('/configuracion')}
        />
      </Card>
    </Screen>
  );
}
