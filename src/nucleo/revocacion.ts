import { X509Certificate as CertificadoNode, createHash, verify } from 'node:crypto';
import {
  BasicOCSPResponse,
  CertID,
  id_kp_OCSPSigning,
  id_pkix_ocsp_basic,
  OCSPRequest,
  OCSPResponse,
  OCSPResponseStatus,
  Request,
  TBSRequest,
} from '@peculiar/asn1-ocsp';
import { AsnConvert, OctetString } from '@peculiar/asn1-schema';
import { AlgorithmIdentifier, Certificate, CertificateList } from '@peculiar/asn1-x509';
import { X509Crl } from '@peculiar/x509';
import { leerCertificado } from './certificado.js';
import { primerElementoCompleto } from './der.js';
import { ErrorExplicado, textoDeError } from './errores.js';
import { VERSION } from './version.js';

/**
 * Comprobación de revocación (OCSP, RFC 6960; CRL, RFC 5280).
 *
 * Qué sale del equipo: el número de serie del certificado y la huella de su emisor
 * (OCSP), que la autoridad necesita para responder; o una simple descarga de la
 * lista de revocados (CRL). Se puede desactivar con «red.revocacion».
 */

export type EstadoRevocacion = 'vigente' | 'revocado' | 'desconocido';

export interface ResultadoRevocacion {
  estado: EstadoRevocacion;
  metodo: 'ocsp' | 'crl' | null;
  /** Servicio consultado. */
  fuente: string | null;
  /** La respuesta lleva una firma válida de la autoridad. */
  firma_verificada: boolean;
  consultado: string;
  revocado_el?: string;
  motivo?: string;
  /** Explicación en lenguaje sencillo. */
  detalle: string;
}

const AGENTE = `dnie-y-certificados/${VERSION}`;
const TAMANO_MAXIMO_CRL = 30 * 1024 * 1024;

/** SHA-1 (OID 1.3.14.3.2.26), el algoritmo de huella que todos los servicios OCSP aceptan. */
const OID_SHA1 = '1.3.14.3.2.26';

/** Algoritmos de firma (RFC 3279, RFC 4055, RFC 5758) → huella para node:crypto. */
const HUELLA_DE_FIRMA: Record<string, string> = {
  '1.2.840.113549.1.1.5': 'sha1',
  '1.2.840.113549.1.1.11': 'sha256',
  '1.2.840.113549.1.1.12': 'sha384',
  '1.2.840.113549.1.1.13': 'sha512',
  '1.2.840.10045.4.1': 'sha1',
  '1.2.840.10045.4.3.2': 'sha256',
  '1.2.840.10045.4.3.3': 'sha384',
  '1.2.840.10045.4.3.4': 'sha512',
};

/** Motivos de revocación (RFC 5280, CRLReason). */
const MOTIVOS: Record<number, string> = {
  0: 'sin especificar',
  1: 'clave comprometida',
  2: 'autoridad comprometida',
  3: 'cambio de afiliación',
  4: 'sustituido por otro',
  5: 'cese de actividad',
  6: 'suspendido temporalmente',
  8: 'retirado de la lista',
  9: 'privilegio retirado',
  10: 'atributo comprometido',
};

