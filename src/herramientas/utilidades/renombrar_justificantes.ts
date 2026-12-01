import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { analizarJustificante } from '../../nucleo/analizar-justificante.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import {
  extensionDe,
  MARCADORES,
  marcadoresDesconocidos,
  nombreLibre,
  nombreSegunPatron,
  PATRON_POR_DEFECTO,
  renombrarSinSobrescribir,
} from '../../nucleo/nombre-justificante.js';
import { comprobarRutaPermitida } from '../../nucleo/rutas.js';
import { TAMANO_MAXIMO_DOCUMENTO } from '../../nucleo/verificacion/verificar.js';
import { definirHerramienta } from '../tipos.js';

/** Justificantes que se miran como máximo en una carpeta. */
const MAXIMO_ARCHIVOS = 100;
/** Cambios que se enseñan en la ventana de confirmación. */
const EN_VENTANA = 15;

interface Cambio {
  antes: string;
  despues: string;
}

export const renombrarJustificantes = definirHerramienta({
  nombre: 'renombrar_justificantes',
  titulo: 'Renombrar justificantes',
  descripcion: `Da un nombre claro a los justificantes de registro en PDF de una carpeta permitida, a partir de sus datos (por defecto «${PATRON_POR_DEFECTO}», por ejemplo «2026-07-15 - Agencia Municipal Tributaria - 2026018578.pdf»). Lee cada PDF como identificar_justificante y solo cambia los que son justificantes y tienen todos los datos del patrón; los demás los deja como están y dice por qué. Antes de renombrar enseña la lista de cambios en una ventana del sistema; si la persona no pulsa «Sí», no cambia nada. No cambia el contenido de los archivos, no mira subcarpetas y nunca pisa otro archivo: si el nombre ya existe, añade un número. No se conecta a internet.`,
  tipo: 'modificacion',
  usa_red: false,
  entrada: {
    carpeta: z
      .string()
      .min(1)
      .max(1024)
      .describe('Carpeta con los justificantes en PDF. Tiene que ser una carpeta permitida.'),
    patron: z
      .string()
      .min(3)
      .max(120)
      .default(PATRON_POR_DEFECTO)
      .describe(
        `Patrón del nombre nuevo, sin extensión. Marcadores: {fecha} (AAAA-MM-DD), {organismo}, {numero} (de registro) y {tramite} (las primeras palabras del asunto). {tramite} puede llevar datos personales (direcciones, salud…): úsalo solo si la persona lo pide. Por defecto, «${PATRON_POR_DEFECTO}».`,
      ),
  },
  salida: {
    renombrado: z.boolean(),
    cambios: z.array(z.object({ antes: z.string(), despues: z.string() })),
    sin_cambiar: z.array(z.object({ archivo: z.string(), motivo: z.string() })),
    fallidos: z.array(z.object({ archivo: z.string(), motivo: z.string() })),
  },
  async ejecutar({ carpeta, patron }, contexto) {
    const desconocidos = marcadoresDesconocidos(patron);
    if (desconocidos.length > 0) {
      throw new ErrorExplicado(
        `El patrón tiene marcadores que no conozco: ${desconocidos.map((m) => `{${m}}`).join(', ')}.`,
        `Usa solo ${MARCADORES.map((m) => `{${m}}`).join(', ')}.`,
      );
    }
    if (!/\{(fecha|numero)\}/.test(patron)) {
      throw new ErrorExplicado(
        'El patrón tiene que llevar {fecha} o {numero}; si no, varios justificantes acabarían con el mismo nombre.',
        `Por ejemplo: «${PATRON_POR_DEFECTO}».`,
      );
    }
    const real = await comprobarRutaPermitida(
      carpeta,
      contexto.configuracion.configuracion.carpetas_permitidas,
    );
    if (!(await stat(real).catch(() => null))?.isDirectory()) {
      throw new ErrorExplicado(`«${carpeta}» no es una carpeta.`, 'Indica una carpeta permitida.');
    }
    const pdfs = (await readdir(real, { withFileTypes: true }))
      .filter((e) => e.isFile() && extensionDe(e.name) === '.pdf')
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, 'es'));

    const sinCambiar: { archivo: string; motivo: string }[] = [];
    if (pdfs.length > MAXIMO_ARCHIVOS) {
      for (const n of pdfs.slice(MAXIMO_ARCHIVOS)) {
        sinCambiar.push({
          archivo: n,
          motivo: `solo se miran ${MAXIMO_ARCHIVOS} archivos cada vez`,
        });
      }
    }

    // Plan: se calcula entero antes de preguntar, sin tocar nada.
    const cambios: Cambio[] = [];
    const reservados = new Set<string>();
    for (const nombre of pdfs.slice(0, MAXIMO_ARCHIVOS)) {
      const ruta = join(real, nombre);
      try {
        if ((await stat(ruta)).size > TAMANO_MAXIMO_DOCUMENTO) {
          sinCambiar.push({ archivo: nombre, motivo: 'ocupa más de 50 MB' });
          continue;
        }
        const a = await analizarJustificante(new Uint8Array(await readFile(ruta)), nombre);
        if (!a.tiene_texto) {
          sinCambiar.push({ archivo: nombre, motivo: 'no tiene texto (¿escaneado?)' });
          continue;
        }
        if (!a.es_justificante) {
          sinCambiar.push({ archivo: nombre, motivo: 'no parece un justificante de registro' });
          continue;
        }
        if (a.firma === 'modificado') {
          sinCambiar.push({ archivo: nombre, motivo: 'ha cambiado después de firmarse' });
          continue;
        }
        const base = nombreSegunPatron(
          { fecha: a.fecha, organismo: a.organismo, numero: a.numero_registro, tramite: a.asunto },
          patron,
        );
        if (!base) {
          sinCambiar.push({ archivo: nombre, motivo: 'le falta algún dato del patrón' });
          continue;
        }
        if (`${base}.pdf`.toLowerCase() === nombre.toLowerCase()) {
          sinCambiar.push({ archivo: nombre, motivo: 'ya tiene ese nombre' });
          continue;
        }
        const despues = await nombreLibre(real, base, '.pdf', reservados);
        reservados.add(despues.toLowerCase());
        cambios.push({ antes: nombre, despues });
      } catch (error) {
        sinCambiar.push({
          archivo: nombre,
          motivo: error instanceof ErrorExplicado ? error.message : 'no se puede leer',
        });
      }
    }

    const omitidos = sinCambiar.map((s) => `- «${s.archivo}»: ${s.motivo}.`);
    if (cambios.length === 0) {
      return {
        texto: [
          pdfs.length === 0
            ? `No hay archivos PDF en «${basename(real)}».`
            : 'No hay ningún justificante que renombrar.',
          ...omitidos,
        ].join('\n'),
        datos: { renombrado: false, cambios: [], sin_cambiar: sinCambiar, fallidos: [] },
      };
    }

    const lista = cambios
      .slice(0, EN_VENTANA)
      .map((c) => `«${c.antes}»\n   → «${c.despues}»`)
      .join('\n');
    const confirmado = await contexto.plataforma.confirmar(
      'DNIe y Certificados: renombrar justificantes',
      `Se van a renombrar ${cambios.length} justificante(s) de la carpeta «${basename(real)}»:\n\n${lista}${cambios.length > EN_VENTANA ? `\n\n… y ${cambios.length - EN_VENTANA} más.` : ''}\n\nNo se cambia su contenido. ¿Quieres renombrarlos?`,
    );
    const plan = cambios.map((c) => `- «${c.antes}» → «${c.despues}»`);
    if (!confirmado) {
      return {
        texto: [
          'No he renombrado nada: no se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar). Estos eran los cambios previstos:',
          ...plan,
          ...(omitidos.length ? ['Sin cambiar:', ...omitidos] : []),
        ].join('\n'),
        datos: { renombrado: false, cambios, sin_cambiar: sinCambiar, fallidos: [] },
      };
    }

    const hechos: Cambio[] = [];
    const fallidos: { archivo: string; motivo: string }[] = [];
    for (const c of cambios) {
      try {
        await renombrarSinSobrescribir(join(real, c.antes), join(real, c.despues));
        hechos.push(c);
      } catch (error) {
        fallidos.push({
          archivo: c.antes,
          motivo: error instanceof Error ? error.message : 'no se ha podido renombrar',
        });
      }
    }
    return {
      texto: [
        `He renombrado ${hechos.length} justificante(s) en «${basename(real)}»:`,
        ...hechos.map((c) => `- «${c.antes}» → «${c.despues}»`),
        ...(fallidos.length
          ? ['No se han podido renombrar:', ...fallidos.map((f) => `- «${f.archivo}»: ${f.motivo}`)]
          : []),
        ...(omitidos.length ? ['Sin cambiar:', ...omitidos] : []),
      ].join('\n'),
      datos: { renombrado: hechos.length > 0, cambios: hechos, sin_cambiar: sinCambiar, fallidos },
    };
  },
});
