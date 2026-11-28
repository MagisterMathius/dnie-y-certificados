import { z } from 'zod';
import { CODIGOS_PROBLEMA, type CodigoProblema, textoGuia } from '../../guias/reparacion.js';
import { NOMBRE_SISTEMA } from '../../plataforma/tipos.js';
import { type Contexto, definirHerramienta } from '../tipos.js';
import {
  type Comprobacion,
  comprobacionNoHecha,
  esquemaComprobacion,
  ICONO,
  peor,
  SEMAFOROS,
  textoComprobacion,
} from './comun.js';
import { comprobarAutofirma } from './estado_autofirma.js';
import { comprobarDriversDnie } from './estado_drivers_dnie.js';
import { comprobarHora } from './estado_hora.js';
import { comprobarJava } from './estado_java.js';
import { comprobarLector } from './estado_lector.js';
import { comprobarNavegadores } from './estado_navegadores.js';
import { comprobarRaices } from './estado_raices.js';

const COMPROBACIONES: [string, string, (c: Contexto) => Promise<{ comprobacion: Comprobacion }>][] =
  [
    ['autofirma', 'AutoFirma', comprobarAutofirma],
    ['java', 'Java de AutoFirma', comprobarJava],
    ['lector', 'Lector de tarjetas', comprobarLector],
    ['drivers_dnie', 'Controladores del DNIe', comprobarDriversDnie],
    ['raices', 'Certificados raíz españoles', comprobarRaices],
    ['navegadores', 'Navegadores', comprobarNavegadores],
    ['hora', 'Hora del sistema', comprobarHora],
  ];

/** Ejecuta todas las comprobaciones a la vez; una que falle no detiene a las demás. */
export async function diagnosticar(contexto: Contexto): Promise<Comprobacion[]> {
  return Promise.all(
    COMPROBACIONES.map(async ([id, titulo, comprobar]) => {
      try {
        return (await comprobar(contexto)).comprobacion;
      } catch (error) {
        return comprobacionNoHecha(id, titulo, error);
      }
    }),
  );
}

export const diagnosticoCompleto = definirHerramienta({
  nombre: 'diagnostico_completo',
  titulo: 'Diagnóstico completo',
  descripcion:
    'Revisa de una vez todo lo necesario para firmar: AutoFirma y su Java, lectores de tarjetas, controladores del DNIe, certificados raíz, navegadores y hora del sistema. ' +
    'Da un informe con semáforo (verde, ámbar, rojo) y los pasos para arreglar cada fallo. Solo lee; no cambia nada ni pide PIN. ' +
    'Si las consultas están activadas en la configuración, se conecta al repositorio oficial de AutoFirma en GitHub (para ver si hay versión nueva) y a un servidor de hora; no envía datos personales.',
  tipo: 'lectura',
  usa_red: true,
  entrada: {},
  salida: {
    estado_general: z.enum(SEMAFOROS),
    sistema: z.string(),
    recuento: z.object({
      verde: z.number(),
      ambar: z.number(),
      rojo: z.number(),
      gris: z.number(),
    }),
    comprobaciones: z.array(esquemaComprobacion),
    problemas: z.array(z.enum(CODIGOS_PROBLEMA)),
    avisos_configuracion: z.array(z.string()),
  },
  async ejecutar(_argumentos, contexto) {
    const comprobaciones = await diagnosticar(contexto);
    const recuento = { verde: 0, ambar: 0, rojo: 0, gris: 0 };
    for (const c of comprobaciones) recuento[c.estado]++;
    const problemas = [...new Set(comprobaciones.flatMap((c) => c.problemas))] as CodigoProblema[];
    // Primero lo grave.
    const gravedad = (codigo: CodigoProblema) =>
      comprobaciones.some((c) => c.estado === 'rojo' && c.problemas.includes(codigo)) ? 0 : 1;
    problemas.sort((a, b) => gravedad(a) - gravedad(b));

    const estadoGeneral = peor(
      ...comprobaciones.map((c) => (c.estado === 'gris' ? 'verde' : c.estado)),
    );
    const sistema = NOMBRE_SISTEMA[contexto.plataforma.sistema];
    const conclusion =
      estadoGeneral === 'verde'
        ? 'Todo lo comprobado está bien.'
        : estadoGeneral === 'ambar'
          ? 'Funciona, pero hay puntos que conviene revisar.'
          : 'Hay problemas que pueden impedir firmar.';

    const lineas = [
      `# Diagnóstico del equipo (${sistema})`,
      '',
      `${ICONO[estadoGeneral]} ${conclusion}`,
      '',
      ...comprobaciones.map(textoComprobacion),
    ];
    if (problemas.length > 0) {
      lineas.push('', '# Cómo arreglarlo', '');
      for (const codigo of problemas)
        lineas.push(textoGuia(codigo, contexto.plataforma.sistema), '');
    }
    const avisos = contexto.configuracion.avisos;
    if (avisos.length > 0)
      lineas.push('', 'Avisos de la configuración:', ...avisos.map((a) => `- ${a}`));

    return {
      texto: lineas.join('\n').trim(),
      datos: {
        estado_general: estadoGeneral,
        sistema,
        recuento,
        comprobaciones,
        problemas,
        avisos_configuracion: avisos,
      },
    };
  },
});
