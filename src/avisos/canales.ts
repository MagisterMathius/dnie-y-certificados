import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ConfiguracionCargada } from '../nucleo/configuracion.js';
import { textoDeError } from '../nucleo/errores.js';
import type { AlmacenSecretos } from '../plataforma/secretos.js';
import { type Aviso, textoPlazoAviso } from './comprobar.js';

/**
 * Canales de aviso: además de la notificación del sistema, la persona puede recibir
 * los avisos de caducidad en el móvil, el correo o sus automatizaciones.
 *
 * Formatos tomados de la documentación oficial de cada servicio (29/11/2026):
 * - ntfy: https://docs.ntfy.sh/publish/ (JSON a la raíz: topic, message, title; token «Bearer»).
 * - Telegram: https://core.telegram.org/bots/api#sendmessage (chat_id, text; 4096 caracteres).
 * - Gotify: https://gotify.net/docs/pushmsg (POST /message, cabecera X-Gotify-Key; title, message, priority).
 * - Pushover: https://pushover.net/api (token, user, message ≤ 1024, title ≤ 250).
 * - Discord: https://docs.discord.com/developers/resources/webhook (content ≤ 2000).
 * - Slack: https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks (text).
 * - Google Chat: https://developers.google.com/workspace/chat/quickstart/webhooks (text).
 * - Teams (Workflows): https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook (Adaptive Card).
 * - Matrix: https://spec.matrix.org/latest/client-server-api/ (PUT …/send/m.room.message/{txnId}, msgtype m.text).
 * - Apprise API: https://github.com/caronc/apprise-api (POST /notify o /notify/{KEY}: urls, title, body, type).
 * - Correo: nodemailer (https://nodemailer.com/smtp).
 *
 * El mensaje nunca lleva datos personales (decisión del 29/11/2026): solo el tipo de
 * certificado y la fecha. Las claves se leen del almacén del sistema al enviar.
 */

export const TIPOS_CANAL = [
  'ntfy',
  'telegram',
  'pushover',
  'gotify',
  'correo',
  'webhook',
  'discord',
  'slack',
  'teams',
  'google_chat',
  'matrix',
  'apprise',
  'comando',
] as const;
export type TipoCanal = (typeof TIPOS_CANAL)[number];

export interface CampoCanal {
  clave: string;
  pregunta: string;
  secreto?: boolean;
  opcional?: boolean;
  defecto?: string;
  url?: boolean;
}

export interface DefinicionCanal {
  nombre: string;
  descripcion: string;
  campos: CampoCanal[];
}

const URL_WEBHOOK = (servicio: string): CampoCanal => ({
  clave: 'url',
  pregunta: `URL del webhook de ${servicio} (es la llave: se guarda en el almacén de claves)`,
  secreto: true,
  url: true,
});

