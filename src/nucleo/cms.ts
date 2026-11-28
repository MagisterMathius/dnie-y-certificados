import { X509Certificate as CertificadoNode, createHash, verify } from 'node:crypto';
import {
  ContentInfo,
  id_contentType,
  id_data,
  id_messageDigest,
  id_signedData,
  id_signingTime,
  SignedData,
  type SignerInfo,
} from '@peculiar/asn1-cms';
import {
  id_ecdsaWithSHA1,
  id_ecdsaWithSHA256,
  id_ecdsaWithSHA384,
  id_ecdsaWithSHA512,
  id_ecPublicKey,
} from '@peculiar/asn1-ecc';
import {
  id_rsaEncryption,
  id_sha1,
  id_sha1WithRSAEncryption,
  id_sha256,
  id_sha256WithRSAEncryption,
  id_sha384,
  id_sha384WithRSAEncryption,
  id_sha512,
  id_sha512WithRSAEncryption,
} from '@peculiar/asn1-rsa';
import { AsnConvert, OctetString } from '@peculiar/asn1-schema';
import {
  Certificate,
  id_ce_subjectKeyIdentifier,
  SubjectKeyIdentifier,
  Time,
} from '@peculiar/asn1-x509';
import { hijos, hijosConBytes, leerNodo } from './der.js';
import { ErrorExplicado } from './errores.js';

/**
 * Lectura y comprobación básica de firmas CAdES/CMS (.csig, .p7s): quién firmó,
 * cuándo dice la firma que se hizo y si la firma matemática cuadra con el contenido.
 *
 * No comprueba la confianza en el certificado ni su revocación (eso es la fase de
 * verificación). Los OID salen de las propias bibliotecas ASN.1 (@peculiar).
 */

/** Huellas admitidas: OID → nombre en node:crypto. */
const HUELLAS: Record<string, string> = {
  [id_sha1]: 'sha1',
  [id_sha256]: 'sha256',
  [id_sha384]: 'sha384',
  [id_sha512]: 'sha512',
};

/** Algoritmos de firma que ya incluyen la huella: OID → nombre en node:crypto. */
const FIRMA_CON_HUELLA: Record<string, string> = {
  [id_sha1WithRSAEncryption]: 'sha1',
  [id_sha256WithRSAEncryption]: 'sha256',
  [id_sha384WithRSAEncryption]: 'sha384',
  [id_sha512WithRSAEncryption]: 'sha512',
  [id_ecdsaWithSHA1]: 'sha1',
  [id_ecdsaWithSHA256]: 'sha256',
  [id_ecdsaWithSHA384]: 'sha384',
  [id_ecdsaWithSHA512]: 'sha512',
};

export interface FirmanteCms {
  /** Certificado del firmante en DER, si viene dentro de la firma. */
  certificado: Uint8Array | null;
  /** Huella usada («sha256»…), o `null` si no se reconoce. */
  huella: string | null;
  /** Fecha que declara la firma (atributo «signingTime»), en ISO 8601. No es un sello de tiempo. */
  fecha_declarada: string | null;
  /** `true` si la firma cuadra con el contenido; `null` si no se ha podido comprobar. */
  firma_valida: boolean | null;
  /** Explicación cuando no es válida o no se ha podido comprobar. */
  motivo: string | null;
}

export interface FirmaCms {
  /** La firma lleva el documento dentro (implícita). */
  contenido_incluido: boolean;
  /** Certificados que trae la firma, en DER. */
  certificados: Uint8Array[];
  firmantes: FirmanteCms[];
}

