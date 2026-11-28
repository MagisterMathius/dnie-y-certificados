import { realpath } from 'node:fs/promises';
import { basename, dirname, posix, resolve, win32 } from 'node:path';
import { ErrorExplicado } from './errores.js';

/**
 * Control de carpetas permitidas.
 *
 * Toda lectura o escritura de archivos del usuario pasa por aquí. Se resuelven
 * los enlaces simbólicos para que un enlace dentro de una carpeta permitida no
 * sirva para salir de ella.
 */

function sistemaSinMayusculas(plataforma: NodeJS.Platform): boolean {
  return plataforma === 'win32' || plataforma === 'darwin';
}

/** `true` si `ruta` está dentro de `carpeta` (o es la propia carpeta). Ambas ya resueltas. */
export function estaDentro(
  ruta: string,
  carpeta: string,
  plataforma: NodeJS.Platform = process.platform,
): boolean {
  const normalizar = (r: string) => (sistemaSinMayusculas(plataforma) ? r.toLowerCase() : r);
  // Se usan las reglas de rutas del sistema indicado, no las del que ejecuta el código.
  const rutas = plataforma === 'win32' ? win32 : posix;
  const camino = rutas.relative(normalizar(carpeta), normalizar(ruta));
  return camino === '' || (!camino.startsWith('..') && !rutas.isAbsolute(camino));
}

/** Resuelve enlaces simbólicos. Si el archivo aún no existe, resuelve su carpeta. */
async function resolverReal(ruta: string): Promise<string> {
  const absoluta = resolve(ruta);
  try {
    return await realpath(absoluta);
  } catch (error) {
    if ((error as { code?: unknown }).code !== 'ENOENT') throw error;
    const padre = dirname(absoluta);
    if (padre === absoluta) return absoluta;
    return resolve(await resolverReal(padre), basename(absoluta));
  }
}

/** Carpetas permitidas que existen, ya resueltas. Las que no existen se ignoran. */
export async function resolverCarpetasPermitidas(carpetas: readonly string[]): Promise<string[]> {
  const resueltas: string[] = [];
  for (const carpeta of carpetas) {
    try {
      resueltas.push(await realpath(resolve(carpeta)));
    } catch {
      // Una carpeta configurada que no existe no da acceso a nada.
    }
  }
  return resueltas;
}

/**
 * Comprueba que una ruta está dentro de alguna carpeta permitida y devuelve su ruta real.
 * Lanza un error explicado si no lo está.
 */
export async function comprobarRutaPermitida(
  ruta: string,
  carpetasPermitidas: readonly string[],
): Promise<string> {
  if (carpetasPermitidas.length === 0) {
    throw new ErrorExplicado(
      'No hay ninguna carpeta permitida configurada, así que no puedo leer ni escribir archivos.',
      'Añade las carpetas que quieras revisar en el archivo de configuración (apartado «carpetas_permitidas»).',
    );
  }
  const real = await resolverReal(ruta);
  const carpetas = await resolverCarpetasPermitidas(carpetasPermitidas);
  if (!carpetas.some((carpeta) => estaDentro(real, carpeta))) {
    throw new ErrorExplicado(
      `La ruta «${ruta}» está fuera de las carpetas permitidas.`,
      'Si quieres que la revise, añade su carpeta al apartado «carpetas_permitidas» del archivo de configuración.',
    );
  }
  return real;
}
