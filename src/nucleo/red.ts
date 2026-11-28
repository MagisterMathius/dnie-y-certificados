import { createSocket } from 'node:dgram';
import { ErrorExplicado } from './errores.js';
import { compararVersiones, VERSION } from './version.js';

/**
 * Consultas de red. Solo las declaradas en PRIVACIDAD.md, y cada una se puede
 * desactivar en la configuración. Ninguna envía datos personales.
 */

const AGENTE = `dnie-y-certificados/${VERSION}`;

async function pedirJson<T>(url: string, tiempoLimiteMs = 8_000): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      headers: { 'User-Agent': AGENTE, Accept: 'application/json' },
      signal: AbortSignal.timeout(tiempoLimiteMs),
    });
  } catch (error) {
    throw new ErrorExplicado(
      `No se ha podido conectar con ${new URL(url).host}.`,
      'Comprueba la conexión a internet.',
      { cause: error },
    );
  }
  if (!respuesta.ok) {
    throw new ErrorExplicado(
      `${new URL(url).host} ha respondido con un error (${respuesta.status}).`,
    );
  }
  return (await respuesta.json()) as T;
}

/** Repositorio oficial de AutoFirma (Gobierno de España, CTT). */
export const REPOSITORIO_AUTOFIRMA = 'https://github.com/ctt-gob-es/clienteafirma';

/** Elige la versión más alta de una lista de etiquetas, sin versiones de prueba (RC, beta…). */
export function versionMasAlta(etiquetas: string[]): string | null {
  const versiones = etiquetas
    .map((e) => e.trim().match(/^v?(\d+(?:\.\d+)*)$/i)?.[1])
    .filter((v): v is string => v !== undefined);
  if (versiones.length === 0) return null;
  return versiones.sort(compararVersiones).at(-1) ?? null;
}

/**
 * Última versión publicada de AutoFirma, según las etiquetas del repositorio oficial.
 * Envía solo una petición anónima a la API pública de GitHub.
 */
export async function ultimaVersionAutofirma(): Promise<string | null> {
  const etiquetas = await pedirJson<{ name: string }[]>(
    'https://api.github.com/repos/ctt-gob-es/clienteafirma/tags?per_page=100',
  );
  return versionMasAlta(etiquetas.map((e) => e.name));
}

/** Segundos entre el 1 de enero de 1900 (época NTP) y el 1 de enero de 1970. */
const DESFASE_EPOCA_NTP = 2_208_988_800;

function leerMarcaNtp(datos: Buffer, posicion: number): number {
  const segundos = datos.readUInt32BE(posicion);
  const fraccion = datos.readUInt32BE(posicion + 4);
  return (segundos - DESFASE_EPOCA_NTP) * 1000 + (fraccion * 1000) / 2 ** 32;
}

/**
 * Diferencia entre el reloj del equipo y un servidor de hora (SNTP, RFC 4330).
 * Positiva si el equipo va adelantado. Solo se envía un paquete NTP vacío.
 */
export function desfaseReloj(servidor: string, tiempoLimiteMs = 4_000): Promise<number> {
  return new Promise((resolver, rechazar) => {
    const socket = createSocket('udp4');
    const peticion = Buffer.alloc(48);
    peticion[0] = 0x23; // LI = 0, versión 4, modo cliente.
    let enviado = 0;

    const temporizador = setTimeout(() => {
      socket.close();
      rechazar(
        new ErrorExplicado(
          `El servidor de hora ${servidor} no ha respondido.`,
          'Puede que la red bloquee las consultas de hora (puerto UDP 123).',
        ),
      );
    }, tiempoLimiteMs);

    socket.once('error', (error) => {
      clearTimeout(temporizador);
      socket.close();
      rechazar(
        new ErrorExplicado(
          `No se ha podido consultar el servidor de hora ${servidor}.`,
          undefined,
          {
            cause: error,
          },
        ),
      );
    });

    socket.once('message', (respuesta) => {
      const recibido = Date.now();
      clearTimeout(temporizador);
      socket.close();
      if (respuesta.length < 48) {
        rechazar(new ErrorExplicado(`Respuesta no válida del servidor de hora ${servidor}.`));
        return;
      }
      const recepcionServidor = leerMarcaNtp(respuesta, 32);
      const envioServidor = leerMarcaNtp(respuesta, 40);
      const desfaseServidor = (recepcionServidor - enviado + (envioServidor - recibido)) / 2;
      resolver(-desfaseServidor);
    });

    enviado = Date.now();
    socket.send(peticion, 123, servidor);
  });
}
