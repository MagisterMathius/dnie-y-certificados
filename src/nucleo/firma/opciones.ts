import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { tieneControl } from '../autofirma.js';
import type { ConfiguracionCargada } from '../configuracion.js';
import { ESTILOS_FIRMA } from './apariencia.js';

/**
 * Opciones de firma y perfiles con nombre. Se guardan en «opciones-firma.json»,
 * junto a la configuración (que el servidor nunca toca). No guardan contraseñas:
 * AutoFirma admite contraseñas de PDF o de la autoridad de sellado, pero este
 * servidor nunca las pasa (norma 1 de CLAUDE.md).
 */

export const FORMATOS = ['auto', 'pades', 'cades', 'xades', 'facturae', 'ooxml', 'odf'] as const;
export type Formato = (typeof FORMATOS)[number];

/** Texto que irá a AutoFirma: sin saltos de línea ni la secuencia «\n», que separa sus opciones. */
const textoSeguro = (maximo: number) =>
  z
    .string()
    .max(maximo)
    .refine((t) => !tieneControl(t) && !t.includes('\\n'), {
      message: 'No puede llevar saltos de línea ni la secuencia «\\n».',
    });

/**
 * Texto de la firma visible: admite saltos de línea reales (AutoFirma los respeta y
 * no separan sus opciones), pero no otros caracteres de control ni la secuencia «\n».
 */
const textoVisible = z
  .string()
  .max(300)
  .refine((t) => !tieneControl(t.replace(/\r\n?/g, '\n'), true) && !t.includes('\\n'), {
    message:
      'Solo admite saltos de línea normales; no la secuencia «\\n» ni otros caracteres de control.',
  });

export const esquemaOpcionesPdf = z.object({
  /** Firma visible en la página (si no, invisible). */
  visible: z.boolean().default(false),
  /** Página: número (1 = primera, -1 = última), «all» o listas como «1,3» o «2-4». */
  pagina: z
    .string()
    .regex(/^(all|-?\d+(-\d+)?(,-?\d+(-\d+)?)*)$/)
    .default('-1'),
  /** Recuadro en puntos desde la esquina inferior izquierda (A4 mide 595 × 842). */
  posicion: z
    .object({
      x1: z.number().int().min(0).max(5000),
      y1: z.number().int().min(0).max(5000),
      x2: z.number().int().min(0).max(5000),
      y2: z.number().int().min(0).max(5000),
    })
    .default({ x1: 360, y1: 40, x2: 560, y2: 110 }),
  /**
   * Aspecto: «tinta» (pluma, mancha de tinta y trazo de colores, sin recuadro), «moderno»
   * (letra Helvética sobre un fondo claro con borde y una plumilla
   * tenue) o «sencillo» (la misma letra, sin fondo).
   */
  estilo: z.enum(ESTILOS_FIRMA).default('tinta'),
  /** Texto de la firma visible. Admite $$SUBJECTCN$$, $$SIGNDATE=dd/MM/yyyy$$, $$REASON$$… */
  texto: textoVisible.optional(),
  tamano_letra: z.number().int().min(6).max(30).optional(),
  /** Imagen JPEG de la rúbrica, dentro de una carpeta permitida. */
  imagen: textoSeguro(1024).optional(),
  motivo: textoSeguro(200).optional(),
  lugar: textoSeguro(200).optional(),
  contacto: textoSeguro(200).optional(),
  /** PAdES estándar (ETSI.CAdES.detached) en lugar del formato clásico de Acrobat. */
  pades_estandar: z.boolean().default(true),
});

export const esquemaOpcionesFirma = z.object({
  algoritmo: z.enum(['sha256', 'sha384', 'sha512']).default('sha256'),
  pdf: esquemaOpcionesPdf.prefault({}),
  /** CAdES: implícita (el documento va dentro de la firma) o explícita (aparte). */
  cades_modo: z.enum(['implicita', 'explicita']).default('implicita'),
  /** XAdES: envuelta (dentro del XML), envolvente (el documento dentro de la firma) o separada. */
  xades_modo: z.enum(['automatico', 'envuelta', 'envolvente', 'separada']).default('automatico'),
  sello: z
    .object({
      activo: z.boolean().default(false),
      url: z.string().url().max(500).optional(),
      politica: z
        .string()
        .regex(/^\d+(\.\d+)+$/)
        .optional(),
    })
    .prefault({}),
  /** Política de firma de la Administración General del Estado (AutoFirma: «FirmaAGE»). */
  politica_age: z.boolean().default(false),
});

export type OpcionesFirma = z.infer<typeof esquemaOpcionesFirma>;

const esquemaArchivo = z.object({
  actuales: esquemaOpcionesFirma.prefault({}),
  perfiles: z.record(z.string(), esquemaOpcionesFirma).default({}),
});

export type ArchivoOpcionesFirma = z.infer<typeof esquemaArchivo>;

export function rutaOpcionesFirma(configuracion: Pick<ConfiguracionCargada, 'ruta'>): string {
  return join(dirname(configuracion.ruta), 'opciones-firma.json');
}

export function opcionesPorDefecto(): OpcionesFirma {
  return esquemaOpcionesFirma.parse({});
}

export async function leerOpcionesFirma(ruta: string): Promise<ArchivoOpcionesFirma> {
  try {
    const r = esquemaArchivo.safeParse(JSON.parse(await readFile(ruta, 'utf8')));
    if (r.success) return r.data;
  } catch {
    // Sin archivo o dañado: valores por defecto.
  }
  return esquemaArchivo.parse({});
}

export async function guardarOpcionesFirma(
  ruta: string,
  datos: ArchivoOpcionesFirma,
): Promise<void> {
  await mkdir(dirname(ruta), { recursive: true });
  await writeFile(`${ruta}.tmp`, `${JSON.stringify(datos, null, 2)}\n`, 'utf8');
  await rename(`${ruta}.tmp`, ruta);
}

/** Nombre de perfil: letras, números, espacios y guiones (hasta 40). */
export const esquemaNombrePerfil = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[\p{L}\p{N} _-]+$/u, 'Solo letras, números, espacios y guiones.');

/** Opciones que se usan para una firma: las de un perfil o las actuales. */
export async function opcionesParaFirmar(
  configuracion: Pick<ConfiguracionCargada, 'ruta'>,
  perfil?: string,
): Promise<{ opciones: OpcionesFirma; origen: string }> {
  const datos = await leerOpcionesFirma(rutaOpcionesFirma(configuracion));
  if (perfil) {
    const encontrado = Object.entries(datos.perfiles).find(
      ([nombre]) => nombre.toLowerCase() === perfil.trim().toLowerCase(),
    );
    if (!encontrado) {
      const disponibles = Object.keys(datos.perfiles);
      throw new Error(
        disponibles.length
          ? `No existe el perfil «${perfil}». Perfiles guardados: ${disponibles.join(', ')}.`
          : `No existe el perfil «${perfil}» y todavía no hay ninguno guardado.`,
      );
    }
    return { opciones: encontrado[1], origen: `perfil «${encontrado[0]}»` };
  }
  return { opciones: datos.actuales, origen: 'opciones actuales' };
}
