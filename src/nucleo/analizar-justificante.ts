import { leerCertificado } from './certificado.js';
import { ErrorExplicado } from './errores.js';
import { identificarJustificante } from './justificante.js';
import { textoDePdf } from './texto-pdf.js';
import { esPdf } from './verificacion/pdf.js';
import type { FirmaVerificada } from './verificacion/tipos.js';
import { verificarDocumento } from './verificacion/verificar.js';

/**
 * Análisis completo de un justificante en PDF: su texto (organismo, número de
 * registro, fecha, CSV, asunto) y sus firmas (sellos electrónicos y si ha
 * cambiado). Sin red. Lo usan `identificar_justificante`, `renombrar_justificantes`
 * y `archivar_en_paperless`; cada herramienta decide qué enmascara.
 */

/** Páginas que se leen: los datos del registro van al principio (a veces, en la última hoja). */
const PAGINAS = 5;

export type EstadoFirma = 'sin_firma' | 'intacto' | 'modificado' | 'no_comprobado';

export interface AnalisisJustificante {
  es_justificante: boolean;
  /** El PDF tiene texto (no es solo una imagen escaneada). */
  tiene_texto: boolean;
  titulo: string | null;
  organismo: string | null;
  organismo_segun: 'texto' | 'sello' | 'cabecera' | null;
  numero_registro: string | null;
  fecha: string | null;
  fecha_texto: string | null;
  fecha_segun: 'texto' | 'sello_tiempo' | 'firma' | null;
  csv: string | null;
  /** Puede llevar datos personales. */
  asunto: string | null;
  firma: EstadoFirma;
  /** Organismos de los sellos electrónicos que firman (nunca nombres de personas). */
  sellos: string[];
}

function estadoFirma(firmas: FirmaVerificada[] | null): EstadoFirma {
  if (firmas === null) return 'no_comprobado';
  if (firmas.length === 0) return 'sin_firma';
  if (firmas.some((f) => f.integridad === 'modificado')) return 'modificado';
  return firmas.every((f) => f.integridad === 'intacto' && f.firma_correcta === true)
    ? 'intacto'
    : 'no_comprobado';
}

function sellosDe(firmas: FirmaVerificada[]): string[] {
  const sellos: string[] = [];
  for (const f of firmas) {
    if (!f.certificado) continue;
    try {
      const c = leerCertificado(f.certificado);
      if (c.tipo !== 'sello' && c.tipo !== 'sede') continue;
      const nombre = c.titular.organizacion ?? c.titular.nombre_comun;
      if (nombre && !sellos.includes(nombre)) sellos.push(nombre);
    } catch {
      // Un certificado que no se puede leer no aporta organismo.
    }
  }
  return sellos;
}

/** «15/07/2026 20:44 UTC», para las fechas que vienen de una firma. */
function fechaHoraUtc(iso: string): string {
  const d = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())} UTC`;
}

export interface ResumenFirmas {
  firma: EstadoFirma;
  sellos: string[];
  fecha: string | null;
  fecha_texto: string | null;
  fecha_segun: 'sello_tiempo' | 'firma' | null;
}

/**
 * Lo que dicen las firmas de un documento: si ha cambiado, los organismos de sus
 * sellos y la fecha (la del sello de tiempo o, si no hay, la que declara la firma).
 */
export function resumenFirmas(firmas: FirmaVerificada[] | null): ResumenFirmas {
  const primera = firmas?.[0];
  const [fecha, fechaTexto, fechaSegun] = primera?.sello?.fecha
    ? [primera.sello.fecha, fechaHoraUtc(primera.sello.fecha), 'sello_tiempo' as const]
    : primera?.fecha_declarada
      ? [primera.fecha_declarada, fechaHoraUtc(primera.fecha_declarada), 'firma' as const]
      : [null, null, null];
  return {
    firma: estadoFirma(firmas),
    sellos: firmas ? sellosDe(firmas) : [],
    fecha,
    fecha_texto: fechaTexto,
    fecha_segun: fechaSegun,
  };
}

/** Analiza un justificante en PDF. Lanza `ErrorExplicado` si no es PDF o no se puede leer. */
export async function analizarJustificante(
  datos: Uint8Array,
  nombre: string,
): Promise<AnalisisJustificante> {
  if (!esPdf(datos)) {
    throw new ErrorExplicado(
      `«${nombre}» no es un PDF, y los justificantes que sé leer son PDF.`,
      'Descarga el justificante en PDF desde la sede donde hiciste el trámite.',
    );
  }
  let firmas: FirmaVerificada[] | null = null;
  try {
    firmas = (await verificarDocumento(datos)).firmas;
  } catch {
    firmas = null;
  }
  let lineas: string[];
  try {
    lineas = (await textoDePdf(datos, { paginas: PAGINAS })).flat();
  } catch (error) {
    throw new ErrorExplicado(
      `No puedo leer el texto de «${nombre}»: el PDF está dañado o protegido.`,
      'Ábrelo en un lector de PDF para comprobar que se ve bien, o descárgalo de nuevo de la sede.',
      { cause: error },
    );
  }

  const leido = identificarJustificante(lineas);
  const deFirmas = resumenFirmas(firmas);
  const sellos = deFirmas.sellos;
  const [organismo, organismoSegun] = leido.organismo
    ? [leido.organismo, 'texto' as const]
    : sellos[0]
      ? [sellos[0], 'sello' as const]
      : leido.organismo_en_cabecera
        ? [leido.organismo_en_cabecera, 'cabecera' as const]
        : [null, null];
  const [fecha, fechaTexto, fechaSegun] = leido.fecha
    ? [leido.fecha, leido.fecha_texto, 'texto' as const]
    : [deFirmas.fecha, deFirmas.fecha_texto, deFirmas.fecha_segun];

  return {
    es_justificante: Boolean(
      leido.numero_registro || leido.csv || (leido.titulo && /registro/i.test(leido.titulo)),
    ),
    tiene_texto: lineas.length > 0,
    titulo: leido.titulo,
    organismo,
    organismo_segun: organismoSegun,
    numero_registro: leido.numero_registro,
    fecha,
    fecha_texto: fechaTexto,
    fecha_segun: fechaSegun,
    csv: leido.csv,
    asunto: leido.asunto,
    firma: deFirmas.firma,
    sellos,
  };
}
