import { createHash } from 'node:crypto';
import * as xmldom from '@xmldom/xmldom';
import * as xadesjs from 'xadesjs';
import {
  SHA1_NAMESPACE,
  SHA256_NAMESPACE,
  SHA384_NAMESPACE,
  SHA512_NAMESPACE,
  XmlDsigC14NTransform,
  XmlDsigC14NWithCommentsTransform,
  XmlDsigExcC14NTransform,
  XmlDsigExcC14NWithCommentsTransform,
} from 'xmldsigjs';
import xpath from 'xpath';
import { leerSelloTiempo } from '../cms.js';
import type { FirmaVerificada, TipoFirma } from './tipos.js';

/**
 * Firmas XML (XAdES y XMLDSig): AutoFirma, facturas electrónicas y las firmas de
 * dentro de los documentos de Office y ODF. La criptografía y la canonicalización
 * las hace xadesjs/xmldsigjs (MIT); aquí se interpreta el resultado.
 *
 * Seguridad: @xmldom/xmldom no resuelve entidades externas, así que un XML no
 * puede hacer que el servidor lea archivos ni se conecte a ningún sitio.
 */

export const NS_DSIG = 'http://www.w3.org/2000/09/xmldsig#';
/** Espacios de nombres de XAdES 1.3.2 y 1.4.1 (ETSI EN 319 132). */
export const NS_XADES = ['http://uri.etsi.org/01903/v1.3.2#', 'http://uri.etsi.org/01903/v1.4.1#'];

export const HUELLA_XML: Record<string, string> = {
  [SHA1_NAMESPACE]: 'sha1',
  [SHA256_NAMESPACE]: 'sha256',
  [SHA384_NAMESPACE]: 'sha384',
  [SHA512_NAMESPACE]: 'sha512',
};

let preparado = false;
export function preparar(): void {
  if (preparado) return;
  xadesjs.setNodeDependencies({
    XMLSerializer: xmldom.XMLSerializer,
    DOMParser: xmldom.DOMParser,
    DOMImplementation: xmldom.DOMImplementation,
    xpath,
  } as unknown as Parameters<typeof xadesjs.setNodeDependencies>[0]);
  xadesjs.Application.setEngine('NodeJS', globalThis.crypto as unknown as Crypto);
  preparado = true;
}

