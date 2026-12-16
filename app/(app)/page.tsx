'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import { Icon, iconForRoute } from '@/components/icons';
import { EmptyState, Screen, StatCard } from '@/components/ui';
import { getShortcutById, type HomeShortcut } from '@/lib/home-shortcuts';
import { getHomeShortcutIds, setHomeShortcutIds } from '@/lib/home-settings';
import { confirmDialog } from '@/lib/dialogs';
import { getDashboardSummary, getTodayOrderProgress } from '@/lib/repository';
import { formatDate, formatCurrency, toDateInputValue } from '@/lib/format';

const ROLE_LABEL: Record<string, string> = {
  master: 'Maestro',
  replica: 'Secundario',
  client: 'Cliente',
};

export default function HomePage() {
  const db = useDb();
  const router = useRouter();
  const { role } = useApp();
  const [today] = useState(() => toDateInputValue(new Date()));
  const [summary] = useState(() => getDashboardSummary(db));
  const [progress] = useState(() => getTodayOrderProgress(db, today));
  const [shortcuts, setShortcuts] = useState<HomeShortcut[]>(() =>
    getHomeShortcutIds(db)
      .map(getShortcutById)
      .filter((item): item is HomeShortcut => Boolean(item)),
  );
  const [status, setStatus] = useState('');

  const persist = (next: HomeShortcut[], message: string) => {
    try {
      setHomeShortcutIds(db, next.map((item) => item.id));
      setStatus(message);
    } catch {
      setStatus('No se pudo guardar el nuevo orden.');
    }
  };

  const move = (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= shortcuts.length) return;
    const next = [...shortcuts];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    setShortcuts(next);
    persist(next, `${moved.label} movido a la posición ${to + 1}.`);
  };

  const removeShortcut = async (shortcut: HomeShortcut) => {
    if (!(await confirmDialog('Quitar acceso', `¿Quitar "${shortcut.label}" de los accesos directos?`))) {
      return;
    }
    const next = shortcuts.filter((item) => item.id !== shortcut.id);
    setShortcuts(next);
    persist(next, `${shortcut.label} quitado de Home.`);
  };

  const goalReached = progress.goal > 0 && progress.remaining === 0;
  const progressPercent =
    progress.goal > 0 ? Math.min(100, Math.round((progress.total / progress.goal) * 100)) : 0;

  return (
    <Screen>
      <section className="relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-primary-dark p-6 text-white shadow-lg shadow-primary/20 sm:p-7">
        <div
          className="pointer-events-none absolute -top-16 -right-12 h-52 w-52 rounded-full bg-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-white/5"
          aria-hidden="true"
        />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold tracking-wider uppercase">
              <Icon name="sparkles" size={13} />
              {ROLE_LABEL[role ?? ''] ?? 'Sin definir'}
            </span>
            <span className="text-xs text-white/75">{formatDate(today)}</span>
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-[28px]">
            Fábrica artesanal de yogur
          </h1>
          <p className="mt-1 max-w-xl text-sm leading-6 text-white/80">
            Resumen del proceso productivo: pedidos del día, producción, costes y margen.
          </p>

          <div className="mt-5 max-w-md">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-white/70 uppercase">
                  Pomos encargados hoy
                </p>
                <p className="mt-1 text-2xl font-extrabold">
                  {progress.total}
                  {progress.goal > 0 ? (
                    <span className="text-base font-semibold text-white/70">
                      {' '}
                      / {progress.goal}
                    </span>
                  ) : null}
                </p>
              </div>
              {progress.goal > 0 ? (
                <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">
                  {goalReached ? 'Meta cumplida' : `Faltan ${progress.remaining}`}
                </span>
              ) : null}
            </div>
            {progress.goal > 0 ? (
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-white transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            ) : (
              <p className="mt-2 text-xs text-white/70">
                Configura la meta diaria en Configuración.
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Encargados hoy"
          value={summary.todayOrders}
          hint={summary.dailyRetailGoal > 0 ? `Meta: ${summary.dailyRetailGoal}` : 'Sin meta diaria'}
          icon={<Icon name="clipboard" size={17} />}
        />
        <StatCard
          label="Pendientes hoy"
          value={summary.todayPending}
          hint={`${summary.todayDelivered} entregados`}
          tone="amber"
          icon={<Icon name="clock" size={17} />}
        />
        <StatCard
          label="Clientes"
          value={summary.customers}
          hint={`${summary.pendingOrders} pedidos pendientes`}
          tone="neutral"
          icon={<Icon name="users" size={17} />}
        />
        <StatCard
          label="Margen bruto"
          value={formatCurrency(summary.margin)}
          hint={`Ingresos ${formatCurrency(summary.revenue)}`}
          icon={<Icon name="wallet" size={17} />}
        />
      </div>

      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold tracking-tight text-ink sm:text-[17px]">
            Accesos directos
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Usa ← → para cambiar el orden y × para quitar un acceso.
          </p>
        </div>
        <Link
          href="/configurar-home"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-[13px] font-bold text-primary-dark transition-colors hover:bg-primary-light/60"
        >
          <Icon name="sliders" size={15} />
          Configurar
        </Link>
      </div>

      {shortcuts.length === 0 ? (
        <EmptyState
          icon="sliders"
          message="Todavía no hay accesos. Pulsa Configurar para elegirlos."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shortcuts.map((shortcut, index) => (
            <div
              key={shortcut.id}
              className="group relative rounded-2xl border border-line/80 bg-surface p-4 shadow-[0_1px_2px_rgba(16,40,28,0.04)] transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[0_12px_28px_-18px_rgba(16,40,28,0.45)]"
            >
              <button
                type="button"
                onClick={() => router.push(shortcut.route)}
                className="flex w-full items-start gap-3 text-left"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-light text-primary-dark transition-colors group-hover:bg-primary group-hover:text-white">
                  <Icon name={iconForRoute(shortcut.route)} size={21} />
                </span>
                <span className="min-w-0 flex-1 pr-5">
                  <span className="block truncate text-[15px] font-bold text-ink">
                    {shortcut.label}
                  </span>
                  <span className="mt-0.5 block text-xs leading-[17px] text-muted">
                    {shortcut.description}
                  </span>
                </span>
              </button>
              <div className="mt-3 flex items-center gap-1.5 border-t border-line/70 pt-3">
                <button
                  type="button"
                  aria-label="Mover antes"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-app-bg text-xs font-bold text-primary-dark transition-colors hover:bg-primary-light disabled:opacity-35"
                >
                  <Icon name="chevronLeft" size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Mover después"
                  disabled={index === shortcuts.length - 1}
                  onClick={() => move(index, 1)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-app-bg text-xs font-bold text-primary-dark transition-colors hover:bg-primary-light disabled:opacity-35"
                >
                  <Icon name="chevronRight" size={14} />
                </button>
                <button
                  type="button"
                  aria-label={`Quitar ${shortcut.label}`}
                  onClick={() => void removeShortcut(shortcut)}
                  className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-[#FDEDEC] hover:text-danger"
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {status ? (
        <p className="mt-3 text-xs font-semibold text-primary-dark">{status}</p>
      ) : null}

      {role === 'master' ? (
        <p className="mt-6 text-xs text-muted">
          Servidor WiFi no disponible en la web. La sincronización con GitHub está en
          Configuración y Sincronización.
        </p>
      ) : null}
    </Screen>
  );
}
