import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ErrorExplicado, NoDisponibleEnSistema } from '../../nucleo/errores.js';
import { buscarPrograma, ejecutar, lanzar } from '../../nucleo/procesos.js';
import type {
  EstadoServicio,
  EstadoTareaAvisos,
  Navegador,
  Plataforma,
  ProgramaInstalado,
  RaizInstalada,
  UbicacionAutofirma,
} from '../tipos.js';
import {
  certificadosDeTarjeta,
  certificadosNss,
  existe,
  infoJava,
  lectoresConOpensc,
  modulosPresentes,
  primeraQueExiste,
} from '../unix/comun.js';
import {
  aRaiz,
  argumentosDeServicio,
  certificadosPem,
  fechaSystemd,
  leerPropiedades,
  textoPango,
  unidadesSystemd,
} from '../unix/interpretar.js';

/**
 * Linux (EXPERIMENTAL: probado solo con salidas simuladas en la integración continua).
 *
 * Fuentes:
 * - AutoFirma: paquete .deb del repositorio oficial ctt-gob-es/clienteafirma
 *   (afirma-simple-installer/linux/instalador_deb): lanzador /usr/bin/autofirma, que pasa
 *   sus argumentos a /usr/lib/Autofirma/autofirma.jar y usa el Java del sistema.
 * - Módulo PKCS#11 del DNIe: «Manual de Instalación de Multicard PKCS11 DNIe v2» del portal
 *   oficial: /usr/lib/libpkcs11-dnie.so o /usr/lib64/libpkcs11-dnie.so; necesita pcscd.
 * - OpenSC: su módulo es «${libdir}/opensc-pkcs11.so» (configure.ac de OpenSC); la carpeta
 *   libdir cambia según la distribución, así que se prueban las habituales.
 * - systemd, zenity y notify-send: sus manuales (ver unix/interpretar.ts).
 */

const CARPETAS_EXTRA = ['/usr/bin', '/usr/sbin', '/bin', '/sbin'];

const MODULOS_DNIE = [
  // Primero OpenSC: lee los certificados sin pedir PIN.
  { nombre: 'OpenSC', ruta: '/usr/lib/x86_64-linux-gnu/opensc-pkcs11.so' },
  { nombre: 'OpenSC', ruta: '/usr/lib/aarch64-linux-gnu/opensc-pkcs11.so' },
  { nombre: 'OpenSC', ruta: '/usr/lib64/opensc-pkcs11.so' },
  { nombre: 'OpenSC', ruta: '/usr/lib/opensc-pkcs11.so' },
  { nombre: 'DNIe (oficial)', ruta: '/usr/lib/libpkcs11-dnie.so' },
  { nombre: 'DNIe (oficial)', ruta: '/usr/lib64/libpkcs11-dnie.so' },
];

/** Paquetes de certificados raíz de las distribuciones habituales (Debian/Ubuntu, Fedora, openSUSE). */
const RAICES_SISTEMA = [
  '/etc/ssl/certs/ca-certificates.crt',
  '/etc/pki/tls/certs/ca-bundle.crt',
  '/etc/ssl/ca-bundle.pem',
];

export const UNIDAD_AVISOS_LINUX = 'dnie-y-certificados-avisos';

function carpetaUnidades(): string {
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'systemd', 'user');
}

async function systemctlUsuario(argumentos: string[]) {
  const systemctl = await buscarPrograma('systemctl', CARPETAS_EXTRA);
  if (!systemctl) return null;
  return ejecutar(systemctl, ['--user', ...argumentos], { tiempoLimiteMs: 30_000 });
}

async function estadoServicioSistema(nombres: string[]): Promise<EstadoServicio> {
  const systemctl = await buscarPrograma('systemctl', CARPETAS_EXTRA);
  if (!systemctl) return 'desconocido';
  for (const nombre of nombres) {
    const r = await ejecutar(systemctl, ['is-active', nombre], { tiempoLimiteMs: 10_000 });
    if (r.salida.trim() === 'active') return 'en_marcha';
  }
  return 'parado';
}

