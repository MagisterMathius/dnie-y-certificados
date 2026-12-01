import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { z } from 'zod';

/**
 * Configuración del usuario.
 *
 * La escribe solo la persona (a mano o con el asistente de línea de órdenes).
 * Ninguna herramienta MCP puede cambiarla: así una instrucción escondida en un
 * documento no puede ampliar las carpetas permitidas ni activar consultas de red.
 */

export const NOMBRE_APLICACION = 'dnie-y-certificados';

const esquemaConfiguracion = z.object({
  /** Carpetas en las que el servidor puede leer y escribir archivos. */
  carpetas_permitidas: z.array(z.string().min(1)).default([]),
  red: z
    .object({
      /** Consultas de revocación (OCSP/CRL) a las autoridades de certificación. */
      revocacion: z.boolean().default(true),
      /** Comprobar en el repositorio oficial si hay una versión más nueva de AutoFirma. */
      version_autofirma: z.boolean().default(true),
      /** Comparar el reloj del equipo con un servidor de hora. */
      hora: z.boolean().default(true),
      /** Servidor de hora. Si no se indica, el que usa el propio sistema. */
      servidor_hora: z.string().min(1).optional(),
      /** Descargar la lista de confianza oficial (España y, si hace falta, la europea). */
      lista_confianza: z.boolean().default(true),
      /** Enviar los avisos de caducidad por los canales configurados (ntfy, Telegram, correo…). */
      canales_aviso: z.boolean().default(true),
      /** Enviar a tu Paperless-ngx los documentos que pidas archivar (solo si lo has configurado). */
      paperless: z.boolean().default(true),
    })
    .prefault({}),
  avisos: z
    .object({
      /** Días de antelación con los que se avisa de una caducidad. */
      dias_antelacion: z.array(z.number().int().positive()).default([90, 30, 7]),
    })
    .prefault({}),
});

export type Configuracion = z.infer<typeof esquemaConfiguracion>;

export interface ConfiguracionCargada {
  configuracion: Configuracion;
  /** Ruta del archivo de configuración (exista o no). */
  ruta: string;
  /** `true` si el archivo existe y se ha leído. */
  existe: boolean;
  /** Problemas encontrados al leerla (se usan los valores por defecto). */
  avisos: string[];
}

/** Carpeta de configuración según el sistema operativo. */
export function carpetaConfiguracion(
  plataforma: NodeJS.Platform = process.platform,
  entorno: NodeJS.ProcessEnv = process.env,
  inicio: string = homedir(),
): string {
  if (plataforma === 'win32') {
    return join(entorno.APPDATA ?? join(inicio, 'AppData', 'Roaming'), NOMBRE_APLICACION);
  }
  if (plataforma === 'darwin') {
    return join(inicio, 'Library', 'Application Support', NOMBRE_APLICACION);
  }
  return join(entorno.XDG_CONFIG_HOME ?? join(inicio, '.config'), NOMBRE_APLICACION);
}

export function rutaConfiguracion(entorno: NodeJS.ProcessEnv = process.env): string {
  return entorno.DNIE_CONFIGURACION ?? join(carpetaConfiguracion(), 'configuracion.json');
}

export function configuracionPorDefecto(): Configuracion {
  return esquemaConfiguracion.parse({});
}

export async function cargarConfiguracion(
  entorno: NodeJS.ProcessEnv = process.env,
): Promise<ConfiguracionCargada> {
  const ruta = rutaConfiguracion(entorno);
  const avisos: string[] = [];
  let bruto: unknown = {};
  let existe = false;

  try {
    const texto = await readFile(ruta, 'utf8');
    existe = true;
    bruto = JSON.parse(texto.replace(/^﻿/, ''));
  } catch (error) {
    const codigo = (error as { code?: unknown }).code;
    if (codigo !== 'ENOENT') {
      avisos.push(
        `No se ha podido leer el archivo de configuración (${ruta}): revisa que sea JSON válido. Se usan los valores por defecto.`,
      );
    }
  }

  let configuracion: Configuracion;
  const resultado = esquemaConfiguracion.safeParse(bruto);
  if (resultado.success) {
    configuracion = resultado.data;
  } else {
    avisos.push(
      `El archivo de configuración (${ruta}) tiene valores no válidos: ${resultado.error.issues
        .map((i) => `${i.path.join('.') || 'raíz'}: ${i.message}`)
        .join('; ')}. Se usan los valores por defecto.`,
    );
    configuracion = configuracionPorDefecto();
  }

  // La configuración del plugin puede añadir carpetas mediante una variable de entorno.
  const desdeEntorno = entorno.DNIE_CARPETAS_PERMITIDAS;
  if (desdeEntorno) {
    const extra = desdeEntorno
      .split(delimiter)
      .map((c) => c.trim())
      .filter((c) => c !== '');
    configuracion = {
      ...configuracion,
      carpetas_permitidas: [...new Set([...configuracion.carpetas_permitidas, ...extra])],
    };
  }

  return { configuracion, ruta, existe, avisos };
}
