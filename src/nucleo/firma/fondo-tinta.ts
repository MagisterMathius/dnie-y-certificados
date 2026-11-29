import {
  ANCHO_MAXIMO_PX,
  type Color,
  codificarPng,
  dentroPoligono,
  ESCALA,
  limitar,
  mezcla,
} from './apariencia.js';

/**
 * Fondo del estilo «tinta»: sin recuadro. Un velo cálido que se funde con el blanco
 * de la página, una plumilla estilográfica en dos tonos con su capuchón, una mancha
 * de tinta que se difumina y un trazo caligráfico que se adelgaza hacia la izquierda,
 * por debajo del texto. Dibujo propio, con colores vivos de tono medio para que el
 * texto negro de AutoFirma se lea bien encima. El lado izquierdo, donde va el texto,
 * queda casi blanco.
 */

const NARANJA: Color = [240, 120, 42];
const NARANJA_OSCURO: Color = [196, 86, 22];
const MOSTAZA: Color = [232, 178, 30];
const MOSTAZA_CLARO: Color = [246, 210, 102];
const VERDE: Color = [63, 163, 77];
const VERDE_CLARO: Color = [140, 198, 63];
const VERDE_OSCURO: Color = [38, 112, 58];
const GRABADO: Color = [150, 70, 20];
const VELO_CALIDO: Color = [255, 233, 199];
const VELO_VERDE: Color = [227, 244, 225];

/** Mezcla un color sobre el píxel con una opacidad. */
type Pixel = [number, number, number];

function pintar(p: Pixel, color: Color, a: number) {
  if (a <= 0) return;
  const t = Math.min(1, a);
  p[0] += (color[0] - p[0]) * t;
  p[1] += (color[1] - p[1]) * t;
  p[2] += (color[2] - p[2]) * t;
}

/** Contorno de la plumilla (punta en (0, 0.5), hombros arriba), en unidades de su alto. */
const NIB: Array<[number, number]> = (() => {
  const derecha: Array<[number, number]> = [[0.2, -0.5]];
  // Hombro y costado: curva cuadrática de (0.31, -0.18) a la punta, control (0.24, 0.24).
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const u = 1 - t;
    derecha.push([u * u * 0.31 + 2 * u * t * 0.24, u * u * -0.18 + 2 * u * t * 0.24 + t * t * 0.5]);
  }
  const izquierda = derecha
    .slice(0, -1)
    .reverse()
    .map(([x, y]) => [-x, y] as [number, number]);
  return [...derecha, ...izquierda];
})();

/** Color de la pluma en un punto local, o `null` si el punto queda fuera. */
function colorPluma(x: number, y: number): Color | null {
  // Cuerpo verde (sale por la esquina) y anillo del capuchón.
  if (y < -0.5) {
    if (y > -0.64 && Math.abs(x) < 0.25) {
      const brillo = 1 - Math.abs(x + 0.08) / 0.3;
      return mezcla(MOSTAZA, MOSTAZA_CLARO, limitar(brillo)); // anillo dorado
    }
    if (y <= -0.64 && Math.abs(x) < 0.27 - (y < -1.3 ? 0 : 0)) {
      const brillo = limitar(1 - Math.abs(x + 0.1) / 0.22);
      return mezcla(VERDE_OSCURO, VERDE_CLARO, brillo * 0.8); // cuerpo con reflejo
    }
    return null;
  }
  if (!dentroPoligono(x, y, NIB)) return null;
  if (Math.hypot(x, y + 0.04) < 0.055) return null; // agujero: se ve el fondo
  if (Math.abs(x) < 0.011 && y > -0.04) return GRABADO; // ranura
  const r = Math.hypot(x, y + 0.04);
  // Grabados: dos arcos alrededor del agujero y una línea a cada lado.
  if (y < -0.04 && (Math.abs(r - 0.15) < 0.008 || Math.abs(r - 0.21) < 0.008)) return GRABADO;
  if (y < -0.3 && Math.abs(Math.abs(x) - 0.13) < 0.007) return GRABADO;
  // Dos caras: la izquierda clara (mostaza) y la derecha en sombra (naranja).
  if (x < 0) return mezcla(MOSTAZA_CLARO, MOSTAZA, limitar(-x / 0.3));
  return mezcla(NARANJA, NARANJA_OSCURO, limitar(x / 0.3));
}

/** Radio de la mancha según el ángulo: un círculo con el borde irregular. */
function radioMancha(angulo: number, base: number): number {
  return (
    base *
    (1 +
      0.13 * Math.sin(3 * angulo + 1) +
      0.08 * Math.sin(5 * angulo + 2) +
      0.05 * Math.sin(9 * angulo + 0.5))
  );
}

