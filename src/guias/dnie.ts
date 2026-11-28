import type { GuiaTexto } from './certificados.js';
import { URL_DNIE } from './reparacion.js';

/**
 * Guías del DNIe con datos oficiales del portal de la Policía Nacional, leídos
 * el 29/11/2026. Cada dato lleva su página de origen:
 *
 * - Validez del documento y de sus certificados (Real Decreto 255/2025, artículos 7.1 y 11.3):
 *   https://www.dnielectronico.es/PortalDNIe/PRF1_Cons02.action?pag=REF_1070
 * - Renovación de los certificados (aviso por correo un mes antes, presencia física,
 *   Puntos de Actualización, huella): pag=REF_1028 y el PDF
 *   https://www.dnielectronico.es/PDFs/RENOVACION_CERTIFICADOS.pdf
 * - Preguntas frecuentes sobre certificados (sin cita previa, la pérdida de validez
 *   del documento se lleva la de los certificados): pag=REF_1004
 * - Cambio de PIN (sobre ciego, no por internet, sin cita previa): pag=REF_330 y los PDF
 *   https://www.dnielectronico.es/PDFs/CAMBIO_PIN_CON_PIN.pdf
 *   https://www.dnielectronico.es/PDFs/CAMBIO_PIN_SIN_CONTRA.pdf (longitud del PIN: 12 a 16)
 * - PIN bloqueado y Punto de Actualización: pag=REF_1009 (requisitos técnicos)
 * - Pérdida del DNI y anulación de los certificados: pag=REF_1010 (seguridad)
 * - DNIeRemote (el móvil con NFC como lector del ordenador): pag=REF_1015 y
 *   https://www.dnielectronico.es/descargas/Apps/manual_DNIeRemote.html
 */

const PAGINA = 'https://www.dnielectronico.es/PortalDNIe/PRF1_Cons02.action?pag=';

export const URL_VALIDEZ_DNIE = `${PAGINA}REF_1070`;
export const URL_RENOVAR_CERTIFICADOS_DNIE = `${PAGINA}REF_1028`;
export const URL_GUIA_RENOVAR_CERTIFICADOS_DNIE =
  'https://www.dnielectronico.es/PDFs/RENOVACION_CERTIFICADOS.pdf';
export const URL_CAMBIAR_PIN_DNIE = `${PAGINA}REF_330`;
export const URL_GUIA_PIN_CONOCIDO = 'https://www.dnielectronico.es/PDFs/CAMBIO_PIN_CON_PIN.pdf';
export const URL_GUIA_PIN_OLVIDADO = 'https://www.dnielectronico.es/PDFs/CAMBIO_PIN_SIN_CONTRA.pdf';
export const URL_OFICINAS_DNIE = `${PAGINA}REF_400`;
export const URL_CITA_PREVIA_DNIE = 'https://www.citapreviadnie.es';
export const URL_DNIE_REMOTE = `${PAGINA}REF_1015`;

/** Plazo de validez de los certificados del DNIe (Real Decreto 255/2025, art. 11.3). */
export const ANIOS_VALIDEZ_CERTIFICADOS_DNIE = 2;

/** Días antes de la caducidad en los que llega el correo de aviso oficial («un mes antes»). */
export const DIAS_AVISO_OFICIAL_DNIE = 30;

const ENLACE_OFICINAS = { texto: 'Oficinas de expedición del DNI', url: URL_OFICINAS_DNIE };

export function guiaRenovarCertificadosDnie(diasRestantes: number | null): GuiaTexto {
  const pasos: string[] = [];
  if (diasRestantes !== null) {
    if (diasRestantes < 0) {
      pasos.push(
        `Tus certificados caducaron hace ${-diasRestantes} día${diasRestantes === -1 ? '' : 's'}: hasta que los renueves no podrás identificarte ni firmar con el DNIe. Se pueden renovar igualmente mientras el documento siga vigente.`,
      );
    } else {
      pasos.push(
        `A tus certificados les quedan ${diasRestantes} día${diasRestantes === 1 ? '' : 's'}. No hace falta esperar a que caduquen: se pueden renovar en cualquier momento.`,
      );
    }
  }
  pasos.push(
    'La renovación es gratuita, voluntaria y solo presencial: no hay forma de hacerla por internet.',
    'Ve a una oficina de expedición del DNI y usa uno de sus Puntos de Actualización del DNIe (unas máquinas con lector de tarjetas y de huellas). No hace falta cita previa ni esperar cola.',
    'Lleva tu DNIe. Te pedirá el PIN; si no lo recuerdas, en la misma máquina puedes cambiarlo con tu huella antes de renovar.',
    'En la máquina: mete el DNIe en el lector, escribe el PIN, elige «Renovar certificados» y acepta el aviso de que se borrarán las claves y certificados actuales para generar otros nuevos.',
    'Pon el dedo que te indique la pantalla en el lector de huellas. La renovación tarda unos minutos: no saques el DNIe hasta que termine.',
    'Al acabar, comprueba en la pantalla la nueva fecha de caducidad de los certificados.',
    `Los certificados nuevos duran ${ANIOS_VALIDEZ_CERTIFICADOS_DNIE} años, pero nunca más que el propio documento: si el DNI caduca, sus certificados dejan de valer.`,
    'Un mes antes de que caduquen, la Policía envía un aviso al correo que diste al expedir el DNI.',
  );
  return {
    titulo: 'Renovar los certificados del DNIe',
    pasos,
    enlaces: [
      {
        texto: 'Renovación de certificados (portal oficial del DNIe)',
        url: URL_RENOVAR_CERTIFICADOS_DNIE,
      },
      { texto: 'Guía oficial paso a paso (PDF)', url: URL_GUIA_RENOVAR_CERTIFICADOS_DNIE },
      ENLACE_OFICINAS,
    ],
  };
}

