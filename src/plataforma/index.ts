import { crearPlataformaLinux } from './linux/index.js';
import { crearPlataformaMacos } from './macos/index.js';
import type { Plataforma, Sistema } from './tipos.js';
import { crearPlataformaWindows } from './windows/index.js';

export function sistemaActual(plataforma: NodeJS.Platform = process.platform): Sistema {
  if (plataforma === 'win32') return 'windows';
  if (plataforma === 'darwin') return 'macos';
  return 'linux';
}

/**
 * Plataforma del sistema actual. macOS y Linux son EXPERIMENTALES: sus comandos
 * salen de fuentes oficiales, pero solo se han probado con salidas simuladas.
 */
export function crearPlataforma(sistema: Sistema = sistemaActual()): Plataforma {
  if (sistema === 'windows') return crearPlataformaWindows();
  if (sistema === 'macos') return crearPlataformaMacos();
  return crearPlataformaLinux();
}
