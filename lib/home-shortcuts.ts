export type AppRoute =
  | '/'
  | '/configurar-home'
  | '/clientes'
  | '/proveedores-madre'
  | '/proveedores-leche'
  | '/produccion'
  | '/gastos'
  | '/informes'
  | '/configuracion'
  | '/sincronizacion'
  | '/pedidos'
  | '/pedidos-mayoristas'
  | '/indicadores'
  | '/economico'
  | '/correspondencia'
  | '/disponibilidad'
  | '/mi-pedido';

export type HomeShortcut = {
  id: string;
  label: string;
  route: Exclude<AppRoute, '/' | '/configurar-home'>;
  icon: string;
  description: string;
};

/** Destinos que pueden aparecer como tarjetas en Home. */
export const HOME_SHORTCUTS: HomeShortcut[] = [
  {
    id: 'pedidos',
    label: 'Pedidos',
    route: '/pedidos',
    icon: '🛒',
    description: 'Pedidos minoristas del día.',
  },
  {
    id: 'pedidos-mayoristas',
    label: 'Pedidos mayoristas',
    route: '/pedidos-mayoristas',
    icon: '🏪',
    description: 'Distribución y envío a mayoristas.',
  },
  {
    id: 'clientes',
    label: 'Clientes',
    route: '/clientes',
    icon: '👥',
    description: 'Alta, edición y precios por cliente.',
  },
  {
    id: 'proveedores-madre',
    label: 'Proveedores de madre',
    route: '/proveedores-madre',
    icon: '🧪',
    description: 'Precios de la madre de yogur.',
  },
  {
    id: 'proveedores-leche',
    label: 'Proveedores de leche',
    route: '/proveedores-leche',
    icon: '🥛',
    description: 'Precios de la leche por litro.',
  },
  {
    id: 'produccion',
    label: 'Producción',
    route: '/produccion',
    icon: '⚗️',
    description: 'Lotes diarios y cálculo de envases.',
  },
  {
    id: 'gastos',
    label: 'Otros gastos',
    route: '/gastos',
    icon: '🧾',
    description: 'Gastos fuera de la producción.',
  },
  {
    id: 'informes',
    label: 'Informes',
    route: '/informes',
    icon: '📄',
    description: 'Informes de días anteriores en PDF.',
  },
  {
    id: 'configuracion',
    label: 'Configuración',
    route: '/configuracion',
    icon: '⚙️',
    description: 'Precios, metas y ajustes del dispositivo.',
  },
  {
    id: 'sincronizacion',
    label: 'Sincronización',
    route: '/sincronizacion',
    icon: '☁️',
    description: 'GitHub y sincronización local.',
  },
  {
    id: 'indicadores',
    label: 'Indicadores',
    route: '/indicadores',
    icon: '📊',
    description: 'Clientes, pedidos y litros.',
  },
  {
    id: 'economico',
    label: 'Económico',
    route: '/economico',
    icon: '💵',
    description: 'Ingresos, costes y margen.',
  },
  {
    id: 'correspondencia',
    label: 'Correspondencia',
    route: '/correspondencia',
    icon: '🔁',
    description: 'Pedidos frente a producción.',
  },
  {
    id: 'disponibilidad',
    label: 'Disponibilidad',
    route: '/disponibilidad',
    icon: '📅',
    description: 'Publicar los días y cupos disponibles.',
  },
  {
    id: 'mi-pedido',
    label: 'Vista cliente',
    route: '/mi-pedido',
    icon: '🙋',
    description: 'Probar el pedido tal como lo ve un cliente.',
  },
];

export const DEFAULT_HOME_SHORTCUT_IDS = [
  'pedidos',
  'pedidos-mayoristas',
  'clientes',
  'produccion',
  'indicadores',
  'economico',
];

const SHORTCUTS_BY_ID = new Map(HOME_SHORTCUTS.map((shortcut) => [shortcut.id, shortcut]));

export function getShortcutById(id: string): HomeShortcut | undefined {
  return SHORTCUTS_BY_ID.get(id);
}
