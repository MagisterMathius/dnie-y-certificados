import { z } from 'zod';
import { AUTORIDADES } from '../../datos/autoridades.js';
import type { RaizInstalada } from '../../plataforma/tipos.js';
import { type Contexto, definirHerramienta } from '../tipos.js';
import {
  esquemaComprobacion,
  Informe,
  type ResultadoComprobacion,
  textoComprobacion,
} from './comun.js';

const esquemaDatos = {
  comprobacion: esquemaComprobacion,
  autoridades: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      tipo: z.enum(['raiz', 'intermedia']),
      para: z.string(),
      instalada: z.boolean(),
      almacenes: z.array(z.string()),
      descarga: z.string(),
    }),
  ),
};

type DatosRaices = Omit<z.infer<z.ZodObject<typeof esquemaDatos>>, 'comprobacion'>;

/** Busca cada autoridad del catálogo entre las instaladas, por su huella. */
export function cruzarAutoridades(
  instaladas: readonly RaizInstalada[],
): DatosRaices['autoridades'] {
  return AUTORIDADES.map((autoridad) => {
    const coincidencias = instaladas.filter(
      (r) =>
        (autoridad.huella_sha1 !== undefined && r.sha1 === autoridad.huella_sha1) ||
        (autoridad.huella_sha256 !== undefined && r.sha256 === autoridad.huella_sha256),
    );
    return {
      id: autoridad.id,
      nombre: autoridad.nombre,
      tipo: autoridad.tipo,
      para: autoridad.para,
      instalada: coincidencias.length > 0,
      almacenes: [...new Set(coincidencias.map((c) => c.almacen))],
      descarga: autoridad.descarga,
    };
  });
}

export async function comprobarRaices(
  contexto: Contexto,
): Promise<ResultadoComprobacion<DatosRaices>> {
  const informe = new Informe('raices', 'Certificados raíz españoles');
  const autoridades = cruzarAutoridades(await contexto.plataforma.raices());

  for (const autoridad of autoridades) {
    if (autoridad.instalada) {
      informe.detalle(`${autoridad.nombre}: instalada.`);
    } else if (autoridad.tipo === 'raiz') {
      informe.marcar('ambar', 'raiz_no_instalada');
      informe.detalle(
        `${autoridad.nombre}: no está instalada (hace falta para ${autoridad.para}).`,
      );
    } else {
      informe.detalle(
        `${autoridad.nombre}: no está guardada en el equipo; normalmente se obtiene sola al usar un certificado que la necesita.`,
      );
    }
  }
  if (
    contexto.plataforma.sistema === 'windows' &&
    informe.problemas.includes('raiz_no_instalada')
  ) {
    informe.detalle(
      'Windows descarga muchas raíces automáticamente cuando las necesita, así que una raíz que falte aquí puede no dar problemas.',
    );
  }

  const raices = autoridades.filter((a) => a.tipo === 'raiz');
  const faltan = raices.filter((a) => !a.instalada).length;
  const resumen =
    faltan === 0
      ? 'Están instaladas las raíces de la FNMT y del DNIe.'
      : `Falta${faltan === 1 ? '' : 'n'} ${faltan} de ${raices.length} raíces.`;
  return { comprobacion: informe.cerrar(resumen), datos: { autoridades } };
}

export const estadoRaices = definirHerramienta({
  nombre: 'estado_raices',
  titulo: 'Certificados raíz',
  descripcion:
    'Comprueba si están instalados los certificados raíz e intermedios de las autoridades españolas (FNMT y DNIe) que hacen falta para que el sistema confíe en sus certificados. Los identifica por su huella oficial. No se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: esquemaDatos,
  async ejecutar(_argumentos, contexto) {
    const { comprobacion, datos } = await comprobarRaices(contexto);
    return { texto: textoComprobacion(comprobacion), datos: { comprobacion, ...datos } };
  },
});
