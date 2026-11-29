import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fecha, resumir } from '../herramientas/certificados/comun.js';
import type { Contexto } from '../herramientas/tipos.js';
import type { ConfiguracionCargada } from '../nucleo/configuracion.js';
import { type CertificadoInventario, crearInventario } from '../nucleo/inventario.js';
import { type Dependencias, mensajeCanales, type ResultadoEnvio } from './canales.js';
import { enviarPorCanales } from './envio.js';

/**
 * Comprobación de caducidades para los avisos (la ejecuta la tarea programada).
 *
 * Avisa una sola vez por cada plazo (por defecto 90, 30 y 7 días) y una vez más
 * cuando el certificado ya ha caducado. Para no repetir avisos guarda una lista
 * de los certificados vigilados en `avisos.json`, junto a la configuración.
 *
 * Los certificados del DNIe solo se ven con la tarjeta en el lector, así que se
 * recuerdan aunque no esté metida. Del resto solo se vigila lo que hay en el equipo.
 */

export const NOMBRE_ESTADO_AVISOS = 'avisos.json';

/** Días que se sigue recordando un certificado después de caducar. */
const DIAS_RECORDAR_CADUCADO = 30;

/** Plazo especial para el aviso de «ya ha caducado». */
export const PLAZO_CADUCADO = -1;

export interface CertificadoVigilado {
  /** Descripción para el aviso, con el nombre enmascarado. */
  descripcion: string;
  /** Fecha de caducidad (ISO 8601). */
  caduca: string;
  origen: 'dnie' | 'fnmt' | 'otro';
  uso_dnie: 'autenticacion' | 'firma' | null;
  /** Está en una tarjeta (DNIe): se recuerda aunque no esté en el lector. */
  de_tarjeta: boolean;
  /** Última vez que se vio en el equipo (ISO 8601). */
  visto: string;
  /** Plazo del último aviso enviado (días), `-1` si ya se avisó de que caducó, `null` si ninguno. */
  avisado: number | null;
}

export interface EstadoAvisos {
  version: 1;
  ultima_comprobacion: string | null;
  certificados: Record<string, CertificadoVigilado>;
}

export interface Aviso {
  id: string;
  descripcion: string;
  caduca: string;
  dias: number;
  /** Plazo alcanzado, o `-1` si ya ha caducado. */
  plazo: number;
  /** Para describirlo sin datos personales en los canales externos. */
  origen?: CertificadoVigilado['origen'];
  uso_dnie?: CertificadoVigilado['uso_dnie'];
}

/** Lo que se sabe de un certificado que está ahora en el equipo. */
export interface CertificadoActual {
  id: string;
  descripcion: string;
  caduca: string;
  origen: 'dnie' | 'fnmt' | 'otro';
  uso_dnie: 'autenticacion' | 'firma' | null;
  de_tarjeta: boolean;
}

export function estadoVacio(): EstadoAvisos {
  return { version: 1, ultima_comprobacion: null, certificados: {} };
}

export function rutaEstadoAvisos(configuracion: Pick<ConfiguracionCargada, 'ruta'>): string {
  return join(dirname(configuracion.ruta), NOMBRE_ESTADO_AVISOS);
}

export async function leerEstadoAvisos(ruta: string): Promise<EstadoAvisos> {
  try {
    const datos = JSON.parse(await readFile(ruta, 'utf8')) as Partial<EstadoAvisos>;
    if (datos.version !== 1 || typeof datos.certificados !== 'object' || !datos.certificados) {
      return estadoVacio();
    }
    return {
      version: 1,
      ultima_comprobacion: datos.ultima_comprobacion ?? null,
      certificados: datos.certificados,
    };
  } catch {
    // Si no existe o está dañado, se empieza de cero (como mucho se repite un aviso).
    return estadoVacio();
  }
}

export async function guardarEstadoAvisos(ruta: string, estado: EstadoAvisos): Promise<void> {
  await mkdir(dirname(ruta), { recursive: true });
  const temporal = `${ruta}.tmp`;
  await writeFile(temporal, `${JSON.stringify(estado, null, 2)}\n`, 'utf8');
  await rename(temporal, ruta);
}

