import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { LineaComandosAutofirma } from '../../nucleo/autofirma.js';
import { ErrorExplicado, NoDisponibleEnSistema } from '../../nucleo/errores.js';
import { ejecutar } from '../../nucleo/procesos.js';
import type {
  CertificadoAlmacen,
  EstadoTareaAvisos,
  Navegador,
  Plataforma,
  ProgramaInstalado,
  RaizInstalada,
  UbicacionAutofirma,
} from '../tipos.js';
import {
  certificadosDeTarjeta,
  existe,
  infoJava,
  lectoresConOpensc,
  modulosPresentes,
  primeraQueExiste,
  probarAyudaAutofirma,
} from '../unix/comun.js';
import {
  aRaiz,
  argumentosDePlist,
  calendarioDePlist,
  leerFindCertificate,
  leerFindIdentity,
  plistLaunchd,
  proximaEjecucion,
  textoAppleScript,
} from '../unix/interpretar.js';

/**
 * macOS (EXPERIMENTAL: probado solo con salidas simuladas en la integración continua).
 *
 * Fuentes:
 * - AutoFirma: repositorio oficial ctt-gob-es/clienteafirma, instalador de macOS
 *   (afirma-simple-installer/macos): «Autofirma.app» en /Applications y su Java en
 *   Contents/Resources/Home. https://github.com/ctt-gob-es/clienteafirma
 *   Su línea de órdenes: ver más abajo, junto a lineaComandosMacos.
 * - Módulo PKCS#11 del DNIe: «Manual de Instalación de Multicard PKCS11 DNIe v2» del
 *   portal oficial (https://www.dnielectronico.es/PDFs/manuales_instalacion_unix/Manual_de_Instalacion_de_MulticardPKCS11_DNIE_v2.pdf),
 *   que nombra la carpeta «Libpkcs11-dnie» y también «Libpkcs11-fnmtdnie»: se prueban las dos.
 * - `security`, launchd: código y manuales de Apple (ver unix/interpretar.ts).
 */

/*
 * Línea de órdenes de AutoFirma en macOS (EXPERIMENTAL), según el código oficial
 * (ctt-gob-es/clienteafirma, rama master):
 * - El lanzador de Autofirma.app ejecuta «<app>/Contents/Resources/Home/bin/java» con las
 *   opciones de opcionesJavaAutofirma y «-jar <app>/Contents/Resources/JAR/autofirma.jar»:
 *   https://github.com/ctt-gob-es/clienteafirma/blob/master/afirma-simple-installer/macos/Lanzador/Autofirma%20para%20macOS/AppDelegate.m
 *   El instalador arranca así también el configurador («-jar …/JAR/autofirmaConfigurador.jar»):
 *   https://github.com/ctt-gob-es/clienteafirma/blob/master/afirma-simple-installer/macos/Autofirma_Packages_x64/scripts/postinstall
 * - Si el primer argumento no es una dirección «afirma://», SimpleAfirma.main pasa a la línea
 *   de órdenes (CommandLineLauncher) antes de la parte propia de macOS:
 *   https://github.com/ctt-gob-es/clienteafirma/blob/master/afirma-simple/src/main/java/es/gob/afirma/standalone/SimpleAfirma.java
 * - El manual oficial del instalador de macOS llamaba al archivo «AutoFirma.jar», así que se
 *   busca sin distinguir mayúsculas:
 *   https://github.com/ctt-gob-es/clienteafirma-docs/blob/master/AF_Instalador%20Mac%20OS%20X.docx
 * - Con «-store auto», AutoFirma usa en macOS el Llavero (AOKeyStore.APPLE), igual que con
 *   «-store mac» (CommandLineLauncher.getKsm):
 *   https://github.com/ctt-gob-es/clienteafirma/blob/master/afirma-simple/src/main/java/es/gob/afirma/standalone/CommandLineLauncher.java
 * La ayuda de AutoFirma para macOS cita además un script «Contents/MacOS/AutofirmaCommandLine»
 * (AfirmaHelp/pgs/LineaComandos.html), pero su contenido no está en el repositorio oficial:
 * no se usa porque no se puede comprobar cómo trata los argumentos con espacios.
 */

/** Opciones de Java del lanzador oficial (AppDelegate.m), sin la dirección «afirma://». */
function opcionesJavaAutofirma(carpetaJar: string): string[] {
  return [
    '-Xms1024M',
    '-Xmx2048M',
    '-Djdk.tls.maxHandshakeMessageSize=65536',
    '--add-exports',
    'java.desktop/com.apple.eawt=ALL-UNNAMED',
    '-Dcom.apple.macos.useScreenMenuBar=true',
    '-Xdock:name=Autofirma',
    `-Xdock:icon=${join(carpetaJar, 'icon.icns')}`,
    `-Djava.library.path=${carpetaJar}`,
  ];
}

