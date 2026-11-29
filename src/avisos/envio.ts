import { createTransport } from 'nodemailer';
import type { ConfiguracionCargada } from '../nucleo/configuracion.js';
import { ejecutar } from '../nucleo/procesos.js';
import { almacenDelSistema } from '../plataforma/secretos.js';
import {
  type Dependencias,
  enviarPorCanal,
  leerCanales,
  type MensajeAviso,
  type ResultadoEnvio,
  rutaCanales,
  rutaSecretosArchivo,
} from './canales.js';

/** Correo por SMTP con nodemailer (https://nodemailer.com/smtp): STARTTLS en 587, TLS en 465. */
async function enviarCorreo(v: Record<string, string>, m: MensajeAviso): Promise<void> {
  const puerto = Number(v.puerto || 587);
  const transporte = createTransport({
    host: v.servidor,
    port: puerto,
    secure: puerto === 465,
    auth: { user: v.usuario, pass: v.contrasena },
  });
  await transporte.sendMail({ from: v.de, to: v.para, subject: m.titulo, text: m.texto });
}

/** El programa de la persona recibe el aviso por la entrada estándar (sin intérprete de órdenes). */
async function ejecutarComando(
  programa: string,
  argumentos: string[],
  entrada: string,
): Promise<number> {
  const r = await ejecutar(programa, argumentos, { entrada, tiempoLimiteMs: 60_000 });
  return r.codigo ?? 1;
}

export async function dependenciasReales(
  configuracion: Pick<ConfiguracionCargada, 'ruta'>,
): Promise<Dependencias> {
  return {
    almacen: await almacenDelSistema(rutaSecretosArchivo(configuracion)),
    enviarCorreo,
    ejecutarComando,
  };
}

/**
 * Envía un mensaje por los canales activos (o solo por uno, si se indica). Devuelve
 * un resultado por canal; nunca lanza.
 */
export async function enviarPorCanales(
  configuracion: Pick<ConfiguracionCargada, 'ruta'>,
  mensaje: MensajeAviso,
  opciones: { soloId?: string; dependencias?: Dependencias } = {},
): Promise<ResultadoEnvio[]> {
  const { canales } = await leerCanales(rutaCanales(configuracion));
  const elegidos = canales.filter((c) => (opciones.soloId ? c.id === opciones.soloId : c.activo));
  if (elegidos.length === 0) return [];
  const dependencias = opciones.dependencias ?? (await dependenciasReales(configuracion));
  const resultados: ResultadoEnvio[] = [];
  for (const canal of elegidos) resultados.push(await enviarPorCanal(canal, mensaje, dependencias));
  return resultados;
}
