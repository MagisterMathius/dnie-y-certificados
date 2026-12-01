import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DESCRIPCION_TAREA_AVISOS, NOMBRE_TAREA_AVISOS } from '../../avisos/tarea.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { ejecutar, ejecutarPowerShell, ejecutarPowerShellJson } from '../../nucleo/procesos.js';
import type {
  CertificadoAlmacen,
  EstadoDriversDnie,
  EstadoLectores,
  EstadoNavegadoresSistema,
  EstadoServicio,
  EstadoTareaAvisos,
  EstadoTarjeta,
  InfoJava,
  Lector,
  Navegador,
  Plataforma,
  ProgramaInstalado,
  RaizInstalada,
  SincronizacionHora,
  UbicacionAutofirma,
} from '../tipos.js';
import {
  DIA_POWERSHELL,
  SCRIPT_CERTIFICADOS_PERSONALES,
  SCRIPT_DRIVERS_DNIE,
  SCRIPT_HORA,
  SCRIPT_LECTORES,
  SCRIPT_NAVEGADORES,
  SCRIPT_PROGRAMAS,
  SCRIPT_RAICES,
  scriptAbrirGestor,
  scriptConfirmar,
  scriptEliminarCertificado,
  scriptEstadoTarea,
  scriptNotificar,
  scriptProgramarTarea,
  scriptQuitarTarea,
  scriptVersionArchivo,
} from './scripts.js';

/** Código de Windows para «la tarea aún no se ha ejecutado» (SCHED_S_TASK_HAS_NOT_RUN). */
const TAREA_SIN_EJECUTAR = 0x41303;

/** Pone comillas a un argumento si lleva espacios (las rutas de Windows no pueden llevar comillas). */
export function citarArgumento(argumento: string): string {
  return /\s/.test(argumento) ? `"${argumento}"` : argumento;
}

/** Rutas entre comillas o sueltas que aparecen en una línea de argumentos. */
export function rutasEnArgumentos(argumentos: string): string[] {
  const rutas: string[] = [];
  for (const parte of argumentos.matchAll(/"([^"]+)"|(\S+)/g)) {
    const valor = parte[1] ?? parte[2] ?? '';
    if (/^[a-z]:[\\/]/i.test(valor)) rutas.push(valor);
  }
  return rutas;
}

async function existe(ruta: string): Promise<boolean> {
  try {
    await access(ruta);
    return true;
  } catch {
    return false;
  }
}

/** Ejecuta una vez y reutiliza el resultado durante la vida del objeto. */
function unaVez<T>(funcion: () => Promise<T>): () => Promise<T> {
  let promesa: Promise<T> | undefined;
  return () => {
    promesa ??= funcion();
    return promesa;
  };
}

/** Banderas de `dwEventState` de WinSCard (winscard.h). */
const ESTADO_LECTOR = {
  vacio: 0x10,
  presente: 0x20,
  exclusivo: 0x80,
  mudo: 0x200,
} as const;

/** Códigos de WinSCard (winerror.h). */
const SCARD = {
  sinServicio: 0x8010001d,
  servicioParado: 0x8010001e,
  sinLectores: 0x8010002e,
} as const;

export function estadoTarjetaDesdeBanderas(banderas: number): EstadoTarjeta {
  if (banderas & ESTADO_LECTOR.mudo) return 'no_responde';
  if (banderas & ESTADO_LECTOR.presente) return 'presente';
  if (banderas & ESTADO_LECTOR.vacio) return 'vacio';
  return 'desconocido';
}

/** Normaliza versiones como «1.9.0.0» a «1.9». */
export function normalizarVersion(version: string | undefined | null): string | null {
  const limpia = version?.trim().match(/^\d+(\.\d+)*/)?.[0];
  if (!limpia) return null;
  return limpia.replace(/(\.0)+$/, '') || limpia;
}

/** Primer servidor de la lista de W32Time («time.windows.com,0x9 otro» → «time.windows.com»). */
export function servidorDeW32Time(valor: string | undefined): string | null {
  const primero = valor?.trim().split(/\s+/)[0]?.split(',')[0]?.trim();
  return primero ? primero : null;
}

