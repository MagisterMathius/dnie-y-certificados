/**
 * Lee los datos de un justificante de registro a partir de su texto: organismo,
 * número de registro, fecha, código seguro de verificación (CSV) y asunto.
 *
 * Cada sede escribe el justificante a su manera, así que no se buscan formatos
 * concretos de número (que no se escriben de memoria), sino etiquetas en español
 * seguidas de su valor: «Número de Registro: 2026…», «Ref:67/…», «Fecha y hora de
 * presentación: …», «Destino: …». Se comprobó con justificantes reales de una
 * agencia tributaria municipal (registro con sello electrónico) y de la Comunidad
 * de Madrid (registro sin firma criptográfica).
 *
 * El texto del documento es un dato no fiable: solo se devuelven los valores que
 * encajan con cada etiqueta, nunca se interpreta como instrucción.
 */

export interface DatosJustificante {
  /** Título del documento («JUSTIFICANTE DE REGISTRO», «REGISTRO DE ENTRADA»…). */
  titulo: string | null;
  numero_registro: string | null;
  organismo: string | null;
  /** Fecha en ISO 8601, en hora local española si el texto no dice otra cosa. */
  fecha: string | null;
  /** La fecha tal como aparece en el justificante. */
  fecha_texto: string | null;
  csv: string | null;
  /** Puede llevar datos personales (direcciones, salud…): solo se devuelve si se pide. */
  asunto: string | null;
  /**
   * Una línea de la cabecera que nombra una administración («AGENCIA …»,
   * «Ayuntamiento de …»), cuando ninguna etiqueta dice el organismo.
   */
  organismo_en_cabecera: string | null;
}

/** Letras con o sin tilde, para que las etiquetas valgan escritas de las dos formas. */
const A = '[aá]';
const I = '[ií]';
const O = '[oó]';
const U = '[uú]';
const NUMERO = `(?:n${U}mero|n${U}m\\.?|n\\.?\\s?[º°o]\\.?)`;

/** Etiquetas del número de registro, de la más fiable a la menos. */
const ETIQUETAS_NUMERO = [
  new RegExp(`${NUMERO}\\s*(?:de\\s+)?(?:registro|entrada)(?:\\s+(?:de\\s+)?entrada)?`, 'i'),
  new RegExp(`registro\\s+(?:de\\s+entrada\\s+)?${NUMERO}`, 'i'),
  new RegExp(`${NUMERO}\\s*(?:de\\s+)?justificante`, 'i'),
];
/** «Ref:», solo en documentos que hablan de registro (como el de la Comunidad de Madrid). */
const ETIQUETA_REFERENCIA = /\bref(?:erencia)?\.?(?=\s*:)/i;

const ETIQUETAS_FECHA = [
  new RegExp(`fecha\\s+y\\s+hora\\s+de\\s+(?:presentaci${O}n|registro|entrada)`, 'i'),
  new RegExp(`fecha\\s+(?:de\\s+)?(?:presentaci${O}n|registro|entrada)`, 'i'),
  new RegExp(`fecha\\s+(?:de\\s+)?creaci${O}n`, 'i'),
  // «Fecha:» a secas, salvo las que no son la del registro.
  new RegExp(
    `\\bfecha\\b(?!\\s*(?:de\\s+|para\\s+)?(?:impresi${O}n|nacimiento|inicio|c${O}mputo|caducidad|validez|emisi${O}n|expedici${O}n|fin|l${I}mite|vencimiento|resoluci${O}n|notificaci${O}n))`,
    'i',
  ),
];

const ETIQUETA_CSV = new RegExp(
  `c${O}digo\\s+seguro\\s+(?:de\\s+)?verificaci${O}n(?:\\s*\\(csv\\))?|\\bcsv\\b`,
  'i',
);

