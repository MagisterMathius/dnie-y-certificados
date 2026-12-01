import { extname } from 'node:path';
import { id_data } from '@peculiar/asn1-cms';
import * as xmldom from '@xmldom/xmldom';
import * as xadesjs from 'xadesjs';
import { XmlDsigBase64Transform, XmlDsigEnvelopedSignatureTransform } from 'xmldsigjs';
import { leerFirmaCms } from './cms.js';
import { ErrorExplicado } from './errores.js';
import { esOdf, esOffice } from './verificacion/ofimatica.js';
import { esPdf } from './verificacion/pdf.js';
import { derDeCms } from './verificacion/verificar.js';
import { esXml, hijosElemento, NS_DSIG, NS_XADES, preparar, textoXml } from './verificacion/xml.js';
import { esZip, Zip } from './verificacion/zip.js';

/**
 * Saca el documento original que va dentro de una firma, como hace AutoFirma con
 * «getData» (AOXAdESSigner y AOCAdESSigner del código oficial):
 * https://github.com/ctt-gob-es/clienteafirma/blob/master/afirma-crypto-xades/src/main/java/es/gob/afirma/signers/xades/AOXAdESSigner.java
 *
 * - CAdES implícita: el contenido encapsulado (eContent) de la firma.
 * - XAdES envolvente (enveloping): el contenido de «ds:Object», dentro de la firma.
 * - XAdES separada interna (detached de AutoFirma): el elemento «CONTENT» que va junto
 *   a la firma, dentro de la raíz «AFIRMA».
 * - XAdES envuelta (enveloped): el propio XML, quitando las firmas.
 *
 * El contenido binario va en Base64 cuando la referencia declara la transformación
 * Base64 de XMLDSig o el elemento lo indica en «Encoding».
 *
 * Seguridad: el XML se lee con @xmldom/xmldom, que no resuelve entidades externas.
 * Si dos elementos comparten identificador no se elige ninguno, porque no se sabría
 * cuál es el firmado (ataque de «envoltura» de firmas XML).
 */

export type FormaFirma = 'implicita' | 'envolvente' | 'separada_interna' | 'envuelta';

export const NOMBRE_FORMA: Record<FormaFirma, string> = {
  implicita: 'CAdES implícita: el documento va dentro de la firma',
  envolvente: 'XAdES envolvente: el documento va dentro de la firma',
  separada_interna: 'XAdES separada en el mismo archivo: el documento va junto a la firma',
  envuelta: 'XAdES envuelta: la firma va dentro del propio XML',
};

export interface DocumentoExtraido {
  formato: 'CAdES' | 'XAdES';
  forma: FormaFirma;
  datos: Uint8Array;
  /** `true` si el documento es XML y se ha vuelto a escribir a partir de la firma. */
  xml_reescrito: boolean;
  /** Cuántas partes cubre la firma (se saca la primera, como AutoFirma). */
  partes: number;
}

/** Transformación Base64 de XMLDSig (W3C), tomada de xmldsigjs para no escribirla a mano. */
const BASE64 = new XmlDsigBase64Transform().Algorithm;
/** Transformación «enveloped-signature» de XMLDSig, también de xmldsigjs. */
const ENVUELTA = new XmlDsigEnvelopedSignatureTransform().Algorithm;

/** Algoritmos de las transformaciones de una referencia. */
function transformaciones(referencia: Element): string[] {
  return (Array.from(referencia.getElementsByTagNameNS(NS_DSIG, 'Transform')) as Element[]).map(
    (t) => t.getAttribute('Algorithm') ?? '',
  );
}

const NO_ES_FIRMA_CON_DOCUMENTO =
  'Formatos admitidos: firmas CAdES (.csig, .p7s, .p7m) y XAdES (.xsig, .xml) que lleven el documento dentro.';

