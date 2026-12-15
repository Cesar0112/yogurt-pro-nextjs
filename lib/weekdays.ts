/** Días de la semana: 1 = lunes ... 7 = domingo. */

export const WEEKDAY_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mié' },
  { value: 4, label: 'Jue' },
  { value: 5, label: 'Vie' },
  { value: 6, label: 'Sáb' },
  { value: 7, label: 'Dom' },
];

const LABELS: Record<number, string> = Object.fromEntries(
  WEEKDAY_OPTIONS.map((day) => [day.value, day.label]),
);

/** Acepta JSON ([1,3]), texto "1,3", un número o un array. */
export function parseWeekdays(value: unknown): number[] {
  let raw: unknown = value;

  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return [];
    if (text.startsWith('[')) {
      try {
        raw = JSON.parse(text) as unknown;
      } catch {
        return [];
      }
    } else {
      raw = text.split(',');
    }
  }

  const values = Array.isArray(raw) ? raw : [raw];
  const days = values
    .map((item) => (typeof item === 'number' ? item : Number(item)))
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);
  return [...new Set(days)].sort((a, b) => a - b);
}

/** Etiquetas cortas para mostrar los días elegidos. */
export function formatWeekdays(days: number[]): string {
  return parseWeekdays(days)
    .map((day) => LABELS[day] ?? String(day))
    .join(', ');
}

/** Convierte getDay() de JS (0 = domingo) a 1 = lunes ... 7 = domingo. */
export function getWeekday(date: Date): number {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}
