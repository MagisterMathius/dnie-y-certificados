import { access } from 'node:fs/promises';
import { z } from 'zod';
import {
  DIAS_SEMANA,
  NOMBRE_DIA,
  NOMBRE_TAREA_AVISOS,
  ordenComprobarAvisos,
} from '../../avisos/tarea.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { definirHerramienta } from '../tipos.js';
import { datosTarea, esquemaTarea, lineasTarea } from './comun.js';

const TITULO_VENTANA = 'DNIe y Certificados: avisos de caducidad';

export const avisosProgramar = definirHerramienta({
  nombre: 'avisos_programar',
  titulo: 'Programar los avisos de caducidad',
  descripcion:
    'Crea (o sustituye) una tarea programada del sistema que, una vez por semana, revisa los certificados de este equipo y avisa en pantalla con los plazos configurados (por defecto 90, 30 y 7 días antes de caducar). ' +
    'Antes pregunta a la persona en una ventana del sistema y solo la crea si pulsa «Sí»; el chat no puede contestar por ella. ' +
    'La tarea ejecuta este mismo programa con la orden «avisos comprobar», con los permisos del usuario y solo con la sesión iniciada. No se conecta a internet.',
  tipo: 'configuracion',
  usa_red: false,
  entrada: {
    dia: z
      .enum(DIAS_SEMANA)
      .default('lunes')
      .describe('Día de la semana de la revisión (sin tildes: «miercoles», «sabado»).'),
    hora: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .default('10:00')
      .describe(
        'Hora de la revisión, en formato 24 horas («10:00»). Si el equipo está apagado, se hace al encenderlo.',
      ),
  },
  salida: {
    programada: z.boolean(),
    motivo: z.string().nullable(),
    tarea: esquemaTarea.nullable(),
  },
  async ejecutar({ dia, hora }, contexto) {
    const orden = ordenComprobarAvisos();
    const script = orden.argumentos[0] ?? '';
    try {
      await access(script);
    } catch {
      throw new ErrorExplicado(
        `No encuentro el programa del servidor en «${script}», y la tarea necesita ejecutarlo.`,
        'Compila el servidor («npm run compilar») o instálalo de nuevo y vuelve a intentarlo.',
      );
    }

    const plazos = [...contexto.configuracion.configuracion.avisos.dias_antelacion].sort(
      (a, b) => b - a,
    );
    const mensaje =
      `Se va a crear una tarea programada que, cada ${NOMBRE_DIA[dia]} a las ${hora}, revisa los certificados de este equipo ` +
      `y te avisa en pantalla si alguno caduca en menos de ${plazos.join(', ')} días.\n\n` +
      'No se conecta a internet ni envía nada. Puedes quitarla cuando quieras.\n\n¿Quieres crearla?';
    const confirmado = await contexto.plataforma.confirmar(TITULO_VENTANA, mensaje);
    if (!confirmado) {
      return {
        texto:
          'No he programado los avisos: no se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar).',
        datos: {
          programada: false,
          motivo: 'Sin confirmar en la ventana del sistema.',
          tarea: null,
        },
      };
    }

    await contexto.plataforma.programarTareaAvisos(orden, dia, hora);
    const tarea = await contexto.plataforma.estadoTareaAvisos();
    const lineas = [
      `Avisos programados: cada ${NOMBRE_DIA[dia]} a las ${hora}. Si el equipo está apagado a esa hora, la revisión se hace en cuanto se pueda.`,
      '',
      ...lineasTarea(tarea),
    ];
    if (contexto.plataforma.sistema === 'windows') {
      lineas.push(
        '',
        'Los avisos aparecen como notificaciones de Windows PowerShell, que es el programa del sistema que las muestra.',
      );
    }
    return {
      texto: lineas.join('\n'),
      datos: { programada: true, motivo: null, tarea: datosTarea(tarea) },
    };
  },
});

export const avisosQuitar = definirHerramienta({
  nombre: 'avisos_quitar',
  titulo: 'Quitar los avisos de caducidad',
  descripcion:
    'Quita la tarea programada de avisos de caducidad. Antes pregunta a la persona en una ventana del sistema y solo la quita si pulsa «Sí»; el chat no puede contestar por ella. ' +
    'No toca los certificados, la configuración ni otras tareas del sistema. No se conecta a internet.',
  tipo: 'modificacion',
  usa_red: false,
  entrada: {},
  salida: { quitada: z.boolean(), motivo: z.string().nullable() },
  async ejecutar(_argumentos, contexto) {
    const tarea = await contexto.plataforma.estadoTareaAvisos();
    if (!tarea.instalada) {
      return {
        texto: 'Los avisos no estaban programados: no hay nada que quitar.',
        datos: { quitada: false, motivo: 'No estaba programada.' },
      };
    }
    const confirmado = await contexto.plataforma.confirmar(
      TITULO_VENTANA,
      `Se va a quitar la tarea programada «${NOMBRE_TAREA_AVISOS}». Dejarás de recibir avisos cuando un certificado esté a punto de caducar.\n\n¿Quieres quitarla?`,
    );
    if (!confirmado) {
      return {
        texto:
          'No he quitado los avisos: no se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar).',
        datos: { quitada: false, motivo: 'Sin confirmar en la ventana del sistema.' },
      };
    }
    const quitada = await contexto.plataforma.quitarTareaAvisos();
    return {
      texto: quitada
        ? 'He quitado la tarea de avisos. Ya no recibirás avisos de caducidad.'
        : 'La tarea de avisos ya no existía.',
      datos: { quitada, motivo: quitada ? null : 'Ya no existía.' },
    };
  },
});

export const avisosProbar = definirHerramienta({
  nombre: 'avisos_probar',
  titulo: 'Probar los avisos en pantalla',
  descripcion:
    'Muestra ahora una notificación de prueba en la pantalla de la persona, para comprobar que los avisos de caducidad se van a ver. ' +
    'No cambia nada ni se conecta a internet.',
  tipo: 'accion',
  usa_red: false,
  entrada: {},
  salida: { mostrado: z.boolean() },
  async ejecutar(_argumentos, contexto) {
    await contexto.plataforma.notificar(
      'DNIe y Certificados',
      'Aviso de prueba: así te avisaré cuando un certificado esté a punto de caducar.',
    );
    const texto =
      contexto.plataforma.sistema === 'windows'
        ? 'He enviado un aviso de prueba: debería aparecer en una esquina de la pantalla, como notificación de Windows PowerShell. ' +
          'Si no lo ves, revisa que las notificaciones estén activadas (Configuración > Sistema > Notificaciones) y que no esté puesto el modo «No molestar».'
        : 'He enviado un aviso de prueba: debería aparecer en la pantalla. Si no lo ves, revisa que las notificaciones del sistema estén activadas.';
    return { texto, datos: { mostrado: true } };
  },
});
