/** Avisos y confirmaciones del navegador, equivalentes a Alert de la app nativa. */
export function notify(title: string, message?: string): void {
  if (typeof window === 'undefined') return;
  window.alert(message ? `${title}\n\n${message}` : title);
}

export function confirmDialog(title: string, message: string): boolean {
  if (typeof window === 'undefined') return false;
  return window.confirm(`${title}\n\n${message}`);
}
