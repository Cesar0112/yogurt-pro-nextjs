/** Quita acentos y espacios sobrantes para comparar nombres de clientes. */
export function normalizeCustomerName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export type CustomerNameIssue = 'needs-surname' | 'needs-notas' | null;

/** Motivo por el que no se puede guardar un cliente con ese nombre. */
export function checkCustomerNameIssue(
  existing: { id: string; name: string; notas?: string | null }[],
  name: string,
  notas: string | null | undefined,
  editingId?: string | null,
): CustomerNameIssue {
  const normalized = normalizeCustomerName(name);
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;

  const others = existing.filter((item) => item.id !== editingId);
  const exact = others.some((item) => normalizeCustomerName(item.name) === normalized);
  if (exact) return notas?.trim() ? null : 'needs-notas';

  const sharesFirstName = others.some(
    (item) => normalizeCustomerName(item.name).split(/\s+/)[0] === words[0],
  );
  return sharesFirstName && words.length < 2 ? 'needs-surname' : null;
}

export function customerNameIssueMessage(issue: Exclude<CustomerNameIssue, null>): string {
  return issue === 'needs-surname'
    ? 'Ya existe un cliente con ese nombre. Agrega un apellido para diferenciarlo.'
    : 'Ya existe un cliente con el mismo nombre. Escribe algo en Notas para diferenciarlo.';
}
