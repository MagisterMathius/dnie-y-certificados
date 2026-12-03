import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { URL_DESCARGA_AUTOFIRMA } from '../../guias/reparacion.js';
import {
  argumentosOperacion,
  ejecutarAutofirmaConVentanas,
  type LineaComandosAutofirma,
  motivoDeAutofirma,
  TIEMPO_FIRMA_MS,
} from '../../nucleo/autofirma.js';
import { leerCertificado } from '../../nucleo/certificado.js';
import { ErrorExplicado, textoDeError } from '../../nucleo/errores.js';
import { fondoFirmaPng, RUTA_IMAGEN_MAXIMA } from '../../nucleo/firma/apariencia.js';
import { fondoTintaPng } from '../../nucleo/firma/fondo-tinta.js';
import { FORMATOS, type OpcionesFirma } from '../../nucleo/firma/opciones.js';
import {
  OID_POLITICA_AGE,
  type Operacion,
  type PlanFirma,
  rutaLibre,
} from '../../nucleo/firma/plan.js';
import { anotarFirma, rutaRegistroFirmas } from '../../nucleo/registro-firmas.js';
import { comprobarRutaPermitida } from '../../nucleo/rutas.js';
import { verificarDocumento } from '../../nucleo/verificacion/verificar.js';
import type { Contexto } from '../tipos.js';
import { esquemaFirmante, firmanteDe } from '../verificacion/comun.js';

export const argumentoPerfil = z
  .string()
  .max(40)
  .optional()
  .describe(
    'Nombre de un perfil guardado con «perfiles». Si se omite, se usan las opciones actuales.',
  );

export const argumentoFormato = z
  .enum(FORMATOS)
  .default('auto')
  .describe(
    'Formato de firma: «auto» (según el archivo: PDF → PAdES, XML → XAdES o factura, Office, ODF, y el resto CAdES), «pades», «cades», «xades», «facturae», «ooxml» u «odf».',
  );

/** Comprueba que un archivo está en una carpeta permitida y existe. */
export async function archivoPermitido(ruta: string, contexto: Contexto): Promise<string> {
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
  return real;
}

/** La imagen de la rúbrica, si se ha configurado: JPEG dentro de una carpeta permitida. */
export async function imagenRubrica(
  opciones: OpcionesFirma,
  contexto: Contexto,
): Promise<string | null> {
  if (!opciones.pdf.visible || !opciones.pdf.imagen) return null;
  const ruta = await archivoPermitido(opciones.pdf.imagen, contexto);
  const inicio = (await readFile(ruta)).subarray(0, 3);
  if (!(inicio[0] === 0xff && inicio[1] === 0xd8 && inicio[2] === 0xff)) {
    throw new ErrorExplicado(
      'La imagen de la rúbrica tiene que ser JPEG.',
      'Guárdala como .jpg y vuelve a configurarla con opciones_pdf.',
    );
  }
  return ruta;
}

/** Línea de órdenes de AutoFirma, con una explicación si no está disponible. */
export async function lineaComandos(contexto: Contexto): Promise<LineaComandosAutofirma> {
  const ubicacion = await contexto.plataforma.localizarAutofirma();
  if (!ubicacion) {
    throw new ErrorExplicado(
      'No encuentro AutoFirma instalado, y la firma se hace con AutoFirma.',
      `Puedes instalarlo desde ${URL_DESCARGA_AUTOFIRMA}.`,
    );
  }
  if (!ubicacion.linea_comandos) {
    if (contexto.plataforma.sistema === 'macos') {
      throw new ErrorExplicado(
        `En macOS firmo con el Java y el archivo autofirma.jar que trae AutoFirma, y no los encuentro dentro de «${ubicacion.carpeta}» (en Contents/Resources). Puede que sea una versión antigua.`,
        `Instala la versión más reciente de AutoFirma desde ${URL_DESCARGA_AUTOFIRMA}. Mientras, puedes firmar abriendo AutoFirma y después verificar el resultado con verificar_firma.`,
      );
    }
    throw new ErrorExplicado(
      `AutoFirma está en «${ubicacion.carpeta}», pero no encuentro su programa de línea de órdenes.`,
      `Reinstala AutoFirma desde ${URL_DESCARGA_AUTOFIRMA}.`,
    );
  }
  return ubicacion.linea_comandos;
}

