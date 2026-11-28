import { createHash } from 'node:crypto';
import { opendir, readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { Contexto } from '../herramientas/tipos.js';
import { type InfoCertificado, leerCertificado } from './certificado.js';
import { ErrorExplicado, textoDeError } from './errores.js';
import { perfilesFirefox } from './firefox.js';
import { certificadosFirefox } from './firefox-certificados.js';
import { leerPkcs12 } from './pkcs12.js';
import { resolverCarpetasPermitidas } from './rutas.js';

/**
 * Inventario de los certificados de la persona: almacén del sistema (incluido el
 * DNIe cuando está en el lector), Firefox y archivos .pfx/.p12 de las carpetas
 * permitidas. Solo trabaja con la parte pública.
 */

export type TipoUbicacion = 'sistema' | 'firefox' | 'archivo';

export interface Ubicacion {
  tipo: TipoUbicacion;
  /** Nombre legible: «Windows · Personal (usuario)», «Firefox · perfil default»… */
  nombre: string;
  /** Solo para archivos. */
  ruta?: string;
}

export interface CertificadoInventario {
  /** Identificador corto: primeros 16 caracteres de la huella SHA-256. */
  id: string;
  info: InfoCertificado;
  der: Uint8Array;
  ubicaciones: Ubicacion[];
  /** Tiene clave privada en el sistema o en Firefox (se puede usar para firmar). */
  tiene_clave_privada: boolean;
  /** La clave está en una tarjeta (DNIe u otra): no se puede copiar. */
  en_tarjeta: boolean;
  /** Certificado técnico de aplicaciones o del sistema, que no sirve para trámites. */
  tecnico: boolean;
}

export interface ArchivoCertificado {
  ruta: string;
  carpeta: string;
  tamano: number;
  modificado: string;
  /** Huella SHA-256 del archivo, para detectar copias idénticas. */
  huella_archivo: string;
  /** El archivo tiene formato PKCS#12 válido. */
  valido: boolean;
  /** Ids de los certificados que se han podido leer sin contraseña. */
  certificados: string[];
  /** Partes cifradas que solo se ven con la contraseña. */
  partes_cifradas: number;
}

export interface Inventario {
  certificados: CertificadoInventario[];
  archivos: ArchivoCertificado[];
  /** Carpetas permitidas que se han revisado. */
  carpetas_revisadas: string[];
  /** Fuentes que no se han podido leer, con el motivo. */
  avisos: string[];
}

export const EXTENSIONES_PKCS12 = new Set(['.pfx', '.p12']);
const PROFUNDIDAD_MAXIMA = 8;
const ENTRADAS_MAXIMAS = 50_000;
const TAMANO_MAXIMO_ARCHIVO = 2 * 1024 * 1024;
const CARPETAS_IGNORADAS = new Set(['node_modules', '.git', '$recycle.bin', 'appdata']);

function esTecnico(info: InfoCertificado): boolean {
  return info.tipo === 'otro' && info.origen === 'otro' && !info.cualificado;
}

/** Busca archivos .pfx/.p12 en una carpeta, sin seguir enlaces simbólicos. */
export async function buscarArchivosPkcs12(carpeta: string): Promise<string[]> {
  const encontrados: string[] = [];
  let entradas = 0;
  const recorrer = async (directorio: string, profundidad: number): Promise<void> => {
    if (profundidad > PROFUNDIDAD_MAXIMA || entradas > ENTRADAS_MAXIMAS) return;
    let dir: Awaited<ReturnType<typeof opendir>>;
    try {
      dir = await opendir(directorio);
    } catch {
      return;
    }
    for await (const entrada of dir) {
      entradas++;
      if (entradas > ENTRADAS_MAXIMAS) break;
      if (entrada.isSymbolicLink()) continue;
      const ruta = join(directorio, entrada.name);
      if (entrada.isDirectory()) {
        if (!CARPETAS_IGNORADAS.has(entrada.name.toLowerCase())) {
          await recorrer(ruta, profundidad + 1);
        }
      } else if (entrada.isFile() && EXTENSIONES_PKCS12.has(extname(entrada.name).toLowerCase())) {
        encontrados.push(ruta);
      }
    }
  };
  await recorrer(carpeta, 0);
  return encontrados;
}

export async function crearInventario(
  contexto: Contexto,
  opciones: { archivos?: boolean } = {},
): Promise<Inventario> {
  const porHuella = new Map<string, CertificadoInventario>();
  const avisos: string[] = [];

  const anadir = (
    der: Uint8Array,
    ubicacion: Ubicacion,
    claveEn: { clave: boolean; tarjeta: boolean },
  ): string | null => {
    let info: InfoCertificado;
    try {
      info = leerCertificado(der);
    } catch {
      return null;
    }
    if (info.es_autoridad) return null;
    const existente = porHuella.get(info.huella_sha256);
    if (existente) {
      if (
        !existente.ubicaciones.some(
          (u) => u.nombre === ubicacion.nombre && u.ruta === ubicacion.ruta,
        )
      ) {
        existente.ubicaciones.push(ubicacion);
      }
      existente.tiene_clave_privada ||= claveEn.clave;
      existente.en_tarjeta ||= claveEn.tarjeta;
      return existente.id;
    }
    const nuevo: CertificadoInventario = {
      id: info.huella_sha256.slice(0, 16),
      info,
      der,
      ubicaciones: [ubicacion],
      tiene_clave_privada: claveEn.clave,
      en_tarjeta: claveEn.tarjeta,
      tecnico: esTecnico(info),
    };
    porHuella.set(info.huella_sha256, nuevo);
    return nuevo.id;
  };

  // 1. Almacén del sistema (en Windows incluye los del DNIe si está en el lector).
  try {
    for (const c of await contexto.plataforma.certificadosPersonales()) {
      if (!c.tiene_clave_privada) continue;
      anadir(c.der, { tipo: 'sistema', nombre: c.almacen }, { clave: true, tarjeta: c.en_tarjeta });
    }
  } catch (error) {
    avisos.push(`Almacén del sistema: ${textoDeError(error)}`);
  }

  // 2. Firefox.
  try {
    for (const perfil of await perfilesFirefox(contexto.plataforma.carpetaPerfilesFirefox())) {
      for (const c of await certificadosFirefox(perfil.ruta)) {
        if (!c.tiene_clave_privada) continue;
        anadir(
          c.der,
          { tipo: 'firefox', nombre: `Firefox · perfil «${perfil.nombre}»` },
          { clave: true, tarjeta: false },
        );
      }
    }
  } catch (error) {
    avisos.push(`Firefox: ${textoDeError(error)}`);
  }

  // 3. Archivos .pfx/.p12 de las carpetas permitidas.
  const archivos: ArchivoCertificado[] = [];
  const carpetas = await resolverCarpetasPermitidas(
    contexto.configuracion.configuracion.carpetas_permitidas,
  );
  if (opciones.archivos !== false) {
    for (const carpeta of carpetas) {
      for (const ruta of await buscarArchivosPkcs12(carpeta)) {
        try {
          const datos = await stat(ruta);
          if (datos.size > TAMANO_MAXIMO_ARCHIVO) continue;
          const contenido = new Uint8Array(await readFile(ruta));
          const pkcs12 = leerPkcs12(contenido);
          const archivo: ArchivoCertificado = {
            ruta,
            carpeta,
            tamano: datos.size,
            modificado: datos.mtime.toISOString(),
            huella_archivo: createHash('sha256').update(contenido).digest('hex').toUpperCase(),
            valido: pkcs12.valido,
            certificados: [],
            partes_cifradas: pkcs12.partes_cifradas,
          };
          for (const der of pkcs12.certificados) {
            const id = anadir(
              der,
              { tipo: 'archivo', nombre: `Archivo ${ruta}`, ruta },
              { clave: false, tarjeta: false },
            );
            if (id) archivo.certificados.push(id);
          }
          archivos.push(archivo);
        } catch (error) {
          avisos.push(`${ruta}: ${textoDeError(error)}`);
        }
      }
    }
  }

  return { certificados: [...porHuella.values()], archivos, carpetas_revisadas: carpetas, avisos };
}

/**
 * Busca un certificado por su id corto o por el principio de su huella SHA-256 o SHA-1
 * (al menos 8 caracteres hexadecimales).
 */
export function buscarCertificado(
  inventario: Inventario,
  referencia: string,
): CertificadoInventario {
  const limpia = referencia.replace(/[\s:]/g, '').toUpperCase();
  if (!/^[0-9A-F]{8,64}$/.test(limpia)) {
    throw new ErrorExplicado(
      `«${referencia}» no parece el identificador de un certificado.`,
      'Usa el identificador que aparece en la lista de certificados (16 caracteres hexadecimales).',
    );
  }
  const coincidencias = inventario.certificados.filter(
    (c) => c.info.huella_sha256.startsWith(limpia) || c.info.huella_sha1.startsWith(limpia),
  );
  const [unico] = coincidencias;
  if (coincidencias.length === 1 && unico) return unico;
  if (coincidencias.length === 0) {
    throw new ErrorExplicado(
      `No encuentro ningún certificado con el identificador «${referencia}».`,
      'Comprueba el identificador en la lista de certificados. Si es del DNIe, el DNIe tiene que estar en el lector.',
    );
  }
  throw new ErrorExplicado(
    `El identificador «${referencia}» coincide con varios certificados.`,
    'Usa el identificador completo de 16 caracteres.',
  );
}

/** Dónde está guardado, en una frase. */
export function textoUbicaciones(c: CertificadoInventario): string {
  return c.ubicaciones.map((u) => u.nombre).join('; ');
}