/** Saca el documento de una firma CAdES o XAdES. Lanza `ErrorExplicado` si no lo lleva. */
export function extraerDocumento(datos: Uint8Array): DocumentoExtraido {
  if (datos.length === 0) {
    throw new ErrorExplicado('El archivo está vacío.', 'Comprueba que es la firma completa.');
  }
  // Antes que el PDF: una firma CAdES de un PDF lleva «%PDF-» en sus primeros bytes.
  const der = derDeCms(datos);
  if (der) return extraerCades(der);
  if (esPdf(datos)) {
    throw new ErrorExplicado(
      'En un PDF la firma va dentro del propio documento: el PDF ya es el documento firmado y no hay otro dentro que sacar.',
      'Puedes abrir el PDF tal cual.',
    );
  }
  if (esZip(datos)) {
    let zip: Zip | null = null;
    try {
      zip = new Zip(datos);
    } catch {
      zip = null;
    }
    if (zip && (esOdf(zip) || esOffice(zip))) {
      throw new ErrorExplicado(
        'En los documentos de Office y LibreOffice la firma va dentro del propio documento: el archivo ya es el documento firmado.',
        'Puedes abrirlo tal cual.',
      );
    }
  }
  if (esXml(datos)) return extraerXades(datos);
  throw new ErrorExplicado(
    'No reconozco este archivo como una firma CAdES o XAdES.',
    NO_ES_FIRMA_CON_DOCUMENTO,
  );
}

function extraerCades(der: Uint8Array): DocumentoExtraido {
  const cms = leerFirmaCms(der);
  if (cms.tipo_contenido !== id_data) {
    throw new ErrorExplicado(
      'Esta firma no envuelve un documento, sino otro tipo de dato (por ejemplo, un sello de tiempo).',
      NO_ES_FIRMA_CON_DOCUMENTO,
    );
  }
  if (!cms.contenido) {
    throw new ErrorExplicado(
      'Esta firma CAdES no lleva el documento dentro: es una firma «explícita» o separada, que solo guarda la huella del documento.',
      'El documento firmado es un archivo aparte; suele estar junto a la firma, con el mismo nombre sin «.csig». Para comprobar que es el que se firmó, verifica la firma indicando también ese documento.',
    );
  }
  if (cms.contenido.length === 0) {
    throw new ErrorExplicado(
      'La firma lleva un documento vacío: no hay nada que sacar.',
      'Si esperabas un documento, pide a quien firmó que te envíe la firma completa.',
    );
  }
  return {
    formato: 'CAdES',
    forma: 'implicita',
    datos: cms.contenido,
    xml_reescrito: false,
    partes: 1,
  };
}

type Elemento = Element;

/** `true` si `posible` es `nodo` o lo contiene. */
function contiene(posible: Node, nodo: Node): boolean {
  let actual: Node | null = nodo;
  while (actual) {
    if (actual === posible) return true;
    actual = actual.parentNode;
  }
  return false;
}

function esDsig(el: Elemento, nombre: string): boolean {
  return el.localName === nombre && el.namespaceURI === NS_DSIG;
}

/** Firmas que no están dentro de otra firma (las contrafirmas van dentro). */
function firmasPrincipales(documento: Document): Elemento[] {
  return (Array.from(documento.getElementsByTagNameNS(NS_DSIG, 'Signature')) as Elemento[]).filter(
    (f) => {
      let padre = f.parentNode as Elemento | null;
      while (padre && padre.nodeType === 1) {
        if (esDsig(padre, 'Signature')) return false;
        padre = padre.parentNode as Elemento | null;
      }
      return true;
    },
  );
}

/** Elementos con ese identificador (atributo Id, ID o id). */
function porIdentificador(documento: Document, id: string): Elemento[] {
  const encontrados: Elemento[] = [];
  const recorrer = (el: Elemento) => {
    if (['Id', 'ID', 'id'].some((a) => el.getAttribute(a) === id)) encontrados.push(el);
    for (const h of hijosElemento(el)) recorrer(h);
  };
  if (documento.documentElement) recorrer(documento.documentElement);
  return encontrados;
}

interface Destino {
  referencia: Elemento;
  elemento: Elemento;
}

