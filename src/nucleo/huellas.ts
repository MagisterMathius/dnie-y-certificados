import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

/**
 * Huellas (hash) de archivos. SHA-256 por defecto; SHA-1 y MD5 solo para comparar
 * con justificantes antiguos, porque ya no se consideran seguros.
 */

export const ALGORITMOS_HUELLA = ['sha256', 'sha384', 'sha512', 'sha1', 'md5'] as const;
export type AlgoritmoHuella = (typeof ALGORITMOS_HUELLA)[number];

export const NOMBRE_ALGORITMO: Record<AlgoritmoHuella, string> = {
  sha256: 'SHA-256',
  sha384: 'SHA-384',
  sha512: 'SHA-512',
  sha1: 'SHA-1',
  md5: 'MD5',
};

/** Tamaño en bytes de cada huella, para reconocer el algoritmo de una huella dada. */
const TAMANO: Record<number, AlgoritmoHuella> = {
  16: 'md5',
  20: 'sha1',
  32: 'sha256',
  48: 'sha384',
  64: 'sha512',
};

export function esObsoleto(algoritmo: AlgoritmoHuella): boolean {
  return algoritmo === 'sha1' || algoritmo === 'md5';
}

/** Calcula la huella de un archivo leyéndolo por partes (sirve para archivos grandes). */
export function calcularHuella(ruta: string, algoritmo: AlgoritmoHuella): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    const hash = createHash(algoritmo);
    createReadStream(ruta)
      .on('data', (trozo) => hash.update(trozo))
      .on('error', rechazar)
      .on('end', () => resolver(hash.digest()));
  });
}

/**
 * Interpreta una huella escrita en hexadecimal (con o sin espacios, dos puntos o
 * guiones) o en Base64. Devuelve `null` si no parece una huella.
 */
export function leerHuella(
  texto: string,
): { bytes: Buffer; forma: 'hexadecimal' | 'base64'; algoritmo: AlgoritmoHuella | null } | null {
  const limpio = texto.trim();
  const hex = limpio.replace(/[\s:-]/g, '');
  if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0 && TAMANO[hex.length / 2]) {
    const bytes = Buffer.from(hex, 'hex');
    return { bytes, forma: 'hexadecimal', algoritmo: TAMANO[bytes.length] ?? null };
  }
  const b64 = limpio.replace(/\s/g, '');
  if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(b64)) {
    const bytes = Buffer.from(b64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (TAMANO[bytes.length])
      return { bytes, forma: 'base64', algoritmo: TAMANO[bytes.length] ?? null };
  }
  return null;
}
