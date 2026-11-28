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
  dnie-y-certificados --version       Muestra la versión.
  dnie-y-certificados --ayuda         Muestra esta ayuda.
`;

function escribir(texto: string): void {
  process.stdout.write(`${texto}\n`);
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
      default:
        process.stderr.write(`Orden desconocida: ${orden}\n\n${AYUDA}`);
        return 64;
    }
  } catch (error) {
    process.stderr.write(`${textoDeError(error)}\n`);
    return 1;
  }
}