/** El archivo de AutoFirma entre los de «Contents/Resources/JAR», sin distinguir mayúsculas. */
export function jarDeAutofirma(archivos: readonly string[]): string | null {
  return archivos.find((a) => a.toLowerCase() === 'autofirma.jar') ?? null;
}

/** Cómo arranca la línea de órdenes de una Autofirma.app: su Java con «-jar». */
export function lineaComandosMacos(app: string, jar: string): LineaComandosAutofirma {
  const carpetaJar = join(app, 'Contents', 'Resources', 'JAR');
  return {
    programa: join(app, 'Contents', 'Resources', 'Home', 'bin', 'java'),
    argumentos: [...opcionesJavaAutofirma(carpetaJar), '-jar', join(carpetaJar, jar)],
  };
}

/** Lee lo que hay dentro de una Autofirma.app: versión, Java y línea de órdenes. */
export async function ubicacionAutofirmaMacos(app: string): Promise<UbicacionAutofirma> {
  const home = join(app, 'Contents', 'Resources', 'Home');
  const hayJava = await existe(join(home, 'bin', 'java'));
  const archivos = await readdir(join(app, 'Contents', 'Resources', 'JAR')).catch(
    () => [] as string[],
  );
  const jar = jarDeAutofirma(archivos);
  return {
    carpeta: app,
    linea_comandos: hayJava && jar ? lineaComandosMacos(app, jar) : null,
    version: await versionDePlist(app),
    java_incluido: (await existe(home)) ? home : null,
    certificado_raiz_local: null,
  };
}

const SECURITY = '/usr/bin/security';
const OSASCRIPT = '/usr/bin/osascript';
const LAUNCHCTL = '/bin/launchctl';
const OPEN = '/usr/bin/open';
const PKGUTIL = '/usr/sbin/pkgutil';

/** Carpetas de Homebrew (Apple Silicon e Intel), por si OpenSC se instaló con él. */
const CARPETAS_EXTRA = ['/opt/homebrew/bin', '/usr/local/bin'];

const MODULOS_DNIE = [
  { nombre: 'DNIe (oficial)', ruta: '/Library/Libpkcs11-dnie/lib/libpkcs11-dnie.so' },
  { nombre: 'DNIe (oficial)', ruta: '/Library/Libpkcs11-fnmtdnie/lib/libpkcs11-dnie.so' },
  // OpenSC instalado con Homebrew (${libdir}/opensc-pkcs11.so según su configure.ac).
  { nombre: 'OpenSC', ruta: '/opt/homebrew/lib/opensc-pkcs11.so' },
  { nombre: 'OpenSC', ruta: '/usr/local/lib/opensc-pkcs11.so' },
];

/**
 * Llaveros con los certificados raíz. PENDIENTE DE COMPROBAR en un Mac real:
 * Apple solo documenta la carpeta /Library/Keychains en el código leído.
 */
const LLAVEROS_RAIZ = [
  {
    ruta: '/System/Library/Keychains/SystemRootCertificates.keychain',
    nombre: 'Raíces del sistema',
  },
  { ruta: '/Library/Keychains/System.keychain', nombre: 'Llavero del sistema' },
];

export const ETIQUETA_AVISOS_MACOS = 'dnie-y-certificados.avisos';

function rutaAgente(): string {
  return join(homedir(), 'Library', 'LaunchAgents', `${ETIQUETA_AVISOS_MACOS}.plist`);
}

async function versionDePlist(rutaApp: string): Promise<string | null> {
  try {
    const texto = await readFile(join(rutaApp, 'Contents', 'Info.plist'), 'utf8');
    return (
      texto.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)?.[1] ?? null
    );
  } catch {
    return null;
  }
}

async function osascript(script: string, tiempoLimiteMs = 30_000) {
  return ejecutar(OSASCRIPT, ['-e', script], { tiempoLimiteMs });
}

