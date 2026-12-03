import { open, stat } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import {
  centrarTextoFirma,
  LETRA_HELVETICA,
  tamanoLetraFirma,
  textoFirmaVisible,
} from './apariencia.js';
import type { Formato, OpcionesFirma } from './opciones.js';

/**
 * Qué se va a hacer en una firma, antes de hacerla: formato, archivo de salida y
 * opciones para AutoFirma. Lo usan firmar, cofirmar, contrafirmar y simular_firma.
 *
 * Nombres de las opciones de AutoFirma («extraParams»): código oficial de AutoFirma,
 * PdfExtraParams.java, CAdESExtraParams.java, XAdESExtraParams.java y
 * ExtraParamsProcessor.java (https://github.com/ctt-gob-es/clienteafirma), leídos el 29/11/2026.
 */

export type Operacion = 'firma' | 'cofirma' | 'contrafirma';
export type FormatoConcreto = Exclude<Formato, 'auto'>;

export const NOMBRE_FORMATO: Record<FormatoConcreto, string> = {
  pades: 'PAdES (PDF)',
  cades: 'CAdES',
  xades: 'XAdES',
  facturae: 'factura electrónica',
  ooxml: 'Office',
  odf: 'ODF (LibreOffice)',
};

export interface PlanFirma {
  operacion: Operacion;
  entrada: string;
  salida: string;
  formato: FormatoConcreto;
  /** Opciones para AutoFirma («-config»). */
  config: Record<string, string>;
  /** Descripción en lenguaje sencillo, para la ventana de confirmación y la simulación. */
  resumen: string[];
  avisos: string[];
  /** Fondo de la firma visible que hay que generar al firmar (recuadro en puntos). */
  fondo: { ancho: number; alto: number; estilo: 'tinta' | 'moderno' } | null;
}

const OFFICE = new Set(['.docx', '.xlsx', '.pptx']);
const ODF = new Set(['.odt', '.ods', '.odp']);

async function primerosBytes(ruta: string, n = 4096): Promise<string> {
  const archivo = await open(ruta, 'r');
  try {
    const buffer = Buffer.alloc(n);
    const { bytesRead } = await archivo.read(buffer, 0, n, 0);
    return buffer.subarray(0, bytesRead).toString('latin1');
  } finally {
    await archivo.close();
  }
}

/** Formato según el tipo de archivo (y, en los XML, si es una factura electrónica). */
export async function formatoDe(ruta: string, operacion: Operacion): Promise<FormatoConcreto> {
  const extension = extname(ruta).toLowerCase();
  const inicio = await primerosBytes(ruta);
  if (inicio.includes('%PDF-')) return 'pades';
  if (OFFICE.has(extension)) return 'ooxml';
  if (ODF.has(extension)) return 'odf';
  if (extension === '.csig' || extension === '.p7s' || extension === '.p7m') return 'cades';
  if (extension === '.xsig' || inicio.trimStart().startsWith('<')) {
    if (operacion === 'firma' && /<([\w-]+:)?Facturae[\s>]/.test(inicio)) return 'facturae';
    return 'xades';
  }
  // Cualquier otro archivo se firma en CAdES (o es ya una firma CAdES binaria).
  return 'cades';
}

/** Ruta libre: «base_firmado.pdf», o con «-2», «-3»… si ya existe. Nunca la de un archivo que exista. */
export async function rutaLibre(ruta: string): Promise<string> {
  const extension = extname(ruta);
  const base = ruta.slice(0, ruta.length - extension.length);
  for (let n = 1; n < 1000; n++) {
    const candidata = n === 1 ? ruta : `${base}-${n}${extension}`;
    const existe = await stat(candidata).then(
      () => true,
      () => false,
    );
    if (!existe) return candidata;
  }
  throw new Error('Hay demasiados archivos con el mismo nombre en esa carpeta.');
}

function salidaPrevista(
  entrada: string,
  operacion: Operacion,
  formato: FormatoConcreto,
  xadesEnvuelta: boolean,
): string {
  const carpeta = dirname(entrada);
  const nombre = basename(entrada);
  const extension = extname(nombre);
  const base = nombre.slice(0, nombre.length - extension.length);
  if (operacion === 'cofirma') return join(carpeta, `${base}_cofirmado${extension}`);
  if (operacion === 'contrafirma') return join(carpeta, `${base}_contrafirmado${extension}`);
  switch (formato) {
    case 'pades':
    case 'ooxml':
    case 'odf':
      return join(carpeta, `${base}_firmado${extension}`);
    case 'cades':
      return join(carpeta, `${nombre}.csig`);
    case 'facturae':
      return join(carpeta, `${base}_firmada.xsig`);
    case 'xades':
      return join(carpeta, xadesEnvuelta ? `${base}_firmado${extension}` : `${nombre}.xsig`);
  }
}

