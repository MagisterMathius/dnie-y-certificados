import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { z } from 'zod';
import { leerCertificado } from '../../nucleo/certificado.js';
import { enmascararDocumento, enmascararTexto } from '../../nucleo/enmascarar.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { identificarJustificante as identificar } from '../../nucleo/justificante.js';
import { textoDePdf } from '../../nucleo/texto-pdf.js';
import { esPdf } from '../../nucleo/verificacion/pdf.js';
import type { FirmaVerificada } from '../../nucleo/verificacion/tipos.js';
import {
  TAMANO_MAXIMO_DOCUMENTO,
  verificarDocumento,
} from '../../nucleo/verificacion/verificar.js';
import { argumentoDatosCompletos } from '../certificados/comun.js';
import { archivoPermitido } from '../firma/comun.js';
import { definirHerramienta } from '../tipos.js';
import { fechaHora } from '../verificacion/comun.js';

/** Páginas que se leen: los datos del registro van al principio (a veces, en la última hoja de un envío corto). */
const PAGINAS = 5;

type EstadoFirma = 'sin_firma' | 'intacto' | 'modificado' | 'no_comprobado';

function estadoFirma(firmas: FirmaVerificada[] | null): EstadoFirma {
  if (firmas === null) return 'no_comprobado';
  if (firmas.length === 0) return 'sin_firma';
  if (firmas.some((f) => f.integridad === 'modificado')) return 'modificado';
  return firmas.every((f) => f.integridad === 'intacto' && f.firma_correcta === true)
    ? 'intacto'
    : 'no_comprobado';
}

/** Organismos de los sellos electrónicos que firman (nunca nombres de personas). */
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