/** El elemento al que apunta una referencia, o `'externo'` si es otro archivo. */
function destinoDe(documento: Document, referencia: Elemento): Elemento | 'externo' | null {
  const uri = referencia.getAttribute('URI');
  // Sin URI, la aplicación tiene que saber qué se firmó; con la transformación «enveloped»
  // es el XML que contiene la firma (así firma xadesjs, por ejemplo).
  if (uri === null) {
    return transformaciones(referencia).includes(ENVUELTA) ? documento.documentElement : 'externo';
  }
  if (uri === '' || uri === '#xpointer(/)') return documento.documentElement;
  if (!uri.startsWith('#')) return 'externo';
  const id = uri.match(/^#xpointer\(id\(['"](.+)['"]\)\)$/)?.[1] ?? uri.slice(1);
  const elementos = porIdentificador(documento, id);
  if (elementos.length > 1) {
    throw new ErrorExplicado(
      `Hay ${elementos.length} elementos con el mismo identificador («${id.slice(0, 60)}»), así que no se puede saber cuál es el que se firmó. Esto no ocurre en una firma normal y puede indicar una manipulación.`,
      'No te fíes de este archivo: pide a quien firmó que te lo envíe de nuevo.',
    );
  }
  return elementos[0] ?? null;
}

function serializar(el: Elemento): Uint8Array {
  const texto = new xmldom.XMLSerializer().serializeToString(el as unknown as xmldom.Node);
  return new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8"?>\n${texto}`);
}

function base64ABytes(texto: string): Uint8Array {
  const limpio = texto.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(limpio) || limpio.length % 4 === 1) {
    throw new ErrorExplicado(
      'El documento de dentro de la firma dice ir en Base64, pero no lo está: la firma está dañada.',
      'Pide a quien firmó que te envíe la firma de nuevo.',
    );
  }
  return new Uint8Array(Buffer.from(limpio, 'base64'));
}

/** Contenido de un elemento de datos (ds:Object o CONTENT), como hace AutoFirma. */
function contenidoDe(
  el: Elemento,
  referencia: Elemento,
): { datos: Uint8Array; xml_reescrito: boolean } {
  const enBase64 =
    transformaciones(referencia).includes(BASE64) || el.getAttribute('Encoding') === BASE64;
  const hijo = hijosElemento(el)[0];
  if (hijo && !enBase64) return { datos: serializar(hijo), xml_reescrito: true };
  const texto = el.textContent ?? '';
  return {
    datos: enBase64 ? base64ABytes(texto) : new TextEncoder().encode(texto),
    xml_reescrito: false,
  };
}

function extraerXades(datos: Uint8Array): DocumentoExtraido {
  preparar();
  let documento: Document;
  try {
    documento = xadesjs.Parse(textoXml(datos));
  } catch (error) {
    throw new ErrorExplicado(
      'El archivo parece XML, pero no se puede leer: está dañado o incompleto.',
      'Comprueba que es la firma completa.',
      { cause: error },
    );
  }
  const firma = firmasPrincipales(documento)[0];
  if (!firma) {
    throw new ErrorExplicado('El XML no contiene ninguna firma.', NO_ES_FIRMA_CON_DOCUMENTO);
  }
  const infoFirmada = hijosElemento(firma).find((h) => esDsig(h, 'SignedInfo'));
  const referencias = infoFirmada
    ? hijosElemento(infoFirmada).filter((h) => esDsig(h, 'Reference'))
    : [];

  const destinos: Destino[] = [];
  const externos: string[] = [];
  for (const referencia of referencias) {
    const tipo = referencia.getAttribute('Type') ?? '';
    if (tipo.endsWith('#SignedProperties')) continue;
    if (tipo.endsWith('#Manifest')) {
      externos.push('una lista de archivos aparte');
      continue;
    }
    const destino = destinoDe(documento, referencia);
    if (destino === 'externo') {
      externos.push(referencia.getAttribute('URI') ?? '');
      continue;
    }
    if (!destino) continue;
    // Las referencias a los datos del certificado o a las propiedades firmadas no son el documento.
    if (esDsig(destino, 'KeyInfo')) continue;
    if (destino.localName === 'SignedProperties' && NS_XADES.includes(destino.namespaceURI ?? ''))
      continue;
    // Dentro de la firma, el documento solo puede ir en un ds:Object.
    if (contiene(firma, destino) && !esDsig(destino, 'Object')) continue;
    destinos.push({ referencia, elemento: destino });
  }

  const primero = destinos[0];
  if (!primero) {
    if (externos.length > 0) {
      throw new ErrorExplicado(
        'Esta firma XAdES no lleva el documento dentro: es una firma separada que apunta a un archivo aparte.',
        'El documento firmado es otro archivo; suele estar junto a la firma, con el mismo nombre sin «.xsig». Para comprobar que es el que se firmó, verifica la firma indicando también ese documento.',
      );
    }
    throw new ErrorExplicado(
      'No encuentro el documento firmado dentro de este XML.',
      'Puede ser un tipo de firma XML que no conozco. Puedes probar a abrirla con AutoFirma.',
    );
  }

  const { referencia, elemento } = primero;
  const partes = destinos.length + externos.length;

  if (contiene(elemento, firma)) {
    // Envuelta: el documento es el propio XML sin sus firmas.
    for (const f of firmasPrincipales(documento)) {
      if (contiene(elemento, f)) f.parentNode?.removeChild(f);
    }
    // Un elemento que solo tiene texto (sin la firma) es un dato, no un XML: AutoFirma lo saca tal cual.
    if (hijosElemento(elemento).length === 0) {
      return { formato: 'XAdES', forma: 'envuelta', ...contenidoDe(elemento, referencia), partes };
    }
    return {
      formato: 'XAdES',
      forma: 'envuelta',
      datos: serializar(elemento),
      xml_reescrito: true,
      partes,
    };
  }

  return {
    formato: 'XAdES',
    forma: contiene(firma, elemento) ? 'envolvente' : 'separada_interna',
    ...contenidoDe(elemento, referencia),
    partes,
  };
}

