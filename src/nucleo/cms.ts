import { X509Certificate as CertificadoNode, createHash, verify } from 'node:crypto';
import {
  ContentInfo,
  id_contentType,
  id_data,
  id_messageDigest,
  id_signedData,
  id_signingTime,
  SignedData,
  SignerInfo,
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
import { id_ct_tstInfo, TSTInfo } from '@peculiar/asn1-tsp';
import {
  Certificate,
  id_ce_subjectKeyIdentifier,
  SubjectKeyIdentifier,
  Time,
} from '@peculiar/asn1-x509';
import { ATRIBUTO_CADES } from '../datos/oids.js';
import { hijos, hijosConBytes, leerNodo, oidATexto } from './der.js';
import { ErrorExplicado } from './errores.js';

/**
 * Lectura y comprobación de firmas CAdES/CMS (.csig, .p7s, y las de dentro de los PDF):
 * quién firmó, cuándo dice que firmó, si la firma cuadra con el contenido, sus
 * contrafirmas y su sello de tiempo.
 *
 * No comprueba la confianza en el certificado ni su revocación: eso lo hacen
 * `verificacion/confianza.ts` y `revocacion.ts`. Los OID de algoritmos salen de las
 * bibliotecas ASN.1 (@peculiar); los de CAdES, de las RFC (ver datos/oids.ts).
 */

/** Huellas admitidas: OID → nombre en node:crypto. */
export const HUELLAS: Record<string, string> = {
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

export type EstadoIntegridad = 'intacto' | 'modificado' | 'desconocido';

/** Sello de tiempo (RFC 3161) leído y comprobado. */
export interface SelloCms {
  /** Fecha y hora que certifica la autoridad de sellado (ISO 8601). */
  fecha: string | null;
  /** Certificado de la autoridad de sellado, si viene dentro. */
  certificado: Uint8Array | null;
  /** La firma de la autoridad sobre el sello es correcta. */
  firma_valida: boolean | null;
  /** El sello corresponde de verdad a lo que dice sellar. */
  huella_coincide: boolean | null;
  motivo: string | null;
}

export interface FirmanteCms {
  /** Certificado del firmante en DER, si viene dentro de la firma. */
  certificado: Uint8Array | null;
  /** Huella usada («sha256»…), o `null` si no se reconoce. */
  huella: string | null;
  /** Fecha que declara la firma (atributo «signingTime»), en ISO 8601. No es un sello de tiempo. */
  fecha_declarada: string | null;
  /** `true` si la firma cuadra con el contenido; `null` si no se ha podido comprobar. */
  firma_valida: boolean | null;
  /** Si el contenido firmado sigue igual. */
  integridad: EstadoIntegridad;
  /** Explicación cuando no es válida o no se ha podido comprobar. */
  motivo: string | null;
  /** Política de firma declarada (OID), por ejemplo la de la Administración. */
  politica: string | null;
  /** El atributo «certificado firmado» coincide con el certificado (`null` si no lo lleva). */
  certificado_firmado: boolean | null;
  /** Sello de tiempo de la firma, si lo lleva. */
  sello: SelloCms | null;
  /** Firmas hechas sobre esta (contrafirmas). */
  contrafirmas: FirmanteCms[];
}

export interface FirmaCms {
  /** La firma lleva el documento dentro (implícita). */
  contenido_incluido: boolean;
  /** Tipo de contenido firmado (OID). */
  tipo_contenido: string;
  /** Contenido firmado, si va dentro. */
  contenido: Uint8Array | null;
  /** Certificados que trae la firma, en DER. */
  certificados: Uint8Array[];
  /** Firmantes al mismo nivel (el primero firma; los demás, cofirman). */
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

function atributosSinFirmar(firmante: SignerInfo, tipo: string): ArrayBuffer[] {
  return (firmante.unsignedAttrs ?? [])
    .filter((a) => a.attrType === tipo)
    .flatMap((a) => a.attrValues);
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
): Pick<FirmanteCms, 'firma_valida' | 'motivo' | 'integridad'> {
  const huella = HUELLAS[firmante.digestAlgorithm.algorithm];
  if (!huella) {
    return {
      firma_valida: null,
      integridad: 'desconocido',
      motivo: 'Usa un algoritmo de huella que no reconozco.',
    };
  }
  if (!contenido) {
    return {
      firma_valida: null,
      integridad: 'desconocido',
      motivo: 'La firma no lleva el documento dentro y no tengo el original para comprobarla.',
    };
  }

  let datosFirmados: Uint8Array = contenido;
  let integridad: EstadoIntegridad = 'desconocido';
  if (firmante.signedAttrs) {
    const resumen = atributo(firmante, id_messageDigest);
    if (!resumen) {
      return {
        firma_valida: false,
        integridad: 'desconocido',
        motivo: 'Falta la huella del documento dentro de la firma.',
      };
    }
    const esperado = AsnConvert.parse(resumen, OctetString).buffer;
    const calculado = createHash(huella).update(contenido).digest();
    if (!iguales(esperado, calculado)) {
      return {
        firma_valida: false,
        integridad: 'modificado',
        motivo: 'El documento no coincide con el que se firmó: se ha modificado después de firmar.',
      };
    }
    integridad = 'intacto';
    const tipo = atributo(firmante, id_contentType);
    if (tipo) {
      const oid = leerNodo(new Uint8Array(tipo)).nodo;
      if (oid.etiqueta !== 0x06) {
        return {
          firma_valida: false,
          integridad,
          motivo: 'El tipo de contenido firmado no es válido.',
        };
      }
    }
    const bruto = atributosFirmadosEnBruto(signerInfoDer);
    if (!bruto)
      return { firma_valida: false, integridad, motivo: 'No encuentro los atributos firmados.' };
    datosFirmados = bruto;
  } else if (tipoContenido !== id_data && tipoContenido !== '') {
    return { firma_valida: null, integridad, motivo: 'Tipo de contenido firmado no admitido.' };
  }

  if (!certificado) {
    return {
      firma_valida: null,
      integridad,
      motivo: 'La firma no incluye el certificado del firmante, así que no puedo comprobarla.',
    };
  }
  const algoritmo = firmante.signatureAlgorithm.algorithm;
  const huellaFirma =
    algoritmo === id_rsaEncryption || algoritmo === id_ecPublicKey
      ? huella
      : FIRMA_CON_HUELLA[algoritmo];
  if (!huellaFirma) {
    return {
      firma_valida: null,
      integridad,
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
    if (correcta) {
      return {
        firma_valida: true,
        integridad: firmante.signedAttrs ? integridad : 'intacto',
        motivo: null,
      };
    }
    return {
      firma_valida: false,
      integridad: firmante.signedAttrs ? integridad : 'desconocido',
      motivo: 'La firma no corresponde al certificado del firmante.',
    };
  } catch {
    return {
      firma_valida: null,
      integridad,
      motivo: 'No he podido usar la clave pública del firmante.',
    };
  }
}

/** Fecha del atributo «signingTime», si lo lleva. */
function fechaDeclarada(firmante: SignerInfo): string | null {
  const fecha = atributo(firmante, id_signingTime);
  if (!fecha) return null;
  try {
    return AsnConvert.parse(fecha, Time).getTime().toISOString();
  } catch {
    return null;
  }
}

/** OID de la política de firma (SignaturePolicyId.sigPolicyId), si la declara. */
function politicaDeFirma(firmante: SignerInfo): string | null {
  const valor = atributo(firmante, ATRIBUTO_CADES.politica);
  if (!valor) return null;
  try {
    const nodo = leerNodo(new Uint8Array(valor)).nodo;
    if (nodo.etiqueta !== 0x30) return null;
    const oid = hijos(nodo)[0];
    return oid?.etiqueta === 0x06 ? oidATexto(oid.contenido) : null;
  } catch {
    return null;
  }
}

/**
 * Comprueba los atributos «certificado firmado» (v2, SHA-256 por defecto; v1, SHA-1):
 * la huella que firmó el firmante debe ser la del certificado que trae la firma.
 */
function comprobarCertificadoFirmado(
  firmante: SignerInfo,
  certificado: Uint8Array | null,
): boolean | null {
  if (!certificado) return null;
  for (const [oid, porDefecto] of [
    [ATRIBUTO_CADES.certificadoFirmadoV2, 'sha256'],
    [ATRIBUTO_CADES.certificadoFirmado, 'sha1'],
  ] as const) {
    const valor = atributo(firmante, oid);
    if (!valor) continue;
    try {
      const lista = hijos(leerNodo(new Uint8Array(valor)).nodo)[0];
      const primero = lista ? hijos(lista)[0] : undefined;
      if (!primero) return false;
      let huella: string = porDefecto;
      const partes = hijos(primero);
      const algoritmo = partes[0]?.etiqueta === 0x30 ? hijos(partes[0])[0] : undefined;
      if (algoritmo?.etiqueta === 0x06) huella = HUELLAS[oidATexto(algoritmo.contenido)] ?? '';
      const esperado = partes.find((p) => p.etiqueta === 0x04)?.contenido;
      if (!huella || !esperado) return false;
      return iguales(esperado, createHash(huella).update(certificado).digest());
    } catch {
      return false;
    }
  }
  return null;
}

/**
 * Lee y comprueba un sello de tiempo RFC 3161 (TimeStampToken) que dice sellar
 * `datosSellados`: comprueba la firma de la autoridad y que la huella sellada
 * corresponde a esos datos.
 */
export function leerSelloTiempo(token: Uint8Array, datosSellados: Uint8Array | null): SelloCms {
  try {
    const firma = leerFirmaCms(token, undefined, true);
    const autoridad = firma.firmantes[0];
    if (firma.tipo_contenido !== id_ct_tstInfo || !firma.contenido || !autoridad) {
      return {
        fecha: null,
        certificado: null,
        firma_valida: null,
        huella_coincide: null,
        motivo: 'El sello de tiempo no tiene el formato esperado.',
      };
    }
    const info = AsnConvert.parse(firma.contenido, TSTInfo);
    const huella = HUELLAS[info.messageImprint.hashAlgorithm.algorithm];
    let coincide: boolean | null = null;
    if (huella && datosSellados) {
      coincide = iguales(
        info.messageImprint.hashedMessage.buffer,
        createHash(huella).update(datosSellados).digest(),
      );
    }
    const motivo =
      autoridad.firma_valida === false
        ? 'La firma de la autoridad de sellado no es correcta.'
        : coincide === false
          ? 'El sello no corresponde a esta firma.'
          : (autoridad.motivo ?? null);
    return {
      fecha: info.genTime.toISOString(),
      certificado: autoridad.certificado,
      firma_valida: autoridad.firma_valida,
      huella_coincide: coincide,
      motivo,
    };
  } catch {
    return {
      fecha: null,
      certificado: null,
      firma_valida: null,
      huella_coincide: null,
      motivo: 'No he podido leer el sello de tiempo.',
    };
  }
}

function procesarFirmante(
  firmante: SignerInfo,
  signerInfoDer: Uint8Array | undefined,
  certificados: Uint8Array[],
  contenido: Uint8Array | null,
  tipoContenido: string,
  esSello: boolean,
  profundidad: number,
): FirmanteCms {
  const certificado =
    certificados.find((der) => {
      try {
        return esCertificadoDelFirmante(der, firmante);
      } catch {
        return false;
      }
    }) ?? null;
  const comprobacion = signerInfoDer
    ? comprobarFirmante(firmante, signerInfoDer, certificado, contenido, tipoContenido)
    : {
        firma_valida: null,
        integridad: 'desconocido' as const,
        motivo: 'Estructura de la firma incompleta.',
      };
  const valorFirma = new Uint8Array(firmante.signature.buffer);

  // Los sellos de tiempo no se miran por dentro más allá de su propia firma.
  const sellos = esSello ? [] : atributosSinFirmar(firmante, ATRIBUTO_CADES.selloTiempo);
  const contrafirmas =
    esSello || profundidad > 5
      ? []
      : atributosSinFirmar(firmante, ATRIBUTO_CADES.contrafirma).map((valor) => {
          const der = new Uint8Array(valor);
          try {
            const contrafirma = AsnConvert.parse(der, SignerInfo);
            // La contrafirma firma el valor de la firma a la que acompaña (RFC 5652, 11.4).
            return procesarFirmante(
              contrafirma,
              der,
              certificados,
              valorFirma,
              '',
              false,
              profundidad + 1,
            );
          } catch {
            return {
              certificado: null,
              huella: null,
              fecha_declarada: null,
              firma_valida: null,
              integridad: 'desconocido' as const,
              motivo: 'No he podido leer una contrafirma.',
              politica: null,
              certificado_firmado: null,
              sello: null,
              contrafirmas: [],
            };
          }
        });

  return {
    certificado,
    huella: HUELLAS[firmante.digestAlgorithm.algorithm] ?? null,
    fecha_declarada: fechaDeclarada(firmante),
    ...comprobacion,
    politica: politicaDeFirma(firmante),
    certificado_firmado: comprobarCertificadoFirmado(firmante, certificado),
    // El sello de la firma sella el valor de la firma (RFC 3161, apéndice A).
    sello: sellos[0] ? leerSelloTiempo(new Uint8Array(sellos[0]), valorFirma) : null,
    contrafirmas,
  };
}

/**
 * Lee una firma CMS (CAdES). Si la firma no lleva el documento dentro, se puede
 * pasar el original en `contenidoExterno` para comprobarla.
 */
export function leerFirmaCms(
  datos: Uint8Array,
  contenidoExterno?: Uint8Array,
  esSello = false,
): FirmaCms {
  let firmados: SignedData;
  let estructura: { certificados: Uint8Array[]; firmantes: Uint8Array[] };
  try {
    const bytes = primeraEstructura(datos);
    const info = AsnConvert.parse(bytes, ContentInfo);
    if (info.contentType !== id_signedData) throw new Error('No es SignedData.');
    firmados = AsnConvert.parse(info.content, SignedData);
    // Bytes originales de certificados y firmantes (sin volver a codificar).
    const raiz = leerNodo(bytes).nodo;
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
  const tipoContenido = firmados.encapContentInfo.eContentType;

  const firmantes = firmados.signerInfos.map((firmante, i) =>
    procesarFirmante(
      firmante,
      estructura.firmantes[i],
      estructura.certificados,
      contenido,
      tipoContenido,
      esSello,
      0,
    ),
  );

  return {
    contenido_incluido: Boolean(incluido),
    tipo_contenido: tipoContenido,
    contenido: incluido ? new Uint8Array(incluido.buffer) : null,
    certificados: estructura.certificados,
    firmantes,
  };
}

/**
 * Bytes exactos de la primera estructura DER: en los PDF, el hueco de la firma
 * se rellena con ceros detrás de la estructura.
 */
function primeraEstructura(datos: Uint8Array): Uint8Array {
  const { siguiente } = leerNodo(datos);
  return datos.subarray(0, siguiente);
}
