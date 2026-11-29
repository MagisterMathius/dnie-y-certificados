import { leerCertificado } from '../certificado.js';
import { comprobarRevocacion, type ResultadoRevocacion } from '../revocacion.js';
import type { FirmaVerificada } from './tipos.js';

export type OrigenMomento = 'sello' | 'declarada' | 'ahora';

export interface ValidezEnFecha {
  /** Momento con el que se comprueba (ISO 8601). */
  momento: string;
  /** De dónde sale: un sello de tiempo (garantizado), la fecha que declara la firma o, si no hay, ahora. */
  origen_momento: OrigenMomento;
  /** El certificado estaba dentro de sus fechas de validez en ese momento. */
  dentro_de_fechas: boolean;
  revocacion: ResultadoRevocacion | null;
  /** Vigente y sin revocar en ese momento; `null` si no se ha podido saber. */
  vigente_en_fecha: boolean | null;
  detalle: string;
}

/** Momento de la firma: el del sello si es correcto; si no, el que declara la firma. */
export function momentoDeFirma(
  firma: FirmaVerificada,
  ahora: Date,
): { momento: Date; origen: OrigenMomento } {
  if (firma.sello?.fecha && firma.sello.firma_valida && firma.sello.huella_coincide !== false) {
    return { momento: new Date(firma.sello.fecha), origen: 'sello' };
  }
  if (firma.fecha_declarada)
    return { momento: new Date(firma.fecha_declarada), origen: 'declarada' };
  return { momento: ahora, origen: 'ahora' };
}

/**
 * ¿El certificado era válido y no estaba revocado cuando se firmó? La revocación
 * se pregunta ahora a la autoridad (red, se puede desactivar): si dice que se
 * revocó después de la fecha de la firma, la firma se hizo con un certificado vigente.
 */
export async function validezEnFecha(
  certificado: Uint8Array,
  firma: FirmaVerificada,
  ahora: Date,
  consultarRed: boolean,
): Promise<ValidezEnFecha> {
  const { momento, origen } = momentoDeFirma(firma, ahora);
  const info = leerCertificado(certificado);
  const dentro = new Date(info.valido_desde) <= momento && momento <= new Date(info.valido_hasta);
  const revocacion = consultarRed ? await comprobarRevocacion(certificado, ahora) : null;

  let vigente: boolean | null;
  let detalle: string;
  if (!dentro) {
    vigente = false;
    detalle =
      momento > new Date(info.valido_hasta)
        ? 'Cuando se firmó, el certificado ya había caducado.'
        : 'Cuando se firmó, el certificado todavía no era válido.';
  } else if (!revocacion) {
    vigente = null;
    detalle =
      'El certificado estaba dentro de sus fechas de validez, pero no he consultado si estaba revocado (la consulta de revocación está desactivada).';
  } else if (revocacion.estado === 'vigente') {
    vigente = true;
    detalle =
      'El certificado estaba dentro de sus fechas de validez y la autoridad confirma que no está revocado.';
  } else if (revocacion.estado === 'revocado') {
    const revocadoEl = revocacion.revocado_el ? new Date(revocacion.revocado_el) : null;
    vigente = revocadoEl ? revocadoEl > momento : false;
    detalle = vigente
      ? 'El certificado se revocó después de la firma, así que cuando se firmó estaba vigente.'
      : 'El certificado ya estaba revocado cuando se firmó.';
  } else {
    vigente = null;
    detalle = `El certificado estaba dentro de sus fechas de validez, pero no he podido saber si estaba revocado: ${revocacion.detalle}`;
    if (new Date(info.valido_hasta) < ahora) {
      detalle += ' (Muchas autoridades dejan de informar de los certificados que ya han caducado.)';
    }
  }
  if (origen === 'declarada') {
    detalle +=
      ' La fecha es la que declara la propia firma: no la garantiza ninguna autoridad de sellado.';
  } else if (origen === 'ahora') {
    detalle += ' La firma no indica cuándo se hizo, así que se ha comprobado con la fecha de hoy.';
  }
  return {
    momento: momento.toISOString(),
    origen_momento: origen,
    dentro_de_fechas: dentro,
    revocacion,
    vigente_en_fecha: vigente,
    detalle,
  };
}
