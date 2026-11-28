import { createHash, KeyObject, sign, type webcrypto } from 'node:crypto';
import {
  Attribute,
  CertificateChoices,
  CertificateSet,
  ContentInfo,
  DigestAlgorithmIdentifier,
  DigestAlgorithmIdentifiers,
  EncapsulatedContent,
  EncapsulatedContentInfo,
  IssuerAndSerialNumber,
  id_contentType,
  id_data,
  id_messageDigest,
  id_signedData,
  id_signingTime,
  SignatureAlgorithmIdentifier,
  SignedData,
  SignerIdentifier,
  SignerInfo,
  SignerInfos,
} from '@peculiar/asn1-cms';
import { id_ecdsaWithSHA256 } from '@peculiar/asn1-ecc';
import { id_rsaEncryption, id_sha256 } from '@peculiar/asn1-rsa';
import { AsnConvert, OctetString } from '@peculiar/asn1-schema';
import { Certificate, Time } from '@peculiar/asn1-x509';
import { hijosConBytes, leerNodo } from '../../src/nucleo/der.js';
import { codificarOid } from './certificados.js';

/**
 * Crea una firma CAdES/CMS de prueba (como las de AutoFirma: SHA-256 con
 * atributos firmados), con certificados y claves inventados.
 */
export function crearFirmaCms(
  contenido: Uint8Array,
  certificadoDer: Uint8Array,
  clavePrivada: webcrypto.CryptoKey,
  opciones: { implicita?: boolean; rsa?: boolean } = {},
): Uint8Array {
  const certificado = AsnConvert.parse(certificadoDer, Certificate);
  const huella = createHash('sha256').update(contenido).digest();
  const atributos = [
    new Attribute({
      attrType: id_contentType,
      attrValues: [codificarOid(id_data).buffer as ArrayBuffer],
    }),
    new Attribute({
      attrType: id_messageDigest,
      attrValues: [AsnConvert.serialize(new OctetString(huella))],
    }),
    new Attribute({
      attrType: id_signingTime,
      attrValues: [AsnConvert.serialize(new Time(new Date('2026-11-29T10:00:00Z')))],
    }),
  ];
  const firmante = new SignerInfo({
    version: 1,
    sid: new SignerIdentifier({
      issuerAndSerialNumber: new IssuerAndSerialNumber({
        issuer: certificado.tbsCertificate.issuer,
        serialNumber: certificado.tbsCertificate.serialNumber,
      }),
    }),
    digestAlgorithm: new DigestAlgorithmIdentifier({ algorithm: id_sha256 }),
    signedAttrs: atributos,
    signatureAlgorithm: new SignatureAlgorithmIdentifier({
      algorithm: opciones.rsa ? id_rsaEncryption : id_ecdsaWithSHA256,
    }),
    signature: new OctetString(new Uint8Array([0])),
  });

  // Se firma la codificación de los atributos como SET (etiqueta 0x31).
  const borrador = new Uint8Array(AsnConvert.serialize(firmante));
  const atributosEnBruto = hijosConBytes(leerNodo(borrador).nodo).find(
    (h) => h.nodo.etiqueta === 0xa0,
  );
  if (!atributosEnBruto) throw new Error('Sin atributos firmados.');
  const datos = Uint8Array.from(atributosEnBruto.bytes);
  datos[0] = 0x31;
  firmante.signature = new OctetString(sign('sha256', datos, KeyObject.from(clavePrivada)));

  const firmados = new SignedData({
    version: 1,
    digestAlgorithms: new DigestAlgorithmIdentifiers([
      new DigestAlgorithmIdentifier({ algorithm: id_sha256 }),
    ]),
    encapContentInfo: new EncapsulatedContentInfo({
      eContentType: id_data,
      eContent:
        opciones.implicita === false
          ? undefined
          : new EncapsulatedContent({ single: new OctetString(contenido) }),
    }),
    certificates: new CertificateSet([new CertificateChoices({ certificate: certificado })]),
    signerInfos: new SignerInfos([firmante]),
  });
  return new Uint8Array(
    AsnConvert.serialize(
      new ContentInfo({ contentType: id_signedData, content: AsnConvert.serialize(firmados) }),
    ),
  );
}
