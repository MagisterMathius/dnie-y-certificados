import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { ErrorExplicado } from '../nucleo/errores.js';
import {
  buscarPrograma,
  ejecutar,
  ejecutarPowerShell,
  ejecutarPowerShellJson,
} from '../nucleo/procesos.js';

/**
 * Almacén de claves de los canales de aviso (tokens, contraseñas de aplicación).
 * Nunca las pide ni las devuelve una herramienta MCP: las guarda la persona desde
 * su terminal y solo las lee el envío de avisos. Nunca guarda el PIN ni contraseñas
 * de certificados.
 *
 * - Windows: Administrador de credenciales (CredWriteW / CredReadW / CredDeleteW de
 *   advapi32, credencial genérica persistente para el usuario:
 *   https://learn.microsoft.com/windows/win32/api/wincred/ns-wincred-credentialw).
 * - macOS: Llavero, con «security» (experimental).
 * - Linux: libsecret con «secret-tool»; si no hay, un archivo solo legible por la
 *   persona (permisos 600) junto a la configuración (experimental).
 *
 * El valor nunca va en los argumentos de un programa (se verían en la lista de
 * procesos): va por la entrada estándar.
 */

export interface AlmacenSecretos {
  /** Nombre del almacén para los mensajes («Administrador de credenciales de Windows»…). */
  nombre: string;
  guardar(cuenta: string, valor: string): Promise<void>;
  leer(cuenta: string): Promise<string | null>;
  borrar(cuenta: string): Promise<boolean>;
}

export const SERVICIO_SECRETOS = 'dnie-y-certificados';

/** Las cuentas las crea el propio servidor: letras, números, «:», «_» y «-». */
function comprobarCuenta(cuenta: string): void {
  if (!/^[a-z0-9:_-]{1,100}$/i.test(cuenta))
    throw new Error(`Nombre de clave no válido: ${cuenta}`);
}

