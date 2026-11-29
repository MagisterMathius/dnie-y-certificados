import { z } from 'zod';
import { comprobarConfianza } from '../../nucleo/verificacion/confianza.js';
import { momentoDeFirma, validezEnFecha } from '../../nucleo/verificacion/validez.js';
import { definirHerramienta } from '../tipos.js';
import {
  argumentoArchivo,
  argumentoOriginal,
  fechaHora,
  firmanteDe,
  NOMBRE_TIPO,
  nombreFirmante,
  verificarArchivo,
} from './comun.js';

export const validezEnFechaHerramienta = definirHerramienta({
  nombre: 'validez_en_fecha',
  titulo: 'Validez del certificado al firmar',
  descripcion:
    'Para cada firma de un documento, comprueba si el certificado era válido y no estaba revocado en el momento de firmar. Usa la fecha del sello de tiempo si lo hay (garantizada) o, si no, la que declara la firma (no garantizada). ' +
    'El documento tiene que estar en una carpeta permitida y no sale del equipo. Se conecta a internet para preguntar la revocación a la autoridad de cada certificado (envía su número de serie); se puede desactivar con «red.revocacion».',
  tipo: 'lectura',
  usa_red: true,
  entrada: { archivo: argumentoArchivo, documento_original: argumentoOriginal },
  salida: {
    documento: z.string(),
    firmas: z.array(
      z.object({
        numero: z.number().int(),
        momento: z.string().nullable(),
        origen_momento: z.enum(['sello', 'declarada', 'ahora']).nullable(),
        dentro_de_fechas: z.boolean().nullable(),
        estado_revocacion: z.enum(['vigente', 'revocado', 'desconocido']).nullable(),
        vigente_al_firmar: z.boolean().nullable(),
        detalle: z.string(),
      }),
    ),
  },
  async ejecutar({ archivo, documento_original }, contexto) {
    const { nombre, documento } = await verificarArchivo(archivo, documento_original, contexto);
    const red = contexto.configuracion.configuracion.red.revocacion;
    const firmas = await Promise.all(
      documento.firmas.map(async (f) => {
        if (!f.certificado) {
          return {
            numero: f.numero,
            momento: null,
            origen_momento: null,
            dentro_de_fechas: null,
            estado_revocacion: null,
            vigente_al_firmar: null,
            detalle: 'La firma no trae el certificado del firmante.',
          };
        }
        const v = await validezEnFecha(f.certificado, f, contexto.ahora, red);
        return {
          numero: f.numero,
          momento: v.momento,
          origen_momento: v.origen_momento,
          dentro_de_fechas: v.dentro_de_fechas,
          estado_revocacion: v.revocacion?.estado ?? null,
          vigente_al_firmar: v.vigente_en_fecha,
          detalle: v.detalle,
        };
      }),
    );
    const lineas = [`${nombre}:`];
    for (const f of firmas) {
      const icono = f.vigente_al_firmar ? '🟢' : f.vigente_al_firmar === false ? '🔴' : '🟡';
      lineas.push(
        `${icono} Firma ${f.numero}${f.momento ? ` (${fechaHora(f.momento)})` : ''}: ${f.detalle}`,
      );
    }
    if (firmas.length === 0) lineas.push('No tiene firmas.');
    return { texto: lineas.join('\n'), datos: { documento: nombre, firmas } };
  },
});

export const cadenaConfianza = definirHerramienta({
  nombre: 'cadena_confianza',
  titulo: 'Autoridad en la lista de confianza europea',
  descripcion:
    'Para cada firma de un documento, reconstruye la cadena del certificado y comprueba si su autoridad está en la lista de confianza oficial (eIDAS) y si era de confianza en la fecha de la firma, e indica si emite certificados cualificados. ' +
    'El documento tiene que estar en una carpeta permitida y no sale del equipo. Se conecta a internet para descargar la lista de confianza oficial (la española y, para otros países, la europea), que se guarda unos días; no envía ningún dato. También descarga los certificados de las autoridades desde la dirección que indica cada certificado. Se puede desactivar con «red.lista_confianza».',
  tipo: 'lectura',
  usa_red: true,
  entrada: { archivo: argumentoArchivo },
  salida: {
    documento: z.string(),
    firmas: z.array(
      z.object({
        numero: z.number().int(),
        en_lista: z.boolean(),
        cualificado: z.boolean(),
        de_confianza_en_fecha: z.boolean().nullable(),
        pais: z.string().nullable(),
        proveedor: z.string().nullable(),
        servicio: z.string().nullable(),
        estado: z.string().nullable(),
        detalle: z.string(),
      }),
    ),
  },
  async ejecutar({ archivo }, contexto) {
    const { nombre, documento } = await verificarArchivo(archivo, undefined, contexto);
    const firmas = await Promise.all(
      documento.firmas.map(async (f) => {
        if (!f.certificado) {
          return {
            numero: f.numero,
            en_lista: false,
            cualificado: false,
            de_confianza_en_fecha: null,
            pais: null,
            proveedor: null,
            servicio: null,
            estado: null,
            detalle: 'La firma no trae el certificado del firmante.',
          };
        }
        const r = await comprobarConfianza(
          f.certificado,
          f.cadena_incluida,
          momentoDeFirma(f, contexto.ahora).momento,
          contexto.configuracion,
        );
        return {
          numero: f.numero,
          en_lista: r.en_lista,
          cualificado: r.cualificado,
          de_confianza_en_fecha: r.de_confianza_en_fecha,
          pais: r.pais,
          proveedor: r.proveedor,
          servicio: r.servicio,
          estado: r.estado,
          detalle: r.detalle,
        };
      }),
    );
    const lineas = [`${nombre}:`];
    for (const [i, f] of firmas.entries()) {
      const firma = documento.firmas[i];
      const icono =
        f.en_lista && f.de_confianza_en_fecha
          ? '🟢'
          : f.de_confianza_en_fecha === false
            ? '🔴'
            : '🟡';
      const quien = firma ? nombreFirmante(firmanteDe(firma.certificado, false)) : '';
      lineas.push(
        `${icono} ${firma ? NOMBRE_TIPO[firma.tipo] : 'Firma'} ${f.numero} (${quien}): ${f.detalle}`,
      );
    }
    if (firmas.length === 0) lineas.push('No tiene firmas.');
    return { texto: lineas.join('\n'), datos: { documento: nombre, firmas } };
  },
});
