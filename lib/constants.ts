export const ORDER_VOLUME_LITERS = 1.5;
/** Porcentaje de leche que se pierde en el proceso. */
export const MILK_LOSS_RATE = 0.06;
/** Litros de leche netos necesarios para 1 litro de madre. */
export const MILK_LITERS_PER_MOTHER_LITER = 60;
export const DEFAULT_YOGURT_PRICE_KEY = 'default_yogurt_price';
export const DAILY_RETAIL_GOAL_KEY = 'daily_retail_order_goal';

export type EntityTable =
  | 'mother_suppliers'
  | 'milk_suppliers'
  | 'customers'
  | 'orders'
  | 'production_batches'
  | 'production_milk_lines'
  | 'production_mother_lines'
  | 'expenses'
  | 'app_settings';

/** Tablas que viajan en un snapshot de sincronización. */
export const SYNC_TABLES: EntityTable[] = [
  'mother_suppliers',
  'milk_suppliers',
  'customers',
  'orders',
  'production_milk_lines',
  'production_mother_lines',
  'production_batches',
  'expenses',
  'app_settings',
];
