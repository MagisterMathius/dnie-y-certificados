import { z } from 'zod';
import {
  comprobarConfianza,
  type ResultadoConfianza,
} from '../../nucleo/verificacion/confianza.js';
import type { DocumentoVerificado, FirmaVerificada } from '../../nucleo/verificacion/tipos.js';
import {
  momentoDeFirma,
  type ValidezEnFecha,
  validezEnFecha,
} from '../../nucleo/verificacion/validez.js';
import { ICONO } from '../diagnostico/comun.js';
import type { Contexto } from '../tipos.js';
import { definirHerramienta } from '../tipos.js';
import {
  argumentoArchivo,
  argumentoDatosCompletos,
  argumentoOriginal,
  esquemaFirmante,
  type Firmante,
  firmanteDe,
  NOMBRE_TIPO,
  nombreFirmante,
  textoFecha,
  textoIntegridad,
  URL_VALIDE,
  verificarArchivo,
} from './comun.js';

export const VEREDICTOS = ['valida', 'no_valida', 'indeterminada'] as const;
export type Veredicto = (typeof VEREDICTOS)[number];

export interface FirmaAnalizada {
  firma: FirmaVerificada;
  firmante: Firmante | null;
  validez: ValidezEnFecha | null;
  confianza: ResultadoConfianza | null;
  veredicto: Veredicto;
  motivos: string[];
}

export function veredictoDe(
  f: FirmaVerificada,
  validez: ValidezEnFecha | null,
  confianza: ResultadoConfianza | null,
): { veredicto: Veredicto; motivos: string[] } {
  const motivos: string[] = [];
  if (f.firma_correcta === false || f.integridad === 'modificado')
    motivos.push(f.motivo ?? 'La firma no es correcta.');
  if (validez?.vigente_en_fecha === false) motivos.push(validez.detalle);
  if (confianza?.de_confianza_en_fecha === false) motivos.push(confianza.detalle);
  if (motivos.length > 0) return { veredicto: 'no_valida', motivos };

  if (f.firma_correcta !== true || f.integridad !== 'intacto')
    motivos.push(f.motivo ?? 'No se ha podido comprobar la firma.');
  if (!validez) motivos.push('No se ha podido comprobar si el certificado era válido al firmar.');
  else if (validez.vigente_en_fecha === null) motivos.push(validez.detalle);
  if (!confianza?.consultada)
    motivos.push(confianza?.detalle ?? 'No se ha comprobado la lista de confianza.');
  else if (!confianza.en_lista) motivos.push(confianza.detalle);
  return { veredicto: motivos.length === 0 ? 'valida' : 'indeterminada', motivos };
}

/** Verificación completa de cada firma: lo local y, si está permitido, revocación y lista de confianza. */
export async function analizarDocumento(
  documento: DocumentoVerificado,
  contexto: Contexto,
  completos: boolean,
): Promise<FirmaAnalizada[]> {
  const red = contexto.configuracion.configuracion.red;
  return Promise.all(
    documento.firmas.map(async (firma) => {
      const firmante = firmanteDe(firma.certificado, completos);
      let validez: ValidezEnFecha | null = null;
      let confianza: ResultadoConfianza | null = null;
      if (firma.certificado) {
        validez = await validezEnFecha(firma.certificado, firma, contexto.ahora, red.revocacion);
        confianza = await comprobarConfianza(
          firma.certificado,
          firma.cadena_incluida,
          momentoDeFirma(firma, contexto.ahora).momento,
          contexto.configuracion,
        );
      }
      return { firma, firmante, validez, confianza, ...veredictoDe(firma, validez, confianza) };
    }),
  );
}

export function veredictoGlobal(analisis: FirmaAnalizada[]): Veredicto | 'sin_firmas' {
  if (analisis.length === 0) return 'sin_firmas';
  if (analisis.some((a) => a.veredicto === 'no_valida')) return 'no_valida';
  if (analisis.every((a) => a.veredicto === 'valida')) return 'valida';
  return 'indeterminada';
}

const ICONO_VEREDICTO = { valida: ICONO.verde, no_valida: ICONO.rojo, indeterminada: ICONO.ambar };
const PALABRA_VEREDICTO = {
  valida: 'válida',
  no_valida: 'NO válida',
  indeterminada: 'no se ha podido confirmar',
};

