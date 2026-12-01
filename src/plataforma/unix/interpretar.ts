import { createHash, X509Certificate } from 'node:crypto';
import type { DiaSemana } from '../../avisos/tarea.js';
import type { Lector, RaizInstalada } from '../tipos.js';

/**
 * Funciones puras que interpretan la salida de los comandos de macOS y Linux.
 * Están separadas para probarlas con salidas simuladas en cualquier sistema.
 *
 * Fuentes de los formatos:
 * - `security` de macOS: código de Apple, SecurityTool/macOS/keychain_find.c e identity_find.m
 *   https://github.com/apple-oss-distributions/Security/tree/main/SecurityTool/macOS
 * - `opensc-tool` y `pkcs11-tool`: código de OpenSC, src/tools/opensc-tool.c y pkcs11-tool.c
 *   https://github.com/OpenSC/OpenSC/tree/master/src/tools
 * - launchd.plist(5): https://github.com/apple-oss-distributions/launchd/blob/main/man/launchd.plist.5
 * - systemd.timer(5) y systemd.time(7): https://www.freedesktop.org/software/systemd/man/latest/
 */

/** Extrae los certificados (DER) de un texto con bloques PEM. */
export function certificadosPem(texto: string): Uint8Array[] {
  const resultado: Uint8Array[] = [];
  const patron = /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g;
  for (const bloque of texto.matchAll(patron)) {
    const base64 = (bloque[1] ?? '').replace(/\s+/g, '');
    if (base64) resultado.push(new Uint8Array(Buffer.from(base64, 'base64')));
  }
  return resultado;
}

/**
 * `security find-certificate -a -Z -p`: para cada certificado escribe
 * «SHA-256 hash: …», «SHA-1 hash: …» (hexadecimal en mayúsculas) y el bloque PEM.
 */
export function leerFindCertificate(texto: string): { sha1: string; der: Uint8Array }[] {
  const resultado: { sha1: string; der: Uint8Array }[] = [];
  const patron =
    /SHA-1 hash:\s*([0-9A-Fa-f]{40})\s*-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g;
  for (const bloque of texto.matchAll(patron)) {
    const base64 = (bloque[2] ?? '').replace(/\s+/g, '');
    if (bloque[1] && base64) {
      resultado.push({
        sha1: bloque[1].toUpperCase(),
        der: new Uint8Array(Buffer.from(base64, 'base64')),
      });
    }
  }
  return resultado;
}

/**
 * `security find-identity` (sin -v, para incluir también las caducadas): cada
 * identidad (certificado con su clave privada) sale como «  1) <SHA-1> "nombre"».
 */
export function leerFindIdentity(texto: string): Set<string> {
  const huellas = new Set<string>();
  for (const linea of texto.split(/\r?\n/)) {
    const encontrada = linea.match(/^\s*\d+\)\s+([0-9A-Fa-f]{40})\b/);
    if (encontrada?.[1]) huellas.add(encontrada[1].toUpperCase());
  }
  return huellas;
}

/**
 * `opensc-tool -v --list-readers`. Cada lector es una fila con anchos fijos
 * (`printf("%-5d%-6s%-10s%s\n", …)`: número, «Yes»/«No», «PIN pad» y nombre) y,
 * con `-v` y tarjeta dentro, una línea con cinco espacios, el ATR y el estado.
 */
export function leerLectoresOpensc(texto: string): Lector[] {
  const lectores: Lector[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    if (/^\d/.test(linea)) {
      const tarjeta = linea.slice(5, 11).trim();
      lectores.push({
        nombre: linea.slice(21).trim(),
        tarjeta: tarjeta === 'Yes' ? 'presente' : tarjeta === 'No' ? 'vacio' : 'desconocido',
        en_uso_exclusivo: false,
      });
      continue;
    }
    const ultimo = lectores.at(-1);
    const detalle = linea.match(/^ {5}((?:[0-9A-Fa-f]{2}:)+[0-9A-Fa-f]{2})\b(.*)$/);
    if (ultimo && detalle?.[1] && ultimo.tarjeta === 'presente' && !ultimo.atr) {
      ultimo.atr = detalle[1].toUpperCase();
      ultimo.en_uso_exclusivo = /\[EXCLUSIVE\]/.test(detalle[2] ?? '');
    }
  }
  return lectores;
}

