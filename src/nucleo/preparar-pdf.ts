import { esPdf, verificarPdf } from './verificacion/pdf.js';

/**
 * Comprueba si un PDF se puede firmar con AutoFirma sin problemas, leyendo solo su
 * estructura (nunca se abre con contraseña ni se modifica).
 *
 * - Cifrado (/Encrypt): AutoFirma pediría la contraseña del PDF, y este servidor no la
 *   maneja (norma 1 de CLAUDE.md).
 * - Firma de certificación (/DocMDP) con /P 1: el autor prohibió cualquier cambio, y
 *   una firma nueva lo es (ISO 32000-1, 12.8.2.2).
 * - PDF/A declarado en los metadatos XMP (pdfaid:part): se informa; no se comprueba
 *   si cumple la norma.
 */

export interface AnalisisPdf {
  es_pdf: boolean;
  version: string | null;
  cifrado: boolean;
  firmas: number;
  /** Permisos de la firma de certificación (1 = ningún cambio; 2 = formularios y firmas; 3 = además, anotaciones). */
  certificacion: number | null;
  pdfa: string | null;
  se_puede_firmar: boolean;
  problemas: string[];
  avisos: string[];
}

export function analizarPdfParaFirmar(datos: Uint8Array): AnalisisPdf {
  const problemas: string[] = [];
  const avisos: string[] = [];
  const texto = Buffer.from(datos.buffer, datos.byteOffset, datos.byteLength).toString('latin1');
  if (!esPdf(datos)) {
    return {
      es_pdf: false,
      version: null,
      cifrado: false,
      firmas: 0,
      certificacion: null,
      pdfa: null,
      se_puede_firmar: false,
      problemas: ['No es un PDF (no empieza por «%PDF-»).'],
      avisos,
    };
  }
  const version = /%PDF-(\d\.\d)/.exec(texto)?.[1] ?? null;
  const cifrado = /\/Encrypt[\s/<\d]/.test(texto);
  if (cifrado) {
    problemas.push(
      'Está protegido con contraseña o cifrado: AutoFirma pediría su contraseña. Quita la protección desde el programa con el que se creó (guardándolo como un PDF nuevo) y firma esa copia.',
    );
  }

  let firmas = 0;
  if (!cifrado) {
    try {
      firmas = verificarPdf(datos).firmas.length;
    } catch {
      avisos.push('No he podido leer las firmas que ya tiene.');
    }
  }

  let certificacion: number | null = null;
  if (/\/DocMDP\b/.test(texto)) {
    const parametros = /\/TransformParams\s*<<([\s\S]{0,300}?)>>/.exec(texto)?.[1] ?? '';
    certificacion = Number(/\/P\s+([123])\b/.exec(parametros)?.[1] ?? '2');
    if (certificacion === 1) {
      problemas.push(
        'Tiene una firma de certificación que no permite ningún cambio: una firma nueva la invalidaría.',
      );
    } else {
      avisos.push(
        'Tiene una firma de certificación que permite añadir firmas: se puede firmar sin invalidarla.',
      );
    }
  }
  if (firmas > 0 && certificacion !== 1) {
    avisos.push(
      `Ya tiene ${firmas} firma(s). AutoFirma añade la tuya sin cambiar lo firmado (como una revisión nueva); usa «cofirmar» si quieres que quede claro que firmáis lo mismo.`,
    );
  }

  const parte = /pdfaid:part\s*(?:=\s*["']|>)\s*(\d)/.exec(texto)?.[1];
  const conformidad = /pdfaid:conformance\s*(?:=\s*["']|>)\s*([ABUabu])/.exec(texto)?.[1];
  const pdfa = parte ? `PDF/A-${parte}${(conformidad ?? '').toUpperCase()}` : null;
  if (pdfa) {
    avisos.push(
      `Declara ser ${pdfa} (formato de archivo a largo plazo). No compruebo si cumple la norma; la firma se añade sin cambiar lo que ya hay.`,
    );
  }

  if (!texto.slice(-2048).includes('%%EOF')) {
    avisos.push('No termina como un PDF completo: puede estar dañado o a medio descargar.');
  }

  return {
    es_pdf: true,
    version,
    cifrado,
    firmas,
    certificacion,
    pdfa,
    se_puede_firmar: problemas.length === 0,
    problemas,
    avisos,
  };
}