export interface TipoArchivo {
  extension: string;
  descripcion: string;
  /** `true` si se reconoce por su contenido, no solo por ser texto o ZIP. */
  seguro: boolean;
}

/** Tipo de archivo por sus primeros bytes («números mágicos»). */
export function detectarTipo(datos: Uint8Array): TipoArchivo | null {
  const empieza = (...bytes: number[]) => bytes.every((b, i) => datos[i] === b);
  if (esPdf(datos.subarray(0, 8))) return { extension: '.pdf', descripcion: 'PDF', seguro: true };
  if (empieza(0xff, 0xd8, 0xff))
    return { extension: '.jpg', descripcion: 'imagen JPEG', seguro: true };
  if (empieza(0x89, 0x50, 0x4e, 0x47))
    return { extension: '.png', descripcion: 'imagen PNG', seguro: true };
  if (empieza(0x47, 0x49, 0x46, 0x38))
    return { extension: '.gif', descripcion: 'imagen GIF', seguro: true };
  if (esZip(datos)) return { extension: '.zip', descripcion: 'archivo comprimido', seguro: false };
  if (!esTexto(datos.subarray(0, 4096))) return null;
  if (esXml(datos)) return { extension: '.xml', descripcion: 'XML', seguro: true };
  return { extension: '.txt', descripcion: 'texto', seguro: false };
}

/** UTF-8 válido y sin caracteres de control (salvo tabulador, saltos de línea y avance de página). */
function esTexto(muestra: Uint8Array): boolean {
  if (muestra.some((b) => b < 0x20 && ![0x09, 0x0a, 0x0c, 0x0d].includes(b))) return false;
  try {
    // «stream»: un carácter cortado al final de la muestra no cuenta como error.
    new TextDecoder('utf-8', { fatal: true }).decode(muestra, { stream: true });
    return true;
  } catch {
    return false;
  }
}

/** Extensiones con las que AutoFirma y otros programas guardan las firmas. */
const EXTENSION_FIRMA = /\.(csig|xsig|p7s|p7m|sig|cms|xml)$/i;

/**
 * Nombre del documento extraído: el de la firma sin su extensión, con «_extraido»
 * y la extensión del documento («factura.pdf.csig» → «factura_extraido.pdf»).
 */
export function nombreExtraido(nombreFirma: string, tipo: TipoArchivo | null): string {
  // Con una expresión y no con «extname», que no ve extensión en «.csig».
  const sinFirma = nombreFirma.replace(EXTENSION_FIRMA, '');
  const extensionNombre = extname(sinFirma);
  const valida = /^\.[A-Za-z0-9]{1,5}$/.test(extensionNombre) ? extensionNombre : '';
  const base =
    (valida ? sinFirma.slice(0, sinFirma.length - valida.length) : sinFirma) || 'documento';
  const extension = tipo?.seguro ? tipo.extension : valida || tipo?.extension || '.bin';
  return `${base}_extraido${extension}`;
}