/**
 * Identificadores de los certificados de `pkcs11-tool --list-objects --type cert`.
 * El ID sale como hexadecimal separado por «:» o, si ocupa hasta 4 bytes, como
 * «69 (0x45)». Se devuelve en hexadecimal sin separadores, listo para `--id`.
 */
export function leerIdsCertificadosPkcs11(texto: string): string[] {
  const ids: string[] = [];
  let enCertificado = false;
  for (const linea of texto.split(/\r?\n/)) {
    if (/^\S/.test(linea)) enCertificado = linea.startsWith('Certificate Object');
    if (!enCertificado) continue;
    const id = linea.match(/^\s+ID:\s+(.+)$/);
    if (!id?.[1]) continue;
    const valor = id[1].trim();
    const corto = valor.match(/\(0x([0-9A-Fa-f]+)\)/);
    const hex = (corto?.[1] ?? valor).replace(/[^0-9A-Fa-f]/g, '').toLowerCase();
    if (hex && !ids.includes(hex)) ids.push(hex);
  }
  return ids;
}

/** Certificado raíz en el formato común de las plataformas. */
export function aRaiz(der: Uint8Array, almacen: string): RaizInstalada | null {
  try {
    const certificado = new X509Certificate(Buffer.from(der));
    return {
      almacen,
      sujeto: certificado.subject.split(/\r?\n/).join(', '),
      sha1: createHash('sha1').update(der).digest('hex').toUpperCase(),
      sha256: createHash('sha256').update(der).digest('hex').toUpperCase(),
    };
  } catch {
    return null;
  }
}

/** Versión y proveedor a partir de `java -version` (que escribe en la salida de errores). */
export function leerVersionJava(texto: string): {
  version: string | null;
  proveedor: string | null;
} {
  const version = texto.match(/version "([^"]+)"/)?.[1] ?? null;
  const entorno = texto.split(/\r?\n/)[1]?.trim() ?? '';
  const proveedor = /Temurin/i.test(entorno)
    ? 'Temurin'
    : /OpenJDK/i.test(entorno)
      ? 'OpenJDK'
      : /Java\(TM\)/i.test(entorno)
        ? 'Oracle'
        : null;
  return { version, proveedor };
}

/**
 * `true` si el texto es la ayuda de «listaliases -help» de AutoFirma: «Sintaxis» y el nombre
 * de la orden (CommandLineParameters y commandlinemessages_es_ES.properties del código oficial,
 * https://github.com/ctt-gob-es/clienteafirma/tree/master/afirma-simple/src/main).
 */
export function esAyudaDeAutofirma(texto: string): boolean {
  return /Sintaxis|listaliases/i.test(texto);
}

