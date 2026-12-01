import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { z } from 'zod';
import { rutaSecretosArchivo } from '../../avisos/canales.js';
import { analizarJustificante, resumenFirmas } from '../../nucleo/analizar-justificante.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { nombrePropio } from '../../nucleo/nombre-justificante.js';
import {
  type ClientePaperless,
  CUENTA_TOKEN_PAPERLESS,
  estadoTarea,
  idEtiqueta,
  leerUrlPaperless,
  rutaPaperless,
  subirDocumento,
} from '../../nucleo/paperless.js';
import { esPdf } from '../../nucleo/verificacion/pdf.js';
import {
  TAMANO_MAXIMO_DOCUMENTO,
  verificarDocumento,
} from '../../nucleo/verificacion/verificar.js';
import { almacenDelSistema } from '../../plataforma/secretos.js';
import { archivoPermitido } from '../firma/comun.js';
import type { Contexto } from '../tipos.js';
import { definirHerramienta } from '../tipos.js';

const CONFIGURAR = 'npx dnie-y-certificados paperless configurar';

/**
 * Cómo se conecta con Paperless. Las pruebas lo sustituyen por un servidor falso.
 * `esperaMs`: pausa entre consultas del estado de la subida.
 */
export const conexionPaperless = {
  async crear(contexto: Contexto): Promise<ClientePaperless | null> {
    const url = await leerUrlPaperless(rutaPaperless(contexto.configuracion));
    if (!url) return null;
    const almacen = await almacenDelSistema(rutaSecretosArchivo(contexto.configuracion));
    const token = await almacen.leer(CUENTA_TOKEN_PAPERLESS);
    return token ? { url, token, pedir: fetch } : null;
  },
  esperaMs: 2_000,
};

/** Consultas del estado de la subida (cada `esperaMs`): unos 20 segundos en total. */
const CONSULTAS = 10;