export const CANALES: Record<TipoCanal, DefinicionCanal> = {
  ntfy: {
    nombre: 'ntfy',
    descripcion:
      'Notificaciones en el móvil (Android e iOS) y en el navegador, con ntfy.sh o un servidor propio.',
    campos: [
      { clave: 'servidor', pregunta: 'Servidor de ntfy', defecto: 'https://ntfy.sh', url: true },
      {
        clave: 'tema',
        pregunta:
          'Tema (en ntfy.sh, cualquiera que lo sepa puede leerlo: usa uno difícil de adivinar)',
        secreto: true,
      },
      {
        clave: 'token',
        pregunta: 'Token de acceso (déjalo vacío si el tema es público)',
        secreto: true,
        opcional: true,
      },
    ],
  },
  telegram: {
    nombre: 'Telegram',
    descripcion: 'Un mensaje de un bot de Telegram propio (créalo con @BotFather).',
    campos: [
      { clave: 'token', pregunta: 'Token del bot', secreto: true },
      { clave: 'chat_id', pregunta: 'Identificador del chat donde escribe el bot' },
    ],
  },
  pushover: {
    nombre: 'Pushover',
    descripcion: 'Notificaciones en Android, iOS y escritorio con Pushover.',
    campos: [
      { clave: 'token', pregunta: 'Token de la aplicación', secreto: true },
      { clave: 'usuario', pregunta: 'Clave de usuario o de grupo', secreto: true },
    ],
  },
  gotify: {
    nombre: 'Gotify',
    descripcion: 'Notificaciones en Android con un servidor Gotify propio.',
    campos: [
      { clave: 'servidor', pregunta: 'Dirección del servidor Gotify', url: true },
      { clave: 'token', pregunta: 'Token de la aplicación', secreto: true },
    ],
  },
  correo: {
    nombre: 'Correo electrónico',
    descripcion:
      'Un correo por SMTP (Gmail, Outlook u otro; usa una contraseña de aplicación, no la de tu cuenta).',
    campos: [
      { clave: 'servidor', pregunta: 'Servidor SMTP (por ejemplo, smtp.gmail.com)' },
      { clave: 'puerto', pregunta: 'Puerto (587 con STARTTLS o 465 con TLS)', defecto: '587' },
      { clave: 'usuario', pregunta: 'Usuario del correo' },
      { clave: 'contrasena', pregunta: 'Contraseña de aplicación', secreto: true },
      { clave: 'de', pregunta: 'Remitente (normalmente, tu propia dirección)' },
      { clave: 'para', pregunta: 'Destinatario' },
    ],
  },
  webhook: {
    nombre: 'Webhook genérico',
    descripcion: 'Un JSON para n8n, Make, Zapier, IFTTT, Node-RED o Home Assistant.',
    campos: [URL_WEBHOOK('tu automatización')],
  },
  discord: {
    nombre: 'Discord',
    descripcion: 'Un mensaje en un canal de Discord.',
    campos: [URL_WEBHOOK('Discord')],
  },
  slack: {
    nombre: 'Slack, Mattermost o Rocket.Chat',
    descripcion: 'Un mensaje en un canal con un webhook de entrada.',
    campos: [URL_WEBHOOK('Slack (o Mattermost, o Rocket.Chat)')],
  },
  teams: {
    nombre: 'Microsoft Teams',
    descripcion: 'Un mensaje en un canal de Teams con un webhook de Workflows.',
    campos: [URL_WEBHOOK('Workflows de Teams')],
  },
  google_chat: {
    nombre: 'Google Chat',
    descripcion: 'Un mensaje en un espacio de Google Chat.',
    campos: [URL_WEBHOOK('Google Chat')],
  },
  matrix: {
    nombre: 'Matrix',
    descripcion: 'Un mensaje en una sala de Matrix (Element u otro cliente).',
    campos: [
      { clave: 'servidor', pregunta: 'Servidor (por ejemplo, https://matrix.org)', url: true },
      { clave: 'sala', pregunta: 'Identificador de la sala (empieza por «!»)' },
      { clave: 'token', pregunta: 'Token de acceso de la cuenta que escribe', secreto: true },
    ],
  },
  apprise: {
    nombre: 'Apprise API',
    descripcion: 'Un servidor Apprise propio, que reenvía a más de 100 servicios (SMS, Signal…).',
    campos: [
      { clave: 'servidor', pregunta: 'Dirección del servidor Apprise API', url: true },
      {
        clave: 'clave',
        pregunta: 'Clave de una configuración guardada (vacía si das las URL)',
        opcional: true,
      },
      {
        clave: 'urls',
        pregunta: 'URL de Apprise de destino (vacía si usas una clave)',
        secreto: true,
        opcional: true,
      },
    ],
  },
  comando: {
    nombre: 'Comando propio',
    descripcion:
      'Un programa tuyo que recibe el aviso por la entrada estándar (sin intérprete de órdenes).',
    campos: [
      { clave: 'programa', pregunta: 'Ruta completa del programa' },
      {
        clave: 'argumentos',
        pregunta: 'Argumentos, separados por espacios (opcional)',
        opcional: true,
      },
    ],
  },
};

export interface Canal {
  id: string;
  tipo: TipoCanal;
  activo: boolean;
  /** Valores que no son secretos (servidor, chat, destinatario…). */
  opciones: Record<string, string>;
}

export interface ArchivoCanales {
  version: 1;
  canales: Canal[];
}

export const NOMBRE_CANALES = 'canales.json';
export const NOMBRE_SECRETOS = 'secretos.json';

export function rutaCanales(configuracion: Pick<ConfiguracionCargada, 'ruta'>): string {
  return join(dirname(configuracion.ruta), NOMBRE_CANALES);
}

export function rutaSecretosArchivo(configuracion: Pick<ConfiguracionCargada, 'ruta'>): string {
  return join(dirname(configuracion.ruta), NOMBRE_SECRETOS);
}

export function cuentaSecreto(id: string, clave: string): string {
  return `canal:${id}:${clave}`;
}

export async function leerCanales(ruta: string): Promise<ArchivoCanales> {
  try {
    const datos = JSON.parse(await readFile(ruta, 'utf8')) as ArchivoCanales;
    if (Array.isArray(datos.canales)) {
      return {
        version: 1,
        canales: datos.canales.filter((c) => (TIPOS_CANAL as readonly string[]).includes(c.tipo)),
      };
    }
  } catch {
    // Sin archivo o dañado: ningún canal.
  }
  return { version: 1, canales: [] };
}

export async function guardarCanales(ruta: string, datos: ArchivoCanales): Promise<void> {
  await mkdir(dirname(ruta), { recursive: true });
  await writeFile(`${ruta}.tmp`, `${JSON.stringify(datos, null, 2)}\n`, 'utf8');
  await rename(`${ruta}.tmp`, ruta);
}

