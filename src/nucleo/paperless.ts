import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ConfiguracionCargada } from './configuracion.js';
import { ErrorExplicado } from './errores.js';

/**
 * Cliente mínimo de la API de Paperless-ngx (el gestor documental que instala la
 * persona en su equipo o en su servidor). Datos tomados de su documentación y su
 * código oficiales:
 * - Token en «Authorization: Token <token>»; subida con POST
 *   /api/documents/post_document/ (multipart: document, title, created y tags
 *   repetido una vez por etiqueta), que devuelve el identificador de la tarea:
 *   https://github.com/paperless-ngx/paperless-ngx/blob/dev/docs/api.md
 * - Etiquetas: GET /api/tags/?name__iexact=… (paginado en «results») y POST
 *   /api/tags/ con «name»: src/documents/filters.py y serialisers.py.
 * - Estado de la tarea: GET /api/tasks/?task_id=…; «status» en minúsculas
 *   (pending, started, success, failure, revoked) y el documento creado en
 *   «related_document_ids» («duplicate_of» si ya estaba): src/documents/models.py.
 *
 * La URL va en «paperless.json», junto a la configuración, y el token en el
 * almacén de claves del sistema: los configura la persona en la terminal y nunca
 * pasan por Claude.
 */

export const NOMBRE_PAPERLESS = 'paperless.json';
/** Cuenta del token en el almacén de claves del sistema. */
export const CUENTA_TOKEN_PAPERLESS = 'paperless:token';

export function rutaPaperless(configuracion: Pick<ConfiguracionCargada, 'ruta'>): string {
  return join(dirname(configuracion.ruta), NOMBRE_PAPERLESS);
}

export async function leerUrlPaperless(ruta: string): Promise<string | null> {
  try {
    const datos = JSON.parse(await readFile(ruta, 'utf8')) as { url?: unknown };
    return typeof datos.url === 'string' ? datos.url : null;
  } catch {
    return null;
  }
}

export async function guardarUrlPaperless(ruta: string, url: string | null): Promise<void> {
  await mkdir(dirname(ruta), { recursive: true });
  await writeFile(`${ruta}.tmp`, `${JSON.stringify(url ? { url } : {}, null, 2)}\n`);
  await rename(`${ruta}.tmp`, ruta);
}

/** Equipos de la propia red, donde se admite «http» (Paperless suele estar en casa sin HTTPS). */
function esRedLocal(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h === '::1' || !h.includes('.')) return true;
  if (/\.(local|lan|home\.arpa|internal|localhost)$/.test(h)) return true;
  const ip = h
    .match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
    ?.slice(1)
    .map(Number);
  if (!ip) return false;
  const [a = 0, b = 0] = ip;
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/**
 * Comprueba la dirección de Paperless y la deja sin barra final. Exige HTTPS salvo
 * en la red local, para que el token no viaje sin cifrar por internet.
 */
export function validarUrlPaperless(texto: string): string {
  let url: URL;
  try {
    url = new URL(texto.trim());
  } catch {
    throw new ErrorExplicado(
      `«${texto}» no es una dirección web válida.`,
      'Escribe la dirección completa de tu Paperless, por ejemplo https://paperless.example.org o http://192.168.1.10:8000.',
    );
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && esRedLocal(url.hostname))) {
    throw new ErrorExplicado(
      'La dirección de Paperless tiene que empezar por https:// (solo se admite http:// dentro de tu red local), para que el token no viaje sin cifrar.',
      'Usa la dirección con HTTPS de tu Paperless.',
    );
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new ErrorExplicado(
      'La dirección de Paperless no puede llevar usuario, contraseña ni parámetros.',
      'Escribe solo la dirección base, por ejemplo https://paperless.example.org.',
    );
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/** Conexión con Paperless; `pedir` es `fetch` (se sustituye en las pruebas). */
export interface ClientePaperless {
  url: string;
  token: string;
  pedir: typeof fetch;
}

/** Error de Paperless con explicación para la persona. */
function errorDeRespuesta(estado: number, que: string): ErrorExplicado {
  if (estado === 401 || estado === 403) {
    return new ErrorExplicado(
      `Paperless no acepta el token al ${que} (respuesta ${estado}).`,
      'Crea un token nuevo en Paperless («Mi perfil») y guárdalo en la terminal con «npx dnie-y-certificados paperless configurar».',
    );
  }
  if (estado === 404) {
    return new ErrorExplicado(
      `La dirección configurada no parece ser la de Paperless (respuesta 404 al ${que}).`,
      'Comprueba la dirección con «npx dnie-y-certificados paperless configurar».',
    );
  }
  return new ErrorExplicado(
    `Paperless ha respondido con un error al ${que} (respuesta ${estado}).`,
    'Mira el registro de tu Paperless o vuelve a intentarlo más tarde.',
  );
}

async function peticion(
  cliente: ClientePaperless,
  ruta: string,
  que: string,
  opciones: { metodo?: string; cuerpo?: BodyInit; json?: unknown; limiteMs?: number } = {},
): Promise<unknown> {
  const cabeceras: Record<string, string> = {
    Authorization: `Token ${cliente.token}`,
    Accept: 'application/json',
  };
  let cuerpo = opciones.cuerpo;
  if (opciones.json !== undefined) {
    cabeceras['Content-Type'] = 'application/json';
    cuerpo = JSON.stringify(opciones.json);
  }
  let respuesta: Response;
  try {
    respuesta = await cliente.pedir(`${cliente.url}${ruta}`, {
      method: opciones.metodo ?? 'GET',
      headers: cabeceras,
      body: cuerpo,
      // Sin redirecciones: el token solo va a la dirección configurada.
      redirect: 'error',
      signal: AbortSignal.timeout(opciones.limiteMs ?? 15_000),
    });
  } catch (error) {
    throw new ErrorExplicado(
      `No puedo conectar con tu Paperless (${new URL(cliente.url).host}) para ${que}.`,
      'Comprueba que está encendido y que la dirección es correcta («npx dnie-y-certificados paperless estado»).',
      { cause: error },
    );
  }
  if (!respuesta.ok) throw errorDeRespuesta(respuesta.status, que);
  const texto = await respuesta.text();
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    return texto;
  }
}

