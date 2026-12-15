'use client';

import { CrudScreen, type CrudConfig } from '@/components/crud-screen';
import {
  createMotherSupplier,
  deleteMotherSupplier,
  listMotherSuppliers,
  updateMotherSupplier,
} from '@/lib/repository';
import type { MotherSupplier } from '@/lib/types';

const config: CrudConfig<MotherSupplier> = {
  title: 'Proveedores de madre de yogur',
  emptyMessage: 'Todavía no hay proveedores de madre. Crea el primero.',
  priceLabel: 'Precio por litro',
  priceKey: 'price_per_liter',
  defaultPrice: '0',
  fields: [
    { key: 'name', label: 'Nombre *', required: true },
    { key: 'phone', label: 'Teléfono', keyboardType: 'phone-pad' },
    { key: 'notes', label: 'Notas', multiline: true },
  ],
  list: (db) => listMotherSuppliers(db),
  create: (db, input, deviceId) => createMotherSupplier(db, input, deviceId),
  update: (db, id, input, deviceId) => updateMotherSupplier(db, id, input, deviceId),
  remove: (db, id, deviceId) => deleteMotherSupplier(db, id, deviceId),
  renderSubtitle: (item) => item.phone || 'Sin teléfono',
};

export default function MotherSuppliersPage() {
  return <CrudScreen config={config} />;
}
