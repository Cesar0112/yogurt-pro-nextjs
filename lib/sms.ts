/** Normaliza el teléfono a dígitos para las URLs de WhatsApp/SMS. */
function phoneDigits(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits;
}

/** Abre la app de mensajes con el número y el texto ya preparados. */
export function openSms(phone: string, body: string): void {
  const number = phoneDigits(phone);
  if (!number) throw new Error('El cliente no tiene un teléfono válido.');
  window.location.href = `sms:${number}?body=${encodeURIComponent(body)}`;
}

/** Abre WhatsApp con el chat y el texto ya escritos, sin enviarlo. */
export function openWhatsApp(phone: string, body: string): void {
  const number = phoneDigits(phone);
  if (!number) throw new Error('El cliente no tiene un teléfono válido.');
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(body)}`, '_blank', 'noopener');
}

/** Costo con $ delante y sin ceros decimales innecesarios: $123, $123,5 o $123,45. */
export function moneyWithSymbolPrefix(value: number): string {
  const amount = new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
  return `$${amount}`;
}

/** Texto inicial del mensaje de un pedido. */
export function buildOrderSmsMessage(
  customerName: string,
  quantity: number,
  total: number,
  date: string,
): string {
  const product = quantity === 1 ? 'pomo' : 'pomos';
  return `Hola ${customerName}, tienes reservado ${quantity} ${product} de yogur para el día ${date}, por un costo de ${moneyWithSymbolPrefix(total)}.`;
}

/** Texto cuando se elimina un pedido que todavía no había pasado. */
export function buildCancellationSmsMessage(customerName: string, date: string): string {
  return `Hola ${customerName}, su pedido para el día ${date} fue cancelado por falta de disponibilidad.`;
}
