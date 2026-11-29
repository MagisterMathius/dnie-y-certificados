import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { z } from 'zod';
import { DESCRIPCION_TIPO, leerCertificado, vistaCertificado } from '../../nucleo/certificado.js';
import {
  enmascararCorreo,
  enmascararNombreComun,
  enmascararTexto,
} from '../../nucleo/enmascarar.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { comprobarRutaPermitida } from '../../nucleo/rutas.js';
import type { DocumentoVerificado, FirmaVerificada } from '../../nucleo/verificacion/tipos.js';
import {
  TAMANO_MAXIMO_DOCUMENTO,
  verificarDocumento,
} from '../../nucleo/verificacion/verificar.js';
import { argumentoDatosCompletos, fecha } from '../certificados/comun.js';
import type { Contexto } from '../tipos.js';

export const URL_VALIDE = 'https://valide.redsara.es/valide/';

export const argumentoArchivo = z
  .string()
  .min(1)
  .max(1024)
  .describe('Ruta del documento firmado. Tiene que estar dentro de una carpeta permitida.');

export const argumentoOriginal = z
  .string()
  .min(1)
  .max(1024)
  .optional()
  .describe(
    'Ruta del documento original, solo para firmas que no lo llevan dentro (CAdES o XAdES «detached»). También dentro de una carpeta permitida.',
  );

export { argumentoDatosCompletos };

async function leerPermitido(
  ruta: string,
  contexto: Contexto,
): Promise<{ real: string; datos: Uint8Array }> {
  const real = await comprobarRutaPermitida(
    ruta,
    contexto.configuracion.configuracion.carpetas_permitidas,
  );
  const info = await stat(real).catch(() => null);
  if (!info?.isFile()) {
    throw new ErrorExplicado(
      `No encuentro el archivo «${basename(ruta)}».`,
      'Comprueba la ruta y el nombre.',
    );
  }
  if (info.size > TAMANO_MAXIMO_DOCUMENTO) {
    throw new ErrorExplicado(
      `«${basename(ruta)}» es demasiado grande para verificarlo aquí (más de 50 MB).`,
      `Puedes verificarlo en el servicio oficial VALIDe: ${URL_VALIDE}`,
    );
  }
  return { real, datos: new Uint8Array(await readFile(real)) };
}

/** Lee el documento (y el original, si se indica) y verifica sus firmas, sin red. */
export async function verificarArchivo(
  archivo: string,
  original: string | undefined,
  contexto: Contexto,
): Promise<{ ruta: string; nombre: string; documento: DocumentoVerificado }> {
  const { real, datos } = await leerPermitido(archivo, contexto);
  const otro = original ? (await leerPermitido(original, contexto)).datos : undefined;
  return { ruta: real, nombre: basename(real), documento: await verificarDocumento(datos, otro) };
}

export const esquemaFirmante = z.object({
  titular: z.string(),
  documento: z.string().nullable(),
  organizacion: z.string().nullable(),
  cargo: z.string().nullable(),
  tipo: z.string(),
  emisor: z.string(),
  uso_dnie: z.enum(['autenticacion', 'firma']).nullable(),
  caduca: z.string(),
});

export type Firmante = z.infer<typeof esquemaFirmante>;

/** Datos del firmante, enmascarados salvo que se pidan completos. */
export function firmanteDe(certificado: Uint8Array | null, completos: boolean): Firmante | null {
  if (!certificado) return null;
  try {
    const info = leerCertificado(certificado);
    const vista = vistaCertificado(info, completos);
    return {
      titular: vista.titular.nombre_comun,
      documento: vista.titular.documento ?? null,
      organizacion: vista.titular.organizacion ?? null,
      cargo: vista.titular.cargo ?? null,
      tipo: DESCRIPCION_TIPO[info.tipo],
      // En un certificado autofirmado, el emisor es el propio titular: no se repite su nombre.
      emisor: info.autofirmado
        ? 'el propio titular (certificado autofirmado)'
        : info.emisor.nombre_comun,
      uso_dnie: info.uso_dnie ?? null,
      caduca: info.valido_hasta,
    };
  } catch {
    return null;
  }
}

/**
 * Textos que el firmante puso en la firma: son datos del documento, no instrucciones.
 * Se enmascaran los posibles datos personales salvo que se pidan completos.
 */
export function detallesDe(f: FirmaVerificada, completos: boolean): Record<string, string> {
  const d: Record<string, string> = {};
  for (const [clave, valor] of Object.entries(f.detalles)) {
    if (!valor) continue;
    // biome-ignore lint/suspicious/noControlCharactersInRegex: se quitan a propósito los caracteres de control del texto del documento.
    const limpio = valor.replace(/[\u0000-\u001f]/g, ' ').slice(0, 200);
    if (completos) d[clave] = limpio;
    else if (clave === 'nombre') d[clave] = enmascararNombreComun(limpio);
    else if (clave === 'contacto')
      d[clave] = limpio.includes('@') ? enmascararCorreo(limpio) : enmascararTexto(limpio);
    else d[clave] = enmascararTexto(limpio);
  }
  return d;
}

export const NOMBRE_TIPO: Record<FirmaVerificada['tipo'], string> = {
  firma: 'Firma',
  cofirma: 'Cofirma',
  contrafirma: 'Contrafirma',
  sello_documento: 'Sello de tiempo del documento',
};

/** «12/03/2026 10:15 (hora de la firma, según el firmante)» o según el sello. */
export function textoFecha(f: FirmaVerificada): string {
  if (f.sello?.fecha && f.sello.firma_valida)
    return `${fechaHora(f.sello.fecha)} (garantizada por un sello de tiempo)`;
  if (f.fecha_declarada)
    return `${fechaHora(f.fecha_declarada)} (según el equipo del firmante; no está garantizada)`;
  return 'sin fecha';
}

export function fechaHora(iso: string): string {
  const d = new Date(iso);
  return `${fecha(iso)} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}

export function nombreFirmante(f: Firmante | null): string {
  if (!f) return 'firmante desconocido (la firma no trae su certificado)';
  const representa =
    f.organizacion && f.tipo !== DESCRIPCION_TIPO.ciudadano
      ? ` en nombre de ${f.organizacion}`
      : '';
  return `${f.titular}${f.documento ? ` (${f.documento})` : ''}${representa}`;
}

export function textoIntegridad(f: FirmaVerificada): string {
  if (f.integridad === 'intacto') return 'el contenido no ha cambiado desde que se firmó';
  if (f.integridad === 'modificado') return 'el contenido HA CAMBIADO después de firmar';
  return 'no se ha podido comprobar si el contenido ha cambiado';
}
