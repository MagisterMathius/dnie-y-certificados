import { z } from 'zod';
import { NoDisponibleEnSistema, textoDeError } from '../../nucleo/errores.js';
import { REPOSITORIO_AUTOFIRMA, ultimaVersionAutofirma } from '../../nucleo/red.js';
import { compararVersiones } from '../../nucleo/version.js';
import { type Contexto, definirHerramienta } from '../tipos.js';
import {
  esquemaComprobacion,
  Informe,
  type ResultadoComprobacion,
  textoComprobacion,
} from './comun.js';

/** Versión mínima que pide la especificación. */
export const VERSION_MINIMA_AUTOFIRMA = '1.9';

const esquemaDatos = {
  comprobacion: esquemaComprobacion,
  instalada: z.boolean(),
  carpeta: z.string().nullable(),
  version: z.string().nullable(),
  version_mas_reciente: z.string().nullable(),
  consulta_version: z.enum(['hecha', 'desactivada', 'fallida', 'no_hecha']),
  linea_comandos_funciona: z.boolean().nullable(),
};

type DatosAutofirma = z.infer<z.ZodObject<typeof esquemaDatos>>;

export async function comprobarAutofirma(
  contexto: Contexto,
): Promise<ResultadoComprobacion<Omit<DatosAutofirma, 'comprobacion'>>> {
  const informe = new Informe('autofirma', 'AutoFirma');
  const ubicacion = await contexto.plataforma.localizarAutofirma();
  const datos: Omit<DatosAutofirma, 'comprobacion'> = {
    instalada: ubicacion !== null,
    carpeta: ubicacion?.carpeta ?? null,
    version: ubicacion?.version ?? null,
    version_mas_reciente: null,
    consulta_version: 'no_hecha',
    linea_comandos_funciona: null,
  };

  if (!ubicacion) {
    informe.marcar('rojo', 'autofirma_no_instalada');
    return { comprobacion: informe.cerrar('No está instalada.'), datos };
  }
  informe.detalle(`Instalada en ${ubicacion.carpeta}.`);

  try {
    datos.linea_comandos_funciona =
      await contexto.plataforma.probarLineaComandosAutofirma(ubicacion);
    if (datos.linea_comandos_funciona) {
      informe.detalle('Su programa de línea de órdenes responde.');
    } else {
      informe.marcar('rojo', 'autofirma_linea_comandos');
      informe.detalle('Su programa de línea de órdenes no responde.');
    }
  } catch (error) {
    informe.detalle(
      error instanceof NoDisponibleEnSistema
        ? 'La prueba de su línea de órdenes todavía no está disponible en este sistema.'
        : `No se ha podido probar su línea de órdenes: ${textoDeError(error)}`,
    );
  }

  if (ubicacion.version && compararVersiones(ubicacion.version, VERSION_MINIMA_AUTOFIRMA) < 0) {
    informe.marcar('ambar', 'autofirma_desactualizada');
    informe.detalle(
      `La versión ${ubicacion.version} es anterior a la ${VERSION_MINIMA_AUTOFIRMA}, la mínima recomendada.`,
    );
  }

  if (!contexto.configuracion.configuracion.red.version_autofirma) {
    datos.consulta_version = 'desactivada';
    informe.detalle('No se ha buscado si hay una versión más nueva (consulta desactivada).');
  } else {
    try {
      datos.version_mas_reciente = await ultimaVersionAutofirma();
      datos.consulta_version = 'hecha';
      if (
        datos.version_mas_reciente &&
        ubicacion.version &&
        compararVersiones(datos.version_mas_reciente, ubicacion.version) > 0
      ) {
        informe.marcar('ambar', 'autofirma_desactualizada');
        informe.detalle(
          `Hay una versión más nueva publicada en el repositorio oficial: ${datos.version_mas_reciente}.`,
        );
      } else if (datos.version_mas_reciente) {
        informe.detalle('Es la versión más reciente publicada.');
      }
    } catch (error) {
      datos.consulta_version = 'fallida';
      informe.detalle(`No se ha podido comprobar si hay versión nueva: ${textoDeError(error)}`);
    }
  }

  const version = ubicacion.version ? `versión ${ubicacion.version}` : 'versión desconocida';
  const resumen =
    informe.estado === 'verde'
      ? `Instalada (${version}) y funcionando.`
      : `Instalada (${version}), con avisos.`;
  return { comprobacion: informe.cerrar(resumen), datos };
}

export const estadoAutofirma = definirHerramienta({
  nombre: 'estado_autofirma',
  titulo: 'Estado de AutoFirma',
  descripcion:
    'Comprueba si AutoFirma está instalada, qué versión tiene y si su programa de línea de órdenes responde (solo muestra su ayuda: no abre certificados ni pide PIN). ' +
    `Si la consulta está activada en la configuración, mira en el repositorio oficial de AutoFirma (${REPOSITORIO_AUTOFIRMA}) si hay una versión más nueva; esa es su única conexión a internet.`,
  tipo: 'lectura',
  usa_red: true,
  entrada: {},
  salida: esquemaDatos,
  async ejecutar(_argumentos, contexto) {
    const { comprobacion, datos } = await comprobarAutofirma(contexto);
    return { texto: textoComprobacion(comprobacion), datos: { comprobacion, ...datos } };
  },
});