export type SituacionPin = 'general' | 'olvidado' | 'bloqueado' | 'cambiar' | 'perdido';

const PASOS_PIN_OLVIDADO = [
  'Ve a una oficina de expedición del DNI y usa un Punto de Actualización del DNIe. No hace falta cita previa ni esperar cola.',
  'Mete el DNIe en el lector de la máquina y, en la pantalla del PIN, pulsa «He olvidado mi contraseña».',
  'Pon el dedo que te indique la pantalla en el lector de huellas: la máquina compara tu huella con la que guarda el chip.',
  'Si coincide, elige «Cambiar contraseña» y escribe dos veces el PIN nuevo.',
];

const PASOS_PIN_CONOCIDO = [
  'Ve a una oficina de expedición del DNI y usa un Punto de Actualización del DNIe. No hace falta cita previa ni esperar cola.',
  'Mete el DNIe en el lector de la máquina y escribe tu PIN actual.',
  'Elige «Cambiar contraseña» y escribe dos veces el PIN nuevo.',
];

const PIN_NUEVO =
  'El PIN nuevo debe tener entre 12 y 16 caracteres; mejor si mezcla letras y números. Escríbelo solo en la máquina.';

const NUNCA_EN_CHAT =
  'Este servidor nunca pide, guarda ni comprueba tu PIN, y no puede saber si está bloqueado (para saberlo habría que probarlo). No lo escribas en el chat.';

export function guiaPinDnie(situacion: SituacionPin): GuiaTexto {
  const enlaces = [
    { texto: 'Cambiar el PIN (portal oficial del DNIe)', url: URL_CAMBIAR_PIN_DNIE },
    ENLACE_OFICINAS,
  ];
  switch (situacion) {
    case 'olvidado':
    case 'bloqueado':
      return {
        titulo:
          situacion === 'olvidado'
            ? 'He olvidado el PIN del DNIe'
            : 'El PIN del DNIe está bloqueado',
        pasos: [
          situacion === 'bloqueado'
            ? 'El PIN se bloquea tras varios intentos fallidos seguidos. No se puede desbloquear por internet ni desde casa.'
            : 'El PIN no se puede recuperar ni cambiar por internet: se cambia por otro nuevo en persona, con tu huella.',
          ...PASOS_PIN_OLVIDADO,
          PIN_NUEVO,
          NUNCA_EN_CHAT,
        ],
        enlaces: [
          ...enlaces,
          { texto: 'Guía oficial: cambiar el PIN sin conocerlo (PDF)', url: URL_GUIA_PIN_OLVIDADO },
        ],
      };
    case 'cambiar':
      return {
        titulo: 'Cambiar el PIN del DNIe',
        pasos: [
          'Por seguridad, el PIN no se puede cambiar por internet: solo en un Punto de Actualización del DNIe.',
          ...PASOS_PIN_CONOCIDO,
          PIN_NUEVO,
          NUNCA_EN_CHAT,
        ],
        enlaces: [
          ...enlaces,
          { texto: 'Guía oficial: cambiar el PIN conociéndolo (PDF)', url: URL_GUIA_PIN_CONOCIDO },
        ],
      };
    case 'perdido':
      return {
        titulo: 'He perdido el DNIe (o me lo han robado)',
        pasos: [
          'Si nadie conoce tu PIN, nadie puede usar tus certificados por internet: hace falta tener la tarjeta y el PIN a la vez.',
          'Aun así, tienes que ir a una oficina de expedición del DNI a comunicar la pérdida. Al hacerlo, los certificados de tu DNIe quedan anulados.',
          'Para el DNI nuevo hace falta cita previa.',
          NUNCA_EN_CHAT,
        ],
        enlaces: [
          { texto: 'Seguridad del DNI (portal oficial)', url: `${PAGINA}REF_1010` },
          { texto: 'Cita previa del DNI', url: URL_CITA_PREVIA_DNIE },
        ],
      };
    default:
      return {
        titulo: 'El PIN del DNIe',
        pasos: [
          'El PIN es la contraseña que protege las claves de tu DNIe. Te lo dieron en un sobre cerrado al expedir el DNI.',
          'Lo escribes tú, siempre en la ventana del sistema, de AutoFirma o de la máquina de la oficina; nunca en el chat.',
          'Si lo olvidas o se bloquea tras varios intentos fallidos, se cambia por uno nuevo en un Punto de Actualización del DNIe con tu huella, sin cita previa.',
          'Si lo conoces y quieres cambiarlo, también se hace en un Punto de Actualización: no se puede por internet.',
          PIN_NUEVO,
          NUNCA_EN_CHAT,
        ],
        enlaces,
      };
  }
}

/**
 * Validez del documento físico según la edad al expedirlo o renovarlo
 * (Real Decreto 255/2025, art. 7.1). Solo informativa: la fecha que vale es la impresa.
 */
export const VALIDEZ_DOCUMENTO = [
  'Menos de 5 años: 2 años.',
  'De 5 a 29 años: 5 años.',
  'De 30 a 69 años: 10 años.',
  'Desde los 70 años: más de 10 años (se indica una fecha).',
  'Excepcionalmente, 1 año (por ejemplo, si no se pueden tomar las huellas en ese momento).',
] as const;

export const ENLACE_PORTAL_DNIE = { texto: 'Portal oficial del DNIe', url: URL_DNIE };