function diasHasta(iso: string, ahora: Date): number {
  return Math.floor((new Date(iso).getTime() - ahora.getTime()) / 86_400_000);
}

/** El plazo más corto que ya se ha alcanzado, `-1` si ha caducado o `null` si ninguno. */
export function plazoAlcanzado(dias: number, plazos: readonly number[]): number | null {
  if (dias < 0) return PLAZO_CADUCADO;
  const dentro = plazos.filter((p) => dias <= p);
  return dentro.length > 0 ? Math.min(...dentro) : null;
}

/**
 * Calcula qué avisar y el nuevo estado. No toca el disco: es una función pura
 * para poder probarla.
 */
export function calcularAvisos(
  actuales: CertificadoActual[],
  anterior: EstadoAvisos,
  plazos: readonly number[],
  ahora: Date,
): { avisos: Aviso[]; estado: EstadoAvisos } {
  const momento = ahora.toISOString();
  const certificados: Record<string, CertificadoVigilado> = {};

  // Los que no están ahora se recuerdan solo si son de tarjeta (DNIe).
  for (const [id, vigilado] of Object.entries(anterior.certificados)) {
    if (vigilado.de_tarjeta) certificados[id] = { ...vigilado };
  }
  for (const c of actuales) {
    certificados[c.id] = {
      descripcion: c.descripcion,
      caduca: c.caduca,
      origen: c.origen,
      uso_dnie: c.uso_dnie,
      de_tarjeta: c.de_tarjeta,
      visto: momento,
      avisado: anterior.certificados[c.id]?.avisado ?? null,
    };
  }

  // De cada certificado del DNIe (firma, autenticación) solo vale el más reciente:
  // al renovarlos, los anteriores dejan de importar.
  const masReciente = new Map<string, string>();
  for (const [id, v] of Object.entries(certificados)) {
    if (!v.de_tarjeta || v.origen !== 'dnie') continue;
    const clave = v.uso_dnie ?? 'desconocido';
    const actual = masReciente.get(clave);
    if (!actual || (certificados[actual]?.caduca ?? '') < v.caduca) masReciente.set(clave, id);
  }
  for (const [id, v] of Object.entries(certificados)) {
    if (
      v.de_tarjeta &&
      v.origen === 'dnie' &&
      masReciente.get(v.uso_dnie ?? 'desconocido') !== id
    ) {
      delete certificados[id];
    }
  }

  const avisos: Aviso[] = [];
  for (const [id, v] of Object.entries(certificados)) {
    const dias = diasHasta(v.caduca, ahora);
    if (dias < -DIAS_RECORDAR_CADUCADO) {
      delete certificados[id];
      continue;
    }
    const plazo = plazoAlcanzado(dias, plazos);
    if (plazo === null) continue;
    if (v.avisado === null || plazo < v.avisado) {
      avisos.push({
        id,
        descripcion: v.descripcion,
        caduca: v.caduca,
        dias,
        plazo,
        origen: v.origen,
        uso_dnie: v.uso_dnie,
      });
      v.avisado = plazo;
    }
  }
  avisos.sort((a, b) => a.dias - b.dias);

  return { avisos, estado: { version: 1, ultima_comprobacion: momento, certificados } };
}

/** Clave para saber si un certificado se ha renovado (mismo titular y emisor, otra fecha). */
function claveRenovacion(c: CertificadoInventario): string {
  const t = c.info.titular;
  return [
    t.nombre_comun,
    t.documento ?? '',
    c.info.emisor.organizacion ?? c.info.emisor.nombre_comun,
  ].join('|');
}

