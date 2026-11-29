import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { z } from 'zod';
import { ErrorExplicado, textoDeError } from '../../nucleo/errores.js';
import { crearPdfTexto } from '../../nucleo/informe-pdf.js';
import { comprobarRutaPermitida } from '../../nucleo/rutas.js';
import {
  TAMANO_MAXIMO_DOCUMENTO,
  verificarDocumento,
} from '../../nucleo/verificacion/verificar.js';
import { fecha } from '../certificados/comun.js';
import { definirHerramienta } from '../tipos.js';
import { argumentoArchivo, argumentoOriginal, URL_VALIDE, verificarArchivo } from './comun.js';
import { analizarDocumento, lineasAnalisis, veredictoGlobal } from './verificar_firma.js';

const EXTENSIONES = new Set([
  '.pdf',
  '.csig',
  '.p7s',
  '.p7m',
  '.xsig',
  '.xml',
  '.docx',
  '.xlsx',
  '.pptx',
  '.odt',
  '.ods',
  '.odp',
]);
const MAXIMO_LOTE = 200;

export const verificarLote = definirHerramienta({
  nombre: 'verificar_lote',
  titulo: 'Verificar los documentos de una carpeta',
  descripcion:
    'Revisa los documentos firmados de una carpeta (sin entrar en subcarpetas, hasta 200) y da un resumen: cuántos tienen firmas, cuáles han cambiado después de firmarse y cuáles tienen firmas incorrectas. ' +
    'Para ir rápido no consulta revocación ni lista de confianza: eso lo hace la verificación de cada documento. La carpeta tiene que ser una carpeta permitida; nada sale del equipo y no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    carpeta: z
      .string()
      .min(1)
      .max(1024)
      .describe('Carpeta con los documentos. Tiene que estar dentro de una carpeta permitida.'),
  },
  salida: {
    carpeta: z.string(),
    revisados: z.number().int(),
    documentos: z.array(
      z.object({
        archivo: z.string(),
        firmas: z.number().int(),
        resultado: z.enum([
          'correcto',
          'modificado',
          'firma_incorrecta',
          'sin_comprobar',
          'sin_firmas',
          'no_legible',
        ]),
        detalle: z.string().nullable(),
      }),
    ),
  },
  async ejecutar({ carpeta }, contexto) {
    const real = await comprobarRutaPermitida(
      carpeta,
      contexto.configuracion.configuracion.carpetas_permitidas,
    );
    const entradas = await readdir(real, { withFileTypes: true }).catch(() => {
      throw new ErrorExplicado(
        `No puedo abrir la carpeta «${basename(carpeta)}».`,
        'Comprueba que existe.',
      );
    });
    const archivos = entradas
      .filter((e) => e.isFile() && EXTENSIONES.has(extname(e.name).toLowerCase()))
      .map((e) => e.name)
      .sort()
      .slice(0, MAXIMO_LOTE);
    const documentos: {
      archivo: string;
      firmas: number;
      resultado:
        | 'correcto'
        | 'modificado'
        | 'firma_incorrecta'
        | 'sin_comprobar'
        | 'sin_firmas'
        | 'no_legible';
      detalle: string | null;
    }[] = [];
    for (const archivo of archivos) {
      const ruta = join(real, archivo);
      try {
        const info = await stat(ruta);
        if (info.size > TAMANO_MAXIMO_DOCUMENTO)
          throw new Error('Demasiado grande (más de 50 MB).');
        const d = await verificarDocumento(new Uint8Array(await readFile(ruta)));
        const f = d.firmas;
        const resultado =
          f.length === 0
            ? 'sin_firmas'
            : f.some((x) => x.integridad === 'modificado')
              ? 'modificado'
              : f.some((x) => x.firma_correcta === false)
                ? 'firma_incorrecta'
                : f.every((x) => x.firma_correcta === true && x.integridad === 'intacto')
                  ? 'correcto'
                  : 'sin_comprobar';
        documentos.push({
          archivo,
          firmas: f.length,
          resultado,
          detalle: f.find((x) => x.motivo && resultado !== 'correcto')?.motivo ?? null,
        });
      } catch (error) {
        // Archivos .xml o .pdf sin firmas o que no se pueden leer: se cuentan aparte.
        documentos.push({
          archivo,
          firmas: 0,
          resultado: 'no_legible',
          detalle: textoDeError(error).split('\n')[0] ?? null,
        });
      }
    }
    const cuenta = (r: string) => documentos.filter((d) => d.resultado === r).length;
    const lineas = [
      `Carpeta «${basename(real)}»: ${documentos.length} documento(s) revisado(s)${entradas.length > MAXIMO_LOTE ? ` (solo los ${MAXIMO_LOTE} primeros)` : ''}.`,
      `🟢 Firmas correctas y sin cambios: ${cuenta('correcto')}`,
      `🔴 Modificados después de firmar: ${cuenta('modificado')}`,
      `🔴 Con alguna firma incorrecta: ${cuenta('firma_incorrecta')}`,
      `🟡 Sin poder comprobar del todo: ${cuenta('sin_comprobar')}`,
      `⚪ Sin firmas o no legibles: ${cuenta('sin_firmas') + cuenta('no_legible')}`,
    ];
    const destacados = documentos.filter((d) =>
      ['modificado', 'firma_incorrecta'].includes(d.resultado),
    );
    if (destacados.length > 0) {
      lineas.push(
        '',
        'Revisa estos:',
        ...destacados.map((d) => `- ${d.archivo}: ${d.detalle ?? d.resultado}`),
      );
    }
    lineas.push(
      '',
      'Este resumen no consulta revocación ni lista de confianza. Para eso, verifica cada documento.',
    );
    return {
      texto: lineas.join('\n'),
      datos: { carpeta: basename(real), revisados: documentos.length, documentos },
    };
  },
});

