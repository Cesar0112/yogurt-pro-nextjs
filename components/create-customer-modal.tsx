'use client';

import { useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import {
  createCustomerForm,
  CustomerFields,
  customerFormToInput,
  validateCustomerForm,
  type CustomerForm,
} from '@/components/customer-fields';
import { Button, Screen, SectionTitle } from '@/components/ui';
import { notify } from '@/lib/dialogs';
import { createCustomer, getDefaultYogurtPrice } from '@/lib/repository';
import { checkCustomerNameIssue, customerNameIssueMessage } from '@/lib/customer-name';

export type CreatedCustomer = {
  id: string;
  name: string;
  price_per_order: number;
  habitual_quantity: number;
  is_wholesale: boolean;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onCreated: (customer: CreatedCustomer) => void;
  existing: { id: string; name: string; notas?: string | null }[];
  initialName?: string;
  fixedWholesale?: boolean;
};

/** Formulario completo de cliente, reutilizable desde cualquier pantalla. */
export function CreateCustomerModal(props: Props) {
  if (!props.visible) return null;
  return <CreateCustomerForm {...props} />;
}

function CreateCustomerForm({ onClose, onCreated, existing, initialName, fixedWholesale }: Props) {
  const db = useDb();
  const { deviceId } = useApp();
  const [form, setForm] = useState<CustomerForm>(() => ({
    ...createCustomerForm(String(getDefaultYogurtPrice(db))),
    name: initialName ?? '',
    is_wholesale: fixedWholesale ? 'true' : 'false',
  }));
  const [saving, setSaving] = useState(false);

  const create = () => {
    const error = validateCustomerForm(form);
    if (error) {
      notify('Revisa el formulario', error);
      return;
    }
    const input = customerFormToInput(form);
    const notas = typeof input.notas === 'string' ? input.notas : null;
    const issue = checkCustomerNameIssue(existing, String(input.name), notas);
    if (issue) {
      notify('Nombre repetido', customerNameIssueMessage(issue));
      return;
    }

    setSaving(true);
    try {
      const id = createCustomer(db, input, deviceId);
      onCreated({
        id,
        name: String(input.name),
        price_per_order: Number(input.price_per_order),
        habitual_quantity: Number(input.habitual_quantity),
        is_wholesale: input.is_wholesale === 1,
      });
      onClose();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo crear el cliente');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-app-bg">
      <Screen>
        <Button title="← Volver" variant="secondary" onPress={onClose} />
        <SectionTitle>{fixedWholesale ? 'Nuevo cliente mayorista' : 'Nuevo cliente'}</SectionTitle>
        <CustomerFields
          form={form}
          setField={(key, value) => setForm((current) => ({ ...current, [key]: value }))}
          fixedWholesale={fixedWholesale}
        />
        <Button title="Crear cliente" onPress={create} loading={saving} />
        <Button title="Cancelar" variant="secondary" onPress={onClose} />
      </Screen>
    </div>
  );
}
