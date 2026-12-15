import { readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Único punto de lectura de datos del servidor.
 * Hoy lee los archivos JSON de prueba de la carpeta `data/`.
 * Para pasar a una base de datos o a otra fuente, cambia esta función (o las
 * funciones de `app/actions/data.ts`); las pantallas no necesitan cambios.
 */
export async function readJsonFile<T>(fileName: string): Promise<T> {
  const filePath = path.join(process.cwd(), 'data', fileName);
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw) as T;
}
