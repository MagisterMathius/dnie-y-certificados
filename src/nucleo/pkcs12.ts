import { type ContentInfo, id_data, id_encryptedData } from '@peculiar/asn1-cms';
import { AuthenticatedSafe, CertBag, id_certBag, PFX, SafeContents } from '@peculiar/asn1-pfx';
import { AsnConvert, OctetString } from '@peculiar/asn1-schema';

/**
 * Lectura de archivos .pfx/.p12 **sin contraseña**.
 *
 * Nunca se pide ni se prueba ninguna contraseña. Solo se leen los certificados que
 * el archivo guarda sin cifrar; la mayoría de programas (Windows, OpenSSL 3) cifran
 * también los certificados, y entonces solo se sabe que el archivo existe.
 */

export interface ContenidoPkcs12 {
  /** El archivo tiene estructura PKCS#12 válida. */
  valido: boolean;
  /** Certificados (DER) que se han podido leer sin contraseña. */
  certificados: Uint8Array[];
  /** Hay partes cifradas que solo se pueden ver con la contraseña. */
  partes_cifradas: number;
}

/** Desenvuelve un OCTET STRING si lo es; si no, devuelve los bytes tal cual. */
function desenvolver(datos: ArrayBuffer): ArrayBuffer {
  try {
    const octetos = AsnConvert.parse(datos, OctetString);
    return octetos.buffer;
  } catch {
    return datos;
  }
}

export function leerPkcs12(datos: Uint8Array): ContenidoPkcs12 {
  const resultado: ContenidoPkcs12 = { valido: false, certificados: [], partes_cifradas: 0 };
  let pfx: PFX;
  try {
    pfx = AsnConvert.parse(datos, PFX);
  } catch {
    return resultado;
  }
  if (pfx.authSafe.contentType !== id_data) return resultado;

  let seguro: AuthenticatedSafe;
  try {
    seguro = AsnConvert.parse(desenvolver(pfx.authSafe.content), AuthenticatedSafe);
  } catch {
    return resultado;
  }
  resultado.valido = true;

  for (const parte of seguro as unknown as ContentInfo[]) {
    if (parte.contentType === id_encryptedData) {
      resultado.partes_cifradas++;
      continue;
    }
    if (parte.contentType !== id_data) continue;
    try {
      const bolsas = AsnConvert.parse(desenvolver(parte.content), SafeContents);
      for (const bolsa of bolsas) {
        if (bolsa.bagId !== id_certBag) continue;
        const certificado = AsnConvert.parse(bolsa.bagValue, CertBag);
        resultado.certificados.push(new Uint8Array(desenvolver(certificado.certValue)));
      }
    } catch {
      // Una bolsa que no se entiende no impide leer las demás.
    }
  }
  return resultado;
}
