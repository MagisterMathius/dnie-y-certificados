import { z } from 'zod';
import { CODIGOS_PROBLEMA, GUIAS, pasosPara, textoGuia } from '../../guias/reparacion.js';
import { NOMBRE_SISTEMA } from '../../plataforma/tipos.js';
import { definirHerramienta } from '../tipos.js';

export const guiaReparacion = definirHerramienta({
  nombre: 'guia_reparacion',
  titulo: 'Guía de reparación',
  descripcion:
    'Da instrucciones paso a paso, en lenguaje sencillo, para arreglar un problema detectado por el diagnóstico (por ejemplo «autofirma_no_instalada» o «hora_desajustada»). ' +
    'Sin indicar problema, lista todos los problemas que tienen guía. Solo devuelve texto; no cambia nada en el equipo ni se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    problema: z
      .enum(CODIGOS_PROBLEMA)
      .optional()
      .describe(
        'Código del problema, tal como lo devuelve el diagnóstico. Si se omite, se listan todos.',
      ),
    sistema: z
      .enum(['windows', 'macos', 'linux'])
      .optional()
      .describe(
        'Sistema operativo para el que se quieren los pasos. Por defecto, el de este equipo.',
      ),
  },
  salida: {
    guias: z.array(
      z.object({
        problema: z.enum(CODIGOS_PROBLEMA),
        titulo: z.string(),
        porque: z.string(),
        pasos: z.array(z.string()),
        enlaces: z.array(z.object({ texto: z.string(), url: z.string() })),
      }),
    ),
  },
  async ejecutar({ problema, sistema }, contexto) {
    const elegido = sistema ?? contexto.plataforma.sistema;
    if (!problema) {
      const lineas = [
        `Problemas con guía de reparación (pasos para ${NOMBRE_SISTEMA[elegido]}):`,
        '',
        ...CODIGOS_PROBLEMA.map((codigo) => `- ${codigo}: ${GUIAS[codigo].titulo}`),
      ];
      return {
        texto: lineas.join('\n'),
        datos: {
          guias: CODIGOS_PROBLEMA.map((codigo) => ({
            problema: codigo,
            titulo: GUIAS[codigo].titulo,
            porque: GUIAS[codigo].porque,
            pasos: pasosPara(GUIAS[codigo], elegido),
            enlaces: GUIAS[codigo].enlaces ?? [],
          })),
        },
      };
    }
    const guia = GUIAS[problema];
    return {
      texto: textoGuia(problema, elegido),
      datos: {
        guias: [
          {
            problema,
            titulo: guia.titulo,
            porque: guia.porque,
            pasos: pasosPara(guia, elegido),
            enlaces: guia.enlaces ?? [],
          },
        ],
      },
    };
  },
});
