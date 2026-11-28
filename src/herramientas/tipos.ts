import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { z } from 'zod';
import type { ConfiguracionCargada } from '../nucleo/configuracion.js';
import type { Plataforma } from '../plataforma/tipos.js';

/** Tipos de herramienta de la especificación (secciones 1 a 7). */
export type TipoHerramienta = 'lectura' | 'accion' | 'configuracion' | 'modificacion';

/** Lo que recibe cada herramienta al ejecutarse. Se crea de nuevo en cada llamada. */
export interface Contexto {
  plataforma: Plataforma;
  configuracion: ConfiguracionCargada;
  ahora: Date;
}

export interface ResultadoHerramienta<D> {
  /** Texto en español para la persona. */
  texto: string;
  /** Los mismos datos, estructurados (deben cumplir el esquema de salida). */
  datos: D;
}

export interface Herramienta<
  E extends z.ZodRawShape = z.ZodRawShape,
  S extends z.ZodRawShape = z.ZodRawShape,
> {
  /** Nombre de la especificación, en snake_case y ASCII. */
  nombre: string;
  titulo: string;
  /** Qué hace, qué no hace y si usa la red. Sin instrucciones al modelo. */
  descripcion: string;
  tipo: TipoHerramienta;
  /** Hace consultas de red (aunque se puedan desactivar). */
  usa_red: boolean;
  entrada: E;
  salida: S;
  ejecutar(
    argumentos: z.output<z.ZodObject<E>>,
    contexto: Contexto,
  ): Promise<ResultadoHerramienta<z.output<z.ZodObject<S>>>>;
}

/** Ayuda a escribir herramientas con los tipos bien inferidos. */
export function definirHerramienta<E extends z.ZodRawShape, S extends z.ZodRawShape>(
  herramienta: Herramienta<E, S>,
): Herramienta<E, S> {
  return herramienta;
}

/** Anotaciones MCP según el tipo de la especificación (tabla de CLAUDE.md). */
export function anotacionesDe(
  herramienta: Pick<Herramienta, 'titulo' | 'tipo' | 'usa_red'>,
): ToolAnnotations {
  const comunes = { title: herramienta.titulo, openWorldHint: herramienta.usa_red };
  switch (herramienta.tipo) {
    case 'lectura':
      return { ...comunes, readOnlyHint: true };
    case 'accion':
      return { ...comunes, readOnlyHint: false, destructiveHint: false };
    case 'configuracion':
      return { ...comunes, readOnlyHint: false, destructiveHint: false, idempotentHint: true };
    case 'modificacion':
      return { ...comunes, readOnlyHint: false, destructiveHint: true };
  }
}
