/** Formatea como moneda sin ceros decimales innecesarios: 123 $, 123,5 $. */
export function formatCurrency(value: number): string {
  const amount = new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
  return `${amount} $`;
}

/** Convierte una entrada de texto a número positivo, o null si no es válida. */
export function parsePositiveNumber(input: string): number | null {
  let normalized = input.trim().replace(/\s/g, '');
  if (!normalized) return null;

  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  } else if ((normalized.match(/\./g) ?? []).length > 1) {
    normalized = normalized.replace(/\./g, '');
  }

  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

/** Convierte un Date a YYYY-MM-DD usando la fecha local del dispositivo. */
export function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToDateInput(value: string, days: number): string {
  const date = parseDateInput(value);
  if (!date) return value;
  date.setDate(date.getDate() + days);
  return toDateInputValue(date);
}

/** Ventana móvil de fechas, empezando por el día local indicado. */
export function getRollingDates(count: number, from: Date = new Date()): string[] {
  const first = toDateInputValue(from);
  return Array.from({ length: Math.max(0, count) }, (_, index) =>
    addDaysToDateInput(first, index),
  );
}

/** Devuelve YYYYMMDD-HHmmss en hora local, para nombres de archivo. */
export function toFileTimeStamp(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${toDateInputValue(date).replace(/-/g, '')}-${hours}${minutes}${seconds}`;
}

/** Convierte YYYY-MM-DD a Date local, o null si no es válida. */
export function parseDateInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatDate(value: string): string {
  const date = parseDateInput(value) ?? new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}
