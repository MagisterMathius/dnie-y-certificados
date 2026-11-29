import { crc32, deflateSync } from 'node:zlib';

/**
 * Aspecto de la firma visible en PDF.
 *
 * AutoFirma dibuja la firma visible con un solo bloque de texto (una letra, un tamaño
 * y un color para todo) y, si se le da, una imagen de fondo con el texto encima.
 * Datos del código oficial de AutoFirma (https://github.com/ctt-gob-es/clienteafirma),
 * leídos el 29/11/2026:
 * - PdfExtraParams.java: «layer2FontFamily» (0 Courier, por defecto; 1 Helvética;
 *   2 Times Roman) y «layer2FontSize» (número entero, 12 por defecto).
 * - PdfVisibleAreasUtils.getFont: «layer2FontColor» se pasa a minúsculas antes de buscarlo
 *   en una tabla con «lightGray» y «darkGray» en mayúsculas, así que esos dos salen en
 *   negro (comprobado firmando el 29/11/2026). Se deja el negro por defecto: se lee mejor.
 * - PdfSessionManager.java: su propio texto por defecto separa las líneas con «\n»;
 *   si hay imagen de rúbrica y también «layer2Text», el texto se escribe encima.
 * - PdfPreProcessor.java e ImageUtils.java: la imagen se puede dar como ruta (menos de
 *   500 caracteres; la línea de órdenes desactiva el modo seguro en
 *   CommandLineLauncher.java) y se convierte a JPEG si es otro formato, como PNG.
 * - PdfSignatureAppearance.java (clienteafirma-external): margen de 2 puntos, interlineado
 *   igual al tamaño de letra e imagen escalada sin deformar y centrada.
 */

export const ESTILOS_FIRMA = ['tinta', 'moderno', 'sencillo'] as const;
export type EstiloFirma = (typeof ESTILOS_FIRMA)[number];

/** «layer2FontFamily» = 1: Helvética. */
export const LETRA_HELVETICA = '1';

/** Ruta más larga que AutoFirma acepta como ruta de imagen (PdfPreProcessor.MAX_PATH_SIZE). */
export const RUTA_IMAGEN_MAXIMA = 499;

/** Texto de la firma visible: el de la persona o uno ordenado en líneas. */
export function textoFirmaVisible(pdf: {
  texto?: string;
  motivo?: string;
  lugar?: string;
}): string {
  if (pdf.texto) return pdf.texto.replace(/\r\n?/g, '\n');
  const lineas = [
    'Firmado digitalmente por',
    '$$SUBJECTCN$$',
    'Fecha: $$SIGNDATE=dd/MM/yyyy HH:mm$$',
  ];
  if (pdf.motivo) lineas.push('Motivo: $$REASON$$');
  if (pdf.lugar) lineas.push('Lugar: $$LOCATION$$');
  return lineas.join('\n');
}

/**
 * Tamaño de letra (entero) para que el texto quepa en el recuadro. Se reserva una
 * línea más por si el nombre no cabe en una, y se calcula el ancho para unos 34
 * caracteres por línea (un nombre completo en mayúsculas).
 */
export function tamanoLetraFirma(texto: string, ancho: number, alto: number): number {
  const lineas = texto.split('\n').length;
  const porAlto = (alto - 4) / (lineas + 1.3);
  const porAncho = (ancho - 4) / (34 * 0.6);
  return Math.max(6, Math.min(11, Math.floor(Math.min(porAlto, porAncho))));
}

/**
 * AutoFirma escribe el texto desde arriba del recuadro. Para centrarlo en vertical se
 * añaden líneas vacías al principio, dejando siempre sitio para una línea más por si
 * el nombre no cabe en una.
 */
export function centrarTextoFirma(texto: string, alto: number, tamano: number): string {
  const lineas = texto.split('\n').length;
  const libre = alto - 4 - (lineas + 1) * tamano;
  const vacias = Math.max(0, Math.min(2, Math.floor(libre / 2 / tamano)));
  return '\n'.repeat(vacias) + texto;
}

export type Color = readonly [number, number, number];
const BLANCO: Color = [255, 255, 255];
const PANEL: Color = [244, 247, 251];
const BORDE: Color = [172, 188, 207];
const MARCA: Color = [222, 230, 240];

/** Píxeles por punto: suficiente para que se vea nítido al ampliar. */
export const ESCALA = 4;
export const ANCHO_MAXIMO_PX = 2400;