/** Texto para una cadena de AppleScript entre comillas dobles. */
export function textoAppleScript(texto: string): string {
  return `"${texto.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

/** Texto para zenity, que interpreta marcas Pango: se escapan &, < y >. */
export function textoPango(texto: string): string {
  return texto.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function textoXml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Día de la semana de launchd y de cron: 0 y 7 son domingo, 1 es lunes. */
export const DIA_LAUNCHD: Record<DiaSemana, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
};

/** Día de la semana en el formato de systemd.time(7). */
export const DIA_SYSTEMD: Record<DiaSemana, string> = {
  lunes: 'Mon',
  martes: 'Tue',
  miercoles: 'Wed',
  jueves: 'Thu',
  viernes: 'Fri',
  sabado: 'Sat',
  domingo: 'Sun',
};

function horaYMinuto(hora: string): { h: number; m: number } {
  const partes = hora.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!partes) throw new Error('Hora no válida.');
  return { h: Number(partes[1]), m: Number(partes[2]) };
}

/** Agente de launchd que ejecuta la orden cada semana. Si el Mac está dormido, se ejecuta al despertar. */
export function plistLaunchd(
  etiqueta: string,
  argumentos: readonly string[],
  dia: DiaSemana,
  hora: string,
): string {
  const { h, m } = horaYMinuto(hora);
  const lista = argumentos.map((a) => `    <string>${textoXml(a)}</string>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${textoXml(etiqueta)}</string>
  <key>ProgramArguments</key>
  <array>
${lista}
  </array>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Weekday</key>
    <integer>${DIA_LAUNCHD[dia]}</integer>
    <key>Hour</key>
    <integer>${h}</integer>
    <key>Minute</key>
    <integer>${m}</integer>
  </dict>
</dict>
</plist>
`;
}

/** Argumentos de `ProgramArguments` de un plist escrito por `plistLaunchd`. */
export function argumentosDePlist(texto: string): string[] {
  const bloque =
    texto.match(/<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/)?.[1] ?? '';
  return [...bloque.matchAll(/<string>([\s\S]*?)<\/string>/g)].map((s) =>
    (s[1] ?? '')
      .replaceAll('&quot;', '"')
      .replaceAll('&gt;', '>')
      .replaceAll('&lt;', '<')
      .replaceAll('&amp;', '&'),
  );
}

/** Día y hora guardados en un plist escrito por `plistLaunchd`. */
export function calendarioDePlist(
  texto: string,
): { dia: number; hora: number; minuto: number } | null {
  const valor = (clave: string) =>
    texto.match(new RegExp(`<key>${clave}</key>\\s*<integer>(\\d+)</integer>`))?.[1];
  const dia = valor('Weekday');
  const hora = valor('Hour');
  const minuto = valor('Minute');
  if (dia === undefined || hora === undefined || minuto === undefined) return null;
  return { dia: Number(dia), hora: Number(hora), minuto: Number(minuto) };
}

/** Próxima vez que toca la revisión (hora local), a partir de `ahora`. */
export function proximaEjecucion(dia: number, hora: number, minuto: number, ahora: Date): Date {
  const proxima = new Date(ahora);
  proxima.setHours(hora, minuto, 0, 0);
  const diferencia = ((dia % 7) - proxima.getDay() + 7) % 7;
  proxima.setDate(proxima.getDate() + diferencia);
  if (proxima <= ahora) proxima.setDate(proxima.getDate() + 7);
  return proxima;
}

/** Argumento para `ExecStart=` de systemd, entre comillas dobles si hace falta. */
function argumentoSystemd(argumento: string): string {
  if (/^[\w./:-]+$/.test(argumento)) return argumento;
  return `"${argumento.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

/** Servicio y temporizador de usuario de systemd para la revisión semanal. */
export function unidadesSystemd(
  argumentos: readonly string[],
  dia: DiaSemana,
  hora: string,
): { servicio: string; temporizador: string } {
  horaYMinuto(hora);
  return {
    servicio: `[Unit]
Description=DNIe y Certificados: revisión de caducidades

[Service]
Type=oneshot
ExecStart=${argumentos.map(argumentoSystemd).join(' ')}
`,
    temporizador: `[Unit]
Description=DNIe y Certificados: revisión semanal de caducidades

[Timer]
OnCalendar=${DIA_SYSTEMD[dia]} *-*-* ${hora}:00
Persistent=true

[Install]
WantedBy=timers.target
`,
  };
}

/** Argumentos de la línea `ExecStart=` de un servicio escrito por `unidadesSystemd`. */
export function argumentosDeServicio(texto: string): string[] {
  const linea = texto.match(/^ExecStart=(.*)$/m)?.[1] ?? '';
  return [...linea.matchAll(/"((?:\\.|[^"\\])*)"|(\S+)/g)].map((p) =>
    p[1] !== undefined ? p[1].replace(/\\(.)/g, '$1') : (p[2] ?? ''),
  );
}

/** Salida de `systemctl show -p A -p B` (líneas `Clave=valor`). */
export function leerPropiedades(texto: string): Record<string, string> {
  const propiedades: Record<string, string> = {};
  for (const linea of texto.split(/\r?\n/)) {
    const igual = linea.indexOf('=');
    if (igual > 0) propiedades[linea.slice(0, igual)] = linea.slice(igual + 1).trim();
  }
  return propiedades;
}

/** Fecha de `systemctl show` («Mon 2026-11-30 10:00:00 CET») en ISO 8601, o `null`. */
export function fechaSystemd(texto: string | undefined): string | null {
  const partes = texto?.match(/(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (!partes) return null;
  const [, a, mes, d, h, mi, s] = partes.map(Number) as number[];
  return new Date(a ?? 0, (mes ?? 1) - 1, d, h, mi, s).toISOString();
}
