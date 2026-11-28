/**
 * Errores con explicación para la persona: qué ha pasado y qué puede hacer.
 *
 * Toda herramienta que falle debe lanzar un `ErrorExplicado` (o dejar que
 * `textoDeError` traduzca el error) para no devolver nunca un "error interno"
 * sin más.
 */
export class ErrorExplicado extends Error {
  readonly solucion: string | undefined;

  constructor(mensaje: string, solucion?: string, opciones?: { cause?: unknown }) {
    super(mensaje, opciones);
    this.name = 'ErrorExplicado';
    this.solucion = solucion;
  }
}

/** Una función que todavía no existe para el sistema operativo actual. */
export class NoDisponibleEnSistema extends ErrorExplicado {
  constructor(que: string, sistema: string) {
    super(
      `${que} todavía no está disponible en ${sistema}.`,
      'Esta parte del proyecto se está preparando para este sistema. Mientras tanto, puedes revisarlo a mano con la guía de reparación.',
    );
    this.name = 'NoDisponibleEnSistema';
  }
}

/** Convierte cualquier error en un texto en español con causa y, si se sabe, solución. */
export function textoDeError(error: unknown): string {
  if (error instanceof ErrorExplicado) {
    return error.solucion
      ? `${error.message}\n\nQué puedes hacer: ${error.solucion}`
      : error.message;
  }
  const codigo = (error as { code?: unknown } | null)?.code;
  if (codigo === 'ENOENT') {
    return 'No se encuentra un archivo o programa necesario. Comprueba que la ruta existe y que el programa está instalado.';
  }
  if (codigo === 'EACCES' || codigo === 'EPERM') {
    return 'El sistema no ha dado permiso para hacer esta operación. Comprueba los permisos del archivo o la carpeta.';
  }
  if (codigo === 'ETIMEDOUT' || codigo === 'ECONNREFUSED' || codigo === 'ENOTFOUND') {
    return 'No se ha podido conectar con el servicio externo. Comprueba tu conexión a internet y vuelve a intentarlo.';
  }
  const detalle = error instanceof Error ? error.message : String(error);
  return `Ha ocurrido un problema inesperado: ${detalle}. Si se repite, abre una incidencia en https://github.com/MagisterMathius/dnie-y-certificados/issues con este mensaje.`;
}
