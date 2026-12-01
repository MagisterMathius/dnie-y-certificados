import { comprobarAvisos, textoPlazoAviso } from './avisos/comprobar.js';
import { ordenComprobarAvisos } from './avisos/tarea.js';
import { AYUDA_CANALES, ordenCanales } from './cli-canales.js';
import { AYUDA_PAPERLESS, ordenPaperless } from './cli-paperless.js';
import { avisosProbar } from './herramientas/avisos/acciones.js';
import { avisosEstado } from './herramientas/avisos/avisos_estado.js';
import { lineasTarea } from './herramientas/avisos/comun.js';
import { diagnosticoCompleto } from './herramientas/diagnostico/diagnostico_completo.js';
import { rutaConfiguracion } from './nucleo/configuracion.js';
import { textoDeError } from './nucleo/errores.js';
import { VERSION } from './nucleo/version.js';
import { crearContexto } from './servidor.js';

/**
 * Órdenes para usar sin Claude, desde una terminal o una tarea programada.
 * Escriben en la salida estándar solo cuando no hay servidor MCP en marcha.
 */

const AYUDA = `DNIe y Certificados ${VERSION}

Uso:
  dnie-y-certificados                 Arranca el servidor MCP (lo hace Claude por ti).
  dnie-y-certificados diagnostico     Muestra el diagnóstico completo del equipo.
  dnie-y-certificados configuracion   Indica dónde está el archivo de configuración.
  dnie-y-certificados avisos comprobar   Revisa las caducidades y avisa en pantalla (lo usa la tarea programada).
  dnie-y-certificados avisos estado      Dice si los avisos están programados y de qué avisaría hoy.
  dnie-y-certificados avisos probar      Muestra un aviso de prueba en pantalla.
  dnie-y-certificados avisos programar   Programa la revisión semanal (lunes a las 10:00).
  dnie-y-certificados avisos quitar      Quita la revisión semanal.
  dnie-y-certificados --version       Muestra la versión.
  dnie-y-certificados --ayuda         Muestra esta ayuda.


${AYUDA_CANALES}

${AYUDA_PAPERLESS}`;

function escribir(texto: string): void {
  process.stdout.write(`${texto}\n`);
}

/**
 * Órdenes de avisos. «programar» y «quitar» no piden confirmación en una ventana:
 * quien las escribe en su terminal ya está decidiendo. Desde Claude se usan las
 * herramientas, que sí la piden.
 */
async function ordenAvisos(orden: string | undefined): Promise<number> {
  const contexto = await crearContexto();
  switch (orden) {
    case 'comprobar': {
      const r = await comprobarAvisos(contexto, { guardar: true, notificar: true });
      escribir(
        r.avisos.length === 0
          ? 'Revisión hecha: ningún certificado ha alcanzado un plazo de aviso nuevo.'
          : `Revisión hecha. Avisos mostrados:\n${r.avisos.map((a) => `- ${a.descripcion}: ${textoPlazoAviso(a)}`).join('\n')}`,
      );
      return 0;
    }
    case 'estado': {
      escribir((await avisosEstado.ejecutar({}, contexto)).texto);
      return 0;
    }
    case 'probar': {
      escribir((await avisosProbar.ejecutar({}, contexto)).texto);
      return 0;
    }
    case 'programar': {
      await contexto.plataforma.programarTareaAvisos(ordenComprobarAvisos(), 'lunes', '10:00');
      escribir(lineasTarea(await contexto.plataforma.estadoTareaAvisos()).join('\n'));
      return 0;
    }
    case 'quitar': {
      const quitada = await contexto.plataforma.quitarTareaAvisos();
      escribir(quitada ? 'Tarea de avisos quitada.' : 'La tarea de avisos no existía.');
      return 0;
    }
    default:
      process.stderr.write(`Orden de avisos desconocida: ${orden ?? '(ninguna)'}\n\n${AYUDA}`);
      return 64;
  }
}

export async function ejecutarCli(argumentos: string[]): Promise<number> {
  const [orden] = argumentos;
  try {
    switch (orden) {
      case '--version':
      case '-v':
        escribir(VERSION);
        return 0;
      case '--ayuda':
      case '--help':
      case '-h':
        escribir(AYUDA);
        return 0;
      case 'configuracion':
        escribir(rutaConfiguracion());
        return 0;
      case 'diagnostico': {
        const resultado = await diagnosticoCompleto.ejecutar({}, await crearContexto());
        escribir(resultado.texto);
        return resultado.datos.estado_general === 'rojo' ? 2 : 0;
      }
      case 'avisos':
        return await ordenAvisos(argumentos[1]);
      case 'canales': {
        const contexto = await crearContexto();
        return await ordenCanales(contexto.configuracion, argumentos[1], argumentos.slice(2));
      }
      case 'paperless': {
        const contexto = await crearContexto();
        return await ordenPaperless(contexto.configuracion, argumentos[1]);
      }
      default:
        process.stderr.write(`Orden desconocida: ${orden}\n\n${AYUDA}`);
        return 64;
    }
  } catch (error) {
    process.stderr.write(`${textoDeError(error)}\n`);
    return 1;
  }
}
