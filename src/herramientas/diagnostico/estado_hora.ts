import { z } from 'zod';
import { NoDisponibleEnSistema, textoDeError } from '../../nucleo/errores.js';
import { desfaseReloj } from '../../nucleo/red.js';
import type { Sistema } from '../../plataforma/tipos.js';
import { type Contexto, definirHerramienta } from '../tipos.js';
import {
  esquemaComprobacion,
  Informe,
  type ResultadoComprobacion,
  textoComprobacion,
} from './comun.js';

/** Servidor de hora que usa cada sistema por defecto, si no se sabe cuál tiene configurado. */
const SERVIDOR_POR_DEFECTO: Record<Sistema, string> = {
  windows: 'time.windows.com',
  macos: 'time.apple.com',
  linux: 'pool.ntp.org',
};

/** A partir de cuántos segundos de diferencia se avisa y se marca como problema. */
export const UMBRAL_AVISO_S = 60;
export const UMBRAL_PROBLEMA_S = 300;

const esquemaDatos = {
  comprobacion: esquemaComprobacion,
  sincronizacion_automatica: z.boolean().nullable(),
  servidor_sistema: z.string().nullable(),
  servidor_consultado: z.string().nullable(),
  desfase_segundos: z.number().nullable(),
  consulta: z.enum(['hecha', 'desactivada', 'fallida']),
};

type DatosHora = Omit<z.infer<z.ZodObject<typeof esquemaDatos>>, 'comprobacion'>;

function describirDesfase(segundos: number): string {
  const absoluto = Math.abs(segundos);
  const sentido = segundos > 0 ? 'adelantado' : 'atrasado';
  if (absoluto < 1) return 'en hora (menos de un segundo de diferencia)';
  if (absoluto < 120) return `${sentido} ${Math.round(absoluto)} segundos`;
  if (absoluto < 7200) return `${sentido} ${Math.round(absoluto / 60)} minutos`;
  return `${sentido} ${(absoluto / 3600).toFixed(1).replace('.', ',')} horas`;
}

export async function comprobarHora(contexto: Contexto): Promise<ResultadoComprobacion<DatosHora>> {
  const informe = new Informe('hora', 'Hora del sistema');
  const { configuracion } = contexto.configuracion;
  const datos: DatosHora = {
    sincronizacion_automatica: null,
    servidor_sistema: null,
    servidor_consultado: null,
    desfase_segundos: null,
    consulta: 'desactivada',
  };

  try {
    const sincronizacion = await contexto.plataforma.sincronizacionHora();
    datos.sincronizacion_automatica = sincronizacion.automatica;
    datos.servidor_sistema = sincronizacion.servidor;
    if (sincronizacion.automatica === false) {
      informe.marcar('ambar', 'hora_sin_sincronizacion');
      informe.detalle('El equipo no está configurado para ponerse en hora solo.');
    } else if (sincronizacion.automatica && sincronizacion.servicio === 'parado') {
      informe.marcar('ambar', 'hora_sin_sincronizacion');
      informe.detalle('La hora automática está configurada, pero su servicio está parado.');
    } else if (sincronizacion.automatica) {
      informe.detalle(
        `Se pone en hora solo${sincronizacion.servidor ? ` con ${sincronizacion.servidor}` : ''}.`,
      );
    }
  } catch (error) {
    informe.detalle(
      error instanceof NoDisponibleEnSistema
        ? 'No se ha podido ver si la hora automática está activada en este sistema.'
        : `No se ha podido ver la configuración de hora: ${textoDeError(error)}`,
    );
  }

  if (!configuracion.red.hora) {
    informe.detalle('No se ha comparado el reloj con un servidor de hora (consulta desactivada).');
  } else {
    const servidor =
      configuracion.red.servidor_hora ??
      datos.servidor_sistema ??
      SERVIDOR_POR_DEFECTO[contexto.plataforma.sistema];
    datos.servidor_consultado = servidor;
    try {
      const desfase = (await desfaseReloj(servidor)) / 1000;
      datos.desfase_segundos = Math.round(desfase * 10) / 10;
      datos.consulta = 'hecha';
      const absoluto = Math.abs(desfase);
      if (absoluto > UMBRAL_PROBLEMA_S) informe.marcar('rojo', 'hora_desajustada');
      else if (absoluto > UMBRAL_AVISO_S) informe.marcar('ambar', 'hora_desajustada');
      informe.detalle(`Comparado con ${servidor}: el reloj va ${describirDesfase(desfase)}.`);
    } catch (error) {
      datos.consulta = 'fallida';
      informe.detalle(textoDeError(error));
    }
  }

  const resumen =
    datos.desfase_segundos === null
      ? informe.estado === 'verde'
        ? 'Configurada para ponerse en hora sola; no se ha medido la diferencia.'
        : 'Hay que revisar la configuración de hora.'
      : `El reloj va ${describirDesfase(datos.desfase_segundos)}.`;
  if (datos.desfase_segundos === null && informe.estado === 'verde' && datos.consulta !== 'hecha') {
    informe.marcar('gris');
  }
  return { comprobacion: informe.cerrar(resumen), datos };
}

export const estadoHora = definirHerramienta({
  nombre: 'estado_hora',
  titulo: 'Hora del sistema',
  descripcion:
    'Comprueba si el reloj del equipo está en hora, porque un reloj desajustado invalida firmas y conexiones seguras. ' +
    'Mira si la hora automática está activada y, si la consulta está activada en la configuración, compara el reloj con un servidor de hora (el que usa el propio sistema) enviando un paquete NTP sin datos personales.',
  tipo: 'lectura',
  usa_red: true,
  entrada: {},
  salida: esquemaDatos,
  async ejecutar(_argumentos, contexto) {
    const { comprobacion, datos } = await comprobarHora(contexto);
    return { texto: textoComprobacion(comprobacion), datos: { comprobacion, ...datos } };
  },
});