/** Lista de resultados, venga paginada («results») o no. */
function resultados(datos: unknown): Record<string, unknown>[] {
  const lista = Array.isArray(datos)
    ? datos
    : ((datos as { results?: unknown } | null)?.results ?? []);
  return Array.isArray(lista) ? (lista as Record<string, unknown>[]) : [];
}

/** Comprueba que la dirección y el token sirven (lee una etiqueta). */
export async function probarPaperless(cliente: ClientePaperless): Promise<void> {
  await peticion(cliente, '/api/tags/?page_size=1', 'comprobar la conexión');
}

/** Identificador de una etiqueta por su nombre (sin distinguir mayúsculas); la crea si no existe. */
export async function idEtiqueta(cliente: ClientePaperless, nombre: string): Promise<number> {
  const encontradas = resultados(
    await peticion(
      cliente,
      `/api/tags/?name__iexact=${encodeURIComponent(nombre)}`,
      'buscar etiquetas',
    ),
  );
  const existente = encontradas.find((e) => typeof e.id === 'number');
  if (existente) return existente.id as number;
  const creada = (await peticion(cliente, '/api/tags/', 'crear una etiqueta', {
    metodo: 'POST',
    json: { name: nombre },
  })) as { id?: unknown };
  if (typeof creada?.id !== 'number') {
    throw new ErrorExplicado(
      `Paperless no ha devuelto la etiqueta «${nombre}» al crearla.`,
      'Créala a mano en Paperless y vuelve a intentarlo.',
    );
  }
  return creada.id;
}

export interface DocumentoParaPaperless {
  datos: Uint8Array;
  nombreArchivo: string;
  titulo: string;
  /** Fecha del documento, AAAA-MM-DD. */
  fecha: string | null;
  etiquetas: number[];
}

/** Sube un documento. Devuelve el identificador de la tarea de Paperless que lo procesa. */
export async function subirDocumento(
  cliente: ClientePaperless,
  documento: DocumentoParaPaperless,
): Promise<string> {
  const formulario = new FormData();
  formulario.append(
    'document',
    new Blob([new Uint8Array(documento.datos)]),
    documento.nombreArchivo,
  );
  formulario.append('title', documento.titulo);
  if (documento.fecha) formulario.append('created', documento.fecha);
  for (const id of documento.etiquetas) formulario.append('tags', String(id));
  const tarea = await peticion(cliente, '/api/documents/post_document/', 'subir un documento', {
    metodo: 'POST',
    cuerpo: formulario,
    limiteMs: 120_000,
  });
  if (typeof tarea !== 'string' || !tarea) {
    throw new ErrorExplicado(
      'Paperless no ha devuelto el identificador de la tarea de subida.',
      'Mira en Paperless si el documento ha llegado.',
    );
  }
  return tarea;
}

export interface EstadoTarea {
  estado: 'en_proceso' | 'hecho' | 'duplicado' | 'fallido';
  documento: number | null;
}

/** Estado de la tarea de subida (no se devuelven sus mensajes, que pueden llevar rutas o nombres). */
export async function estadoTarea(cliente: ClientePaperless, tarea: string): Promise<EstadoTarea> {
  const [t] = resultados(
    await peticion(
      cliente,
      `/api/tasks/?task_id=${encodeURIComponent(tarea)}`,
      'consultar la subida',
    ),
  );
  if (!t) return { estado: 'en_proceso', documento: null };
  const estado = String(t.status ?? '').toLowerCase();
  const resultado = (t.result_data ?? {}) as { duplicate_of?: unknown; document_id?: unknown };
  const relacionados = Array.isArray(t.related_document_ids) ? t.related_document_ids : [];
  const documento =
    typeof relacionados[0] === 'number'
      ? relacionados[0]
      : typeof t.related_document === 'number'
        ? t.related_document
        : typeof resultado.document_id === 'number'
          ? resultado.document_id
          : null;
  if (typeof resultado.duplicate_of === 'number') {
    return { estado: 'duplicado', documento: resultado.duplicate_of };
  }
  if (estado === 'success') return { estado: 'hecho', documento };
  if (estado === 'failure' || estado === 'revoked') return { estado: 'fallido', documento: null };
  return { estado: 'en_proceso', documento: null };
}
