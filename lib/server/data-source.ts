import clientes from '@/data/clientes.json';
import configuracion from '@/data/configuracion.json';
import gastos from '@/data/gastos.json';
import pedidos from '@/data/pedidos.json';
import produccion from '@/data/produccion.json';
import proveedoresLeche from '@/data/proveedores-leche.json';
import proveedoresMadre from '@/data/proveedores-madre.json';

/**
 * Único punto de lectura de datos del servidor.
 * Los JSON de `data/` se importan en tiempo de build, así quedan incluidos en
 * el paquete del servidor (Netlify, Vercel, etc.) sin depender del disco.
 * Para pasar a una base de datos o a otra fuente, cambia esta función (o las
 * funciones de `app/actions/data.ts`); las pantallas no necesitan cambios.
 */

const jsonFiles: Record<string, unknown> = {
  'clientes.json': clientes,
  'configuracion.json': configuracion,
  'gastos.json': gastos,
  'pedidos.json': pedidos,
  'produccion.json': produccion,
  'proveedores-leche.json': proveedoresLeche,
  'proveedores-madre.json': proveedoresMadre,
};

export async function readJsonFile<T>(fileName: string): Promise<T> {
  if (!Object.prototype.hasOwnProperty.call(jsonFiles, fileName)) {
    throw new Error(`Archivo de datos no encontrado: ${fileName}`);
  }
  return jsonFiles[fileName] as T;
}