/** La página de la firma visible, en palabras («la última página», «las páginas 1,3»…). */
export function textoPagina(pagina: string): string {
  if (pagina === 'all') return 'todas las páginas';
  if (pagina === '-1') return 'la última página';
  return /^\d+$/.test(pagina) ? `la página ${pagina}` : `las páginas ${pagina}`;
}

/**
 * Política de firma de la Administración General del Estado (versión 1.9): los datos que
 * AutoFirma pone cuando, desde sus ventanas, se pide «expPolicy=FirmaAGE». Su línea de
 * órdenes no hace esa sustitución (CommandLineLauncher pasa las opciones tal cual al
 * firmador, sin llamar a ExtraParamsProcessor), así que se le pasan directamente.
 *
 * Valores de la sección «FirmaAGE» de policy.properties, iguales para PAdES, CAdES y XAdES:
 * https://github.com/ctt-gob-es/clienteafirma/blob/master/afirma-core/src/main/resources/policy.properties
 * Reglas que AutoFirma añade con la política (ExtraParamsProcessor.java): en PAdES, el
 * subfiltro «ETSI.CAdES.detached»; en XAdES, solo firma separada o envuelta; en CAdES y
 * XAdES, el perfil «advanced», que ya es el de por defecto (AOSignConstants.DEFAULT_SIGN_PROFILE).
 * https://github.com/ctt-gob-es/clienteafirma/blob/master/afirma-core/src/main/java/es/gob/afirma/core/signers/ExtraParamsProcessor.java
 * Leídos el 03/12/2026.
 */
export const OID_POLITICA_AGE = '2.16.724.1.3.1.1.2.1.9';

export const POLITICA_AGE = {
  policyIdentifier: `urn:oid:${OID_POLITICA_AGE}`,
  policyIdentifierHash: 'G7roucf600+f03r/o0bAOQ6WAs0=',
  policyIdentifierHashAlgorithm: 'http://www.w3.org/2000/09/xmldsig#sha1',
  policyQualifier: 'https://sede.administracion.gob.es/politica_de_firma_anexo_1.pdf',
} as const;

const XADES: Record<Exclude<OpcionesFirma['xades_modo'], 'automatico'>, string> = {
  envuelta: 'XAdES Enveloped',
  envolvente: 'XAdES Enveloping',
  separada: 'XAdES Detached',
};

/**
 * Planifica una firma. `imagen` es la ruta ya comprobada (dentro de una carpeta
 * permitida) de la rúbrica, si la hay.
 */
