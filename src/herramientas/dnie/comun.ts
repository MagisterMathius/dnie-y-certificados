import { z } from 'zod';
import { type CertificadoInventario, crearInventario } from '../../nucleo/inventario.js';
import { semaforoCaducidad } from '../certificados/caducidades.js';
import { esquemaResumen, type ResumenCertificado, resumir } from '../certificados/comun.js';
import { SEMAFOROS } from '../diagnostico/comun.js';
import type { Contexto } from '../tipos.js';

/** Certificados del DNIe que ve el equipo (sistema y Firefox), sin buscar en archivos. */
export async function certificadosDnie(
  contexto: Contexto,
): Promise<{ certificados: CertificadoInventario[]; avisos: string[] }> {
  const inventario = await crearInventario(contexto);
  return {
    certificados: inventario.certificados.filter((c) => c.info.origen === 'dnie'),
    avisos: inventario.avisos,
  };
}

export const esquemaCertificadoDnie = esquemaResumen.extend({ semaforo: z.enum(SEMAFOROS) });
export type CertificadoDnie = z.infer<typeof esquemaCertificadoDnie>;

/** Resumen de cada certificado del DNIe, del que caduca después al que caduca antes. */
export function resumirDnie(
  certificados: CertificadoInventario[],
  contexto: Contexto,
  datosCompletos = false,
): CertificadoDnie[] {
  const plazos = contexto.configuracion.configuracion.avisos.dias_antelacion;
  return certificados
    .map((c) => resumir(c, datosCompletos, contexto.ahora))
    .sort(
      (a, b) =>
        b.dias_restantes - a.dias_restantes || (a.uso_dnie ?? '').localeCompare(b.uso_dnie ?? ''),
    )
    .map((r) => ({ ...r, semaforo: semaforoCaducidad(r.dias_restantes, plazos) }));
}

/**
 * Días que quedan a los certificados actuales del DNIe: los del par que caduca
 * más tarde (si hubiera restos de un DNIe anterior, se ignoran).
 */
export function diasCertificadosActuales(resumenes: ResumenCertificado[]): number | null {
  if (resumenes.length === 0) return null;
  return Math.max(...resumenes.map((r) => r.dias_restantes));
}

export function nombreUso(uso: 'autenticacion' | 'firma' | null): string {
  if (uso === 'firma') return 'firma';
  if (uso === 'autenticacion') return 'autenticación';
  return 'uso desconocido';
}
