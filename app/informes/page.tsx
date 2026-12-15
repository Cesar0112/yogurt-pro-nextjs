'use client';

import { useState } from 'react';

import { useDb } from '@/components/app-provider';
import { DateField } from '@/components/date-field';
import { Button, Card, EmptyState, Row, Screen, SectionTitle } from '@/components/ui';
import { notify } from '@/lib/dialogs';
import { formatCurrency, formatDate, toDateInputValue } from '@/lib/format';
import { printHtml } from '@/lib/print';
import { getDailyReportData, type DailyReportData } from '@/lib/repository';

const STATUS_LABELS: Record<string, string> = {
  pendiente: 'Pendiente',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[char] ?? char;
  });

const buildHtml = (report: DailyReportData) => {
  const milkCost = report.milkLines.reduce(
    (sum, line) => sum + line.milk_liters * line.cost_per_liter,
    0,
  );
  const motherCost = report.motherLines.reduce(
    (sum, line) => sum + line.mother_liters * line.cost_per_liter,
    0,
  );
  const productionCost = milkCost + motherCost + report.otherCost;

  const orderRows = report.orders.length
    ? report.orders
        .map(
          (order) => `<tr>
            <td>${escapeHtml(order.customer_name ?? 'Cliente')}</td>
            <td>${order.quantity ?? 1}</td>
            <td>${STATUS_LABELS[order.status] ?? order.status}</td>
            <td class="right">${formatCurrency(order.total_price)}</td>
          </tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="empty">Sin pedidos este día</td></tr>';

  const batchRows = report.batches.length
    ? report.batches
        .map(
          (batch) => `<tr>
            <td>${escapeHtml(batch.id.slice(0, 8))}</td>
            <td>${batch.milk_liters} L</td>
            <td>${batch.mother_liters} L</td>
            <td class="right">${batch.liters_produced} L</td>
          </tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="empty">Sin producción este día</td></tr>';

  const supplierRows = [
    ...report.milkLines.map(
      (line) =>
        `<tr><td>Leche</td><td>${escapeHtml(line.supplier_id?.slice(0, 8) ?? '—')}</td><td>${line.milk_liters} L</td><td class="right">${formatCurrency(line.milk_liters * line.cost_per_liter)}</td></tr>`,
    ),
    ...report.motherLines.map(
      (line) =>
        `<tr><td>Madre</td><td>${escapeHtml(line.supplier_id?.slice(0, 8) ?? '—')}</td><td>${line.mother_liters} L</td><td class="right">${formatCurrency(line.mother_liters * line.cost_per_liter)}</td></tr>`,
    ),
  ].join('');

  const expenseRows = report.expenses.length
    ? report.expenses
        .map(
          (expense) => `<tr>
            <td>${escapeHtml(expense.concept)}</td>
            <td>${escapeHtml(expense.provider ?? '—')}</td>
            <td>${expense.quantity} ${escapeHtml(expense.unit)}</td>
            <td class="right">${formatCurrency(expense.total_price)}</td>
          </tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="empty">Sin otros gastos este día</td></tr>';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Informe ${escapeHtml(report.date)}</title>
<style>
  @page { margin: 18px; }
  body { font-family: Helvetica, Arial, sans-serif; color: #263238; font-size: 12px; }
  h1 { color: #2E7D32; margin-bottom: 2px; font-size: 22px; }
  h2 { color: #2E7D32; font-size: 15px; margin-top: 22px; margin-bottom: 6px; border-bottom: 1px solid #C8E6C9; padding-bottom: 4px; }
  .subtitle { color: #607D8B; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th { text-align: left; background: #E8F5E9; color: #1B5E20; padding: 6px; font-size: 11px; }
  td { border-bottom: 1px solid #ECEFF1; padding: 6px; }
  td.right { text-align: right; }
  .empty { color: #90A4AE; font-style: italic; }
  .summary { margin-top: 18px; padding: 12px; background: #F1F8E9; border-radius: 8px; }
  .summary div { display: flex; justify-content: space-between; padding: 2px 0; }
  .strong { font-weight: bold; color: #1B5E20; }
</style>
</head>
<body>
  <h1>Yogurt Pro</h1>
  <div class="subtitle">Informe diario del ${escapeHtml(formatDate(report.date))}</div>

  <h2>Resumen</h2>
  <div class="summary">
    <div><span>Ingresos por pedidos</span><span class="strong">${formatCurrency(report.revenue)}</span></div>
    <div><span>Litros vendidos</span><span>${report.litersSold.toFixed(1)} L</span></div>
    <div><span>Litros producidos</span><span>${report.litersProduced.toFixed(1)} L</span></div>
    <div><span>Diferencia producción - ventas</span><span>${(report.litersProduced - report.litersSold).toFixed(1)} L</span></div>
    <div><span>Coste de leche</span><span>${formatCurrency(milkCost)}</span></div>
    <div><span>Coste de madre</span><span>${formatCurrency(motherCost)}</span></div>
    <div><span>Otros gastos</span><span>${formatCurrency(report.otherCost)}</span></div>
    <div><span>Coste total</span><span>${formatCurrency(productionCost)}</span></div>
    <div><span>Margen bruto</span><span class="strong">${formatCurrency(report.revenue - productionCost)}</span></div>
  </div>

  <h2>Pedidos</h2>
  <table>
    <thead><tr><th>Cliente</th><th>Unidades</th><th>Estado</th><th class="right">Importe</th></tr></thead>
    <tbody>${orderRows}</tbody>
  </table>

  <h2>Producción</h2>
  <table>
    <thead><tr><th>Lote</th><th>Leche</th><th>Madre</th><th class="right">Producido</th></tr></thead>
    <tbody>${batchRows}</tbody>
  </table>

  ${supplierRows ? `<h2>Proveedores del día</h2><table><thead><tr><th>Tipo</th><th>Proveedor</th><th>Cantidad</th><th class="right">Coste</th></tr></thead><tbody>${supplierRows}</tbody></table>` : ''}

  <h2>Otros gastos</h2>
  <table>
    <thead><tr><th>Concepto</th><th>Proveedor</th><th>Cantidad</th><th class="right">Importe</th></tr></thead>
    <tbody>${expenseRows}</tbody>
  </table>
</body>
</html>`;
};

export default function InformesPage() {
  const db = useDb();
  const [date, setDate] = useState(() => toDateInputValue(new Date()));
  const [report, setReport] = useState<DailyReportData | null>(() =>
    getDailyReportData(db, toDateInputValue(new Date())),
  );
  const [generating, setGenerating] = useState(false);

  const changeDate = (value: string) => {
    setDate(value);
    try {
      setReport(value ? getDailyReportData(db, value) : null);
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo cargar el informe');
    }
  };

  const generatePdf = () => {
    if (!report) return;
    setGenerating(true);
    try {
      printHtml(buildHtml(report));
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo generar el PDF');
    } finally {
      setGenerating(false);
    }
  };

  const setRelativeDay = (days: number) => {
    const value = new Date();
    value.setDate(value.getDate() + days);
    changeDate(toDateInputValue(value));
  };

  return (
    <Screen>
      <SectionTitle>Informes diarios</SectionTitle>
      <Card>
        <p className="mb-3 leading-5 text-ink">
          Elige cualquier día, incluso anterior, para ver su resumen y generar un PDF compartible.
        </p>
        <DateField label="Fecha del informe" value={date} onChange={changeDate} />
        <div className="mb-2.5 grid grid-cols-2 gap-2">
          <Button title="Ayer" variant="secondary" onPress={() => setRelativeDay(-1)} />
          <Button title="Hoy" variant="secondary" onPress={() => setRelativeDay(0)} />
        </div>
        <Button title="Generar PDF" onPress={generatePdf} loading={generating} />
      </Card>

      {!report ? (
        <EmptyState message="Selecciona una fecha para ver el informe." />
      ) : (
        <Card>
          <SectionTitle>Resumen del {formatDate(report.date)}</SectionTitle>
          <Row label="Pedidos" value={String(report.orders.length)} />
          <Row label="Ingresos" value={formatCurrency(report.revenue)} />
          <Row label="Litros vendidos" value={`${report.litersSold.toFixed(1)} L`} />
          <Row label="Litros producidos" value={`${report.litersProduced.toFixed(1)} L`} />
          <Row
            label="Diferencia"
            value={`${(report.litersProduced - report.litersSold).toFixed(1)} L`}
          />
          <Row label="Otros gastos" value={formatCurrency(report.otherCost)} />
        </Card>
      )}
    </Screen>
  );
}
