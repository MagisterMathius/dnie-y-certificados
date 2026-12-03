import { readdir } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { z } from 'zod';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { type Formato, opcionesParaFirmar } from '../../nucleo/firma/opciones.js';
import { type Operacion, type PlanFirma, planificar } from '../../nucleo/firma/plan.js';
import { comprobarRutaPermitida } from '../../nucleo/rutas.js';
import type { Contexto } from '../tipos.js';
import { definirHerramienta } from '../tipos.js';
import { argumentoArchivo } from '../verificacion/comun.js';
import {
  archivoPermitido,
  argumentoFormato,
  argumentoPerfil,
  ejecutarPlan,
  esquemaResultado,
  imagenRubrica,
  lineaComandos,
  textoConfirmacion,
  textoResultado,
} from './comun.js';

const TITULO_VENTANA = 'DNIe y Certificados: firma';
const NADA_SALE =
  'El documento no sale del equipo; si has activado el sello de tiempo, AutoFirma envía a esa autoridad solo la huella de la firma.';

async function prepararPlan(
  archivo: string,
  operacion: Operacion,
  contexto: Contexto,
  extra: {
    perfil?: string;
    formato?: Formato;
    alcance?: 'ultimas' | 'todas';
  },
) {
  const ruta = await archivoPermitido(archivo, contexto);
  let opciones: Awaited<ReturnType<typeof opcionesParaFirmar>>;
  try {
    opciones = await opcionesParaFirmar(contexto.configuracion, extra.perfil);
  } catch (error) {
    throw new ErrorExplicado(
      error instanceof Error ? error.message : String(error),
      'Mira los perfiles guardados con la herramienta «perfiles».',
    );
  }
  const imagen = await imagenRubrica(opciones.opciones, contexto);
  const plan = await planificar(ruta, operacion, opciones.opciones, {
    formato: extra.formato,
    alcance: extra.alcance,
    imagen,
  });
  return { plan, opciones: opciones.opciones, origen: opciones.origen };
}

async function operar(
  archivo: string,
  operacion: Operacion,
  contexto: Contexto,
  extra: {
    perfil?: string;
    formato?: Formato;
    alcance?: 'ultimas' | 'todas';
  },
) {
  const programa = await lineaComandos(contexto);
  const { plan, opciones } = await prepararPlan(archivo, operacion, contexto, extra);
  const confirmado = await contexto.plataforma.confirmar(TITULO_VENTANA, textoConfirmacion(plan));
  const verbo =
    operacion === 'firma' ? 'firmado' : operacion === 'cofirma' ? 'cofirmado' : 'contrafirmado';
  if (!confirmado) {
    const datos = {
      hecho: false,
      archivo: null,
      motivo: 'No se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar).',
      firma_correcta: null,
      firmante: null,
      avisos: plan.avisos,
    };
    return { texto: textoResultado(datos, verbo), datos };
  }
  const { cancelado: _cancelado, ...datos } = await ejecutarPlan(
    plan,
    opciones,
    contexto,
    programa,
  );
  return { texto: textoResultado(datos, verbo), datos };
}

export const firmar = definirHerramienta({
  nombre: 'firmar',
  titulo: 'Firmar un documento',
  descripcion:
    'Firma un documento con AutoFirma en el formato elegido (automático, PAdES, CAdES, XAdES, factura electrónica, Office u ODF), con las opciones actuales o las de un perfil. ' +
    'Antes muestra en una ventana del sistema qué se va a firmar y dónde quedará el resultado, y solo sigue si la persona pulsa «Sí»; después AutoFirma le pide elegir el certificado y, si es de tarjeta, el PIN, que nunca pasa por aquí. ' +
    `Nunca sobrescribe el original: el resultado es un archivo nuevo en la misma carpeta. Comprueba la firma resultante y la anota en el registro local. El documento tiene que estar en una carpeta permitida. ${NADA_SALE}`,
  tipo: 'modificacion',
  usa_red: true,
  entrada: {
    archivo: argumentoArchivo.describe(
      'Ruta del documento que se va a firmar. Tiene que estar dentro de una carpeta permitida.',
    ),
    formato: argumentoFormato,
    perfil: argumentoPerfil,
  },
  salida: esquemaResultado.shape,
  async ejecutar({ archivo, formato, perfil }, contexto) {
    return operar(archivo, 'firma', contexto, { formato, perfil });
  },
});

