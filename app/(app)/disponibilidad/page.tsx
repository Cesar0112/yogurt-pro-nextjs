'use client';

import { useState } from 'react';

import { useDb } from '@/components/app-provider';
import { Button, Card, Screen, SectionTitle } from '@/components/ui';
import { getConfiguredAvailabilityDays, setAvailabilityDays } from '@/lib/availability';
import { getOrderedPomosByDate, publishRemainingAvailability } from '@/lib/availability-auto';
import { getDailyRetailGoal } from '@/lib/repository';
import type { AvailabilityDay } from '@/lib/availability-types';
import { formatDate, parseDateInput } from '@/lib/format';
import { WEEKDAY_OPTIONS, getWeekday } from '@/lib/weekdays';

const WEEKDAY_LABELS: Record<number, string> = Object.fromEntries(
  WEEKDAY_OPTIONS.map((day) => [day.value, day.label]),
);

export default function DisponibilidadPage() {
  const db = useDb();
  const [days, setDays] = useState<AvailabilityDay[]>(() =>
    getConfiguredAvailabilityDays(db)
      .map((day) => ({ ...day, enabled: true })),
  );
  const [orderedByDate] = useState<Map<string, number>>(() => getOrderedPomosByDate(db));
  const [goal] = useState(() => getDailyRetailGoal(db));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (date: string, patch: Partial<AvailabilityDay>) => {
    setDays((current) => current.map((day) => (day.date === date ? { ...day, ...patch } : day)));
  };

  const publish = async () => {
    setBusy(true);
    setStatus('');
    try {
      const nextDays = days.map((day) => ({
        ...day,
        enabled: day.enabled,
        capacity: Math.max(0, goal),
      }));
      setAvailabilityDays(db, nextDays);
      setDays(nextDays);
      await publishRemainingAvailability(db);
      setStatus(
        'Disponibilidad publicada. Cupo restante calculado con la meta diaria y los pedidos ya hechos.',
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo publicar');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <SectionTitle>Disponibilidad</SectionTitle>
      <Card>
        <p className="mb-2.5 text-[13px] leading-[19px] text-muted">
          Se publican 7 días (hoy + 6), seleccionados por defecto. La cantidad disponible no se
          edita: se calcula automáticamente con la meta diaria ({goal} pomos) menos los pedidos ya
          hechos. Al agregar o cancelar pedidos (maestro o secundario), la disponibilidad se
          actualiza automáticamente.
        </p>
        {days.map((day) => {
          const date = parseDateInput(day.date);
          const weekday = date ? WEEKDAY_LABELS[getWeekday(date)] : '';
          const ordered = orderedByDate.get(day.date) ?? 0;
          const remaining = Math.max(0, goal - ordered);
          return (
            <div
              key={day.date}
              className="flex items-center gap-2.5 border-b border-line py-2.5"
            >
              <div className="flex-1">
                <p className="text-sm font-semibold text-ink">
                  {weekday} {formatDate(day.date)}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Pedidos: {ordered} · Disponibles: {remaining}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={day.enabled}
                aria-label={`Habilitar ${day.date}`}
                onClick={() => update(day.date, { enabled: !day.enabled })}
                className={`relative h-6 w-11 rounded-full transition-colors ${day.enabled ? 'bg-primary' : 'bg-line'}`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${day.enabled ? 'left-[22px]' : 'left-0.5'}`}
                />
              </button>
            </div>
          );
        })}
        <Button
          title="Publicar disponibilidad"
          loading={busy}
          disabled={busy}
          onPress={() => void publish()}
        />
        {status ? <p className="mt-3 font-semibold text-primary-dark">{status}</p> : null}
      </Card>
    </Screen>
  );
}
