'use server';

import { readJsonFile } from '@/lib/server/data-source';
import type {
  Customer,
  Expense,
  MilkSupplier,
  MotherSupplier,
  Order,
  ProductionBatch,
  ProductionMilkLine,
  ProductionMotherLine,
} from '@/lib/types';

/**
 * Server actions de datos.
 *
 * Ahora devuelven los JSON de prueba de `data/`. Para conectar un backend real,
 * solo cambia el cuerpo de cada action (o `readJsonFile`) para leer de la base
 * de datos o de la API. El resto de la app no cambia.
 */

export type AppSettingRow = {
  id: string;
  value: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type ProductionSeed = {
  batches: ProductionBatch[];
  milk_lines: ProductionMilkLine[];
  mother_lines: ProductionMotherLine[];
};

export type SeedTables = {
  mother_suppliers: MotherSupplier[];
  milk_suppliers: MilkSupplier[];
  customers: Customer[];
  orders: Order[];
  production_batches: ProductionBatch[];
  production_milk_lines: ProductionMilkLine[];
  production_mother_lines: ProductionMotherLine[];
  expenses: Expense[];
  app_settings: AppSettingRow[];
};

export async function getProveedoresMadre(): Promise<MotherSupplier[]> {
  return readJsonFile<MotherSupplier[]>('proveedores-madre.json');
}

export async function getProveedoresLeche(): Promise<MilkSupplier[]> {
  return readJsonFile<MilkSupplier[]>('proveedores-leche.json');
}

export async function getClientes(): Promise<Customer[]> {
  return readJsonFile<Customer[]>('clientes.json');
}

export async function getPedidos(): Promise<Order[]> {
  return readJsonFile<Order[]>('pedidos.json');
}

export async function getProduccion(): Promise<ProductionSeed> {
  return readJsonFile<ProductionSeed>('produccion.json');
}

export async function getGastos(): Promise<Expense[]> {
  return readJsonFile<Expense[]>('gastos.json');
}

export async function getConfiguracion(): Promise<AppSettingRow[]> {
  return readJsonFile<AppSettingRow[]>('configuracion.json');
}

/** Devuelve todas las tablas de prueba listas para cargar en el almacén local. */
export async function getDatosIniciales(): Promise<SeedTables> {
  const [motherSuppliers, milkSuppliers, customers, orders, production, expenses, settings] =
    await Promise.all([
      getProveedoresMadre(),
      getProveedoresLeche(),
      getClientes(),
      getPedidos(),
      getProduccion(),
      getGastos(),
      getConfiguracion(),
    ]);

  return {
    mother_suppliers: motherSuppliers,
    milk_suppliers: milkSuppliers,
    customers,
    orders,
    production_batches: production.batches,
    production_milk_lines: production.milk_lines,
    production_mother_lines: production.mother_lines,
    expenses,
    app_settings: settings,
  };
}
