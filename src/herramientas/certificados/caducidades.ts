import { z } from 'zod';
import { crearInventario } from '../../nucleo/inventario.js';
import { ICONO, SEMAFOROS, type Semaforo } from '../diagnostico/comun.js';
import { definirHerramienta } from '../tipos.js';
import {
  argumentoIncluirOtros,
  esquemaResumen,
  fecha,
  nombreCorto,
  resumir,
  textoPlazo,
} from './comun.js';

/**
 * Color según los días que faltan y los plazos de aviso configurados
 * (por defecto 90, 30 y 7): rojo si ha caducado o está dentro del plazo más corto,
 * ámbar dentro de cualquier otro plazo y verde fuera de todos.
 */
export function semaforoCaducidad(dias: number, plazos: readonly number[]): Semaforo {
  const ordenados = [...plazos].sort((a, b) => a - b);
  if (dias < 0 || dias <= (ordenados[0] ?? 7)) return 'rojo';
  if (dias <= (ordenados.at(-1) ?? 90)) return 'ambar';
  return 'verde';
}

export const caducidades = definirHerramienta({
  nombre: 'caducidades',
  titulo: 'Caducidades de los certificados',
  descripcion:
    'Ordena los certificados de la persona del más urgente al menos urgente según los días que les quedan, con un color según los plazos de aviso configurados (por defecto 90, 30 y 7 días). ' +
    'Solo lee la parte pública de los certificados y no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: { incluir_otros: argumentoIncluirOtros },
  salida: {
    plazos_aviso: z.array(z.number().int()),
    certificados: z.array(esquemaResumen.extend({ semaforo: z.enum(SEMAFOROS) })),
  },
  async ejecutar({ incluir_otros }, contexto) {
    const plazos = contexto.configuracion.configuracion.avisos.dias_antelacion;
    const inventario = await crearInventario(contexto);
    const lista = inventario.certificados
      .filter((c) => incluir_otros || !c.tecnico)
      .map((c) => resumir(c, false, contexto.ahora))
      .sort((a, b) => a.dias_restantes - b.dias_restantes)
      .map((r) => ({ ...r, semaforo: semaforoCaducidad(r.dias_restantes, plazos) }));

    const lineas =
      lista.length === 0
        ? ['No he encontrado certificados personales.']
        : [
            `Caducidades (avisos a ${[...plazos].sort((a, b) => b - a).join(', ')} días):`,
            '',
            ...lista.map(
              (r) =>
                `${ICONO[r.semaforo]} [${r.id}] ${nombreCorto(r)}: ${textoPlazo(r.dias_restantes)} (${fecha(r.caduca)})`,
            ),
          ];
    return { texto: lineas.join('\n'), datos: { plazos_aviso: plazos, certificados: lista } };
  },
});