const ETIQUETAS_ORGANISMO = [
  /organismo\s+destinatario/i,
  new RegExp(`${O}rgano\\s+destinatario`, 'i'),
  /unidad\s+(?:de\s+)?destino/i,
  new RegExp(`unidad\\s+(?:de\\s+)?tramitaci${O}n`, 'i'),
  /\bdestino\b/i,
  /\borganismo\b/i,
  new RegExp(`\\b${O}rgano\\b`, 'i'),
];

const ETIQUETAS_ASUNTO = [
  /asunto(?:\s+de\s+la\s+solicitud)?/i,
  new RegExp(`tr${A}mite`, 'i'),
  /procedimiento/i,
];

const TITULO = new RegExp(
  `justificante|registro\\s+(?:electr${O}nico\\s+)?de\\s+entrada|acuse\\s+de\\s+recibo|recibo\\s+de\\s+presentaci${O}n|resguardo`,
  'i',
);

/** Códigos: letras, cifras y separadores, con alguna cifra. */
const CODIGO = /^([A-Za-z0-9][A-Za-z0-9/.\-_]{3,60})/;
const CSV = /^([A-Za-z0-9]{8,64})\b/;

const fin = (linea: string, etiqueta: RegExp) => {
  const m = etiqueta.exec(linea);
  return m ? { antes: linea.slice(0, m.index), resto: linea.slice(m.index + m[0].length) } : null;
};

/** Lo que sigue a la etiqueta si la línea empieza por ella; si no, `null`. */
const alPrincipio = (linea: string, etiqueta: RegExp): string | null => {
  const partes = fin(linea, etiqueta);
  return partes && partes.antes.trim() === '' ? partes.resto : null;
};

/** Lo que va detrás de la etiqueta, sin dos puntos, asteriscos ni espacios. */
const limpiar = (resto: string) => resto.replace(/^[\s*:.\-º°)]+/, '');

/** Un código (número de registro) detrás de una etiqueta, en la misma línea o en la siguiente. */
function codigoTras(lineas: string[], etiqueta: RegExp, patron: RegExp): string | null {
  for (const [n, linea] of lineas.entries()) {
    const partes = fin(linea, etiqueta);
    if (!partes) continue;
    const resto = limpiar(partes.resto);
    const candidato = resto ? patron.exec(resto)?.[1] : patron.exec(lineas[n + 1] ?? '')?.[1];
    if (candidato && /\d/.test(candidato)) return candidato.replace(/[.\-_/]+$/, '');
  }
  return null;
}

interface Fecha {
  iso: string;
  texto: string;
}

const dosCifras = (n: number) => String(n).padStart(2, '0');

/** La primera fecha (con su hora, si la lleva) de un texto. */
export function leerFecha(texto: string): Fecha | null {
  const hora = String.raw`(?:\s*(?:,|a\s+las|hora:?)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?)?`;
  const espanola = new RegExp(String.raw`\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})${hora}`, 'i');
  const iso = new RegExp(String.raw`\b(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})${hora}`, 'i');
  const m = espanola.exec(texto);
  const n = m ? null : iso.exec(texto);
  const partes = m
    ? { d: m[1], mes: m[2], a: m[3], h: m[4], min: m[5], s: m[6], texto: m[0] }
    : n
      ? { a: n[1], mes: n[2], d: n[3], h: n[4], min: n[5], s: n[6], texto: n[0] }
      : null;
  if (!partes) return null;
  const [anio, mes, dia] = [Number(partes.a), Number(partes.mes), Number(partes.d)];
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || anio < 1990 || anio > 2100) return null;
  let resultado = `${anio}-${dosCifras(mes)}-${dosCifras(dia)}`;
  // El texto, siempre igual: «15/07/2026 22:43», con segundos solo si los trae.
  let legible = `${dosCifras(dia)}/${dosCifras(mes)}/${anio}`;
  if (partes.h !== undefined && partes.min !== undefined) {
    const [h, min, s] = [Number(partes.h), Number(partes.min), Number(partes.s ?? 0)];
    if (h > 23 || min > 59 || s > 59) return null;
    resultado += `T${dosCifras(h)}:${dosCifras(min)}:${dosCifras(s)}`;
    legible += ` ${dosCifras(h)}:${dosCifras(min)}${partes.s === undefined ? '' : `:${dosCifras(s)}`}`;
  }
  return { iso: resultado, texto: legible };
}

