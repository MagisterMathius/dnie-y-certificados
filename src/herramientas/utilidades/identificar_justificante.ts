import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { z } from 'zod';
import { analizarJustificante, type EstadoFirma } from '../../nucleo/analizar-justificante.js';
import { enmascararDocumento, enmascararTexto } from '../../nucleo/enmascarar.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { TAMANO_MAXIMO_DOCUMENTO } from '../../nucleo/verificacion/verificar.js';
import { argumentoDatosCompletos } from '../certificados/comun.js';
import { archivoPermitido } from '../firma/comun.js';
import { definirHerramienta } from '../tipos.js';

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
    const analisis = await analizarJustificante(datos, nombre);
    const avisos: string[] = [];
    if (!analisis.tiene_texto) {
      avisos.push(
        'El PDF no tiene texto que se pueda leer (puede ser una imagen escaneada), así que no puedo sacar sus datos.',
      );
    } else if (!analisis.es_justificante) {
      avisos.push(
        'No parece un justificante de registro de una administración: no encuentro número de registro ni código seguro de verificación.',
      );
    }
    if (analisis.firma === 'modificado') {
      avisos.push(
        'El PDF ha cambiado después de firmarse: sus datos pueden no ser los originales. Pide otra copia en la sede (con el CSV, si lo tiene).',
      );
    }
    const {
      organismo,
      organismo_segun: organismoSegun,
      fecha,
      fecha_texto: fechaTexto,
      fecha_segun: fechaSegun,
      firma,
      sellos,
      es_justificante: esJustificante,
    } = analisis;
    const leido = analisis;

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