export function crearPlataformaMacos(): Plataforma {
  const pendiente = (que: string) => () => Promise.reject(new NoDisponibleEnSistema(que, 'macOS'));

  const localizarAutofirma = async (): Promise<UbicacionAutofirma | null> => {
    const carpeta = await primeraQueExiste([
      '/Applications/Autofirma.app',
      '/Applications/AutoFirma.app',
    ]);
    return carpeta ? ubicacionAutofirmaMacos(carpeta) : null;
  };

  const programasRelacionados = async (): Promise<ProgramaInstalado[]> => {
    const programas: ProgramaInstalado[] = [];
    const paquetes = await ejecutar(PKGUTIL, ['--pkgs'], { tiempoLimiteMs: 30_000 }).catch(
      () => null,
    );
    for (const id of paquetes?.salida.split(/\r?\n/) ?? []) {
      if (/afirma|dnie|opensc|fnmt/i.test(id)) programas.push({ nombre: id.trim() });
    }
    const apps = await readdir('/Applications').catch(() => [] as string[]);
    for (const app of apps) {
      if (/autofirma|dnie|fnmt|opensc/i.test(app)) {
        const version = await versionDePlist(join('/Applications', app));
        programas.push(version ? { nombre: app, version } : { nombre: app });
      }
    }
    return programas;
  };

  const certificadosLlavero = async (): Promise<CertificadoAlmacen[]> => {
    const [identidades, certificados] = await Promise.all([
      ejecutar(SECURITY, ['find-identity'], { tiempoLimiteMs: 30_000 }),
      ejecutar(SECURITY, ['find-certificate', '-a', '-Z', '-p'], { tiempoLimiteMs: 30_000 }),
    ]);
    const conClave = leerFindIdentity(identidades.salida);
    return leerFindCertificate(certificados.salida)
      .filter((c) => conClave.has(c.sha1))
      .map((c) => ({
        der: c.der,
        almacen: 'macOS · Llavero',
        tiene_clave_privada: true,
        en_tarjeta: false,
      }));
  };

  return {
    sistema: 'macos',
    programasRelacionados,
    localizarAutofirma,
    probarLineaComandosAutofirma: probarAyudaAutofirma,

    async javaDeAutofirma(ubicacion) {
      if (!ubicacion?.java_incluido) return null;
      return infoJava(join(ubicacion.java_incluido, 'bin', 'java'), 'autofirma');
    },

    lectores: () =>
      lectoresConOpensc(
        CARPETAS_EXTRA,
        'desconocido',
        'Puedes instalarlo desde https://github.com/OpenSC/OpenSC/releases o con Homebrew («brew install opensc»).',
      ),

    async driversDnie() {
      const [programas, controladores] = await Promise.all([
        programasRelacionados(),
        modulosPresentes(MODULOS_DNIE),
      ]);
      return {
        programas: programas.filter((p) => /dnie|opensc/i.test(p.nombre)),
        controladores,
      };
    },

    async certificadosPersonales() {
      const [llavero, tarjeta] = await Promise.all([
        certificadosLlavero(),
        modulosPresentes(MODULOS_DNIE).then((m) => certificadosDeTarjeta(m, CARPETAS_EXTRA)),
      ]);
      return [...llavero, ...tarjeta];
    },

    async raices(): Promise<RaizInstalada[]> {
      const raices: RaizInstalada[] = [];
      for (const llavero of LLAVEROS_RAIZ) {
        if (!(await existe(llavero.ruta))) continue;
        const r = await ejecutar(SECURITY, ['find-certificate', '-a', '-Z', '-p', llavero.ruta], {
          tiempoLimiteMs: 60_000,
        });
        for (const c of leerFindCertificate(r.salida)) {
          const raiz = aRaiz(c.der, llavero.nombre);
          if (raiz) raices.push(raiz);
        }
      }
      return raices;
    },

    async navegadores() {
      const candidatos: { id: Navegador['id']; nombre: string; app: string; sistema: boolean }[] = [
        { id: 'safari', nombre: 'Safari', app: 'Safari.app', sistema: true },
        { id: 'chrome', nombre: 'Google Chrome', app: 'Google Chrome.app', sistema: true },
        { id: 'edge', nombre: 'Microsoft Edge', app: 'Microsoft Edge.app', sistema: true },
        { id: 'firefox', nombre: 'Firefox', app: 'Firefox.app', sistema: false },
      ];
      const navegadores: Navegador[] = [];
      for (const c of candidatos) {
        const ruta = join('/Applications', c.app);
        const instalado = await existe(ruta);
        const version = instalado ? await versionDePlist(ruta) : null;
        navegadores.push({
          id: c.id,
          nombre: c.nombre,
          instalado,
          ...(version ? { version } : {}),
          usa_almacen_sistema: c.sistema,
        });
      }
      return { navegadores, protocolo_afirma: null };
    },

    // macOS no permite consultar la configuración de hora sin permisos de administrador.
    sincronizacionHora: async () => ({ automatica: null, servidor: null, servicio: 'desconocido' }),

    carpetaPerfilesFirefox: () => join(homedir(), 'Library', 'Application Support', 'Firefox'),

    async abrirGestorCertificados(gestor) {
      const argumentos =
        gestor === 'firefox'
          ? ['-a', 'Firefox', 'about:preferences#privacy']
          : ['-a', 'Keychain Access'];
      const r = await ejecutar(OPEN, argumentos, { tiempoLimiteMs: 30_000 });
      if (r.codigo !== 0) {
        throw new ErrorExplicado(
          gestor === 'firefox'
            ? 'No se ha podido abrir Firefox.'
            : 'No se ha podido abrir Acceso a Llaveros.',
          gestor === 'firefox'
            ? 'Comprueba que Firefox está instalado.'
            : 'Ábrelo a mano desde Aplicaciones > Utilidades > Acceso a Llaveros.',
        );
      }
    },

    async confirmar(titulo, mensaje) {
      // Ventana de AppleScript con «No» por defecto; cerrar o esperar 290 s cuenta como «no».
      const script =
        `display dialog ${textoAppleScript(mensaje)} buttons {"No", "Sí"} default button "No" ` +
        `cancel button "No" with title ${textoAppleScript(titulo)} with icon caution giving up after 290`;
      const r = await osascript(script, 300_000);
      return (
        !r.agotado &&
        r.codigo === 0 &&
        r.salida.includes('button returned:Sí') &&
        !r.salida.includes('gave up:true')
      );
    },

    eliminarCertificadoPersonal: pendiente('Quitar certificados del llavero'),

    async estadoTareaAvisos(): Promise<EstadoTareaAvisos> {
      const ruta = rutaAgente();
      let texto: string;
      try {
        texto = await readFile(ruta, 'utf8');
      } catch {
        return { instalada: false };
      }
      const argumentos = argumentosDePlist(texto);
      const existen = await Promise.all(argumentos.filter((a) => a.startsWith('/')).map(existe));
      const cargada = await ejecutar(LAUNCHCTL, ['list', ETIQUETA_AVISOS_MACOS], {
        tiempoLimiteMs: 20_000,
      });
      const ultimo = cargada.salida.match(/"LastExitStatus"\s*=\s*(-?\d+)/)?.[1];
      const calendario = calendarioDePlist(texto);
      return {
        instalada: true,
        orden: argumentos.join(' '),
        rutas_correctas: existen.every(Boolean),
        activa: cargada.codigo === 0,
        proxima: calendario
          ? proximaEjecucion(
              calendario.dia,
              calendario.hora,
              calendario.minuto,
              new Date(),
            ).toISOString()
          : null,
        // launchd no guarda la fecha de la última ejecución: la da el propio registro de avisos.
        ultima: null,
        ultimo_resultado: ultimo === undefined ? null : Number(ultimo),
      };
    },

    async programarTareaAvisos(orden, dia, hora) {
      const ruta = rutaAgente();
      await mkdir(dirname(ruta), { recursive: true });
      // Si ya estaba cargado, se descarga antes de sustituirlo.
      if (await existe(ruta))
        await ejecutar(LAUNCHCTL, ['unload', ruta], { tiempoLimiteMs: 20_000 });
      await writeFile(
        ruta,
        plistLaunchd(ETIQUETA_AVISOS_MACOS, [orden.programa, ...orden.argumentos], dia, hora),
        {
          mode: 0o644,
        },
      );
      const r = await ejecutar(LAUNCHCTL, ['load', '-w', ruta], { tiempoLimiteMs: 20_000 });
      if (r.codigo !== 0) {
        throw new ErrorExplicado(
          'macOS no ha aceptado la tarea de avisos.',
          `El archivo se ha creado en «${ruta}». Puedes cargarlo a mano con «launchctl load -w» o borrarlo.`,
        );
      }
    },

    async quitarTareaAvisos() {
      const ruta = rutaAgente();
      if (!(await existe(ruta))) return false;
      await ejecutar(LAUNCHCTL, ['unload', '-w', ruta], { tiempoLimiteMs: 20_000 });
      await rm(ruta, { force: true });
      return true;
    },

    async notificar(titulo, mensaje) {
      const r = await osascript(
        `display notification ${textoAppleScript(mensaje)} with title ${textoAppleScript(titulo)}`,
      );
      if (r.codigo !== 0) {
        throw new ErrorExplicado(
          'macOS no ha mostrado el aviso.',
          'Comprueba en Ajustes del Sistema > Notificaciones que los avisos están permitidos.',
        );
      }
    },
  };
}
