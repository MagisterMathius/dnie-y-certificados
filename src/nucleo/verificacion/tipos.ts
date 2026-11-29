import type { EstadoIntegridad, FirmanteCms, SelloCms } from '../cms.js';

/** Formato de cada firma encontrada. */
export type FormatoFirma = 'CAdES' | 'PAdES' | 'PDF (PKCS#7)' | 'XAdES' | 'XMLDSig';

/** Qué papel tiene cada firma dentro del documento. */
export type TipoFirma = 'firma' | 'cofirma' | 'contrafirma' | 'sello_documento';

/** Tipo de documento firmado. */
export type TipoDocumento =
  | 'PDF'
  | 'firma CAdES'
  | 'XML firmado'
  | 'factura electrónica'
  | 'documento de Office'
  | 'documento ODF';

export type SelloTiempo = SelloCms;

export interface FirmaVerificada {
  /** Número de la firma en el documento, empezando por 1. */
  numero: number;
  formato: FormatoFirma;
  tipo: TipoFirma;
  /** Para las contrafirmas, el número de la firma sobre la que se hacen. */
  firma_de: number | null;
  /** Certificado del firmante (DER), si viene en la firma. */
  certificado: Uint8Array | null;
  /** Fecha que declara el firmante. No está garantizada: la da su propio equipo. */
  fecha_declarada: string | null;
  /** Sello de tiempo de una autoridad, que sí garantiza la fecha. */
  sello: SelloTiempo | null;
  /** Si lo firmado sigue igual. */
  integridad: EstadoIntegridad;
  /** Si la firma matemática es correcta (`null`: no se ha podido comprobar). */
  firma_correcta: boolean | null;
  /** Explicación de lo que falla o no se ha podido comprobar. */
  motivo: string | null;
  /** Solo PDF: la firma cubre el documento hasta el final (no hay cambios después). */
  cubre_todo: boolean | null;
  /** Datos que el firmante añadió a la firma (texto no fiable: se muestra como dato). */
  detalles: {
    razon?: string;
    lugar?: string;
    contacto?: string;
    nombre?: string;
    cargo?: string;
    politica?: string;
  };
  /** Si el certificado que se declaró firmar es el que viene en la firma. */
  certificado_firmado: boolean | null;
  /** Certificados que acompañan a la firma (para reconstruir la cadena sin internet). */
  cadena_incluida: Uint8Array[];
}

export interface DocumentoVerificado {
  tipo: TipoDocumento;
  firmas: FirmaVerificada[];
  /** Firmas CAdES y XML: si el documento original va dentro de la firma. */
  contenido_incluido: boolean | null;
  /** Avisos generales sobre el documento. */
  avisos: string[];
}

/**
 * Convierte los firmantes de una firma CMS (y sus contrafirmas) en firmas verificadas,
 * numeradas en orden.
 */
export function firmasDeCms(
  firmantes: FirmanteCms[],
  formato: FormatoFirma,
  primeraEsCofirma = false,
  inicio = 1,
  certificados: Uint8Array[] = [],
): FirmaVerificada[] {
  const resultado: FirmaVerificada[] = [];
  const anadir = (f: FirmanteCms, tipo: TipoFirma, padre: number | null) => {
    const numero = inicio + resultado.length;
    resultado.push({
      numero,
      formato,
      tipo,
      firma_de: padre,
      certificado: f.certificado,
      fecha_declarada: f.fecha_declarada,
      sello: f.sello,
      integridad: f.integridad,
      firma_correcta: f.firma_valida,
      motivo: f.motivo,
      cubre_todo: null,
      detalles: f.politica ? { politica: f.politica } : {},
      certificado_firmado: f.certificado_firmado,
      cadena_incluida: certificados,
    });
    for (const c of f.contrafirmas) anadir(c, 'contrafirma', numero);
  };
  firmantes.forEach((f, i) => {
    anadir(f, i === 0 && !primeraEsCofirma ? 'firma' : 'cofirma', null);
  });
  return resultado;
}
