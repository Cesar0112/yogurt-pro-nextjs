'use client';

import { useState } from 'react';

import { Button, Card, Field, SectionTitle } from '@/components/ui';

export type PickerItem = {
  id: string;
  label: string;
  detail?: string | null;
  quantity: string;
  iconName?: string;
};

type Props = {
  visible: boolean;
  title: string;
  items: PickerItem[];
  initialSelected: Record<string, string>;
  quantityLabel: (item: PickerItem) => string;
  onAccept: (selected: Record<string, string>) => void;
  onClose: () => void;
};

/** Listado reutilizable para elegir proveedores o gastos y escribir la cantidad. */
export function SelectionPickerModal(props: Props) {
  if (!props.visible) return null;
  return <SelectionPickerContent {...props} />;
}

function SelectionPickerContent({
  title,
  items,
  initialSelected,
  quantityLabel,
  onAccept,
  onClose,
}: Props) {
  const [selected, setSelected] = useState<Record<string, string>>({ ...initialSelected });

  const toggle = (id: string, quantity: string) => {
    setSelected((current) => {
      const next = { ...current };
      if (Object.prototype.hasOwnProperty.call(next, id)) delete next[id];
      else next[id] = quantity;
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-app-bg">
      <div className="mx-auto w-full max-w-4xl p-4 pb-10">
        <Button title="← Volver" variant="secondary" onPress={onClose} />
        <div className="mt-3">
          <SectionTitle>{title}</SectionTitle>
        </div>
        <p className="mb-3 text-[13px] leading-[18px] text-muted">
          Marca los que quieras usar y escribe la cantidad de cada uno.
        </p>
        {items.map((item) => {
          const active = Object.prototype.hasOwnProperty.call(selected, item.id);
          return (
            <Card key={item.id}>
              <button
                type="button"
                onClick={() => toggle(item.id, item.quantity)}
                className="flex w-full items-center gap-2.5 text-left"
              >
                <span className="text-lg text-primary-dark">{active ? '☑' : '☐'}</span>
                <span className="flex-1">
                  <span className="block text-[15px] font-semibold text-ink">{item.label}</span>
                  {item.detail ? (
                    <span className="mt-0.5 block text-xs text-muted">{item.detail}</span>
                  ) : null}
                </span>
              </button>
              {active ? (
                <div className="mt-3">
                  <Field
                    label={quantityLabel(item)}
                    value={selected[item.id] ?? ''}
                    onChangeText={(value) =>
                      setSelected((current) => ({ ...current, [item.id]: value }))
                    }
                    type="decimal-pad"
                  />
                </div>
              ) : null}
            </Card>
          );
        })}
        <Button title="Aceptar" onPress={() => onAccept(selected)} />
        <Button title="Cancelar" variant="secondary" onPress={onClose} />
      </div>
    </div>
  );
}
