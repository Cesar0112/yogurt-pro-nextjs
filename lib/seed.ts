import { getDatosIniciales } from '@/app/actions/data';
import { SYNC_TABLES } from './constants';
import type { AppDb, Row } from './store';

/**
 * Carga los datos de prueba que entregan los server actions en el almacén local.
 * Agrega solo los registros que aún no existen por su id, así no pisa cambios
 * hechos en el navegador. En `app_settings` reemplaza los valores por defecto (0).
 */
export async function seedDbFromActions(db: AppDb): Promise<void> {
  const data = await getDatosIniciales();
  let changed = false;

  for (const table of SYNC_TABLES) {
    const incoming = data[table] ?? [];
    for (const row of incoming as unknown as Row[]) {
      const id = String(row.id);
      const existing = db.find(table, id);
      if (!existing) {
        db.rows(table).push({ ...row });
        changed = true;
      } else if (
        table === 'app_settings' &&
        String(existing.value) === '0' &&
        String(row.value) !== '0'
      ) {
        existing.value = row.value;
        changed = true;
      }
    }
  }

  if (changed) db.persist();
}
