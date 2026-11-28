import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

/**
 * Lectura de perfiles de Firefox.
 *
 * Solo se leen tres archivos pequeños de configuración de cada perfil
 * (`profiles.ini`, `pkcs11.txt` y las preferencias). Nunca el historial,
 * las contraseñas ni otros datos de navegación.
 */

export interface ModuloPkcs11 {
  nombre: string;
  biblioteca: string;
}

export interface PerfilFirefox {
  nombre: string;
  ruta: string;
  predeterminado: boolean;
  /** Módulos de seguridad cargados (por ejemplo, el del DNIe). */
  modulos: ModuloPkcs11[];
  /** `security.enterprise_roots.enabled`: confiar en los certificados raíz del sistema. */
  raices_del_sistema: boolean | null;
  /** `security.osclientcerts.autoload`: usar los certificados personales del sistema. */
  certificados_del_sistema: boolean | null;
}

/** Interpreta un archivo INI sencillo en secciones clave=valor. */
export function leerIni(texto: string): Map<string, Map<string, string>> {
  const secciones = new Map<string, Map<string, string>>();
  let actual: Map<string, string> | undefined;
  for (const linea of texto.split(/\r?\n/)) {
    const limpia = linea.trim();
    if (limpia === '' || limpia.startsWith(';') || limpia.startsWith('#')) continue;
    const seccion = limpia.match(/^\[(.+)\]$/);
    if (seccion?.[1]) {
      actual = new Map();
      secciones.set(seccion[1], actual);
      continue;
    }
    const igual = limpia.indexOf('=');
    if (igual > 0 && actual)
      actual.set(limpia.slice(0, igual).trim(), limpia.slice(igual + 1).trim());
  }
  return secciones;
}

/** Módulos de `pkcs11.txt`, sin los internos de NSS. */
export function leerModulosPkcs11(texto: string): ModuloPkcs11[] {
  const modulos: ModuloPkcs11[] = [];
  let actual: Partial<ModuloPkcs11> = {};
  const cerrar = () => {
    if (actual.biblioteca) {
      modulos.push({ nombre: actual.nombre ?? actual.biblioteca, biblioteca: actual.biblioteca });
    }
    actual = {};
  };
  for (const linea of texto.split(/\r?\n/)) {
    const limpia = linea.trim();
    if (limpia === '') {
      cerrar();
      continue;
    }
    if (limpia.startsWith('library=')) actual.biblioteca = limpia.slice('library='.length).trim();
    else if (limpia.startsWith('name=')) actual.nombre = limpia.slice('name='.length).trim();
  }
  cerrar();
  return modulos;
}

/** Valor booleano de una preferencia en `prefs.js` o `user.js`. */
export function leerPreferencia(texto: string, nombre: string): boolean | null {
  const escapado = nombre.replaceAll('.', '\\.');
  const patron = new RegExp(`user_pref\\(\\s*"${escapado}"\\s*,\\s*(true|false)\\s*\\)`, 'g');
  let valor: boolean | null = null;
  for (const coincidencia of texto.matchAll(patron)) valor = coincidencia[1] === 'true';
  return valor;
}

async function leerSiExiste(ruta: string): Promise<string | null> {
  try {
    return await readFile(ruta, 'utf8');
  } catch {
    return null;
  }
}

/** `true` si el módulo parece el del DNIe (o OpenSC, que también lo maneja). */
export function esModuloDnie(modulo: ModuloPkcs11): boolean {
  return /dnie|opensc/i.test(`${modulo.nombre} ${modulo.biblioteca}`);
}

/** Perfiles de Firefox de la carpeta indicada. Devuelve una lista vacía si no hay Firefox. */
export async function perfilesFirefox(carpeta: string): Promise<PerfilFirefox[]> {
  const ini = await leerSiExiste(join(carpeta, 'profiles.ini'));
  if (ini === null) return [];
  const secciones = leerIni(ini);

  // Perfil por defecto de las instalaciones modernas: [InstallXXXX] Default=ruta.
  const predeterminados = new Set<string>();
  for (const [nombre, valores] of secciones) {
    if (nombre.startsWith('Install') && valores.get('Default')) {
      predeterminados.add(valores.get('Default') ?? '');
    }
  }

  const perfiles: PerfilFirefox[] = [];
  for (const [nombre, valores] of secciones) {
    if (!nombre.startsWith('Profile')) continue;
    const relativa = valores.get('Path');
    if (!relativa) continue;
    const ruta =
      valores.get('IsRelative') === '0' || isAbsolute(relativa)
        ? relativa
        : join(carpeta, relativa);
    const [pkcs11, prefs, user] = await Promise.all([
      leerSiExiste(join(ruta, 'pkcs11.txt')),
      leerSiExiste(join(ruta, 'prefs.js')),
      leerSiExiste(join(ruta, 'user.js')),
    ]);
    const preferencias = `${prefs ?? ''}\n${user ?? ''}`;
    perfiles.push({
      nombre: valores.get('Name') ?? relativa,
      ruta,
      predeterminado: predeterminados.has(relativa) || valores.get('Default') === '1',
      modulos: pkcs11 ? leerModulosPkcs11(pkcs11) : [],
      raices_del_sistema: leerPreferencia(preferencias, 'security.enterprise_roots.enabled'),
      certificados_del_sistema: leerPreferencia(preferencias, 'security.osclientcerts.autoload'),
    });
  }
  return perfiles;
}
