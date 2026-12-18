'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type PropsWithChildren } from 'react';

import { logoutAction } from '@/app/actions/auth';
import { useApp } from '@/components/app-provider';
import { clearBackendSession, getBackendConfig } from '@/lib/backend-api';
import { Icon, iconForRoute } from '@/components/icons';

type NavItem = { href: string; label: string };
type NavGroup = { title: string; items: NavItem[] };

const MAIN_GROUPS: NavGroup[] = [
  {
    title: 'Operación',
    items: [
      { href: '/', label: 'Home' },
      { href: '/pedidos', label: 'Pedidos' },
      { href: '/pedidos-mayoristas', label: 'Pedidos mayoristas' },
      { href: '/clientes', label: 'Clientes' },
    ],
  },
  {
    title: 'Producción',
    items: [
      { href: '/proveedores-madre', label: 'Proveedores de madre' },
      { href: '/proveedores-leche', label: 'Proveedores de leche' },
      { href: '/produccion', label: 'Producción' },
      { href: '/disponibilidad', label: 'Disponibilidad' },
      { href: '/gastos', label: 'Otros gastos' },
    ],
  },
  {
    title: 'Análisis',
    items: [
      { href: '/indicadores', label: 'Indicadores' },
      { href: '/economico', label: 'Económico' },
      { href: '/correspondencia', label: 'Correspondencia' },
      { href: '/informes', label: 'Informes' },
    ],
  },
  {
    title: 'Sistema',
    items: [
      { href: '/configuracion', label: 'Configuración' },
      { href: '/sincronizacion', label: 'Sincronización' },
      { href: '/usuarios', label: 'Usuarios' },
      { href: '/configurar-home', label: 'Configurar Home' },
      { href: '/mi-pedido', label: 'Vista cliente (prueba)' },
    ],
  },
];

const CLIENT_NAV: NavGroup[] = [
  {
    title: 'Cliente',
    items: [
      { href: '/mi-pedido', label: 'Pedidos' },
      { href: '/configuracion-cliente', label: 'Configuración' },
      { href: '/configuracion', label: 'Configuración completa' },
    ],
  },
];

/** Pantallas reservadas al rol administrador (maestro o réplica). */
const ADMIN_ONLY_HREFS = new Set(['/configuracion', '/sincronizacion', '/configurar-home', '/usuarios']);

/** Pantallas reservadas solo al usuario maestro. */
const MASTER_ONLY_HREFS = new Set(['/usuarios']);

/** Rutas permitidas cuando el dispositivo está en rol Cliente. */
const CLIENT_PATHS = new Set(
  CLIENT_NAV.flatMap((group) => group.items.map((item) => item.href)),
);

const ROLE_LABEL: Record<string, string> = {
  master: 'Maestro',
  replica: 'Secundario',
  client: 'Cliente',
};

const USER_BACKEND_ROLE_LABEL: Record<string, string> = {
  master: 'Maestro',
  replica: 'Réplica',
  client: 'Cliente',
};

const USER_ROLE_LABEL: Record<string, string> = {
  admin: 'Administrador',
  operador: 'Operador',
};

function allItems(groups: NavGroup[]): NavItem[] {
  return groups.flatMap((group) => group.items);
}

function titleFor(pathname: string, items: NavItem[]): string {
  if (pathname === '/') return 'Home';
  const match = items
    .filter((item) => item.href !== '/' && pathname.startsWith(item.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return match?.label ?? 'Yogurt Pro';
}

export function AppShell({ children }: PropsWithChildren) {
  const { ready, role, user } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const isClient = role === 'client';
  const isAdmin = user?.role === 'admin';
  const backendRole = user?.backendRole ?? getBackendConfig().user?.role ?? '';
  const isMaster = backendRole === 'master';
  const baseGroups = isClient ? CLIENT_NAV : MAIN_GROUPS;
  const groups = baseGroups.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (ADMIN_ONLY_HREFS.has(item.href) && !isAdmin) return false;
      if (MASTER_ONLY_HREFS.has(item.href) && !isMaster) return false;
      return true;
    }),
  }));
  const items = allItems(groups);

  useEffect(() => {
    if (!ready || !isClient) return;
    if (!CLIENT_PATHS.has(pathname)) {
      router.replace('/mi-pedido');
    }
  }, [ready, isClient, pathname, router]);

  const logout = async () => {
    try {
      await logoutAction();
    } finally {
      clearBackendSession();
      router.replace('/login');
      router.refresh();
    }
  };

  if (!ready) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-app-bg text-muted">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-white shadow-lg shadow-primary/30">
          <Icon name="droplet" size={24} />
        </span>
        <span className="text-sm font-medium">Cargando Yogurt Pro…</span>
      </div>
    );
  }

  return (
    <div className="app-backdrop flex min-h-screen">
      {open ? (
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-30 bg-ink/40 backdrop-blur-sm md:hidden"
        />
      ) : null}

      <aside
        className={`fixed top-0 left-0 z-40 flex h-full w-[268px] flex-col border-r border-line/80 bg-surface transition-transform duration-200 md:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 px-5 py-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary text-white shadow-md shadow-primary/30">
            <Icon name="droplet" size={20} />
          </span>
          <div>
            <p className="text-[15px] leading-tight font-extrabold tracking-tight text-ink">
              Yogurt Pro
            </p>
            <p className="text-[11px] font-medium tracking-wide text-muted uppercase">
              Fábrica artesanal
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {groups.map((group) => (
            <div key={group.title} className="mb-4">
              <p className="mb-1.5 px-3 text-[11px] font-bold tracking-wider text-muted/80 uppercase">
                {group.title}
              </p>
              {group.items.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={`mb-0.5 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[14px] transition-colors ${
                      active
                        ? 'bg-primary-light font-bold text-primary-dark'
                        : 'font-medium text-ink/85 hover:bg-app-bg'
                    }`}
                  >
                    <Icon
                      name={iconForRoute(item.href)}
                      size={18}
                      className={active ? 'text-primary' : 'text-muted'}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-line/80 px-5 py-4">
          <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Sesión</p>
          <p className="mt-1 truncate text-sm font-bold text-ink">{user?.name ?? 'Sin usuario'}</p>
          {user ? (
            <p className="text-xs text-muted">{USER_ROLE_LABEL[user.role] ?? user.role}</p>
          ) : null}
          <p className="mt-2 text-[11px] font-semibold tracking-wide text-muted uppercase">
            Rol de usuario
          </p>
          <p className="mt-0.5 flex items-center gap-2 text-xs font-bold text-ink">
            <span className="h-2 w-2 rounded-full bg-primary" />
            {USER_BACKEND_ROLE_LABEL[
              (user?.backendRole ?? getBackendConfig().user?.role ?? '')
            ] ??
              ROLE_LABEL[role ?? ''] ??
              'Sin definir'}
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-primary-dark transition-colors hover:bg-primary-light/60"
          >
            <Icon name="logout" size={15} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col md:pl-[268px]">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line/70 bg-surface/85 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            aria-label="Abrir menú"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:bg-app-bg md:hidden"
          >
            <Icon name="menu" size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">
              Yogurt Pro
            </p>
            <h1 className="truncate text-[17px] leading-tight font-bold text-ink">
              {titleFor(pathname, items)}
            </h1>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full bg-primary-light px-3 py-1.5 text-xs font-bold text-primary-dark sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            {USER_BACKEND_ROLE_LABEL[
              (user?.backendRole ?? getBackendConfig().user?.role ?? '')
            ] ??
              ROLE_LABEL[role ?? ''] ??
              'Sin definir'}
          </span>
        </header>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
