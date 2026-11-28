/**
 * Enmascarado de datos personales.
 *
 * Lo que devuelve una herramienta llega a Claude, así que por defecto el DNI/NIE,
 * el número de serie y los datos del titular se enmascaran. El DNI sigue el
 * estilo que usa la AEPD para publicar identificadores: se ven solo las cifras
 * 4.ª a 7.ª (`***4567**`).
 */

const PATRON_DNI = /\b(\d{3})(\d{4})(\d)([A-Z])\b/g;
const PATRON_NIE = /\b([XYZ])(\d{3})(\d{4})([A-Z])\b/g;

/** Enmascara los DNI y NIE que aparezcan dentro de un texto. */
export function enmascararTexto(texto: string): string {
  return texto
    .replace(PATRON_DNI, (_c, _a, centro: string) => `***${centro}**`)
    .replace(PATRON_NIE, (_c, _l, _a, centro: string) => `****${centro}*`);
}

/**
 * Enmascara un identificador de persona (DNI, NIE o con prefijo como `IDCES-…`).
 * Si no tiene formato de DNI/NIE, deja ver solo los tres últimos caracteres.
 */
export function enmascararDocumento(valor: string): string {
  const enmascarado = enmascararTexto(valor);
  if (enmascarado !== valor) return enmascarado;
  const limpio = valor.trim();
  if (limpio.length <= 3) return '*'.repeat(limpio.length);
  return `${'*'.repeat(limpio.length - 3)}${limpio.slice(-3)}`;
}

/** Deja ver las palabras del nombre y solo la inicial de cada apellido. */
export function enmascararApellidos(apellidos: string): string {
  return apellidos
    .split(/\s+/)
    .filter((palabra) => palabra !== '')
    .map((palabra) => `${palabra.charAt(0)}.`)
    .join(' ');
}

/** `MARIA GARCIA LOPEZ` → `MARIA G. L.` cuando se conocen nombre y apellidos por separado. */
export function enmascararNombreCompleto(
  nombre: string | undefined,
  apellidos: string | undefined,
) {
  const partes = [nombre?.trim(), apellidos ? enmascararApellidos(apellidos) : undefined].filter(
    (p): p is string => p !== undefined && p !== '',
  );
  return partes.join(' ');
}

/** Mayúsculas y sin tildes, para comparar palabras de distintos campos. */
function normalizarPalabra(palabra: string): string {
  return palabra.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
}

/**
 * Enmascara un nombre común (CN) de certificado: los DNI/NIE se enmascaran y los
 * apellidos pasan a iniciales.
 *
 * Si se conoce el nombre de pila, cualquier otra palabra fuera de paréntesis se
 * trata como apellido. Hace falta porque el campo de apellidos no siempre los
 * trae todos: en el DNIe solo lleva el primero y el segundo aparece únicamente
 * en el CN. Lo que va entre paréntesis («FIRMA», «R: B…») se deja como está.
 */
export function enmascararNombreComun(
  nombreComun: string,
  apellidos?: string,
  nombre?: string,
): string {
  const palabrasNombre = new Set(
    (nombre ?? '')
      .split(/\s+/)
      .filter((p) => p !== '')
      .map(normalizarPalabra),
  );
  if (palabrasNombre.size > 0) {
    return enmascararTexto(nombreComun).replace(/\([^)]*\)|[^\s,()\-–]+/g, (trozo) => {
      if (trozo.startsWith('(')) return trozo;
      if (palabrasNombre.has(normalizarPalabra(trozo))) return trozo;
      if (trozo.includes('*') || !/\p{L}/u.test(trozo)) return trozo;
      return `${trozo.charAt(0)}.`;
    });
  }

  let resultado = nombreComun;
  if (apellidos) {
    for (const apellido of apellidos.split(/\s+/).filter((a) => a.length > 1)) {
      resultado = resultado.replace(
        new RegExp(`(^|[\\s,])${escaparRegex(apellido)}(?=$|[\\s,])`, 'g'),
        (_c, previo: string) => `${previo}${apellido.charAt(0)}.`,
      );
    }
  }
  return enmascararTexto(resultado);
}

/** `persona@ejemplo.es` → `p***@ejemplo.es` */
export function enmascararCorreo(correo: string): string {
  const arroba = correo.indexOf('@');
  if (arroba <= 0) return '***';
  return `${correo.charAt(0)}***${correo.slice(arroba)}`;
}

/** Deja ver los 6 últimos caracteres de un número de serie. */
export function enmascararNumeroSerie(serie: string): string {
  return serie.length <= 6 ? serie : `…${serie.slice(-6)}`;
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
