import { z } from 'zod';
import { CODIGOS_PROBLEMA, type CodigoProblema } from '../../guias/reparacion.js';
import { ErrorExplicado, NoDisponibleEnSistema, textoDeError } from '../../nucleo/errores.js';

export const SEMAFOROS = ['verde', 'ambar', 'rojo', 'gris'] as const;
export type Semaforo = (typeof SEMAFOROS)[number];

export const ICONO: Record<Semaforo, string> = {
  verde: '🟢',
  ambar: '🟡',
  rojo: '🔴',
  gris: '⚪',
};

export const PALABRA: Record<Semaforo, string> = {
  verde: 'bien',
  ambar: 'atención',
  rojo: 'problema',
  gris: 'no comprobado',
};

export const esquemaComprobacion = z.object({
  id: z.string(),
  titulo: z.string(),
  estado: z.enum(SEMAFOROS),
  resumen: z.string(),
  problemas: z.array(z.enum(CODIGOS_PROBLEMA)),
  detalles: z.array(z.string()),
});

export type Comprobacion = z.infer<typeof esquemaComprobacion>;

const GRAVEDAD: Record<Semaforo, number> = { verde: 0, gris: 1, ambar: 2, rojo: 3 };

/** El peor de varios estados. */
export function peor(...estados: Semaforo[]): Semaforo {
  return estados.reduce((a, b) => (GRAVEDAD[b] > GRAVEDAD[a] ? b : a), 'verde');
}

/** Construye una comprobación de forma cómoda. */
export class Informe {
  estado: Semaforo = 'verde';
  readonly problemas: CodigoProblema[] = [];
  readonly detalles: string[] = [];

  constructor(
    readonly id: string,
    readonly titulo: string,
  ) {}

  marcar(estado: Semaforo, problema?: CodigoProblema): void {
    this.estado = peor(this.estado, estado);
    if (problema && !this.problemas.includes(problema)) this.problemas.push(problema);
  }

  detalle(texto: string): void {
    this.detalles.push(texto);
  }

  cerrar(resumen: string): Comprobacion {
    return {
      id: this.id,
      titulo: this.titulo,
      estado: this.estado,
      resumen,
      problemas: [...this.problemas],
      detalles: [...this.detalles],
    };
  }
}

/** Texto de una comprobación para mostrar. */
export function textoComprobacion(c: Comprobacion): string {
  const lineas = [`${ICONO[c.estado]} ${c.titulo} (${PALABRA[c.estado]}): ${c.resumen}`];
  for (const detalle of c.detalles) lineas.push(`   - ${detalle}`);
  return lineas.join('\n');
}

/** Comprobación gris para cuando algo no se puede revisar en este sistema o ha fallado. */
export function comprobacionNoHecha(id: string, titulo: string, error: unknown): Comprobacion {
  const motivo =
    error instanceof NoDisponibleEnSistema || error instanceof ErrorExplicado
      ? error.message
      : textoDeError(error);
  return {
    id,
    titulo,
    estado: 'gris',
    resumen: 'No se ha podido comprobar.',
    problemas: [],
    detalles: [motivo],
  };
}

/** Lo que devuelve cada comprobación: su semáforo y sus datos propios. */
export interface ResultadoComprobacion<D> {
  comprobacion: Comprobacion;
  datos: D;
}
