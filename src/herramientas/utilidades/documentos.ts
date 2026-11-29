import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { z } from 'zod';
import { ErrorExplicado } from '../../nucleo/errores.js';
import {
  ALGORITMOS_HUELLA,
  calcularHuella,
  esObsoleto,
  leerHuella,
  NOMBRE_ALGORITMO,
} from '../../nucleo/huellas.js';
import { analizarPdfParaFirmar } from '../../nucleo/preparar-pdf.js';
import { archivoPermitido } from '../firma/comun.js';
import { definirHerramienta } from '../tipos.js';

const argumentoArchivo = z
  .string()
  .min(1)
  .max(1024)
  .describe('Ruta del archivo. Tiene que estar dentro de una carpeta permitida.');

const LOCAL =
  'El archivo tiene que estar en una carpeta permitida; no sale del equipo y no se conecta a internet.';

const AVISO_OBSOLETO =
  'SHA-1 y MD5 ya no se consideran seguros: sirven para comparar con justificantes antiguos, no como prueba fuerte.';

export const huellaDocumento = definirHerramienta({
  nombre: 'huella_documento',
  titulo: 'Huella de un archivo',
  descripcion: `Calcula la huella (hash) de un archivo: SHA-256 por defecto, o SHA-384, SHA-512, SHA-1 o MD5. Devuelve la huella en hexadecimal y en Base64, que son las formas en que suelen aparecer en los justificantes. No cambia el archivo. ${LOCAL}`,
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    archivo: argumentoArchivo,
    algoritmo: z
      .enum(ALGORITMOS_HUELLA)
      .default('sha256')
      .describe('Algoritmo: «sha256» (por defecto), «sha384», «sha512», «sha1» o «md5».'),
  },
  salida: {
    archivo: z.string(),
    tamano_bytes: z.number().int(),
    algoritmo: z.enum(ALGORITMOS_HUELLA),
    hexadecimal: z.string(),
    base64: z.string(),
  },
  async ejecutar({ archivo, algoritmo }, contexto) {
    const ruta = await archivoPermitido(archivo, contexto);
    const huella = await calcularHuella(ruta, algoritmo);
    const { size } = await stat(ruta);
    const datos = {
      archivo: basename(ruta),
      tamano_bytes: size,
      algoritmo,
      hexadecimal: huella.toString('hex'),
      base64: huella.toString('base64'),
    };
    return {
      texto: [
        `Huella ${NOMBRE_ALGORITMO[algoritmo]} de «${datos.archivo}» (${size} bytes):`,
        `- Hexadecimal: ${datos.hexadecimal}`,
        `- Base64: ${datos.base64}`,
        ...(esObsoleto(algoritmo) ? [`Aviso: ${AVISO_OBSOLETO}`] : []),
      ].join('\n'),
      datos,
    };
  },
});

export const compararHuella = definirHerramienta({
  nombre: 'comparar_huella',
  titulo: 'Comparar un archivo con una huella',
  descripcion: `Comprueba si un archivo coincide con una huella dada (por ejemplo, la que aparece en un justificante), en hexadecimal o en Base64. Reconoce el algoritmo por la longitud de la huella (MD5, SHA-1, SHA-256, SHA-384 o SHA-512). No cambia el archivo. ${LOCAL}`,
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    archivo: argumentoArchivo,
    huella: z
      .string()
      .min(16)
      .max(300)
      .describe(
        'Huella esperada, en hexadecimal (se ignoran espacios, dos puntos y guiones) o en Base64.',
      ),
  },
  salida: {
    archivo: z.string(),
    coincide: z.boolean(),
    algoritmo: z.enum(ALGORITMOS_HUELLA),
    huella_calculada: z.string(),
  },
  async ejecutar({ archivo, huella }, contexto) {
    const esperada = leerHuella(huella);
    if (!esperada?.algoritmo) {
      throw new ErrorExplicado(
        'No reconozco esa huella: no es hexadecimal ni Base64 de una longitud conocida (MD5, SHA-1, SHA-256, SHA-384 o SHA-512).',
        'Cópiala completa del justificante, sin otros textos alrededor.',
      );
    }
    const ruta = await archivoPermitido(archivo, contexto);
    const calculada = await calcularHuella(ruta, esperada.algoritmo);
    const coincide = calculada.equals(esperada.bytes);
    const forma =
      esperada.forma === 'hexadecimal' ? calculada.toString('hex') : calculada.toString('base64');
    const nombre = NOMBRE_ALGORITMO[esperada.algoritmo];
    return {
      texto: [
        coincide
          ? `🟢 Coincide: «${basename(ruta)}» tiene exactamente esa huella ${nombre}. Es el mismo archivo, byte a byte.`
          : `🔴 No coincide: la huella ${nombre} de «${basename(ruta)}» es otra (${forma}). No es el mismo archivo, o la huella corresponde a otra cosa.`,
        ...(esObsoleto(esperada.algoritmo) ? [`Aviso: ${AVISO_OBSOLETO}`] : []),
      ].join('\n'),
      datos: {
        archivo: basename(ruta),
        coincide,
        algoritmo: esperada.algoritmo,
        huella_calculada: forma,
      },
    };
  },
});

export const prepararPdf = definirHerramienta({
  nombre: 'preparar_pdf',
  titulo: 'Comprobar si un PDF se puede firmar',
  descripcion: `Comprueba si un PDF se puede firmar con AutoFirma: que sea un PDF, que no esté protegido con contraseña, que no tenga una firma de certificación que prohíba cambios, y si ya tiene firmas o declara ser PDF/A. Solo lee su estructura: no lo abre con contraseña ni lo cambia. ${LOCAL}`,
  tipo: 'lectura',
  usa_red: false,
  entrada: { archivo: argumentoArchivo },
  salida: {
    archivo: z.string(),
    se_puede_firmar: z.boolean(),
    version: z.string().nullable(),
    cifrado: z.boolean(),
    firmas: z.number().int(),
    certificacion: z.number().int().nullable(),
    pdfa: z.string().nullable(),
    problemas: z.array(z.string()),
    avisos: z.array(z.string()),
  },
  async ejecutar({ archivo }, contexto) {
    const ruta = await archivoPermitido(archivo, contexto);
    const a = analizarPdfParaFirmar(new Uint8Array(await readFile(ruta)));
    const nombre = basename(ruta);
    const { es_pdf: _esPdf, ...resto } = a;
    return {
      texto: [
        a.se_puede_firmar
          ? `🟢 «${nombre}» se puede firmar${a.version ? ` (PDF ${a.version})` : ''}.`
          : `🔴 «${nombre}» no se puede firmar tal como está:`,
        ...a.problemas.map((p) => `- ${p}`),
        ...a.avisos.map((p) => `- ${p}`),
      ].join('\n'),
      datos: { archivo: nombre, ...resto },
    };
  },
});
