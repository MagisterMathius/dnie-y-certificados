/**
 * Datos para reconocer el DNIe por su ATR (la respuesta de la tarjeta al
 * encenderse, que el lector conoce sin pedir PIN).
 *
 * Fuente: tabla «dnie_atrs» de OpenSC, src/libopensc/card-dnie.c
 * https://github.com/OpenSC/OpenSC/blob/master/src/libopensc/card-dnie.c
 * OpenSC no distingue versiones (2.0, 3.0, 4.0) por el ATR.
 */

interface AtrConMascara {
  atr: string;
  mascara: string;
  estado: 'operativo' | 'inutilizable';
}

/** Copiados tal cual de OpenSC (tarjeta activada y tarjeta finalizada). */
const ATRS_DNIE: readonly AtrConMascara[] = [
  {
    atr: '3B:7F:00:00:00:00:6A:44:4E:49:65:00:00:00:00:00:00:03:90:00',
    mascara: 'FF:FF:00:FF:FF:FF:FF:FF:FF:FF:FF:00:00:00:00:00:00:FF:FF:FF',
    estado: 'operativo',
  },
  {
    atr: '3B:7F:00:00:00:00:6A:44:4E:49:65:00:00:00:00:00:00:0F:65:81',
    mascara: 'FF:FF:00:FF:FF:FF:FF:FF:FF:FF:FF:00:00:00:00:00:00:FF:FF:FF',
    estado: 'inutilizable',
  },
];

function aBytes(hex: string): number[] {
  const limpio = hex.replace(/[^0-9a-f]/gi, '');
  const bytes: number[] = [];
  for (let i = 0; i + 1 < limpio.length; i += 2)
    bytes.push(Number.parseInt(limpio.slice(i, i + 2), 16));
  return bytes;
}

/**
 * Reconoce un DNIe por su ATR.
 * Devuelve `null` si no es un DNIe, o su estado si lo es.
 */
export function reconocerDnie(atr: string | undefined): 'operativo' | 'inutilizable' | null {
  if (!atr) return null;
  const bytes = aBytes(atr);
  for (const conocido of ATRS_DNIE) {
    const esperado = aBytes(conocido.atr);
    const mascara = aBytes(conocido.mascara);
    if (bytes.length !== esperado.length) continue;
    if (
      bytes.every((b, i) => (b & (mascara[i] ?? 0)) === ((esperado[i] ?? 0) & (mascara[i] ?? 0)))
    ) {
      return conocido.estado;
    }
  }
  return null;
}
