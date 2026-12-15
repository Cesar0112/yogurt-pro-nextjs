'use client';

import { useState } from 'react';

import { Button, Field } from '@/components/ui';
import { formatDate, parseDateInput, toDateInputValue } from '@/lib/format';

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

type DateFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/** Campo de fecha con calendario propio en JavaScript (igual que la app nativa). */
export function DateField({ label, value, onChange }: DateFieldProps) {
  const [visible, setVisible] = useState(false);
  const [viewDate, setViewDate] = useState(() => new Date());
  const [text, setText] = useState(value);
  const [error, setError] = useState('');

  const open = () => {
    const base = parseDateInput(value) ?? new Date();
    setViewDate(new Date(base.getFullYear(), base.getMonth(), 1));
    setText(value);
    setError('');
    setVisible(true);
  };

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...(Array(firstWeekday).fill(null) as null[]),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const shiftMonth = (delta: number) => setViewDate(new Date(year, month + delta, 1));

  const selectDay = (day: number) => {
    onChange(toDateInputValue(new Date(year, month, day)));
    setVisible(false);
  };

  const selectToday = () => {
    const today = new Date();
    onChange(toDateInputValue(today));
    setViewDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setVisible(false);
  };

  const applyText = () => {
    if (!parseDateInput(text)) {
      setError('Escribe la fecha con formato AAAA-MM-DD.');
      return;
    }
    onChange(text.trim());
    setVisible(false);
  };

  const monthLabel = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(
    viewDate,
  );

  return (
    <div className="mb-3">
      <p className="mb-1.5 text-[13px] font-semibold text-muted">{label}</p>
      <button
        type="button"
        onClick={open}
        aria-label={`${label}: ${value ? formatDate(value) : 'seleccionar fecha'}`}
        className="flex w-full items-center justify-between rounded-xl border border-line bg-[#FBFDFC] px-3.5 py-2.5 text-left text-[15px] transition-shadow outline-none hover:border-primary/40 focus:border-primary focus:ring-4 focus:ring-primary/10"
      >
        <span className={value ? 'text-ink' : 'text-muted'}>
          {value ? formatDate(value) : 'Seleccionar fecha'}
        </span>
        <span className="text-primary-dark">📅</span>
      </button>

      {visible ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-[17px] font-bold tracking-tight text-ink">{label}</p>
              <button
                type="button"
                onClick={() => setVisible(false)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-app-bg"
              >
                ✕
              </button>
            </div>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="h-9 w-9 rounded-xl bg-primary-light text-xl font-bold text-primary-dark hover:bg-primary hover:text-white"
              >
                ‹
              </button>
              <span className="text-[15px] font-bold text-ink capitalize">{monthLabel}</span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="h-9 w-9 rounded-xl bg-primary-light text-xl font-bold text-primary-dark hover:bg-primary hover:text-white"
              >
                ›
              </button>
            </div>
            <div className="mt-3 mb-1 grid grid-cols-7">
              {WEEKDAYS.map((day) => (
                <span key={day} className="text-center text-xs text-muted">
                  {day}
                </span>
              ))}
            </div>
            <div className="mb-3 grid grid-cols-7">
              {cells.map((day, index) => {
                if (day == null) return <span key={`blank-${index}`} />;
                const dateValue = toDateInputValue(new Date(year, month, day));
                const selected = dateValue === value;
                return (
                  <button
                    key={dateValue}
                    type="button"
                    onClick={() => selectDay(day)}
                    className={`aspect-square rounded-full text-sm ${
                      selected ? 'bg-primary font-bold text-white' : 'text-ink'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            <Field
              label="O escribir fecha (AAAA-MM-DD)"
              value={text}
              onChangeText={setText}
              placeholder="AAAA-MM-DD"
            />
            {error ? <p className="mb-2 text-sm text-danger">{error}</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <Button title="Hoy" variant="secondary" onPress={selectToday} />
              <Button title="Aplicar texto" variant="secondary" onPress={applyText} />
            </div>
            <Button title="Cerrar" onPress={() => setVisible(false)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
