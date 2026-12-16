/**
 * Avisos y confirmaciones propios de la app.
 * No usan los diálogos del navegador: DialogHost muestra un modal personalizado.
 */
export type DialogRequest =
  | { id: number; kind: 'alert'; title: string; message?: string }
  | {
      id: number;
      kind: 'confirm';
      title: string;
      message: string;
      resolve: (accepted: boolean) => void;
    };

let nextId = 1;
let requests: DialogRequest[] = [];
const listeners = new Set<() => void>();
const EMPTY: DialogRequest[] = [];

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeDialogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDialogRequests(): DialogRequest[] {
  return requests;
}

export function getServerDialogRequests(): DialogRequest[] {
  return EMPTY;
}

/** Cierra el diálogo actual. En confirmaciones, accepted indica si el usuario aceptó. */
export function settleDialog(id: number, accepted: boolean): void {
  const current = requests[0];
  if (!current || current.id !== id) return;
  requests = requests.slice(1);
  if (current.kind === 'confirm') current.resolve(accepted);
  emit();
}

/** Aviso de la app. Se cierra con el botón Entendido. */
export function notify(title: string, message?: string): void {
  if (typeof window === 'undefined') return;
  requests = [...requests, { id: nextId++, kind: 'alert', title, message }];
  emit();
}

/** Confirmación de la app. Devuelve true si el usuario acepta y false si cancela. */
export function confirmDialog(title: string, message: string): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    requests = [...requests, { id: nextId++, kind: 'confirm', title, message, resolve }];
    emit();
  });
}
