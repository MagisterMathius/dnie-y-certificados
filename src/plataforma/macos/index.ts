import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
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
 * - Módulo PKCS#11 del DNIe: «Manual de Instalación de Multicard PKCS11 DNIe v2» del
 *   portal oficial (https://www.dnielectronico.es/PDFs/manuales_instalacion_unix/Manual_de_Instalacion_de_MulticardPKCS11_DNIE_v2.pdf),
 *   que nombra la carpeta «Libpkcs11-dnie» y también «Libpkcs11-fnmtdnie»: se prueban las dos.
 * - `security`, launchd: código y manuales de Apple (ver unix/interpretar.ts).
 */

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
    if (!carpeta) return null;
    const java = join(carpeta, 'Contents', 'Resources', 'Home');
    return {
      carpeta,
      // El modo de línea de órdenes en macOS no está documentado en el repositorio oficial.
      linea_comandos: null,
      version: await versionDePlist(carpeta),
      java_incluido: (await existe(java)) ? java : null,
      certificado_raiz_local: null,
    };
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
    // Sin línea de órdenes documentada en macOS no hay nada que probar.
    probarLineaComandosAutofirma: async () => false,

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
