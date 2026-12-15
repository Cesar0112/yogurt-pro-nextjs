'use client';

import { CrudScreen, type CrudConfig } from '@/components/crud-screen';
import {
  createMilkSupplier,
  deleteMilkSupplier,
  listMilkSuppliers,
  updateMilkSupplier,
} from '@/lib/repository';
import type { MilkSupplier } from '@/lib/types';

const config: CrudConfig<MilkSupplier> = {
  title: 'Proveedores de leche',
  emptyMessage: 'Todavía no hay proveedores de leche. Crea el primero.',
  priceLabel: 'Precio por litro',
  priceKey: 'price_per_liter',
  defaultPrice: '0',
  fields: [
    { key: 'name', label: 'Nombre *', required: true },
    { key: 'phone', label: 'Teléfono', keyboardType: 'phone-pad' },
    { key: 'notes', label: 'Notas', multiline: true },
  ],
  list: (db) => listMilkSuppliers(db),
  create: (db, input, deviceId) => createMilkSupplier(db, input, deviceId),
  update: (db, id, input, deviceId) => updateMilkSupplier(db, id, input, deviceId),
  remove: (db, id, deviceId) => deleteMilkSupplier(db, id, deviceId),
  renderSubtitle: (item) => item.phone || 'Sin teléfono',
};

export default function MilkSuppliersPage() {
  return <CrudScreen config={config} />;
}
