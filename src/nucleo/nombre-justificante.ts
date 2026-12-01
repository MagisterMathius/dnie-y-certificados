import { link, rename, stat, unlink } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';

/**
 * Nombres claros para los justificantes («2026-07-15 - Agencia Municipal Tributaria
 * - 2026018578.pdf») y renombrado que nunca pisa otro archivo.
 *
 * Los datos salen del texto del documento, que no es fiable: el nombre se limpia
 * para que no pueda llevar separadores de carpeta, caracteres prohibidos ni nombres
 * reservados de Windows, y siempre queda en la misma carpeta.
 */

export const PATRON_POR_DEFECTO = '{fecha} - {organismo} - {numero}';
export const MARCADORES = ['fecha', 'organismo', 'numero', 'tramite'] as const;
export type Marcador = (typeof MARCADORES)[number];

/** Palabras que van en minúscula al pasar un nombre en mayúsculas a nombre propio. */
const MINUSCULAS = new Set([
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'y',
  'e',
  'en',
  'para',
  'por',
  'a',
  'al',
]);

/** «AGENCIA MUNICIPAL TRIBUTARIA» → «Agencia Municipal Tributaria»; lo demás, igual. */
export function nombrePropio(texto: string): string {
  if (texto !== texto.toUpperCase()) return texto;
  return texto
    .toLowerCase()
    .split(' ')
    .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ');
}

/** Las primeras palabras del asunto, como nombre corto del trámite. */
export function tramiteCorto(asunto: string, palabras = 6): string {
  return asunto
    .split(/\s+/)
    .slice(0, palabras)
    .join(' ')
    .replace(/[,;.:]+$/, '');
}

/** Nombres que Windows reserva para dispositivos (no se pueden usar como nombre de archivo). */
const RESERVADOS = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** Texto apto como nombre de archivo en Windows, macOS y Linux. */
export function nombreArchivoSeguro(texto: string, maximo = 150): string {
  let limpio = texto
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (limpio.length > maximo) limpio = limpio.slice(0, maximo).trim();
  limpio = limpio.replace(/[. ]+$/, '');
  if (!limpio || RESERVADOS.test(limpio)) limpio = `justificante ${limpio}`.trim();
  return limpio;
}

export interface DatosNombre {
  fecha: string | null;
  organismo: string | null;
  numero: string | null;
  tramite: string | null;
}

/**
 * Nombre (sin extensión) según el patrón, o `null` si falta algún dato que el
 * patrón usa: mejor dejar el archivo como está que darle un nombre engañoso.
 */
export function nombreSegunPatron(datos: DatosNombre, patron: string): string | null {
  const valores: Record<Marcador, string | null> = {
    fecha: datos.fecha ? datos.fecha.slice(0, 10) : null,
    organismo: datos.organismo ? nombrePropio(datos.organismo).slice(0, 60).trim() : null,
    numero: datos.numero,
    tramite: datos.tramite ? tramiteCorto(datos.tramite).slice(0, 50).trim() : null,
  };
  let falta = false;
  const nombre = patron.replace(/\{(\w+)\}/g, (_todo, marcador: string) => {
    const valor = valores[marcador as Marcador];
    if (!valor) falta = true;
    return valor ?? '';
  });
  return falta ? null : nombreArchivoSeguro(nombre);
}

/** Marcadores desconocidos de un patrón (para explicar el error). */
export function marcadoresDesconocidos(patron: string): string[] {
  return [...patron.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1] ?? '')
    .filter((m) => !(MARCADORES as readonly string[]).includes(m));
}

const existe = (ruta: string) =>
  stat(ruta).then(
    () => true,
    () => false,
  );

/** Primer nombre libre en la carpeta: «nombre.pdf», «nombre (2).pdf»… sin repetir los ya reservados. */
export async function nombreLibre(
  carpeta: string,
  base: string,
  extension: string,
  reservados: Set<string>,
): Promise<string> {
  for (let n = 1; n < 1000; n++) {
    const candidato = `${base}${n === 1 ? '' : ` (${n})`}${extension}`;
    // Windows y macOS no distinguen mayúsculas en los nombres: se comparan en minúscula.
    if (reservados.has(candidato.toLowerCase())) continue;
    if (!(await existe(join(carpeta, candidato)))) return candidato;
  }
  throw new Error('Hay demasiados archivos con el mismo nombre en esa carpeta.');
}

/**
 * Renombra sin pisar nunca otro archivo. Primero crea un enlace con el nombre
 * nuevo (falla si ya existe, sin carreras) y luego quita el antiguo. En discos que
 * no admiten enlaces (FAT, exFAT), comprueba que el destino no existe y renombra.
 */
export async function renombrarSinSobrescribir(origen: string, destino: string): Promise<void> {
  if (dirname(origen) !== dirname(destino)) {
    throw new Error('El nombre nuevo tiene que quedar en la misma carpeta.');
  }
  try {
    await link(origen, destino);
    await unlink(origen);
    return;
  } catch (error) {
    const codigo = (error as NodeJS.ErrnoException).code;
    if (codigo === 'EEXIST') throw new Error(`Ya existe «${basename(destino)}».`);
    if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EXDEV', 'EINVAL'].includes(codigo ?? '')) throw error;
  }
  if (await existe(destino)) throw new Error(`Ya existe «${basename(destino)}».`);
  await rename(origen, destino);
}

/** Extensión en minúsculas («.PDF» → «.pdf»). */
export const extensionDe = (nombre: string) => extname(nombre).toLowerCase();
