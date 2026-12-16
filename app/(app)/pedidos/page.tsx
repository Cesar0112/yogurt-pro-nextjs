'use client';

import { useEffect, useMemo, useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import { CreateCustomerModal, type CreatedCustomer } from '@/components/create-customer-modal';
import { DateField } from '@/components/date-field';
import { Icon } from '@/components/icons';
import {
  Badge,
  Card,
  Dialog,
  EmptyState,
  Field,
  PageHeader,
  Screen,
} from '@/components/ui';
import { publishOrdersOnChange, syncOrdersOnOpen } from '@/lib/auto-sync';
import { ORDER_VOLUME_LITERS } from '@/lib/constants';
import { confirmDialog, notify } from '@/lib/dialogs';
import {
  addDaysToDateInput,
  formatCurrency,
  formatDate,
  parseDateInput,
  parsePositiveNumber,
  toDateInputValue,
} from '@/lib/format';
import {
  calculateOrderTotals,
  createBulkOrders,
  createOrder,
  deleteOrder,
  getTodayOrderProgress,
  listCustomers,
  listDayOrders,
  listRetailOrders,
  registerHabitualOrders,
  reorderOrders,
  updateOrder,
  updateOrdersBulk,
  type HabitualOrderCreated,
  type TodayOrderProgress,
} from '@/lib/repository';
import {
  buildCancellationSmsMessage,
  buildOrderSmsMessage,
  openSms,
  openWhatsApp,
} from '@/lib/sms';
import type { Customer, Order, OrderStatus } from '@/lib/types';

type StatusFilter = 'todos' | OrderStatus;
type ViewMode = 'queue' | 'calendar';
type HabitualMessageStatus = 'pending' | 'opened' | 'skipped';
type HabitualMessageItem = HabitualOrderCreated & { status: HabitualMessageStatus };

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'entregado', label: 'Entregado' },
  { value: 'cancelado', label: 'Cancelado' },
];

const STATUS_TONE: Record<OrderStatus, 'amber' | 'primary' | 'danger'> = {
  pendiente: 'amber',
  entregado: 'primary',
  cancelado: 'danger',
};

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function describeProgress(current: TodayOrderProgress): string {
  if (current.goal === 0) {
    return `Pomos encargados: ${current.total}. Configura la meta diaria en Configuración para ver cuántos faltan.`;
  }
  if (current.remaining === 0) {
    return `¡Meta diaria alcanzada! Encargados: ${current.total} de ${current.goal} pomos.`;
  }
  return `Encargados: ${current.total} de ${current.goal} pomos. Faltan ${current.remaining}.`;
}

