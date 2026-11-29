import { X509Certificate as CertificadoNode, createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as x509 from '@peculiar/x509';
import type { Element as ElementoXml } from '@xmldom/xmldom';
import * as xmldom from '@xmldom/xmldom';
import { leerCertificado } from '../certificado.js';
import type { ConfiguracionCargada } from '../configuracion.js';
import { textoDeError } from '../errores.js';
import { descargar, haFirmado, obtenerEmisor } from '../revocacion.js';

/**
 * Listas de confianza de la UE (eIDAS, formato ETSI TS 119 612), leídas el 29/11/2026:
 * - España: https://tsl.digital.gob.es/TSL.xml (la propia lista lo declara en «DistributionPoints»).
 * - Lista de listas de la UE (LOTL): https://ec.europa.eu/tools/lotl/eu-lotl.xml
 *   (enlazada desde la lista española, «PointersToOtherTSL»).
 * - Espacio de nombres: http://uri.etsi.org/02231/v2#
 * - Tipo «CA/QC» y estados: tal como aparecen en la lista española.
 *
 * Qué sale del equipo: solo la descarga de estas listas públicas (no se envía ningún
 * dato tuyo). Se guardan en una caché local durante unos días. Se puede desactivar
 * con «red.lista_confianza»: entonces solo se usa la copia guardada, si la hay.
 *
 * La autenticidad de la lista se apoya en la conexión segura (HTTPS) con el sitio
 * oficial; su firma XML no se comprueba todavía.
 */

export const URL_LISTA_ESPANA = 'https://tsl.digital.gob.es/TSL.xml';
export const URL_LISTA_UE = 'https://ec.europa.eu/tools/lotl/eu-lotl.xml';

const NS_TSL = 'http://uri.etsi.org/02231/v2#';
const NS_TSL_ADICIONAL = 'http://uri.etsi.org/02231/v2/additionaltypes#';
const TIPO_CA_QC = 'http://uri.etsi.org/TrstSvc/Svctype/CA/QC';
const ESTADO = 'http://uri.etsi.org/TrstSvc/TrustedList/Svcstatus/';
/** Estados en los que el servicio está bajo supervisión y es de confianza. */
const ESTADOS_VALIDOS = ['granted', 'undersupervision', 'accredited'];

const DIAS_CACHE = 7;
const TAMANO_MAXIMO_LISTA = 25 * 1024 * 1024;

export interface ServicioConfianza {
  pais: string;
  proveedor: string;
  nombre: string;
  tipo: string;
  /** Estados con su fecha de inicio, del más reciente al más antiguo. */
  estados: { estado: string; desde: string }[];
  /** Huellas SHA-256 de la clave pública de los certificados del servicio. */
  claves: string[];
  /** Identificadores de clave del servicio (X509SKI de la lista o SKI de sus certificados), en hexadecimal. */
  identificadores: string[];
}

export interface ResultadoConfianza {
  /** Se ha podido consultar la lista. */
  consultada: boolean;
  /** La cadena del certificado lleva a un servicio de la lista. */
  en_lista: boolean;
  /** El servicio es de certificados cualificados («CA/QC»). */
  cualificado: boolean;
  /** El servicio estaba en un estado de confianza en la fecha pedida. */
  de_confianza_en_fecha: boolean | null;
  pais: string | null;
  proveedor: string | null;
  servicio: string | null;
  estado: string | null;
  /** Número de certificados de la cadena encontrados (incluido el del firmante). */
  cadena: number;
  detalle: string;
}

function carpetaCache(configuracion: Pick<ConfiguracionCargada, 'ruta'>): string {
  return join(dirname(configuracion.ruta), 'listas-confianza');
}

/** Huella SHA-256 de la clave pública (así se identifican los servicios en la lista). */
export function huellaClave(der: Uint8Array): string | null {
  try {
    const clave = new CertificadoNode(Buffer.from(der)).publicKey.export({
      type: 'spki',
      format: 'der',
    });
    return createHash('sha256').update(clave).digest('hex');
  } catch {
    return null;
  }
}

/** Identificador de la clave propia (SKI) y de la del emisor (AKI), en hexadecimal. */
export function identificadoresClave(der: Uint8Array): { ski: string | null; aki: string | null } {
  try {
    const certificado = new x509.X509Certificate(new Uint8Array(der));
    const ski = certificado.getExtension(x509.SubjectKeyIdentifierExtension)?.keyId ?? null;
    const aki = certificado.getExtension(x509.AuthorityKeyIdentifierExtension)?.keyId ?? null;
    return { ski: ski?.toLowerCase() ?? null, aki: aki?.toLowerCase() ?? null };
  } catch {
    return { ski: null, aki: null };
  }
}

function textoDe(el: ElementoXml | undefined, nombre: string): string | null {
  const encontrado = el?.getElementsByTagNameNS(NS_TSL, nombre)[0];
  const t = encontrado?.textContent?.trim();
  return t ? t : null;
}

function hijoDirecto(el: ElementoXml, nombre: string): ElementoXml | undefined {
  for (let i = 0; i < el.childNodes.length; i++) {
    const n = el.childNodes[i] as ElementoXml;
    if (n.nodeType === 1 && n.localName === nombre && n.namespaceURI === NS_TSL) return n;
  }
  return undefined;
}

/** Interpreta una lista de confianza ETSI TS 119 612 (solo los datos que se usan). */
export function leerListaConfianza(xml: string): { pais: string; servicios: ServicioConfianza[] } {
  const documento = new xmldom.DOMParser().parseFromString(xml, 'text/xml');
  const raiz = documento.documentElement;
  if (!raiz) throw new Error('Lista de confianza vacía.');
  const pais =
    textoDe(
      raiz.getElementsByTagNameNS(NS_TSL, 'SchemeInformation')[0] as ElementoXml,
      'SchemeTerritory',
    ) ?? '';
  const servicios: ServicioConfianza[] = [];
  const proveedores = Array.from(
    raiz.getElementsByTagNameNS(NS_TSL, 'TrustServiceProvider'),
  ) as ElementoXml[];
  for (const p of proveedores) {
    const nombreProveedor =
      textoDe(p.getElementsByTagNameNS(NS_TSL, 'TSPName')[0] as ElementoXml, 'Name') ?? '';
    for (const s of Array.from(p.getElementsByTagNameNS(NS_TSL, 'TSPService')) as ElementoXml[]) {
      const info = hijoDirecto(s, 'ServiceInformation');
      if (!info) continue;
      const certificados = (
        Array.from(info.getElementsByTagNameNS(NS_TSL, 'X509Certificate')) as ElementoXml[]
      ).map(
        (c) => new Uint8Array(Buffer.from((c.textContent ?? '').replace(/\s+/g, ''), 'base64')),
      );
      const claves = certificados.map(huellaClave).filter((h): h is string => h !== null);
      const identificadores = [
        ...(Array.from(info.getElementsByTagNameNS(NS_TSL, 'X509SKI')) as ElementoXml[]).map((e) =>
          Buffer.from((e.textContent ?? '').replace(/\s+/g, ''), 'base64').toString('hex'),
        ),
        ...certificados.map((c) => identificadoresClave(c).ski),
      ].filter((i): i is string => Boolean(i));
      const estados = [
        {
          estado: textoDe(info, 'ServiceStatus') ?? '',
          desde: textoDe(info, 'StatusStartingTime') ?? '',
        },
      ];
      const historial = hijoDirecto(s, 'ServiceHistory');
      for (const h of historial
        ? (Array.from(
            historial.getElementsByTagNameNS(NS_TSL, 'ServiceHistoryInstance'),
          ) as ElementoXml[])
        : []) {
        estados.push({
          estado: textoDe(h, 'ServiceStatus') ?? '',
          desde: textoDe(h, 'StatusStartingTime') ?? '',
        });
      }
      servicios.push({
        pais,
        proveedor: nombreProveedor,
        nombre: textoDe(hijoDirecto(info, 'ServiceName'), 'Name') ?? '',
        tipo: textoDe(info, 'ServiceTypeIdentifier') ?? '',
        estados: estados.sort((a, b) => b.desde.localeCompare(a.desde)),
        claves,
        identificadores: [...new Set(identificadores)],
      });
    }
  }
  return { pais, servicios };
}

/** Direcciones XML de las listas nacionales que enumera la lista de listas de la UE. */
export function leerPunterosLotl(xml: string): Map<string, string> {
  const documento = new xmldom.DOMParser().parseFromString(xml, 'text/xml');
  const punteros = new Map<string, string>();
  for (const p of Array.from(
    documento.getElementsByTagNameNS(NS_TSL, 'OtherTSLPointer'),
  ) as ElementoXml[]) {
    const pais = textoDe(p, 'SchemeTerritory');
    const ubicacion = textoDe(p, 'TSLLocation');
    const tipo =
      p.getElementsByTagNameNS(NS_TSL_ADICIONAL, 'MimeType')[0]?.textContent?.trim() ?? '';
    if (pais && ubicacion && /xml/i.test(tipo) && !punteros.has(pais))
      punteros.set(pais, ubicacion);
  }
  return punteros;
}

async function leerOCargar(
  configuracion: ConfiguracionCargada,
  nombre: string,
  url: () => Promise<string | null>,
): Promise<string | null> {
  const ruta = join(carpetaCache(configuracion), nombre);
  let guardada: string | null = null;
  let antigua = true;
  try {
    const info = await stat(ruta);
    guardada = await readFile(ruta, 'utf8');
    antigua = Date.now() - info.mtimeMs > DIAS_CACHE * 86_400_000;
  } catch {
    guardada = null;
  }
  if (guardada && (!antigua || !configuracion.configuracion.red.lista_confianza)) return guardada;
  if (!configuracion.configuracion.red.lista_confianza) return null;
  try {
    const direccion = await url();
    if (!direccion || !/^https:\/\//i.test(direccion)) return guardada;
    const datos = await descargar(direccion, {
      maximo: TAMANO_MAXIMO_LISTA,
      acepta: 'application/xml',
    });
    const texto = Buffer.from(datos).toString('utf8');
    await mkdir(dirname(ruta), { recursive: true });
    await writeFile(`${ruta}.tmp`, texto, 'utf8');
    await rename(`${ruta}.tmp`, ruta);
    return texto;
  } catch {
    // Sin conexión: se usa la copia guardada, aunque sea antigua.
    return guardada;
  }
}

/** Servicios de la lista de un país («ES» por defecto), descargándola si hace falta. */
export async function serviciosDePais(
  configuracion: ConfiguracionCargada,
  pais: string,
): Promise<ServicioConfianza[] | null> {
  const codigo =
    pais
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 2) || 'ES';
  const texto = await leerOCargar(configuracion, `${codigo}.xml`, async () => {
    if (codigo === 'ES') return URL_LISTA_ESPANA;
    const lotl = await leerOCargar(configuracion, 'UE.xml', async () => URL_LISTA_UE);
    return lotl ? (leerPunterosLotl(lotl).get(codigo === 'GR' ? 'EL' : codigo) ?? null) : null;
  });
  if (!texto) return null;
  try {
    return leerListaConfianza(texto).servicios;
  } catch {
    return null;
  }
}

/** Estado de un servicio en una fecha: el último que empezó antes de esa fecha. */
export function estadoEnFecha(servicio: ServicioConfianza, momento: Date): string | null {
  for (const e of servicio.estados) {
    if (e.desde && new Date(e.desde) <= momento) return e.estado;
  }
  return null;
}

/**
 * Cadena del certificado hasta donde se pueda: con los certificados que trae la
 * firma y, si está permitido, descargando los emisores de la dirección que indica
 * cada certificado (la misma descarga que la comprobación de revocación).
 */
export async function construirCadena(
  certificado: Uint8Array,
  disponibles: readonly Uint8Array[],
  descargarEmisores: boolean,
): Promise<Uint8Array[]> {
  const cadena = [certificado];
  for (let i = 0; i < 6; i++) {
    const actual = cadena.at(-1);
    if (!actual || leerCertificado(actual).autofirmado) break;
    let emisor = disponibles.find((c) => c !== actual && haFirmado(c, actual)) ?? null;
    if (!emisor && descargarEmisores) emisor = await obtenerEmisor(actual).catch(() => null);
    if (!emisor || cadena.some((c) => Buffer.from(c).equals(Buffer.from(emisor as Uint8Array))))
      break;
    cadena.push(emisor);
  }
  return cadena;
}

/**
 * ¿La cadena del certificado lleva a un servicio de la lista de confianza, y estaba
 * en estado de confianza en `momento`?
 */
export async function comprobarConfianza(
  certificado: Uint8Array,
  disponibles: readonly Uint8Array[],
  momento: Date,
  configuracion: ConfiguracionCargada,
): Promise<ResultadoConfianza> {
  const vacio = (detalle: string, consultada = false, cadena = 1): ResultadoConfianza => ({
    consultada,
    en_lista: false,
    cualificado: false,
    de_confianza_en_fecha: null,
    pais: null,
    proveedor: null,
    servicio: null,
    estado: null,
    cadena,
    detalle,
  });
  let cadena: Uint8Array[];
  try {
    cadena = await construirCadena(
      certificado,
      disponibles,
      configuracion.configuracion.red.revocacion,
    );
  } catch (error) {
    return vacio(`No he podido reconstruir la cadena del certificado: ${textoDeError(error)}`);
  }
  const info = leerCertificado(certificado);
  const pais = info.emisor.pais ?? info.titular.pais ?? 'ES';
  const servicios = await serviciosDePais(configuracion, pais);
  if (!servicios) {
    return vacio(
      configuracion.configuracion.red.lista_confianza
        ? `No he podido descargar la lista de confianza (${pais}). Comprueba la conexión a internet.`
        : 'La descarga de la lista de confianza está desactivada en la configuración («red.lista_confianza») y no hay ninguna copia guardada.',
      false,
      cadena.length,
    );
  }
  // Se busca primero el emisor directo y después los superiores.
  for (const c of cadena.slice(1).concat(cadena.slice(0, 1))) {
    // El servicio es la propia autoridad (misma clave) o la que la emitió (su AKI es el SKI del servicio).
    const clave = huellaClave(c);
    const { aki } = identificadoresClave(c);
    const servicio =
      (clave ? servicios.find((s) => s.claves.includes(clave)) : undefined) ??
      (aki ? servicios.find((s) => s.identificadores.includes(aki)) : undefined);
    if (!servicio) continue;
    const estado = estadoEnFecha(servicio, momento);
    const nombreEstado = estado?.replace(ESTADO, '') ?? null;
    const valido = nombreEstado !== null && ESTADOS_VALIDOS.includes(nombreEstado);
    return {
      consultada: true,
      en_lista: true,
      cualificado: servicio.tipo === TIPO_CA_QC,
      de_confianza_en_fecha: estado === null ? null : valido,
      pais: servicio.pais,
      proveedor: servicio.proveedor,
      servicio: servicio.nombre,
      estado: nombreEstado,
      cadena: cadena.length,
      detalle: valido
        ? `La autoridad «${servicio.nombre}» (${servicio.proveedor}) está en la lista de confianza${servicio.tipo === TIPO_CA_QC ? ' como emisora de certificados cualificados' : ''}.`
        : `La autoridad «${servicio.nombre}» está en la lista de confianza, pero en esa fecha su estado era «${nombreEstado ?? 'desconocido'}».`,
    };
  }
  return vacio(
    cadena.length > 1
      ? `Ninguna autoridad de la cadena del certificado está en la lista de confianza (${pais}).`
      : `No he podido encontrar la autoridad emisora del certificado, y el propio certificado no está en la lista de confianza (${pais}).`,
    true,
    cadena.length,
  );
}
