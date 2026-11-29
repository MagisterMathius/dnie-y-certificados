/**
 * PDF de solo texto, sin dependencias, para los informes de verificación.
 * Usa la fuente estándar Helvetica con codificación WinAnsi (ISO 32000-1, 9.6.2 y
 * anexo D), que cubre el español (tildes, ñ, ¿, ¡, €). Lo que no cabe se cambia por «?».
 */

const ANCHO_LINEA = 95;
const LINEAS_POR_PAGINA = 54;

/** Caracteres de WinAnsi fuera de Latin-1 que interesan en español (anexo D.2). */
const WIN_ANSI_EXTRA: Record<string, number> = {
  '€': 0x80,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '…': 0x85,
};

function aWinAnsi(texto: string): number[] {
  const bytes: number[] = [];
  for (const c of texto) {
    const extra = WIN_ANSI_EXTRA[c];
    const codigo = c.codePointAt(0) ?? 63;
    if (extra !== undefined) bytes.push(extra);
    else if (codigo >= 0x20 && codigo <= 0xff && !(codigo >= 0x7f && codigo < 0xa0))
      bytes.push(codigo);
    else bytes.push(0x3f);
  }
  return bytes;
}

/** Cadena literal de PDF con los paréntesis y barras escapados. */
function literal(texto: string): Buffer {
  const salida: number[] = [0x28];
  for (const b of aWinAnsi(texto)) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) salida.push(0x5c);
    salida.push(b);
  }
  salida.push(0x29);
  return Buffer.from(salida);
}

/** Parte las líneas largas por palabras. */
export function partirLineas(lineas: readonly string[], ancho = ANCHO_LINEA): string[] {
  const resultado: string[] = [];
  for (const linea of lineas) {
    if (linea.length <= ancho) {
      resultado.push(linea);
      continue;
    }
    const sangria = linea.match(/^\s*(?:[-•]\s+)?/)?.[0].replace(/[-•]/, ' ') ?? '';
    let actual = '';
    for (const palabra of linea.split(' ')) {
      if (`${actual} ${palabra}`.trim().length > ancho && actual) {
        resultado.push(actual);
        actual = `${sangria}${palabra}`;
      } else {
        actual = actual ? `${actual} ${palabra}` : palabra;
      }
    }
    if (actual) resultado.push(actual);
  }
  return resultado;
}

export function crearPdfTexto(titulo: string, lineas: readonly string[]): Uint8Array {
  const todas = partirLineas(lineas);
  const paginas: string[][] = [];
  for (let i = 0; i < Math.max(todas.length, 1); i += LINEAS_POR_PAGINA) {
    paginas.push(todas.slice(i, i + LINEAS_POR_PAGINA));
  }

  const objetos: Buffer[] = [];
  const nuevo = (contenido: Buffer | string) => {
    objetos.push(Buffer.isBuffer(contenido) ? contenido : Buffer.from(contenido, 'latin1'));
    return objetos.length;
  };
  const catalogo = nuevo('');
  const arbol = nuevo('');
  const fuente = nuevo(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  const hojas: number[] = [];
  paginas.forEach((pagina, n) => {
    const partes: Buffer[] = [Buffer.from('BT\n/F1 10 Tf\n13 TL\n50 800 Td\n', 'latin1')];
    if (n === 0) {
      partes.push(
        Buffer.from('/F1 14 Tf\n', 'latin1'),
        literal(titulo),
        Buffer.from(' Tj T* T*\n/F1 10 Tf\n', 'latin1'),
      );
    }
    for (const l of pagina) partes.push(literal(l), Buffer.from(' Tj T*\n', 'latin1'));
    partes.push(
      Buffer.from('ET\nBT\n/F1 8 Tf\n50 30 Td\n', 'latin1'),
      literal(
        `Página ${n + 1} de ${paginas.length} · Generado por DNIe y Certificados (no oficial)`,
      ),
      Buffer.from(' Tj\nET\n', 'latin1'),
    );
    const flujo = Buffer.concat(partes);
    const contenido = nuevo(
      Buffer.concat([
        Buffer.from(`<< /Length ${flujo.length} >>\nstream\n`, 'latin1'),
        flujo,
        Buffer.from('\nendstream', 'latin1'),
      ]),
    );
    hojas.push(
      nuevo(
        `<< /Type /Page /Parent ${arbol} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fuente} 0 R >> >> /Contents ${contenido} 0 R >>`,
      ),
    );
  });
  objetos[catalogo - 1] = Buffer.from(`<< /Type /Catalog /Pages ${arbol} 0 R >>`, 'latin1');
  objetos[arbol - 1] = Buffer.from(
    `<< /Type /Pages /Kids [${hojas.map((h) => `${h} 0 R`).join(' ')}] /Count ${hojas.length} >>`,
    'latin1',
  );

  const trozos: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const posiciones: number[] = [];
  let longitud = trozos[0]?.length ?? 0;
  objetos.forEach((o, i) => {
    posiciones.push(longitud);
    const bloque = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`, 'latin1'),
      o,
      Buffer.from('\nendobj\n', 'latin1'),
    ]);
    trozos.push(bloque);
    longitud += bloque.length;
  });
  const tabla = [
    'xref',
    `0 ${objetos.length + 1}`,
    '0000000000 65535 f ',
    ...posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objetos.length + 1} /Root ${catalogo} 0 R >>`,
    'startxref',
    String(longitud),
    '%%EOF',
    '',
  ].join('\n');
  trozos.push(Buffer.from(tabla, 'latin1'));
  return new Uint8Array(Buffer.concat(trozos));
}
