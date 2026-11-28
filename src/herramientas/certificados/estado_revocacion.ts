import { z } from 'zod';
import { buscarCertificado, crearInventario } from '../../nucleo/inventario.js';
import { comprobarRevocacion } from '../../nucleo/revocacion.js';
import { definirHerramienta } from '../tipos.js';
import { argumentoCertificado, fecha, nombreCorto, resumir } from './comun.js';

export const esquemaRevocacion = {
  id: z.string(),
  estado: z.enum(['vigente', 'revocado', 'desconocido']),
  metodo: z.enum(['ocsp', 'crl']).nullable(),
  fuente: z.string().nullable(),
  firma_verificada: z.boolean(),
  consultado: z.string(),
  revocado_el: z.string().nullable(),
  motivo: z.string().nullable(),
  detalle: z.string(),
};

export const estadoRevocacion = definirHerramienta({
  nombre: 'estado_revocacion',
  titulo: 'Estado de revocación',
  descripcion:
    'Pregunta a la autoridad que emitió un certificado si sigue vigente o ha sido revocado, por OCSP o, si no hay, descargando su lista de revocados (CRL). Verifica la firma de la respuesta. ' +
    'Se conecta a internet: envía a esa autoridad el número de serie del certificado y la huella de su emisor. Se puede desactivar en la configuración («red.revocacion»).',
  tipo: 'lectura',
  usa_red: true,
  entrada: { certificado: argumentoCertificado },
  salida: esquemaRevocacion,
  async ejecutar({ certificado }, contexto) {
    const c = buscarCertificado(await crearInventario(contexto, { archivos: true }), certificado);
    const nombre = nombreCorto(resumir(c, false, contexto.ahora));
    if (!contexto.configuracion.configuracion.red.revocacion) {
      return {
        texto: `No he consultado la revocación de ${nombre} porque esa consulta está desactivada en la configuración («red.revocacion»).`,
        datos: {
          id: c.id,
          estado: 'desconocido' as const,
          metodo: null,
          fuente: null,
          firma_verificada: false,
          consultado: contexto.ahora.toISOString(),
          revocado_el: null,
          motivo: null,
          detalle: 'Consulta desactivada en la configuración.',
        },
      };
    }
    const r = await comprobarRevocacion(c.der, contexto.ahora);
    const icono = r.estado === 'vigente' ? '🟢' : r.estado === 'revocado' ? '🔴' : '⚪';
    const lineas = [`${icono} ${nombre}: ${r.detalle}`];
    if (r.revocado_el)
      lineas.push(
        `- Revocado el ${fecha(r.revocado_el)}${r.motivo ? ` (motivo: ${r.motivo})` : ''}.`,
      );
    if (r.fuente)
      lineas.push(
        `- Consultado en ${r.fuente} (${r.metodo === 'ocsp' ? 'OCSP' : 'lista de revocados'}).`,
      );
    return {
      texto: lineas.join('\n'),
      datos: {
        id: c.id,
        estado: r.estado,
        metodo: r.metodo,
        fuente: r.fuente,
        firma_verificada: r.firma_verificada,
        consultado: r.consultado,
        revocado_el: r.revocado_el ?? null,
        motivo: r.motivo ?? null,
        detalle: r.detalle,
      },
    };
  },
});