export const identificarJustificante = definirHerramienta({
  nombre: 'identificar_justificante',
  titulo: 'Leer los datos de un justificante',
  descripcion:
    'Lee un justificante de registro en PDF (de una sede o un registro electrónico) y saca el organismo, el número de registro, la fecha y el código seguro de verificación (CSV). Busca esos datos en el texto por sus etiquetas habituales; si el texto no dice el organismo, lo toma del sello electrónico que firma el justificante. También dice si el PDF está firmado y si ha cambiado desde que se firmó, sin comprobar revocación ni confianza. Por defecto el CSV sale enmascarado, porque con él se puede descargar el documento completo de la sede, y el asunto no se muestra, porque puede llevar datos personales; los dos se muestran si se piden los datos completos. Cada sede escribe sus justificantes a su manera: si no encuentra un dato, lo dice. No lee PDF escaneados (sin texto). No cambia el archivo. El archivo tiene que estar en una carpeta permitida; no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    archivo: z
      .string()
      .min(1)
      .max(1024)
      .describe('Ruta del justificante en PDF. Tiene que estar dentro de una carpeta permitida.'),
    mostrar_datos_completos: argumentoDatosCompletos.describe(
      'Mostrar el CSV completo y el asunto del justificante, que puede llevar datos personales. Solo si la persona lo pide expresamente.',
    ),
  },
  salida: {
    archivo: z.string(),
    es_justificante: z.boolean(),
    titulo: z.string().nullable(),
    organismo: z.string().nullable(),
    organismo_segun: z.enum(['texto', 'sello', 'cabecera']).nullable(),
    numero_registro: z.string().nullable(),
    fecha: z.string().nullable(),
    fecha_texto: z.string().nullable(),
    fecha_segun: z.enum(['texto', 'sello_tiempo', 'firma']).nullable(),
    csv: z.string().nullable(),
    asunto: z.string().nullable(),
    firma: z.enum(['sin_firma', 'intacto', 'modificado', 'no_comprobado']),
    sellos: z.array(z.string()),
    avisos: z.array(z.string()),
  },
  async ejecutar({ archivo, mostrar_datos_completos }, contexto) {
    const ruta = await archivoPermitido(archivo, contexto);
    const nombre = basename(ruta);
    if ((await stat(ruta)).size > TAMANO_MAXIMO_DOCUMENTO) {
      throw new ErrorExplicado(
        `«${nombre}» es demasiado grande para leerlo aquí (más de 50 MB).`,
        'Los justificantes suelen ocupar mucho menos: comprueba que es el archivo correcto.',
      );
    }
    const datos = new Uint8Array(await readFile(ruta));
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

    const leido = identificar(lineas);
    const sellos = firmas ? sellosDe(firmas) : [];
    const avisos: string[] = [];
    if (lineas.length === 0) {
      avisos.push(
        'El PDF no tiene texto que se pueda leer (puede ser una imagen escaneada), así que no puedo sacar sus datos.',
      );
    }

    const [organismo, organismoSegun] = leido.organismo
      ? [leido.organismo, 'texto' as const]
      : sellos[0]
        ? [sellos[0], 'sello' as const]
        : leido.organismo_en_cabecera
          ? [leido.organismo_en_cabecera, 'cabecera' as const]
          : [null, null];

    // Si el texto no dice la fecha, la del sello de tiempo o, en último caso, la que declara la firma.
    const primera = firmas?.[0];
    const [fecha, fechaTexto, fechaSegun] = leido.fecha
      ? [leido.fecha, leido.fecha_texto, 'texto' as const]
      : primera?.sello?.fecha
        ? [primera.sello.fecha, fechaHora(primera.sello.fecha), 'sello_tiempo' as const]
        : primera?.fecha_declarada
          ? [primera.fecha_declarada, fechaHora(primera.fecha_declarada), 'firma' as const]
          : [null, null, null];

    const esJustificante = Boolean(
      leido.numero_registro || leido.csv || (leido.titulo && /registro/i.test(leido.titulo)),
    );
    if (!esJustificante && lineas.length > 0) {
      avisos.push(
        'No parece un justificante de registro de una administración: no encuentro número de registro ni código seguro de verificación.',
      );
    }
    const firma = estadoFirma(firmas);
    if (firma === 'modificado') {
      avisos.push(
        'El PDF ha cambiado después de firmarse: sus datos pueden no ser los originales. Pide otra copia en la sede (con el CSV, si lo tiene).',
      );
    }

    const ocultar = (t: string | null) =>
      t === null ? null : mostrar_datos_completos ? t : enmascararTexto(t);
    const csv = leido.csv
      ? mostrar_datos_completos
        ? leido.csv
        : enmascararDocumento(leido.csv)
      : null;
    const asunto = mostrar_datos_completos ? leido.asunto : null;

    const resultado = {
      archivo: nombre,
      es_justificante: esJustificante,
      titulo: ocultar(leido.titulo),
      organismo: ocultar(organismo),
      organismo_segun: organismoSegun,
      numero_registro: leido.numero_registro,
      fecha,
      fecha_texto: fechaTexto,
      fecha_segun: fechaSegun,
      csv,
      asunto,
      firma,
      sellos,
      avisos,
    };

    const segunOrganismo = {
      texto: 'según el texto',
      sello: 'según el sello electrónico que lo firma',
      cabecera: 'según la cabecera del documento',
    } as const;
    const segunFecha = {
      texto: 'según el texto',
      sello_tiempo: 'según el sello de tiempo de la firma',
      firma: 'según la firma; no está garantizada',
    } as const;
    const textoFirma: Record<EstadoFirma, string> = {
      sin_firma: 'el PDF no tiene firma electrónica.',
      intacto: `firmado${sellos.length ? ` con el sello de ${sellos.map((s) => `«${s}»`).join(' y ')}` : ''}; no ha cambiado desde que se firmó (no se comprueban la revocación ni la confianza).`,
      modificado: '🔴 ha cambiado después de firmarse.',
      no_comprobado: 'no he podido comprobar su firma.',
    };
    const lineasTexto = [
      esJustificante
        ? `🟢 «${nombre}» es un justificante de registro${resultado.titulo ? ` («${resultado.titulo}»)` : ''}:`
        : `🟡 «${nombre}»${resultado.titulo ? ` («${resultado.titulo}»)` : ''}:`,
      resultado.organismo && organismoSegun
        ? `- Organismo: ${resultado.organismo} (${segunOrganismo[organismoSegun]}).`
        : '- No encuentro el organismo.',
      leido.numero_registro
        ? `- Número de registro: ${leido.numero_registro}`
        : '- No encuentro el número de registro.',
      fechaTexto && fechaSegun
        ? `- Fecha: ${fechaTexto} (${segunFecha[fechaSegun]}).`
        : '- No encuentro la fecha.',
      csv
        ? `- Código seguro de verificación (CSV): ${csv}${mostrar_datos_completos ? '' : ' (enmascarado: con él se puede descargar el documento completo de la sede)'}`
        : '- No encuentro el código seguro de verificación (CSV).',
      ...(asunto ? [`- Asunto: ${asunto}`] : []),
      `- Firma: ${textoFirma[firma]}`,
      ...avisos.map((a) => `Aviso: ${a}`),
    ];
    return { texto: lineasTexto.join('\n'), datos: resultado };
  },
});