const SCRIPT_CREDENCIALES = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class AlmacenDnie {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredWriteW(ref CREDENTIAL c, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredReadW(string target, int type, int flags, out IntPtr c);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredDeleteW(string target, int type, int flags);
  [DllImport("advapi32.dll")]
  static extern void CredFree(IntPtr p);
  public static void Guardar(string destino, string valor) {
    byte[] datos = Encoding.Unicode.GetBytes(valor);
    CREDENTIAL c = new CREDENTIAL();
    c.Type = 1; c.Persist = 2; c.TargetName = destino; c.UserName = "${SERVICIO_SECRETOS}";
    c.CredentialBlobSize = datos.Length;
    c.CredentialBlob = Marshal.AllocHGlobal(datos.Length);
    Marshal.Copy(datos, 0, c.CredentialBlob, datos.Length);
    try { if (!CredWriteW(ref c, 0)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); }
    finally { Marshal.FreeHGlobal(c.CredentialBlob); }
  }
  public static string Leer(string destino) {
    IntPtr p;
    if (!CredReadW(destino, 1, 0, out p)) return null;
    try {
      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
      return Marshal.PtrToStringUni(c.CredentialBlob, c.CredentialBlobSize / 2);
    } finally { CredFree(p); }
  }
  public static bool Borrar(string destino) { return CredDeleteW(destino, 1, 0); }
}
'@
`;

/** Script de PowerShell para una operación (la cuenta ya está comprobada: sin comillas). */
export function scriptCredenciales(
  operacion: 'guardar' | 'leer' | 'borrar',
  cuenta: string,
): string {
  comprobarCuenta(cuenta);
  const destino = `'${SERVICIO_SECRETOS}:${cuenta}'`;
  const orden = {
    // El valor llega en Base64 (solo ASCII) para no depender de la codificación de la consola.
    guardar: `[AlmacenDnie]::Guardar(${destino}, [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())))`,
    leer: `@{ valor = [AlmacenDnie]::Leer(${destino}) } | ConvertTo-Json -Compress`,
    borrar: `@{ borrada = [AlmacenDnie]::Borrar(${destino}) } | ConvertTo-Json -Compress`,
  }[operacion];
  return `${SCRIPT_CREDENCIALES}\n${orden}`;
}

function almacenWindows(): AlmacenSecretos {
  return {
    nombre: 'Administrador de credenciales de Windows',
    async guardar(cuenta, valor) {
      const r = await ejecutarPowerShell(scriptCredenciales('guardar', cuenta), {
        entrada: Buffer.from(valor, 'utf8').toString('base64'),
      });
      if (r.codigo !== 0) {
        throw new ErrorExplicado(
          'No he podido guardar la clave en el Administrador de credenciales de Windows.',
          'Vuelve a intentarlo; si sigue fallando, revisa que tu usuario puede guardar credenciales.',
        );
      }
    },
    async leer(cuenta) {
      return (
        (await ejecutarPowerShellJson<{ valor: string | null }>(scriptCredenciales('leer', cuenta)))
          ?.valor ?? null
      );
    },
    async borrar(cuenta) {
      return (
        (await ejecutarPowerShellJson<{ borrada: boolean }>(scriptCredenciales('borrar', cuenta)))
          ?.borrada ?? false
      );
    },
  };
}

function almacenMacos(): AlmacenSecretos {
  const security = '/usr/bin/security';
  return {
    nombre: 'Llavero de macOS',
    async guardar(cuenta, valor) {
      comprobarCuenta(cuenta);
      // «security -i» lee la orden de la entrada estándar; el valor va en Base64 para
      // que no lo rompan comillas ni espacios.
      const codificado = Buffer.from(valor, 'utf8').toString('base64');
      const r = await ejecutar(security, ['-i'], {
        entrada: `add-generic-password -U -a ${cuenta} -s ${SERVICIO_SECRETOS} -w ${codificado}\n`,
      });
      if (r.codigo !== 0) {
        throw new ErrorExplicado(
          'No he podido guardar la clave en el Llavero.',
          'Vuelve a intentarlo.',
        );
      }
    },
    async leer(cuenta) {
      comprobarCuenta(cuenta);
      const r = await ejecutar(security, [
        'find-generic-password',
        '-a',
        cuenta,
        '-s',
        SERVICIO_SECRETOS,
        '-w',
      ]);
      return r.codigo === 0 ? Buffer.from(r.salida.trim(), 'base64').toString('utf8') : null;
    },
    async borrar(cuenta) {
      comprobarCuenta(cuenta);
      const r = await ejecutar(security, [
        'delete-generic-password',
        '-a',
        cuenta,
        '-s',
        SERVICIO_SECRETOS,
      ]);
      return r.codigo === 0;
    },
  };
}

function almacenSecretTool(programa: string): AlmacenSecretos {
  const atributos = (cuenta: string) => ['servicio', SERVICIO_SECRETOS, 'cuenta', cuenta];
  return {
    nombre: 'almacén de claves del escritorio (libsecret)',
    async guardar(cuenta, valor) {
      comprobarCuenta(cuenta);
      const r = await ejecutar(
        programa,
        ['store', '--label', `DNIe y Certificados (${cuenta})`, ...atributos(cuenta)],
        { entrada: valor },
      );
      if (r.codigo !== 0) {
        throw new ErrorExplicado(
          'No he podido guardar la clave con «secret-tool».',
          'Comprueba que el almacén de claves de tu escritorio está desbloqueado.',
        );
      }
    },
    async leer(cuenta) {
      comprobarCuenta(cuenta);
      const r = await ejecutar(programa, ['lookup', ...atributos(cuenta)]);
      return r.codigo === 0 && r.salida !== '' ? r.salida : null;
    },
    async borrar(cuenta) {
      comprobarCuenta(cuenta);
      return (await ejecutar(programa, ['clear', ...atributos(cuenta)])).codigo === 0;
    },
  };
}

/** Archivo con permisos 600 (solo la persona): para Linux sin almacén de claves. */
export function almacenArchivo(ruta: string): AlmacenSecretos {
  async function leerTodo(): Promise<Record<string, string>> {
    try {
      return JSON.parse(await readFile(ruta, 'utf8')) as Record<string, string>;
    } catch {
      return {};
    }
  }
  async function escribirTodo(datos: Record<string, string>) {
    await mkdir(dirname(ruta), { recursive: true });
    await writeFile(`${ruta}.tmp`, `${JSON.stringify(datos, null, 2)}\n`, { mode: 0o600 });
    await chmod(`${ruta}.tmp`, 0o600).catch(() => undefined);
    await rename(`${ruta}.tmp`, ruta);
  }
  return {
    nombre: `archivo protegido ${ruta}`,
    async guardar(cuenta, valor) {
      comprobarCuenta(cuenta);
      await escribirTodo({ ...(await leerTodo()), [cuenta]: valor });
    },
    async leer(cuenta) {
      comprobarCuenta(cuenta);
      return (await leerTodo())[cuenta] ?? null;
    },
    async borrar(cuenta) {
      comprobarCuenta(cuenta);
      const datos = await leerTodo();
      if (!(cuenta in datos)) return false;
      delete datos[cuenta];
      await escribirTodo(datos);
      return true;
    },
  };
}

/** El almacén de este sistema; `rutaArchivo` es la alternativa en Linux sin almacén. */
export async function almacenDelSistema(rutaArchivo: string): Promise<AlmacenSecretos> {
  if (process.platform === 'win32') return almacenWindows();
  if (process.platform === 'darwin') return almacenMacos();
  const secretTool = await buscarPrograma('secret-tool');
  return secretTool ? almacenSecretTool(secretTool) : almacenArchivo(rutaArchivo);
}
