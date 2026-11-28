import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import initSqlJs, { type SqlJsStatic } from 'sql.js';

/**
 * Certificados del almacén propio de Firefox (NSS: cert9.db y key4.db).
 *
 * Se leen con SQLite compilado a WebAssembly (sql.js): no hay nada que compilar al
 * instalar. Solo se leen objetos públicos: el certificado (CKA_VALUE) y su
 * identificador (CKA_ID). De key4.db solo se mira si existe una clave privada con
 * ese mismo identificador; nunca la clave en sí. Si Firefox tiene contraseña
 * maestra, nada de esto la necesita.
 *
 * Columnas: NSS guarda cada atributo PKCS#11 en la columna «a» + su código en
 * hexadecimal (CKA_CLASS = a0, CKA_VALUE = a11, CKA_ID = a102), y los números
 * como 4 bytes big-endian (CKO_CERTIFICATE = 1, CKO_PRIVATE_KEY = 3).
 */

const require = createRequire(import.meta.url);
let cargador: Promise<SqlJsStatic> | undefined;

function sqlite(): Promise<SqlJsStatic> {
  cargador ??= initSqlJs({
    locateFile: (archivo: string) => require.resolve(`sql.js/dist/${archivo}`),
  });
  return cargador;
}

const CLASE_CERTIFICADO = "X'00000001'";
const CLASE_CLAVE_PRIVADA = "X'00000003'";

export interface CertificadoFirefox {
  der: Uint8Array;
  tiene_clave_privada: boolean;
}

function aHex(datos: unknown): string | null {
  return datos instanceof Uint8Array ? Buffer.from(datos).toString('hex') : null;
}

async function leerBaseDeDatos(ruta: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(ruta));
  } catch {
    return null;
  }
}

/** Certificados de un perfil de Firefox. Lista vacía si el perfil no tiene almacén. */
export async function certificadosFirefox(rutaPerfil: string): Promise<CertificadoFirefox[]> {
  const [cert9, key4] = await Promise.all([
    leerBaseDeDatos(join(rutaPerfil, 'cert9.db')),
    leerBaseDeDatos(join(rutaPerfil, 'key4.db')),
  ]);
  if (!cert9) return [];
  const SQL = await sqlite();

  const conClave = new Set<string>();
  if (key4) {
    const claves = new SQL.Database(key4);
    try {
      const filas = claves.exec(`SELECT a102 FROM nssPrivate WHERE a0 = ${CLASE_CLAVE_PRIVADA}`);
      for (const fila of filas[0]?.values ?? []) {
        const id = aHex(fila[0]);
        if (id) conClave.add(id);
      }
    } catch {
      // Un key4.db con otro formato no impide leer los certificados.
    } finally {
      claves.close();
    }
  }

  const certificados = new SQL.Database(cert9);
  try {
    const filas = certificados.exec(
      `SELECT a11, a102 FROM nssPublic WHERE a0 = ${CLASE_CERTIFICADO}`,
    );
    return (filas[0]?.values ?? [])
      .filter((fila) => fila[0] instanceof Uint8Array)
      .map((fila) => {
        const id = aHex(fila[1]);
        return {
          der: new Uint8Array(fila[0] as Uint8Array),
          tiene_clave_privada: id !== null && conClave.has(id),
        };
      });
  } catch {
    return [];
  } finally {
    certificados.close();
  }
}