function monthCells(year: number, month: number): (number | null)[] {
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...(Array(firstWeekday).fill(null) as null[]),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

const PRIMARY_BTN =
  'inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-white shadow-sm shadow-primary/25 transition-colors hover:bg-primary-dark disabled:opacity-50';
const SECONDARY_BTN =
  'inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-sm font-semibold text-primary-dark transition-colors hover:bg-primary-light/60 disabled:opacity-50';
const DANGER_BTN =
  'inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#F5D5D1] bg-[#FDEDEC] px-3.5 text-sm font-semibold text-danger transition-colors hover:brightness-95 disabled:opacity-50';
const CHIP_BTN =
  'inline-flex items-center gap-1.5 rounded-lg bg-primary-light px-3 py-1.5 text-xs font-bold text-primary-dark transition-colors hover:bg-primary hover:text-white disabled:opacity-50';
const CARD_BTN =
  'inline-flex items-center gap-1.5 rounded-lg bg-primary-light px-3 py-1.5 text-xs font-bold text-primary-dark transition-colors hover:bg-primary hover:text-white';
const CARD_DANGER_BTN =
  'inline-flex items-center gap-1.5 rounded-lg bg-[#FDEDEC] px-3 py-1.5 text-xs font-bold text-danger transition-colors hover:bg-danger hover:text-white';
const FOOTER_CANCEL =
  'rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-muted hover:bg-app-bg';
const FOOTER_SAVE =
  'inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-primary/25 hover:bg-primary-dark disabled:opacity-60';
const SEARCH_INPUT =
  'w-full rounded-xl border border-line bg-surface py-2.5 pr-3 pl-10 text-[15px] text-ink outline-none placeholder:text-muted/70 focus:border-primary focus:ring-4 focus:ring-primary/10';
const MENU_ITEM =
  'flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-3 text-left text-sm font-semibold text-ink transition-colors hover:border-primary/40 hover:bg-primary-light/50';

export default function PedidosPage() {
  const db = useDb();
  const { deviceId, role } = useApp();
  const today = useMemo(() => toDateInputValue(new Date()), []);

  const [view, setView] = useState<ViewMode>('queue');
  const [selectedDate, setSelectedDate] = useState(today);
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [reloadKey, setReloadKey] = useState(0);
  const [autoStatus, setAutoStatus] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [menuVisible, setMenuVisible] = useState(false);

  const [orderModalVisible, setOrderModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [date, setDate] = useState(today);
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [customerPickerVisible, setCustomerPickerVisible] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [createCustomerVisible, setCreateCustomerVisible] = useState(false);

  const [redistributeOrder, setRedistributeOrder] = useState<Order | null>(null);
  const [redistributeSearch, setRedistributeSearch] = useState('');

  const [bulkCreateVisible, setBulkCreateVisible] = useState(false);
  const [bulkCustomerIds, setBulkCustomerIds] = useState<Record<string, boolean>>({});
  const [bulkDate, setBulkDate] = useState(today);
  const [bulkQuantity, setBulkQuantity] = useState('1');

  const [bulkEditVisible, setBulkEditVisible] = useState(false);
  const [bulkEditDate, setBulkEditDate] = useState('');
  const [bulkEditQuantity, setBulkEditQuantity] = useState('');

  const [messageModalVisible, setMessageModalVisible] = useState(false);
  const [habitualMessages, setHabitualMessages] = useState<HabitualMessageItem[]>([]);
  const [habitualMessageIndex, setHabitualMessageIndex] = useState(0);
  const [habitualSummary, setHabitualSummary] = useState('');

  const reload = () => setReloadKey((key) => key + 1);

  const { customers, orders, allRetail, progress } = useMemo(() => {
    void reloadKey;
    return {
      customers: listCustomers(db),
      orders: listDayOrders(db, selectedDate),
      allRetail: listRetailOrders(db),
      progress: getTodayOrderProgress(db, selectedDate),
    };
  }, [db, selectedDate, reloadKey]);

  const countsByDate = useMemo(() => {
    const map: Record<string, number> = {};
    for (const order of allRetail) {
      map[order.order_date] = (map[order.order_date] ?? 0) + 1;
    }
    return map;
  }, [allRetail]);

  // Los mayoristas no se pueden elegir aquí: se gestionan en Pedidos mayoristas.
  const retailCustomers = useMemo(
    () => customers.filter((customer) => !customer.is_wholesale),
    [customers],
  );
  const selectedCustomer = retailCustomers.find((item) => String(item.id) === customerId);
  const filteredCustomers = useMemo(() => {
    const term = normalizeSearch(customerSearch);
    if (!term) return retailCustomers;
    return retailCustomers.filter(
      (customer) =>
        normalizeSearch(customer.name).includes(term) ||
        (customer.phone ?? '').toLowerCase().includes(term),
    );
  }, [customerSearch, retailCustomers]);

  const redistributeCustomers = useMemo(() => {
    const term = normalizeSearch(redistributeSearch);
    return customers
      .filter((customer) => String(customer.id) !== redistributeOrder?.customer_id)
      .filter(
        (customer) =>
          !term ||
          normalizeSearch(customer.name).includes(term) ||
          (customer.phone ?? '').toLowerCase().includes(term),
      )
      .sort((a, b) => Number(b.is_wholesale) - Number(a.is_wholesale));
  }, [customers, redistributeOrder, redistributeSearch]);

  const visibleOrders = useMemo(() => {
    const term = normalizeSearch(search);
    return orders.filter((order) => {
      const matchesName = !term || normalizeSearch(order.customer_name ?? '').includes(term);
      const matchesStatus = statusFilter === 'todos' || order.status === statusFilter;
      return matchesName && matchesStatus;
    });
  }, [orders, search, statusFilter]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const message = await syncOrdersOnOpen(db, role, deviceId);
      if (cancelled) return;
      if (message) {
        setAutoStatus(message);
        if (message.startsWith('No se pudo')) notify('Sincronización', message);
      }
      if (!cancelled) setReloadKey((key) => key + 1);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, role, deviceId]);

  const publishChanges = async () => {
    const result = await publishOrdersOnChange(db, role, deviceId);
    setAutoStatus(result.message);
    if (!result.ok) notify('Sincronización', result.message);
    return result;
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      const message = await syncOrdersOnOpen(db, role, deviceId);
      if (message) {
        setAutoStatus(message);
        notify('Actualizar pedidos', message);
      }
      reload();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo actualizar');
    } finally {
      setRefreshing(false);
    }
  };

  const notifyProgress = () => {
    const current = getTodayOrderProgress(db, selectedDate);
    notify(
      current.goal > 0 && current.remaining === 0 ? '¡Meta cumplida!' : 'Seguimiento de pedidos',
      describeProgress(current),
    );
  };

  /* ---------- Pedidos habituales ---------- */

  const advanceHabitualMessage = (status: HabitualMessageStatus) => {
    setHabitualMessages((items) =>
      items.map((item, index) => (index === habitualMessageIndex ? { ...item, status } : item)),
    );
    setHabitualMessageIndex((index) => Math.min(index + 1, habitualMessages.length));
  };

  const sendHabitualMessage = (item: HabitualMessageItem, channel: 'whatsapp' | 'sms') => {
    const phone = item.phone?.trim();
    if (!phone) {
      notify('Sin teléfono', `${item.customer_name} no tiene teléfono registrado.`);
      advanceHabitualMessage('skipped');
      return;
    }
    const message = buildOrderSmsMessage(
      item.customer_name,
      item.quantity,
      item.total,
      formatDate(item.order_date),
    );
    try {
      if (channel === 'whatsapp') openWhatsApp(phone, message);
      else openSms(phone, message);
      advanceHabitualMessage('opened');
    } catch (error) {
      notify(
        `No se pudo abrir ${channel === 'whatsapp' ? 'WhatsApp' : 'el SMS'}`,
        error instanceof Error ? error.message : 'Revisa el navegador.',
      );
    }
  };

  const registerHabitual = async () => {
    const targetDate = selectedDate || today;
    if (!parseDateInput(targetDate)) {
      notify('Fecha inválida', 'Elige una fecha válida para registrar los habituales.');
      return;
    }
    setSaving(true);
    try {
      const result = registerHabitualOrders(db, targetDate, deviceId);
      reload();
      const sync = await publishChanges();
      const details = [`Creados: ${result.created.length}.`];
      if (result.skipped.length) details.push(`Ya registrados: ${result.skipped.length}.`);
      if (result.totalHabitual === 0) details.push('No hay clientes habituales para este día.');
      const summary = `${details.join(' ')} ${sync.message}`.trim();
      const messages: HabitualMessageItem[] = result.created
        .filter((order) => order.sends_sms && order.phone?.trim())
        .map((order) => ({ ...order, status: 'pending' }));
      if (messages.length > 0) {
        setHabitualSummary(`${summary} Mensajes listos: ${messages.length}.`);
        setHabitualMessages(messages);
        setHabitualMessageIndex(0);
        setMessageModalVisible(true);
      } else {
        notify('Pedidos habituales', summary);
      }
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudieron registrar');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- Formulario de pedido ---------- */

  const openNew = () => {
    setEditingId(null);
    setCustomerId('');
    setPrice('');
    setQuantity('1');
    setDate(selectedDate);
    setNotes('');
    setOrderModalVisible(true);
  };

  const openEdit = (order: Order) => {
    setEditingId(order.id);
    setCustomerId(order.customer_id);
    setPrice(String(order.unit_price));
    setQuantity(String(order.quantity ?? 1));
    setDate(order.order_date);
    setNotes(order.notes ?? '');
    setOrderModalVisible(true);
  };

  const openCustomerPicker = () => {
    setCustomerSearch('');
    setCustomerPickerVisible(true);
  };

  const selectCustomer = (id: string, customerPrice?: number) => {
    setCustomerId(id);
    const customer = customers.find((item) => String(item.id) === id);
    setPrice(String(customerPrice ?? customer?.price_per_order ?? ''));
    setCustomerPickerVisible(false);
  };

  const handleCreatedCustomer = (customer: CreatedCustomer) => {
    reload();
    if (customer.is_wholesale) {
      notify(
        'Cliente mayorista',
        'El cliente se creó. Selecciónalo en Pedidos mayoristas para registrar su pedido.',
      );
      return;
    }
    selectCustomer(customer.id, customer.price_per_order);
  };

  const offerMessage = async (
    customer: Customer,
    orderQuantity: number,
    total: number,
    orderDate: string,
  ) => {
    if (!customer.sends_sms) return;
    const phone = customer.phone?.trim();
    if (!phone) {
      notify('Sin teléfono', 'Este cliente no tiene teléfono registrado.');
      return;
    }
    const message = buildOrderSmsMessage(
      customer.name,
      orderQuantity,
      total,
      formatDate(orderDate),
    );
    if (await confirmDialog('Pedido guardado', `¿Abrir WhatsApp para avisar a ${customer.name}?`)) {
      try {
        openWhatsApp(phone, message);
      } catch (error) {
        notify(
          'No se pudo abrir WhatsApp',
          error instanceof Error ? error.message : 'Revisa el navegador.',
        );
      }
    }
  };

  const saveOrder = async () => {
    const parsedPrice = parsePositiveNumber(price);
    const parsedQuantity = Number(quantity.trim());
    if (!customerId) {
      notify('Falta el cliente', 'Registra un cliente antes de tomar pedidos.');
      return;
    }
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      notify('Cantidad inválida', 'Introduce un número entero de unidades (mínimo 1).');
      return;
    }
    if (parsedPrice == null) {
      notify('Precio inválido', 'Introduce el precio por unidad de 1,5 L.');
      return;
    }
    if (!parseDateInput(date)) {
      notify('Fecha inválida', 'Elige una fecha válida para el pedido.');
      return;
    }
    const totals = calculateOrderTotals(parsedQuantity, parsedPrice);
    const cleanNotes = notes.trim() || null;
    const customer = customers.find((item) => String(item.id) === customerId);
    const isNew = editingId == null;
    setSaving(true);
    try {
      if (isNew) {
        createOrder(
          db,
          {
            customer_id: customerId,
            order_date: date,
            status: 'pendiente',
            quantity: parsedQuantity,
            unit_price: parsedPrice,
            notes: cleanNotes,
          },
          deviceId,
        );
      } else {
        updateOrder(
          db,
          editingId,
          {
            customer_id: customerId,
            order_date: date,
            quantity: parsedQuantity,
            unit_price: parsedPrice,
            volume_liters: totals.volumeLiters,
            total_price: totals.totalPrice,
            notes: cleanNotes,
          },
          deviceId,
        );
      }
      setOrderModalVisible(false);
      setSelectedDate(date);
      reload();
      await publishChanges();
      notifyProgress();
      if (isNew && customer) {
        await offerMessage(customer, parsedQuantity, totals.totalPrice, date);
      }
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- Acciones sobre pedidos ---------- */

  const moveOrder = (order: Order, direction: -1 | 1) => {
    const list = visibleOrders;
    const index = list.findIndex((item) => item.id === order.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= list.length) return;
    const fullIds = orders.map((item) => item.id);
    const from = fullIds.indexOf(order.id);
    const to = fullIds.indexOf(list[target].id);
    if (from < 0 || to < 0) return;
    const next = fullIds.slice();
    next.splice(from, 1);
    next.splice(to, 0, order.id);
    reorderOrders(db, next, deviceId);
    reload();
    void publishChanges();
  };

  const changeStatus = async (order: Order, status: OrderStatus) => {
    try {
      updateOrder(db, order.id, { status }, deviceId);
      reload();
      await publishChanges();
      notifyProgress();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo actualizar');
    }
  };

  /** Cancelar pedido equivale a eliminarlo: ya no se muestra ni se contabiliza. */
  const removeOrder = async (order: Order) => {
    const parsedDate = parseDateInput(order.order_date);
    const isNotPast = !parsedDate || toDateInputValue(parsedDate) >= today;
    if (!(await confirmDialog('Cancelar pedido', '¿Cancelar este pedido? Se eliminará del listado.'))) return;
    try {
      deleteOrder(db, order.id, deviceId);
      reload();
      await publishChanges();
      const customer = customers.find((item) => item.id === order.customer_id);
      if (isNotPast && customer?.phone?.trim()) {
        const message = buildCancellationSmsMessage(
          customer.name,
          formatDate(order.order_date),
        );
        if (await confirmDialog('Pedido cancelado', `¿Abrir WhatsApp para avisar a ${customer.name}?`)) {
          try {
            openWhatsApp(customer.phone, message);
          } catch (error) {
            notify(
              'No se pudo abrir WhatsApp',
              error instanceof Error ? error.message : 'Revisa el navegador.',
            );
          }
        }
      }
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo cancelar');
    }
  };

  const confirmRedistribute = async (customer: Customer) => {
    if (!redistributeOrder) return;
    if (!(customer.price_per_order > 0)) {
      notify('Precio inválido', `${customer.name} no tiene un precio por pedido válido.`);
      return;
    }
    const totals = calculateOrderTotals(redistributeOrder.quantity ?? 1, customer.price_per_order);
    const note = `Redistribuido de ${redistributeOrder.customer_name ?? 'cliente'} a ${customer.name}.`;
    const combinedNotes = [redistributeOrder.notes?.trim(), note].filter(Boolean).join(' · ');
    setSaving(true);
    try {
      updateOrder(
        db,
        redistributeOrder.id,
        {
          customer_id: String(customer.id),
          status: 'pendiente',
          unit_price: customer.price_per_order,
          volume_liters: totals.volumeLiters,
          total_price: totals.totalPrice,
          notes: combinedNotes,
        },
        deviceId,
      );
      const movedQuantity = redistributeOrder.quantity ?? 1;
      setRedistributeOrder(null);
      reload();
      const sync = await publishChanges();
      notifyProgress();
      notify(
        'Pedido redistribuido',
        `${movedQuantity} pomos asignados a ${customer.name}${customer.is_wholesale ? ' (mayorista)' : ''}.\n\n${sync.message}`,
      );
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo redistribuir');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- Selección y acciones en lote ---------- */

  const selectedOrderCount = Object.values(selectedIds).filter(Boolean).length;
  const selectedOrderIds = Object.entries(selectedIds)
    .filter(([, value]) => value)
    .map(([id]) => id);

  const toggleOrderSelect = (id: string) =>
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const clearOrderSelection = () => {
    setSelectedIds({});
    setSelectionMode(false);
  };

  const selectAllVisibleOrders = () => {
    const next: Record<string, boolean> = { ...selectedIds };
    for (const order of visibleOrders) next[order.id] = true;
    setSelectedIds(next);
  };

  const toggleSelection = () => {
    if (selectionMode) {
      clearOrderSelection();
    } else {
      setSelectionMode(true);
    }
  };

  const deleteSelected = async () => {
    if (selectedOrderIds.length === 0) {
      notify('Sin selección', 'Selecciona al menos un pedido.');
      return;
    }
    if (
      !(await confirmDialog(
        'Eliminar pedidos',
        `¿Eliminar ${selectedOrderIds.length} ${selectedOrderIds.length === 1 ? 'pedido' : 'pedidos'}?`,
      ))
    ) {
      return;
    }
    try {
      for (const id of selectedOrderIds) deleteOrder(db, id, deviceId);
      clearOrderSelection();
      reload();
      await publishChanges();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudieron eliminar');
    }
  };

  const handleDeleteClick = () => {
    if (selectionMode) {
      void deleteSelected();
      return;
    }
    setSelectionMode(true);
    notify('Eliminar pedidos', 'Marca los pedidos que quieres eliminar y pulsa Eliminar de nuevo.');
  };

  const markSelectedDelivered = async () => {
    if (selectedOrderIds.length === 0) {
      notify('Sin selección', 'Selecciona al menos un pedido.');
      return;
    }
    try {
      for (const id of selectedOrderIds) updateOrder(db, id, { status: 'entregado' }, deviceId);
      clearOrderSelection();
      reload();
      await publishChanges();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudieron actualizar');
    }
  };

  const openBulkEdit = () => {
    if (selectedOrderCount === 0) {
      notify('Sin selección', 'Selecciona al menos un pedido.');
      return;
    }
    setBulkEditDate('');
    setBulkEditQuantity('');
    setBulkEditVisible(true);
  };

  const saveBulkEdit = async () => {
    const ids = selectedOrderIds;
    if (ids.length === 0) {
      notify('Sin selección', 'Selecciona al menos un pedido.');
      return;
    }
    const patch: { order_date?: string; quantity?: number } = {};
    if (bulkEditDate.trim()) {
      if (!parseDateInput(bulkEditDate)) {
        notify('Fecha inválida', 'Elige una fecha válida o deja el campo vacío.');
        return;
      }
      patch.order_date = bulkEditDate;
    }
    if (bulkEditQuantity.trim()) {
      const parsed = Number(bulkEditQuantity.trim());
      if (!Number.isInteger(parsed) || parsed < 1) {
        notify('Cantidad inválida', 'Introduce un número entero de pomos (mínimo 1) o deja vacío.');
        return;
      }
      patch.quantity = parsed;
    }
    if (Object.keys(patch).length === 0) {
      notify('Sin cambios', 'Indica una nueva fecha y/o cantidad.');
      return;
    }
    setSaving(true);
    try {
      const updated = updateOrdersBulk(db, ids, patch, deviceId);
      setBulkEditVisible(false);
      clearOrderSelection();
      reload();
      const sync = await publishChanges();
      notify('Pedidos actualizados', `Se actualizaron ${updated} pedidos.\n\n${sync.message}`);
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudieron actualizar');
    } finally {
      setSaving(false);
    }
  };

  const openBulkCreate = () => {
    setBulkCustomerIds({});
    setBulkDate(selectedDate);
    setBulkQuantity('1');
    setBulkCreateVisible(true);
  };

  const toggleBulkCustomer = (id: string) =>
    setBulkCustomerIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const bulkSelectedCustomers = Object.values(bulkCustomerIds).filter(Boolean).length;

  const saveBulkCreate = async () => {
    const ids = Object.entries(bulkCustomerIds)
      .filter(([, value]) => value)
      .map(([id]) => id);
    const parsedQuantity = Number(bulkQuantity.trim());
    if (ids.length === 0) {
      notify('Sin clientes', 'Selecciona al menos un cliente.');
      return;
    }
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      notify('Cantidad inválida', 'Introduce un número entero de pomos (mínimo 1).');
      return;
    }
    if (!parseDateInput(bulkDate)) {
      notify('Fecha inválida', 'Elige una fecha válida.');
      return;
    }
    setSaving(true);
    try {
      const result = createBulkOrders(
        db,
        {
          customer_ids: ids,
          order_date: bulkDate,
          status: 'pendiente',
          quantity: parsedQuantity,
          notes: null,
        },
        deviceId,
      );
      setBulkCreateVisible(false);
      setSelectedDate(bulkDate);
      reload();
      const sync = await publishChanges();
      notifyProgress();
      notify(
        'Pedidos creados',
        `Creados: ${result.created}. Omitidos: ${result.skipped}.\n\n${sync.message}`,
      );
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudieron crear');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- Valores derivados de la vista ---------- */

  const previewQuantity = Number(quantity.trim());
  const previewPrice = parsePositiveNumber(price);
  const preview =
    Number.isInteger(previewQuantity) && previewQuantity >= 1 && previewPrice != null
      ? calculateOrderTotals(previewQuantity, previewPrice)
      : null;

  const currentHabitualMessage = habitualMessages[habitualMessageIndex];
  const habitualMessagesDone =
    habitualMessages.length > 0 && habitualMessageIndex >= habitualMessages.length;
  const habitualStatusLabel = (status: HabitualMessageStatus) =>
    status === 'opened' ? 'Mensaje abierto' : status === 'skipped' ? 'Omitido' : 'Pendiente';

  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const monthLabel = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(
    monthCursor,
  );
  const cells = monthCells(year, month);

  const openCalendar = () => {
    const base = parseDateInput(selectedDate) ?? new Date();
    setMonthCursor(new Date(base.getFullYear(), base.getMonth(), 1));
    setView('calendar');
  };

  const goToToday = () => {
    const now = new Date();
    setSelectedDate(toDateInputValue(now));
    setMonthCursor(new Date(now.getFullYear(), now.getMonth(), 1));
    setView('queue');
  };

  return (
    <Screen>
      <PageHeader
        title="Pedidos"
        subtitle={`${formatDate(selectedDate)}${selectedDate === today ? ' · Hoy' : ''} · ${orders.length} ${orders.length === 1 ? 'pedido' : 'pedidos'}`}
        icon={<Icon name="clipboard" size={22} />}
        actions={
          <div className="flex rounded-xl border border-line bg-surface p-1">
            <button
              type="button"
              onClick={() => setView('queue')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                view === 'queue' ? 'bg-primary text-white shadow-sm shadow-primary/25' : 'text-muted hover:text-ink'
              }`}
            >
              <Icon name="list" size={16} />
              Cola
            </button>
            <button
              type="button"
              onClick={openCalendar}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                view === 'calendar' ? 'bg-primary text-white shadow-sm shadow-primary/25' : 'text-muted hover:text-ink'
              }`}
            >
              <Icon name="calendar" size={16} />
              Calendario
            </button>
          </div>
        }
      />

      {autoStatus ? <p className="mb-3 text-xs leading-5 text-muted">{autoStatus}</p> : null}

      {view === 'calendar' ? (
        <div>
          <Card>
            <div className="mb-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMonthCursor(new Date(year, month - 1, 1))}
                aria-label="Mes anterior"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-light text-primary-dark transition-colors hover:bg-primary hover:text-white"
              >
                <Icon name="chevronLeft" size={20} />
              </button>
              <p className="text-base font-bold tracking-tight text-ink capitalize">{monthLabel}</p>
              <button
                type="button"
                onClick={() => setMonthCursor(new Date(year, month + 1, 1))}
                aria-label="Mes siguiente"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-light text-primary-dark transition-colors hover:bg-primary hover:text-white"
              >
                <Icon name="chevronRight" size={20} />
              </button>
            </div>
            <div className="mb-1 grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((day) => (
                <span
                  key={day}
                  className="text-center text-xs font-bold tracking-wide text-muted uppercase"
                >
                  {day}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {cells.map((day, index) => {
                if (day == null) return <span key={`blank-${index}`} />;
                const value = toDateInputValue(new Date(year, month, day));
                const count = countsByDate[value] ?? 0;
                const isToday = value === today;
                const isSelected = value === selectedDate;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setSelectedDate(value);
                      setView('queue');
                    }}
                    aria-label={`${formatDate(value)}: ${count} ${count === 1 ? 'pedido' : 'pedidos'}`}
                    className={`relative flex min-h-[62px] flex-col items-center justify-center gap-1 rounded-xl border text-sm transition-colors ${
                      isSelected
                        ? 'border-primary bg-primary text-white shadow-sm shadow-primary/25'
                        : isToday
                          ? 'border-primary/60 bg-primary-light text-primary-dark'
                          : 'border-line/70 bg-[#FBFDFC] text-ink hover:border-primary/40 hover:bg-primary-light/50'
                    }`}
                  >
                    <span className="text-[15px] leading-none font-bold">{day}</span>
                    {count > 0 ? (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold ${
                          isSelected ? 'bg-white/25 text-white' : 'bg-primary-light text-primary-dark'
                        }`}
                      >
                        {count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            <p className="mt-4 text-center text-xs text-muted">
              Elige un día para ver y ordenar sus pedidos.
            </p>
          </Card>
          <button type="button" onClick={goToToday} className={`${SECONDARY_BTN} w-full justify-center`}>
            <Icon name="calendar" size={16} />
            Ir a hoy
          </button>
        </div>
      ) : (
        <div>
          {/* Barra de tareas */}
          <Card className="p-3 sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={openNew} className={PRIMARY_BTN}>
                <Icon name="plus" size={16} />
                Nuevo pedido
              </button>
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={refreshing}
                className={SECONDARY_BTN}
              >
                <Icon name="sync" size={16} className={refreshing ? 'animate-spin' : ''} />
                {refreshing ? 'Actualizando…' : 'Actualizar'}
              </button>
              <button type="button" onClick={handleDeleteClick} className={DANGER_BTN}>
                <Icon name="trash" size={16} />
                Eliminar{selectedOrderCount > 0 ? ` (${selectedOrderCount})` : ''}
              </button>
              <button type="button" onClick={toggleSelection} className={SECONDARY_BTN}>
                <Icon name="check" size={16} />
                {selectionMode ? 'Salir de selección' : 'Seleccionar'}
              </button>
              {selectionMode && selectedOrderCount > 0 ? (
                <button type="button" onClick={openBulkEdit} className={SECONDARY_BTN}>
                  <Icon name="edit" size={16} />
                  Editar seleccionados
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setMenuVisible(true)}
                className={`${SECONDARY_BTN} ml-auto`}
              >
                <Icon name="list" size={16} />
                Más
              </button>
            </div>
          </Card>

          {selectionMode ? (
            <Card className="flex flex-wrap items-center gap-2 border-primary/30 bg-primary-light/40">
              <span className="mr-auto text-sm font-semibold text-ink">
                Seleccionados: {selectedOrderCount}
              </span>
              <button type="button" onClick={selectAllVisibleOrders} className={CHIP_BTN}>
                Seleccionar visibles
              </button>
              <button type="button" onClick={clearOrderSelection} className={CHIP_BTN}>
                Limpiar
              </button>
              <button
                type="button"
                onClick={() => void markSelectedDelivered()}
                disabled={selectedOrderCount === 0}
                className={CHIP_BTN}
              >
                Marcar entregados
              </button>
              <button type="button" onClick={openBulkEdit} className={CHIP_BTN}>
                Editar seleccionados
              </button>
              <button
                type="button"
                onClick={() => void deleteSelected()}
                disabled={selectedOrderCount === 0}
                className={CARD_DANGER_BTN}
              >
                <Icon name="trash" size={14} />
                Eliminar seleccionados
              </button>
            </Card>
          ) : null}

          {/* Navegación de día y seguimiento */}
          <Card className="p-3 sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedDate(addDaysToDateInput(selectedDate, -1))}
                aria-label="Día anterior"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-light text-primary-dark transition-colors hover:bg-primary hover:text-white"
              >
                <Icon name="chevronLeft" size={20} />
              </button>
              <div className="min-w-[150px] flex-1">
                <p className="text-[15px] font-bold text-ink">
                  {formatDate(selectedDate)}
                  {selectedDate === today ? (
                    <span className="ml-2 rounded-full bg-primary-light px-2 py-0.5 text-[11px] font-bold text-primary-dark uppercase">
                      Hoy
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-muted">{describeProgress(progress)}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(addDaysToDateInput(selectedDate, 1))}
                aria-label="Día siguiente"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-light text-primary-dark transition-colors hover:bg-primary hover:text-white"
              >
                <Icon name="chevronRight" size={20} />
              </button>
              <button type="button" onClick={() => setSelectedDate(today)} className={SECONDARY_BTN}>
                Hoy
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(event) => {
                  if (parseDateInput(event.target.value)) setSelectedDate(event.target.value);
                }}
                aria-label="Elegir día"
                className="h-10 rounded-xl border border-line bg-[#FBFDFC] px-3 text-sm text-ink outline-none focus:border-primary focus:ring-4 focus:ring-primary/10"
              />
            </div>
          </Card>

          {/* Búsqueda y estado */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
                <Icon name="search" size={17} />
              </span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por nombre del cliente…"
                className={SEARCH_INPUT}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STATUS_OPTIONS.map((option) => {
                const active = statusFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setStatusFilter(option.value)}
                    aria-pressed={active}
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                      active
                        ? 'border-primary bg-primary text-white'
                        : 'border-line bg-surface text-muted hover:border-primary/40 hover:text-ink'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <span className="text-xs font-medium text-muted">
              {visibleOrders.length} de {orders.length}
            </span>
          </div>

          {visibleOrders.length === 0 ? (
            <div>
              <EmptyState
                icon="clipboard"
                message={
                  orders.length === 0
                    ? `No hay pedidos para el ${formatDate(selectedDate)}.`
                    : 'No hay pedidos que coincidan con los filtros.'
                }
              />
              {orders.length === 0 ? (
                <button type="button" onClick={openNew} className={`${PRIMARY_BTN} w-full justify-center`}>
                  <Icon name="plus" size={16} />
                  Agregar pedido para este día
                </button>
              ) : null}
            </div>
          ) : (
            <div>
              {visibleOrders.map((order, index) => {
                const selected = Boolean(selectedIds[order.id]);
                const isFirst = index === 0;
                const isLast = index === visibleOrders.length - 1;
                return (
                  <div
                    key={order.id}
                    className={`mb-3 flex gap-3 rounded-2xl border bg-surface p-4 shadow-[0_1px_2px_rgba(16,40,28,0.04)] transition-all ${
                      selected
                        ? 'border-primary ring-4 ring-primary/10'
                        : 'border-line/80 hover:border-primary/30'
                    }`}
                  >
                    <div className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveOrder(order, -1)}
                        disabled={isFirst || selectionMode}
                        aria-label="Subir pedido"
                        title="Subir en la cola"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-primary-dark transition-colors hover:bg-primary-light disabled:opacity-30"
                      >
                        <Icon name="arrowUp" size={16} />
                      </button>
                      <span className="text-[11px] font-bold text-muted">#{index + 1}</span>
                      <button
                        type="button"
                        onClick={() => moveOrder(order, 1)}
                        disabled={isLast || selectionMode}
                        aria-label="Bajar pedido"
                        title="Bajar en la cola"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-primary-dark transition-colors hover:bg-primary-light disabled:opacity-30"
                      >
                        <Icon name="arrowDown" size={16} />
                      </button>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            selectionMode ? toggleOrderSelect(order.id) : openEdit(order)
                          }
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block truncate text-[15px] font-bold text-ink">
                            {order.customer_name ?? `Cliente #${order.customer_id}`}
                          </span>
                          <span className="mt-0.5 block text-[13px] leading-5 text-muted">
                            {order.quantity ?? 1} × {ORDER_VOLUME_LITERS} L ={' '}
                            {order.volume_liters.toFixed(1)} L · {order.quantity ?? 1} ×{' '}
                            {formatCurrency(order.unit_price)}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-2">
                          {selectionMode ? (
                            <span
                              className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                                selected
                                  ? 'border-primary bg-primary text-white'
                                  : 'border-line bg-white text-transparent'
                              }`}
                            >
                              <Icon name="check" size={14} />
                            </span>
                          ) : null}
                          <Badge tone={STATUS_TONE[order.status]}>
                            {order.status === 'entregado'
                              ? 'Entregado'
                              : order.status === 'pendiente'
                                ? 'Pendiente'
                                : 'Cancelado'}
                          </Badge>
                        </div>
                      </div>
                      <p className="mt-1.5 text-lg leading-none font-extrabold text-primary-dark">
                        {formatCurrency(order.total_price)}
                      </p>
                      {order.notes ? (
                        <p className="mt-1.5 text-[13px] text-muted">{order.notes}</p>
                      ) : null}
                      {!selectionMode ? (
                        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line/70 pt-3">
                          {order.status !== 'entregado' ? (
                            <button
                              type="button"
                              onClick={() => void changeStatus(order, 'entregado')}
                              className={CARD_BTN}
                            >
                              <Icon name="check" size={14} />
                              Entregar
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => {
                              setRedistributeOrder(order);
                              setRedistributeSearch('');
                            }}
                            className={CARD_BTN}
                          >
                            <Icon name="sync" size={14} />
                            Redistribuir
                          </button>
                          <button type="button" onClick={() => openEdit(order)} className={CARD_BTN}>
                            <Icon name="edit" size={14} />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeOrder(order)}
                            className={CARD_DANGER_BTN}
                          >
                            <Icon name="trash" size={14} />
                            Cancelar
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Diálogo de pedido */}
      <Dialog
        visible={orderModalVisible}
        title={editingId == null ? 'Nuevo pedido' : 'Editar pedido'}
        onClose={() => setOrderModalVisible(false)}
        footer={
          <>
            <button type="button" onClick={() => setOrderModalVisible(false)} className={FOOTER_CANCEL}>
              Cancelar
            </button>
            <button type="button" onClick={() => void saveOrder()} disabled={saving} className={FOOTER_SAVE}>
              {saving ? (
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : null}
              Guardar pedido
            </button>
          </>
        }
      >
        <p className="mb-3 text-[13px] text-muted">
          Unidades de {ORDER_VOLUME_LITERS} L. El precio se calcula al guardar.
        </p>
        <DateField label="Fecha del pedido" value={date} onChange={setDate} />
        <p className="mb-1.5 text-[13px] font-semibold text-muted">Cliente</p>
        <button
          type="button"
          onClick={openCustomerPicker}
          className="mb-4 flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-[#FBFDFC] px-3.5 py-2.5 text-left text-[15px] transition-colors hover:border-primary/40"
        >
          <span className={selectedCustomer ? 'text-ink' : 'text-muted'}>
            {selectedCustomer
              ? `${selectedCustomer.name} — ${formatCurrency(selectedCustomer.price_per_order)} / pedido`
              : 'Seleccione el usuario'}
          </span>
          <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />
        </button>
        <Field
          label={`Cantidad de unidades de ${ORDER_VOLUME_LITERS} L *`}
          value={quantity}
          onChangeText={setQuantity}
          type="numeric"
        />
        <Field
          label={`Precio por unidad (${ORDER_VOLUME_LITERS} L) *`}
          value={price}
          onChangeText={setPrice}
          type="decimal-pad"
        />
        {preview ? (
          <p className="-mt-2 mb-3 text-sm font-bold text-primary-dark">
            Total del pedido: {formatCurrency(preview.totalPrice)} ·{' '}
            {preview.volumeLiters.toFixed(1)} L
          </p>
        ) : null}
        <Field label="Notas" value={notes} onChangeText={setNotes} multiline />
      </Dialog>

      {/* Selector de cliente */}
      <Dialog
        visible={customerPickerVisible}
        title="Seleccione el usuario"
        onClose={() => setCustomerPickerVisible(false)}
      >
        <div className="relative mb-3">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
            <Icon name="search" size={17} />
          </span>
          <input
            value={customerSearch}
            onChange={(event) => setCustomerSearch(event.target.value)}
            placeholder="Buscar por nombre o teléfono…"
            className={SEARCH_INPUT}
          />
        </div>
        <button
          type="button"
          onClick={() => setCreateCustomerVisible(true)}
          className="mb-3 inline-flex items-center gap-1.5 rounded-xl bg-primary-light px-3.5 py-2 text-sm font-bold text-primary-dark transition-colors hover:bg-primary hover:text-white"
        >
          <Icon name="plus" size={16} />
          Crear cliente nuevo
        </button>
        {filteredCustomers.length === 0 ? (
          <EmptyState
            icon="users"
            message={
              retailCustomers.length === 0
                ? 'Primero registra clientes.'
                : 'No hay clientes con ese nombre.'
            }
          />
        ) : (
          <div className="flex flex-col gap-2">
            {filteredCustomers.map((customer) => (
              <button
                key={customer.id}
                type="button"
                onClick={() => selectCustomer(String(customer.id))}
                className={MENU_ITEM}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{customer.name}</span>
                  <span className="mt-0.5 block text-xs font-medium text-muted">
                    {formatCurrency(customer.price_per_order)} / pedido
                    {customer.phone ? ` · ${customer.phone}` : ''}
                  </span>
                </span>
                <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />
              </button>
            ))}
          </div>
        )}
      </Dialog>

      <CreateCustomerModal
        visible={createCustomerVisible}
        onClose={() => setCreateCustomerVisible(false)}
        onCreated={handleCreatedCustomer}
        existing={customers.map((customer) => ({
          id: customer.id,
          name: customer.name,
          notas: customer.notas,
        }))}
        initialName={customerSearch.trim()}
      />

      {/* Redistribuir */}
      <Dialog
        visible={redistributeOrder != null}
        title="Redistribuir pedido"
        onClose={() => setRedistributeOrder(null)}
      >
        <p className="mb-3 text-[13px] leading-5 text-muted">
          Elige quién recogerá los {redistributeOrder?.quantity ?? 1} pomos del{' '}
          {formatDate(redistributeOrder?.order_date ?? selectedDate)}. Puedes asignarlo a un
          minorista o a un mayorista; el precio se ajustará al del cliente elegido.
        </p>
        <div className="relative mb-3">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
            <Icon name="search" size={17} />
          </span>
          <input
            value={redistributeSearch}
            onChange={(event) => setRedistributeSearch(event.target.value)}
            placeholder="Buscar por nombre o teléfono…"
            className={SEARCH_INPUT}
          />
        </div>
        {redistributeCustomers.length === 0 ? (
          <EmptyState
            icon="users"
            message={
              customers.length <= 1
                ? 'Registra otro cliente para redistribuir.'
                : 'No hay clientes con ese nombre.'
            }
          />
        ) : (
          <div className="flex flex-col gap-2">
            {redistributeCustomers.map((customer) => (
              <button
                key={customer.id}
                type="button"
                disabled={saving}
                onClick={() => void confirmRedistribute(customer)}
                className={MENU_ITEM}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{customer.name}</span>
                  <span className="mt-0.5 block text-xs font-medium text-muted">
                    {formatCurrency(customer.price_per_order)} / unidad ·{' '}
                    {customer.is_wholesale ? 'Mayorista' : 'Minorista'}
                    {customer.phone ? ` · ${customer.phone}` : ''}
                  </span>
                </span>
                <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />
              </button>
            ))}
          </div>
        )}
      </Dialog>

      {/* Menú de opciones */}
      <Dialog visible={menuVisible} title="Opciones" onClose={() => setMenuVisible(false)}>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              setMenuVisible(false);
              void registerHabitual();
            }}
            className={MENU_ITEM}
          >
            <Icon name="calendar" size={18} className="text-primary-dark" />
            Pedidos habituales del {formatDate(selectedDate)}
          </button>
          {role === 'master' ? (
            <button
              type="button"
              onClick={() => {
                setMenuVisible(false);
                openBulkCreate();
              }}
              className={MENU_ITEM}
            >
              <Icon name="users" size={18} className="text-primary-dark" />
              Pedido masivo
            </button>
          ) : null}
          {role === 'master' ? (
            <button
              type="button"
              onClick={() => {
                setMenuVisible(false);
                toggleSelection();
              }}
              className={MENU_ITEM}
            >
              <Icon name="check" size={18} className="text-primary-dark" />
              {selectionMode ? 'Salir de selección' : 'Seleccionar pedidos'}
            </button>
          ) : null}
        </div>
      </Dialog>

      {/* Pedido masivo */}
      <Dialog
        visible={bulkCreateVisible}
        title="Pedido masivo"
        onClose={() => setBulkCreateVisible(false)}
        footer={
          <>
            <button type="button" onClick={() => setBulkCreateVisible(false)} className={FOOTER_CANCEL}>
              Cancelar
            </button>
            <button type="button" onClick={() => void saveBulkCreate()} disabled={saving} className={FOOTER_SAVE}>
              Crear pedidos
            </button>
          </>
        }
      >
        <p className="mb-3 text-[13px] text-muted">
          Selecciona clientes y crea un pedido igual para todos.
        </p>
        <DateField label="Fecha" value={bulkDate} onChange={setBulkDate} />
        <Field
          label={`Cantidad de pomos (${ORDER_VOLUME_LITERS} L) por cliente *`}
          value={bulkQuantity}
          onChangeText={setBulkQuantity}
          type="numeric"
        />
        <div className="mb-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              const next: Record<string, boolean> = {};
              for (const customer of retailCustomers) next[String(customer.id)] = true;
              setBulkCustomerIds(next);
            }}
            className={CHIP_BTN}
          >
            Todos
          </button>
          <button type="button" onClick={() => setBulkCustomerIds({})} className={CHIP_BTN}>
            Ninguno
          </button>
        </div>
        <p className="mb-2 text-[13px] font-semibold text-muted">
          Clientes seleccionados: {bulkSelectedCustomers}
        </p>
        <div className="flex flex-col gap-2">
          {retailCustomers.map((customer) => {
            const active = Boolean(bulkCustomerIds[String(customer.id)]);
            return (
              <button
                key={customer.id}
                type="button"
                onClick={() => toggleBulkCustomer(String(customer.id))}
                className={`${MENU_ITEM} ${active ? 'border-primary bg-primary-light/60' : ''}`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${
                    active ? 'border-primary bg-primary text-white' : 'border-line bg-white text-transparent'
                  }`}
                >
                  <Icon name="check" size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{customer.name}</span>
                  <span className="mt-0.5 block text-xs font-medium text-muted">
                    {formatCurrency(customer.price_per_order)} / pedido
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </Dialog>

      {/* Edición masiva */}
      <Dialog
        visible={bulkEditVisible}
        title="Editar pedidos seleccionados"
        onClose={() => setBulkEditVisible(false)}
        footer={
          <>
            <button type="button" onClick={() => setBulkEditVisible(false)} className={FOOTER_CANCEL}>
              Cancelar
            </button>
            <button type="button" onClick={() => void saveBulkEdit()} disabled={saving} className={FOOTER_SAVE}>
              Aplicar cambios
            </button>
          </>
        }
      >
        <p className="mb-3 text-[13px] text-muted">
          Aplica cambios a {selectedOrderCount} pedidos. Deja un campo vacío para no cambiarlo.
        </p>
        <DateField
          label="Nueva fecha (opcional)"
          value={bulkEditDate || today}
          onChange={setBulkEditDate}
        />
        <p className="mb-3 text-xs text-muted">
          {bulkEditDate
            ? `Se cambiará la fecha a: ${formatDate(bulkEditDate)}`
            : 'Fecha: sin cambio.'}
        </p>
        <button
          type="button"
          onClick={() => setBulkEditDate('')}
          className={`${SECONDARY_BTN} mb-4 h-9`}
        >
          Dejar fecha sin cambiar
        </button>
        <Field
          label="Nueva cantidad de pomos (opcional)"
          value={bulkEditQuantity}
          onChangeText={setBulkEditQuantity}
          type="numeric"
          placeholder="Sin cambio"
        />
      </Dialog>

      {/* Mensajes de habituales */}
      <Dialog
        visible={messageModalVisible}
        title="Mensajes de habituales"
        onClose={() => setMessageModalVisible(false)}
        wide
      >
        <p className="mb-3 text-[13px] leading-5 text-muted">{habitualSummary}</p>
        <p className="mb-3 text-[13px] font-semibold text-muted">
          {currentHabitualMessage
            ? `Mensaje ${habitualMessageIndex + 1} de ${habitualMessages.length}`
            : 'Todos los mensajes revisados'}
        </p>
        <div className="flex flex-col gap-3">
          {habitualMessages.map((item, index) => (
            <div key={item.order_id} className="rounded-2xl border border-line/80 bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[15px] font-bold text-ink">{item.customer_name}</p>
                <Badge
                  tone={
                    item.status === 'opened'
                      ? 'primary'
                      : item.status === 'skipped'
                        ? 'neutral'
                        : 'amber'
                  }
                >
                  {habitualStatusLabel(item.status)}
                </Badge>
              </div>
              <p className="mt-1 text-[13px] text-muted">
                {item.quantity} pomos · {formatCurrency(item.total)} · {formatDate(item.order_date)}
              </p>
              {index === habitualMessageIndex ? (
                <>
                  <p className="mt-2 rounded-xl bg-app-bg px-3 py-2 text-[13px] leading-5 text-ink">
                    {buildOrderSmsMessage(
                      item.customer_name,
                      item.quantity,
                      item.total,
                      formatDate(item.order_date),
                    )}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => sendHabitualMessage(item, 'whatsapp')}
                      className={CARD_BTN}
                    >
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => sendHabitualMessage(item, 'sms')}
                      className={CARD_BTN}
                    >
                      SMS
                    </button>
                    <button
                      type="button"
                      onClick={() => advanceHabitualMessage('skipped')}
                      className={CARD_BTN}
                    >
                      Omitir
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          ))}
        </div>
        {habitualMessagesDone ? (
          <button
            type="button"
            onClick={() => setMessageModalVisible(false)}
            className={`${PRIMARY_BTN} mt-3 w-full justify-center`}
          >
            Cerrar
          </button>
        ) : null}
      </Dialog>
    </Screen>
  );
}