function iguales(a: ArrayBuffer | Uint8Array, b: ArrayBuffer | Uint8Array): boolean {
  const x = a instanceof Uint8Array ? a : new Uint8Array(a);
  const y = b instanceof Uint8Array ? b : new Uint8Array(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** Quita los ceros a la izquierda de un entero DER para comparar números de serie. */
function sinCeros(bytes: ArrayBuffer): Uint8Array {
  const v = new Uint8Array(bytes);
  let i = 0;
  while (i < v.length - 1 && v[i] === 0) i++;
  return v.subarray(i);
}

function esCertificadoDelFirmante(der: Uint8Array, firmante: SignerInfo): boolean {
  const certificado = AsnConvert.parse(der, Certificate);
  const porEmisor = firmante.sid.issuerAndSerialNumber;
  if (porEmisor) {
    return (
      iguales(
        sinCeros(porEmisor.serialNumber),
        sinCeros(certificado.tbsCertificate.serialNumber),
      ) &&
      iguales(
        AsnConvert.serialize(porEmisor.issuer),
        AsnConvert.serialize(certificado.tbsCertificate.issuer),
      )
    );
  }
  const porClave = firmante.sid.subjectKeyIdentifier;
  if (porClave) {
    const extension = certificado.tbsCertificate.extensions?.find(
      (e) => e.extnID === id_ce_subjectKeyIdentifier,
    );
    if (!extension) return false;
    const ski = AsnConvert.parse(extension.extnValue.buffer, SubjectKeyIdentifier);
    return iguales(ski.buffer, porClave.buffer);
  }
  return false;
}

function atributo(firmante: SignerInfo, tipo: string): ArrayBuffer | null {
  return firmante.signedAttrs?.find((a) => a.attrType === tipo)?.attrValues[0] ?? null;
}

/**
 * Bytes de los atributos firmados tal como se firmaron: la firma se calcula sobre
 * su codificación como SET (etiqueta 0x31), no con la etiqueta [0] con la que van guardados.
 */
function atributosFirmadosEnBruto(signerInfoDer: Uint8Array): Uint8Array | null {
  const { nodo } = leerNodo(signerInfoDer);
  const atributos = hijosConBytes(nodo).find((h) => h.nodo.etiqueta === 0xa0);
  if (!atributos) return null;
  const copia = Uint8Array.from(atributos.bytes);
  copia[0] = 0x31;
  return copia;
}

function comprobarFirmante(
  firmante: SignerInfo,
  signerInfoDer: Uint8Array,
  certificado: Uint8Array | null,
  contenido: Uint8Array | null,
  tipoContenido: string,
): Pick<FirmanteCms, 'firma_valida' | 'motivo'> {
  const huella = HUELLAS[firmante.digestAlgorithm.algorithm];
  if (!huella) {
    return { firma_valida: null, motivo: 'Usa un algoritmo de huella que no reconozco.' };
  }
  if (!certificado) {
    return {
      firma_valida: null,
      motivo: 'La firma no incluye el certificado del firmante, así que no puedo comprobarla.',
    };
  }
  if (!contenido) {
    return {
      firma_valida: null,
      motivo: 'La firma no lleva el documento dentro y no tengo el original para comprobarla.',
    };
  }

  let datosFirmados: Uint8Array = contenido;
  if (firmante.signedAttrs) {
    const resumen = atributo(firmante, id_messageDigest);
    if (!resumen) {
      return { firma_valida: false, motivo: 'Falta la huella del documento dentro de la firma.' };
    }
    const esperado = AsnConvert.parse(resumen, OctetString).buffer;
    const calculado = createHash(huella).update(contenido).digest();
    if (!iguales(esperado, calculado)) {
      return {
        firma_valida: false,
        motivo: 'El documento no coincide con el que se firmó: se ha modificado después de firmar.',
      };
    }
    const tipo = atributo(firmante, id_contentType);
    if (tipo) {
      const oid = leerNodo(new Uint8Array(tipo)).nodo;
      if (oid.etiqueta !== 0x06) {
        return { firma_valida: false, motivo: 'El tipo de contenido firmado no es válido.' };
      }
    }
    const bruto = atributosFirmadosEnBruto(signerInfoDer);
    if (!bruto) return { firma_valida: false, motivo: 'No encuentro los atributos firmados.' };
    datosFirmados = bruto;
  } else if (tipoContenido !== id_data) {
    return { firma_valida: null, motivo: 'Tipo de contenido firmado no admitido.' };
  }

  const algoritmo = firmante.signatureAlgorithm.algorithm;
  const huellaFirma =
    algoritmo === id_rsaEncryption || algoritmo === id_ecPublicKey
      ? huella
      : FIRMA_CON_HUELLA[algoritmo];
  if (!huellaFirma) {
    return {
      firma_valida: null,
      motivo: 'Usa un algoritmo de firma que todavía no sé comprobar.',
    };
  }
  try {
    const clave = new CertificadoNode(Buffer.from(certificado)).publicKey;
    const correcta = verify(
      huellaFirma,
      datosFirmados,
      clave,
      new Uint8Array(firmante.signature.buffer),
    );
    return correcta
      ? { firma_valida: true, motivo: null }
      : { firma_valida: false, motivo: 'La firma no corresponde al certificado del firmante.' };
  } catch {
    return { firma_valida: null, motivo: 'No he podido usar la clave pública del firmante.' };
  }
}

/**
 * Lee una firma CMS (CAdES). Si la firma no lleva el documento dentro, se puede
 * pasar el original en `contenidoExterno` para comprobarla.
 */
export function leerFirmaCms(datos: Uint8Array, contenidoExterno?: Uint8Array): FirmaCms {
  let firmados: SignedData;
  let estructura: { certificados: Uint8Array[]; firmantes: Uint8Array[] };
  try {
    const info = AsnConvert.parse(datos, ContentInfo);
    if (info.contentType !== id_signedData) throw new Error('No es SignedData.');
    firmados = AsnConvert.parse(info.content, SignedData);
    // Bytes originales de certificados y firmantes (sin volver a codificar).
    const raiz = leerNodo(datos).nodo;
    const envoltorio = hijos(raiz)[1];
    const signedData = envoltorio ? hijos(envoltorio)[0] : undefined;
    if (!signedData) throw new Error('Estructura incompleta.');
    const partes = hijosConBytes(signedData);
    const conjuntoCertificados = partes.find((p) => p.nodo.etiqueta === 0xa0);
    const conjuntoFirmantes = partes.at(-1);
    estructura = {
      certificados: conjuntoCertificados
        ? hijosConBytes(conjuntoCertificados.nodo)
            .filter((h) => h.nodo.etiqueta === 0x30)
            .map((h) => h.bytes)
        : [],
      firmantes: conjuntoFirmantes ? hijosConBytes(conjuntoFirmantes.nodo).map((h) => h.bytes) : [],
    };
  } catch (error) {
    throw new ErrorExplicado(
      'El archivo no es una firma CAdES/CMS que pueda leer.',
      'Comprueba que es un archivo .csig o .p7s completo.',
      { cause: error },
    );
  }

  const incluido = firmados.encapContentInfo.eContent?.single;
  const contenido = incluido
    ? new Uint8Array(incluido.buffer)
    : contenidoExterno
      ? contenidoExterno
      : null;

  const firmantes = firmados.signerInfos.map((firmante, i): FirmanteCms => {
    const certificado =
      estructura.certificados.find((der) => {
        try {
          return esCertificadoDelFirmante(der, firmante);
        } catch {
          return false;
        }
      }) ?? null;
    const fecha = atributo(firmante, id_signingTime);
    let fechaDeclarada: string | null = null;
    if (fecha) {
      try {
        fechaDeclarada = AsnConvert.parse(fecha, Time).getTime().toISOString();
      } catch {
        fechaDeclarada = null;
      }
    }
    const signerInfoDer = estructura.firmantes[i];
    const comprobacion = signerInfoDer
      ? comprobarFirmante(
          firmante,
          signerInfoDer,
          certificado,
          contenido,
          firmados.encapContentInfo.eContentType,
        )
      : { firma_valida: null, motivo: 'Estructura de la firma incompleta.' };
    return {
      certificado,
      huella: HUELLAS[firmante.digestAlgorithm.algorithm] ?? null,
      fecha_declarada: fechaDeclarada,
      ...comprobacion,
    };
  });

  return {
    contenido_incluido: Boolean(incluido),
    certificados: estructura.certificados,
    firmantes,
  };
}
