'use client';

import { useMemo, useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import { DateField } from '@/components/date-field';
import { SelectionPickerModal, type PickerItem } from '@/components/selection-picker-modal';
import {
  Button,
  Card,
  CollapsibleCard,
  EmptyState,
  Field,
  Row,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { confirmDialog, notify } from '@/lib/dialogs';
import {
  calculateProductionTotals,
  createProductionBatchWithLines,
  deleteProductionBatch,
  listBatchExpenses,
  listExpenses,
  listMilkSuppliers,
  listMotherSuppliers,
  listProductionBatches,
  listProductionLines,
  updateProductionBatchWithLines,
  type BatchExpenseInput,
  type MilkLineInput,
} from '@/lib/repository';
import type {
  Expense,
  MilkSupplier,
  MotherSupplier,
  ProductionBatch,
  ProductionMilkLine,
  ProductionMotherLine,
} from '@/lib/types';
import { MILK_LITERS_PER_MOTHER_LITER, MILK_LOSS_RATE, ORDER_VOLUME_LITERS } from '@/lib/constants';
import { formatCurrency, formatDate, parsePositiveNumber, toDateInputValue } from '@/lib/format';
import type { AppDb } from '@/lib/store';

type LineKind = 'milk' | 'mother';

type LineDraft = {
  supplier_id: string;
  amount: string;
  cost: string;
};

type ExpenseDraft = {
  template_id: string | null;
  concept: string;
  provider: string | null;
  quantity: string;
  unit: string;
  unit_price: string;
  notes: string | null;
};

type ProductionLines = {
  milk: ProductionMilkLine[];
  mother: ProductionMotherLine[];
};

const numberInput = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? String(Number(value.toFixed(3))) : '0';

type Loaded = {
  batches: ProductionBatch[];
  lines: ProductionLines;
  milkSuppliers: MilkSupplier[];
  motherSuppliers: MotherSupplier[];
  expenseTemplates: Expense[];
};

function loadAll(db: AppDb): Loaded {
  return {
    batches: listProductionBatches(db),
    lines: listProductionLines(db),
    milkSuppliers: listMilkSuppliers(db),
    motherSuppliers: listMotherSuppliers(db),
    expenseTemplates: listExpenses(db),
  };
}

export default function ProduccionPage() {
  const db = useDb();
  const { deviceId } = useApp();
  const [data, setData] = useState<Loaded>(() => loadAll(db));
  const { batches, lines, milkSuppliers, motherSuppliers, expenseTemplates } = data;
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [milkLines, setMilkLines] = useState<LineDraft[]>([]);
  const [expenseLines, setExpenseLines] = useState<ExpenseDraft[]>([]);
  const [pickerMode, setPickerMode] = useState<'milk' | 'expenses' | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = () => setData(loadAll(db));

  const nameFor = (kind: LineKind, id: string | null) => {
    const supplier = (kind === 'milk' ? milkSuppliers : motherSuppliers).find(
      (item) => String(item.id) === id,
    );
    return supplier?.name ?? '';
  };

  const supplierName = (kind: LineKind, id: string | null) => {
    const supplier = (kind === 'milk' ? milkSuppliers : motherSuppliers).find(
      (item) => String(item.id) === id,
    );
    return supplier?.name ?? 'Sin proveedor';
  };

  const visibleBatches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return batches.filter((batch) => {
      const matchesDate = !dateFilter || batch.batch_date === dateFilter;
      const supplierNames = [
        ...lines.milk
          .filter((line) => line.batch_id === batch.id)
          .map((line) => nameFor('milk', line.supplier_id)),
        ...lines.mother
          .filter((line) => line.batch_id === batch.id)
          .map((line) => nameFor('mother', line.supplier_id)),
      ]
        .join(' ')
        .toLowerCase();
      const matchesTerm =
        !term ||
        batch.id.toLowerCase().includes(term) ||
        (batch.notes ?? '').toLowerCase().includes(term) ||
        supplierNames.includes(term);
      return matchesDate && matchesTerm;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batches, dateFilter, lines, milkSuppliers, motherSuppliers, search]);

  const clearFilters = () => {
    setSearch('');
    setDateFilter('');
  };

  const openNew = () => {
    setEditingId(null);
    setForm({
      batch_date: toDateInputValue(new Date()),
      notes: '',
      produced_units: '',
    });
    setMilkLines([]);
    setExpenseLines([]);
    setModalVisible(true);
  };

  const openEdit = (batch: ProductionBatch) => {
    const batchExpenses = listBatchExpenses(db, batch.id);
    setEditingId(batch.id);
    setForm({
      batch_date: batch.batch_date,
      notes: batch.notes ?? '',
      produced_units: String(batch.produced_units || ''),
    });
    setMilkLines(
      lines.milk
        .filter((line) => line.batch_id === batch.id)
        .map((line) => ({
          supplier_id: line.supplier_id ?? '',
          amount: String(line.milk_liters),
          cost: String(line.cost_per_liter),
        })),
    );
    setExpenseLines(
      batchExpenses.map((expense) => ({
        template_id: null,
        concept: expense.concept,
        provider: expense.provider,
        quantity: String(expense.quantity),
        unit: expense.unit,
        unit_price: String(expense.unit_price),
        notes: expense.notes,
      })),
    );
    setModalVisible(true);
  };

  const update = (key: string, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const updateLine = (index: number, key: keyof LineDraft, value: string) => {
    const next = [...milkLines];
    next[index] = { ...next[index], [key]: value };
    setMilkLines(next);
  };

  const totals = useMemo(() => {
    const liters = milkLines.reduce(
      (sum, line) => sum + Math.max(0, parsePositiveNumber(line.amount) ?? 0),
      0,
    );
    return calculateProductionTotals(liters);
  }, [milkLines]);

  const approx = (value: number) => `~${Math.floor(value)}`;
  const estimatedPomos = Math.floor(totals.producedUnits);
  const enteredPomos = Math.floor(parsePositiveNumber(form.produced_units ?? '') ?? 0);
  const producedUnits = enteredPomos > 0 ? enteredPomos : estimatedPomos;

  const motherCostPerLiter = motherSuppliers[0]?.price_per_liter ?? 0;
  const milkCost = milkLines.reduce(
    (sum, line) =>
      sum +
      Math.max(0, parsePositiveNumber(line.amount) ?? 0) * (parsePositiveNumber(line.cost) ?? 0),
    0,
  );
  const motherCost = totals.suggestedMotherLiters * motherCostPerLiter;
  const expensesCost = expenseLines.reduce(
    (sum, draft) =>
      sum +
      Math.max(0, parsePositiveNumber(draft.quantity) ?? 0) *
        (parsePositiveNumber(draft.unit_price) ?? 0),
    0,
  );
  const totalCost = milkCost + motherCost + expensesCost;

  const parseMilkLines = (): { lines: MilkLineInput[]; liters: number; cost: number } | null => {
    const parsed: MilkLineInput[] = [];
    let liters = 0;
    let cost = 0;
    for (const line of milkLines) {
      const amount = parsePositiveNumber(line.amount);
      if (amount == null || amount <= 0) continue;
      const unitCost = parsePositiveNumber(line.cost) ?? 0;
      parsed.push({
        supplier_id: line.supplier_id || null,
        milk_liters: amount,
        cost_per_liter: unitCost,
      });
      liters += amount;
      cost += amount * unitCost;
    }
    return parsed.length ? { lines: parsed, liters, cost } : null;
  };

  const parseExpenseLines = (): BatchExpenseInput[] | null => {
    const parsed: BatchExpenseInput[] = [];
    for (const draft of expenseLines) {
      const quantity = parsePositiveNumber(draft.quantity);
      const unitPrice = parsePositiveNumber(draft.unit_price);
      if (!draft.concept.trim() || quantity == null || quantity <= 0 || unitPrice == null) {
        return null;
      }
      parsed.push({
        concept: draft.concept.trim(),
        provider: draft.provider,
        quantity,
        unit: draft.unit || 'unidad',
        unit_price: unitPrice,
        notes: draft.notes,
      });
    }
    return parsed;
  };

  const milkPickerItems: PickerItem[] = milkSuppliers.map((supplier) => ({
    id: String(supplier.id),
    label: supplier.name,
    detail: `${formatCurrency(supplier.price_per_liter)}/L`,
    quantity: milkLines.find((line) => line.supplier_id === String(supplier.id))?.amount ?? '1',
  }));
  const milkSelected: Record<string, string> = Object.fromEntries(
    milkLines.filter((line) => line.supplier_id).map((line) => [line.supplier_id, line.amount]),
  );

  const acceptMilkSelection = (selected: Record<string, string>) => {
    const next = milkSuppliers
      .filter((supplier) => Object.prototype.hasOwnProperty.call(selected, String(supplier.id)))
      .map((supplier) => ({
        supplier_id: String(supplier.id),
        amount: selected[String(supplier.id)] ?? '',
        cost: String(supplier.price_per_liter),
      }));
    if (next.some((line) => (parsePositiveNumber(line.amount) ?? 0) <= 0)) {
      notify('Cantidad inválida', 'Escribe los litros de leche de cada proveedor elegido.');
      return;
    }
    setMilkLines(next);
    setPickerMode(null);
  };

  const expensePickerItems: PickerItem[] = [
    ...expenseTemplates.map((expense) => ({
      id: `t-${expense.id}`,
      label: expense.concept,
      detail: `${expense.provider ? `${expense.provider} · ` : ''}${formatCurrency(expense.unit_price)}/${expense.unit}`,
      quantity: String(expense.quantity),
    })),
    ...expenseLines.map((draft, index) => ({
      id: `d-${index}`,
      label: draft.concept,
      detail: `${formatCurrency(parsePositiveNumber(draft.unit_price) ?? 0)}/${draft.unit}`,
      quantity: draft.quantity,
    })),
  ];
  const expenseSelected: Record<string, string> = Object.fromEntries(
    expenseLines.map((draft, index) => [`d-${index}`, draft.quantity]),
  );

  const acceptExpenseSelection = (selected: Record<string, string>) => {
    const next: ExpenseDraft[] = [];
    for (const [id, quantity] of Object.entries(selected)) {
      if (id.startsWith('d-')) {
        const draft = expenseLines[Number(id.slice(2))];
        if (draft) next.push({ ...draft, quantity });
      } else if (id.startsWith('t-')) {
        const template = expenseTemplates.find((item) => String(item.id) === id.slice(2));
        if (template) {
          next.push({
            template_id: String(template.id),
            concept: template.concept,
            provider: template.provider,
            quantity,
            unit: template.unit,
            unit_price: String(template.unit_price),
            notes: template.notes,
          });
        }
      }
    }
    if (next.some((draft) => (parsePositiveNumber(draft.quantity) ?? 0) <= 0)) {
      notify('Cantidad inválida', 'Escribe la cantidad de cada gasto elegido.');
      return;
    }
    setExpenseLines(next);
    setPickerMode(null);
  };

  const save = () => {
    const milk = parseMilkLines();
    if (!milk) {
      notify('Datos incompletos', 'Indica al menos un proveedor de leche con litros > 0.');
      return;
    }
    const calculated = calculateProductionTotals(milk.liters);
    if (!(calculated.producedUnits > 0)) {
      notify('Datos incompletos', 'Agrega litros de leche para calcular la producción.');
      return;
    }
    const expenses = parseExpenseLines();
    if (expenses == null) {
      notify('Datos incompletos', 'Revisa el concepto, la cantidad y el precio de los gastos.');
      return;
    }

    const input = {
      batch_date: form.batch_date || toDateInputValue(new Date()),
      milk_supplier_id: milk.lines[0].supplier_id,
      mother_supplier_id: motherSuppliers[0]?.id ?? null,
      milk_liters: milk.liters,
      mother_liters: calculated.suggestedMotherLiters,
      milk_cost_per_liter: milk.liters ? milk.cost / milk.liters : 0,
      mother_cost_per_liter: motherCostPerLiter,
      liters_produced: calculated.producedLiters,
      produced_units: producedUnits,
      notes: form.notes?.trim() || null,
    };

    setSaving(true);
    try {
      if (editingId == null) {
        createProductionBatchWithLines(db, input, milk.lines, [], expenses, deviceId);
      } else {
        updateProductionBatchWithLines(db, editingId, input, milk.lines, [], expenses, deviceId);
      }
      setModalVisible(false);
      reload();
      notify(
        'Lote guardado',
        `${producedUnits} pomos de ${ORDER_VOLUME_LITERS} L (~${estimatedPomos} estimados) · ${numberInput(calculated.suggestedMotherLiters)} L de madre · ${formatCurrency(totalCost)}`,
      );
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  const removeBatch = async (batch: ProductionBatch) => {
    if (!(await confirmDialog('Eliminar lote', '¿Eliminar este lote?'))) return;
    try {
      deleteProductionBatch(db, batch.id, deviceId);
      reload();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo eliminar');
    }
  };

  return (
    <Screen>
      <div className="flex items-center justify-between gap-2">
        <SectionTitle>Producción</SectionTitle>
        <button
          type="button"
          onClick={openNew}
          className="mt-2 rounded-[10px] bg-primary px-4 py-2 text-sm font-bold text-white"
        >
          Nuevo
        </button>
      </div>

      <CollapsibleCard title="Criterios de búsqueda" defaultExpanded={false}>
        <Field
          label="Buscar por lote, proveedor o notas"
          value={search}
          onChangeText={setSearch}
          placeholder="Escribe para filtrar..."
        />
        <DateField label="Fecha" value={dateFilter} onChange={setDateFilter} />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs text-muted">
            {visibleBatches.length} de {batches.length} lotes
          </span>
          <button type="button" onClick={clearFilters} className="text-xs font-bold text-primary-dark">
            Limpiar filtros
          </button>
        </div>
      </CollapsibleCard>

      {visibleBatches.length === 0 ? (
        <EmptyState
          message={
            batches.length === 0
              ? 'Registra tu primer lote de produccion.'
              : 'No hay lotes que coincidan con los filtros.'
          }
        />
      ) : (
        visibleBatches.map((batch) => {
          const batchMilk = lines.milk.filter((line) => line.batch_id === batch.id);
          const batchMother = lines.mother.filter((line) => line.batch_id === batch.id);
          const batchMilkCost = batchMilk.reduce(
            (sum, line) => sum + line.milk_liters * line.cost_per_liter,
            0,
          );
          const batchMotherCost = batchMother.reduce(
            (sum, line) => sum + line.mother_liters * line.cost_per_liter,
            0,
          );
          const cost = batchMilkCost + batchMotherCost;
          return (
            <Card key={batch.id}>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-base font-bold text-ink">Lote #{batch.id.slice(0, 8)}</p>
                <p className="text-[13px] text-muted">{formatDate(batch.batch_date)}</p>
              </div>
              <Row label="Leche utilizada" value={`${numberInput(batch.milk_liters)} L`} />
              {batchMilk.map((line) => (
                <p key={line.id} className="mb-1 ml-2 text-xs text-muted">
                  · {supplierName('milk', line.supplier_id)}: {numberInput(line.milk_liters)} L
                </p>
              ))}
              <Row label="Madre utilizada" value={`${numberInput(batch.mother_liters)} L`} />
              {batchMother.map((line) => (
                <p key={line.id} className="mb-1 ml-2 text-xs text-muted">
                  · {supplierName('mother', line.supplier_id)}: {numberInput(line.mother_liters)} L
                </p>
              ))}
              <Row
                label={`Pomos(${ORDER_VOLUME_LITERS}L) producidos`}
                value={`${numberInput(batch.produced_units)} pomos`}
              />
              <Row label="Litros de yogur" value={`${numberInput(batch.liters_produced)} L`} />
              <Row label="Coste del lote" value={formatCurrency(cost)} />
              <Row
                label="Coste por litro"
                value={formatCurrency(batch.liters_produced ? cost / batch.liters_produced : 0)}
              />
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <Button title="Editar" variant="secondary" onPress={() => openEdit(batch)} />
                <Button title="Eliminar lote" variant="danger" onPress={() => void removeBatch(batch)} />
              </div>
            </Card>
          );
        })
      )}

      {modalVisible ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-app-bg">
          <Screen>
            <Button title="← Volver" variant="secondary" onPress={() => setModalVisible(false)} />
            <SectionTitle>Producción diaria</SectionTitle>
            <DateField
              label="Fecha"
              value={form.batch_date ?? ''}
              onChange={(value) => update('batch_date', value)}
            />

            <CollapsibleCard title="Proveedores de leche">
              <Button
                title="Seleccionar proveedores de leche"
                variant="secondary"
                onPress={() => setPickerMode('milk')}
              />
              {milkLines.map((line, index) => (
                <div key={`milk-${index}`} className="mt-2.5 mb-2.5 rounded-[10px] border border-line p-3">
                  <p className="mb-2 font-bold text-primary-dark">
                    {supplierName('milk', line.supplier_id)}
                  </p>
                  <Field
                    label="Litros de leche"
                    value={line.amount}
                    onChangeText={(value) => updateLine(index, 'amount', value)}
                    type="decimal-pad"
                  />
                  <Field
                    label="Precio de la leche por litro ($/L)"
                    value={line.cost}
                    onChangeText={(value) => updateLine(index, 'cost', value)}
                    type="decimal-pad"
                  />
                  <button
                    type="button"
                    onClick={() => setMilkLines((current) => current.filter((_, i) => i !== index))}
                    className="text-xs font-semibold text-danger"
                  >
                    Quitar proveedor
                  </button>
                </div>
              ))}
              {milkLines.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setMilkLines([])}
                  className="text-xs font-semibold text-danger"
                >
                  Quitar todos los proveedores
                </button>
              ) : null}
            </CollapsibleCard>

            <CollapsibleCard title="Otros gastos">
              <Button
                title="Seleccionar otros gastos"
                variant="secondary"
                onPress={() => setPickerMode('expenses')}
              />
              {expenseLines.map((draft, index) => (
                <div key={`expense-${index}`} className="mt-2.5 mb-2.5 rounded-[10px] border border-line p-3">
                  <p className="mb-2 font-bold text-primary-dark">{draft.concept}</p>
                  <Field
                    label={`Cantidad (${draft.unit})`}
                    value={draft.quantity}
                    onChangeText={(value) =>
                      setExpenseLines((current) =>
                        current.map((item, i) => (i === index ? { ...item, quantity: value } : item)),
                      )
                    }
                    type="decimal-pad"
                  />
                  <Field
                    label="Precio por unidad"
                    value={draft.unit_price}
                    onChangeText={(value) =>
                      setExpenseLines((current) =>
                        current.map((item, i) =>
                          i === index ? { ...item, unit_price: value } : item,
                        ),
                      )
                    }
                    type="decimal-pad"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setExpenseLines((current) => current.filter((_, i) => i !== index))
                    }
                    className="text-xs font-semibold text-danger"
                  >
                    Quitar gasto
                  </button>
                </div>
              ))}
              {expenseLines.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setExpenseLines([])}
                  className="text-xs font-semibold text-danger"
                >
                  Quitar todos los gastos
                </button>
              ) : null}
            </CollapsibleCard>

            <Card>
              <SectionTitle>Cálculo automático</SectionTitle>
              <Row label="Litros de leche" value={`${numberInput(totals.milkLiters)} L`} />
              <Row
                label={`Pérdida (${Math.round(MILK_LOSS_RATE * 100)}%)`}
                value={`${numberInput(totals.milkLiters - totals.producedLiters)} L`}
              />
              <Row label="Leche neta" value={`${approx(totals.producedLiters)} L`} />
              <Row
                label={`Pomos(${ORDER_VOLUME_LITERS}L) estimados`}
                value={`~${estimatedPomos} pomos`}
              />
              <Row label="Madre a usar" value={`${numberInput(totals.suggestedMotherLiters)} L`} />
              <Row label="Coste de la leche" value={formatCurrency(milkCost)} />
              <Row label="Coste de la madre" value={formatCurrency(motherCost)} />
              <Row label="Otros gastos" value={formatCurrency(expensesCost)} />
              <Row label="Coste total del lote" value={formatCurrency(totalCost)} />
              <p className="mt-1.5 mb-1.5 text-[11px] leading-[15px] text-muted">
                1 L de madre por cada {MILK_LITERS_PER_MOTHER_LITER} L de leche neta, después de
                descontar el {Math.round(MILK_LOSS_RATE * 100)}% de pérdida. Los valores con `~`
                están redondeados hacia abajo y el coste total incluye otros gastos.
              </p>
            </Card>

            <Field
              label={`Pomos(${ORDER_VOLUME_LITERS}L) producidos`}
              value={form.produced_units ?? ''}
              onChangeText={(value) => update('produced_units', value)}
              type="numeric"
              placeholder={`~${estimatedPomos}`}
            />
            <Field
              label="Litros de madre (calculada ya que todos los proveedores cobran al mismo precio)"
              value={numberInput(totals.suggestedMotherLiters)}
              onChangeText={() => {}}
              editable={false}
            />
            <Field
              label="Notas"
              value={form.notes ?? ''}
              onChangeText={(value) => update('notes', value)}
              multiline
            />
            <Button title="Guardar" onPress={save} loading={saving} />
            <Button title="Cancelar" variant="secondary" onPress={() => setModalVisible(false)} />
          </Screen>
        </div>
      ) : null}

      {pickerMode === 'milk' ? (
        <SelectionPickerModal
          visible
          title="Proveedores de leche"
          items={milkPickerItems}
          initialSelected={milkSelected}
          quantityLabel={() => 'Litros de leche'}
          onAccept={acceptMilkSelection}
          onClose={() => setPickerMode(null)}
        />
      ) : null}
      {pickerMode === 'expenses' ? (
        <SelectionPickerModal
          visible
          title="Otros gastos"
          items={expensePickerItems}
          initialSelected={expenseSelected}
          quantityLabel={() => 'Cantidad'}
          onAccept={acceptExpenseSelection}
          onClose={() => setPickerMode(null)}
        />
      ) : null}
    </Screen>
  );
}