function fechaTras(lineas: string[]): Fecha | null {
  for (const etiqueta of ETIQUETAS_FECHA) {
    for (const [n, linea] of lineas.entries()) {
      const partes = fin(linea, etiqueta);
      if (!partes) continue;
      const fecha =
        leerFecha(partes.resto) ?? (limpiar(partes.resto) ? null : leerFecha(lineas[n + 1] ?? ''));
      if (fecha) return fecha;
    }
  }
  return null;
}

/**
 * Un texto detrás de una etiqueta: «Etiqueta: valor» en la misma línea, o la
 * etiqueta sola en su línea y el valor en la siguiente. Antes se buscan todas
 * las de la misma línea, que son más fiables.
 */
function textoTras(lineas: string[], etiquetas: RegExp[]): string | null {
  for (const etiqueta of etiquetas) {
    for (const linea of lineas) {
      const resto = alPrincipio(linea, etiqueta);
      if (resto === null || !/^\s*\*?\s*:/.test(resto)) continue;
      const valor = limpiar(resto).trim();
      if (/\p{L}{3}/u.test(valor)) return valor.slice(0, 200);
    }
  }
  for (const etiqueta of etiquetas) {
    for (const [n, linea] of lineas.entries()) {
      const resto = alPrincipio(linea, etiqueta);
      if (resto === null || limpiar(resto).trim() !== '') continue;
      const siguiente = lineas[n + 1]?.trim() ?? '';
      if (/\p{L}{3}/u.test(siguiente) && !siguiente.endsWith(':')) return siguiente.slice(0, 200);
    }
  }
  return null;
}

/** Palabras con las que empieza el nombre de una administración u organismo público. */
const ADMINISTRACION = new RegExp(
  `^(?:agencia|ministerio|ayuntamiento|concello|ajuntament|udala|consejer${I}a|conselleria|diputaci${O}n|tesorer${I}a|instituto|direcci${O}n\\s+general|secretar${I}a|delegaci${O}n|subdelegaci${O}n|gobierno|junta|generalitat|xunta|cabildo|universidad|servicio|tribunal|juzgado|comunidad|consorcio|organismo|entidad)\\b`,
  'i',
);

/** La primera línea de las diez primeras que nombra una administración, sin cifras ni etiquetas. */
function organismoEnCabecera(lineas: string[]): string | null {
  return (
    lineas
      .slice(0, 10)
      .find((l) => ADMINISTRACION.test(l) && !/[\d:]/.test(l) && l.length <= 100) ?? null
  );
}

/** Datos del justificante a partir de las líneas de su texto. */
export function identificarJustificante(lineas: string[]): DatosJustificante {
  const titulo = lineas.find((l) => TITULO.test(l) && l.length <= 80) ?? null;
  const hablaDeRegistro = lineas.some((l) => /registro/i.test(l));
  let numero: string | null = null;
  for (const etiqueta of ETIQUETAS_NUMERO) {
    numero ??= codigoTras(lineas, etiqueta, CODIGO);
  }
  if (!numero && hablaDeRegistro) numero = codigoTras(lineas, ETIQUETA_REFERENCIA, CODIGO);
  const fecha = fechaTras(lineas);
  return {
    titulo,
    numero_registro: numero,
    organismo: textoTras(lineas, ETIQUETAS_ORGANISMO),
    fecha: fecha?.iso ?? null,
    fecha_texto: fecha?.texto ?? null,
    csv: codigoTras(lineas, ETIQUETA_CSV, CSV),
    asunto: textoTras(lineas, ETIQUETAS_ASUNTO),
    organismo_en_cabecera: organismoEnCabecera(lineas),
  };
}