/** Texto legible del análisis (también se usa en el informe). */
export function lineasAnalisis(
  nombre: string,
  documento: DocumentoVerificado,
  analisis: FirmaAnalizada[],
): string[] {
  const global = veredictoGlobal(analisis);
  const lineas = [
    `Documento: ${nombre} (${documento.tipo}) · ${analisis.length} firma${analisis.length === 1 ? '' : 's'}`,
    global === 'sin_firmas'
      ? 'No he encontrado ninguna firma.'
      : `Resultado: ${ICONO_VEREDICTO[global]} ${global === 'valida' ? 'todas las firmas son válidas' : global === 'no_valida' ? 'hay al menos una firma NO válida' : 'no se ha podido confirmar todo'}.`,
    '',
  ];
  for (const a of analisis) {
    const f = a.firma;
    lineas.push(
      `${ICONO_VEREDICTO[a.veredicto]} ${NOMBRE_TIPO[f.tipo]} ${f.numero}${f.firma_de ? ` (sobre la firma ${f.firma_de})` : ''} · ${f.formato} · ${PALABRA_VEREDICTO[a.veredicto]}`,
      `   Firmante: ${nombreFirmante(a.firmante)}${a.firmante ? ` · ${a.firmante.tipo} · emitido por ${a.firmante.emisor}` : ''}`,
      `   Fecha: ${textoFecha(f)}`,
      `   - Firma ${f.firma_correcta === true ? 'correcta' : f.firma_correcta === false ? 'incorrecta' : 'sin comprobar'}; ${textoIntegridad(f)}.`,
    );
    if (f.cubre_todo === false)
      lineas.push('   - Hay cambios guardados en el PDF después de esta firma.');
    if (a.validez) lineas.push(`   - Validez al firmar: ${a.validez.detalle}`);
    if (a.confianza) lineas.push(`   - Confianza: ${a.confianza.detalle}`);
    if (f.sello && !(f.sello.firma_valida && f.sello.huella_coincide !== false)) {
      lineas.push(`   - Sello de tiempo: ${f.sello.motivo ?? 'no se ha podido comprobar.'}`);
    }
    if (a.veredicto !== 'valida' && f.motivo && !a.motivos.includes(f.motivo))
      lineas.push(`   - ${f.motivo}`);
    lineas.push('');
  }
  if (documento.avisos.length > 0) lineas.push(...documento.avisos.map((x) => `Aviso: ${x}`), '');
  lineas.push(
    `Este resultado no es oficial. Puedes contrastarlo en el servicio VALIDe del Gobierno: ${URL_VALIDE}`,
  );
  return lineas;
}

export const esquemaAnalisis = z.object({
  numero: z.number().int(),
  tipo: z.enum(['firma', 'cofirma', 'contrafirma', 'sello_documento']),
  formato: z.string(),
  firmante: esquemaFirmante.nullable(),
  fecha: z.string().nullable(),
  fecha_garantizada: z.boolean(),
  integridad: z.enum(['intacto', 'modificado', 'desconocido']),
  firma_correcta: z.boolean().nullable(),
  vigente_al_firmar: z.boolean().nullable(),
  en_lista_confianza: z.boolean().nullable(),
  cualificado: z.boolean().nullable(),
  veredicto: z.enum(VEREDICTOS),
  motivos: z.array(z.string()),
});

export function datosAnalisis(a: FirmaAnalizada): z.infer<typeof esquemaAnalisis> {
  const garantizada = Boolean(a.firma.sello?.fecha && a.firma.sello.firma_valida);
  return {
    numero: a.firma.numero,
    tipo: a.firma.tipo,
    formato: a.firma.formato,
    firmante: a.firmante,
    fecha: garantizada ? (a.firma.sello?.fecha ?? null) : a.firma.fecha_declarada,
    fecha_garantizada: garantizada,
    integridad: a.firma.integridad,
    firma_correcta: a.firma.firma_correcta,
    vigente_al_firmar: a.validez?.vigente_en_fecha ?? null,
    en_lista_confianza: a.confianza?.consultada ? a.confianza.en_lista : null,
    cualificado: a.confianza?.en_lista ? a.confianza.cualificado : null,
    veredicto: a.veredicto,
    motivos: a.motivos,
  };
}

export const verificarFirma = definirHerramienta({
  nombre: 'verificar_firma',
  titulo: 'Verificar un documento firmado',
  descripcion:
    'Comprueba las firmas de un documento (PDF/PAdES, CAdES .csig/.p7s, XAdES .xsig/.xml, factura electrónica, Office y ODF) y dice si cada una es válida y por qué: si la firma es correcta, si el contenido ha cambiado, si el certificado era válido y no estaba revocado al firmar y si su autoridad está en la lista de confianza europea. ' +
    'El documento tiene que estar en una carpeta permitida y no sale del equipo. Se conecta a internet para la revocación (envía el número de serie del certificado a su autoridad) y para descargar la lista de confianza oficial; las dos cosas se pueden desactivar. Los datos del firmante salen enmascarados salvo que se pidan completos.',
  tipo: 'lectura',
  usa_red: true,
  entrada: {
    archivo: argumentoArchivo,
    documento_original: argumentoOriginal,
    mostrar_datos_completos: argumentoDatosCompletos,
  },
  salida: {
    documento: z.string(),
    tipo: z.string(),
    resultado: z.enum([...VEREDICTOS, 'sin_firmas']),
    firmas: z.array(esquemaAnalisis),
    avisos: z.array(z.string()),
  },
  async ejecutar({ archivo, documento_original, mostrar_datos_completos }, contexto) {
    const { nombre, documento } = await verificarArchivo(archivo, documento_original, contexto);
    const analisis = await analizarDocumento(documento, contexto, mostrar_datos_completos);
    return {
      texto: lineasAnalisis(nombre, documento, analisis).join('\n'),
      datos: {
        documento: nombre,
        tipo: documento.tipo,
        resultado: veredictoGlobal(analisis),
        firmas: analisis.map(datosAnalisis),
        avisos: documento.avisos,
      },
    };
  },
});
