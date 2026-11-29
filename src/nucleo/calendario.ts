import { createHash } from 'node:crypto';

/**
 * Archivo de calendario (iCalendar, RFC 5545: https://www.rfc-editor.org/rfc/rfc5545)
 * con un evento de día completo por cada caducidad y una alarma por cada plazo de
 * aviso. Se importa en Google Calendar, Outlook o Apple Calendar sin red ni claves.
 *
 * - 3.1: líneas de 75 octetos como máximo, plegadas con CRLF y un espacio.
 * - 3.3.11: en los textos se escapan «\», «;», «,» y los saltos de línea.
 * - 3.6.6 y 3.8.6.3: alarmas DISPLAY con TRIGGER relativo al inicio (-P30D).
 */

export interface EventoCaducidad {
  /** Identificador estable del certificado (no se escribe tal cual: se resume). */
  id: string;
  /** Texto sin datos personales («El certificado de firma del DNIe»). */
  certificado: string;
  /** Fecha de caducidad (ISO 8601). */
  caduca: string;
}

function escaparTexto(texto: string): string {
  return texto
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Pliega una línea en trozos de 75 octetos como máximo, sin partir caracteres. */
export function plegarLinea(linea: string): string {
  const trozos: string[] = [];
  let actual = '';
  let octetos = 0;
  for (const caracter of linea) {
    const tamano = Buffer.byteLength(caracter, 'utf8');
    const limite = trozos.length === 0 ? 75 : 74; // las continuaciones empiezan con un espacio
    if (octetos + tamano > limite) {
      trozos.push(actual);
      actual = '';
      octetos = 0;
    }
    actual += caracter;
    octetos += tamano;
  }
  trozos.push(actual);
  return trozos.join('\r\n ');
}

const fechaIcs = (iso: string) => iso.slice(0, 10).replace(/-/g, '');
const marcaIcs = (fecha: Date) => `${fecha.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;

function diaSiguiente(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}

export function crearCalendario(
  eventos: readonly EventoCaducidad[],
  plazos: readonly number[],
  ahora: Date,
): string {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DNIe y Certificados//Caducidades//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Caducidad de certificados',
  ];
  for (const e of eventos) {
    // UID estable: al volver a importar se actualiza el evento en vez de duplicarlo.
    const uid = createHash('sha256').update(e.id).digest('hex').slice(0, 24);
    const resumen = `Caduca: ${e.certificado.charAt(0).toLowerCase()}${e.certificado.slice(1)}`;
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${uid}@dnie-y-certificados`,
      `DTSTAMP:${marcaIcs(ahora)}`,
      `DTSTART;VALUE=DATE:${fechaIcs(e.caduca)}`,
      `DTEND;VALUE=DATE:${fechaIcs(diaSiguiente(e.caduca))}`,
      `SUMMARY:${escaparTexto(resumen)}`,
      `DESCRIPTION:${escaparTexto(`${e.certificado} caduca este día. Renuévalo antes para no quedarte a mitad de un trámite; pregunta a Claude cómo hacerlo.`)}`,
      'TRANSP:TRANSPARENT',
    );
    for (const dias of [...new Set(plazos)].sort((a, b) => b - a)) {
      lineas.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escaparTexto(`${e.certificado} caduca en ${dias} días`)}`,
        `TRIGGER:-P${dias}D`,
        'END:VALARM',
      );
    }
    lineas.push('END:VEVENT');
  }
  lineas.push('END:VCALENDAR');
  return `${lineas.map(plegarLinea).join('\r\n')}\r\n`;
}
