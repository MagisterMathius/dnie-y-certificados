import { diagnosticoCompleto } from './diagnostico/diagnostico_completo.js';
import { estadoAutofirma } from './diagnostico/estado_autofirma.js';
import { estadoDriversDnie } from './diagnostico/estado_drivers_dnie.js';
import { estadoHora } from './diagnostico/estado_hora.js';
import { estadoJava } from './diagnostico/estado_java.js';
import { estadoLector } from './diagnostico/estado_lector.js';
import { estadoNavegadores } from './diagnostico/estado_navegadores.js';
import { estadoRaices } from './diagnostico/estado_raices.js';
import { guiaReparacion } from './diagnostico/guia_reparacion.js';
import type { Herramienta } from './tipos.js';

/** Todas las herramientas del servidor, en el orden de la especificación. */
export const HERRAMIENTAS: readonly Herramienta[] = [
  // Sección 1. Diagnóstico del equipo
  diagnosticoCompleto,
  estadoAutofirma,
  estadoJava,
  estadoLector,
  estadoDriversDnie,
  estadoRaices,
  estadoNavegadores,
  estadoHora,
  guiaReparacion,
] as unknown as readonly Herramienta[];
