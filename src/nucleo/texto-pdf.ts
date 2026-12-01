import { getDocumentProxy } from 'unpdf';

/**
 * Texto de un PDF, línea a línea, con el lector de PDF de Mozilla (pdf.js, Apache-2.0)
 * que lleva dentro el paquete unpdf (MIT).
 *
 * Seguridad: el PDF es contenido no fiable. Se carga desde memoria, sin fuentes
 * del sistema, sin tipos de letra cargados en el navegador y sin direcciones de
 * las que descargar nada, así que no se lee ningún archivo ni se conecta a ningún
 * sitio. Solo se muestran errores («verbosity» 0): los avisos informativos de
 * pdf.js irían a la salida estándar, que es la del protocolo MCP.
 */

export interface OpcionesTextoPdf {
  /** Cuántas páginas leer como máximo, desde la primera. */
  paginas?: number;
}

interface Trozo {
  texto: string;
  x: number;
  y: number;
  ancho: number;
  tamano: number;
}

/** Une los trozos de texto de una página en líneas, de arriba abajo y de izquierda a derecha. */
export function unirEnLineas(trozos: Trozo[]): string[] {
  const filas: Trozo[][] = [];
  const ordenados = [...trozos].sort((a, b) => b.y - a.y || a.x - b.x);
  for (const trozo of ordenados) {
    const fila = filas.at(-1);
    const referencia = fila?.[0];
    // Misma línea si la altura casi coincide (menos de un tercio del tamaño de letra).
    if (fila && referencia && Math.abs(referencia.y - trozo.y) <= Math.max(2, trozo.tamano / 3)) {
      fila.push(trozo);
    } else {
      filas.push([trozo]);
    }
  }
  return filas
    .map((fila) => {
      fila.sort((a, b) => a.x - b.x);
      let linea = '';
      let fin: number | null = null;
      for (const t of fila) {
        // Espacio si hay hueco entre un trozo y el siguiente (más de un 15 % del tamaño de letra).
        if (fin !== null && t.x - fin > t.tamano * 0.15 && !linea.endsWith(' ')) linea += ' ';
        linea += t.texto;
        fin = t.x + t.ancho;
      }
      return linea.replace(/\s+/g, ' ').trim();
    })
    .filter((l) => l.length > 0);
}

/** Líneas de texto de cada página (las primeras `paginas`). */
export async function textoDePdf(
  datos: Uint8Array,
  opciones: OpcionesTextoPdf = {},
): Promise<string[][]> {
  // pdf.js puede quedarse con el búfer que recibe: se le pasa una copia.
  const documento = await getDocumentProxy(new Uint8Array(datos), {
    verbosity: 0,
    useSystemFonts: false,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    stopAtErrors: false,
  });
  try {
    const total = Math.min(documento.numPages, opciones.paginas ?? documento.numPages);
    const paginas: string[][] = [];
    for (let n = 1; n <= total; n++) {
      const pagina = await documento.getPage(n);
      const contenido = await pagina.getTextContent();
      const trozos: Trozo[] = [];
      for (const item of contenido.items) {
        if (!('str' in item) || item.str.length === 0) continue;
        const [a = 0, b = 0, , , x = 0, y = 0] = item.transform as number[];
        trozos.push({ texto: item.str, x, y, ancho: item.width, tamano: Math.hypot(a, b) || 1 });
      }
      paginas.push(unirEnLineas(trozos));
      pagina.cleanup();
    }
    return paginas;
  } finally {
    await documento.loadingTask.destroy();
  }
}
