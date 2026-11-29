import { z } from 'zod';
import {
  CANALES,
  leerCanales,
  MENSAJE_PRUEBA,
  rutaCanales,
  TIPOS_CANAL,
} from '../../avisos/canales.js';
import { enviarPorCanales } from '../../avisos/envio.js';
import { definirHerramienta } from '../tipos.js';

const COMO_ANADIR =
  'Los canales se añaden desde la terminal, donde se escriben sus claves sin que pasen por Claude: «npx dnie-y-certificados canales anadir <tipo>» (tipos: ' +
  `${TIPOS_CANAL.join(', ')}).`;

export const avisosCanales = definirHerramienta({
  nombre: 'avisos_canales',
  titulo: 'Canales de aviso configurados',
  descripcion:
    'Lista los canales por los que llegan los avisos de caducidad además de la pantalla (ntfy, Telegram, Pushover, Gotify, correo, webhooks, Discord, Slack, Teams, Google Chat, Matrix, Apprise o un comando propio): nombre, tipo y si está activo. ' +
    'Nunca muestra tokens, contraseñas ni direcciones de webhook. No se conecta a internet. Los canales los añade la persona en su terminal.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: {
    envio_activado: z.boolean(),
    canales: z.array(
      z.object({
        nombre: z.string(),
        tipo: z.enum(TIPOS_CANAL),
        servicio: z.string(),
        activo: z.boolean(),
      }),
    ),
    tipos_disponibles: z.array(z.object({ tipo: z.enum(TIPOS_CANAL), descripcion: z.string() })),
  },
  async ejecutar(_argumentos, contexto) {
    const { canales } = await leerCanales(rutaCanales(contexto.configuracion));
    const envio = contexto.configuracion.configuracion.red.canales_aviso;
    const lista = canales.map((c) => ({
      nombre: c.id,
      tipo: c.tipo,
      servicio: CANALES[c.tipo].nombre,
      activo: c.activo,
    }));
    const lineas =
      lista.length === 0
        ? ['No hay canales de aviso: los avisos de caducidad salen solo en la pantalla del equipo.']
        : [
            'Canales de aviso:',
            ...lista.map((c) => `- ${c.nombre}: ${c.servicio}${c.activo ? '' : ' (desactivado)'}`),
            ...(envio
              ? []
              : [
                  'Atención: el envío por canales está desactivado en la configuración («red.canales_aviso»).',
                ]),
          ];
    lineas.push('', COMO_ANADIR);
    return {
      texto: lineas.join('\n'),
      datos: {
        envio_activado: envio,
        canales: lista,
        tipos_disponibles: TIPOS_CANAL.map((t) => ({
          tipo: t,
          descripcion: CANALES[t].descripcion,
        })),
      },
    };
  },
});

export const avisosProbarCanales = definirHerramienta({
  nombre: 'avisos_probar_canales',
  titulo: 'Probar los canales de aviso',
  descripcion:
    'Envía un mensaje de prueba, sin datos personales, por los canales de aviso activos o por uno concreto, y dice si ha llegado al servicio. ' +
    'Usa internet: se conecta al servicio de cada canal (ntfy, Telegram, correo…). No envía nada si el envío por canales está desactivado en la configuración. No cambia ningún dato.',
  tipo: 'accion',
  usa_red: true,
  entrada: {
    canal: z
      .string()
      .max(40)
      .optional()
      .describe('Nombre del canal que se prueba. Si se omite, se prueban todos los activos.'),
  },
  salida: {
    enviado: z.boolean(),
    resultados: z.array(
      z.object({
        nombre: z.string(),
        tipo: z.enum(TIPOS_CANAL),
        enviado: z.boolean(),
        detalle: z.string(),
      }),
    ),
  },
  async ejecutar({ canal }, contexto) {
    if (!contexto.configuracion.configuracion.red.canales_aviso) {
      return {
        texto:
          'No he enviado nada: el envío por canales está desactivado en la configuración («red.canales_aviso»).',
        datos: { enviado: false, resultados: [] },
      };
    }
    const resultados = await enviarPorCanales(contexto.configuracion, MENSAJE_PRUEBA, {
      soloId: canal,
    });
    if (resultados.length === 0) {
      return {
        texto: `${canal ? `No hay ningún canal llamado «${canal}».` : 'No hay canales de aviso activos.'} ${COMO_ANADIR}`,
        datos: { enviado: false, resultados: [] },
      };
    }
    const lista = resultados.map((r) => ({
      nombre: r.id,
      tipo: r.tipo,
      enviado: r.enviado,
      detalle: r.detalle,
    }));
    return {
      texto: [
        'Prueba de los canales de aviso:',
        ...lista.map(
          (r) => `${r.enviado ? '🟢' : '🔴'} ${r.nombre} (${CANALES[r.tipo].nombre}): ${r.detalle}`,
        ),
      ].join('\n'),
      datos: { enviado: lista.every((r) => r.enviado), resultados: lista },
    };
  },
});
