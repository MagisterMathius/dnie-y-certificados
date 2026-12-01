import type { DiaSemana, OrdenTarea } from '../avisos/tarea.js';
import type { LineaComandosAutofirma } from '../nucleo/autofirma.js';

/**
 * Interfaz común que implementa cada sistema operativo.
 * Las herramientas solo hablan con esta interfaz, nunca con el sistema directamente.
 */

export type Sistema = 'windows' | 'macos' | 'linux';

export const NOMBRE_SISTEMA: Record<Sistema, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

export interface ProgramaInstalado {
  nombre: string;
  version?: string;
  editor?: string;
}

export interface UbicacionAutofirma {
  carpeta: string;
  /** Cómo se arranca su línea de órdenes, si existe. */
  linea_comandos: LineaComandosAutofirma | null;
  /** Versión instalada, si se conoce. */
  version: string | null;
  /** Carpeta del Java que trae AutoFirma, si lo trae. */
  java_incluido: string | null;
  /** Certificado raíz local que AutoFirma crea al instalarse, si se encuentra. */
  certificado_raiz_local: string | null;
}

export interface InfoJava {
  ruta: string;
  version: string | null;
  proveedor: string | null;
  origen: 'autofirma' | 'sistema';
}

export type EstadoServicio = 'en_marcha' | 'parado' | 'no_encontrado' | 'desconocido';

export type EstadoTarjeta = 'presente' | 'vacio' | 'no_responde' | 'desconocido';

export interface Lector {
  nombre: string;
  tarjeta: EstadoTarjeta;
  /** Otra aplicación la está usando en exclusiva. */
  en_uso_exclusivo: boolean;
  /** ATR de la tarjeta (identifica el tipo de tarjeta), en hexadecimal. */
  atr?: string;
}

export interface EstadoLectores {
  servicio: EstadoServicio;
  lectores: Lector[];
  /** Explicación si no se han podido consultar. */
  problema?: string;
}

export interface ComponenteDnie {
  nombre: string;
  version?: string;
  /** Ruta del controlador, si se conoce. */
  ruta?: string;
  /** `false` si está registrado pero falta el archivo. */
  existe?: boolean;
}

export interface EstadoDriversDnie {
  /** Programas de instalación relacionados con el DNIe. */
  programas: ProgramaInstalado[];
  /** Controladores de tarjeta registrados en el sistema. */
  controladores: ComponenteDnie[];
  /** Servicio que copia los certificados de la tarjeta al almacén (solo Windows). */
  propagacion_certificados?: EstadoServicio;
}

export interface CertificadoAlmacen {
  /** Certificado en DER. */
  der: Uint8Array;
  /** Nombre legible del almacén. */
  almacen: string;
  tiene_clave_privada: boolean;
  /** Proveedor de la clave (sin abrirla), si se conoce. */
  proveedor_clave?: string;
  /** La clave está en una tarjeta (DNIe u otra). */
  en_tarjeta: boolean;
}

export interface RaizInstalada {
  almacen: string;
  sujeto: string;
  sha1: string;
  sha256: string;
}

export interface Navegador {
  id: 'chrome' | 'edge' | 'firefox' | 'safari';
  nombre: string;
  instalado: boolean;
  version?: string;
  /** Usa el almacén de certificados del sistema (Chrome y Edge en Windows, Safari). */
  usa_almacen_sistema: boolean;
}

export interface EstadoNavegadoresSistema {
  navegadores: Navegador[];
  /** El sistema sabe abrir los enlaces `afirma://` con AutoFirma. */
  protocolo_afirma: boolean | null;
}

export interface SincronizacionHora {
  /** El sistema está configurado para ponerse en hora solo. */
  automatica: boolean | null;
  /** Servidor de hora configurado en el sistema. */
  servidor: string | null;
  servicio: EstadoServicio;
}

export interface EstadoTareaAvisos {
  instalada: boolean;
  /** Programa y argumentos que ejecuta, tal como los guarda el sistema. */
  orden?: string;
  /** El programa y el script que ejecuta siguen existiendo. */
  rutas_correctas?: boolean;
  /** `false` si alguien la ha desactivado. */
  activa?: boolean;
  /** Próxima ejecución (ISO 8601). */
  proxima?: string | null;
  /** Última ejecución (ISO 8601), o `null` si aún no se ha ejecutado. */
  ultima?: string | null;
  /** Código del último resultado (0 = bien), o `null` si aún no se ha ejecutado. */
  ultimo_resultado?: number | null;
}

export interface Plataforma {
  readonly sistema: Sistema;
  programasRelacionados(): Promise<ProgramaInstalado[]>;
  localizarAutofirma(): Promise<UbicacionAutofirma | null>;
  /** Comprueba que la línea de órdenes de AutoFirma responde (sin tocar certificados). */
  probarLineaComandosAutofirma(ubicacion: UbicacionAutofirma): Promise<boolean>;
  javaDeAutofirma(ubicacion: UbicacionAutofirma | null): Promise<InfoJava | null>;
  lectores(): Promise<EstadoLectores>;
  driversDnie(): Promise<EstadoDriversDnie>;
  /** Certificados personales del almacén del sistema (solo parte pública). */
  certificadosPersonales(): Promise<CertificadoAlmacen[]>;
  /** Certificados raíz e intermedios de confianza instalados. */
  raices(): Promise<RaizInstalada[]>;
  navegadores(): Promise<EstadoNavegadoresSistema>;
  sincronizacionHora(): Promise<SincronizacionHora>;
  /** Carpeta donde viven los perfiles de Firefox en este sistema. */
  carpetaPerfilesFirefox(): string;
  /** Abre el gestor de certificados en la pantalla de la persona. */
  abrirGestorCertificados(gestor: 'sistema' | 'firefox'): Promise<void>;
  /**
   * Pregunta a la persona en una ventana del sistema (no en el chat), con «No»
   * como opción por defecto. Devuelve `true` solo si pulsa «Sí».
   */
  confirmar(titulo: string, mensaje: string): Promise<boolean>;
  /**
   * Quita un certificado del almacén personal del usuario (no del equipo).
   * No borra la clave privada. Devuelve `false` si ya no estaba.
   */
  eliminarCertificadoPersonal(huellaSha1: string): Promise<boolean>;
  /** Estado de la tarea programada de avisos de caducidad. */
  estadoTareaAvisos(): Promise<EstadoTareaAvisos>;
  /** Crea o sustituye la tarea programada de avisos (semanal, para el usuario actual). */
  programarTareaAvisos(orden: OrdenTarea, dia: DiaSemana, hora: string): Promise<void>;
  /** Quita la tarea programada de avisos. Devuelve `false` si no existía. */
  quitarTareaAvisos(): Promise<boolean>;
  /** Muestra una notificación del sistema en la pantalla de la persona. */
  notificar(titulo: string, mensaje: string): Promise<void>;
}
