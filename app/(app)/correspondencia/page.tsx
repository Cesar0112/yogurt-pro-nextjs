'use client';

import { useDb } from '@/components/app-provider';
import { Card, Row, Screen, SectionTitle } from '@/components/ui';
import { getProductionOrderBalance } from '@/lib/repository';

export default function CorrespondenciaPage() {
  const db = useDb();
  const balance = getProductionOrderBalance(db);
  const difference = balance.difference;

  return (
    <Screen>
      <SectionTitle>Correspondencia pedidos vs producción</SectionTitle>
      <Card>
        <Row label="Litros vendidos" value={`${balance.soldLiters.toFixed(1)} L`} />
        <Row label="Litros producidos" value={`${balance.producedLiters.toFixed(1)} L`} />
        <Row
          label="Diferencia"
          value={
            difference >= 0
              ? `Sobrante ${difference.toFixed(1)} L`
              : `Faltante ${Math.abs(difference).toFixed(1)} L`
          }
        />
        <p className="mt-3 text-xs leading-[17px] text-muted">
          {difference >= 0
            ? 'La producción cubre los pedidos registrados.'
            : 'Producción insuficiente para los pedidos registrados.'}
        </p>
      </Card>
    </Screen>
  );
}