export async function descargar(
  url: string,
  opciones: { cuerpo?: Uint8Array; tipo?: string; acepta?: string; maximo?: number } = {},
): Promise<Uint8Array> {
  if (!/^https?:\/\//i.test(url)) throw new ErrorExplicado(`Dirección no admitida: ${url}`);
  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      method: opciones.cuerpo ? 'POST' : 'GET',
      headers: {
        'User-Agent': AGENTE,
        ...(opciones.tipo ? { 'Content-Type': opciones.tipo } : {}),
        ...(opciones.acepta ? { Accept: opciones.acepta } : {}),
      },
      ...(opciones.cuerpo ? { body: Buffer.from(opciones.cuerpo) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new ErrorExplicado(
      `No se ha podido conectar con ${new URL(url).host}.`,
      'Comprueba la conexión a internet.',
      { cause: error },
    );
  }
  if (!respuesta.ok) {
    throw new ErrorExplicado(
      `${new URL(url).host} ha respondido con un error (${respuesta.status}).`,
    );
  }
  const datos = new Uint8Array(await respuesta.arrayBuffer());
  if (datos.length > (opciones.maximo ?? TAMANO_MAXIMO_CRL)) {
    throw new ErrorExplicado(`La respuesta de ${new URL(url).host} es demasiado grande.`);
  }
  return datos;
}

/** Interpreta un certificado en DER o PEM. */
function aDer(datos: Uint8Array): Uint8Array {
  const texto = Buffer.from(datos).toString('latin1');
  const pem = texto.match(/-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/);
  return pem?.[1] ? new Uint8Array(Buffer.from(pem[1].replace(/\s/g, ''), 'base64')) : datos;
}

/** `true` si `emisor` ha firmado `certificado`. */
export function haFirmado(emisor: Uint8Array, certificado: Uint8Array): boolean {
  try {
    const hijo = new CertificadoNode(Buffer.from(certificado));
    const padre = new CertificadoNode(Buffer.from(emisor));
    return hijo.checkIssued(padre) && hijo.verify(padre.publicKey);
  } catch {
    return false;
  }
}

/**
 * Obtiene el certificado del emisor desde la dirección que trae el propio
 * certificado (Authority Information Access) y comprueba que de verdad lo firmó.
 */
export async function obtenerEmisor(der: Uint8Array): Promise<Uint8Array | null> {
  for (const url of leerCertificado(der).urls_emisor) {
    try {
      const emisor = aDer(await descargar(url, { maximo: 1024 * 1024 }));
      if (haFirmado(emisor, der)) return emisor;
    } catch {
      // Se prueba la siguiente dirección.
    }
  }
  return null;
}

function iguales(a: ArrayBuffer | Uint8Array, b: ArrayBuffer | Uint8Array): boolean {
  return Buffer.from(a as ArrayBuffer).equals(Buffer.from(b as ArrayBuffer));
}

/** Petición OCSP para un certificado y su emisor. */
export function crearPeticionOcsp(der: Uint8Array, emisorDer: Uint8Array): Uint8Array {
  const certificado = AsnConvert.parse(der, Certificate);
  const emisor = AsnConvert.parse(emisorDer, Certificate);
  const sha1 = (datos: ArrayBuffer) =>
    new Uint8Array(createHash('sha1').update(Buffer.from(datos)).digest());
  const idCertificado = new CertID({
    hashAlgorithm: new AlgorithmIdentifier({
      algorithm: OID_SHA1,
      parameters: new Uint8Array([0x05, 0x00]).buffer,
    }),
    issuerNameHash: new OctetString(sha1(AsnConvert.serialize(certificado.tbsCertificate.issuer))),
    issuerKeyHash: new OctetString(
      sha1(emisor.tbsCertificate.subjectPublicKeyInfo.subjectPublicKey),
    ),
    serialNumber: certificado.tbsCertificate.serialNumber,
  });
  const peticion = new OCSPRequest({
    tbsRequest: new TBSRequest({ requestList: [new Request({ reqCert: idCertificado })] }),
  });
  return new Uint8Array(AsnConvert.serialize(peticion));
}

/** Verifica la firma de una respuesta OCSP con la clave del emisor o de su respondedor delegado. */
function verificarFirmaOcsp(
  basica: BasicOCSPResponse,
  basicaDer: Uint8Array,
  emisorDer: Uint8Array,
): boolean {
  const huella = HUELLA_DE_FIRMA[basica.signatureAlgorithm.algorithm];
  const firmado = primerElementoCompleto(basicaDer);
  if (!huella) return false;
  const candidatos: Uint8Array[] = [emisorDer];
  for (const incluido of basica.certs ?? []) {
    const der = new Uint8Array(AsnConvert.serialize(incluido));
    // Respondedor delegado: firmado por el emisor y autorizado para OCSP.
    try {
      if (
        haFirmado(emisorDer, der) &&
        leerCertificado(der).usos.extendidos.includes(id_kp_OCSPSigning)
      ) {
        candidatos.push(der);
      }
    } catch {
      // Se ignora.
    }
  }
  return candidatos.some((der) => {
    try {
      const clave = new CertificadoNode(Buffer.from(der)).publicKey;
      return verify(huella, Buffer.from(firmado), clave, Buffer.from(basica.signature));
    } catch {
      return false;
    }
  });
}

export async function consultarOcsp(
  der: Uint8Array,
  emisorDer: Uint8Array,
  url: string,
  ahora = new Date(),
): Promise<ResultadoRevocacion> {
  const base = { metodo: 'ocsp' as const, fuente: url, consultado: ahora.toISOString() };
  const respuestaBruta = await descargar(url, {
    cuerpo: crearPeticionOcsp(der, emisorDer),
    tipo: 'application/ocsp-request',
    acepta: 'application/ocsp-response',
    maximo: 1024 * 1024,
  });
  const respuesta = AsnConvert.parse(respuestaBruta, OCSPResponse);
  if (respuesta.responseStatus !== OCSPResponseStatus.successful || !respuesta.responseBytes) {
    return {
      ...base,
      estado: 'desconocido',
      firma_verificada: false,
      detalle: `El servicio de la autoridad no ha podido responder (código ${respuesta.responseStatus}).`,
    };
  }
  if (respuesta.responseBytes.responseType !== id_pkix_ocsp_basic) {
    throw new ErrorExplicado('La autoridad ha respondido en un formato que no se reconoce.');
  }
  const basicaDer = new Uint8Array(respuesta.responseBytes.response.buffer);
  const basica = AsnConvert.parse(basicaDer, BasicOCSPResponse);
  const serie = AsnConvert.parse(der, Certificate).tbsCertificate.serialNumber;
  const unica = basica.tbsResponseData.responses.find((r) => iguales(r.certID.serialNumber, serie));
  if (!unica) {
    return {
      ...base,
      estado: 'desconocido',
      firma_verificada: false,
      detalle: 'La respuesta no habla de este certificado.',
    };
  }

  const firma_verificada = verificarFirmaOcsp(basica, basicaDer, emisorDer);
  const caducada =
    unica.nextUpdate !== undefined && unica.nextUpdate.getTime() < ahora.getTime() - 5 * 60_000;
  const futura = unica.thisUpdate.getTime() > ahora.getTime() + 5 * 60_000;
  if (!firma_verificada || caducada || futura) {
    return {
      ...base,
      estado: 'desconocido',
      firma_verificada,
      detalle: !firma_verificada
        ? 'La autoridad ha respondido, pero no se ha podido verificar su firma, así que no se puede fiar del resultado.'
        : 'La respuesta de la autoridad no tiene una fecha válida (revisa la hora del equipo).',
    };
  }

  const estado = unica.certStatus;
  if (estado.revoked) {
    const motivo = estado.revoked.revocationReason;
    return {
      ...base,
      estado: 'revocado',
      firma_verificada,
      revocado_el: estado.revoked.revocationTime.toISOString(),
      ...(motivo !== undefined ? { motivo: MOTIVOS[Number(motivo)] ?? `código ${motivo}` } : {}),
      detalle:
        'La autoridad dice que este certificado está revocado: ya no sirve para firmar ni identificarse.',
    };
  }
  if (estado.good !== undefined) {
    return {
      ...base,
      estado: 'vigente',
      firma_verificada,
      detalle: 'La autoridad confirma que no está revocado.',
    };
  }
  return {
    ...base,
    estado: 'desconocido',
    firma_verificada,
    detalle: 'La autoridad no conoce este certificado.',
  };
}

export async function consultarCrl(
  der: Uint8Array,
  emisorDer: Uint8Array,
  url: string,
  ahora = new Date(),
): Promise<ResultadoRevocacion> {
  const base = { metodo: 'crl' as const, fuente: url, consultado: ahora.toISOString() };
  const lista = new X509Crl(Buffer.from(await descargar(url)));
  const emisor = new CertificadoNode(Buffer.from(emisorDer));
  let firma_verificada = false;
  try {
    const crlDer = new Uint8Array(lista.rawData);
    const huella =
      HUELLA_DE_FIRMA[AsnConvert.parse(crlDer, CertificateList).signatureAlgorithm.algorithm];
    firma_verificada =
      huella !== undefined &&
      verify(
        huella,
        Buffer.from(primerElementoCompleto(crlDer)),
        emisor.publicKey,
        Buffer.from(lista.signature),
      );
  } catch {
    firma_verificada = false;
  }
  if (!firma_verificada) {
    return {
      ...base,
      estado: 'desconocido',
      firma_verificada,
      detalle: 'No se ha podido verificar la firma de la lista de revocados.',
    };
  }
  if (lista.nextUpdate && lista.nextUpdate.getTime() < ahora.getTime()) {
    return {
      ...base,
      estado: 'desconocido',
      firma_verificada,
      detalle: 'La lista de revocados está caducada.',
    };
  }
  const serie = leerCertificado(der).numero_serie.replace(/^0+/, '').toUpperCase();
  const entrada = lista.entries.find(
    (e) => e.serialNumber.replace(/^0+/, '').toUpperCase() === serie,
  );
  if (entrada) {
    return {
      ...base,
      estado: 'revocado',
      firma_verificada,
      revocado_el: entrada.revocationDate.toISOString(),
      ...(entrada.reason !== undefined
        ? { motivo: MOTIVOS[entrada.reason] ?? `código ${entrada.reason}` }
        : {}),
      detalle: 'Este certificado aparece en la lista de revocados de su autoridad.',
    };
  }
  return {
    ...base,
    estado: 'vigente',
    firma_verificada,
    detalle: 'No aparece en la lista de revocados de su autoridad.',
  };
}

/** Comprueba la revocación: primero por OCSP y, si no se puede, por CRL. */
export async function comprobarRevocacion(
  der: Uint8Array,
  ahora = new Date(),
): Promise<ResultadoRevocacion> {
  const info = leerCertificado(der);
  const sinRespuesta = (detalle: string): ResultadoRevocacion => ({
    estado: 'desconocido',
    metodo: null,
    fuente: null,
    firma_verificada: false,
    consultado: ahora.toISOString(),
    detalle,
  });
  if (info.urls_ocsp.length === 0 && info.urls_crl.length === 0) {
    return sinRespuesta(
      'El certificado no indica ningún servicio para comprobar si está revocado.',
    );
  }
  const emisor = info.autofirmado ? der : await obtenerEmisor(der);
  if (!emisor) {
    return sinRespuesta(
      'No se ha podido obtener el certificado de la autoridad emisora, necesario para preguntar.',
    );
  }
  const problemas: string[] = [];
  for (const url of info.urls_ocsp) {
    try {
      const resultado = await consultarOcsp(der, emisor, url, ahora);
      if (resultado.estado !== 'desconocido' || info.urls_crl.length === 0) return resultado;
      problemas.push(resultado.detalle);
    } catch (error) {
      problemas.push(textoDeError(error));
    }
  }
  for (const url of info.urls_crl) {
    try {
      return await consultarCrl(der, emisor, url, ahora);
    } catch (error) {
      problemas.push(textoDeError(error));
    }
  }
  return sinRespuesta(`No se ha podido comprobar: ${problemas.join(' ')}`);
}
