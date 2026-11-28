import { z } from 'zod';
import {
  guiaExportar as crearGuiaExportar,
  GUIA_RENOVACION_REPRESENTANTE,
  type GuiaTexto,
  guiaRenovacionFnmtPersonaFisica,
  guiaRenovacionOtro,
  RESUMEN_RENOVACION_DNIE,
  textoGuiaSimple,
} from '../../guias/certificados.js';
import { ENLACE_PORTAL_DNIE, guiaRenovarCertificadosDnie } from '../../guias/dnie.js';
import { buscarCertificado, crearInventario } from '../../nucleo/inventario.js';
import { definirHerramienta } from '../tipos.js';
import { nombreCorto, resumir } from './comun.js';

const esquemaGuia = {
  certificado: z.string().nullable(),
  titulo: z.string(),
  pasos: z.array(z.string()),
  enlaces: z.array(z.object({ texto: z.string(), url: z.string() })),
};

const argumentoOpcional = z
  .string()
  .min(8)
  .max(64)
  .optional()
  .describe('Identificador del certificado (de la lista). Si se omite, se da la guía general.');

export const guiaRenovacion = definirHerramienta({
  nombre: 'guia_renovacion',
  titulo: 'Cómo renovar un certificado',
  descripcion:
    'Explica cuándo y cómo renovar un certificado según quién lo emitió: FNMT por internet antes de que caduque, DNIe en un punto de actualización, u otras autoridades. ' +
    'Solo devuelve texto con enlaces oficiales; no cambia nada ni se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: { certificado: argumentoOpcional },
  salida: esquemaGuia,
  async ejecutar({ certificado }, contexto) {
    let guia: GuiaTexto;
    let titular: string | null = null;
    if (!certificado) {
      const fnmt = guiaRenovacionFnmtPersonaFisica(0);
      guia = {
        titulo: 'Cómo renovar certificados',
        pasos: [
          'FNMT (persona física): se renueva por internet durante los 60 días previos a la caducidad, si no está revocado.',
          ...fnmt.pasos.slice(1),
          RESUMEN_RENOVACION_DNIE,
          'Otras autoridades: la renovación se hace con la autoridad que lo emitió.',
        ],
        enlaces: [...fnmt.enlaces, ENLACE_PORTAL_DNIE],
      };
    } else {
      const c = buscarCertificado(await crearInventario(contexto), certificado);
      const r = resumir(c, false, contexto.ahora);
      titular = nombreCorto(r);
      if (c.info.origen === 'dnie') guia = guiaRenovarCertificadosDnie(r.dias_restantes);
      else if (c.info.origen === 'fnmt' && c.info.tipo === 'representante') {
        guia = GUIA_RENOVACION_REPRESENTANTE;
      } else if (c.info.origen === 'fnmt') guia = guiaRenovacionFnmtPersonaFisica(r.dias_restantes);
      else guia = guiaRenovacionOtro(c.info.emisor.organizacion ?? c.info.emisor.nombre_comun);
    }
    const cabecera = titular ? `Certificado: ${titular}\n\n` : '';
    return {
      texto: cabecera + textoGuiaSimple(guia),
      datos: { certificado: certificado ?? null, ...guia },
    };
  },
});

export const guiaExportar = definirHerramienta({
  nombre: 'guia_exportar',
  titulo: 'Cómo hacer una copia de un certificado',
  descripcion:
    'Explica paso a paso cómo hacer una copia de seguridad (.pfx/.p12) de un certificado en este sistema. La contraseña de la copia la elige siempre la persona en la ventana del sistema; esta herramienta no la pide. ' +
    'Solo devuelve texto; no exporta nada ni se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: { certificado: argumentoOpcional },
  salida: esquemaGuia,
  async ejecutar({ certificado }, contexto) {
    let enTarjeta = false;
    let cabecera = '';
    if (certificado) {
      const c = buscarCertificado(await crearInventario(contexto), certificado);
      enTarjeta = c.en_tarjeta;
      cabecera = `Certificado: ${nombreCorto(resumir(c, false, contexto.ahora))}\n\n`;
    }
    const guia = crearGuiaExportar(contexto.plataforma.sistema, enTarjeta);
    return {
      texto: cabecera + textoGuiaSimple(guia),
      datos: { certificado: certificado ?? null, ...guia },
    };
  },
});