/** Comprueba un valor dado por la persona; devuelve el motivo si no vale. */
export function validarCampo(campo: CampoCanal, valor: string): string | null {
  if (valor === '') return campo.opcional || campo.defecto ? null : 'Este dato es obligatorio.';
  if (valor.length > 2000) return 'Es demasiado largo.';
  if ([...valor].some((c) => (c.codePointAt(0) ?? 0) < 0x20))
    return 'No puede llevar saltos de línea.';
  if (campo.url && !/^https?:\/\/[^\s]+$/i.test(valor))
    return 'Tiene que ser una dirección http:// o https://.';
  return null;
}

/** Descripción del certificado sin datos personales. */
export function certificadoSinDatos(a: Pick<Aviso, 'origen' | 'uso_dnie'>): string {
  if (a.origen === 'dnie') {
    if (a.uso_dnie === 'firma') return 'El certificado de firma del DNIe';
    if (a.uso_dnie === 'autenticacion') return 'El certificado de autenticación del DNIe';
    return 'Un certificado del DNIe';
  }
  if (a.origen === 'fnmt') return 'Un certificado de la FNMT';
  return 'Un certificado';
}

export interface MensajeAviso {
  titulo: string;
  texto: string;
  avisos: Array<{ certificado: string; caduca: string; dias: number }>;
}

/** Mensaje para los canales externos: sin nombres, DNI ni números de serie. */
export function mensajeCanales(avisos: Aviso[]): MensajeAviso {
  const titulo =
    avisos.length === 1
      ? (avisos[0]?.dias ?? 0) < 0
        ? 'Un certificado ha caducado'
        : 'Un certificado caduca pronto'
      : `${avisos.length} certificados caducan pronto`;
  const lineas = avisos.map((a) => `${certificadoSinDatos(a)} ${textoPlazoAviso(a)}.`);
  lineas.push('Pregunta a Claude cómo renovarlo.');
  return {
    titulo,
    texto: lineas.join('\n'),
    avisos: avisos.map((a) => ({
      certificado: certificadoSinDatos(a),
      caduca: a.caduca.slice(0, 10),
      dias: a.dias,
    })),
  };
}

export const MENSAJE_PRUEBA: MensajeAviso = {
  titulo: 'Aviso de prueba de DNIe y Certificados',
  texto:
    'Si lees esto, este canal funciona. Aquí recibirás los avisos de caducidad de tus certificados.',
  avisos: [],
};

export interface Peticion {
  url: string;
  metodo: 'POST' | 'PUT';
  cabeceras: Record<string, string>;
  cuerpo: string | URLSearchParams | FormData;
}

const corto = (texto: string, maximo: number) =>
  texto.length <= maximo ? texto : `${texto.slice(0, maximo - 1)}…`;
const sinBarra = (url: string) => url.replace(/\/+$/, '');
const JSON_UTF8 = { 'Content-Type': 'application/json; charset=utf-8' };

/** Petición HTTP de un canal (todos menos correo y comando). `v` junta opciones y claves. */
export function peticionCanal(
  tipo: TipoCanal,
  v: Record<string, string>,
  m: MensajeAviso,
  idTransaccion: string = randomUUID(),
): Peticion {
  const completo = `${m.titulo}\n${m.texto}`;
  const json = (url: string, datos: unknown, cabeceras: Record<string, string> = {}): Peticion => ({
    url,
    metodo: 'POST',
    cabeceras: { ...JSON_UTF8, ...cabeceras },
    cuerpo: JSON.stringify(datos),
  });
  switch (tipo) {
    case 'ntfy':
      return json(
        `${sinBarra(v.servidor || 'https://ntfy.sh')}/`,
        { topic: v.tema, title: corto(m.titulo, 250), message: corto(m.texto, 4000) },
        v.token ? { Authorization: `Bearer ${v.token}` } : {},
      );
    case 'telegram':
      return json(`https://api.telegram.org/bot${v.token}/sendMessage`, {
        chat_id: v.chat_id,
        text: corto(completo, 4096),
      });
    case 'pushover':
      return {
        url: 'https://api.pushover.net/1/messages.json',
        metodo: 'POST',
        cabeceras: {},
        cuerpo: new URLSearchParams({
          token: v.token ?? '',
          user: v.usuario ?? '',
          title: corto(m.titulo, 250),
          message: corto(m.texto, 1024),
        }),
      };
    case 'gotify': {
      const formulario = new FormData();
      formulario.set('title', m.titulo);
      formulario.set('message', m.texto);
      formulario.set('priority', '5');
      return {
        url: `${sinBarra(v.servidor ?? '')}/message`,
        metodo: 'POST',
        cabeceras: { 'X-Gotify-Key': v.token ?? '' },
        cuerpo: formulario,
      };
    }
    case 'webhook':
      return json(v.url ?? '', {
        origen: 'dnie-y-certificados',
        tipo: 'aviso_caducidad',
        titulo: m.titulo,
        texto: m.texto,
        avisos: m.avisos,
      });
    case 'discord':
      return json(v.url ?? '', { content: corto(completo, 2000) });
    case 'slack':
    case 'google_chat':
      return json(v.url ?? '', { text: completo });
    case 'teams':
      return json(v.url ?? '', {
        type: 'message',
        attachments: [
          {
            contentType: 'application/vnd.microsoft.card.adaptive',
            contentUrl: null,
            content: {
              $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
              type: 'AdaptiveCard',
              version: '1.2',
              body: [
                { type: 'TextBlock', text: m.titulo, weight: 'Bolder', wrap: true },
                { type: 'TextBlock', text: m.texto, wrap: true },
              ],
            },
          },
        ],
      });
    case 'matrix':
      return {
        ...json(
          `${sinBarra(v.servidor ?? '')}/_matrix/client/v3/rooms/${encodeURIComponent(v.sala ?? '')}/send/m.room.message/${encodeURIComponent(idTransaccion)}`,
          { msgtype: 'm.text', body: completo },
          { Authorization: `Bearer ${v.token}` },
        ),
        metodo: 'PUT',
      };
    case 'apprise':
      return json(
        `${sinBarra(v.servidor ?? '')}/notify${v.clave ? `/${encodeURIComponent(v.clave)}` : ''}`,
        { ...(v.urls ? { urls: v.urls } : {}), title: m.titulo, body: m.texto, type: 'warning' },
      );
    case 'correo':
    case 'comando':
      throw new Error(`El canal «${tipo}» no se envía por HTTP.`);
  }
}

