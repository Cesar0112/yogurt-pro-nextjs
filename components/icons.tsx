import type { SVGProps } from 'react';

const PATHS: Record<string, string[]> = {
  home: ['M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  sliders: [
    'M4 6h9',
    'M17 6h3',
    'M4 12h3',
    'M11 12h9',
    'M4 18h11',
    'M19 18h1',
  ],
  users: [
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'M22 21v-2a4 4 0 0 0-3-3.87',
    'M16 3.13a4 4 0 0 1 0 7.75',
  ],
  flask: [
    'M9 3h6',
    'M10 3v6.5L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9.5V3',
    'M7 15h10',
  ],
  droplet: ['M12 2.7 6.6 8.1a7.6 7.6 0 1 0 10.8 0z'],
  factory: ['M2 20h20', 'M4 20V10l5 3V10l5 3V6h6v14'],
  receipt: [
    'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z',
    'M9 8h6',
    'M9 12h6',
    'M9 16h3',
  ],
  chart: ['M3 3v18h18', 'M7 15l4-4 3 3 5-6'],
  settings: [
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    'M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  ],
  sync: [
    'M21 12a9 9 0 0 1-15.5 6.3L3 16',
    'M3 21v-5h5',
    'M3 12a9 9 0 0 1 15.5-6.3L21 8',
    'M21 3v5h-5',
  ],
  calendar: ['M3 5h18v16H3z', 'M8 3v4', 'M16 3v4', 'M3 10h18'],
  clipboard: [
    'M9 4H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2',
    'M9 3h6v3H9z',
    'M9 12h6',
    'M9 16h4',
  ],
  store: ['M3 9 5 3h14l2 6', 'M4 9v11h16V9', 'M9 20v-6h6v6'],
  wallet: ['M3 6h18v14H3z', 'M3 10h18', 'M17 15h.01'],
  balance: ['M12 3v18', 'M5 7h14', 'M5 7l-3 7h6z', 'M19 7l-3 7h6z', 'M8 21h8'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  plus: ['M12 5v14', 'M5 12h14'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'm21 21-4.3-4.3'],
  edit: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6', 'M10 11v6', 'M14 11v6'],
  chevronRight: ['m9 6 6 6-6 6'],
  chevronLeft: ['m15 6-6 6 6 6'],
  chevronDown: ['m6 9 6 6 6-6'],
  arrowUp: ['M12 19V5', 'm5 12 7-7 7 7'],
  arrowDown: ['M12 5v14', 'm19 12-7 7-7-7'],
  check: ['M20 6 9 17l-5-5'],
  cloudUpload: ['M12 16V8', 'm8 12 4-4 4 4', 'M20 16.5a4.5 4.5 0 0 0-2.5-8.2A7 7 0 0 0 4.5 11 4 4 0 0 0 5 19h14'],
  cloudDownload: ['M12 8v8', 'm8 12 4 4 4-4', 'M20 16.5a4.5 4.5 0 0 0-2.5-8.2A7 7 0 0 0 4.5 11 4 4 0 0 0 5 19h14'],
  clock: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
  box: ['m12 2 9 5v10l-9 5-9-5V7z', 'm3 7 9 5 9-5', 'M12 12v10'],
  lock: ['M4 10h16v11H4z', 'M8 10V7a4 4 0 0 1 8 0v3'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'm16 17 5-5-5-5', 'M21 12H9'],
  sparkles: ['m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z'],
  alert: ['M12 3 2 21h20z', 'M12 9v5', 'M12 17h.01'],
  phone: ['M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z'],
};

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  className = '',
  size = 20,
  ...rest
}: { name: string; className?: string; size?: number } & SVGProps<SVGSVGElement>) {
  const paths = PATHS[name] ?? PATHS.box;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** Icono para cada ruta del menú y de los accesos de Home. */
export function iconForRoute(route: string): string {
  switch (route) {
    case '/':
      return 'home';
    case '/configurar-home':
      return 'sliders';
    case '/clientes':
    case '/usuarios':
      return 'users';
    case '/proveedores-madre':
      return 'flask';
    case '/proveedores-leche':
      return 'droplet';
    case '/produccion':
      return 'factory';
    case '/gastos':
      return 'receipt';
    case '/informes':
      return 'chart';
    case '/configuracion':
    case '/configuracion-cliente':
      return 'settings';
    case '/sincronizacion':
      return 'sync';
    case '/disponibilidad':
      return 'calendar';
    case '/pedidos':
      return 'clipboard';
    case '/pedidos-mayoristas':
      return 'store';
    case '/mi-pedido':
      return 'box';
    case '/indicadores':
      return 'list';
    case '/economico':
      return 'wallet';
    case '/correspondencia':
      return 'balance';
    default:
      return 'box';
  }
}
