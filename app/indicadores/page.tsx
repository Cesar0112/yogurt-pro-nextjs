'use client';

import { useState } from 'react';

import { useDb } from '@/components/app-provider';
import { ClearValuesButton } from '@/components/clear-values-button';
import { Card, Row, Screen, SectionTitle } from '@/components/ui';
import { getDashboardSummary } from '@/lib/repository';

export default function IndicadoresPage() {
  const db = useDb();
  const [summary, setSummary] = useState(() => getDashboardSummary(db));

  const encargados =
    summary.dailyRetailGoal > 0
      ? `${summary.todayOrders} de ${summary.dailyRetailGoal} · faltan ${Math.max(0, summary.dailyRetailGoal - summary.todayOrders)}`
      : String(summary.todayOrders);

  return (
    <Screen>
      <SectionTitle>Indicadores</SectionTitle>
      <Card>
        <Row label="Clientes registrados" value={String(summary.customers)} />
        <Row label="Pedidos pendientes" value={String(summary.pendingOrders)} />
        <Row label="Pedidos entregados" value={String(summary.deliveredOrders)} />
        <Row label="Encargados hoy" value={encargados} />
        <Row label="Pendientes hoy" value={String(summary.todayPending)} />
        <Row label="Litros vendidos" value={`${summary.litersSold.toFixed(1)} L`} />
        <Row label="Litros producidos" value={`${summary.litersProduced.toFixed(1)} L`} />
        <ClearValuesButton
          section="Indicadores"
          onCleared={() => setSummary(getDashboardSummary(db))}
        />
      </Card>
    </Screen>
  );
}
