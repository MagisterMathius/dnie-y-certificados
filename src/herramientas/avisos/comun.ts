import { z } from 'zod';
import type { Aviso } from '../../avisos/comprobar.js';
import { textoPlazoAviso } from '../../avisos/comprobar.js';
import type { EstadoTareaAvisos } from '../../plataforma/tipos.js';
import { semaforoCaducidad } from '../certificados/caducidades.js';
import { ICONO } from '../diagnostico/comun.js';

export const esquemaTarea = z.object({
  instalada: z.boolean(),
  orden: z.string().nullable(),
  rutas_correctas: z.boolean().nullable(),
  activa: z.boolean().nullable(),
  proxima: z.string().nullable(),
  ultima: z.string().nullable(),
  ultimo_resultado: z.number().nullable(),
});

export const esquemaAviso = z.object({
  id: z.string(),
  descripcion: z.string(),
  caduca: z.string(),
  dias: z.number().int(),
  plazo: z.number().int(),
});

export function datosTarea(t: EstadoTareaAvisos): z.infer<typeof esquemaTarea> {
  return {
    instalada: t.instalada,
    orden: t.orden ?? null,
    rutas_correctas: t.rutas_correctas ?? null,
    activa: t.activa ?? null,
    proxima: t.proxima ?? null,
    ultima: t.ultima ?? null,
    ultimo_resultado: t.ultimo_resultado ?? null,
  };
}

/** `2026-11-30T10:00:00+01:00` → `30/11/2026 a las 10:00` (hora local del equipo). */
export function fechaHora(iso: string): string {
  const d = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} a las ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/** Líneas de texto sobre el estado de la tarea. */
export function lineasTarea(t: EstadoTareaAvisos): string[] {
  if (!t.instalada) return ['⚪ Los avisos no están programados.'];
  const lineas: string[] = [];
  if (t.rutas_correctas === false) {
    lineas.push(
      '🔴 La tarea de avisos existe, pero apunta a archivos que ya no están (por ejemplo, tras mover o actualizar el servidor). Hay que volver a programarla.',
    );
  } else if (t.activa === false) {
    lineas.push('🟡 La tarea de avisos existe, pero está desactivada.');
  } else {
    lineas.push('🟢 Los avisos están programados: se revisan cada semana.');
  }
  if (t.proxima) lineas.push(`- Próxima revisión: ${fechaHora(t.proxima)}.`);
  if (!t.ultima) {
    lineas.push('- Aún no se ha ejecutado ninguna vez.');
  } else {
    lineas.push(
      `- Última revisión: ${fechaHora(t.ultima)}${t.ultimo_resultado === 0 ? ', sin problemas' : t.ultimo_resultado !== null && t.ultimo_resultado !== undefined ? `, con un error (código ${t.ultimo_resultado})` : ''}.`,
    );
  }
  return lineas;
}

export function lineaAviso(a: Aviso, plazos: readonly number[]): string {
  return `${ICONO[semaforoCaducidad(a.dias, plazos)]} ${a.descripcion}: ${textoPlazoAviso(a)}`;
}
