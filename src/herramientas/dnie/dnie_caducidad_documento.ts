import { z } from 'zod';
import {
  ANIOS_VALIDEZ_CERTIFICADOS_DNIE,
  URL_CITA_PREVIA_DNIE,
  URL_VALIDEZ_DNIE,
  VALIDEZ_DOCUMENTO,
} from '../../guias/dnie.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { fecha } from '../certificados/comun.js';
import { definirHerramienta } from '../tipos.js';
import { certificadosDnie, diasCertificadosActuales, resumirDnie } from './comun.js';

/**
 * Convierte «28/11/2031», «28-11-2031», «28.11.2031» o «2031-11-28» en
 * `{ anio, mes, dia }`. Devuelve `null` si no es una fecha real.
 */
export function leerFecha(texto: string): { anio: number; mes: number; dia: number } | null {
  const limpio = texto.trim();
  let partes: RegExpMatchArray | null = limpio.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  let dia: number;
  let mes: number;
  let anio: number;
  if (partes) {
    dia = Number(partes[1]);
    mes = Number(partes[2]);
    anio = Number(partes[3]);
  } else {
    partes = limpio.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!partes) return null;
    anio = Number(partes[1]);
    mes = Number(partes[2]);
    dia = Number(partes[3]);
  }
  const prueba = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    prueba.getUTCFullYear() !== anio ||
    prueba.getUTCMonth() !== mes - 1 ||
    prueba.getUTCDate() !== dia
  ) {
    return null;
  }
  return { anio, mes, dia };
}

/** Días naturales de `ahora` (fecha local) a la fecha dada. */
export function diasHasta(f: { anio: number; mes: number; dia: number }, ahora: Date): number {
  const hoy = Date.UTC(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  return Math.round((Date.UTC(f.anio, f.mes - 1, f.dia) - hoy) / 86_400_000);
}

const SITUACIONES = [
  'documento_caducado',
  'certificados_antes',
  'documento_antes',
  'sin_certificados',
  'sin_fecha',
] as const;

export const dnieCaducidadDocumento = definirHerramienta({
  nombre: 'dnie_caducidad_documento',
  titulo: 'Caducidad del DNI y de sus certificados',
  descripcion:
    'Compara la fecha de caducidad del DNI físico, si la persona la indica, con la de los certificados de su DNIe, y explica qué caduca antes y qué hay que hacer en cada caso. ' +
    'La fecha del documento no se puede leer del chip sin PIN, por eso la da la persona; no se guarda en ningún sitio. Solo lee la parte pública de los certificados y no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    fecha_caducidad_documento: z
      .string()
      .max(20)
      .optional()
      .describe(
        'Fecha de validez impresa en el DNI físico, como «28/11/2031» o «2031-11-28». Si se omite, solo se explica la diferencia.',
      ),
  },
  salida: {
    situacion: z.enum(SITUACIONES),
    documento_caduca: z.string().nullable(),
    dias_documento: z.number().int().nullable(),
    certificados_caducan: z.string().nullable(),
    dias_certificados: z.number().int().nullable(),
    explicacion: z.array(z.string()),
  },
  async ejecutar({ fecha_caducidad_documento }, contexto) {
    let documento: { anio: number; mes: number; dia: number } | null = null;
    if (fecha_caducidad_documento) {
      documento = leerFecha(fecha_caducidad_documento);
      if (!documento) {
        throw new ErrorExplicado(
          `No entiendo la fecha «${fecha_caducidad_documento}».`,
          'Escríbela como día/mes/año, por ejemplo 28/11/2031.',
        );
      }
    }
    const { certificados } = await certificadosDnie(contexto).catch(() => ({ certificados: [] }));
    const resumenes = resumirDnie(certificados, contexto);
    const diasCert = diasCertificadosActuales(resumenes);
    const caducanCert =
      diasCert === null
        ? null
        : (resumenes.find((r) => r.dias_restantes === diasCert)?.caduca ?? null);

    const diasDoc = documento ? diasHasta(documento, contexto.ahora) : null;
    const docIso = documento
      ? `${documento.anio}-${String(documento.mes).padStart(2, '0')}-${String(documento.dia).padStart(2, '0')}`
      : null;
    const docTexto = documento
      ? `${String(documento.dia).padStart(2, '0')}/${String(documento.mes).padStart(2, '0')}/${documento.anio}`
      : null;

    const general = [
      `El DNI y sus certificados caducan por separado. Los certificados duran ${ANIOS_VALIDEZ_CERTIFICADOS_DNIE} años; el documento, entre 2 y más de 10 años según la edad (excepcionalmente, 1).`,
      'Si caduca el documento, sus certificados dejan de valer aunque su fecha sea posterior.',
      'Los certificados se renuevan en persona, gratis y sin cita, en un Punto de Actualización del DNIe. El documento se renueva con cita previa.',
    ];

    let situacion: (typeof SITUACIONES)[number];
    const explicacion: string[] = [];
    if (diasDoc === null) {
      situacion = 'sin_fecha';
      explicacion.push(...general);
      explicacion.push(
        'Si me dices la fecha de validez impresa en tu DNI, te digo cuál de las dos caduca antes.',
      );
    } else if (diasDoc < 0) {
      situacion = 'documento_caducado';
      explicacion.push(
        `Tu DNI caducó el ${docTexto}. Con el documento caducado, sus certificados ya no valen aunque su fecha sea posterior.`,
        'Tienes que renovar el DNI, con cita previa.',
      );
    } else if (diasCert === null || !caducanCert) {
      situacion = 'sin_certificados';
      explicacion.push(
        `Tu DNI caduca el ${docTexto} (faltan ${diasDoc} días).`,
        'No veo los certificados del DNIe en el equipo, así que no puedo compararlos. Mete el DNIe en el lector y vuelve a preguntar.',
        ...general.slice(0, 2),
      );
    } else {
      const caducanCertDia = caducanCert.slice(0, 10);
      if (docIso !== null && caducanCertDia < docIso) {
        situacion = 'certificados_antes';
        explicacion.push(
          `Tus certificados caducan el ${fecha(caducanCert)}${diasCert < 0 ? ' (ya han caducado)' : ` (faltan ${diasCert} días)`}, antes que el DNI (${docTexto}).`,
          'No hace falta renovar el DNI: basta con renovar los certificados, en persona, gratis y sin cita, en un Punto de Actualización del DNIe.',
        );
      } else {
        situacion = 'documento_antes';
        explicacion.push(
          `Tu DNI caduca el ${docTexto} (faltan ${diasDoc} días), no más tarde que sus certificados (${fecha(caducanCert)}).`,
          'Cuando caduque el DNI, sus certificados dejarán de valer: tendrás que renovar el documento, con cita previa.',
        );
      }
    }

    const lineas = [...explicacion];
    if (situacion === 'sin_fecha') {
      lineas.push(
        '',
        'Validez del documento según la edad al expedirlo:',
        ...VALIDEZ_DOCUMENTO.map((v) => `- ${v}`),
      );
    }
    lineas.push('', `Fuente: ${URL_VALIDEZ_DNIE}`);
    if (situacion === 'documento_caducado' || situacion === 'documento_antes') {
      lineas.push(`Cita previa del DNI: ${URL_CITA_PREVIA_DNIE}`);
    }

    return {
      texto: lineas.join('\n'),
      datos: {
        situacion,
        documento_caduca: docIso,
        dias_documento: diasDoc,
        certificados_caducan: caducanCert,
        dias_certificados: diasCert,
        explicacion,
      },
    };
  },
});
