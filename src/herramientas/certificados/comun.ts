import { z } from 'zod';
import {
  DESCRIPCION_TIPO,
  diasRestantes,
  estadoValidez,
  vistaCertificado,
} from '../../nucleo/certificado.js';
import type { CertificadoInventario } from '../../nucleo/inventario.js';

export const TIPOS = [
  'ciudadano',
  'representante',
  'empleado_publico',
  'sello',
  'sede',
  'autoridad',
  'otro',
] as const;

export const argumentoDatosCompletos = z
  .boolean()
  .default(false)
  .describe(
    'Mostrar sin enmascarar el DNI, el nombre completo y el número de serie. Solo si la persona lo pide expresamente.',
  );

export const argumentoIncluirOtros = z
  .boolean()
  .default(false)
  .describe(
    'Incluir también los certificados técnicos de aplicaciones o del sistema, que no sirven para trámites.',
  );

export const argumentoCertificado = z
  .string()
  .min(8)
  .max(64)
  .describe(
    'Identificador del certificado tal como aparece en la lista (16 caracteres hexadecimales).',
  );

export const esquemaResumen = z.object({
  id: z.string(),
  titular: z.string(),
  documento: z.string().nullable(),
  organizacion: z.string().nullable(),
  emisor: z.string(),
  tipo: z.enum(TIPOS),
  tipo_descripcion: z.string(),
  origen: z.enum(['dnie', 'fnmt', 'otro']),
  uso_dnie: z.enum(['autenticacion', 'firma']).nullable(),
  caduca: z.string(),
  dias_restantes: z.number().int(),
  estado_validez: z.enum(['vigente', 'caducado', 'aun_no_valido']),
  ubicaciones: z.array(z.string()),
  tiene_clave_privada: z.boolean(),
  en_tarjeta: z.boolean(),
  tecnico: z.boolean(),
});

export type ResumenCertificado = z.infer<typeof esquemaResumen>;

export function resumir(
  c: CertificadoInventario,
  datosCompletos: boolean,
  ahora: Date,
): ResumenCertificado {
  const vista = vistaCertificado(c.info, datosCompletos);
  return {
    id: c.id,
    titular: vista.titular.nombre_comun,
    documento: vista.titular.documento ?? null,
    organizacion: vista.titular.organizacion ?? null,
    emisor: c.info.emisor.nombre_comun,
    tipo: c.info.tipo,
    tipo_descripcion: DESCRIPCION_TIPO[c.info.tipo],
    origen: c.info.origen,
    uso_dnie: c.info.uso_dnie ?? null,
    caduca: c.info.valido_hasta,
    dias_restantes: diasRestantes(c.info, ahora),
    estado_validez: estadoValidez(c.info, ahora),
    ubicaciones: c.ubicaciones.map((u) => u.nombre),
    tiene_clave_privada: c.tiene_clave_privada,
    en_tarjeta: c.en_tarjeta,
    tecnico: c.tecnico,
  };
}

/** `2026-11-28T…` → `28/11/2026`. */
export function fecha(iso: string): string {
  const d = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

export function textoPlazo(dias: number): string {
  if (dias < 0) return `caducó hace ${-dias} día${dias === -1 ? '' : 's'}`;
  if (dias === 0) return 'caduca hoy';
  return `caduca en ${dias} día${dias === 1 ? '' : 's'}`;
}

/** Nombre corto para mostrar: titular y, si es del DNIe, cuál de sus dos certificados. */
export function nombreCorto(r: ResumenCertificado): string {
  const dnie = r.uso_dnie ? ` · DNIe ${r.uso_dnie === 'firma' ? 'firma' : 'autenticación'}` : '';
  return `${r.titular}${dnie}`;
}

/** Línea de lista: `- [id] titular — tipo · caduca … · dónde`. */
export function lineaCertificado(r: ResumenCertificado): string {
  return `- [${r.id}] ${nombreCorto(r)} — ${r.tipo_descripcion} · ${textoPlazo(r.dias_restantes)} (${fecha(r.caduca)}) · ${r.ubicaciones.join('; ')}`;
}
