import { Field, SwitchField, WeekdayField } from '@/components/ui';
import type { FieldDefinition } from '@/components/crud-screen';
import type { EntityInput } from '@/lib/repository';
import { parsePositiveNumber } from '@/lib/format';

export type CustomerForm = Record<string, string>;

/** Definición única de los campos de cliente, compartida por ambos formularios. */
export const CUSTOMER_FIELDS: FieldDefinition[] = [
  { key: 'name', label: 'Nombre *', required: true },
  { key: 'phone', label: 'Teléfono', keyboardType: 'phone-pad' },
  {
    key: 'delivery_days',
    label: 'Días de la semana con yogur',
    weekdays: true,
    description: 'Marca los días en que este cliente es habitual.',
  },
  {
    key: 'habitual_quantity',
    label: 'Cantidad de pomos del pedido habitual',
    numeric: true,
    placeholder: '1',
  },
  {
    key: 'is_wholesale',
    label: 'Cliente mayorista',
    switch: true,
    description: 'Marca los pedidos de este cliente como mayoristas.',
  },
  {
    key: 'sends_sms',
    label: 'Enviar mensaje al hacer un pedido',
    switch: true,
    description: 'Al guardar un pedido se preguntará si abre WhatsApp o SMS este teléfono.',
  },
  {
    key: 'notas',
    label: 'Notas',
    multiline: true,
    placeholder: 'Ej. Juan de la esquina',
    description: 'Úsalas para diferenciar clientes que tengan el mismo nombre.',
  },
];

export const CUSTOMER_BOOLEAN_KEYS = ['is_wholesale', 'sends_sms'];

export function createCustomerForm(defaultPrice: string): CustomerForm {
  return {
    name: '',
    phone: '',
    delivery_days: '',
    habitual_quantity: '1',
    is_wholesale: 'false',
    sends_sms: 'false',
    notas: '',
    price_per_order: defaultPrice,
  };
}

export function validateCustomerForm(form: CustomerForm): string | null {
  if (!(form.name ?? '').trim()) return 'Escribe un nombre para continuar.';
  if (parsePositiveNumber(form.price_per_order ?? '') == null) {
    return 'Introduce un precio válido (usa punto o coma decimal).';
  }
  const quantity = Number((form.habitual_quantity ?? '1').trim());
  if (!Number.isInteger(quantity) || quantity < 1) {
    return 'Introduce un número entero positivo en la cantidad de pomos.';
  }
  return null;
}

export function customerFormToInput(form: CustomerForm): EntityInput {
  const price = parsePositiveNumber(form.price_per_order ?? '') ?? 0;
  const quantity = Number((form.habitual_quantity ?? '1').trim());
  return {
    name: (form.name ?? '').trim(),
    phone: form.phone?.trim() || null,
    price_per_order: price,
    delivery_days: form.delivery_days ?? '',
    habitual_quantity: Number.isInteger(quantity) && quantity >= 1 ? quantity : 1,
    is_wholesale: form.is_wholesale === 'true' ? 1 : 0,
    sends_sms: form.sends_sms === 'true' ? 1 : 0,
    notas: form.notas?.trim() || null,
  };
}

type Props = {
  form: CustomerForm;
  setField: (key: string, value: string) => void;
  priceLabel?: string;
  fixedWholesale?: boolean;
};

/** Campos de cliente idénticos en Clientes y en la creación desde Pedidos. */
export function CustomerFields({ form, setField, priceLabel, fixedWholesale }: Props) {
  return (
    <>
      <Field
        label="Nombre *"
        value={form.name ?? ''}
        onChangeText={(value) => setField('name', value)}
      />
      <Field
        label="Teléfono"
        value={form.phone ?? ''}
        onChangeText={(value) => setField('phone', value)}
        type="phone-pad"
      />
      <WeekdayField
        label="Días de la semana con yogur"
        value={form.delivery_days ?? ''}
        onChange={(value) => setField('delivery_days', value)}
        description="Marca los días en que este cliente es habitual."
      />
      <Field
        label="Cantidad de pomos del pedido habitual"
        value={form.habitual_quantity ?? '1'}
        onChangeText={(value) => setField('habitual_quantity', value)}
        type="numeric"
        placeholder="1"
      />
      {!fixedWholesale ? (
        <SwitchField
          label="Cliente mayorista"
          value={form.is_wholesale === 'true'}
          onValueChange={(value) => setField('is_wholesale', value ? 'true' : 'false')}
          description="Marca los pedidos de este cliente como mayoristas."
        />
      ) : null}
      <SwitchField
        label="Enviar mensaje al hacer un pedido"
        value={form.sends_sms === 'true'}
        onValueChange={(value) => setField('sends_sms', value ? 'true' : 'false')}
        description="Al guardar un pedido se preguntará si abre WhatsApp o SMS este teléfono."
      />
      <Field
        label="Notas"
        value={form.notas ?? ''}
        onChangeText={(value) => setField('notas', value)}
        multiline
        placeholder="Ej. Juan de la esquina"
      />
      <Field
        label={`${priceLabel ?? 'Precio por pedido de 1,5 L'} *`}
        value={form.price_per_order ?? ''}
        onChangeText={(value) => setField('price_per_order', value)}
        type="decimal-pad"
        placeholder="0"
      />
    </>
  );
}
