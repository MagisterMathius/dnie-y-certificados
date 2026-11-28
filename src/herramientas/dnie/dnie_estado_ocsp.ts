import { z } from 'zod';
import { comprobarRevocacion } from '../../nucleo/revocacion.js';
import { esquemaRevocacion } from '../certificados/estado_revocacion.js';
import { definirHerramienta } from '../tipos.js';
import { certificadosDnie, nombreUso, resumirDnie } from './comun.js';

const esquemaResultado = z.object({
  ...esquemaRevocacion,
  uso_dnie: z.enum(['autenticacion', 'firma']).nullable(),
});

export const dnieEstadoOcsp = definirHerramienta({
  nombre: 'dnie_estado_ocsp',
  titulo: 'Estado de los certificados del DNIe',
  descripcion:
    'Pregunta al servicio de validación que indica cada certificado del DNIe (OCSP de la Policía; si no responde, su lista de revocados) si sigue activo o ha sido revocado, y verifica la firma de la respuesta. ' +
    'Se conecta a internet: envía el número de serie de cada certificado y la huella de su emisor; nada más. No usa las claves del DNIe ni pide PIN. Se puede desactivar en la configuración («red.revocacion»).',
  tipo: 'lectura',
  usa_red: true,
  entrada: {},
  salida: {
    consultado: z.boolean(),
    resultados: z.array(esquemaResultado),
  },
  async ejecutar(_argumentos, contexto) {
    const { certificados } = await certificadosDnie(contexto);
    if (certificados.length === 0) {
      return {
        texto:
          'El equipo no ve ningún certificado del DNIe, así que no hay nada que consultar. Mete el DNIe en el lector y vuelve a intentarlo.',
        datos: { consultado: false, resultados: [] },
      };
    }
    if (!contexto.configuracion.configuracion.red.revocacion) {
      return {
        texto:
          'No he consultado el estado de los certificados del DNIe porque esa consulta está desactivada en la configuración («red.revocacion»).',
        datos: { consultado: false, resultados: [] },
      };
    }

    const resumenes = resumirDnie(certificados, contexto);
    const resultados = await Promise.all(
      resumenes.map(async (r) => {
        const c = certificados.find((x) => x.id === r.id);
        if (!c) throw new Error('Certificado perdido.');
        const estado = await comprobarRevocacion(c.der, contexto.ahora);
        return {
          id: r.id,
          uso_dnie: r.uso_dnie,
          estado: estado.estado,
          metodo: estado.metodo,
          fuente: estado.fuente,
          firma_verificada: estado.firma_verificada,
          consultado: estado.consultado,
          revocado_el: estado.revocado_el ?? null,
          motivo: estado.motivo ?? null,
          detalle: estado.detalle,
        };
      }),
    );

    const lineas = ['Estado de los certificados del DNIe:', ''];
    for (const r of resultados) {
      const icono = r.estado === 'vigente' ? '🟢' : r.estado === 'revocado' ? '🔴' : '⚪';
      lineas.push(`${icono} [${r.id}] ${nombreUso(r.uso_dnie)}: ${r.detalle}`);
      if (r.fuente) {
        lineas.push(
          `   Consultado en ${r.fuente} (${r.metodo === 'ocsp' ? 'OCSP' : 'lista de revocados'}).`,
        );
      }
    }
    if (resultados.some((r) => r.estado === 'revocado')) {
      lineas.push(
        '',
        'Un certificado revocado ya no sirve. Se vuelven a emitir al renovar los certificados en un Punto de Actualización del DNIe (en persona, gratis y sin cita).',
      );
    }
    return { texto: lineas.join('\n'), datos: { consultado: true, resultados } };
  },
});
