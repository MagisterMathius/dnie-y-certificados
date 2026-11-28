import { webcrypto } from 'node:crypto';
import * as x509 from '@peculiar/x509';

/**
 * Genera certificados de prueba con datos inventados.
 * Norma del proyecto: nunca se usan certificados ni datos reales en las pruebas.
 */

x509.cryptoProvider.set(webcrypto as unknown as Parameters<typeof x509.cryptoProvider.set>[0]);

const algoritmo = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;
/** Como las claves del DNIe: RSA con SHA-256. */
const algoritmoRsa = {
  name: 'RSASSA-PKCS1-v1_5',
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: 'SHA-256',
} as const;

export type NombrePrueba = Record<string, string>;

export interface OpcionesCertificado {
  titular: NombrePrueba;
  emisor?: NombrePrueba;
  politicas?: string[];
  usos?: x509.KeyUsageFlags;
  autoridad?: boolean;
  qc?: { declaraciones: string[]; tipos?: string[] };
  ocsp?: string[];
  crl?: string[];
  desde?: Date;
  hasta?: Date;
  /** Claves RSA (como el DNIe) en lugar de ECDSA. */
  rsa?: boolean;
}

function aNombreJson(nombre: NombrePrueba): x509.JsonName {
  return Object.entries(nombre).map(([clave, valor]) => ({ [clave]: [valor] }));
}

/** Codifica un OID en DER (solo para las pruebas). */
export function codificarOid(oid: string): Uint8Array {
  const partes = oid.split('.').map(Number);
  const [a = 0, b = 0, ...resto] = partes;
  const bytes = [a * 40 + b];
  for (const valor of resto) {
    const trozo: number[] = [];
    let v = valor;
    do {
      trozo.unshift(v & 0x7f);
      v = Math.floor(v / 128);
    } while (v > 0);
    for (let i = 0; i < trozo.length - 1; i++) trozo[i] = (trozo[i] ?? 0) | 0x80;
    bytes.push(...trozo);
  }
  return tlv(0x06, Uint8Array.from(bytes));
}

export function tlv(etiqueta: number, contenido: Uint8Array): Uint8Array {
  const longitud = contenido.length < 0x80 ? [contenido.length] : [0x81, contenido.length];
  return Uint8Array.from([etiqueta, ...longitud, ...contenido]);
}

export function secuencia(...elementos: Uint8Array[]): Uint8Array {
  return tlv(0x30, Uint8Array.from(elementos.flatMap((e) => [...e])));
}

export function codificarQcStatements(declaraciones: string[], tipos: string[] = []): Uint8Array {
  const elementos = declaraciones.map((oid) =>
    oid === '0.4.0.1862.1.6'
      ? secuencia(codificarOid(oid), secuencia(...tipos.map(codificarOid)))
      : secuencia(codificarOid(oid)),
  );
  return secuencia(...elementos);
}

export async function crearCertificado(opciones: OpcionesCertificado): Promise<Uint8Array> {
  return (await crearCertificadoConClaves(opciones)).der;
}

/** Igual que «crearCertificado», pero devuelve también las claves (autofirmado). */
export async function crearCertificadoConClaves(
  opciones: OpcionesCertificado,
): Promise<{ der: Uint8Array; claves: webcrypto.CryptoKeyPair }> {
  const elegido = opciones.rsa ? algoritmoRsa : algoritmo;
  const claves = (await webcrypto.subtle.generateKey(elegido, true, [
    'sign',
    'verify',
  ])) as webcrypto.CryptoKeyPair;
  const extensiones: x509.Extension[] = [];
  if (opciones.usos !== undefined) {
    extensiones.push(new x509.KeyUsagesExtension(opciones.usos, true));
  }
  if (opciones.autoridad) {
    extensiones.push(new x509.BasicConstraintsExtension(true, undefined, true));
  }
  if (opciones.politicas?.length) {
    extensiones.push(new x509.CertificatePolicyExtension(opciones.politicas));
  }
  if (opciones.qc) {
    extensiones.push(
      new x509.Extension(
        '1.3.6.1.5.5.7.1.3',
        false,
        codificarQcStatements(opciones.qc.declaraciones, opciones.qc.tipos),
      ),
    );
  }
  if (opciones.ocsp?.length) {
    extensiones.push(new x509.AuthorityInfoAccessExtension({ ocsp: opciones.ocsp }));
  }
  if (opciones.crl?.length) {
    extensiones.push(new x509.CRLDistributionPointsExtension(opciones.crl));
  }

  const certificado = await x509.X509CertificateGenerator.create({
    serialNumber: '01a2b3c4d5e6f7',
    subject: new x509.Name(aNombreJson(opciones.titular)),
    issuer: new x509.Name(aNombreJson(opciones.emisor ?? opciones.titular)),
    notBefore: opciones.desde ?? new Date('2025-01-01T00:00:00Z'),
    notAfter: opciones.hasta ?? new Date('2029-01-01T00:00:00Z'),
    signingAlgorithm: elegido,
    publicKey: claves.publicKey,
    signingKey: claves.privateKey,
    extensions: extensiones,
  });
  return { der: new Uint8Array(certificado.rawData), claves };
}