export const esquemaResultado = z.object({
  hecho: z.boolean(),
  archivo: z.string().nullable(),
  motivo: z.string().nullable(),
  firma_correcta: z.boolean().nullable(),
  firmante: esquemaFirmante.nullable(),
  avisos: z.array(z.string()),
});
export type ResultadoOperacion = z.infer<typeof esquemaResultado>;

const ORDEN: Record<Operacion, 'sign' | 'cosign' | 'countersign'> = {
  firma: 'sign',
  cofirma: 'cosign',
  contrafirma: 'countersign',
};

export function textoConfirmacion(plan: PlanFirma): string {
  return [
    ...plan.resumen,
    ...plan.avisos.map((a) => `Aviso: ${a}`),
    '',
    'Después, AutoFirma te pedirá elegir el certificado y, si es de tarjeta, el PIN.',
    '',
    '¿Quieres continuar?',
  ].join('\n');
}

/**
 * Ejecuta un plan con AutoFirma: la persona elige el certificado y escribe el PIN
 * en sus ventanas. Guarda el resultado sin sobrescribir nada, lo verifica y lo anota.
 */
export async function ejecutarPlan(
  plan: PlanFirma,
  opciones: OpcionesFirma,
  contexto: Contexto,
  programa: LineaComandosAutofirma,
): Promise<ResultadoOperacion & { cancelado: boolean }> {
  // Salida temporal en la misma carpeta; luego se copia sin sobrescribir.
  const identificador = randomUUID().slice(0, 8);
  const temporal = join(
    dirname(plan.salida),
    `~firmando-${identificador}-${basename(plan.salida)}`,
  );
  // Fondo de la firma visible (estilos «tinta» y «moderno»): imagen temporal junto al documento.
  const fondo = join(dirname(plan.salida), `~firmando-${identificador}-fondo.png`);
  const avisos = [...plan.avisos];
  const config = { ...plan.config };
  let datos: Buffer | null = null;
  let final: string | null = null;
  try {
    if (plan.fondo) {
      // AutoFirma solo toma la imagen como ruta si es corta (si no, la lee como Base64).
      const rutaFondo = fondo.replaceAll('\\', '/');
      if (rutaFondo.length <= RUTA_IMAGEN_MAXIMA) {
        const dibujar = plan.fondo.estilo === 'tinta' ? fondoTintaPng : fondoFirmaPng;
        await writeFile(fondo, dibujar(plan.fondo.ancho, plan.fondo.alto), { flag: 'wx' });
        config.signatureRubricImage = rutaFondo;
      } else {
        avisos.push('La ruta de la carpeta es demasiado larga para el fondo: la firma va sin él.');
      }
    }
    const r = await ejecutarAutofirmaConVentanas(
      programa,
      argumentosOperacion(
        ORDEN[plan.operacion],
        plan.entrada,
        temporal,
        plan.formato,
        opciones.algoritmo,
        config,
      ),
    );
    datos = await readFile(temporal).catch(() => null);
    if (!datos || datos.length === 0) {
      const motivo = r.agotado
        ? `Han pasado ${TIEMPO_FIRMA_MS / 60_000} minutos sin terminar, así que la he cancelado.`
        : (motivoDeAutofirma(r) ??
          'No se ha completado: puede que se cancelara la ventana de AutoFirma o la del PIN, o que AutoFirma no pudiera firmar este archivo.');
      await anotar(plan, contexto, null, null);
      return {
        hecho: false,
        cancelado: !r.agotado,
        archivo: null,
        motivo,
        firma_correcta: null,
        firmante: null,
        avisos,
      };
    }
    final = await rutaLibre(plan.salida);
    await copyFile(temporal, final, constants.COPYFILE_EXCL);
  } finally {
    await rm(temporal, { force: true });
    if (plan.fondo) await rm(fondo, { force: true });
  }

  // Comprobación del resultado con el motor de verificación.
  let certificado: Uint8Array | null = null;
  let correcta: boolean | null = null;
  try {
    const original =
      plan.config.mode === 'explicit' ? new Uint8Array(await readFile(plan.entrada)) : undefined;
    const documento = await verificarDocumento(new Uint8Array(datos), original);
    const tipo =
      plan.operacion === 'contrafirma'
        ? 'contrafirma'
        : plan.operacion === 'cofirma'
          ? 'cofirma'
          : null;
    const nueva = [...documento.firmas]
      .reverse()
      .find((f) => (tipo ? f.tipo === tipo : f.tipo !== 'sello_documento'));
    certificado = nueva?.certificado ?? null;
    correcta = nueva ? nueva.firma_correcta === true && nueva.integridad === 'intacto' : null;
    if (correcta === false)
      avisos.push('Atención: al comprobar el resultado, la nueva firma no sale correcta.');
    if (
      nueva &&
      plan.config.policyIdentifier &&
      !nueva.detalles.politica?.includes(OID_POLITICA_AGE)
    )
      avisos.push(
        'Atención: se pidió la política de firma de la Administración, pero la nueva firma no la lleva. Si el trámite la exige, firma desde AutoFirma.',
      );
  } catch (error) {
    avisos.push(`No he podido comprobar el resultado: ${textoDeError(error)}`);
  }
  await anotar(plan, contexto, certificado, final);
  return {
    hecho: true,
    cancelado: false,
    archivo: basename(final),
    motivo: null,
    firma_correcta: correcta,
    firmante: firmanteDe(certificado, false),
    avisos,
  };
}