export function crearPlataformaLinux(): Plataforma {
  const pendiente = (que: string) => () => Promise.reject(new NoDisponibleEnSistema(que, 'Linux'));

  const programasRelacionados = async (): Promise<ProgramaInstalado[]> => {
    const filtro = /autofirma|dnie|opensc|pcsc|fnmt/i;
    const dpkg = await buscarPrograma('dpkg-query', CARPETAS_EXTRA);
    if (dpkg) {
      // biome-ignore lint/suspicious/noTemplateCurlyInString: es el formato de dpkg-query, no una plantilla.
      const r = await ejecutar(dpkg, ['-W', '-f', '${Package}\t${Version}\n'], {
        tiempoLimiteMs: 30_000,
      });
      return r.salida
        .split(/\r?\n/)
        .map((l) => l.split('\t'))
        .filter(([nombre]) => nombre && filtro.test(nombre))
        .map(([nombre, version]) =>
          version ? { nombre: nombre ?? '', version } : { nombre: nombre ?? '' },
        );
    }
    const rpm = await buscarPrograma('rpm', CARPETAS_EXTRA);
    if (rpm) {
      const r = await ejecutar(rpm, ['-qa', '--qf', '%{NAME}\t%{VERSION}\n'], {
        tiempoLimiteMs: 60_000,
      });
      return r.salida
        .split(/\r?\n/)
        .map((l) => l.split('\t'))
        .filter(([nombre]) => nombre && filtro.test(nombre))
        .map(([nombre, version]) =>
          version ? { nombre: nombre ?? '', version } : { nombre: nombre ?? '' },
        );
    }
    return [];
  };

  const localizarAutofirma = async (): Promise<UbicacionAutofirma | null> => {
    const carpeta = await primeraQueExiste(['/usr/lib/Autofirma', '/usr/lib/AutoFirma']);
    const lanzador = (await existe('/usr/bin/autofirma')) ? '/usr/bin/autofirma' : null;
    if (!carpeta && !lanzador) return null;
    const paquete = (await programasRelacionados()).find((p) => /^autofirma$/i.test(p.nombre));
    const raiz = carpeta ? join(carpeta, 'Autofirma_ROOT.cer') : null;
    return {
      carpeta: carpeta ?? '/usr/bin',
      linea_comandos: lanzador,
      version: paquete?.version ?? null,
      java_incluido: null,
      certificado_raiz_local: raiz && (await existe(raiz)) ? raiz : null,
    };
  };

  return {
    sistema: 'linux',
    programasRelacionados,
    localizarAutofirma,

    async probarLineaComandosAutofirma(ubicacion) {
      if (!ubicacion.linea_comandos) return false;
      // «listaliases -help» solo muestra la ayuda: no abre almacenes ni pide PIN.
      const r = await ejecutar(ubicacion.linea_comandos, ['listaliases', '-help'], {
        tiempoLimiteMs: 45_000,
      });
      return !r.agotado && /Sintaxis|listaliases/i.test(`${r.salida}\n${r.errores}`);
    },

    async javaDeAutofirma() {
      const java = await buscarPrograma('java', CARPETAS_EXTRA);
      return java ? infoJava(java, 'sistema') : null;
    },

    async lectores() {
      return lectoresConOpensc(
        CARPETAS_EXTRA,
        await estadoServicioSistema(['pcscd.socket', 'pcscd']),
        'Instálalo con el gestor de paquetes de tu distribución (paquete «opensc»).',
      );
    },

    async driversDnie() {
      const [programas, controladores] = await Promise.all([
        programasRelacionados(),
        modulosPresentes(MODULOS_DNIE),
      ]);
      return { programas: programas.filter((p) => /dnie|opensc/i.test(p.nombre)), controladores };
    },

    async certificadosPersonales() {
      const [nss, tarjeta] = await Promise.all([
        certificadosNss(join(homedir(), '.pki', 'nssdb'), 'Linux · NSS del usuario (Chrome)'),
        modulosPresentes(MODULOS_DNIE).then((m) => certificadosDeTarjeta(m, CARPETAS_EXTRA)),
      ]);
      return [...nss, ...tarjeta];
    },

    async raices(): Promise<RaizInstalada[]> {
      const ruta = await primeraQueExiste(RAICES_SISTEMA);
      if (!ruta) return [];
      const texto = await readFile(ruta, 'utf8');
      return certificadosPem(texto)
        .map((der) => aRaiz(der, 'Raíces del sistema'))
        .filter((r): r is RaizInstalada => r !== null);
    },

    async navegadores() {
      const candidatos: {
        id: Navegador['id'];
        nombre: string;
        programas: string[];
        nss: boolean;
      }[] = [
        {
          id: 'chrome',
          nombre: 'Google Chrome',
          programas: ['google-chrome', 'google-chrome-stable'],
          nss: true,
        },
        {
          id: 'chrome',
          nombre: 'Chromium',
          programas: ['chromium', 'chromium-browser'],
          nss: true,
        },
        {
          id: 'edge',
          nombre: 'Microsoft Edge',
          programas: ['microsoft-edge', 'microsoft-edge-stable'],
          nss: true,
        },
        { id: 'firefox', nombre: 'Firefox', programas: ['firefox'], nss: false },
      ];
      const navegadores: Navegador[] = [];
      for (const c of candidatos) {
        let ruta: string | null = null;
        for (const p of c.programas) ruta ??= await buscarPrograma(p, CARPETAS_EXTRA);
        if (!ruta && c.nombre === 'Chromium') continue;
        let version: string | undefined;
        if (ruta) {
          const r = await ejecutar(ruta, ['--version'], { tiempoLimiteMs: 15_000 }).catch(
            () => null,
          );
          version = r?.salida.match(/(\d+(?:\.\d+)+)/)?.[1];
        }
        navegadores.push({
          id: c.id,
          nombre: c.nombre,
          instalado: ruta !== null,
          ...(version ? { version } : {}),
          // Chrome, Chromium y Edge usan la base NSS del usuario (~/.pki/nssdb).
          usa_almacen_sistema: c.nss,
        });
      }
      const xdg = await buscarPrograma('xdg-mime', CARPETAS_EXTRA);
      let protocolo: boolean | null = null;
      if (xdg) {
        const r = await ejecutar(xdg, ['query', 'default', 'x-scheme-handler/afirma'], {
          tiempoLimiteMs: 10_000,
        });
        protocolo = r.salida.trim() !== '';
      }
      return { navegadores, protocolo_afirma: protocolo };
    },

    async sincronizacionHora() {
      const timedatectl = await buscarPrograma('timedatectl', CARPETAS_EXTRA);
      if (!timedatectl) return { automatica: null, servidor: null, servicio: 'desconocido' };
      const general = leerPropiedades(
        (await ejecutar(timedatectl, ['show'], { tiempoLimiteMs: 10_000 })).salida,
      );
      const sincronizacion = await ejecutar(
        timedatectl,
        ['show-timesync', '-p', 'ServerName', '--value'],
        {
          tiempoLimiteMs: 10_000,
        },
      );
      const servicio = await estadoServicioSistema(['systemd-timesyncd']);
      return {
        automatica: general.NTP === 'yes' ? true : general.NTP === 'no' ? false : null,
        servidor:
          sincronizacion.codigo === 0 && sincronizacion.salida.trim()
            ? sincronizacion.salida.trim()
            : null,
        servicio: servicio === 'en_marcha' ? 'en_marcha' : 'desconocido',
      };
    },

    carpetaPerfilesFirefox: () => join(homedir(), '.mozilla', 'firefox'),

    async abrirGestorCertificados(gestor) {
      if (gestor === 'sistema') {
        throw new ErrorExplicado(
          'En Linux no hay un gestor de certificados común a todo el sistema.',
          'Revisa los certificados en los ajustes de seguridad de tu navegador (en Firefox: Ajustes > Privacidad y seguridad > Ver certificados).',
        );
      }
      const firefox = await buscarPrograma('firefox', CARPETAS_EXTRA);
      if (!firefox) {
        throw new ErrorExplicado('No encuentro Firefox.', 'Comprueba que está instalado.');
      }
      await lanzar(firefox, ['about:preferences#privacy']);
    },

    async confirmar(titulo, mensaje) {
      // zenity (escritorios GNOME y otros): «No» por defecto; esperar 290 s cuenta como «no».
      const zenity = await buscarPrograma('zenity', CARPETAS_EXTRA);
      if (!zenity) return false;
      const r = await ejecutar(
        zenity,
        [
          '--question',
          `--title=${titulo}`,
          `--text=${textoPango(mensaje)}`,
          '--ok-label=Sí',
          '--cancel-label=No',
          '--default-cancel',
          '--timeout=290',
        ],
        { tiempoLimiteMs: 300_000, ventanasVisibles: true },
      );
      return !r.agotado && r.codigo === 0;
    },

    eliminarCertificadoPersonal: pendiente('Quitar certificados del almacén'),

    async estadoTareaAvisos(): Promise<EstadoTareaAvisos> {
      const carpeta = carpetaUnidades();
      let servicio: string;
      try {
        servicio = await readFile(join(carpeta, `${UNIDAD_AVISOS_LINUX}.service`), 'utf8');
      } catch {
        return { instalada: false };
      }
      const argumentos = argumentosDeServicio(servicio);
      const existen = await Promise.all(argumentos.filter((a) => a.startsWith('/')).map(existe));
      const temporizador = await systemctlUsuario([
        'show',
        `${UNIDAD_AVISOS_LINUX}.timer`,
        '-p',
        'ActiveState',
        '-p',
        'NextElapseUSecRealtime',
        '-p',
        'LastTriggerUSec',
      ]);
      const resultado = await systemctlUsuario([
        'show',
        `${UNIDAD_AVISOS_LINUX}.service`,
        '-p',
        'ExecMainStatus',
      ]);
      const t = leerPropiedades(temporizador?.salida ?? '');
      const s = leerPropiedades(resultado?.salida ?? '');
      const ultima = fechaSystemd(t.LastTriggerUSec);
      return {
        instalada: true,
        orden: argumentos.join(' '),
        rutas_correctas: existen.every(Boolean),
        activa: t.ActiveState === 'active',
        proxima: fechaSystemd(t.NextElapseUSecRealtime),
        ultima,
        ultimo_resultado:
          ultima && s.ExecMainStatus !== undefined ? Number(s.ExecMainStatus) : null,
      };
    },

    async programarTareaAvisos(orden, dia, hora) {
      const { servicio, temporizador } = unidadesSystemd(
        [orden.programa, ...orden.argumentos],
        dia,
        hora,
      );
      const carpeta = carpetaUnidades();
      const prueba = await systemctlUsuario(['--version']);
      if (prueba?.codigo !== 0) {
        throw new ErrorExplicado(
          'Este sistema no tiene systemd de usuario, que es lo que se usa para programar los avisos.',
          `Puedes programarlo con cron añadiendo esta línea con «crontab -e»: 0 10 * * 1 "${orden.programa}" ${orden.argumentos.map((a) => `"${a}"`).join(' ')}`,
        );
      }
      await mkdir(carpeta, { recursive: true });
      await writeFile(join(carpeta, `${UNIDAD_AVISOS_LINUX}.service`), servicio);
      await writeFile(join(carpeta, `${UNIDAD_AVISOS_LINUX}.timer`), temporizador);
      await systemctlUsuario(['daemon-reload']);
      const r = await systemctlUsuario(['enable', '--now', `${UNIDAD_AVISOS_LINUX}.timer`]);
      if (r?.codigo !== 0) {
        throw new ErrorExplicado(
          'systemd no ha activado el temporizador de avisos.',
          `Los archivos están en «${carpeta}». Puedes activarlo a mano con «systemctl --user enable --now ${UNIDAD_AVISOS_LINUX}.timer».`,
        );
      }
    },

    async quitarTareaAvisos() {
      const carpeta = carpetaUnidades();
      const ruta = join(carpeta, `${UNIDAD_AVISOS_LINUX}.service`);
      if (!(await existe(ruta))) return false;
      await systemctlUsuario(['disable', '--now', `${UNIDAD_AVISOS_LINUX}.timer`]);
      await rm(join(carpeta, `${UNIDAD_AVISOS_LINUX}.timer`), { force: true });
      await rm(ruta, { force: true });
      await systemctlUsuario(['daemon-reload']);
      return true;
    },

    async notificar(titulo, mensaje) {
      const notifySend = await buscarPrograma('notify-send', CARPETAS_EXTRA);
      if (!notifySend) {
        throw new ErrorExplicado(
          'Falta el programa «notify-send», que muestra los avisos en pantalla.',
          'Instala el paquete de libnotify de tu distribución (en Debian y Ubuntu, «libnotify-bin»).',
        );
      }
      const r = await ejecutar(notifySend, ['--app-name=DNIe y Certificados', titulo, mensaje], {
        tiempoLimiteMs: 30_000,
      });
      if (r.codigo !== 0) {
        throw new ErrorExplicado(
          'El escritorio no ha mostrado el aviso.',
          'Comprueba que las notificaciones están activadas en la configuración de tu escritorio.',
        );
      }
    },
  };
}
