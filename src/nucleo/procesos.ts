import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { ErrorExplicado } from './errores.js';

/**
 * Único punto por el que el servidor ejecuta programas externos.
 *
 * Normas (ver CLAUDE.md):
 * - Nunca `shell: true`: los argumentos van en una lista y no se interpretan.
 * - Siempre con tiempo límite.
 * - Nunca se pasan el PIN ni contraseñas de certificados por argumentos, entorno ni
 *   entrada estándar. Las claves de los canales de aviso solo van, por la entrada
 *   estándar, al almacén de claves del sistema (src/plataforma/secretos.ts).
 */

export interface OpcionesProceso {
  /** Tiempo máximo en milisegundos. Por defecto, 20 segundos. */
  tiempoLimiteMs?: number;
  /** Texto que se escribe en la entrada estándar del programa. */
  entrada?: string;
  /** Carpeta de trabajo. */
  directorio?: string;
  /** Variables de entorno adicionales. */
  entorno?: Record<string, string>;
  /**
   * Deja que el programa muestre sus ventanas (por ejemplo, la de AutoFirma para
   * elegir certificado y la del PIN). Por defecto se ocultan.
   */
  ventanasVisibles?: boolean;
}

export interface ResultadoProceso {
  /** Código de salida, o `null` si el programa no terminó por sí mismo. */
  codigo: number | null;
  salida: string;
  errores: string;
  /** `true` si se cortó por superar el tiempo límite. */
  agotado: boolean;
}

const TAMANO_MAXIMO_SALIDA = 32 * 1024 * 1024;

