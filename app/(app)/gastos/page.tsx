'use client';

import { useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import { DateField } from '@/components/date-field';
import { Button, Card, EmptyState, Field, Screen, SectionTitle } from '@/components/ui';
import { confirmDialog, notify } from '@/lib/dialogs';
import { formatCurrency, formatDate, parsePositiveNumber, toDateInputValue } from '@/lib/format';
import {
  calculateExpenseTotal,
  createExpense,
  deleteExpense,
  listExpenses,
  updateExpense,
} from '@/lib/repository';
import type { Expense } from '@/lib/types';

const UNIT_PRESETS = ['saco', 'servicio', 'unidad'];

export default function GastosPage() {
  const db = useDb();
  const { deviceId } = useApp();
  const [expenses, setExpenses] = useState<Expense[]>(() => listExpenses(db));
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const reload = () => setExpenses(listExpenses(db));

  const openNew = () => {
    setEditingId(null);
    setForm({
      expense_date: toDateInputValue(new Date()),
      concept: '',
      provider: '',
      quantity: '1',
      unit: 'unidad',
      unit_price: '',
      notes: '',
    });
    setModalVisible(true);
  };

  const openEdit = (expense: Expense) => {
    setEditingId(expense.id);
    setForm({
      expense_date: expense.expense_date,
      concept: expense.concept,
      provider: expense.provider ?? '',
      quantity: String(expense.quantity),
      unit: expense.unit,
      unit_price: String(expense.unit_price),
      notes: expense.notes ?? '',
    });
    setModalVisible(true);
  };

  const update = (key: string, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const save = () => {
    const concept = (form.concept ?? '').trim();
    const unit = (form.unit ?? '').trim();
    const quantity = parsePositiveNumber(form.quantity ?? '');
    const unitPrice = parsePositiveNumber(form.unit_price ?? '');

    if (!concept) {
      notify('Falta el concepto', 'Escribe el nombre del gasto (por ejemplo, carbón).');
      return;
    }
    if (quantity == null || quantity <= 0) {
      notify('Cantidad inválida', 'Indica una cantidad mayor que cero.');
      return;
    }
    if (!unit) {
      notify('Falta la unidad', 'Indica la unidad: saco, servicio, unidad, etc.');
      return;
    }
    if (unitPrice == null) {
      notify('Precio inválido', 'Indica el precio por unidad.');
      return;
    }

    const input = {
      expense_date: form.expense_date || toDateInputValue(new Date()),
      concept,
      provider: (form.provider ?? '').trim() || null,
      quantity,
      unit,
      unit_price: unitPrice,
      notes: (form.notes ?? '').trim() || null,
    };

    setSaving(true);
    try {
      if (editingId == null) createExpense(db, input, deviceId);
      else updateExpense(db, editingId, input, deviceId);
      setModalVisible(false);
      reload();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (expense: Expense) => {
    if (!(await confirmDialog('Eliminar gasto', `¿Eliminar "${expense.concept}"?`))) return;
    try {
      deleteExpense(db, expense.id, deviceId);
      reload();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo eliminar');
    }
  };

  const previewQuantity = parsePositiveNumber(form.quantity ?? '');
  const previewPrice = parsePositiveNumber(form.unit_price ?? '');
  const preview =
    previewQuantity != null && previewQuantity > 0 && previewPrice != null
      ? calculateExpenseTotal(previewQuantity, previewPrice)
      : null;

  return (
    <Screen>
      <div className="flex items-center justify-between gap-2">
        <SectionTitle>Otros gastos</SectionTitle>
        <button
          type="button"
          onClick={openNew}
          className="mt-2 rounded-[10px] bg-primary px-4 py-2 text-sm font-bold text-white"
        >
          Nuevo gasto
        </button>
      </div>

      <Card>
        <p className="text-[13px] leading-[19px] text-muted">
          Registra gastos como el lavado de pomos o el carbón. El carbón se puede anotar por saco
          usando la unidad «saco».
        </p>
      </Card>

      {expenses.length === 0 ? (
        <EmptyState message="Todavía no hay otros gastos registrados." />
      ) : (
        expenses.map((expense) => (
          <Card key={expense.id}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-base font-bold text-ink">{expense.concept}</p>
              <p className="text-base font-extrabold text-primary-dark">
                {formatCurrency(expense.total_price)}
              </p>
            </div>
            <p className="mt-1 text-[13px] text-muted">
              {formatDate(expense.expense_date)}
              {expense.provider ? ` · ${expense.provider}` : ''}
            </p>
            <p className="mt-1 text-[13px] text-muted">
              {expense.quantity} {expense.unit} × {formatCurrency(expense.unit_price)}
            </p>
            {expense.notes ? (
              <p className="mt-1.5 text-[13px] text-muted">{expense.notes}</p>
            ) : null}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => openEdit(expense)}
                className="rounded-lg bg-primary-light px-3 py-2 text-xs font-semibold text-primary-dark"
              >
                Editar
              </button>
              <button
                type="button"
                onClick={() => void remove(expense)}
                className="rounded-lg bg-[#FDEDEC] px-3 py-2 text-xs font-semibold text-danger"
              >
                Eliminar
              </button>
            </div>
          </Card>
        ))
      )}

      {modalVisible ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-app-bg">
          <Screen>
            <Button title="← Volver" variant="secondary" onPress={() => setModalVisible(false)} />
            <SectionTitle>{editingId == null ? 'Nuevo gasto' : 'Editar gasto'}</SectionTitle>
            <DateField
              label="Fecha"
              value={form.expense_date ?? ''}
              onChange={(value) => update('expense_date', value)}
            />
            <Field
              label="Concepto *"
              value={form.concept ?? ''}
              onChangeText={(value) => update('concept', value)}
              placeholder="Ej. Carbón, lavado de pomos"
            />
            <Field
              label="Proveedor o persona"
              value={form.provider ?? ''}
              onChangeText={(value) => update('provider', value)}
              placeholder="Ej. Carlos, Proveedor de carbón"
            />
            <Field
              label="Cantidad *"
              value={form.quantity ?? ''}
              onChangeText={(value) => update('quantity', value)}
              type="decimal-pad"
            />
            <Field
              label="Unidad *"
              value={form.unit ?? ''}
              onChangeText={(value) => update('unit', value)}
              placeholder="saco, servicio, unidad..."
            />
            <div className="mb-3 flex gap-2">
              {UNIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => update('unit', preset)}
                  className={`rounded-2xl border px-3 py-1.5 text-xs ${
                    form.unit === preset
                      ? 'border-primary bg-primary-light font-bold text-primary-dark'
                      : 'border-line text-muted'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <Field
              label="Precio por unidad *"
              value={form.unit_price ?? ''}
              onChangeText={(value) => update('unit_price', value)}
              type="decimal-pad"
            />
            {preview != null ? (
              <p className="mb-3 font-bold text-primary-dark">
                Total estimado: {formatCurrency(preview)}
              </p>
            ) : null}
            <Field
              label="Notas"
              value={form.notes ?? ''}
              onChangeText={(value) => update('notes', value)}
              multiline
            />
            <Button title="Guardar gasto" onPress={save} loading={saving} />
            <Button title="Cancelar" variant="secondary" onPress={() => setModalVisible(false)} />
          </Screen>
        </div>
      ) : null}
    </Screen>
  );
}
