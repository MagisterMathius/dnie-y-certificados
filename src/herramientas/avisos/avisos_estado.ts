import { z } from 'zod';
import {
  comprobarAvisos,
  leerEstadoAvisos,
  rutaEstadoAvisos,
  textoPlazoAviso,
} from '../../avisos/comprobar.js';
import { textoDeError } from '../../nucleo/errores.js';
import type { EstadoTareaAvisos } from '../../plataforma/tipos.js';
import { definirHerramienta } from '../tipos.js';
import {
  datosTarea,
  esquemaAviso,
  esquemaTarea,
  fechaHora,
  lineaAviso,
  lineasTarea,
} from './comun.js';

export const avisosEstado = definirHerramienta({
  nombre: 'avisos_estado',
  titulo: 'Estado de los avisos de caducidad',
  descripcion:
    'Dice si está programada la tarea que revisa cada semana los certificados y avisa en pantalla antes de que caduquen, cuándo se ejecutará y cómo fue la última vez, y qué certificados se vigilan. ' +
    'También dice de qué avisaría si la revisión fuera ahora, sin mostrar ningún aviso ni cambiar nada. Solo lee la parte pública de los certificados y no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: {
    tarea: esquemaTarea.nullable(),
    plazos_aviso: z.array(z.number().int()),
    ultima_comprobacion: z.string().nullable(),
    vigilados: z.array(
      z.object({
        id: z.string(),
        descripcion: z.string(),
        caduca: z.string(),
        dias: z.number().int(),
      }),
    ),
    avisaria_ahora: z.array(esquemaAviso),
    avisos: z.array(z.string()),
  },
  async ejecutar(_argumentos, contexto) {
    const problemas: string[] = [];
    let tarea: EstadoTareaAvisos | null = null;
    try {
      tarea = await contexto.plataforma.estadoTareaAvisos();
    } catch (error) {
      problemas.push(`No he podido consultar la tarea programada: ${textoDeError(error)}`);
    }

    const plazos = contexto.configuracion.configuracion.avisos.dias_antelacion;
    const guardado = await leerEstadoAvisos(rutaEstadoAvisos(contexto.configuracion));
    const prevision = await comprobarAvisos(contexto, { guardar: false, notificar: false });
    problemas.push(...prevision.problemas);
    const vigilados = Object.entries(prevision.estado.certificados)
      .map(([id, v]) => ({
        id,
        descripcion: v.descripcion,
        caduca: v.caduca,
        dias: Math.floor((new Date(v.caduca).getTime() - contexto.ahora.getTime()) / 86_400_000),
      }))
      .sort((a, b) => a.dias - b.dias);

    const lineas = tarea ? lineasTarea(tarea) : ['⚪ No he podido comprobar la tarea de avisos.'];
    lineas.push(
      `- Plazos de aviso: ${[...plazos].sort((a, b) => b - a).join(', ')} días antes de caducar (se cambian en la configuración).`,
    );
    // Si la tarea ya dice cuándo fue la última revisión, no se repite.
    if (guardado.ultima_comprobacion && !tarea?.ultima) {
      lineas.push(`- Última revisión hecha: ${fechaHora(guardado.ultima_comprobacion)}.`);
    }
    lineas.push('', `Certificados vigilados (${vigilados.length}):`);
    if (vigilados.length === 0) lineas.push('- Ninguno.');
    for (const v of vigilados) lineas.push(`- ${v.descripcion}: ${textoPlazoAviso(v)}`);
    lineas.push('');
    if (prevision.avisos.length === 0) {
      lineas.push('Si la revisión fuera ahora, no avisaría de nada.');
    } else {
      lineas.push(
        'Si la revisión fuera ahora, avisaría de:',
        ...prevision.avisos.map((a) => lineaAviso(a, plazos)),
      );
    }
    if (problemas.length > 0) lineas.push('', ...problemas.map((p) => `Aviso: ${p}`));

    return {
      texto: lineas.join('\n'),
      datos: {
        tarea: tarea ? datosTarea(tarea) : null,
        plazos_aviso: plazos,
        ultima_comprobacion: guardado.ultima_comprobacion,
        vigilados,
        avisaria_ahora: prevision.avisos,
        avisos: problemas,
      },
    };
  },
});
