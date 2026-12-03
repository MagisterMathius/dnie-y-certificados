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
import { id_ct_tstInfo, MessageImprint, TSTInfo } from '@peculiar/asn1-tsp';
import { AlgorithmIdentifier, Certificate, Time } from '@peculiar/asn1-x509';
import { ATRIBUTO_CADES } from '../../src/datos/oids.js';
import { hijosConBytes, leerNodo } from '../../src/nucleo/der.js';
import { codificarOid, secuencia, tlv } from './certificados.js';

/**
 * Firmas CAdES/CMS de prueba (como las de AutoFirma: SHA-256 con atributos
 * firmados), sellos de tiempo y contrafirmas, con certificados y claves inventados.
 */

export interface Firmante {
  der: Uint8Array;
  claves: webcrypto.CryptoKeyPair;
  rsa?: boolean;
}

const sha256 = (datos: Uint8Array) => new Uint8Array(createHash('sha256').update(datos).digest());

/** SignerInfo firmado sobre `huellaDe` (el contenido, o el valor de otra firma). */
function crearSignerInfo(
  f: Firmante,
  huellaDe: Uint8Array,
  tipoContenido: string | null,
  extra: Attribute[] = [],
): SignerInfo {
  const certificado = AsnConvert.parse(f.der, Certificate);
  const atributos = [
    ...(tipoContenido
      ? [
          new Attribute({
            attrType: id_contentType,
            attrValues: [codificarOid(tipoContenido).slice().buffer],
          }),
        ]
      : []),
    new Attribute({
      attrType: id_messageDigest,
      attrValues: [AsnConvert.serialize(new OctetString(sha256(huellaDe)))],
    }),
    new Attribute({
      attrType: id_signingTime,
      attrValues: [AsnConvert.serialize(new Time(new Date('2026-11-29T10:00:00Z')))],
    }),
    ...extra,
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
      algorithm: f.rsa ? id_rsaEncryption : id_ecdsaWithSHA256,
    }),
    signature: new OctetString(new Uint8Array([0])),
  });
  // Se firma la codificación de los atributos como SET (etiqueta 0x31).
  const borrador = new Uint8Array(AsnConvert.serialize(firmante));
  const enBruto = hijosConBytes(leerNodo(borrador).nodo).find((h) => h.nodo.etiqueta === 0xa0);
  if (!enBruto) throw new Error('Sin atributos firmados.');
  const datos = Uint8Array.from(enBruto.bytes);
  datos[0] = 0x31;
  firmante.signature = new OctetString(sign('sha256', datos, KeyObject.from(f.claves.privateKey)));
  return firmante;
}

function envolver(
  tipoContenido: string,
  contenido: Uint8Array | null,
  certificados: Uint8Array[],
  firmantes: SignerInfo[],
): Uint8Array {
  const firmados = new SignedData({
    version: 1,
    digestAlgorithms: new DigestAlgorithmIdentifiers([
      new DigestAlgorithmIdentifier({ algorithm: id_sha256 }),
    ]),
    encapContentInfo: new EncapsulatedContentInfo({
      eContentType: tipoContenido,
      eContent: contenido
        ? new EncapsulatedContent({ single: new OctetString(contenido) })
        : undefined,
    }),
    certificates: new CertificateSet(
      certificados.map(
        (c) => new CertificateChoices({ certificate: AsnConvert.parse(c, Certificate) }),
      ),
    ),
    signerInfos: new SignerInfos(firmantes),
  });
  return new Uint8Array(
    AsnConvert.serialize(
      new ContentInfo({ contentType: id_signedData, content: AsnConvert.serialize(firmados) }),
    ),
  );
}

/** Sello de tiempo RFC 3161 de una autoridad de prueba sobre `datos`. */
export function crearSelloTiempo(datos: Uint8Array, autoridad: Firmante, fecha: Date): Uint8Array {
  const info = new TSTInfo({
    version: 1,
    policy: '1.2.3.4',
    messageImprint: new MessageImprint({
      hashAlgorithm: new AlgorithmIdentifier({ algorithm: id_sha256 }),
      hashedMessage: new OctetString(sha256(datos)),
    }),
    serialNumber: new Uint8Array([7]).buffer,
    genTime: fecha,
  });
  const contenido = new Uint8Array(AsnConvert.serialize(info));
  return envolver(
    id_ct_tstInfo,
    contenido,
    [autoridad.der],
    [crearSignerInfo(autoridad, contenido, id_ct_tstInfo)],
  );
}