export function mezcla(a: Color, b: Color, t: number): Color {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export const limitar = (x: number) => Math.max(0, Math.min(1, x));

/** Distancia con signo a un rectángulo de esquinas redondeadas (negativa dentro). */
function distanciaRecuadro(
  x: number,
  y: number,
  ancho: number,
  alto: number,
  radio: number,
): number {
  const qx = Math.abs(x - ancho / 2) - (ancho / 2 - radio);
  const qy = Math.abs(y - alto / 2) - (alto / 2 - radio);
  const fuera = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return fuera + Math.min(Math.max(qx, qy), 0) - radio;
}

/**
 * Silueta de una plumilla con la punta hacia abajo, en un cuadro de alto 1 centrado
 * en el origen: contorno, agujero y ranura.
 */
const CONTORNO_PLUMILLA: Array<[number, number]> = (() => {
  const derecha: Array<[number, number]> = [
    [0.19, -0.5],
    [0.29, -0.2],
  ];
  // Curva cuadrática del hombro (0.29, -0.2) a la punta (0, 0.5), control (0.27, 0.22).
  for (let i = 1; i <= 14; i++) {
    const t = i / 14;
    const u = 1 - t;
    derecha.push([u * u * 0.29 + 2 * u * t * 0.27, u * u * -0.2 + 2 * u * t * 0.22 + t * t * 0.5]);
  }
  const izquierda = derecha
    .slice(0, -1)
    .reverse()
    .map(([x, y]) => [-x, y] as [number, number]);
  return [...derecha, ...izquierda];
})();

export function dentroPoligono(x: number, y: number, puntos: Array<[number, number]>): boolean {
  let dentro = false;
  for (let i = 0, j = puntos.length - 1; i < puntos.length; j = i++) {
    const [xi, yi] = puntos[i] as [number, number];
    const [xj, yj] = puntos[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function dentroPlumilla(x: number, y: number): boolean {
  if (!dentroPoligono(x, y, CONTORNO_PLUMILLA)) return false;
  if (Math.hypot(x, y + 0.06) < 0.075) return false; // agujero
  if (Math.abs(x) < 0.014 && y > -0.06) return false; // ranura hasta la punta
  if (Math.abs(y + 0.34) < 0.018) return false; // cuello
  return true;
}

/**
 * Imagen de fondo (PNG) para el estilo «moderno»: panel claro con borde fino y
 * esquinas redondeadas, y una plumilla muy tenue a la derecha como marca de agua.
 * Tiene la misma proporción que el recuadro, así que lo llena entero.
 */
export function fondoFirmaPng(anchoPt: number, altoPt: number): Buffer {
  const escala = Math.max(1, Math.min(ESCALA, ANCHO_MAXIMO_PX / anchoPt));
  const ancho = Math.max(1, Math.round(anchoPt * escala));
  const alto = Math.max(1, Math.round(altoPt * escala));
  const pixeles = new Uint8Array(ancho * alto * 3);

  const grosor = 0.8 * escala;
  const radio = Math.min(4 * escala, alto / 2, ancho / 2);
  // Plumilla: 85 % del alto, girada 40 grados, con la punta hacia abajo a la izquierda.
  const tamano = alto * 0.85;
  const cx = ancho - Math.min(alto * 0.5, ancho * 0.25);
  const cy = alto / 2;
  const coseno = Math.cos((40 * Math.PI) / 180);
  const seno = Math.sin((40 * Math.PI) / 180);
  const muestras = 4;

  for (let fila = 0; fila < alto; fila++) {
    for (let columna = 0; columna < ancho; columna++) {
      const px = columna + 0.5;
      const py = fila + 0.5;
      const d = distanciaRecuadro(px, py, ancho, alto, radio);
      // Cobertura con bordes suavizados (un píxel de transición).
      const exterior = limitar(0.5 - d);
      const interior = limitar(0.5 - (d + grosor));

      let relleno = PANEL;
      const dx = px - cx;
      const dy = py - cy;
      if (Math.abs(dx) < tamano * 0.6 && Math.abs(dy) < tamano * 0.6) {
        let cubierto = 0;
        for (let i = 0; i < muestras; i++) {
          for (let j = 0; j < muestras; j++) {
            const sx = dx + (i + 0.5) / muestras - 0.5;
            const sy = dy + (j + 0.5) / muestras - 0.5;
            // Giro inverso para llevar el punto al sistema de la plumilla.
            const lx = (sx * coseno + sy * seno) / tamano;
            const ly = (-sx * seno + sy * coseno) / tamano;
            if (dentroPlumilla(lx, ly)) cubierto++;
          }
        }
        if (cubierto) relleno = mezcla(PANEL, MARCA, cubierto / (muestras * muestras));
      }

      const color = mezcla(mezcla(BLANCO, BORDE, exterior), relleno, interior);
      const k = (fila * ancho + columna) * 3;
      pixeles[k] = Math.round(color[0]);
      pixeles[k + 1] = Math.round(color[1]);
      pixeles[k + 2] = Math.round(color[2]);
    }
  }
  return codificarPng(ancho, alto, pixeles);
}

function bloque(tipo: string, datos: Buffer): Buffer {
  const cabecera = Buffer.alloc(8);
  cabecera.writeUInt32BE(datos.length, 0);
  cabecera.write(tipo, 4, 'latin1');
  const comprobacion = Buffer.alloc(4);
  comprobacion.writeUInt32BE(crc32(Buffer.concat([cabecera.subarray(4), datos])) >>> 0, 0);
  return Buffer.concat([cabecera, datos, comprobacion]);
}

/** PNG en color (RGB de 8 bits), sin filtros y comprimido con zlib. */
export function codificarPng(ancho: number, alto: number, rgb: Uint8Array): Buffer {
  const filas = Buffer.alloc((ancho * 3 + 1) * alto);
  for (let fila = 0; fila < alto; fila++) {
    filas.set(rgb.subarray(fila * ancho * 3, (fila + 1) * ancho * 3), fila * (ancho * 3 + 1) + 1);
  }
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque('IHDR', cabecera),
    bloque('IDAT', deflateSync(filas, { level: 9 })),
    bloque('IEND', Buffer.alloc(0)),
  ]);
}
