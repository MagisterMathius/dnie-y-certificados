import { leerFirmaCms } from '../cms.js';
import { ErrorExplicado } from '../errores.js';
import { esOdf, esOffice, verificarOdf, verificarOffice } from './ofimatica.js';
import { esPdf, verificarPdf } from './pdf.js';
import { type DocumentoVerificado, firmasDeCms } from './tipos.js';
import { esXml, verificarXml } from './xml.js';
import { esZip, Zip } from './zip.js';

/** Tamaño máximo de un documento a verificar (los justificantes suelen ocupar mucho menos). */
export const TAMANO_MAXIMO_DOCUMENTO = 50 * 1024 * 1024;

/** Si es PEM («-----BEGIN PKCS7-----»), lo pasa a DER. */
export function derDeCms(datos: Uint8Array): Uint8Array | null {
  if (datos[0] === 0x30) return datos;
  const texto = Buffer.from(datos.subarray(0, Math.min(datos.length, 64))).toString('latin1');
  if (!/-----BEGIN (PKCS7|CMS)-----/.test(texto)) return null;
  const pem = Buffer.from(datos).toString('latin1');
  const base64 = pem.replace(/-----(BEGIN|END) [A-Z0-9 ]+-----/g, '').replace(/\s+/g, '');
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

/**
 * Verifica todas las firmas de un documento: PDF, CAdES (.csig/.p7s), XML firmado
 * (XAdES, factura electrónica), Office y ODF. No usa la red: la revocación y la
 * lista de confianza se comprueban aparte.
 *
 * `original`: el documento firmado, para las firmas que no lo llevan dentro.
 */
export async function verificarDocumento(
  datos: Uint8Array,
  original?: Uint8Array,
): Promise<DocumentoVerificado> {
  if (datos.length > TAMANO_MAXIMO_DOCUMENTO) {
    throw new ErrorExplicado(
      'El documento es demasiado grande para verificarlo aquí (más de 50 MB).',
      'Puedes verificarlo en el servicio oficial VALIDe: https://valide.redsara.es/valide/',
    );
  }
  // Antes que el PDF: una firma CAdES de un PDF lleva «%PDF-» en sus primeros bytes.
  const der = derDeCms(datos);
  if (der) {
    const cms = leerFirmaCms(der, original);
    const avisos: string[] = [];
    if (!cms.contenido_incluido && !original) {
      avisos.push(
        'Esta firma no lleva el documento dentro. Para comprobar que no ha cambiado, indica también el documento original.',
      );
    }
    return {
      tipo: 'firma CAdES',
      firmas: firmasDeCms(cms.firmantes, 'CAdES', false, 1, cms.certificados),
      contenido_incluido: cms.contenido_incluido,
      avisos,
    };
  }
  if (esPdf(datos)) {
    const r = verificarPdf(datos);
    return {
      tipo: 'PDF',
      firmas: r.firmas,
      contenido_incluido: true,
      avisos: r.firmas.length === 0 ? ['El PDF no tiene firmas.', ...r.avisos] : r.avisos,
    };
  }
  if (esZip(datos)) {
    const zip = new Zip(datos);
    if (esOdf(zip)) {
      const r = await verificarOdf(zip);
      return {
        tipo: 'documento ODF',
        firmas: r.firmas,
        contenido_incluido: true,
        avisos: r.avisos,
      };
    }
    if (esOffice(zip)) {
      const r = await verificarOffice(zip);
      return {
        tipo: 'documento de Office',
        firmas: r.firmas,
        contenido_incluido: true,
        avisos: r.avisos,
      };
    }
  }
  if (esXml(datos)) {
    const r = await verificarXml(datos, () => original ?? null);
    return {
      tipo: r.es_factura ? 'factura electrónica' : 'XML firmado',
      firmas: r.firmas,
      contenido_incluido: r.contenido_incluido,
      avisos: r.avisos,
    };
  }
  throw new ErrorExplicado(
    'No reconozco el formato de este archivo como un documento firmado.',
    'Formatos admitidos: PDF, firmas CAdES (.csig, .p7s), XML firmado (.xsig, .xml, facturas electrónicas), Office (.docx, .xlsx, .pptx) y ODF (.odt, .ods, .odp).',
  );
}