/** Nombre de etiqueta sin caracteres de control y de longitud razonable. */
function limpiarEtiqueta(texto: string): string {
  return texto
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

interface Envio {
  archivo: string;
  ruta: string;
  datos: Uint8Array;
  titulo: string;
  fecha: string | null;
  etiquetas: string[];
}

type Estado = 'hecho' | 'en_proceso' | 'duplicado' | 'fallido' | 'no_enviado';

const esquemaDocumento = z.object({
  archivo: z.string(),
  titulo: z.string().nullable(),
  etiquetas: z.array(z.string()),
  estado: z.enum(['hecho', 'en_proceso', 'duplicado', 'fallido', 'no_enviado']),
  documento_id: z.number().int().nullable(),
  motivo: z.string().nullable(),
});

type ResultadoDocumento = z.infer<typeof esquemaDocumento>;

/** Título, fecha y etiquetas de un documento, sacados de su texto y sus firmas (sin red). */
async function prepararEnvio(ruta: string, extra: string[]): Promise<Envio> {
  const archivo = basename(ruta);
  if ((await stat(ruta)).size > TAMANO_MAXIMO_DOCUMENTO) {
    throw new ErrorExplicado('ocupa más de 50 MB', 'Súbelo desde la web de Paperless.');
  }
  const datos = new Uint8Array(await readFile(ruta));
  let organismo: string | null = null;
  let fecha: string | null = null;
  let titulo = basename(archivo, extname(archivo));
  let esJustificante = false;
  if (esPdf(datos)) {
    const a = await analizarJustificante(datos, archivo);
    organismo = a.organismo;
    fecha = a.fecha;
    esJustificante = a.es_justificante;
    if (a.es_justificante && a.numero_registro) {
      titulo = `Justificante ${a.numero_registro}${a.organismo ? ` · ${nombrePropio(a.organismo)}` : ''}`;
    }
  } else {
    // Firmas CAdES o XAdES: el organismo del sello y la fecha de la firma, si los hay.
    const r = resumenFirmas((await verificarDocumento(datos)).firmas);
    organismo = r.sellos[0] ?? null;
    fecha = r.fecha;
  }
  const etiquetas = [
    ...(organismo ? [nombrePropio(organismo)] : []),
    ...(fecha ? [fecha.slice(0, 4)] : []),
    ...(esJustificante ? ['Justificante'] : []),
    ...extra,
  ]
    .map(limpiarEtiqueta)
    .filter(
      (e, i, todas) => e && todas.findIndex((o) => o.toLowerCase() === e.toLowerCase()) === i,
    );
  return { archivo, ruta, datos, titulo: limpiarEtiqueta(titulo), fecha, etiquetas };
}

export const archivarEnPaperless = definirHerramienta({
  nombre: 'archivar_en_paperless',
  titulo: 'Archivar en Paperless',
  descripcion: `Envía a tu Paperless-ngx (el gestor documental que tengas instalado) los justificantes y documentos firmados que indiques, con título, fecha y etiquetas: organismo, año y «Justificante», más el trámite y las etiquetas que pida la persona. Los datos salen de cada documento como en identificar_justificante; el CSV y el asunto nunca se envían como etiqueta ni como título. Antes de enviar enseña la lista en una ventana del sistema; si la persona no pulsa «Sí», no se envía nada. Crea en Paperless las etiquetas que falten y no borra ni cambia nada más. Usa la red: solo se conecta a la dirección de Paperless que la persona haya configurado en la terminal («${CONFIGURAR}»), con el token guardado en el almacén de claves del sistema, que nunca pasa por Claude. Se puede desactivar con «red.paperless». Los archivos tienen que estar en carpetas permitidas.`,
  tipo: 'modificacion',
  usa_red: true,
  entrada: {
    archivos: z
      .array(z.string().min(1).max(1024))
      .min(1)
      .max(20)
      .describe(
        'Rutas de los documentos (PDF, .csig, .xsig…). Tienen que estar en carpetas permitidas.',
      ),
    tramite: z
      .string()
      .min(1)
      .max(60)
      .optional()
      .describe(
        'Nombre del trámite, para añadirlo como etiqueta (por ejemplo «IBI 2026»), si la persona lo indica.',
      ),
    etiquetas: z
      .array(z.string().min(1).max(60))
      .max(10)
      .default([])
      .describe('Otras etiquetas que pida la persona.'),
  },
  salida: {
    servidor: z.string().nullable(),
    enviado: z.boolean(),
    documentos: z.array(esquemaDocumento),
  },
  async ejecutar({ archivos, tramite, etiquetas }, contexto) {
    if (!contexto.configuracion.configuracion.red.paperless) {
      throw new ErrorExplicado(
        'El envío a Paperless está desactivado en la configuración («red.paperless»).',
        'Si quieres usarlo, pon «"paperless": true» dentro de «red» en tu archivo de configuración.',
      );
    }
    const cliente = await conexionPaperless.crear(contexto);
    if (!cliente) {
      throw new ErrorExplicado(
        'Paperless no está configurado: falta su dirección o su token.',
        `Configúralo en una terminal con «${CONFIGURAR}». El token se guarda en el almacén de claves del sistema y no pasa por Claude.`,
      );
    }
    const servidor = new URL(cliente.url).host;
    const extra = [...(tramite ? [tramite] : []), ...etiquetas];

    const envios: Envio[] = [];
    const documentos: ResultadoDocumento[] = [];
    for (const archivo of archivos) {
      try {
        envios.push(await prepararEnvio(await archivoPermitido(archivo, contexto), extra));
      } catch (error) {
        documentos.push({
          archivo: basename(archivo),
          titulo: null,
          etiquetas: [],
          estado: 'no_enviado',
          documento_id: null,
          motivo: error instanceof ErrorExplicado ? error.message : 'no se puede leer',
        });
      }
    }
    if (envios.length === 0) {
      return {
        texto: [
          'No he enviado nada: no se ha podido preparar ningún documento.',
          ...documentos.map((d) => `- «${d.archivo}»: ${d.motivo}`),
        ].join('\n'),
        datos: { servidor, enviado: false, documentos },
      };
    }

    const lista = envios
      .map((e) => `«${e.archivo}»\n   etiquetas: ${e.etiquetas.join(', ') || '(ninguna)'}`)
      .join('\n');
    const confirmado = await contexto.plataforma.confirmar(
      'DNIe y Certificados: archivar en Paperless',
      `Se van a enviar ${envios.length} documento(s) a tu Paperless en «${servidor}»:\n\n${lista}\n\nLos documentos salen de este equipo hacia ese servidor. Se crearán las etiquetas que no existan. ¿Quieres enviarlos?`,
    );
    if (!confirmado) {
      return {
        texto: [
          'No he enviado nada: no se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar). Estos eran los envíos previstos:',
          ...envios.map(
            (e) => `- «${e.archivo}» (etiquetas: ${e.etiquetas.join(', ') || 'ninguna'})`,
          ),
        ].join('\n'),
        datos: {
          servidor,
          enviado: false,
          documentos: [
            ...envios.map((e) => ({
              archivo: e.archivo,
              titulo: e.titulo,
              etiquetas: e.etiquetas,
              estado: 'no_enviado' as const,
              documento_id: null,
              motivo: 'sin confirmar',
            })),
            ...documentos,
          ],
        },
      };
    }

    // Identificadores de las etiquetas (se crean las que falten), una sola vez cada una.
    const ids = new Map<string, number>();
    for (const nombre of new Set(envios.flatMap((e) => e.etiquetas))) {
      ids.set(nombre.toLowerCase(), await idEtiqueta(cliente, nombre));
    }

    const tareas: { envio: Envio; tarea: string }[] = [];
    const resultados: ResultadoDocumento[] = [];
    for (const envio of envios) {
      try {
        const tarea = await subirDocumento(cliente, {
          datos: envio.datos,
          nombreArchivo: envio.archivo,
          titulo: envio.titulo,
          fecha: envio.fecha ? envio.fecha.slice(0, 10) : null,
          etiquetas: envio.etiquetas
            .map((e) => ids.get(e.toLowerCase()) ?? -1)
            .filter((id) => id >= 0),
        });
        tareas.push({ envio, tarea });
      } catch (error) {
        resultados.push({
          archivo: envio.archivo,
          titulo: envio.titulo,
          etiquetas: envio.etiquetas,
          estado: 'no_enviado',
          documento_id: null,
          motivo: error instanceof ErrorExplicado ? error.message : 'no se ha podido subir',
        });
      }
    }

    // Paperless procesa cada documento aparte: se espera un poco a que termine.
    const estados = new Map<string, Awaited<ReturnType<typeof estadoTarea>>>();
    for (let intento = 0; intento < CONSULTAS; intento++) {
      const pendientes = tareas.filter(
        (t) =>
          estados.get(t.tarea)?.estado !== 'hecho' &&
          estados.get(t.tarea)?.estado !== 'duplicado' &&
          estados.get(t.tarea)?.estado !== 'fallido',
      );
      if (pendientes.length === 0) break;
      if (intento > 0) await new Promise((r) => setTimeout(r, conexionPaperless.esperaMs));
      for (const t of pendientes) {
        try {
          estados.set(t.tarea, await estadoTarea(cliente, t.tarea));
        } catch {
          // Si no se puede consultar, queda «en proceso»: el documento ya se ha enviado.
        }
      }
    }
    for (const { envio, tarea } of tareas) {
      const e = estados.get(tarea) ?? { estado: 'en_proceso' as const, documento: null };
      resultados.push({
        archivo: envio.archivo,
        titulo: envio.titulo,
        etiquetas: envio.etiquetas,
        estado: e.estado,
        documento_id: e.documento,
        motivo:
          e.estado === 'fallido'
            ? 'Paperless no ha podido procesarlo; mira su lista de tareas'
            : e.estado === 'duplicado'
              ? 'ya estaba en Paperless'
              : null,
      });
    }
    const todos = [...resultados, ...documentos];
    const texto: Record<Estado, string> = {
      hecho: '🟢 archivado',
      en_proceso: '🟡 enviado; Paperless aún lo está procesando',
      duplicado: '🟡 ya estaba en Paperless (no se ha duplicado)',
      fallido: '🔴 Paperless no ha podido procesarlo',
      no_enviado: '🔴 no enviado',
    };
    return {
      texto: [
        `Envío a tu Paperless en «${servidor}»:`,
        ...todos.map(
          (d) =>
            `- «${d.archivo}»: ${texto[d.estado]}${d.documento_id !== null ? ` (documento ${d.documento_id})` : ''}${d.etiquetas.length ? `; etiquetas: ${d.etiquetas.join(', ')}` : ''}${d.motivo && d.estado === 'no_enviado' ? ` (${d.motivo})` : ''}`,
        ),
      ].join('\n'),
      datos: { servidor, enviado: tareas.length > 0, documentos: todos },
    };
  },
});