export function crearFirmaCms(
  contenido: Uint8Array,
  certificadoDer: Uint8Array,
  clavePrivada: webcrypto.CryptoKey,
  opciones: {
    implicita?: boolean;
    rsa?: boolean;
    /** Autoridad que sella la firma. */
    sello?: { autoridad: Firmante; fecha: Date };
    /** Quien contrafirma. */
    contrafirma?: Firmante;
    /** Añade el atributo «certificado firmado v2» con la huella de este certificado. */
    certificadoFirmado?: Uint8Array;
    /** Añade el atributo de política de firma con este identificador (OID). */
    politica?: string;
  } = {},
): Uint8Array {
  const f: Firmante = {
    der: certificadoDer,
    claves: { privateKey: clavePrivada } as webcrypto.CryptoKeyPair,
    rsa: opciones.rsa,
  };
  const extra: Attribute[] = [];
  if (opciones.certificadoFirmado)
    extra.push(
      new Attribute({
        attrType: ATRIBUTO_CADES.certificadoFirmadoV2,
        attrValues: [
          secuencia(secuencia(secuencia(tlv(0x04, sha256(opciones.certificadoFirmado))))).slice()
            .buffer,
        ],
      }),
    );
  if (opciones.politica)
    extra.push(
      new Attribute({
        attrType: ATRIBUTO_CADES.politica,
        attrValues: [secuencia(codificarOid(opciones.politica)).slice().buffer],
      }),
    );
  const firmante = crearSignerInfo(f, contenido, id_data, extra);
  const valor = new Uint8Array(firmante.signature.buffer);
  const sinFirmar: Attribute[] = [];
  if (opciones.sello) {
    const sello = crearSelloTiempo(valor, opciones.sello.autoridad, opciones.sello.fecha);
    sinFirmar.push(
      new Attribute({ attrType: ATRIBUTO_CADES.selloTiempo, attrValues: [sello.slice().buffer] }),
    );
  }
  if (opciones.contrafirma) {
    const contra = crearSignerInfo(opciones.contrafirma, valor, null);
    sinFirmar.push(
      new Attribute({
        attrType: ATRIBUTO_CADES.contrafirma,
        attrValues: [AsnConvert.serialize(contra)],
      }),
    );
  }
  if (sinFirmar.length > 0) firmante.unsignedAttrs = sinFirmar;
  const certificados = [
    certificadoDer,
    ...(opciones.contrafirma ? [opciones.contrafirma.der] : []),
  ];
  return envolver(id_data, opciones.implicita === false ? null : contenido, certificados, [
    firmante,
  ]);
}

/**
 * PDF mínimo con una firma PAdES. `firmar` recibe los bytes cubiertos por el
 * /ByteRange y devuelve la firma CMS separada.
 */
export function crearPdfFirmado(
  firmar: (cubierto: Uint8Array) => Uint8Array,
  razon = 'Prueba de firma',
): Uint8Array {
  const hueco = 16_000;
  const marcador = '0000000000';
  const cabecera = `%PDF-1.7\n1 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /Reason (${razon}) /M (D:20261129100000Z) /ByteRange [0 ${marcador} ${marcador} ${marcador}] /Contents <`;
  const pie = '> >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n';
  const b = cabecera.length - 1;
  const c = b + hueco + 2;
  const total = cabecera.length + hueco + pie.length;
  const d = total - c;
  const conRango = cabecera.replace(
    `[0 ${marcador} ${marcador} ${marcador}]`,
    `[0 ${String(b).padStart(10, '0')} ${String(c).padStart(10, '0')} ${String(d).padStart(10, '0')}]`,
  );
  const antes = Buffer.from(conRango, 'latin1');
  const despues = Buffer.from(pie, 'latin1');
  // Lo cubierto es [0, b) y [c, final): quedan fuera «<», la firma en hexadecimal y «>».
  const cubierto = new Uint8Array(Buffer.concat([antes.subarray(0, b), despues.subarray(1)]));
  const firma = Buffer.from(firmar(cubierto)).toString('hex').toUpperCase().padEnd(hueco, '0');
  return new Uint8Array(Buffer.concat([antes, Buffer.from(firma, 'latin1'), despues]));
}
