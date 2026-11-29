import { fileURLToPath } from 'node:url';

/**
 * La tarea programada de avisos ejecuta este mismo programa con la orden
 * «avisos comprobar», sin Claude y sin conectarse a internet.
 */

export const NOMBRE_TAREA_AVISOS = 'DNIe y Certificados - avisos de caducidad';

export const DESCRIPCION_TAREA_AVISOS =
  'Revisa cada semana los certificados de este equipo y avisa en pantalla antes de que caduquen. Creada por DNIe y Certificados (proyecto libre, no oficial). No se conecta a internet.';

export const DIAS_SEMANA = [
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
  'domingo',
] as const;
export type DiaSemana = (typeof DIAS_SEMANA)[number];

export const NOMBRE_DIA: Record<DiaSemana, string> = {
  lunes: 'lunes',
  martes: 'martes',
  miercoles: 'miércoles',
  jueves: 'jueves',
  viernes: 'viernes',
  sabado: 'sábado',
  domingo: 'domingo',
};

export interface OrdenTarea {
  /** Programa que se ejecuta (Node.js). */
  programa: string;
  /** Argumentos: el script del servidor y la orden. */
  argumentos: string[];
}

/** Ruta del script principal compilado (`dist/index.js`). */
export function rutaScriptPrincipal(): string {
  return fileURLToPath(new URL('../index.js', import.meta.url));
}

export function ordenComprobarAvisos(): OrdenTarea {
  return {
    programa: process.execPath,
    argumentos: [rutaScriptPrincipal(), 'avisos', 'comprobar'],
  };
}