export const cofirmar = definirHerramienta({
  nombre: 'cofirmar',
  titulo: 'Cofirmar un documento',
  descripcion:
    'Añade otra firma al mismo nivel que las que ya tiene un documento firmado (varias personas firman lo mismo): PDF, CAdES implícita, XAdES, Office u ODF. ' +
    'Pide confirmación en una ventana del sistema y luego AutoFirma pide el certificado y, si hace falta, el PIN. ' +
    `Nunca sobrescribe: guarda «nombre_cofirmado». El documento tiene que estar en una carpeta permitida. ${NADA_SALE}`,
  tipo: 'modificacion',
  usa_red: true,
  entrada: { archivo: argumentoArchivo, perfil: argumentoPerfil },
  salida: esquemaResultado.shape,
  async ejecutar({ archivo, perfil }, contexto) {
    return operar(archivo, 'cofirma', contexto, { perfil });
  },
});

export const contrafirmar = definirHerramienta({
  nombre: 'contrafirmar',
  titulo: 'Contrafirmar un documento',
  descripcion:
    'Firma sobre una firma existente (por ejemplo, un visto bueno): sobre las últimas firmas o sobre todas. ' +
    'Pide confirmación en una ventana del sistema y luego AutoFirma pide el certificado y, si hace falta, el PIN. ' +
    `Nunca sobrescribe: guarda «nombre_contrafirmado». El documento tiene que estar en una carpeta permitida. ${NADA_SALE}`,
  tipo: 'modificacion',
  usa_red: true,
  entrada: {
    archivo: argumentoArchivo,
    alcance: z
      .enum(['ultimas', 'todas'])
      .default('ultimas')
      .describe(
        '«ultimas»: contrafirma las firmas que no tienen otra encima. «todas»: todas las firmas del documento.',
      ),
    perfil: argumentoPerfil,
  },
  salida: esquemaResultado.shape,
  async ejecutar({ archivo, alcance, perfil }, contexto) {
    return operar(archivo, 'contrafirma', contexto, { alcance, perfil });
  },
});

const FIRMABLES = new Set([
  '.pdf',
  '.xml',
  '.docx',
  '.xlsx',
  '.pptx',
  '.odt',
  '.ods',
  '.odp',
  '.txt',
  '.jpg',
  '.jpeg',
  '.png',
  '.zip',
]);
const YA_FIRMADO =
  /(_(firmado|firmada|cofirmado|contrafirmado)(-\d+)?\.[^.]+$|\.(csig|xsig|p7s|p7m)$|^~firmando-|\.verificacion(-\d+)?\.(pdf|txt)$)/i;
const MAXIMO_LOTE = 50;

async function documentosDeCarpeta(
  carpeta: string,
  contexto: Contexto,
): Promise<{ real: string; archivos: string[]; total: number }> {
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
  const todos = entradas
    .filter(
      (e) => e.isFile() && FIRMABLES.has(extname(e.name).toLowerCase()) && !YA_FIRMADO.test(e.name),
    )
    .map((e) => e.name)
    .sort();
  return { real, archivos: todos.slice(0, MAXIMO_LOTE), total: todos.length };
}