/** Texto de un XML respetando su codificación declarada (UTF-8 o ISO-8859-1). */
export function textoXml(datos: Uint8Array): string {
  const buffer = Buffer.from(datos.buffer, datos.byteOffset, datos.byteLength);
  const inicio = buffer.subarray(0, 200).toString('latin1');
  const codificacion = inicio.match(/encoding=["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? 'utf-8';
  const latin = /8859-1|latin1|windows-1252/.test(codificacion);
  return buffer.toString(latin ? 'latin1' : 'utf8').replace(/^﻿/, '');
}

export function esXml(datos: Uint8Array): boolean {
  const inicio = Buffer.from(datos.subarray(0, 64)).toString('utf8').replace(/^﻿/, '').trimStart();
  return inicio.startsWith('<');
}

type Elemento = Element;

export function hijosElemento(el: Elemento): Elemento[] {
  const lista: Elemento[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const n = el.childNodes[i];
    if (n && n.nodeType === 1) lista.push(n as Elemento);
  }
  return lista;
}

/** Busca descendientes por nombre, sin entrar en firmas anidadas (contrafirmas). */
function buscar(el: Elemento, espacios: string[], nombre: string): Elemento[] {
  const encontrados: Elemento[] = [];
  const recorrer = (nodo: Elemento) => {
    for (const h of hijosElemento(nodo)) {
      if (h.localName === 'Signature' && h.namespaceURI === NS_DSIG) continue;
      if (h.localName === nombre && espacios.includes(h.namespaceURI ?? '')) encontrados.push(h);
      recorrer(h);
    }
  };
  recorrer(el);
  return encontrados;
}

function texto(el: Elemento | undefined): string | null {
  const t = el?.textContent?.trim();
  return t ? t : null;
}

/** La firma que contiene a esta como contrafirma, si la hay. */
function firmaPadre(el: Elemento): Elemento | null {
  let enContrafirma = false;
  let nodo = el.parentNode as Elemento | null;
  while (nodo && nodo.nodeType === 1) {
    if (nodo.localName === 'CounterSignature' && NS_XADES.includes(nodo.namespaceURI ?? ''))
      enContrafirma = true;
    if (enContrafirma && nodo.localName === 'Signature' && nodo.namespaceURI === NS_DSIG)
      return nodo;
    nodo = nodo.parentNode as Elemento | null;
  }
  return null;
}

function certificadosDe(firma: Elemento): Uint8Array[] {
  const info = hijosElemento(firma).find(
    (h) => h.localName === 'KeyInfo' && h.namespaceURI === NS_DSIG,
  );
  if (!info) return [];
  return buscar(info, [NS_DSIG], 'X509Certificate')
    .map((c) => texto(c))
    .filter((t): t is string => t !== null)
    .map((t) => new Uint8Array(Buffer.from(t.replace(/\s+/g, ''), 'base64')));
}

/** El certificado del firmante: el que coincide con «SigningCertificate» (XAdES), o el primero. */
function certificadoFirmante(
  firma: Elemento,
  certificados: Uint8Array[],
): { der: Uint8Array | null; coincide: boolean | null } {
  const huellas = buscar(firma, NS_XADES, 'CertDigest');
  for (const h of huellas) {
    const metodo = buscar(h, [NS_DSIG], 'DigestMethod')[0]?.getAttribute('Algorithm') ?? '';
    const valor = texto(buscar(h, [NS_DSIG], 'DigestValue')[0]);
    const algoritmo = HUELLA_XML[metodo];
    if (!algoritmo || !valor) continue;
    const encontrado = certificados.find(
      (c) => createHash(algoritmo).update(c).digest('base64') === valor.replace(/\s+/g, ''),
    );
    if (encontrado) return { der: encontrado, coincide: true };
  }
  return { der: certificados[0] ?? null, coincide: huellas.length > 0 ? false : null };
}

export function canonicalizar(el: Elemento, algoritmo: string | null): string {
  const transformadores = [
    new XmlDsigC14NTransform(),
    new XmlDsigC14NWithCommentsTransform(),
    new XmlDsigExcC14NTransform(),
    new XmlDsigExcC14NWithCommentsTransform(),
  ];
  const t = transformadores.find((x) => x.Algorithm === algoritmo) ?? transformadores[0];
  if (!t) throw new Error('Sin canonicalización.');
  t.LoadInnerXml(el);
  return t.GetOutput();
}

/** Sello de la firma (xades:SignatureTimeStamp): sella el ds:SignatureValue canonicalizado. */
function selloDe(firma: Elemento): FirmaVerificada['sello'] {
  const sello = buscar(firma, NS_XADES, 'SignatureTimeStamp')[0];
  if (!sello) return null;
  const encapsulado = texto(buscar(sello, NS_XADES, 'EncapsulatedTimeStamp')[0]);
  if (!encapsulado) {
    return {
      fecha: null,
      certificado: null,
      firma_valida: null,
      huella_coincide: null,
      motivo: 'El sello de tiempo no viene dentro de la firma.',
    };
  }
  const valor = hijosElemento(firma).find(
    (h) => h.localName === 'SignatureValue' && h.namespaceURI === NS_DSIG,
  );
  let sellado: Uint8Array | null = null;
  try {
    const algoritmo =
      buscar(sello, [NS_DSIG], 'CanonicalizationMethod')[0]?.getAttribute('Algorithm') ?? null;
    if (valor) sellado = new Uint8Array(Buffer.from(canonicalizar(valor, algoritmo), 'utf8'));
  } catch {
    sellado = null;
  }
  return leerSelloTiempo(
    new Uint8Array(Buffer.from(encapsulado.replace(/\s+/g, ''), 'base64')),
    sellado,
  );
}

/** Contenido de una referencia externa (otro archivo), si se conoce. */
export type ResolverReferencia = (uri: string) => Uint8Array | null;

export interface ResultadoXml {
  firmas: FirmaVerificada[];
  contenido_incluido: boolean | null;
  es_factura: boolean;
  avisos: string[];
}

/**
 * Verifica todas las firmas de un XML. Las referencias a otros archivos (firmas
 * «detached», ODF y Office) se piden a `resolver`.
 */
export async function verificarXml(
  datos: Uint8Array,
  resolver?: ResolverReferencia,
): Promise<ResultadoXml> {
  preparar();
  const documento = xadesjs.Parse(textoXml(datos));
  const elementos = Array.from(
    documento.getElementsByTagNameNS(NS_DSIG, 'Signature'),
  ) as Elemento[];
  const avisos: string[] = [];
  const firmas: FirmaVerificada[] = [];
  let externas = false;
  let internas = false;
  let principales = 0;

  for (const [i, el] of elementos.entries()) {
    const padre = firmaPadre(el);
    const tipo: TipoFirma = padre ? 'contrafirma' : principales++ === 0 ? 'firma' : 'cofirma';
    const certificados = certificadosDe(el);
    const { der, coincide } = certificadoFirmante(el, certificados);

    for (const ref of buscar(el, [NS_DSIG], 'Reference')) {
      const uri = ref.getAttribute('URI') ?? '';
      const tipoRef = ref.getAttribute('Type') ?? '';
      if (tipoRef.includes('SignedProperties')) continue;
      if (uri === '' || uri.startsWith('#')) internas = true;
      else externas = true;
    }

    let integridad: FirmaVerificada['integridad'] = 'desconocido';
    let correcta: boolean | null = null;
    let motivo: string | null = null;
    try {
      const firmado = new xadesjs.SignedXml(documento);
      firmado.LoadXml(el);
      firmado.contentHandler = async (referencia) => {
        const uri = referencia.Uri ?? '';
        if (uri === '' || uri.startsWith('#')) return null;
        const contenido =
          resolver?.(decodeURIComponent(uri.replace(/^\//, '').split('?')[0] ?? '')) ?? null;
        if (!contenido) throw new Error(`EXTERNO:${uri}`);
        // Con transformaciones, el contenido tiene que ser XML.
        if (referencia.Transforms?.Count) return xadesjs.Parse(textoXml(contenido));
        return new Uint8Array(contenido);
      };
      correcta = await firmado.Verify();
      integridad = 'intacto';
      if (!correcta) motivo = 'La firma no corresponde al certificado del firmante.';
    } catch (error) {
      // Los errores de xmldsigjs (XmlError) no heredan de Error, pero llevan «message».
      const posible = (error as { message?: unknown } | null)?.message;
      const mensaje = typeof posible === 'string' ? posible : String(error);
      if (/Invalid digest/i.test(mensaje)) {
        integridad = 'modificado';
        correcta = false;
        motivo =
          'El contenido no coincide con el que se firmó: se ha modificado después de firmar.';
      } else if (mensaje.startsWith('EXTERNO:')) {
        motivo = `La firma se refiere a un archivo aparte («${mensaje.slice(8)}») que no tengo, así que no puedo comprobar el contenido.`;
      } else {
        motivo =
          'No he podido comprobar esta firma (puede usar un algoritmo o una transformación que no conozco).';
      }
    }

    firmas.push({
      numero: i + 1,
      formato: buscar(el, NS_XADES, 'SignedProperties').length > 0 ? 'XAdES' : 'XMLDSig',
      tipo,
      firma_de: padre ? elementos.indexOf(padre) + 1 : null,
      certificado: der,
      fecha_declarada: (() => {
        const t = texto(buscar(el, NS_XADES, 'SigningTime')[0]);
        const fecha = t ? new Date(t) : null;
        return fecha && !Number.isNaN(fecha.getTime()) ? fecha.toISOString() : null;
      })(),
      sello: selloDe(el),
      integridad,
      firma_correcta: correcta,
      motivo,
      cubre_todo: null,
      detalles: {
        ...(texto(buscar(el, NS_XADES, 'ClaimedRole')[0])
          ? { cargo: texto(buscar(el, NS_XADES, 'ClaimedRole')[0]) ?? '' }
          : {}),
        ...(texto(buscar(el, NS_XADES, 'Identifier')[0])
          ? { politica: texto(buscar(el, NS_XADES, 'Identifier')[0]) ?? '' }
          : {}),
      },
      certificado_firmado: coincide,
      cadena_incluida: certificados,
    });
  }

  if (elementos.length === 0) avisos.push('El XML no contiene ninguna firma.');
  return {
    firmas,
    contenido_incluido: externas && !internas ? false : internas ? true : null,
    es_factura: documento.documentElement?.localName === 'Facturae',
    avisos,
  };
}
