'use client';

import { useState } from 'react';

import { Button } from '@/components/ui';
import { useApp, useDb } from '@/components/app-provider';
import { confirmDialog, notify } from '@/lib/dialogs';
import { clearBusinessMovements } from '@/lib/repository';

/** Botón común de Indicadores y Económico: exige confirmación antes de borrar. */
export function ClearValuesButton({
  section,
  onCleared,
}: {
  section: 'Indicadores' | 'Económico';
  onCleared: () => void | Promise<void>;
}) {
  const db = useDb();
  const { deviceId } = useApp();
  const [clearing, setClearing] = useState(false);

  const confirm = async () => {
    if (
      !(await confirmDialog(
        `Eliminar valores de ${section}`,
        'Se borrarán pedidos, producción y gastos. Clientes y proveedores se conservarán.',
      ))
    ) {
      return;
    }
    setClearing(true);
    try {
      clearBusinessMovements(db, deviceId);
      void onCleared();
      notify('Valores eliminados', `Los valores de ${section} se han puesto a cero.`);
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudieron borrar');
    } finally {
      setClearing(false);
    }
  };

  return (
    <Button title="Eliminar valores" variant="danger" loading={clearing} disabled={clearing} onPress={() => void confirm()} />
  );
}
