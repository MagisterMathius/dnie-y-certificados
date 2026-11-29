import { inflateRawSync } from 'node:zlib';

/**
 * Lector mínimo de archivos ZIP (documentos de Office y ODF), sin dependencias.
 * Formato: «APPNOTE.TXT» de PKWARE (directorio central, cabeceras locales,
 * métodos 0 «stored» y 8 «deflate»). No admite ZIP64 ni cifrado.
 * https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
 */

export interface EntradaZip {
  nombre: string;
  metodo: number;
  comprimido: number;
  descomprimido: number;
  desplazamiento: number;
}

/** Tamaño máximo descomprimido de una entrada, para no caer en un «ZIP bomba». */
const MAXIMO_ENTRADA = 100 * 1024 * 1024;

export function esZip(datos: Uint8Array): boolean {
  return datos[0] === 0x50 && datos[1] === 0x4b && datos[2] === 0x03 && datos[3] === 0x04;
}

export class Zip {
  readonly entradas = new Map<string, EntradaZip>();
  private readonly vista: DataView;

  constructor(private readonly datos: Uint8Array) {
    this.vista = new DataView(datos.buffer, datos.byteOffset, datos.byteLength);
    // Fin del directorio central: firma 0x06054b50 en los últimos 65 557 bytes.
    let fin = -1;
    for (let i = datos.length - 22; i >= Math.max(0, datos.length - 65_557); i--) {
      if (this.vista.getUint32(i, true) === 0x06054b50) {
        fin = i;
        break;
      }
    }
    if (fin < 0) throw new Error('No es un ZIP válido.');
    const total = this.vista.getUint16(fin + 10, true);
    let pos = this.vista.getUint32(fin + 16, true);
    for (let n = 0; n < total; n++) {
      if (pos + 46 > datos.length || this.vista.getUint32(pos, true) !== 0x02014b50) {
        throw new Error('Directorio del ZIP dañado.');
      }
      const metodo = this.vista.getUint16(pos + 10, true);
      const comprimido = this.vista.getUint32(pos + 20, true);
      const descomprimido = this.vista.getUint32(pos + 24, true);
      const largoNombre = this.vista.getUint16(pos + 28, true);
      const largoExtra = this.vista.getUint16(pos + 30, true);
      const largoComentario = this.vista.getUint16(pos + 32, true);
      const desplazamiento = this.vista.getUint32(pos + 42, true);
      const nombre = Buffer.from(datos.subarray(pos + 46, pos + 46 + largoNombre)).toString('utf8');
      this.entradas.set(nombre, { nombre, metodo, comprimido, descomprimido, desplazamiento });
      pos += 46 + largoNombre + largoExtra + largoComentario;
    }
  }

  tiene(nombre: string): boolean {
    return this.entradas.has(nombre);
  }

  leer(nombre: string): Uint8Array | null {
    const e = this.entradas.get(nombre);
    if (!e) return null;
    const pos = e.desplazamiento;
    if (this.vista.getUint32(pos, true) !== 0x04034b50) throw new Error('Entrada del ZIP dañada.');
    const inicio =
      pos + 30 + this.vista.getUint16(pos + 26, true) + this.vista.getUint16(pos + 28, true);
    const bruto = this.datos.subarray(inicio, inicio + e.comprimido);
    if (e.metodo === 0) return bruto;
    if (e.metodo === 8) {
      if (e.descomprimido > MAXIMO_ENTRADA) throw new Error('Entrada del ZIP demasiado grande.');
      return new Uint8Array(inflateRawSync(bruto, { maxOutputLength: MAXIMO_ENTRADA }));
    }
    throw new Error(`Método de compresión ${e.metodo} no admitido.`);
  }
}