export async function planificar(
  entrada: string,
  operacion: Operacion,
  opciones: OpcionesFirma,
  extra: { formato?: Formato; alcance?: 'ultimas' | 'todas'; imagen?: string | null } = {},
): Promise<PlanFirma> {
  const detectado = await formatoDe(entrada, operacion);
  const formato: FormatoConcreto =
    extra.formato && extra.formato !== 'auto' ? extra.formato : detectado;
  const config: Record<string, string> = {};
  const resumen: string[] = [];
  const avisos: string[] = [];
  const esXml = (await primerosBytes(entrada, 256)).trimStart().startsWith('<');

  let xadesEnvuelta = false;
  let fondo: PlanFirma['fondo'] = null;
  if (formato === 'pades' && operacion !== 'contrafirma') {
    config.signatureSubFilter = opciones.pdf.pades_estandar
      ? 'ETSI.CAdES.detached'
      : 'adbe.pkcs7.detached';
    if (opciones.pdf.motivo) config.signReason = opciones.pdf.motivo;
    if (opciones.pdf.lugar) config.signatureProductionCity = opciones.pdf.lugar;
    if (opciones.pdf.contacto) config.signerContact = opciones.pdf.contacto;
    if (opciones.pdf.visible) {
      const p = opciones.pdf.posicion;
      config.signaturePage = opciones.pdf.pagina;
      config.signaturePositionOnPageLowerLeftX = String(Math.min(p.x1, p.x2));
      config.signaturePositionOnPageLowerLeftY = String(Math.min(p.y1, p.y2));
      config.signaturePositionOnPageUpperRightX = String(Math.max(p.x1, p.x2));
      config.signaturePositionOnPageUpperRightY = String(Math.max(p.y1, p.y2));
      const ancho = Math.abs(p.x2 - p.x1);
      const alto = Math.abs(p.y2 - p.y1);
      // Con rúbrica y sin texto propio, solo se dibuja la rúbrica (como hace AutoFirma).
      if (!extra.imagen || opciones.pdf.texto) {
        const texto = textoFirmaVisible(opciones.pdf);
        const tamano = opciones.pdf.tamano_letra ?? tamanoLetraFirma(texto, ancho, alto);
        config.layer2Text = centrarTextoFirma(texto, alto, tamano);
        config.layer2FontFamily = LETRA_HELVETICA;
        config.layer2FontSize = String(tamano);
      }
      // AutoFirma separa sus opciones con «\n»: la ruta va con barras normales.
      if (extra.imagen) config.signatureRubricImage = extra.imagen.replaceAll('\\', '/');
      else if (opciones.pdf.estilo !== 'sencillo')
        fondo = { ancho, alto, estilo: opciones.pdf.estilo };
      resumen.push(
        `Firma visible en ${textoPagina(opciones.pdf.pagina)}, en el recuadro (${p.x1}, ${p.y1})–(${p.x2}, ${p.y2}), ${
          extra.imagen
            ? 'con tu imagen de rúbrica'
            : opciones.pdf.estilo === 'tinta'
              ? 'con estilo tinta (pluma, mancha de tinta y trazo de colores)'
              : opciones.pdf.estilo === 'moderno'
                ? 'con estilo moderno (fondo claro con borde)'
                : 'con estilo sencillo (sin fondo)'
        }.`,
      );
      avisos.push(
        'Si esa posición no cabe en el PDF, AutoFirma firma sin firma visible y no avisa: revisa el PDF firmado.',
      );
    } else {
      resumen.push('Firma invisible (no se dibuja en la página).');
    }
    if (opciones.pdf.motivo) resumen.push(`Motivo: ${opciones.pdf.motivo}.`);
    if (opciones.pdf.lugar) resumen.push(`Lugar: ${opciones.pdf.lugar}.`);
  }
  if (formato === 'cades' && operacion === 'firma') {
    config.mode = opciones.cades_modo === 'explicita' ? 'explicit' : 'implicit';
    resumen.push(
      opciones.cades_modo === 'explicita'
        ? 'Firma CAdES explícita: el documento no va dentro de la firma; habrá que conservar los dos archivos.'
        : 'Firma CAdES implícita: el documento va dentro de la firma.',
    );
  }
  if (formato === 'xades' && operacion === 'firma') {
    let modo =
      opciones.xades_modo === 'automatico'
        ? esXml
          ? 'envuelta'
          : 'envolvente'
        : opciones.xades_modo;
    if (modo === 'envuelta' && !esXml) {
      avisos.push('La firma envuelta solo es posible en documentos XML: se usa la envolvente.');
      modo = 'envolvente';
    }
    if (opciones.politica_age && modo === 'envolvente') {
      avisos.push(
        'Con la política de la Administración, AutoFirma cambia la firma envolvente por la separada.',
      );
      modo = 'separada';
    }
    xadesEnvuelta = modo === 'envuelta';
    config.format = XADES[modo];
    resumen.push(`Firma XAdES ${modo}.`);
  }
  if (operacion === 'contrafirma') {
    if (extra.alcance === 'todas') config.target = 'tree';
    resumen.push(
      extra.alcance === 'todas'
        ? 'Contrafirma de todas las firmas del documento.'
        : 'Contrafirma de las últimas firmas (las que no tienen otra encima).',
    );
  }

  if (opciones.sello.activo && opciones.sello.url) {
    if (formato === 'pades' || formato === 'cades') {
      config.tsaURL = opciones.sello.url;
      if (opciones.sello.politica) config.tsaPolicy = opciones.sello.politica;
      if (formato === 'pades') config.tsType = '1';
      resumen.push(`Con sello de tiempo de ${new URL(opciones.sello.url).host}.`);
      if (!opciones.sello.politica)
        avisos.push(
          'AutoFirma necesita la política de la autoridad de sellado: indícala en opciones_sello_tiempo.',
        );
    } else {
      avisos.push(
        'AutoFirma solo añade sello de tiempo en PAdES y CAdES: esta firma irá sin sello.',
      );
    }
  }
  if (opciones.politica_age) {
    if (formato === 'pades' || formato === 'cades' || formato === 'xades') {
      Object.assign(config, POLITICA_AGE);
      if (formato === 'pades') config.signatureSubFilter = 'ETSI.CAdES.detached';
      resumen.push('Con la política de firma de la Administración General del Estado.');
    } else {
      avisos.push('La política de firma de la Administración no se aplica a este formato.');
    }
  }

  const salida = await rutaLibre(salidaPrevista(entrada, operacion, formato, xadesEnvuelta));
  resumen.unshift(
    `${operacion === 'firma' ? 'Firmar' : operacion === 'cofirma' ? 'Cofirmar' : 'Contrafirmar'} «${basename(entrada)}» en formato ${NOMBRE_FORMATO[formato]} (${opciones.algoritmo.toUpperCase()}).`,
    `El resultado se guardará como «${basename(salida)}», en la misma carpeta. El original no se toca.`,
  );
  return { operacion, entrada, salida, formato, config, resumen, avisos, fondo };
}
