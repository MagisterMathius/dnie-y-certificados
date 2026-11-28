import type { Sistema } from '../plataforma/tipos.js';
import { URL_DNIE } from './reparacion.js';

/**
 * Guías de renovación y de copia de certificados.
 * Datos de la FNMT tomados de https://www.sede.fnmt.gob.es/certificados/persona-fisica/renovar
 * (y sus subpáginas «configuracion-previa» y «solicitar-renovacion»), leídas el 28/11/2026.
 */

export const URL_RENOVAR_FNMT = 'https://www.sede.fnmt.gob.es/certificados/persona-fisica/renovar';
export const URL_REPRESENTANTE_FNMT =
  'https://www.sede.fnmt.gob.es/certificados/certificado-de-representante';

export interface GuiaTexto {
  titulo: string;
  pasos: string[];
  enlaces: { texto: string; url: string }[];
}

export function guiaRenovacionFnmtPersonaFisica(diasRestantes: number): GuiaTexto {
  const pasos: string[] = [];
  if (diasRestantes < 0) {
    pasos.push(
      'Este certificado ya ha caducado. La renovación por internet de la FNMT solo está disponible durante los 60 días previos a la caducidad, así que consulta en su sede cómo obtener uno nuevo.',
    );
  } else if (diasRestantes > 60) {
    pasos.push(
      `Todavía no se puede renovar: la FNMT permite renovarlo por internet durante los 60 días previos a la caducidad (faltan ${diasRestantes} días).`,
    );
  } else {
    pasos.push(
      'Ya se puede renovar por internet: la FNMT lo permite durante los 60 días previos a la caducidad, siempre que no esté revocado.',
    );
  }
  pasos.push(
    'Si la vez anterior ya lo renovaste por internet, para el siguiente la FNMT pide volver a acreditar tu identidad (en una oficina, por videoidentificación o con el DNIe).',
    'Los pasos en la sede de la FNMT son: 1) configuración previa (instalar el Configurador FNMT-RCM); 2) solicitar la renovación con el certificado instalado (recibirás un código de solicitud por correo); 3) descargar el certificado nuevo, aproximadamente una hora después.',
    'Durante la solicitud eliges una contraseña que la FNMT no puede recuperar. Escríbela solo en la página de la FNMT, nunca en el chat.',
  );
  return {
    titulo: 'Renovar un certificado de persona física de la FNMT',
    pasos,
    enlaces: [{ texto: 'Renovación en la sede de la FNMT', url: URL_RENOVAR_FNMT }],
  };
}

export const GUIA_RENOVACION_REPRESENTANTE: GuiaTexto = {
  titulo: 'Renovar un certificado de representante de la FNMT',
  pasos: [
    'Las condiciones dependen del tipo de certificado de representante (administrador único o solidario, persona jurídica o entidad sin personalidad jurídica).',
    'Consulta en la sede de la FNMT las condiciones de renovación de tu tipo de certificado antes de que caduque.',
  ],
  enlaces: [{ texto: 'Certificados de representante (FNMT)', url: URL_REPRESENTANTE_FNMT }],
};

export const GUIA_RENOVACION_DNIE: GuiaTexto = {
  titulo: 'Renovar los certificados del DNIe',
  pasos: [
    'Los certificados del DNIe caducan antes que el propio documento y se renuevan aparte, en los puntos de actualización del DNIe de las oficinas de expedición, con tu DNIe.',
    'Consulta en el portal oficial del DNIe qué necesitas llevar y si tu oficina pide cita previa.',
  ],
  enlaces: [{ texto: 'Portal oficial del DNIe', url: URL_DNIE }],
};

export function guiaRenovacionOtro(emisor: string): GuiaTexto {
  return {
    titulo: 'Renovar el certificado',
    pasos: [
      `Este certificado lo emitió «${emisor}». La renovación se hace con esa autoridad: consulta su página web antes de que caduque.`,
    ],
    enlaces: [],
  };
}

const EXPORTAR: Record<Sistema, string[]> = {
  windows: [
    'Pulsa las teclas Windows + R, escribe certmgr.msc y pulsa Intro.',
    'Abre «Personal» > «Certificados» y busca el certificado.',
    'Haz clic derecho sobre él > «Todas las tareas» > «Exportar…».',
    'Elige «Sí, exportar la clave privada» y el formato .pfx. Si esa opción aparece desactivada, el certificado se instaló sin permitir copias y no se puede exportar.',
    'Pon una contraseña en la ventana de Windows. Elígela tú y no la escribas en el chat.',
    'Guarda el archivo en un lugar seguro y fuera del equipo, por ejemplo en un USB que guardes aparte.',
  ],
  macos: [
    'Abre «Acceso a Llaveros» y busca el certificado en «Mis certificados».',
    'Haz clic derecho sobre él > «Exportar…» y elige el formato .p12.',
    'Pon una contraseña en la ventana de macOS. Elígela tú y no la escribas en el chat.',
    'Guarda el archivo en un lugar seguro y fuera del equipo.',
  ],
  linux: [
    'En Firefox: Ajustes > Privacidad y seguridad > Ver certificados > «Sus certificados».',
    'Selecciona el certificado y pulsa «Hacer copia…».',
    'Pon una contraseña en la ventana de Firefox. Elígela tú y no la escribas en el chat.',
    'Guarda el archivo en un lugar seguro y fuera del equipo.',
  ],
};

export function guiaExportar(sistema: Sistema, enTarjeta: boolean): GuiaTexto {
  if (enTarjeta) {
    return {
      titulo: 'Este certificado no se puede copiar',
      pasos: [
        'Su clave está dentro de la tarjeta (por ejemplo, el DNIe) y está hecha para no salir nunca de ella.',
        'No necesita copia: si pierdes la tarjeta o caducan sus certificados, se renuevan.',
      ],
      enlaces: [],
    };
  }
  return {
    titulo: 'Hacer una copia de seguridad del certificado',
    pasos: EXPORTAR[sistema],
    enlaces: [],
  };
}

export function textoGuiaSimple(guia: GuiaTexto): string {
  const lineas = [`## ${guia.titulo}`, ''];
  guia.pasos.forEach((paso, i) => {
    lineas.push(`${i + 1}. ${paso}`);
  });
  if (guia.enlaces.length > 0) {
    lineas.push('', 'Enlaces oficiales:', ...guia.enlaces.map((e) => `- ${e.texto}: ${e.url}`));
  }
  return lineas.join('\n');
}