async function anotar(
  plan: PlanFirma,
  contexto: Contexto,
  certificado: Uint8Array | null,
  final: string | null,
) {
  let datosCertificado: {
    id: string;
    emisor: string;
    uso_dnie: 'autenticacion' | 'firma' | null;
  } | null = null;
  if (certificado) {
    try {
      const info = leerCertificado(certificado);
      datosCertificado = {
        id: info.huella_sha256.slice(0, 16),
        emisor: info.emisor.nombre_comun,
        uso_dnie: info.uso_dnie ?? null,
      };
    } catch {
      datosCertificado = null;
    }
  }
  await anotarFirma(rutaRegistroFirmas(contexto.configuracion), {
    fecha: contexto.ahora.toISOString(),
    operacion: plan.operacion,
    formato: plan.formato,
    resultado: final ? 'firmada' : 'no_completada',
    certificado: datosCertificado,
    documento: basename(plan.entrada),
    archivo_resultado: final ? basename(final) : null,
  }).catch(() => undefined);
}

export function textoResultado(r: ResultadoOperacion, verbo: string): string {
  if (!r.hecho) return `⚪ No se ha ${verbo}. ${r.motivo ?? ''}`.trim();
  const lineas = [
    `${r.firma_correcta === false ? '🔴' : '🟢'} ${verbo.charAt(0).toUpperCase()}${verbo.slice(1)}: «${r.archivo}», en la misma carpeta que el original.`,
  ];
  if (r.firmante)
    lineas.push(
      `- Con el certificado de ${r.firmante.titular} (${r.firmante.tipo}, emitido por ${r.firmante.emisor}).`,
    );
  if (r.firma_correcta) lineas.push('- He comprobado el resultado: la firma es correcta.');
  lineas.push(...r.avisos.map((a) => `- ${a}`), '- Anotado en el registro local de firmas.');
  return lineas.join('\n');
}
