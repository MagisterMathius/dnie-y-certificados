/**
 * Lector DER mínimo, solo para las pocas estructuras que no interpreta
 * `@peculiar/x509` (por ejemplo, las declaraciones QcStatements).
 * Admite etiquetas de un byte y longitudes de hasta 4 bytes.
 * `berADer` pasa a DER las firmas guardadas en BER antes de leerlas.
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

/**
 * Pasa a DER la primera estructura BER de `datos` (ignora lo que haya detrás,
 * como el relleno de ceros de las firmas de los PDF). Muchos programas guardan las
 * firmas CMS en BER (X.690, apartado 8): longitudes «indefinidas» que terminan en
 * dos ceros y cadenas partidas en trozos (por ejemplo, `openssl cms -stream`).
 *
 * Solo se reescriben las partes que lo necesitan: lo que ya es DER se devuelve con
 * sus bytes originales, para no cambiar nada que esté firmado (certificados,
 * atributos firmados). Las reglas de DER están en X.690, apartado 10:
 * https://www.itu.int/rec/T-REC-X.690
 */
export function berADer(datos: Uint8Array): Uint8Array {
  return normalizarBer(datos, 0, 0).bytes;
}

/** Profundidad máxima al leer BER, para que unos datos manipulados no agoten la pila. */
const PROFUNDIDAD_MAXIMA_BER = 64;

/**
 * Números de etiqueta universales de las cadenas, que en BER pueden ir partidas en
 * trozos y en DER tienen que ir enteras (X.690, 10.2): BIT STRING, OCTET STRING y
 * los tipos de texto.
 */
const CADENAS = new Set([3, 4, 12, 18, 19, 20, 21, 22, 25, 26, 27, 28, 30]);

interface CabeceraBer {
  /** Bytes de la etiqueta tal como vienen. */
  etiqueta: Uint8Array;
  construida: boolean;
  /** Universal y de un tipo de cadena. */
  cadena: boolean;
  /** Posición donde empieza el contenido. */
  contenido: number;
  /** Longitud del contenido; `null` si es indefinida. */
  longitud: number | null;
}

function leerCabeceraBer(datos: Uint8Array, posicion: number): CabeceraBer {
  const primero = byteEn(datos, posicion);
  let cursor = posicion + 1;
  let numero = primero & 0x1f;
  if (numero === 0x1f) {
    // Número de etiqueta en varios bytes (X.690, 8.1.2.4).
    numero = 0;
    let byte: number;
    do {
      byte = byteEn(datos, cursor++);
      numero = numero * 128 + (byte & 0x7f);
      if (cursor - posicion > 5) throw new Error('Etiqueta BER demasiado larga.');
    } while (byte & 0x80);
  }
  const etiqueta = datos.subarray(posicion, cursor);
  const construida = (primero & 0x20) !== 0;
  const cadena = construida && primero >> 6 === 0 && CADENAS.has(numero);
  const primeraLongitud = byteEn(datos, cursor++);
  if (primeraLongitud === 0x80) {
    if (!construida) throw new Error('Longitud indefinida en un valor simple.');
    return { etiqueta, construida, cadena, contenido: cursor, longitud: null };
  }
  let longitud = primeraLongitud;
  if (primeraLongitud & 0x80) {
    const bytes = primeraLongitud & 0x7f;
    if (bytes > 4) throw new Error('Longitud BER no admitida.');
    longitud = 0;
    for (let i = 0; i < bytes; i++) longitud = longitud * 256 + byteEn(datos, cursor++);
  }
  if (cursor + longitud > datos.length) throw new Error('Estructura BER truncada.');
  return { etiqueta, construida, cadena, contenido: cursor, longitud };
}

/** Etiqueta, longitud en DER (la forma más corta) y contenido. */
function codificarDer(etiqueta: Uint8Array, contenido: Uint8Array): Uint8Array {
  let longitud: number[];
  if (contenido.length < 0x80) {
    longitud = [contenido.length];
  } else {
    longitud = [];
    for (let n = contenido.length; n > 0; n = Math.floor(n / 256)) longitud.unshift(n % 256);
    longitud.unshift(0x80 | longitud.length);
  }
  return new Uint8Array(Buffer.concat([etiqueta, Uint8Array.from(longitud), contenido]));
}

/** Une los trozos de una cadena partida (los de BIT STRING llevan delante sus bits sobrantes). */
function unirTrozos(trozos: Uint8Array[], etiqueta: number): Uint8Array {
  const contenidos = trozos.map((t) => {
    const { nodo } = leerNodo(t);
    if (nodo.etiqueta !== etiqueta) throw new Error('Trozo de otro tipo dentro de una cadena BER.');
    return nodo.contenido;
  });
  if ((etiqueta & 0x1f) !== 3) return new Uint8Array(Buffer.concat(contenidos));
  const sobrantes = contenidos.at(-1)?.[0] ?? 0;
  if (contenidos.slice(0, -1).some((c) => c[0] !== 0)) {
    throw new Error('BIT STRING partido con bits sobrantes en medio.');
  }
  return new Uint8Array(
    Buffer.concat([Uint8Array.of(sobrantes), ...contenidos.map((c) => c.subarray(1))]),
  );
}

function normalizarBer(
  datos: Uint8Array,
  posicion: number,
  profundidad: number,
): { bytes: Uint8Array; siguiente: number; cambiado: boolean } {
  if (profundidad > PROFUNDIDAD_MAXIMA_BER) throw new Error('Estructura BER demasiado anidada.');
  const cabecera = leerCabeceraBer(datos, posicion);
  const { longitud, contenido } = cabecera;
  if (!cabecera.construida) {
    const fin = contenido + (longitud ?? 0);
    return { bytes: datos.subarray(posicion, fin), siguiente: fin, cambiado: false };
  }
  // Los hijos de un valor de longitud conocida no pueden salirse de él.
  const ambito = longitud === null ? datos : datos.subarray(0, contenido + longitud);
  const hijos: Uint8Array[] = [];
  let cambiado = longitud === null || cabecera.cadena;
  let cursor = contenido;
  for (;;) {
    if (longitud === null) {
      if (byteEn(datos, cursor) === 0 && byteEn(datos, cursor + 1) === 0) {
        cursor += 2; // Fin del contenido indefinido (X.690, 8.1.5).
        break;
      }
    } else if (cursor >= contenido + longitud) {
      break;
    }
    const hijo = normalizarBer(ambito, cursor, profundidad + 1);
    hijos.push(hijo.bytes);
    cambiado ||= hijo.cambiado;
    cursor = hijo.siguiente;
  }
  if (!cambiado) {
    return { bytes: datos.subarray(posicion, cursor), siguiente: cursor, cambiado: false };
  }
  if (cabecera.cadena) {
    // En DER, las cadenas van enteras: etiqueta simple y los trozos unidos.
    const simple = (cabecera.etiqueta[0] ?? 0) & ~0x20;
    return {
      bytes: codificarDer(Uint8Array.of(simple), unirTrozos(hijos, simple)),
      siguiente: cursor,
      cambiado: true,
    };
  }
  return {
    bytes: codificarDer(cabecera.etiqueta, new Uint8Array(Buffer.concat(hijos))),
    siguiente: cursor,
    cambiado: true,
  };
}

function byteEn(datos: Uint8Array, posicion: number): number {
  const byte = datos[posicion];
  if (byte === undefined) throw new Error('Estructura DER truncada.');
  return byte;
}