export interface Dependencias {
  almacen: AlmacenSecretos;
  fetch?: typeof fetch;
  enviarCorreo?: (v: Record<string, string>, m: MensajeAviso) => Promise<void>;
  ejecutarComando?: (programa: string, argumentos: string[], entrada: string) => Promise<number>;
}

/** Junta las opciones del canal con sus claves del almacén. */
async function valoresCanal(
  canal: Canal,
  almacen: AlmacenSecretos,
): Promise<Record<string, string>> {
  const valores = { ...canal.opciones };
  for (const campo of CANALES[canal.tipo].campos) {
    if (!campo.secreto) continue;
    const secreto = await almacen.leer(cuentaSecreto(canal.id, campo.clave));
    if (secreto) valores[campo.clave] = secreto;
    else if (!campo.opcional) throw new Error(`falta «${campo.clave}» en el ${almacen.nombre}`);
  }
  return valores;
}

export interface ResultadoEnvio {
  id: string;
  tipo: TipoCanal;
  enviado: boolean;
  detalle: string;
}

/** Envía un mensaje por un canal. Nunca lanza: devuelve el resultado explicado. */
export async function enviarPorCanal(
  canal: Canal,
  mensaje: MensajeAviso,
  dependencias: Dependencias,
): Promise<ResultadoEnvio> {
  const resultado = (enviado: boolean, detalle: string): ResultadoEnvio => ({
    id: canal.id,
    tipo: canal.tipo,
    enviado,
    detalle,
  });
  try {
    const v = await valoresCanal(canal, dependencias.almacen);
    if (canal.tipo === 'correo') {
      if (!dependencias.enviarCorreo)
        return resultado(false, 'El envío de correo no está disponible.');
      await dependencias.enviarCorreo(v, mensaje);
      return resultado(true, 'Correo enviado.');
    }
    if (canal.tipo === 'comando') {
      if (!dependencias.ejecutarComando)
        return resultado(false, 'Los comandos propios no están disponibles.');
      const argumentos = (v.argumentos ?? '').split(/\s+/).filter(Boolean);
      const codigo = await dependencias.ejecutarComando(
        v.programa ?? '',
        argumentos,
        `${mensaje.titulo}\n${mensaje.texto}\n`,
      );
      return codigo === 0
        ? resultado(true, 'El programa ha recibido el aviso.')
        : resultado(false, `El programa ha terminado con el código ${codigo}.`);
    }
    const p = peticionCanal(canal.tipo, v, mensaje);
    const respuesta = await (dependencias.fetch ?? fetch)(p.url, {
      method: p.metodo,
      headers: p.cabeceras,
      body: p.cuerpo,
      signal: AbortSignal.timeout(20_000),
    });
    return respuesta.ok
      ? resultado(true, 'Enviado.')
      : resultado(false, `El servicio ha respondido con el código ${respuesta.status}.`);
  } catch (error) {
    // Nunca se incluye la URL ni las claves en el detalle: solo la causa.
    return resultado(false, `No se ha podido enviar: ${textoDeError(error)}`);
  }
}
