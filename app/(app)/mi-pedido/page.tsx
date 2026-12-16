'use client';

import { useEffect, useState } from 'react';

import { useApp, useDb } from '@/components/app-provider';
import { Button, Card, EmptyState, Field, Screen, SectionTitle } from '@/components/ui';
import { confirmDialog, notify } from '@/lib/dialogs';
import { calculateOrderTotals } from '@/lib/repository';
import { getAvailabilityDays } from '@/lib/availability';
import { getClientProfile, type ClientProfile } from '@/lib/client-profile';
import type { AvailabilityDay } from '@/lib/availability-types';
import {
  downloadAvailability,
  getGithubConfig,
  isGithubConfigured,
  publishAvailability,
  publishClientOrder,
} from '@/lib/github-sync';
import { formatDate, parseDateInput, toDateInputValue } from '@/lib/format';
import { moneyWithSymbolPrefix } from '@/lib/sms';
import { WEEKDAY_OPTIONS, getWeekday } from '@/lib/weekdays';
import type { AppDb } from '@/lib/store';

const WEEKDAY_LABELS: Record<number, string> = Object.fromEntries(
  WEEKDAY_OPTIONS.map((day) => [day.value, day.label]),
);

function firstCustomerRow(db: AppDb): Record<string, unknown> | null {
  const rows = db
    .activeRows('customers')
    .slice()
    .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')));
  return (rows[0] as Record<string, unknown>) ?? null;
}

