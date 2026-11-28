/**
 * Lector DER mínimo, solo para las pocas estructuras que no interpreta
 * `@peculiar/x509` (por ejemplo, las declaraciones QcStatements).
 * Admite etiquetas de un byte y longitudes de hasta 4 bytes.
 */

export interface NodoDer {
  etiqueta: number;
  contenido: Uint8Array;
}

export const ETIQUETA_SECUENCIA = 0x30;
export const ETIQUETA_OID = 0x06;

/** Lee un nodo en `posicion` y devuelve el nodo y la posición siguiente. */
export function leerNodo(datos: Uint8Array, posicion = 0): { nodo: NodoDer; siguiente: number } {
  const etiqueta = byteEn(datos, posicion);
  let longitud = byteEn(datos, posicion + 1);
  let cursor = posicion + 2;
  if (longitud & 0x80) {
    const bytes = longitud & 0x7f;
    if (bytes === 0 || bytes > 4) throw new Error('Longitud DER no admitida.');
    longitud = 0;
    for (let i = 0; i < bytes; i++) {
      longitud = longitud * 256 + byteEn(datos, cursor);
      cursor++;
    }
  }
  const fin = cursor + longitud;
  if (fin > datos.length) throw new Error('Estructura DER truncada.');
  return { nodo: { etiqueta, contenido: datos.subarray(cursor, fin) }, siguiente: fin };
}

/**
 * Bytes exactos (etiqueta, longitud y contenido) del primer elemento de una
 * SEQUENCE. Sirve para verificar firmas sobre los bytes originales, sin volver a
 * codificarlos (por ejemplo, el «tbsCertList» de una CRL o el «tbsResponseData»
 * de una respuesta OCSP).
 */
export function primerElementoCompleto(datos: Uint8Array): Uint8Array {
  const { nodo } = leerNodo(datos);
  const { siguiente } = leerNodo(nodo.contenido, 0);
  return nodo.contenido.subarray(0, siguiente);
}

/**
 * Hijos directos de un nodo construido con sus bytes completos (etiqueta,
 * longitud y contenido), para verificar firmas sobre los bytes originales.
 */
export function hijosConBytes(nodo: NodoDer): { nodo: NodoDer; bytes: Uint8Array }[] {
  const resultado: { nodo: NodoDer; bytes: Uint8Array }[] = [];
  let posicion = 0;
  while (posicion < nodo.contenido.length) {
    const { nodo: hijo, siguiente } = leerNodo(nodo.contenido, posicion);
    resultado.push({ nodo: hijo, bytes: nodo.contenido.subarray(posicion, siguiente) });
    posicion = siguiente;
  }
  return resultado;
}

/** Hijos directos de un nodo construido (SEQUENCE, SET…). */
export function hijos(nodo: NodoDer): NodoDer[] {
  const resultado: NodoDer[] = [];
  let posicion = 0;
  while (posicion < nodo.contenido.length) {
    const { nodo: hijo, siguiente } = leerNodo(nodo.contenido, posicion);
    resultado.push(hijo);
    posicion = siguiente;
  }
  return resultado;
}

/** Convierte el contenido de un OBJECT IDENTIFIER en texto (`1.2.840…`). */
export function oidATexto(contenido: Uint8Array): string {
  if (contenido.length === 0) throw new Error('OID vacío.');
  const primero = byteEn(contenido, 0);
  const partes: number[] = [];
  if (primero < 40) partes.push(0, primero);
  else if (primero < 80) partes.push(1, primero - 40);
  else partes.push(2, primero - 80);
  let valor = 0;
  for (let i = 1; i < contenido.length; i++) {
    const byte = byteEn(contenido, i);
    valor = valor * 128 + (byte & 0x7f);
    if (!(byte & 0x80)) {
      partes.push(valor);
      valor = 0;
    }
  }
  return partes.join('.');
}

function byteEn(datos: Uint8Array, posicion: number): number {
  const byte = datos[posicion];
  if (byte === undefined) throw new Error('Estructura DER truncada.');
  return byte;
}