/** Certificados del equipo que se vigilan: con clave, no técnicos y no sustituidos por uno más nuevo. */
export function certificadosParaVigilar(
  inventario: CertificadoInventario[],
  ahora: Date,
): CertificadoActual[] {
  const utiles = inventario.filter((c) => c.tiene_clave_privada && !c.tecnico);
  const ultimo = new Map<string, string>();
  for (const c of utiles) {
    const clave = claveRenovacion(c);
    const actual = ultimo.get(clave);
    if (!actual || actual < c.info.valido_hasta) ultimo.set(clave, c.info.valido_hasta);
  }
  return utiles
    .filter((c) => ultimo.get(claveRenovacion(c)) === c.info.valido_hasta)
    .map((c) => {
      const r = resumir(c, false, ahora);
      const descripcion =
        c.info.origen === 'dnie'
          ? `Certificado de ${r.uso_dnie === 'firma' ? 'firma' : r.uso_dnie === 'autenticacion' ? 'autenticación' : 'uso desconocido'} del DNIe`
          : `${r.titular} (${c.info.emisor.organizacion ?? c.info.emisor.nombre_comun})`;
      return {
        id: c.id,
        descripcion,
        caduca: c.info.valido_hasta,
        origen: c.info.origen,
        uso_dnie: c.info.uso_dnie ?? null,
        de_tarjeta: c.en_tarjeta && c.info.origen === 'dnie',
      };
    });
}

export function textoPlazoAviso(a: Pick<Aviso, 'dias' | 'caduca'>): string {
  if (a.dias < 0) return `caducó el ${fecha(a.caduca)}`;
  if (a.dias === 0) return `caduca hoy (${fecha(a.caduca)})`;
  return `caduca en ${a.dias} día${a.dias === 1 ? '' : 's'} (${fecha(a.caduca)})`;
}

/** Título y texto de la notificación en pantalla. */
export function textoNotificacion(avisos: Aviso[]): { titulo: string; mensaje: string } {
  const titulo =
    avisos.length === 1
      ? avisos[0] && avisos[0].dias < 0
        ? 'Un certificado ha caducado'
        : 'Un certificado caduca pronto'
      : `${avisos.length} certificados caducan pronto`;
  const lineas = avisos.slice(0, 3).map((a) => `${a.descripcion}: ${textoPlazoAviso(a)}.`);
  if (avisos.length > 3) lineas.push(`Y ${avisos.length - 3} más.`);
  lineas.push('Pregunta a Claude cómo renovarlo.');
  return { titulo, mensaje: lineas.join('\n') };
}

export interface ResultadoComprobacionAvisos {
  avisos: Aviso[];
  estado: EstadoAvisos;
  /** Avisos del inventario (fuentes que no se han podido leer). */
  problemas: string[];
  notificado: boolean;
  /** Resultado de cada canal de aviso (vacío si no hay canales o no se ha avisado). */
  canales: ResultadoEnvio[];
}

/**
 * Revisa los certificados y, si se pide, notifica y guarda el estado.
 * Con `guardar: false` y `notificar: false` solo dice qué avisaría hoy.
 */
export async function comprobarAvisos(
  contexto: Contexto,
  opciones: { guardar: boolean; notificar: boolean; dependencias?: Dependencias },
): Promise<ResultadoComprobacionAvisos> {
  const inventario = await crearInventario(contexto);
  const ruta = rutaEstadoAvisos(contexto.configuracion);
  const anterior = await leerEstadoAvisos(ruta);
  const plazos = contexto.configuracion.configuracion.avisos.dias_antelacion;
  const { avisos, estado } = calcularAvisos(
    certificadosParaVigilar(inventario.certificados, contexto.ahora),
    anterior,
    plazos,
    contexto.ahora,
  );

  let notificado = false;
  let canales: ResultadoEnvio[] = [];
  if (opciones.notificar && avisos.length > 0) {
    if (contexto.configuracion.configuracion.red.canales_aviso) {
      canales = await enviarPorCanales(contexto.configuracion, mensajeCanales(avisos), {
        dependencias: opciones.dependencias,
      });
    }
    // Sin canales (o si han fallado todos), el aviso sale en la pantalla.
    if (!canales.some((c) => c.enviado)) {
      const { titulo, mensaje } = textoNotificacion(avisos);
      await contexto.plataforma.notificar(titulo, mensaje);
    }
    notificado = true;
  }
  // Solo se guarda si se ha avisado (o no había nada que avisar): si la notificación
  // falla, el siguiente intento vuelve a avisar.
  if (opciones.guardar) await guardarEstadoAvisos(ruta, estado);
  return { avisos, estado, problemas: inventario.avisos, notificado, canales };
}