export default function MiPedidoPage() {
  const db = useDb();
  const { role } = useApp();
  const preview = role !== 'client';
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [days, setDays] = useState<AvailabilityDay[]>([]);
  const [myOrdersByDate, setMyOrdersByDate] = useState<Map<string, number>>(new Map());
  const [selectedDate, setSelectedDate] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const storedProfile = getClientProfile(db);
      const config = getGithubConfig(db);
      let activeProfile = storedProfile;
      if (!activeProfile && preview) {
        const first = firstCustomerRow(db);
        if (first) {
          activeProfile = {
            customerId: String(first.id ?? ''),
            name: String(first.name ?? ''),
            phone: typeof first.phone === 'string' ? first.phone : null,
            unitPrice: Number(first.price_per_order) || 0,
            habitualQuantity: Math.max(1, Math.floor(Number(first.habitual_quantity) || 1)),
            customer: first,
          };
        }
      }
      if (cancelled) return;
      setProfile(activeProfile);

      let availability: AvailabilityDay[] = [];
      if (isGithubConfigured(config)) {
        try {
          availability = (await downloadAvailability(config)).days;
        } catch {
          availability = getAvailabilityDays(db);
        }
      } else {
        availability = getAvailabilityDays(db);
      }
      if (cancelled) return;

      const mine = new Map<string, number>();
      if (activeProfile?.customerId) {
        for (const day of availability) {
          const qty = day.ordersByCustomer?.[activeProfile.customerId];
          if (typeof qty === 'number' && qty > 0) mine.set(day.date, qty);
        }
      }

      const today = toDateInputValue(new Date());
      const upcoming = availability.filter((day) => day.date >= today);
      const shown = upcoming.length ? upcoming : availability;
      setDays(shown);
      setMyOrdersByDate(mine);
      setSelectedDate((current) => {
        const selectable = (date: string) => {
          const day = shown.find((d) => d.date === date);
          return Boolean(day && day.enabled && day.capacity > 0 && !mine.has(date));
        };
        if (selectable(current)) return current;
        return shown.find((d) => d.enabled && d.capacity > 0 && !mine.has(d.date))?.date ?? '';
      });
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [db, preview]);

  const selectedDay = days.find((day) => day.date === selectedDate);
  const habitual = profile?.habitualQuantity ?? 1;
  const capacity = selectedDay?.capacity ?? 0;
  const availableForDay = Boolean(selectedDay?.enabled) && capacity > 0;
  const maxQuantity = capacity > 0 ? Math.min(habitual, capacity) : habitual;
  const safeQuantity = maxQuantity > 0 ? maxQuantity : habitual;
  const unitPrice = profile?.unitPrice ?? 0;
  const totals = calculateOrderTotals(safeQuantity, unitPrice);

  const send = async () => {
    if (!profile) return;
    setBusy(true);
    setStatus('');
    try {
      const config = getGithubConfig(db);
      if (!isGithubConfigured(config)) {
        throw new Error('Configura la URL del repo, el usuario y el token en Configuración.');
      }
      const now = new Date().toISOString();
      const order = {
        id: db.newId(),
        customer_id: profile.customerId,
        order_date: selectedDate,
        status: 'pendiente',
        volume_liters: totals.volumeLiters,
        quantity: safeQuantity,
        unit_price: unitPrice,
        total_price: totals.totalPrice,
        notes: preview ? 'Pedido de prueba desde la vista cliente' : 'Pedido desde la app cliente',
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };
      const result = await publishClientOrder(config, profile.name, profile.customer, order);

      let availabilityMessage = '';
      try {
        const current = await downloadAvailability(config);
        const nextDays = current.days.map((day) => {
          if (day.date !== selectedDate) return day;
          const ordersByCustomer = { ...(day.ordersByCustomer ?? {}) };
          ordersByCustomer[profile.customerId] =
            (ordersByCustomer[profile.customerId] ?? 0) + safeQuantity;
          return {
            ...day,
            capacity: Math.max(0, day.capacity - safeQuantity),
            ordersByCustomer,
          };
        });
        await publishAvailability(config, nextDays);
        setDays(nextDays);
        const mine = new Map<string, number>();
        for (const day of nextDays) {
          const qty = day.ordersByCustomer?.[profile.customerId];
          if (typeof qty === 'number' && qty > 0) mine.set(day.date, qty);
        }
        setMyOrdersByDate(mine);
        availabilityMessage = ' Disponibilidad actualizada.';
      } catch (error) {
        availabilityMessage = ` Pedido enviado, pero no se pudo actualizar disponibilidad: ${error instanceof Error ? error.message : 'error desconocido'}.`;
      }

      setSelectedDate('');
      setStatus(`Pedido enviado: ${result.path}.${availabilityMessage}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo enviar el pedido');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!profile) {
      notify('Falta la identificación', 'Configura tu cliente en Configuración.');
      return;
    }
    if (!selectedDate || !availableForDay) {
      notify('Sin disponibilidad', 'Selecciona un día con disponibilidad.');
      return;
    }
    const existingQty = myOrdersByDate.get(selectedDate);
    if (existingQty != null) {
      notify(
        'Pedido existente',
        `Ya tienes un pedido para este día (${existingQty} pomos). No puedes registrar otro.`,
      );
      return;
    }
    if (preview) {
      if (
        await confirmDialog(
          'Vista de prueba',
          'Como maestro, este pedido se publicará en tu repositorio como si viniera de un cliente. ¿Continuar?',
        )
      ) {
        void send();
      }
      return;
    }
    void send();
  };

  if (!loaded) {
    return (
      <Screen>
        <p className="text-muted">Cargando disponibilidad…</p>
      </Screen>
    );
  }

  return (
    <Screen>
      {preview ? (
        <Card>
          <p className="text-[13px] leading-[19px] font-semibold text-warning">
            Estás viendo la pantalla tal como la ve un Cliente. Es una prueba del maestro.
          </p>
        </Card>
      ) : null}

      <SectionTitle>Hacer mi pedido</SectionTitle>
      <Card>
        {!profile ? (
          <EmptyState message="Aún no elegiste tu cliente. Ve a Configuración." />
        ) : (
          <>
            <p className="mt-2 mb-1.5 text-[13px] font-semibold text-muted">Cliente</p>
            <p className="text-xl font-extrabold text-ink">{profile.name}</p>
            <p className="mt-1 text-xs text-muted">
              Precio por pedido: {moneyWithSymbolPrefix(unitPrice)} · Pedido habitual: {habitual}{' '}
              pomos
            </p>

            <p className="mt-2 mb-1.5 text-[13px] font-semibold text-muted">Días disponibles</p>
            {days.length === 0 ? (
              <EmptyState message="No hay días disponibles todavía." />
            ) : (
              <div className="mb-2 flex flex-wrap gap-2">
                {days.map((day) => {
                  const date = parseDateInput(day.date);
                  const weekday = date ? WEEKDAY_LABELS[getWeekday(date)] : '';
                  const active = day.date === selectedDate;
                  const myQty = myOrdersByDate.get(day.date);
                  const alreadyOrdered = myQty != null;
                  const dayAvailable = day.enabled && day.capacity > 0 && !alreadyOrdered;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      disabled={!dayAvailable}
                      onClick={() => dayAvailable && setSelectedDate(day.date)}
                      className={`min-w-[56px] items-center rounded-[10px] border px-2.5 py-2 text-center ${
                        active
                          ? 'border-primary bg-primary-light text-primary-dark'
                          : alreadyOrdered
                            ? 'border-primary-dark bg-[#F0FAF6] text-primary-dark'
                            : dayAvailable
                              ? 'border-line bg-white text-ink'
                              : 'border-line bg-app-bg text-muted opacity-65'
                      }`}
                    >
                      <span className="block text-xs font-bold">{weekday}</span>
                      <span className="mt-0.5 block text-base font-extrabold">
                        {day.date.slice(8)}
                      </span>
                      <span className="mt-1 block text-[10px] font-semibold">
                        {alreadyOrdered
                          ? `Pedido: ${myQty}`
                          : day.enabled && day.capacity > 0
                            ? `Faltan ${day.capacity}`
                            : 'Sin cupo'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <Field
              label="Cantidad de pomos"
              value={String(safeQuantity)}
              onChangeText={() => {}}
              editable={false}
              placeholder="1"
            />
            <p className="mt-1 text-xs text-muted">
              La cantidad la define la disponibilidad del día y tu pedido habitual (máx.{' '}
              {maxQuantity}).
            </p>

            <div className="my-2.5 flex items-center justify-between border-y border-line py-3">
              <span className="text-sm text-muted">Total del pedido</span>
              <span className="text-xl font-extrabold text-primary-dark">
                {moneyWithSymbolPrefix(totals.totalPrice)}
              </span>
            </div>

            <Button
              title="Enviar pedido"
              loading={busy}
              disabled={busy || !selectedDate || !availableForDay}
              onPress={() => void submit()}
            />
            {status ? <p className="mt-3 font-semibold text-primary-dark">{status}</p> : null}
            {selectedDay ? (
              <p className="mt-1 text-xs text-muted">
                {formatDate(selectedDate)}
                {myOrdersByDate.has(selectedDay.date)
                  ? ` · Ya tienes pedido: ${myOrdersByDate.get(selectedDay.date)} pomos`
                  : availableForDay
                    ? ` · Disponibles: ${selectedDay.capacity} pomos`
                    : ' · Sin disponibilidad'}
              </p>
            ) : null}

            {Array.from(myOrdersByDate.entries()).length > 0 ? (
              <div className="mt-3.5 border-t border-line pt-2.5">
                <p className="mb-1.5 font-bold text-ink">Tus pedidos</p>
                {Array.from(myOrdersByDate.entries())
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([date, qty]) => (
                    <p key={date} className="mb-0.5 text-[13px] text-muted">
                      {formatDate(date)}: {qty} pomos
                    </p>
                  ))}
                <p className="mt-1 text-xs text-muted">
                  Si el maestro modifica tu pedido, verás el cambio al volver a entrar.
                </p>
              </div>
            ) : null}
          </>
        )}
      </Card>
    </Screen>
  );
}
