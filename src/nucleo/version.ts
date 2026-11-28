import { readFileSync } from 'node:fs';

/** Versión del propio servidor, leída de package.json (funciona desde src/ y desde dist/). */
function leerVersion(): string {
  try {
    const ruta = new URL('../../package.json', import.meta.url);
    const datos = JSON.parse(readFileSync(ruta, 'utf8')) as { version?: unknown };
    return typeof datos.version === 'string' ? datos.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export const VERSION = leerVersion();

/** Compara versiones numéricas («1.9.2» > «1.9»). Devuelve negativo, cero o positivo. */
export function compararVersiones(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diferencia = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diferencia !== 0) return diferencia;
  }
  return 0;
}
