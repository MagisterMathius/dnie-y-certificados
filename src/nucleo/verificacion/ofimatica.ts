import { createHash } from 'node:crypto';
import * as xadesjs from 'xadesjs';
import type { FirmaVerificada } from './tipos.js';
import { canonicalizar, HUELLA_XML, preparar, textoXml, verificarXml } from './xml.js';
import type { Zip } from './zip.js';

/**
 * Firmas de documentos de Office (OOXML: .docx, .xlsx, .pptx) y ODF (.odt, .ods, .odp).
 *
 * - ODF: las firmas del documento están en «META-INF/documentsignatures.xml» y sus
 *   referencias apuntan a los archivos del paquete por su nombre (ODF 1.2, parte 3, cap. 5).
 * - Office: cada firma está en «_xmlsignatures/sigN.xml». La firma cubre un «Manifest»
 *   con la huella de cada parte del paquete (ECMA-376, parte 2, «Digital Signatures»).
 *   Las partes de relaciones usan una transformación propia de Office que no se
 *   comprueba aquí: se dice cuántas quedan sin comprobar.
 */

const NS_DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const TRANSFORMACION_RELACIONES =
  'http://schemas.openxmlformats.org/package/2006/RelationshipTransform';

export function esOdf(zip: Zip): boolean {
  const tipo = zip.leer('mimetype');
  return tipo
    ? Buffer.from(tipo).toString('utf8').startsWith('application/vnd.oasis.opendocument')
    : false;
}

export function esOffice(zip: Zip): boolean {
  return zip.tiene('[Content_Types].xml');
}

function resolverDe(zip: Zip) {
  return (uri: string) => {
    try {
      return zip.leer(uri);
    } catch {
      return null;
    }
  };
}

function renumerar(firmas: FirmaVerificada[], desde: number): FirmaVerificada[] {
  return firmas.map((f) => ({
    ...f,
    numero: f.numero + desde,
    firma_de: f.firma_de === null ? null : f.firma_de + desde,
    tipo: f.tipo === 'firma' && desde > 0 ? 'cofirma' : f.tipo,
  }));
}

export async function verificarOdf(
  zip: Zip,
): Promise<{ firmas: FirmaVerificada[]; avisos: string[] }> {
  const xml = zip.leer('META-INF/documentsignatures.xml');
  if (!xml) return { firmas: [], avisos: ['El documento no tiene firmas.'] };
  const r = await verificarXml(xml, resolverDe(zip));
  const avisos = [...r.avisos];
  if (zip.tiene('META-INF/macrosignatures.xml')) {
    avisos.push('El documento también tiene macros firmadas; esa firma no se comprueba aquí.');
  }
  return { firmas: r.firmas, avisos };
}

/** Comprueba las huellas del «Manifest» de una firma de Office. */
function comprobarManifiesto(
  firmaXml: Uint8Array,
  zip: Zip,
): { cambiadas: string[]; sinComprobar: number; comprobadas: number } {
  preparar();
  const documento = xadesjs.Parse(textoXml(firmaXml));
  const cambiadas: string[] = [];
  let sinComprobar = 0;
  let comprobadas = 0;
  const manifiestos = Array.from(documento.getElementsByTagNameNS(NS_DSIG, 'Manifest'));
  for (const manifiesto of manifiestos) {
    for (const ref of Array.from(manifiesto.getElementsByTagNameNS(NS_DSIG, 'Reference'))) {
      const uri = ref.getAttribute('URI') ?? '';
      const parte = decodeURIComponent(uri.replace(/^\//, '').split('?')[0] ?? '');
      const transformaciones = Array.from(ref.getElementsByTagNameNS(NS_DSIG, 'Transform')).map(
        (t) => t.getAttribute('Algorithm') ?? '',
      );
      const algoritmo =
        HUELLA_XML[
          ref.getElementsByTagNameNS(NS_DSIG, 'DigestMethod')[0]?.getAttribute('Algorithm') ?? ''
        ];
      const esperado =
        ref.getElementsByTagNameNS(NS_DSIG, 'DigestValue')[0]?.textContent?.replace(/\s+/g, '') ??
        '';
      const contenido = zip.leer(parte);
      if (!algoritmo || !contenido || transformaciones.includes(TRANSFORMACION_RELACIONES)) {
        sinComprobar++;
        continue;
      }
      let bytes: Uint8Array = contenido;
      const c14n = transformaciones.find((t) => t.includes('c14n'));
      if (c14n) {
        const parteXml = xadesjs.Parse(textoXml(contenido)).documentElement;
        if (!parteXml) {
          sinComprobar++;
          continue;
        }
        bytes = new Uint8Array(Buffer.from(canonicalizar(parteXml, c14n), 'utf8'));
      }
      comprobadas++;
      if (createHash(algoritmo).update(bytes).digest('base64') !== esperado) cambiadas.push(parte);
    }
  }
  return { cambiadas, sinComprobar, comprobadas };
}

export async function verificarOffice(
  zip: Zip,
): Promise<{ firmas: FirmaVerificada[]; avisos: string[] }> {
  const partes = [...zip.entradas.keys()]
    .filter((n) => /^_xmlsignatures\/[^/]+\.xml$/i.test(n))
    .sort();
  if (partes.length === 0) return { firmas: [], avisos: ['El documento no tiene firmas.'] };
  const firmas: FirmaVerificada[] = [];
  const avisos: string[] = [];
  for (const parte of partes) {
    const xml = zip.leer(parte);
    if (!xml) continue;
    const r = await verificarXml(xml, resolverDe(zip));
    const manifiesto = comprobarManifiesto(xml, zip);
    const fechaOffice = textoXml(xml).match(/SignatureTime[\s\S]*?<[^>]*Value>([^<]+)</)?.[1];
    for (const f of renumerar(r.firmas, firmas.length)) {
      if (manifiesto.cambiadas.length > 0) {
        f.integridad = 'modificado';
        f.firma_correcta = false;
        f.motivo = `Se han cambiado partes del documento después de firmar (${manifiesto.cambiadas.join(', ')}).`;
      } else if (f.integridad === 'intacto' && manifiesto.comprobadas === 0) {
        f.integridad = 'desconocido';
        f.motivo = 'No he podido comprobar las partes del documento que cubre la firma.';
      }
      if (!f.fecha_declarada && fechaOffice) {
        const fecha = new Date(fechaOffice.trim());
        if (!Number.isNaN(fecha.getTime())) f.fecha_declarada = fecha.toISOString();
      }
      firmas.push(f);
    }
    if (manifiesto.sinComprobar > 0) {
      avisos.push(
        `Hay ${manifiesto.sinComprobar} parte(s) de la estructura del documento (relaciones) que no se comprueban; el contenido sí.`,
      );
    }
  }
  return { firmas, avisos: [...new Set(avisos)] };
}
