'use client';

import { useMemo, useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import { CreateCustomerModal, type CreatedCustomer } from '@/components/create-customer-modal';
import { DateField } from '@/components/date-field';
import {
  Button,
  Card,
  CollapsibleCard,
  EmptyState,
  Field,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { confirmDialog, notify } from '@/lib/dialogs';
import {
  calculateOrderTotals,
  deleteOrder,
  distributeWholesaleOrders,
  getWholesaleDistributionStatus,
  listCustomers,
  listWholesaleOrders,
  updateOrder,
  type WholesaleDistributionStatus,
  type WholesaleOrderRow,
} from '@/lib/repository';
import type { Customer, OrderStatus } from '@/lib/types';
import { ORDER_VOLUME_LITERS } from '@/lib/constants';
import { publishOrdersOnChange } from '@/lib/auto-sync';
import { formatCurrency, formatDate, parseDateInput, parsePositiveNumber, toDateInputValue } from '@/lib/format';
import { buildCancellationSmsMessage, buildOrderSmsMessage, openSms, openWhatsApp } from '@/lib/sms';

type StatusFilter = 'todos' | OrderStatus;
type MessageStatus = 'pending' | 'opened' | 'skipped';
type MessageItem = {
  id: string;
  name: string;
  phone: string;
  quantity: number;
  total: number;
  date: string;
  status: MessageStatus;
};

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'entregado', label: 'Entregado' },
  { value: 'cancelado', label: 'Cancelado' },
];

const STATUS_CLASS: Record<OrderStatus, string> = {
  pendiente: 'bg-[#FFF3E0] text-warning',
  entregado: 'bg-primary-light text-primary-dark',
  cancelado: 'bg-[#FDEDEC] text-danger',
};

const MESSAGE_CLASS: Record<MessageStatus, string> = {
  pending: 'bg-[#FFF3E0] text-warning',
  opened: 'bg-primary-light text-primary-dark',
  skipped: 'bg-[#F4F6F8] text-muted',
};

