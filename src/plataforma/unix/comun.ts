import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { certificadosFirefox } from '../../nucleo/firefox-certificados.js';
import { buscarPrograma, ejecutar } from '../../nucleo/procesos.js';
import type {
  CertificadoAlmacen,
  ComponenteDnie,
  EstadoLectores,
  InfoJava,
  UbicacionAutofirma,
} from '../tipos.js';
import {
  esAyudaDeAutofirma,
  leerIdsCertificadosPkcs11,
  leerLectoresOpensc,
  leerVersionJava,
} from './interpretar.js';

/** Partes comunes de macOS y Linux. Todo es experimental: sin probar en equipos reales. */

export async function existe(ruta: string): Promise<boolean> {
  try {
    await access(ruta);
    return true;
  } catch {
    return false;
  }
}

export async function primeraQueExiste(rutas: readonly string[]): Promise<string | null> {
  for (const ruta of rutas) if (await existe(ruta)) return ruta;
  return null;
}

/** Módulos PKCS#11 encontrados entre los candidatos, en orden. */
export async function modulosPresentes(
  candidatos: readonly { nombre: string; ruta: string }[],
): Promise<ComponenteDnie[]> {
  const presentes: ComponenteDnie[] = [];
  for (const c of candidatos) {
    if (await existe(c.ruta)) presentes.push({ nombre: c.nombre, ruta: c.ruta, existe: true });
  }
  return presentes;
}

/**
 * Lectores y ATR con `opensc-tool -v --list-readers` (de OpenSC). Solo pregunta
 * al lector por su estado: no lee datos de la tarjeta ni pide PIN.
 */
export async function lectoresConOpensc(
  carpetasExtra: readonly string[],
  servicio: EstadoLectores['servicio'],
  instalar: string,
): Promise<EstadoLectores> {
  const programa = await buscarPrograma('opensc-tool', carpetasExtra);
  if (!programa) {
    return {
      servicio,
      lectores: [],
      problema: `Para ver los lectores hace falta OpenSC (el programa «opensc-tool»). ${instalar}`,
    };
  }
  const resultado = await ejecutar(programa, ['-v', '--list-readers'], { tiempoLimiteMs: 20_000 });
  if (resultado.agotado) {
    return { servicio, lectores: [], problema: 'El servicio de tarjetas ha tardado demasiado.' };
  }
  return { servicio, lectores: leerLectoresOpensc(resultado.salida) };
}

/**
 * Lee la parte pública de los certificados de la tarjeta con `pkcs11-tool`, sin
 * iniciar sesión (no usa «--login»): no pide PIN ni toca las claves privadas.
 * Usa el primer módulo PKCS#11 disponible. Devuelve [] si no hay herramienta,
 * módulo o tarjeta.
 */
export async function certificadosDeTarjeta(
  modulos: readonly ComponenteDnie[],
  carpetasExtra: readonly string[],
): Promise<CertificadoAlmacen[]> {
  const herramienta = await buscarPrograma('pkcs11-tool', carpetasExtra);
  const modulo = modulos.find((m) => m.ruta && m.existe !== false);
  if (!herramienta || !modulo?.ruta) return [];

  const lista = await ejecutar(
    herramienta,
    ['--module', modulo.ruta, '--list-objects', '--type', 'cert'],
    { tiempoLimiteMs: 30_000 },
  );
  if (lista.agotado || lista.codigo !== 0) return [];
  const ids = leerIdsCertificadosPkcs11(lista.salida).slice(0, 10);
  if (ids.length === 0) return [];

  const carpeta = await mkdtemp(join(tmpdir(), 'dnie-y-certificados-tarjeta-'));
  const certificados: CertificadoAlmacen[] = [];
  try {
    for (const id of ids) {
      const archivo = join(carpeta, `${id}.der`);
      const lectura = await ejecutar(
        herramienta,
        [
          '--module',
          modulo.ruta,
          '--read-object',
          '--type',
          'cert',
          '--id',
          id,
          '--output-file',
          archivo,
        ],
        { tiempoLimiteMs: 30_000 },
      );
      if (lectura.codigo !== 0) continue;
      const der = await readFile(archivo).catch(() => null);
      if (der && der.length > 0) {
        certificados.push({
          der: new Uint8Array(der),
          almacen: `Tarjeta (${modulo.nombre})`,
          tiene_clave_privada: true,
          proveedor_clave: modulo.nombre,
          en_tarjeta: true,
        });
      }
    }
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
  return certificados;
}

/** Certificados de una base de datos NSS (por ejemplo, `~/.pki/nssdb` en Linux). */
export async function certificadosNss(
  carpeta: string,
  almacen: string,
): Promise<CertificadoAlmacen[]> {
  const certificados = await certificadosFirefox(carpeta);
  return certificados
    .filter((c) => c.tiene_clave_privada)
    .map((c) => ({ der: c.der, almacen, tiene_clave_privada: true, en_tarjeta: false }));
}

/**
 * Comprueba que la línea de órdenes de AutoFirma responde con «listaliases -help», que solo
 * muestra la ayuda: no abre almacenes ni pide PIN.
 */
export async function probarAyudaAutofirma(ubicacion: UbicacionAutofirma): Promise<boolean> {
  if (!ubicacion.linea_comandos) return false;
  const { programa, argumentos } = ubicacion.linea_comandos;
  const r = await ejecutar(programa, [...argumentos, 'listaliases', '-help'], {
    tiempoLimiteMs: 45_000,
  });
  return !r.agotado && esAyudaDeAutofirma(`${r.salida}\n${r.errores}`);
}

/** Versión de un Java concreto con `java -version`. */
export async function infoJava(ruta: string, origen: InfoJava['origen']): Promise<InfoJava | null> {
  if (!(await existe(ruta))) return null;
  const resultado = await ejecutar(ruta, ['-version'], { tiempoLimiteMs: 20_000 });
  if (resultado.agotado) return { ruta, version: null, proveedor: null, origen };
  const { version, proveedor } = leerVersionJava(`${resultado.errores}\n${resultado.salida}`);
  return { ruta, version, proveedor, origen };
}
