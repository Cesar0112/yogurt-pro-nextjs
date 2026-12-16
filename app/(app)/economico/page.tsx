'use client';

import { useState } from 'react';

import { useDb } from '@/components/app-provider';
import { ClearValuesButton } from '@/components/clear-values-button';
import { Card, Row, Screen, SectionTitle } from '@/components/ui';
import { getDashboardSummary } from '@/lib/repository';
import { formatCurrency } from '@/lib/format';

export default function EconomicoPage() {
  const db = useDb();
  const [summary, setSummary] = useState(() => getDashboardSummary(db));

  return (
    <Screen>
      <SectionTitle>Económico</SectionTitle>
      <Card>
        <Row label="Ingresos por pedidos" value={formatCurrency(summary.revenue)} />
        <Row label="Coste de leche" value={formatCurrency(summary.milkCost)} />
        <Row label="Coste de madre" value={formatCurrency(summary.motherCost)} />
        <Row label="Otros gastos" value={formatCurrency(summary.otherCost)} />
        <Row label="Coste de producción" value={formatCurrency(summary.productionCost)} />
        <Row label="Margen bruto" value={formatCurrency(summary.margin)} />
        <ClearValuesButton
          section="Económico"
          onCleared={() => setSummary(getDashboardSummary(db))}
        />
      </Card>
    </Screen>
  );
}
