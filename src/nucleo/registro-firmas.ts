import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ConfiguracionCargada } from './configuracion.js';

/**
 * Registro local de firmas (principio «Transparente» de la especificación):
 * cada intento de firma queda anotado en un archivo de texto, una línea JSON por
 * operación, junto al archivo de configuración.
 *
 * Nunca guarda el contenido de los documentos, el PIN ni datos del titular: solo
 * la fecha, la operación, el resultado y el identificador del certificado.
 */

export interface AnotacionFirma {
  /** Fecha y hora en ISO 8601. */
  fecha: string;
  operacion: 'prueba' | 'firma' | 'cofirma' | 'contrafirma';
  formato: string;
  resultado: 'firmada' | 'no_completada';
  /** Certificado usado, si se sabe: identificador corto, emisor y uso en el DNIe. */
  certificado: { id: string; emisor: string; uso_dnie: 'autenticacion' | 'firma' | null } | null;
  /** Nombre del documento firmado (sin su contenido); `null` en las firmas de prueba. */
  documento: string | null;
  /** Dónde quedó el resultado; `null` si no se guardó (por ejemplo, en las pruebas). */
  archivo_resultado: string | null;
}

export const NOMBRE_REGISTRO_FIRMAS = 'registro-firmas.jsonl';

export function rutaRegistroFirmas(configuracion: Pick<ConfiguracionCargada, 'ruta'>): string {
  return join(dirname(configuracion.ruta), NOMBRE_REGISTRO_FIRMAS);
}

export async function anotarFirma(ruta: string, anotacion: AnotacionFirma): Promise<void> {
  await mkdir(dirname(ruta), { recursive: true });
  await appendFile(ruta, `${JSON.stringify(anotacion)}\n`, 'utf8');
}

/** Lee el registro; las líneas que no se entienden se saltan. */
export async function leerRegistroFirmas(ruta: string): Promise<AnotacionFirma[]> {
  let texto: string;
  try {
    texto = await readFile(ruta, 'utf8');
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') return [];
    throw error;
  }
  const anotaciones: AnotacionFirma[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    if (linea.trim() === '') continue;
    try {
      anotaciones.push(JSON.parse(linea) as AnotacionFirma);
    } catch {
      // Línea dañada: se ignora.
    }
  }
  return anotaciones;
}
