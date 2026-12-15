'use client';

import { CrudScreen, type CrudConfig } from '@/components/crud-screen';
import {
  CUSTOMER_BOOLEAN_KEYS,
  CUSTOMER_FIELDS,
  CustomerFields,
} from '@/components/customer-fields';
import {
  createCustomer,
  deleteCustomer,
  getDefaultYogurtPrice,
  listCustomers,
  updateCustomer,
  updateCustomersBulk,
} from '@/lib/repository';
import type { Customer } from '@/lib/types';
import { checkCustomerNameIssue, customerNameIssueMessage } from '@/lib/customer-name';
import { formatWeekdays } from '@/lib/weekdays';

const config: CrudConfig<Customer> = {
  title: 'Clientes',
  emptyMessage: 'Todavía no hay clientes. Crea el primero.',
  searchPlaceholder: 'Buscar cliente por nombre...',
  priceLabel: 'Precio por pedido de 1,5 L',
  priceKey: 'price_per_order',
  defaultPrice: (db) => String(getDefaultYogurtPrice(db)),
  fields: CUSTOMER_FIELDS,
  booleanKeys: CUSTOMER_BOOLEAN_KEYS,
  renderFields: ({ form, setField }) => <CustomerFields form={form} setField={setField} />,
  validate: (input, editingId, items) => {
    const notas = typeof input.notas === 'string' ? input.notas : null;
    const issue = checkCustomerNameIssue(items, String(input.name ?? ''), notas, editingId);
    return issue ? customerNameIssueMessage(issue) : null;
  },
  list: (db) => listCustomers(db),
  create: (db, input, deviceId) => createCustomer(db, input, deviceId),
  update: (db, id, input, deviceId) => updateCustomer(db, id, input, deviceId),
  remove: (db, id, deviceId) => deleteCustomer(db, id, deviceId),
  renderSubtitle: (item) => {
    const days = formatWeekdays(item.delivery_days);
    return [
      item.is_wholesale ? 'Mayorista' : null,
      item.sends_sms ? 'Mensaje' : null,
      days ? `Días: ${days}` : null,
      `Pomos: ${item.habitual_quantity || 1}`,
      item.phone || 'Sin teléfono',
      item.notas || null,
    ]
      .filter(Boolean)
      .join(' · ');
  },
  bulkUpdate: (db, ids, patch, deviceId) =>
    updateCustomersBulk(
      db,
      ids,
      { price_per_order: typeof patch.price_per_order === 'number' ? patch.price_per_order : undefined },
      deviceId,
    ),
};

export default function CustomersPage() {
  return <CrudScreen config={config} />;
}
