import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { NoDisponibleEnSistema } from '../nucleo/errores.js';
import { NOMBRE_SISTEMA, type Plataforma, type Sistema, type UbicacionAutofirma } from './tipos.js';
import { crearPlataformaWindows } from './windows/index.js';

export function sistemaActual(plataforma: NodeJS.Platform = process.platform): Sistema {
  if (plataforma === 'win32') return 'windows';
  if (plataforma === 'darwin') return 'macos';
  return 'linux';
}

async function primeraQueExiste(rutas: string[]): Promise<string | null> {
  for (const ruta of rutas) {
    try {
      await access(ruta);
      return ruta;
    } catch {
      // Se prueba la siguiente.
    }
  }
  return null;
}

/**
 * macOS y Linux: de momento solo se localiza AutoFirma. El resto llega en el
 * paso 6 de la fase 1 y, mientras, las herramientas lo explican al usuario.
 * Rutas de instalación habituales, PENDIENTES DE COMPROBAR con los instaladores
 * oficiales en equipos reales antes de dar la función por terminada.
 */
function crearPlataformaPendiente(sistema: 'macos' | 'linux'): Plataforma {
  const nombre = NOMBRE_SISTEMA[sistema];
  const pendiente = (que: string) => () => Promise.reject(new NoDisponibleEnSistema(que, nombre));

  return {
    sistema,
    programasRelacionados: () => Promise.resolve([]),
    async localizarAutofirma(): Promise<UbicacionAutofirma | null> {
      const carpetas =
        sistema === 'macos'
          ? ['/Applications/Autofirma.app', '/Applications/AutoFirma.app']
          : ['/usr/lib/Autofirma', '/usr/lib/AutoFirma', '/usr/share/Autofirma'];
      const carpeta = await primeraQueExiste(carpetas);
      if (!carpeta) return null;
      return {
        carpeta,
        linea_comandos: null,
        version: null,
        java_incluido: null,
        certificado_raiz_local: null,
      };
    },
    probarLineaComandosAutofirma: pendiente('La prueba de la línea de órdenes de AutoFirma'),
    javaDeAutofirma: pendiente('La comprobación de Java'),
    lectores: pendiente('La consulta de lectores de tarjetas'),
    driversDnie: pendiente('La comprobación de los controladores del DNIe'),
    certificadosPersonales: pendiente('La lectura del almacén de certificados'),
    raices: pendiente('La comprobación de certificados raíz'),
    navegadores: pendiente('La comprobación de navegadores'),
    sincronizacionHora: pendiente('La comprobación de la sincronización de hora'),
    carpetaPerfilesFirefox() {
      return sistema === 'macos'
        ? join(homedir(), 'Library', 'Application Support', 'Firefox')
        : join(homedir(), '.mozilla', 'firefox');
    },
    abrirGestorCertificados: pendiente('Abrir el gestor de certificados'),
    // Sin ventana de confirmación disponible, la respuesta es siempre «no».
    confirmar: () => Promise.resolve(false),
    eliminarCertificadoPersonal: pendiente('Quitar certificados del almacén'),
    estadoTareaAvisos: pendiente('La consulta de la tarea de avisos'),
    programarTareaAvisos: pendiente('Programar los avisos de caducidad'),
    quitarTareaAvisos: pendiente('Quitar los avisos de caducidad'),
    notificar: pendiente('Mostrar avisos en pantalla'),
  };
}

export function crearPlataforma(sistema: Sistema = sistemaActual()): Plataforma {
  if (sistema === 'windows') return crearPlataformaWindows();
  return crearPlataformaPendiente(sistema);
}
