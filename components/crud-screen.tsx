'use client';

import { useMemo, useState, type ReactNode } from 'react';

import { Icon } from '@/components/icons';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  PageHeader,
  Screen,
  StatCard,
  SwitchField,
  WeekdayField,
} from '@/components/ui';
import { useApp, useDb } from '@/components/app-provider';
import { confirmDialog, notify } from '@/lib/dialogs';
import { formatCurrency, parsePositiveNumber } from '@/lib/format';
import { parseWeekdays } from '@/lib/weekdays';
import type { AppDb } from '@/lib/store';
import type { EntityInput } from '@/lib/repository';

export type FieldDefinition = {
  key: string;
  label: string;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'email-address' | 'phone-pad';
  multiline?: boolean;
  required?: boolean;
  numeric?: boolean;
  switch?: boolean;
  weekdays?: boolean;
  description?: string;
};

export type CrudConfig<T extends { id: string; name: string }> = {
  title: string;
  emptyMessage: string;
  priceLabel: string;
  priceKey: string;
  defaultPrice: string | ((db: AppDb) => string);
  fields: FieldDefinition[];
  list: (db: AppDb) => T[];
  create: (db: AppDb, input: EntityInput, deviceId: string) => string;
  update: (db: AppDb, id: string, input: EntityInput, deviceId: string) => void;
  remove: (db: AppDb, id: string, deviceId: string) => void;
  renderSubtitle: (item: T) => string;
  searchPlaceholder?: string;
  booleanKeys?: string[];
  validate?: (input: EntityInput, editingId: string | null, items: T[]) => string | null;
  renderFields?: (args: {
    form: Record<string, string>;
    setField: (key: string, value: string) => void;
  }) => ReactNode;
  bulkUpdate?: (db: AppDb, ids: string[], patch: EntityInput, deviceId: string) => number;
};

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/** Pantalla CRUD reutilizable para entidades con nombre y un precio principal. */
export function CrudScreen<T extends { id: string; name: string }>({
  config,
}: {
  config: CrudConfig<T>;
}) {
  const db = useDb();
  const { deviceId, role } = useApp();
  const [reloadKey, setReloadKey] = useState(0);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [bulkVisible, setBulkVisible] = useState(false);
  const [bulkPrice, setBulkPrice] = useState('');

  const items = useMemo(() => {
    void reloadKey;
    return config.list(db);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, db, reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);

  const visibleItems = useMemo(() => {
    const term = normalizeSearch(search);
    if (!term) return items;
    return items.filter((item) => normalizeSearch(item.name).includes(term));
  }, [items, search]);

  const openNew = (prefillName = '') => {
    const defaultPrice =
      typeof config.defaultPrice === 'function' ? config.defaultPrice(db) : config.defaultPrice;
    setEditingId(null);
    setForm({
      ...Object.fromEntries(
        config.fields.map((field) => [
          field.key,
          field.switch ? 'false' : field.numeric ? '1' : '',
        ]),
      ),
      name: prefillName,
      [config.priceKey]: defaultPrice,
    });
    setModalVisible(true);
  };

  const openEdit = (item: T) => {
    setEditingId(item.id);
    const initial: Record<string, string> = {};
    for (const field of config.fields) {
      const value = (item as unknown as Record<string, unknown>)[field.key];
      if (field.weekdays) {
        initial[field.key] = parseWeekdays(value).join(',');
      } else if (field.switch) {
        initial[field.key] = value === true || value === 1 || value === '1' ? 'true' : 'false';
      } else {
        initial[field.key] = value == null ? '' : String(value);
      }
    }
    initial[config.priceKey] = String((item as unknown as Record<string, number>)[config.priceKey] ?? 0);
    setForm(initial);
    setModalVisible(true);
  };

  const save = () => {
    const name = (form.name ?? '').trim();
    const price = parsePositiveNumber(form[config.priceKey] ?? '');
    if (!name) {
      notify('Falta el nombre', 'Escribe un nombre para continuar.');
      return;
    }
    if (price == null) {
      notify('Precio inválido', 'Introduce un precio válido (usa punto o coma decimal).');
      return;
    }

    const input: EntityInput = { name, [config.priceKey]: price };
    for (const field of config.fields) {
      if (field.key === 'name' || field.switch) continue;
      if (field.numeric) {
        const parsed = parsePositiveNumber(form[field.key] ?? '');
        if (parsed == null || !Number.isInteger(parsed) || parsed < 1) {
          notify('Cantidad inválida', `Introduce un número entero positivo en ${field.label}.`);
          return;
        }
        input[field.key] = Math.floor(parsed);
      } else {
        input[field.key] = form[field.key]?.trim() || null;
      }
    }
    for (const key of config.booleanKeys ?? []) {
      input[key] = form[key] === 'true' ? 1 : 0;
    }

    const validationError = config.validate?.(input, editingId, items);
    if (validationError) {
      notify('No se puede guardar', validationError);
      return;
    }

    setSaving(true);
    try {
      if (editingId == null) config.create(db, input, deviceId);
      else config.update(db, editingId, input, deviceId);
      setModalVisible(false);
      reload();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: T) => {
    if (!(await confirmDialog('Eliminar', `¿Eliminar "${item.name}"?`))) return;
    try {
      config.remove(db, item.id, deviceId);
      reload();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo eliminar');
    }
  };

  const selectedCount = Object.values(selectedIds).filter(Boolean).length;
  const toggleSelect = (id: string) => setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  const clearSelection = () => {
    setSelectedIds({});
    setSelectionMode(false);
  };
  const selectAllVisible = () => {
    const next: Record<string, boolean> = { ...selectedIds };
    for (const item of visibleItems) next[item.id] = true;
    setSelectedIds(next);
  };

  const saveBulk = () => {
    const ids = Object.entries(selectedIds)
      .filter(([, value]) => value)
      .map(([id]) => id);
    if (ids.length === 0) {
      notify('Sin selección', 'Selecciona al menos un registro.');
      return;
    }
    const price = parsePositiveNumber(bulkPrice);
    if (price == null) {
      notify('Precio inválido', 'Introduce un precio válido (usa punto o coma decimal).');
      return;
    }
    if (!config.bulkUpdate) return;
    setSaving(true);
    try {
      const updated = config.bulkUpdate(db, ids, { [config.priceKey]: price }, deviceId);
      setBulkVisible(false);
      setBulkPrice('');
      clearSelection();
      reload();
      notify('Actualizado', `Se actualizó el precio de ${updated} registros.`);
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo actualizar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <PageHeader
        title={config.title}
        subtitle={`${items.length} ${items.length === 1 ? 'registro' : 'registros'}`}
        actions={
          <>
            {config.bulkUpdate ? (
              <button
                type="button"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-sm font-semibold text-primary-dark transition-colors hover:bg-primary-light/60"
                onClick={() => (selectionMode ? clearSelection() : setSelectionMode(true))}
              >
                <Icon name="check" size={16} />
                {selectionMode ? 'Cancelar' : 'Seleccionar'}
              </button>
            ) : null}
            <button
              type="button"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-white shadow-sm shadow-primary/25 transition-colors hover:bg-primary-dark"
              onClick={() => openNew()}
            >
              <Icon name="plus" size={16} />
              Nuevo
            </button>
          </>
        }
      />

      {role === 'replica' && (
        <Card className="border-[#F5E3C2] bg-[#FFFBF3]">
          <p className="text-[13px] text-warning">
            Estás en modo secundario: los cambios se guardarán localmente y se enviarán al
            maestro al sincronizar.
          </p>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
            <Icon name="search" size={17} />
          </span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={config.searchPlaceholder ?? 'Buscar por nombre…'}
            className="w-full rounded-xl border border-line bg-surface py-2.5 pr-3 pl-10 text-[15px] text-ink shadow-[0_1px_2px_rgba(16,40,28,0.04)] outline-none placeholder:text-muted/70 focus:border-primary focus:ring-4 focus:ring-primary/10"
          />
        </div>
        <span className="text-xs font-medium text-muted">
          {visibleItems.length} de {items.length}
        </span>
      </div>

      {selectionMode && config.bulkUpdate ? (
        <Card className="flex flex-wrap items-center gap-2">
          <span className="mr-auto text-sm font-semibold text-ink">
            Seleccionados: {selectedCount}
          </span>
          <button
            type="button"
            onClick={selectAllVisible}
            className="rounded-lg bg-primary-light px-3.5 py-2 text-sm font-semibold text-primary-dark hover:brightness-95"
          >
            Seleccionar visibles
          </button>
          <button
            type="button"
            onClick={clearSelection}
            className="rounded-lg bg-primary-light px-3.5 py-2 text-sm font-semibold text-primary-dark hover:brightness-95"
          >
            Limpiar
          </button>
          <button
            type="button"
            onClick={() => setBulkVisible(true)}
            className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white hover:bg-primary-dark"
          >
            Editar precio
          </button>
        </Card>
      ) : null}

      {visibleItems.length === 0 ? (
        <div>
          <EmptyState
            icon="users"
            message={
              search.trim()
                ? `No hay registros que coincidan con «${search.trim()}».`
                : config.emptyMessage
            }
          />
          {search.trim() ? (
            <Button
              title={`Registrar «${search.trim()}»`}
              icon={<Icon name="plus" size={17} />}
              onPress={() => openNew(search.trim())}
            />
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {visibleItems.map((item) => {
            const active = Boolean(selectedIds[item.id]);
            return (
              <div
                key={item.id}
                className={`group rounded-2xl border bg-surface p-4 shadow-[0_1px_2px_rgba(16,40,28,0.04)] transition-all ${
                  selectionMode && active
                    ? 'border-primary ring-4 ring-primary/10'
                    : 'border-line/80 hover:border-primary/30 hover:shadow-[0_6px_22px_-14px_rgba(16,40,28,0.4)]'
                }`}
              >
                <button
                  type="button"
                  className="flex w-full items-start gap-3 text-left"
                  onClick={() => (selectionMode ? toggleSelect(item.id) : openEdit(item))}
                >
                  {selectionMode ? (
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-sm ${
                        active
                          ? 'border-primary bg-primary text-white'
                          : 'border-line bg-white text-transparent'
                      }`}
                    >
                      <Icon name="check" size={16} />
                    </span>
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-sm font-extrabold text-primary-dark">
                      {initials(item.name)}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-ink">
                      {item.name}
                    </span>
                    <span className="mt-1 block text-[13px] leading-5 text-muted">
                      {config.renderSubtitle(item)}
                    </span>
                    <span className="mt-2 inline-flex items-baseline gap-1.5">
                      <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                        {config.priceLabel}
                      </span>
                      <span className="text-[15px] font-extrabold text-primary-dark">
                        {formatCurrency(
                          Number((item as unknown as Record<string, number>)[config.priceKey]),
                        )}
                      </span>
                    </span>
                  </span>
                </button>
                {!selectionMode ? (
                  <div className="mt-3 flex gap-2 border-t border-line/70 pt-3">
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary-light px-3 py-1.5 text-xs font-bold text-primary-dark transition-colors hover:bg-primary hover:text-white"
                    >
                      <Icon name="edit" size={14} />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#FDEDEC] px-3 py-1.5 text-xs font-bold text-danger transition-colors hover:bg-danger hover:text-white"
                    >
                      <Icon name="trash" size={14} />
                      Eliminar
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        visible={modalVisible}
        title={editingId == null ? 'Nuevo registro' : 'Editar registro'}
        onClose={() => setModalVisible(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalVisible(false)}
              className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-muted hover:bg-app-bg"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-primary/25 hover:bg-primary-dark disabled:opacity-60"
            >
              {saving ? (
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : null}
              Guardar
            </button>
          </>
        }
      >
        {config.renderFields ? (
          config.renderFields({
            form,
            setField: (key, value) => setForm({ ...form, [key]: value }),
          })
        ) : (
          <>
            <Field
              label="Nombre *"
              value={form.name ?? ''}
              onChangeText={(value) => setForm({ ...form, name: value })}
            />
            {config.fields
              .filter((field) => field.key !== 'name')
              .map((field) => {
                if (field.weekdays) {
                  return (
                    <WeekdayField
                      key={field.key}
                      label={field.label}
                      value={form[field.key] ?? ''}
                      onChange={(value) => setForm({ ...form, [field.key]: value })}
                      description={field.description}
                    />
                  );
                }
                if (field.switch) {
                  return (
                    <SwitchField
                      key={field.key}
                      label={field.label}
                      value={form[field.key] === 'true'}
                      onValueChange={(value) =>
                        setForm({ ...form, [field.key]: value ? 'true' : 'false' })
                      }
                      description={field.description}
                    />
                  );
                }
                return (
                  <div key={field.key}>
                    <Field
                      label={field.label}
                      value={form[field.key] ?? ''}
                      onChangeText={(value) => setForm({ ...form, [field.key]: value })}
                      placeholder={field.placeholder}
                      type={field.keyboardType === 'default' ? undefined : field.keyboardType}
                      multiline={field.multiline}
                    />
                    {field.description ? (
                      <p className="-mt-2 mb-3 text-xs leading-[17px] text-muted">
                        {field.description}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            <Field
              label={`${config.priceLabel} *`}
              value={form[config.priceKey] ?? ''}
              onChangeText={(value) => setForm({ ...form, [config.priceKey]: value })}
              type="decimal-pad"
              placeholder="0"
            />
          </>
        )}
      </Dialog>

      <Dialog
        visible={bulkVisible}
        title="Edición masiva"
        onClose={() => setBulkVisible(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkVisible(false)}
              className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-muted hover:bg-app-bg"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={saveBulk}
              disabled={saving}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-primary/25 hover:bg-primary-dark disabled:opacity-60"
            >
              Aplicar precio
            </button>
          </>
        }
      >
        <StatCard label="Registros seleccionados" value={selectedCount} />
        <div className="mt-4">
          <Field
            label={`${config.priceLabel} *`}
            value={bulkPrice}
            onChangeText={setBulkPrice}
            type="decimal-pad"
            placeholder="0"
          />
        </div>
      </Dialog>

    </Screen>
  );
}