export function fondoTintaPng(anchoPt: number, altoPt: number): Buffer {
  const escala = Math.max(1, Math.min(ESCALA, ANCHO_MAXIMO_PX / anchoPt));
  const ancho = Math.max(1, Math.round(anchoPt * escala));
  const alto = Math.max(1, Math.round(altoPt * escala));
  const rgb = new Uint8Array(ancho * alto * 3);

  // Punta de la pluma y centro de la mancha: abajo a la derecha (en píxeles, y hacia abajo).
  const puntaX = ancho - Math.min(48 * escala, ancho * 0.3);
  const puntaY = alto - Math.min(14 * escala, alto * 0.2);
  const tamano = alto * 0.6; // alto de la plumilla
  const giro = (40 * Math.PI) / 180;
  const cos = Math.cos(giro);
  const sin = Math.sin(giro);
  const mancha = alto * 0.12;

  // Trazo caligráfico: curva de la mancha hacia la izquierda, por debajo del texto.
  const curva: Array<{ x: number; y: number; grosor: number; t: number }> = [];
  const p0: [number, number] = [puntaX, puntaY];
  const p1: [number, number] = [puntaX - ancho * 0.22, alto * 1.02];
  const p2: [number, number] = [ancho * 0.32, alto * 0.72];
  const p3: [number, number] = [ancho * 0.04, alto * 0.86];
  for (let i = 0; i <= 80; i++) {
    const t = i / 80;
    const u = 1 - t;
    const b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
    curva.push({
      x: b[0] * p0[0] + b[1] * p1[0] + b[2] * p2[0] + b[3] * p3[0],
      y: b[0] * p0[1] + b[1] * p1[1] + b[2] * p2[1] + b[3] * p3[1],
      grosor: (2.8 * (1 - t) ** 0.8 + 0.35) * escala,
      t,
    });
  }
  const gotas = [
    [0.4, 1.9, 0.18],
    [1.3, 2.2, 0.12],
    [2.4, 1.8, 0.15],
    [4.6, 2.0, 0.1],
  ].map(([angulo, distancia, radio]) => ({
    x: puntaX + Math.cos(angulo as number) * (distancia as number) * mancha,
    y: puntaY + Math.sin(angulo as number) * (distancia as number) * mancha,
    r: (radio as number) * mancha,
  }));

  const p: Pixel = [0, 0, 0];
  for (let fila = 0; fila < alto; fila++) {
    for (let columna = 0; columna < ancho; columna++) {
      const x = columna + 0.5;
      const y = fila + 0.5;
      p[0] = 255;
      p[1] = 255;
      p[2] = 255;

      // Velos que se funden con el blanco: sin bordes.
      const dCalido = Math.hypot(x - ancho * 0.82, (y - alto * 0.55) * 1.6) / (ancho * 0.55);
      pintar(p, VELO_CALIDO, 0.75 * limitar(1 - dCalido) ** 2);
      const dVerde = Math.hypot(x, y) / (ancho * 0.45);
      pintar(p, VELO_VERDE, 0.6 * limitar(1 - dVerde) ** 2);

      // Trazo: distancia al tramo más cercano de la curva, con su grosor.
      if (y > alto * 0.62) {
        let mejor = Number.POSITIVE_INFINITY;
        let tMejor = 0;
        for (let i = 1; i < curva.length; i++) {
          const a = curva[i - 1];
          const c = curva[i];
          if (!a || !c) continue;
          const dx = c.x - a.x;
          const dy = c.y - a.y;
          const k = limitar(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1));
          const grosor = a.grosor + (c.grosor - a.grosor) * k;
          const d = Math.hypot(x - (a.x + dx * k), y - (a.y + dy * k)) - grosor / 2;
          if (d < mejor) {
            mejor = d;
            tMejor = a.t + (c.t - a.t) * k;
          }
        }
        const cubre = limitar(0.5 - mejor);
        if (cubre > 0) pintar(p, mezcla(NARANJA, MOSTAZA, tMejor), cubre * (1 - tMejor) ** 0.7);
      }

      // Mancha de tinta: núcleo intenso y halo que se difumina, con unas gotas.
      const dx = x - puntaX;
      const dy = y - puntaY;
      const d = Math.hypot(dx, dy);
      if (d < mancha * 2.6) {
        const borde = radioMancha(Math.atan2(dy, dx), mancha);
        const halo = limitar(1 - (d - borde) / (borde * 1.1));
        if (d > borde) pintar(p, VERDE_CLARO, 0.35 * halo * halo);
        const nucleo = limitar(borde - d + 0.5);
        pintar(p, mezcla(VERDE_OSCURO, VERDE, limitar(d / borde)), nucleo * 0.92);
        for (const g of gotas)
          pintar(p, VERDE, limitar(g.r - Math.hypot(x - g.x, y - g.y) + 0.5) * 0.85);
      }

      // Pluma (con suavizado: 4 × 4 muestras por píxel).
      const rx = x - puntaX;
      const ry = y - puntaY;
      if (rx > -tamano * 0.4 && ry < tamano * 0.4) {
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let i = 0; i < 4; i++) {
          for (let j = 0; j < 4; j++) {
            const sx = rx + (i + 0.5) / 4 - 0.5;
            const sy = ry + (j + 0.5) / 4 - 0.5;
            // Al sistema de la pluma: giro inverso y la punta en (0, 0.5).
            const lx = (sx * cos + sy * sin) / tamano;
            const ly = (-sx * sin + sy * cos) / tamano + 0.5;
            const color = colorPluma(lx, ly);
            if (color) {
              r += color[0];
              g += color[1];
              b += color[2];
              n++;
            }
          }
        }
        if (n) pintar(p, [r / n, g / n, b / n], n / 16);
      }

      const k = (fila * ancho + columna) * 3;
      rgb[k] = Math.round(p[0]);
      rgb[k + 1] = Math.round(p[1]);
      rgb[k + 2] = Math.round(p[2]);
    }
  }
  return codificarPng(ancho, alto, rgb);
}
