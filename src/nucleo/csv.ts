/**
 * CSV para hojas de cálculo en español: separador «;», UTF-8 con BOM y saltos CRLF.
 * Los textos vienen de nombres de archivo y certificados (contenido no fiable): una
 * celda que empieza por «=», «+», «-», «@» o un tabulador se escribe precedida de «'»
 * para que la hoja de cálculo no la ejecute como fórmula.
 */

export function celdaCsv(valor: string | number | boolean | null | undefined): string {
  if (valor === null || valor === undefined) return '';
  let texto = String(valor);
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export function crearCsv(
  cabecera: readonly string[],
  filas: ReadonlyArray<ReadonlyArray<unknown>>,
): Buffer {
  const lineas = [cabecera, ...filas].map((fila) =>
    fila.map((v) => celdaCsv(v as string | number | boolean | null | undefined)).join(';'),
  );
  // Marca de orden de bytes (BOM): Excel reconoce así que el archivo es UTF-8.
  return Buffer.from(`${String.fromCharCode(0xfeff)}${lineas.join('\r\n')}\r\n`, 'utf8');
}
