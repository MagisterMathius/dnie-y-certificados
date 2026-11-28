import { z } from 'zod';
import { reconocerDnie } from '../../datos/dnie.js';
import { type Contexto, definirHerramienta } from '../tipos.js';
import {
  esquemaComprobacion,
  Informe,
  type ResultadoComprobacion,
  textoComprobacion,
} from './comun.js';

const esquemaLector = z.object({
  nombre: z.string(),
  tarjeta: z.enum(['presente', 'vacio', 'no_responde', 'desconocido']),
  en_uso_exclusivo: z.boolean(),
  es_dnie: z.boolean(),
  dnie_inutilizable: z.boolean(),
  atr: z.string().optional(),
});

const esquemaDatos = {
  comprobacion: esquemaComprobacion,
  servicio: z.enum(['en_marcha', 'parado', 'no_encontrado', 'desconocido']),
  lectores: z.array(esquemaLector),
  hay_dnie: z.boolean(),
};

type DatosLector = Omit<z.infer<z.ZodObject<typeof esquemaDatos>>, 'comprobacion'>;

export async function comprobarLector(
  contexto: Contexto,
): Promise<ResultadoComprobacion<DatosLector>> {
  const informe = new Informe('lector', 'Lector de tarjetas');
  const estado = await contexto.plataforma.lectores();
  const lectores = estado.lectores.map((l) => {
    const dnie = l.tarjeta === 'presente' ? reconocerDnie(l.atr) : null;
    return {
      ...l,
      es_dnie: dnie !== null,
      dnie_inutilizable: dnie === 'inutilizable',
    };
  });
  const datos: DatosLector = {
    servicio: estado.servicio,
    lectores,
    hay_dnie: lectores.some((l) => l.es_dnie && !l.dnie_inutilizable),
  };

  if (lectores.length === 0) {
    if (estado.problema && estado.servicio !== 'en_marcha') {
      informe.marcar('ambar', 'servicio_tarjetas_parado');
      informe.detalle(estado.problema);
    }
    informe.marcar('ambar', 'sin_lectores');
    informe.detalle('Solo hace falta un lector si usas el DNIe u otra tarjeta.');
    return { comprobacion: informe.cerrar('No hay ningún lector conectado.'), datos };
  }

  for (const lector of lectores) {
    if (lector.tarjeta === 'presente') {
      if (lector.dnie_inutilizable) {
        informe.marcar('rojo', 'tarjeta_no_responde');
        informe.detalle(
          `«${lector.nombre}»: hay un DNIe, pero la tarjeta indica que está inutilizada.`,
        );
      } else {
        informe.detalle(
          `«${lector.nombre}»: ${lector.es_dnie ? 'hay un DNIe dentro' : 'hay una tarjeta dentro (no parece un DNIe)'}.`,
        );
      }
      if (lector.en_uso_exclusivo) {
        informe.detalle(`«${lector.nombre}»: otro programa la está usando en este momento.`);
      }
    } else if (lector.tarjeta === 'no_responde') {
      informe.marcar('rojo', 'tarjeta_no_responde');
      informe.detalle(`«${lector.nombre}»: hay una tarjeta, pero no responde.`);
    } else if (lector.tarjeta === 'vacio') {
      informe.detalle(`«${lector.nombre}»: sin tarjeta.`);
    } else {
      informe.detalle(`«${lector.nombre}»: estado desconocido.`);
    }
  }

  const conTarjeta = lectores.filter((l) => l.tarjeta === 'presente');
  if (conTarjeta.length === 0 && informe.estado === 'verde') {
    informe.marcar('ambar', 'lector_sin_tarjeta');
  }

  const cuantos = lectores.length === 1 ? '1 lector' : `${lectores.length} lectores`;
  const resumen = datos.hay_dnie
    ? `${cuantos} conectado${lectores.length === 1 ? '' : 's'}, con un DNIe dentro.`
    : conTarjeta.length > 0
      ? `${cuantos} conectado${lectores.length === 1 ? '' : 's'}, con tarjeta.`
      : `${cuantos} conectado${lectores.length === 1 ? '' : 's'}, sin tarjeta.`;
  return { comprobacion: informe.cerrar(resumen), datos };
}

export const estadoLector = definirHerramienta({
  nombre: 'estado_lector',
  titulo: 'Lectores de tarjetas',
  descripcion:
    'Muestra los lectores de tarjetas conectados (USB o integrados), si tienen una tarjeta dentro y si esa tarjeta parece un DNIe. ' +
    'Solo pregunta al sistema por el estado del lector: no lee la tarjeta, no usa sus claves y no pide PIN. No se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: esquemaDatos,
  async ejecutar(_argumentos, contexto) {
    const { comprobacion, datos } = await comprobarLector(contexto);
    return { texto: textoComprobacion(comprobacion), datos: { comprobacion, ...datos } };
  },
});
