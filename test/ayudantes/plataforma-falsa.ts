import type { Contexto } from '../../src/herramientas/tipos.js';
import { configuracionPorDefecto } from '../../src/nucleo/configuracion.js';
import type { Plataforma } from '../../src/plataforma/tipos.js';

/** Plataforma simulada: un Windows bien configurado, sin tocar el equipo real. */
export function plataformaFalsa(cambios: Partial<Plataforma> = {}): Plataforma {
  return {
    sistema: 'windows',
    programasRelacionados: async () => [],
    localizarAutofirma: async () => ({
      carpeta: 'C:\\Program Files\\AutoFirma\\AutoFirma',
      linea_comandos: {
        programa: 'C:\\Program Files\\AutoFirma\\AutoFirma\\AutofirmaCommandLine.exe',
        argumentos: [],
      },
      version: '1.9',
      java_incluido: 'C:\\Program Files\\AutoFirma\\AutoFirma\\jre',
      certificado_raiz_local: null,
    }),
    probarLineaComandosAutofirma: async () => true,
    javaDeAutofirma: async () => ({
      ruta: 'java.exe',
      version: '21.0.6',
      proveedor: 'Temurin',
      origen: 'autofirma',
    }),
    lectores: async () => ({
      servicio: 'en_marcha',
      lectores: [{ nombre: 'Lector de prueba', tarjeta: 'vacio', en_uso_exclusivo: false }],
    }),
    driversDnie: async () => ({
      programas: [{ nombre: 'Instalable DNIe', version: '15.0.2' }],
      controladores: [{ nombre: 'DNIeCM', ruta: 'C:\\x.dll', existe: true }],
      propagacion_certificados: 'en_marcha',
    }),
    certificadosPersonales: async () => [],
    raices: async () => [],
    navegadores: async () => ({
      navegadores: [
        { id: 'chrome', nombre: 'Google Chrome', instalado: true, usa_almacen_sistema: true },
      ],
      protocolo_afirma: true,
    }),
    sincronizacionHora: async () => ({
      automatica: true,
      servidor: 'time.windows.com',
      servicio: 'en_marcha',
    }),
    carpetaPerfilesFirefox: () => 'C:\\no-existe',
    abrirGestorCertificados: async () => {},
    confirmar: async () => false,
    eliminarCertificadoPersonal: async () => true,
    estadoTareaAvisos: async () => ({ instalada: false }),
    programarTareaAvisos: async () => {},
    quitarTareaAvisos: async () => false,
    notificar: async () => {},
    ...cambios,
  };
}

/** Contexto con la red desactivada para que las pruebas no salgan a internet. */
export function contextoFalso(cambios: Partial<Plataforma> = {}): Contexto {
  const configuracion = configuracionPorDefecto();
  configuracion.red = {
    revocacion: false,
    version_autofirma: false,
    hora: false,
    lista_confianza: false,
    canales_aviso: false,
    paperless: false,
  };
  return {
    plataforma: plataformaFalsa(cambios),
    configuracion: { configuracion, ruta: 'configuracion.json', existe: false, avisos: [] },
    ahora: new Date('2026-11-28T12:00:00Z'),
  };
}