export function ejecutar(
  programa: string,
  argumentos: readonly string[],
  opciones: OpcionesProceso = {},
): Promise<ResultadoProceso> {
  const tiempoLimite = opciones.tiempoLimiteMs ?? 20_000;

  return new Promise((resolver, rechazar) => {
    let hijo: ReturnType<typeof spawn>;
    try {
      hijo = spawn(programa, [...argumentos], {
        shell: false,
        windowsHide: !opciones.ventanasVisibles,
        cwd: opciones.directorio,
        env: opciones.entorno ? { ...process.env, ...opciones.entorno } : process.env,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (error) {
      rechazar(errorDeArranque(programa, error));
      return;
    }

    const salida: Buffer[] = [];
    const errores: Buffer[] = [];
    let tamano = 0;
    let agotado = false;

    const temporizador = setTimeout(() => {
      agotado = true;
      hijo.kill();
    }, tiempoLimite);

    const recoger = (destino: Buffer[]) => (trozo: Buffer) => {
      tamano += trozo.length;
      if (tamano > TAMANO_MAXIMO_SALIDA) {
        hijo.kill();
        return;
      }
      destino.push(trozo);
    };
    hijo.stdout?.on('data', recoger(salida));
    hijo.stderr?.on('data', recoger(errores));

    hijo.on('error', (error) => {
      clearTimeout(temporizador);
      rechazar(errorDeArranque(programa, error));
    });

    hijo.on('close', (codigo) => {
      clearTimeout(temporizador);
      resolver({
        codigo,
        salida: Buffer.concat(salida).toString('utf8'),
        errores: Buffer.concat(errores).toString('utf8'),
        agotado,
      });
    });

    if (opciones.entrada !== undefined) {
      hijo.stdin?.end(opciones.entrada, 'utf8');
    } else {
      hijo.stdin?.end();
    }
  });
}

/**
 * Abre un programa en la pantalla de la persona sin esperar a que se cierre
 * (por ejemplo, Firefox en sus ajustes). Sin shell y sin entrada ni salida.
 */
export function lanzar(programa: string, argumentos: readonly string[]): Promise<void> {
  return new Promise((resolver, rechazar) => {
    let hijo: ReturnType<typeof spawn>;
    try {
      hijo = spawn(programa, [...argumentos], { shell: false, detached: true, stdio: 'ignore' });
    } catch (error) {
      rechazar(errorDeArranque(programa, error));
      return;
    }
    hijo.once('error', (error) => rechazar(errorDeArranque(programa, error)));
    hijo.once('spawn', () => {
      hijo.unref();
      resolver();
    });
  });
}

/**
 * Busca un programa en las carpetas del PATH (y en las adicionales que se indiquen).
 * Devuelve su ruta completa o `null`. Solo para macOS y Linux.
 */
export async function buscarPrograma(
  nombre: string,
  adicionales: readonly string[] = [],
  entorno: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  const carpetas = [...(entorno.PATH ?? '').split(':').filter(Boolean), ...adicionales];
  for (const carpeta of carpetas) {
    const ruta = join(carpeta, nombre);
    try {
      await access(ruta, constants.X_OK);
      return ruta;
    } catch {
      // Se prueba la siguiente carpeta.
    }
  }
  return null;
}

function errorDeArranque(programa: string, error: unknown): ErrorExplicado {
  const codigo = (error as { code?: unknown } | null)?.code;
  if (codigo === 'ENOENT') {
    return new ErrorExplicado(
      `No se encuentra el programa «${programa}».`,
      'Comprueba que está instalado.',
      { cause: error },
    );
  }
  return new ErrorExplicado(`No se ha podido ejecutar «${programa}».`, undefined, { cause: error });
}

/** Ruta absoluta de Windows PowerShell 5.1, para no depender del PATH. */
export function rutaPowerShell(): string {
  const raiz = process.env.SystemRoot ?? process.env.windir ?? 'C:\\Windows';
  return join(raiz, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

const PREAMBULO_POWERSHELL = [
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
].join('\n');

/** Límite práctico: la línea de órdenes de Windows admite 32 767 caracteres. */
const LONGITUD_MAXIMA_SCRIPT = 12_000;

/**
 * Ejecuta un script de PowerShell y devuelve su salida.
 * El script se pasa codificado (`-EncodedCommand`) para que no haya problemas de comillas.
 */
export async function ejecutarPowerShell(
  script: string,
  opciones: OpcionesProceso = {},
): Promise<ResultadoProceso> {
  const completo = `${PREAMBULO_POWERSHELL}\n${script}`;
  if (completo.length > LONGITUD_MAXIMA_SCRIPT) {
    throw new Error(`Script de PowerShell demasiado largo (${completo.length} caracteres).`);
  }
  const codificado = Buffer.from(completo, 'utf16le').toString('base64');
  return ejecutar(
    rutaPowerShell(),
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-OutputFormat',
      'Text',
      '-EncodedCommand',
      codificado,
    ],
    opciones,
  );
}

/**
 * Ejecuta un script de PowerShell que escribe JSON (con `ConvertTo-Json`) y lo interpreta.
 * Devuelve `null` si el script no escribe nada.
 */
export async function ejecutarPowerShellJson<T>(
  script: string,
  opciones: OpcionesProceso = {},
): Promise<T | null> {
  const resultado = await ejecutarPowerShell(script, opciones);
  if (resultado.agotado) {
    throw new ErrorExplicado(
      'Windows ha tardado demasiado en responder a la consulta.',
      'Vuelve a intentarlo dentro de un momento. Si se repite, reinicia el equipo.',
    );
  }
  if (resultado.codigo !== 0) {
    throw new ErrorExplicado(
      `La consulta a Windows ha fallado: ${resumirErrorPowerShell(resultado.errores)}`,
    );
  }
  const texto = resultado.salida.replace(/^\uFEFF/, '').trim();
  if (texto === '') return null;
  try {
    return JSON.parse(texto) as T;
  } catch (error) {
    throw new ErrorExplicado('Windows ha devuelto una respuesta que no se entiende.', undefined, {
      cause: error,
    });
  }
}

function resumirErrorPowerShell(errores: string): string {
  const limpio = errores
    .split(/\r?\n/)
    .map((linea) => linea.trim())
    .filter((linea) => linea !== '' && !linea.startsWith('#< CLIXML'))
    .slice(0, 3)
    .join(' ');
  return limpio === '' ? 'sin detalle' : limpio.slice(0, 400);
}
