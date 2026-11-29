import { stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { crearCsv } from '../../nucleo/csv.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { rutaLibre } from '../../nucleo/firma/plan.js';
import { leerRegistroFirmas, rutaRegistroFirmas } from '../../nucleo/registro-firmas.js';
import { comprobarRutaPermitida } from '../../nucleo/rutas.js';
import type { Contexto } from '../tipos.js';
import { definirHerramienta } from '../tipos.js';
import { fechaHora } from '../verificacion/comun.js';

/**
 * Historial local de firmas (registro-firmas.jsonl, junto a la configuración). Solo
 * guarda fecha, operación, formato, resultado, nombres de archivo e identificador
 * corto, emisor y uso del certificado: nunca contenidos, nombres del titular ni DNI.
 */

const OPERACION: Record<string, string> = {
  prueba: 'firma de prueba',
  firma: 'firma',
  cofirma: 'cofirma',
  contrafirma: 'contrafirma',
};

const argumentoDesde = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .describe('Solo desde esta fecha, en formato AAAA-MM-DD (por ejemplo, 2026-01-01).');

async function anotaciones(contexto: Contexto, desde?: string) {
  const todas = await leerRegistroFirmas(rutaRegistroFirmas(contexto.configuracion));
  return desde ? todas.filter((a) => a.fecha >= desde) : todas;
}

const esquemaAnotacion = z.object({
  fecha: z.string(),
  operacion: z.string(),
  formato: z.string(),
  resultado: z.string(),
  documento: z.string().nullable(),
  archivo_resultado: z.string().nullable(),
  certificado: z
    .object({ id: z.string(), emisor: z.string(), uso_dnie: z.string().nullable() })
    .nullable(),
});

export const registroFirmas = definirHerramienta({
  nombre: 'registro_firmas',
  titulo: 'Historial de firmas',
  descripcion:
    'Muestra el historial local de firmas hechas con este servidor: cuándo, qué operación, formato, resultado, qué documento y dónde quedó el resultado, y qué certificado se usó (identificador corto y emisor). No guarda ni muestra contenidos, nombres del titular ni DNI. Solo lee un archivo del equipo; no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    limite: z
      .number()
      .int()
      .min(1)
      .max(500)
      .default(20)
      .describe(
        'Cuántas anotaciones mostrar, de la más reciente a la más antigua (20 por defecto).',
      ),
    desde: argumentoDesde,
  },
  salida: { total: z.number().int(), anotaciones: z.array(esquemaAnotacion) },
  async ejecutar({ limite, desde }, contexto) {
    const todas = await anotaciones(contexto, desde);
    const ultimas = todas.slice(-limite).reverse();
    const lineas = ultimas.map(
      (a) =>
        `- ${fechaHora(a.fecha)} · ${OPERACION[a.operacion] ?? a.operacion} ${a.formato.toUpperCase()} · ${a.resultado === 'firmada' ? 'hecha' : 'no completada'}${a.documento ? ` · «${a.documento}»` : ''}${a.archivo_resultado ? ` → «${a.archivo_resultado}»` : ''}${a.certificado ? ` · certificado ${a.certificado.id} (${a.certificado.emisor})` : ''}`,
    );
    return {
      texto:
        todas.length === 0
          ? 'Todavía no hay ninguna firma en el historial.'
          : [
              `Historial de firmas: ${todas.length} anotación(es)${desde ? ` desde ${desde}` : ''}; ${ultimas.length === todas.length ? 'todas' : ultimas.length === 1 ? 'la más reciente' : `las ${ultimas.length} más recientes`}:`,
              ...lineas,
            ].join('\n'),
      datos: { total: todas.length, anotaciones: ultimas },
    };
  },
});

export const exportarRegistro = definirHerramienta({
  nombre: 'exportar_registro',
  titulo: 'Exportar el historial de firmas a CSV',
  descripcion:
    'Guarda el historial local de firmas en un archivo CSV nuevo (para Excel o LibreOffice) dentro de una carpeta permitida. Antes de crearlo pregunta a la persona en una ventana del sistema; si no pulsa «Sí», no se crea nada. Nunca sobrescribe: si ya existe, añade un número. No se conecta a internet.',
  tipo: 'modificacion',
  usa_red: false,
  entrada: {
    carpeta: z
      .string()
      .min(1)
      .max(1024)
      .describe('Carpeta donde guardar el CSV. Tiene que ser una carpeta permitida.'),
    desde: argumentoDesde,
  },
  salida: { creado: z.boolean(), archivo: z.string().nullable(), filas: z.number().int() },
  async ejecutar({ carpeta, desde }, contexto) {
    const real = await comprobarRutaPermitida(
      carpeta,
      contexto.configuracion.configuracion.carpetas_permitidas,
    );
    if (!(await stat(real).catch(() => null))?.isDirectory()) {
      throw new ErrorExplicado(`«${carpeta}» no es una carpeta.`, 'Indica una carpeta permitida.');
    }
    const todas = await anotaciones(contexto, desde);
    if (todas.length === 0) {
      return {
        texto: 'No hay nada que exportar: el historial de firmas está vacío.',
        datos: { creado: false, archivo: null, filas: 0 },
      };
    }
    const dia = contexto.ahora.toISOString().slice(0, 10);
    const destino = await rutaLibre(join(real, `registro-firmas-${dia}.csv`));
    const confirmado = await contexto.plataforma.confirmar(
      'DNIe y Certificados: exportar historial',
      `Se va a crear el archivo «${basename(destino)}» con ${todas.length} anotación(es) del historial de firmas, en la carpeta «${basename(real)}».\n\nIncluye fechas, nombres de archivo e identificadores de certificado; no incluye contenidos, nombres del titular ni DNI.\n\n¿Quieres crearlo?`,
    );
    if (!confirmado) {
      return {
        texto:
          'No he creado el archivo: no se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar).',
        datos: { creado: false, archivo: null, filas: 0 },
      };
    }
    const csv = crearCsv(
      [
        'fecha',
        'operacion',
        'formato',
        'resultado',
        'documento',
        'archivo_resultado',
        'certificado_id',
        'emisor',
        'uso_dnie',
      ],
      todas.map((a) => [
        a.fecha,
        a.operacion,
        a.formato,
        a.resultado,
        a.documento,
        a.archivo_resultado,
        a.certificado?.id,
        a.certificado?.emisor,
        a.certificado?.uso_dnie,
      ]),
    );
    // «wx»: falla si el archivo apareció entre medias, así nunca se sobrescribe nada.
    await writeFile(destino, csv, { flag: 'wx' });
    return {
      texto: `He guardado el historial (${todas.length} anotación(es)) en «${basename(destino)}».`,
      datos: { creado: true, archivo: basename(destino), filas: todas.length },
    };
  },
});