export default function PedidosMayoristasPage() {
  const db = useDb();
  const { deviceId, role } = useApp();
  const [customers, setCustomers] = useState<Customer[]>(() => listCustomers(db));
  const [orders, setOrders] = useState<WholesaleOrderRow[]>(() => listWholesaleOrders(db));
  const [availability, setAvailability] = useState<WholesaleDistributionStatus>(() =>
    getWholesaleDistributionStatus(db, toDateInputValue(new Date())),
  );
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState(() => toDateInputValue(new Date()));
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [saving, setSaving] = useState(false);
  const [autoStatus, setAutoStatus] = useState('');

  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [date, setDate] = useState(toDateInputValue(new Date()));
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');

  const [adjustVisible, setAdjustVisible] = useState(false);
  const [adjustQuantities, setAdjustQuantities] = useState<Record<string, string>>({});
  const [createCustomerVisible, setCreateCustomerVisible] = useState(false);

  const [messageModalVisible, setMessageModalVisible] = useState(false);
  const [messageItems, setMessageItems] = useState<MessageItem[]>([]);
  const [messageIndex, setMessageIndex] = useState(0);

  const availablePomos = availability?.availablePomos ?? 0;

  const load = () => {
    const today = toDateInputValue(new Date());
    setCustomers(listCustomers(db));
    setOrders(listWholesaleOrders(db));
    setAvailability(getWholesaleDistributionStatus(db, today));
  };

  const publishChanges = async () => {
    const result = await publishOrdersOnChange(db, role, deviceId);
    setAutoStatus(result.message);
    if (!result.ok) notify('Sincronización', result.message);
    return result;
  };

  const wholesaleCustomers = useMemo(
    () => customers.filter((customer) => customer.is_wholesale),
    [customers],
  );

  const visibleOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return orders.filter((order) => {
      const matchesName = !term || (order.customer_name ?? '').toLowerCase().includes(term);
      const matchesDate = !dateFilter || order.order_date === dateFilter;
      const matchesStatus = statusFilter === 'todos' || order.status === statusFilter;
      return matchesName && matchesDate && matchesStatus;
    });
  }, [orders, search, dateFilter, statusFilter]);

  const clearFilters = () => {
    setSearch('');
    setDateFilter(toDateInputValue(new Date()));
    setStatusFilter('todos');
  };

  const runDistribution = async (quantities: Record<string, number>) => {
    setSaving(true);
    try {
      const today = toDateInputValue(new Date());
      const result = distributeWholesaleOrders(db, today, quantities, deviceId);
      load();
      const sync = await publishChanges();
      notify(
        'Distribución guardada',
        `Creados: ${result.created}. Actualizados: ${result.updated}. Eliminados: ${result.removed}.\n\n${sync.message}`,
      );
      return true;
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo distribuir');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const distribute = async () => {
    const today = toDateInputValue(new Date());
    if (!parseDateInput(today)) return;
    if (wholesaleCustomers.length === 0) {
      notify('Sin mayoristas', 'Registra clientes mayoristas para poder distribuir.');
      return;
    }
    const quantities = Object.fromEntries(
      wholesaleCustomers.map((customer) => [customer.id, customer.habitual_quantity || 1]),
    );
    const planned = Object.values(quantities).reduce((sum, value) => sum + value, 0);
    if (availability && planned > availability.availablePomos) {
      setAdjustQuantities(
        Object.fromEntries(
          wholesaleCustomers.map((customer) => [customer.id, String(quantities[customer.id])]),
        ),
      );
      setAdjustVisible(true);
      return;
    }
    await runDistribution(quantities);
  };

  const parseAdjustQuantity = (value: string) => {
    const parsed = Number(value.trim());
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  };

  const adjustValues = wholesaleCustomers.map((customer) => ({
    customer,
    value: parseAdjustQuantity(adjustQuantities[customer.id] ?? ''),
  }));
  const adjustTotal = adjustValues.reduce((sum, item) => sum + (item.value ?? 0), 0);
  const adjustInvalid = adjustValues.some((item) => item.value == null);
  const adjustValid = !adjustInvalid && adjustTotal <= availablePomos;

  const acceptAdjustment = async () => {
    const quantities: Record<string, number> = {};
    for (const item of adjustValues) {
      if (item.value == null) {
        notify('Cantidad inválida', `Revisa la cantidad de ${item.customer.name}.`);
        return;
      }
      quantities[item.customer.id] = item.value;
    }
    if (adjustTotal > availablePomos) {
      notify('Sin disponibilidad', `Aún excedes por ${adjustTotal - availablePomos} pomos.`);
      return;
    }
    const saved = await runDistribution(quantities);
    if (saved) setAdjustVisible(false);
  };

  const sendWith = (
    sender: (phone: string, body: string) => void,
    channel: string,
    phone: string,
    message: string,
    onOpened?: () => void,
  ) => {
    if (!phone.trim()) {
      notify('Sin teléfono', 'Este cliente no tiene teléfono registrado.');
      return;
    }
    try {
      sender(phone, message);
      onOpened?.();
    } catch (error) {
      notify(
        `No se pudo abrir ${channel}`,
        error instanceof Error ? error.message : 'Revisa que la app esté instalada.',
      );
    }
  };

  const changeStatus = async (order: WholesaleOrderRow, nextStatus: OrderStatus) => {
    try {
      updateOrder(db, order.id, { status: nextStatus }, deviceId);
      load();
      await publishChanges();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo actualizar');
    }
  };

  const remove = async (order: WholesaleOrderRow) => {
    const parsedDate = parseDateInput(order.order_date);
    const isNotPast = !parsedDate || toDateInputValue(parsedDate) >= toDateInputValue(new Date());
    if (!(await confirmDialog('Eliminar pedido', '¿Eliminar este pedido mayorista?'))) return;
    try {
      deleteOrder(db, order.id, deviceId);
      load();
      void publishChanges();
      if (isNotPast && order.phone?.trim()) {
        const message = buildCancellationSmsMessage(
          order.customer_name ?? 'cliente',
          formatDate(order.order_date),
        );
        if (await confirmDialog('Pedido eliminado', '¿Enviar el mensaje de cancelación por WhatsApp?')) {
          sendWith(openWhatsApp, 'WhatsApp', order.phone ?? '', message);
        }
      }
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo eliminar');
    }
  };

  const openEdit = (order: WholesaleOrderRow) => {
    setEditingId(order.id);
    setCustomerId(order.customer_id);
    setDate(order.order_date);
    setQuantity(String(order.quantity ?? 1));
    setPrice(String(order.unit_price));
    setNotes(order.notes ?? '');
    setModalVisible(true);
  };

  const selectCustomer = (id: string, customerPrice?: number) => {
    setCustomerId(id);
    const customer = customers.find((item) => String(item.id) === id);
    setPrice(String(customerPrice ?? customer?.price_per_order ?? ''));
  };

  const handleCreatedCustomer = (customer: CreatedCustomer) => {
    load();
    if (adjustVisible) {
      setAdjustQuantities((current) => ({
        ...current,
        [customer.id]: String(customer.habitual_quantity || 1),
      }));
    }
    if (modalVisible) selectCustomer(customer.id, customer.price_per_order);
  };

  const save = () => {
    const parsedQuantity = Number(quantity.trim());
    const parsedPrice = parsePositiveNumber(price);
    if (!customerId) {
      notify('Falta el cliente', 'Selecciona un cliente mayorista.');
      return;
    }
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      notify('Cantidad inválida', 'Introduce un número entero de pomos (mínimo 1).');
      return;
    }
    if (parsedPrice == null || !parseDateInput(date)) {
      notify('Datos inválidos', 'Revisa la fecha y el precio del pedido.');
      return;
    }
    if (!editingId) return;

    const editingOrder = orders.find((order) => order.id === editingId);
    const current = getWholesaleDistributionStatus(db, date);
    const counted = editingOrder?.order_date === date ? editingOrder.quantity ?? 0 : 0;
    const others = current.wholesalePomos - counted;
    if (others + parsedQuantity > current.availablePomos) {
      notify(
        'Sin disponibilidad',
        `Ese cambio excede la disponibilidad. El máximo sería ${Math.max(0, current.availablePomos - others)} pomos.`,
      );
      return;
    }

    const totals = calculateOrderTotals(parsedQuantity, parsedPrice);
    setSaving(true);
    try {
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
          notes: notes.trim() || null,
        },
        deviceId,
      );
      setModalVisible(false);
      load();
      void publishChanges();
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  const openMessages = () => {
    const today = toDateInputValue(new Date());
    const items: MessageItem[] = orders
      .filter(
        (order) =>
          order.order_date === today && order.sends_sms === 1 && Boolean(order.phone?.trim()),
      )
      .map((order) => ({
        id: order.id,
        name: order.customer_name ?? 'Cliente',
        phone: order.phone ?? '',
        quantity: order.quantity ?? 1,
        total: order.total_price,
        date: order.order_date,
        status: 'pending',
      }));
    if (items.length === 0) {
      notify(
        'Sin mensajes',
        'Ningún pedido mayorista de hoy tiene un cliente con mensaje habilitado y teléfono.',
      );
      return;
    }
    setMessageItems(items);
    setMessageIndex(0);
    setMessageModalVisible(true);
  };

  const advanceMessage = (nextStatus: MessageStatus) => {
    setMessageItems((items) =>
      items.map((item, index) => (index === messageIndex ? { ...item, status: nextStatus } : item)),
    );
    setMessageIndex((index) => Math.min(index + 1, messageItems.length));
  };

  const sendQueuedMessage = (
    item: MessageItem,
    sender: (phone: string, body: string) => void,
    channel: string,
  ) => {
    const message = buildOrderSmsMessage(item.name, item.quantity, item.total, formatDate(item.date));
    sendWith(sender, channel, item.phone, message, () => advanceMessage('opened'));
  };

  const assignedPomos = availability?.wholesalePomos ?? 0;
  const exceeds = assignedPomos > availablePomos;
  const difference = Math.max(0, assignedPomos - availablePomos);
  const currentMessage = messageItems[messageIndex];
  const messagesDone = messageItems.length > 0 && messageIndex >= messageItems.length;
  const statusLabel = (value: MessageStatus) =>
    value === 'opened' ? 'Mensaje abierto' : value === 'skipped' ? 'Omitido' : 'Pendiente';

  return (
    <Screen>
      <div className="mb-1 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void distribute()}
          disabled={saving}
          className="rounded-[10px] bg-primary px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {saving ? 'Distribuyendo…' : 'Distribuir'}
        </button>
        <button
          type="button"
          onClick={openMessages}
          className="rounded-[10px] bg-primary-light px-4 py-2.5 text-sm font-bold text-primary-dark"
        >
          Enviar mensajes
        </button>
        <button
          type="button"
          onClick={() => setCreateCustomerVisible(true)}
          className="rounded-[10px] bg-primary-light px-4 py-2.5 text-sm font-bold text-primary-dark"
        >
          Nuevo mayorista
        </button>
      </div>
      {autoStatus ? <p className="mt-2 text-xs leading-[17px] text-muted">{autoStatus}</p> : null}

      <CollapsibleCard title="Criterios de búsqueda" defaultExpanded={false}>
        <Field
          label="Buscar por nombre del cliente"
          value={search}
          onChangeText={setSearch}
          placeholder="Escribe para filtrar..."
        />
        <DateField label="Fecha" value={dateFilter} onChange={setDateFilter} />
        <p className="mb-1.5 text-[13px] font-semibold text-muted">Estado</p>
        <div className="flex flex-wrap gap-2">
          {STATUS_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setStatusFilter(option.value)}
              className={`rounded-2xl border px-3 py-1.5 text-xs ${
                statusFilter === option.value
                  ? 'border-primary bg-primary-light font-bold text-primary-dark'
                  : 'border-line text-muted'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-muted">
            {visibleOrders.length} de {orders.length} pedidos mayoristas
          </span>
          <button type="button" onClick={clearFilters} className="text-xs font-bold text-primary-dark">
            Limpiar filtros
          </button>
        </div>
      </CollapsibleCard>

      <div
        className={`mb-3 rounded-xl p-3.5 ${exceeds ? 'bg-[#FDEDEC] text-danger' : 'bg-primary-light text-primary-dark'}`}
      >
        <p className="mb-1 font-extrabold">Seguimiento de disponibilidad</p>
        <p className="text-[13px] leading-[18px]">
          Los pedidos mayoristas son {assignedPomos} de {availablePomos}.{' '}
          {exceeds
            ? `No cumplen: exceden por ${difference} pomos.`
            : 'Cumplen con la disponibilidad.'}
        </p>
      </div>

      {visibleOrders.length === 0 ? (
        <EmptyState
          message={
            orders.length === 0
              ? 'Todavía no hay pedidos mayoristas. Usa Distribuir para crearlos.'
              : 'No hay pedidos que coincidan con los filtros.'
          }
        />
      ) : (
        visibleOrders.map((order) => (
          <Card key={order.id}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-base font-bold text-ink">
                {order.customer_name ?? `Cliente #${order.customer_id}`}
              </p>
              <span className={`rounded-[10px] px-2 py-0.5 text-[10px] font-extrabold ${STATUS_CLASS[order.status]}`}>
                {order.status.toUpperCase()}
              </span>
            </div>
            <p className="mt-1 text-[13px] text-muted">
              {formatDate(order.order_date)} · {order.quantity ?? 1} × {ORDER_VOLUME_LITERS} L ={' '}
              {order.volume_liters.toFixed(1)} L
            </p>
            <p className="mt-2 text-lg font-extrabold text-primary-dark">
              {formatCurrency(order.total_price)}
            </p>
            <p className="mt-1 text-[13px] text-muted">
              {order.quantity ?? 1} × {formatCurrency(order.unit_price)} / unidad
            </p>
            {order.notes ? <p className="mt-1.5 text-[13px] text-muted">{order.notes}</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {order.status !== 'entregado' && (
                <button
                  type="button"
                  onClick={() => void changeStatus(order, 'entregado')}
                  className="rounded-lg bg-primary-light px-3 py-2 text-xs font-semibold text-primary-dark"
                >
                  Marcar entregado
                </button>
              )}
              {order.status !== 'cancelado' && (
                <button
                  type="button"
                  onClick={() => void changeStatus(order, 'cancelado')}
                  className="rounded-lg bg-primary-light px-3 py-2 text-xs font-semibold text-primary-dark"
                >
                  Cancelar
                </button>
              )}
              <button
                type="button"
                onClick={() => openEdit(order)}
                className="rounded-lg bg-primary-light px-3 py-2 text-xs font-semibold text-primary-dark"
              >
                Editar
              </button>
              <button
                type="button"
                onClick={() => void remove(order)}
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
            <SectionTitle>Editar pedido mayorista</SectionTitle>
            <DateField label="Fecha del pedido" value={date} onChange={setDate} />
            <Field
              label="Cantidad de pomos de 1,5 L *"
              value={quantity}
              onChangeText={setQuantity}
              type="numeric"
            />
            <Field
              label="Precio por pomo (1,5 L) *"
              value={price}
              onChangeText={setPrice}
              type="decimal-pad"
            />
            <Field label="Notas" value={notes} onChangeText={setNotes} multiline />
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-semibold text-muted">Cliente mayorista</p>
              <button
                type="button"
                onClick={() => setCreateCustomerVisible(true)}
                className="text-[13px] font-bold text-primary-dark"
              >
                + Crear mayorista
              </button>
            </div>
            {wholesaleCustomers.length === 0 ? (
              <p className="mt-1 mb-3 text-muted">Primero crea un cliente mayorista.</p>
            ) : (
              wholesaleCustomers.map((customer) => (
                <button
                  key={customer.id}
                  type="button"
                  onClick={() => selectCustomer(String(customer.id))}
                  className={`mb-2 block w-full rounded-lg border p-2.5 text-left ${
                    customerId === String(customer.id)
                      ? 'border-primary bg-primary-light font-bold text-primary-dark'
                      : 'border-line text-ink'
                  }`}
                >
                  {customer.name} — {formatCurrency(customer.price_per_order)} / pomo
                </button>
              ))
            )}
            <Button title="Guardar pedido" onPress={save} loading={saving} />
            <Button title="Cancelar" variant="secondary" onPress={() => setModalVisible(false)} />
          </Screen>
        </div>
      ) : null}

      {adjustVisible ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-app-bg">
          <Screen>
            <Button title="← Volver" variant="secondary" onPress={() => setAdjustVisible(false)} />
            <SectionTitle>Ajustar distribución</SectionTitle>
            <p className="mb-2 text-xs leading-[17px] text-muted">
              La cantidad habitual de los mayoristas excede la disponibilidad. Quita pomos de los
              clientes que quieras hasta que la distribución sea válida.
            </p>
            <div
              className={`mb-3 rounded-xl p-3.5 text-[13px] leading-[18px] ${adjustValid ? 'bg-primary-light text-primary-dark' : 'bg-[#FDEDEC] font-extrabold text-danger'}`}
            >
              Los pedidos mayoristas son {adjustTotal} de {availablePomos}.{' '}
              {adjustInvalid
                ? 'Revisa las cantidades.'
                : adjustTotal > availablePomos
                  ? `Exceden por ${adjustTotal - availablePomos} pomos.`
                  : 'Cumplen con la disponibilidad.'}
            </div>
            {wholesaleCustomers.map((customer) => (
              <Field
                key={customer.id}
                label={`${customer.name} · pomos (0 para excluir)`}
                value={adjustQuantities[customer.id] ?? ''}
                onChangeText={(value) =>
                  setAdjustQuantities((current) => ({ ...current, [customer.id]: value }))
                }
                type="numeric"
              />
            ))}
            <Button
              title="Crear cliente mayorista"
              variant="secondary"
              onPress={() => setCreateCustomerVisible(true)}
            />
            <Button
              title="Aceptar"
              disabled={!adjustValid || saving}
              onPress={() => void acceptAdjustment()}
              loading={saving}
            />
            <Button title="Cancelar" variant="secondary" onPress={() => setAdjustVisible(false)} />
          </Screen>
        </div>
      ) : null}

      <CreateCustomerModal
        visible={createCustomerVisible}
        onClose={() => setCreateCustomerVisible(false)}
        onCreated={handleCreatedCustomer}
        existing={customers}
        fixedWholesale
      />

      {messageModalVisible ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-app-bg">
          <Screen>
            <Button
              title="← Volver"
              variant="secondary"
              onPress={() => setMessageModalVisible(false)}
            />
            <SectionTitle>Mensajes de mayoristas</SectionTitle>
            <p className="mb-1.5 text-[13px] font-semibold text-muted">
              {currentMessage
                ? `Mensaje ${messageIndex + 1} de ${messageItems.length}`
                : 'Todos los mensajes revisados'}
            </p>
            {messageItems.map((item, index) => (
              <Card key={item.id}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-base font-bold text-ink">{item.name}</p>
                  <span className={`rounded-[10px] px-2 py-0.5 text-[10px] font-extrabold ${MESSAGE_CLASS[item.status]}`}>
                    {statusLabel(item.status)}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-muted">
                  {item.quantity} pomos · {formatCurrency(item.total)} · {formatDate(item.date)}
                </p>
                {index === messageIndex ? (
                  <>
                    <p className="mt-2.5 mb-3 font-bold text-primary-dark">
                      {buildOrderSmsMessage(
                        item.name,
                        item.quantity,
                        item.total,
                        formatDate(item.date),
                      )}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => sendQueuedMessage(item, openWhatsApp, 'WhatsApp')}
                        className="rounded-lg bg-primary-light px-3 py-2 text-xs font-semibold text-primary-dark"
                      >
                        WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => sendQueuedMessage(item, openSms, 'el SMS')}
                        className="rounded-lg bg-primary-light px-3 py-2 text-xs font-semibold text-primary-dark"
                      >
                        SMS
                      </button>
                      <button
                        type="button"
                        onClick={() => advanceMessage('skipped')}
                        className="rounded-lg bg-primary-light px-3 py-2 text-xs font-semibold text-primary-dark"
                      >
                        Omitir
                      </button>
                    </div>
                  </>
                ) : null}
              </Card>
            ))}
            {messagesDone ? (
              <Button title="Cerrar" onPress={() => setMessageModalVisible(false)} />
            ) : null}
          </Screen>
        </div>
      ) : null}
    </Screen>
  );
}
