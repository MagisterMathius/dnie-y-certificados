import { rutaSecretosArchivo } from './avisos/canales.js';
import { preguntar } from './cli-canales.js';
import type { ConfiguracionCargada } from './nucleo/configuracion.js';
import {
  CUENTA_TOKEN_PAPERLESS,
  guardarUrlPaperless,
  leerUrlPaperless,
  probarPaperless,
  rutaPaperless,
  validarUrlPaperless,
} from './nucleo/paperless.js';
import { almacenDelSistema } from './plataforma/secretos.js';

/**
 * Configuración de Paperless-ngx desde la terminal. El token se escribe aquí, sin
 * que se vea en pantalla, y va directo al almacén de claves del sistema: nunca
 * pasa por Claude ni por el servidor MCP.
 */

export const AYUDA_PAPERLESS = `Paperless-ngx (para archivar justificantes y documentos firmados):
  dnie-y-certificados paperless configurar   Pide la dirección y el token y comprueba que funcionan.
  dnie-y-certificados paperless estado       Muestra la dirección configurada y si hay token.
  dnie-y-certificados paperless probar       Comprueba la conexión (no envía documentos).
  dnie-y-certificados paperless quitar       Borra la dirección y el token.`;

function escribir(texto: string): void {
  process.stdout.write(`${texto}\n`);
}

export async function ordenPaperless(
  configuracion: ConfiguracionCargada,
  orden: string | undefined,
): Promise<number> {
  const ruta = rutaPaperless(configuracion);
  const almacen = await almacenDelSistema(rutaSecretosArchivo(configuracion));
  const url = await leerUrlPaperless(ruta);

  switch (orden) {
    case 'configurar': {
      escribir(
        'La dirección es la de tu Paperless (por ejemplo https://paperless.example.org o http://192.168.1.10:8000).\nEl token se crea en Paperless, en «Mi perfil»; no se verá mientras lo escribes.',
      );
      const nueva = validarUrlPaperless(await preguntar('Dirección de Paperless'));
      const token = await preguntar('Token de la API', true);
      if (!/^[A-Za-z0-9._-]{10,200}$/.test(token)) {
        escribir('Ese token no tiene el formato esperado: no he guardado nada.');
        return 1;
      }
      await probarPaperless({ url: nueva, token, pedir: fetch });
      await guardarUrlPaperless(ruta, nueva);
      await almacen.guardar(CUENTA_TOKEN_PAPERLESS, token);
      escribir(`Conexión comprobada. Dirección guardada en ${ruta} y token en ${almacen.nombre}.`);
      if (!configuracion.configuracion.red.paperless) {
        escribir(
          'Atención: «red.paperless» está desactivado en la configuración; no se enviará nada.',
        );
      }
      return 0;
    }
    case 'estado':
    case undefined: {
      const token = await almacen.leer(CUENTA_TOKEN_PAPERLESS);
      escribir(url ? `Dirección: ${url}` : 'Paperless no está configurado.');
      escribir(token ? `Token: guardado en ${almacen.nombre}.` : 'Token: no hay.');
      if (!url || !token) escribir(`\n${AYUDA_PAPERLESS}`);
      return 0;
    }
    case 'probar': {
      const token = await almacen.leer(CUENTA_TOKEN_PAPERLESS);
      if (!url || !token) {
        escribir('Paperless no está configurado. Usa «dnie-y-certificados paperless configurar».');
        return 1;
      }
      await probarPaperless({ url, token, pedir: fetch });
      escribir(`Conexión con ${new URL(url).host} correcta.`);
      return 0;
    }
    case 'quitar': {
      await guardarUrlPaperless(ruta, null);
      const borrado = await almacen.borrar(CUENTA_TOKEN_PAPERLESS);
      escribir(
        borrado ? 'Dirección y token de Paperless borrados.' : 'Dirección borrada; no había token.',
      );
      return 0;
    }
    default:
      process.stderr.write(`Orden de Paperless desconocida: ${orden}\n\n${AYUDA_PAPERLESS}\n`);
      return 64;
  }
}