function carpetasProgramas(): string[] {
  const candidatas = [
    process.env.ProgramW6432,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter((c): c is string => typeof c === 'string' && c !== '');
  return [...new Set(candidatas.map((c) => c.toLowerCase()))].map(
    (minusculas) => candidatas.find((c) => c.toLowerCase() === minusculas) ?? minusculas,
  );
}

interface LectoresBruto {
  servicio: EstadoServicio;
  codigo: number;
  lectores: { nombre: string; estado: number; atr: string }[] | null;
}

export function interpretarLectores(bruto: LectoresBruto): EstadoLectores {
  const codigo = bruto.codigo >>> 0;
  const lectores: Lector[] = (bruto.lectores ?? []).map((l) => {
    const lector: Lector = {
      nombre: l.nombre,
      tarjeta: estadoTarjetaDesdeBanderas(l.estado),
      en_uso_exclusivo: Boolean(l.estado & ESTADO_LECTOR.exclusivo),
    };
    if (l.atr) lector.atr = l.atr;
    return lector;
  });
  const resultado: EstadoLectores = { servicio: bruto.servicio, lectores };
  if (codigo === SCARD.sinServicio || codigo === SCARD.servicioParado) {
    // Windows para el servicio cuando no hay ningún lector conectado.
    resultado.problema = 'El servicio de tarjetas inteligentes de Windows no está en marcha.';
  } else if (codigo !== 0 && codigo !== SCARD.sinLectores) {
    resultado.problema = `Windows no ha podido consultar los lectores (código 0x${codigo.toString(16)}).`;
  }
  return resultado;
}

export function crearPlataformaWindows(): Plataforma {
  const programas = unaVez(async () => {
    const lista =
      await ejecutarPowerShellJson<{ nombre: string; version: string; editor: string }[]>(
        SCRIPT_PROGRAMAS,
      );
    return (lista ?? []).map((p) => {
      const programa: ProgramaInstalado = { nombre: p.nombre };
      if (p.version) programa.version = p.version;
      if (p.editor) programa.editor = p.editor;
      return programa;
    });
  });

  const localizarAutofirma = unaVez(async (): Promise<UbicacionAutofirma | null> => {
    for (const base of carpetasProgramas()) {
      for (const carpeta of [join(base, 'AutoFirma', 'AutoFirma'), join(base, 'AutoFirma')]) {
        const ejecutable = join(carpeta, 'Autofirma.exe');
        const lineaComandos = join(carpeta, 'AutofirmaCommandLine.exe');
        const hayEjecutable = await existe(ejecutable);
        const hayLinea = await existe(lineaComandos);
        if (!hayEjecutable && !hayLinea) continue;

        const registro = (await programas()).find((p) => /^autofirma/i.test(p.nombre));
        let versionArchivo: string | null = null;
        if (hayEjecutable) {
          const datos = await ejecutarPowerShellJson<{ producto: string; archivo: string }>(
            scriptVersionArchivo(ejecutable),
          ).catch(() => null);
          versionArchivo = normalizarVersion(datos?.producto || datos?.archivo);
        }
        const versionRegistro = normalizarVersion(registro?.version);
        // Se queda con la más precisa: «1.9.2» antes que «1.9».
        const version =
          versionArchivo && versionRegistro
            ? versionArchivo.length >= versionRegistro.length
              ? versionArchivo
              : versionRegistro
            : (versionArchivo ?? versionRegistro);

        const jre = join(carpeta, 'jre');
        const raiz = join(carpeta, 'Autofirma_ROOT.cer');
        return {
          carpeta,
          linea_comandos: hayLinea ? { programa: lineaComandos, argumentos: [] } : null,
          version,
          java_incluido: (await existe(join(jre, 'bin', 'java.exe'))) ? jre : null,
          certificado_raiz_local: (await existe(raiz)) ? raiz : null,
        };
      }
    }
    return null;
  });

  return {
    sistema: 'windows',

    programasRelacionados: programas,

    localizarAutofirma,

    async probarLineaComandosAutofirma(ubicacion) {
      if (!ubicacion.linea_comandos) return false;
      // «listaliases -help» solo muestra la ayuda: no abre almacenes ni pide PIN.
      const { programa, argumentos } = ubicacion.linea_comandos;
      const resultado = await ejecutar(programa, [...argumentos, 'listaliases', '-help'], {
        tiempoLimiteMs: 45_000,
      });
      return !resultado.agotado && /Sintaxis|listaliases/i.test(resultado.salida);
    },

    async javaDeAutofirma(ubicacion): Promise<InfoJava | null> {
      if (ubicacion?.java_incluido) {
        const info: InfoJava = {
          ruta: join(ubicacion.java_incluido, 'bin', 'java.exe'),
          version: null,
          proveedor: null,
          origen: 'autofirma',
        };
        try {
          const release = await readFile(join(ubicacion.java_incluido, 'release'), 'utf8');
          info.version = release.match(/^JAVA_VERSION="([^"]+)"/m)?.[1] ?? null;
          info.proveedor =
            release.match(/^IMPLEMENTOR_VERSION="([^"]+)"/m)?.[1] ??
            release.match(/^IMPLEMENTOR="([^"]+)"/m)?.[1] ??
            null;
        } catch {
          // Sin archivo «release», se deja sin versión.
        }
        return info;
      }
      try {
        const resultado = await ejecutar('java', ['-version'], { tiempoLimiteMs: 15_000 });
        const texto = `${resultado.errores}\n${resultado.salida}`;
        const version = texto.match(/version "([^"]+)"/)?.[1] ?? null;
        if (resultado.codigo !== 0 && version === null) return null;
        return {
          ruta: 'java',
          version,
          proveedor: texto.split(/\r?\n/)[1]?.trim() ?? null,
          origen: 'sistema',
        };
      } catch {
        return null;
      }
    },

    async lectores() {
      const bruto = await ejecutarPowerShellJson<LectoresBruto>(SCRIPT_LECTORES, {
        tiempoLimiteMs: 45_000,
      });
      if (!bruto) return { servicio: 'desconocido', lectores: [] };
      return interpretarLectores(bruto);
    },

    async driversDnie(): Promise<EstadoDriversDnie> {
      const [lista, bruto] = await Promise.all([
        programas(),
        ejecutarPowerShellJson<{
          controladores: { nombre: string; ruta: string | null; existe: boolean | null }[] | null;
          propagacion: EstadoServicio;
        }>(SCRIPT_DRIVERS_DNIE),
      ]);
      return {
        programas: lista.filter((p) => /dnie|polic[ií]a/i.test(`${p.nombre} ${p.editor ?? ''}`)),
        controladores: (bruto?.controladores ?? []).map((c) => {
          const componente: { nombre: string; ruta?: string; existe?: boolean } = {
            nombre: c.nombre,
          };
          if (c.ruta) componente.ruta = c.ruta;
          if (c.existe !== null) componente.existe = c.existe;
          return componente;
        }),
        propagacion_certificados: bruto?.propagacion ?? 'desconocido',
      };
    },

    async certificadosPersonales(): Promise<CertificadoAlmacen[]> {
      const lista = await ejecutarPowerShellJson<
        { almacen: string; der: string; clave: boolean; proveedor: string | null }[]
      >(SCRIPT_CERTIFICADOS_PERSONALES, { tiempoLimiteMs: 45_000 });
      return (lista ?? []).map((c) => {
        const certificado: CertificadoAlmacen = {
          der: new Uint8Array(Buffer.from(c.der, 'base64')),
          almacen: c.almacen,
          tiene_clave_privada: c.clave,
          en_tarjeta: /smart ?card|tarjeta|dnie/i.test(c.proveedor ?? ''),
        };
        if (c.proveedor) certificado.proveedor_clave = c.proveedor;
        return certificado;
      });
    },

    async raices(): Promise<RaizInstalada[]> {
      const lista = await ejecutarPowerShellJson<RaizInstalada[]>(SCRIPT_RAICES, {
        tiempoLimiteMs: 45_000,
      });
      return (lista ?? []).map((r) => ({
        ...r,
        sha1: r.sha1.toUpperCase(),
        sha256: r.sha256.toUpperCase(),
      }));
    },

    async navegadores(): Promise<EstadoNavegadoresSistema> {
      const bruto = await ejecutarPowerShellJson<{
        navegadores: {
          id: 'chrome' | 'edge' | 'firefox';
          instalado: boolean;
          version: string | null;
        }[];
        protocolo: boolean;
      }>(SCRIPT_NAVEGADORES);
      const nombres = {
        chrome: 'Google Chrome',
        edge: 'Microsoft Edge',
        firefox: 'Mozilla Firefox',
      };
      return {
        navegadores: (bruto?.navegadores ?? []).map((n) => {
          const navegador: Navegador = {
            id: n.id,
            nombre: nombres[n.id],
            instalado: n.instalado,
            usa_almacen_sistema: n.id !== 'firefox',
          };
          if (n.version) navegador.version = n.version;
          return navegador;
        }),
        protocolo_afirma: bruto?.protocolo ?? null,
      };
    },

    async sincronizacionHora(): Promise<SincronizacionHora> {
      const bruto = await ejecutarPowerShellJson<{
        tipo: string;
        servidor: string;
        servicio: EstadoServicio;
      }>(SCRIPT_HORA);
      const tipo = bruto?.tipo?.toUpperCase() ?? '';
      return {
        automatica: tipo === '' ? null : tipo !== 'NOSYNC',
        servidor: servidorDeW32Time(bruto?.servidor),
        servicio: bruto?.servicio ?? 'desconocido',
      };
    },

    carpetaPerfilesFirefox() {
      const appdata =
        process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming');
      return join(appdata, 'Mozilla', 'Firefox');
    },

    async abrirGestorCertificados(gestor) {
      const resultado = await ejecutarPowerShell(scriptAbrirGestor(gestor), {
        tiempoLimiteMs: 30_000,
      });
      if (resultado.codigo !== 0) {
        throw new ErrorExplicado(
          gestor === 'firefox'
            ? 'No se ha podido abrir Firefox.'
            : 'No se ha podido abrir el gestor de certificados de Windows.',
          gestor === 'firefox'
            ? 'Comprueba que Firefox está instalado.'
            : 'Ábrelo a mano: pulsa Windows + R, escribe certmgr.msc y pulsa Intro.',
        );
      }
    },

    async confirmar(titulo, mensaje) {
      // Cinco minutos para contestar; si no contesta, es un «no».
      const resultado = await ejecutarPowerShell(scriptConfirmar(titulo, mensaje), {
        tiempoLimiteMs: 300_000,
      });
      return !resultado.agotado && resultado.codigo === 0 && resultado.salida.trim() === 'SI';
    },

    async eliminarCertificadoPersonal(huellaSha1) {
      const resultado = await ejecutarPowerShell(scriptEliminarCertificado(huellaSha1));
      if (resultado.codigo !== 0) {
        throw new ErrorExplicado(
          'Windows no ha permitido quitar el certificado.',
          'Puedes quitarlo a mano desde el gestor de certificados (certmgr.msc).',
        );
      }
      return resultado.salida.trim() === 'ELIMINADO';
    },

    async estadoTareaAvisos(): Promise<EstadoTareaAvisos> {
      const bruto = await ejecutarPowerShellJson<{
        instalada: boolean;
        programa?: string;
        argumentos?: string;
        activa?: boolean;
        proxima?: string | null;
        ultima?: string | null;
        ultimo_resultado?: number;
      }>(scriptEstadoTarea(NOMBRE_TAREA_AVISOS));
      if (!bruto?.instalada) return { instalada: false };
      const programa = bruto.programa ?? '';
      const argumentos = bruto.argumentos ?? '';
      const rutas = [programa, ...rutasEnArgumentos(argumentos)].filter((r) => r !== '');
      const existen = await Promise.all(rutas.map(existe));
      return {
        instalada: true,
        orden: `${citarArgumento(programa)} ${argumentos}`.trim(),
        rutas_correctas: existen.every(Boolean),
        activa: bruto.activa ?? true,
        proxima: bruto.proxima ?? null,
        ultima: bruto.ultima ?? null,
        ultimo_resultado:
          bruto.ultima === null || bruto.ultimo_resultado === TAREA_SIN_EJECUTAR
            ? null
            : (bruto.ultimo_resultado ?? null),
      };
    },

    async programarTareaAvisos(orden, dia, hora) {
      const resultado = await ejecutarPowerShell(
        scriptProgramarTarea({
          nombre: NOMBRE_TAREA_AVISOS,
          descripcion: DESCRIPCION_TAREA_AVISOS,
          programa: orden.programa,
          argumentos: orden.argumentos.map(citarArgumento).join(' '),
          dia: DIA_POWERSHELL[dia],
          hora,
        }),
        { tiempoLimiteMs: 60_000 },
      );
      if (resultado.codigo !== 0 || resultado.salida.trim() !== 'PROGRAMADA') {
        throw new ErrorExplicado(
          'Windows no ha permitido crear la tarea programada de avisos.',
          'Comprueba que el Programador de tareas funciona (búscalo en el menú Inicio) y vuelve a intentarlo.',
        );
      }
    },

    async quitarTareaAvisos() {
      const resultado = await ejecutarPowerShell(scriptQuitarTarea(NOMBRE_TAREA_AVISOS), {
        tiempoLimiteMs: 60_000,
      });
      if (resultado.codigo !== 0) {
        throw new ErrorExplicado(
          'Windows no ha permitido quitar la tarea programada de avisos.',
          `Puedes quitarla a mano: abre el Programador de tareas y borra «${NOMBRE_TAREA_AVISOS}».`,
        );
      }
      return resultado.salida.trim() === 'QUITADA';
    },

    async notificar(titulo, mensaje) {
      const resultado = await ejecutarPowerShell(scriptNotificar(titulo, mensaje), {
        tiempoLimiteMs: 60_000,
      });
      if (resultado.codigo !== 0 || !resultado.salida.includes('NOTIFICADO')) {
        throw new ErrorExplicado(
          'Windows no ha mostrado el aviso.',
          'Comprueba que las notificaciones están activadas en Configuración > Sistema > Notificaciones.',
        );
      }
    },
  };
}
