export type MotherSupplier = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  /** Precio por litro de madre. */
  price_per_liter: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type MilkSupplier = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  price_per_liter: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  price_per_order: number;
  is_wholesale: boolean;
  sends_sms: boolean;
  /** 1 = lunes ... 7 = domingo. */
  delivery_days: number[];
  /** Pomos que lleva el pedido habitual de este cliente. */
  habitual_quantity: number;
  /** Texto libre para diferenciar clientes con el mismo nombre. */
  notas: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type OrderStatus = 'pendiente' | 'entregado' | 'cancelado';

export type Order = {
  id: string;
  customer_id: string;
  customer_name?: string;
  order_date: string;
  status: OrderStatus;
  volume_liters: number;
  quantity: number;
  unit_price: number;
  total_price: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type ProductionBatch = {
  id: string;
  batch_date: string;
  milk_supplier_id: string | null;
  mother_supplier_id: string | null;
  milk_liters: number;
  mother_liters: number;
  milk_cost_per_liter: number;
  mother_cost_per_liter: number;
  liters_produced: number;
  /** Pomos de 1,5 L que el usuario indicó que realmente se produjeron. */
  produced_units: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type ProductionMilkLine = {
  id: string;
  batch_id: string;
  supplier_id: string | null;
  milk_liters: number;
  cost_per_liter: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type ProductionMotherLine = {
  id: string;
  batch_id: string;
  supplier_id: string | null;
  mother_liters: number;
  cost_per_liter: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type Expense = {
  id: string;
  /** Lote al que pertenece; null = gasto general reutilizable como plantilla. */
  batch_id: string | null;
  expense_date: string;
  concept: string;
  provider: string | null;
  quantity: number;
  unit: string;
  unit_price: number;
  total_price: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type DashboardSummary = {
  customers: number;
  pendingOrders: number;
  deliveredOrders: number;
  todayDelivered: number;
  todayPending: number;
  todayOrders: number;
  litersSold: number;
  litersProduced: number;
  revenue: number;
  milkCost: number;
  motherCost: number;
  otherCost: number;
  productionCost: number;
  margin: number;
  dailyRetailGoal: number;
};

export const EMPTY_DASHBOARD_SUMMARY: DashboardSummary = {
  customers: 0,
  pendingOrders: 0,
  deliveredOrders: 0,
  todayDelivered: 0,
  todayPending: 0,
  todayOrders: 0,
  litersSold: 0,
  litersProduced: 0,
  revenue: 0,
  milkCost: 0,
  motherCost: 0,
  otherCost: 0,
  productionCost: 0,
  margin: 0,
  dailyRetailGoal: 0,
};