/** Ruta libre junto al documento: «nombre.verificacion.txt», o con «-2», «-3»… si ya existe. */
async function rutaLibre(base: string, extension: string): Promise<string> {
  for (let n = 1; n < 1000; n++) {
    const ruta = `${base}.verificacion${n === 1 ? '' : `-${n}`}${extension}`;
    const existe = await stat(ruta).then(
      () => true,
      () => false,
    );
    if (!existe) return ruta;
  }
  throw new ErrorExplicado(
    'Hay demasiados informes con el mismo nombre en esa carpeta.',
    'Borra o mueve alguno.',
  );
}

export const informeVerificacion = definirHerramienta({
  nombre: 'informe_verificacion',
  titulo: 'Guardar un informe de verificación',
  descripcion:
    'Verifica un documento firmado (como «verificar_firma») y guarda el resultado en un archivo nuevo de texto o PDF junto al documento, para conservarlo o enviarlo. El informe incluye los datos completos de los firmantes, porque se queda en el equipo; en el chat solo se devuelve un resumen enmascarado. ' +
    'Antes de crear el archivo pregunta a la persona en una ventana del sistema; si no pulsa «Sí», no se crea nada. Nunca sobrescribe: si ya hay un informe con ese nombre, añade un número. Usa internet igual que «verificar_firma» (revocación y lista de confianza, desactivables).',
  tipo: 'modificacion',
  usa_red: true,
  entrada: {
    archivo: argumentoArchivo,
    documento_original: argumentoOriginal,
    formato: z
      .enum(['texto', 'pdf'])
      .default('pdf')
      .describe('Formato del informe: «pdf» o «texto» (.txt).'),
  },
  salida: { creado: z.boolean(), archivo: z.string().nullable(), resultado: z.string() },
  async ejecutar({ archivo, documento_original, formato }, contexto) {
    const { ruta, nombre, documento } = await verificarArchivo(
      archivo,
      documento_original,
      contexto,
    );
    const completo = await analizarDocumento(documento, contexto, true);
    const resultado = veredictoGlobal(completo);
    const extension = formato === 'pdf' ? '.pdf' : '.txt';
    const destino = await rutaLibre(join(dirname(ruta), basename(ruta, extname(ruta))), extension);
    const confirmado = await contexto.plataforma.confirmar(
      'DNIe y Certificados: informe de verificación',
      `Se va a crear el archivo «${basename(destino)}» con el informe de verificación de «${nombre}», en la misma carpeta.\n\nIncluye los datos completos de los firmantes.\n\n¿Quieres crearlo?`,
    );
    if (!confirmado) {
      return {
        texto:
          'No he creado el informe: no se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar).',
        datos: { creado: false, archivo: null, resultado },
      };
    }
    const lineas = [
      `Fecha del informe: ${fecha(contexto.ahora.toISOString())}`,
      `Archivo: ${nombre}`,
      '',
      ...lineasAnalisis(nombre, documento, completo),
      '',
      'Informe generado por DNIe y Certificados, un proyecto libre y no oficial.',
      `Para una validación oficial: ${URL_VALIDE}`,
    ];
    const titulo = 'Informe de verificación de firmas';
    const contenido =
      formato === 'pdf'
        ? crearPdfTexto(titulo, lineas)
        : Buffer.from(`${titulo}\n\n${lineas.join('\n')}\n`, 'utf8');
    // «wx»: falla si el archivo apareció entre medias, así nunca se sobrescribe nada.
    await writeFile(destino, contenido, { flag: 'wx' });
    return {
      texto: `He guardado el informe en «${basename(destino)}», junto al documento. Resultado: ${resultado === 'valida' ? 'todas las firmas son válidas' : resultado === 'no_valida' ? 'hay al menos una firma NO válida' : resultado === 'sin_firmas' ? 'el documento no tiene firmas' : 'no se ha podido confirmar todo'}.`,
      datos: { creado: true, archivo: basename(destino), resultado },
    };
  },
});