export const firmarLote = definirHerramienta({
  nombre: 'firmar_lote',
  titulo: 'Firmar los documentos de una carpeta',
  descripcion:
    `Firma todos los documentos de una carpeta (sin subcarpetas, hasta ${MAXIMO_LOTE}, sin volver a firmar los que ya son resultados de una firma) con las mismas opciones o perfil. ` +
    'Antes muestra la lista en una ventana del sistema y solo sigue si la persona pulsa «Sí». AutoFirma pide el certificado y, si es de tarjeta, el PIN en cada documento; si se cancela uno o AutoFirma no puede firmarlo, se para el lote. ' +
    `Nunca sobrescribe originales. La carpeta tiene que ser una carpeta permitida. ${NADA_SALE}`,
  tipo: 'modificacion',
  usa_red: true,
  entrada: {
    carpeta: z
      .string()
      .min(1)
      .max(1024)
      .describe('Carpeta con los documentos. Tiene que estar dentro de una carpeta permitida.'),
    formato: argumentoFormato,
    perfil: argumentoPerfil,
  },
  salida: {
    carpeta: z.string(),
    firmados: z.number().int(),
    resultados: z.array(
      z.object({
        documento: z.string(),
        resultado: z.string().nullable(),
        hecho: z.boolean(),
        motivo: z.string().nullable(),
      }),
    ),
  },
  async ejecutar({ carpeta, formato, perfil }, contexto) {
    const programa = await lineaComandos(contexto);
    const { real, archivos, total } = await documentosDeCarpeta(carpeta, contexto);
    if (archivos.length === 0) {
      return {
        texto: `No hay documentos para firmar en «${basename(real)}».`,
        datos: { carpeta: basename(real), firmados: 0, resultados: [] },
      };
    }
    const planes: {
      plan: PlanFirma;
      opciones: Awaited<ReturnType<typeof prepararPlan>>['opciones'];
    }[] = [];
    for (const archivo of archivos) {
      const { plan, opciones } = await prepararPlan(join(real, archivo), 'firma', contexto, {
        formato,
        perfil,
      });
      planes.push({ plan, opciones });
    }
    const lista = archivos.slice(0, 15).map((a) => `• ${a}`);
    if (archivos.length > 15) lista.push(`• y ${archivos.length - 15} más`);
    const mensaje = [
      `Se van a firmar ${archivos.length} documento(s) de «${basename(real)}»${total > archivos.length ? ` (de ${total}; solo los ${archivos.length} primeros)` : ''}:`,
      ...lista,
      '',
      'Cada resultado se guardará como un archivo nuevo junto a su original. AutoFirma te pedirá el certificado y, si es de tarjeta, el PIN en cada documento.',
      '',
      '¿Quieres continuar?',
    ].join('\n');
    const confirmado = await contexto.plataforma.confirmar(TITULO_VENTANA, mensaje);
    if (!confirmado) {
      return {
        texto:
          'No he firmado nada: no se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar).',
        datos: { carpeta: basename(real), firmados: 0, resultados: [] },
      };
    }
    const resultados: {
      documento: string;
      resultado: string | null;
      hecho: boolean;
      motivo: string | null;
    }[] = [];
    for (const { plan, opciones } of planes) {
      const r = await ejecutarPlan(plan, opciones, contexto, programa);
      resultados.push({
        documento: basename(plan.entrada),
        resultado: r.archivo,
        hecho: r.hecho,
        motivo: r.motivo,
      });
      if (r.cancelado) break;
    }
    const firmados = resultados.filter((r) => r.hecho).length;
    const lineas = [
      `Firmados ${firmados} de ${archivos.length} documento(s) de «${basename(real)}».`,
      ...resultados.map((r) =>
        r.hecho ? `🟢 ${r.documento} → ${r.resultado}` : `⚪ ${r.documento}: ${r.motivo}`,
      ),
    ];
    if (resultados.length < planes.length)
      lineas.push('', 'Se ha parado el lote porque una firma no se ha completado.');
    return { texto: lineas.join('\n'), datos: { carpeta: basename(real), firmados, resultados } };
  },
});

export const simularFirma = definirHerramienta({
  nombre: 'simular_firma',
  titulo: 'Simular una firma',
  descripcion:
    'Muestra qué se haría al firmar, cofirmar o contrafirmar un documento (o al firmar los de una carpeta): formato, opciones, avisos y dónde quedaría cada archivo. ' +
    'No firma nada, no abre AutoFirma ni pide PIN, y no se conecta a internet. Los documentos tienen que estar en carpetas permitidas.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    archivo: argumentoArchivo
      .describe(
        'Ruta del documento que se firmaría, o de la firma que se cofirmaría o contrafirmaría. Tiene que estar dentro de una carpeta permitida.',
      )
      .optional(),
    carpeta: z
      .string()
      .min(1)
      .max(1024)
      .optional()
      .describe('Carpeta, para simular una firma por lotes (en lugar de «archivo»).'),
    operacion: z
      .enum(['firma', 'cofirma', 'contrafirma'])
      .default('firma')
      .describe('Qué simular.'),
    formato: argumentoFormato,
    perfil: argumentoPerfil,
  },
  salida: {
    simulaciones: z.array(
      z.object({
        documento: z.string(),
        formato: z.string(),
        resultado: z.string(),
        resumen: z.array(z.string()),
        avisos: z.array(z.string()),
      }),
    ),
  },
  async ejecutar({ archivo, carpeta, operacion, formato, perfil }, contexto) {
    if (!archivo && !carpeta) {
      throw new ErrorExplicado(
        'Falta el documento o la carpeta que quieres simular.',
        'Indica «archivo» o «carpeta».',
      );
    }
    const rutas = archivo
      ? [archivo]
      : await documentosDeCarpeta(carpeta ?? '', contexto).then(({ real, archivos }) =>
          archivos.map((a) => join(real, a)),
        );
    const simulaciones = [];
    for (const ruta of rutas) {
      const { plan, origen } = await prepararPlan(ruta, operacion, contexto, { formato, perfil });
      simulaciones.push({
        documento: basename(plan.entrada),
        formato: plan.formato,
        resultado: basename(plan.salida),
        resumen: [...plan.resumen, `Opciones: ${origen}.`],
        avisos: plan.avisos,
      });
    }
    const lineas = ['Simulación (no se ha firmado nada):', ''];
    for (const s of simulaciones) {
      lineas.push(
        ...s.resumen.map((r, i) => (i === 0 ? `• ${r}` : `  ${r}`)),
        ...s.avisos.map((a) => `  Aviso: ${a}`),
        '',
      );
    }
    if (simulaciones.length === 0) lineas.push('No hay documentos para firmar.');
    return { texto: lineas.join('\n').trim(), datos: { simulaciones } };
  },
});
