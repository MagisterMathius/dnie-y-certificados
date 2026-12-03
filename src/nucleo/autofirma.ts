import { enmascararTexto } from './enmascarar.js';
import { ejecutar, type ResultadoProceso } from './procesos.js';

/**
 * Llamadas a la línea de órdenes de AutoFirma.
 *
 * Norma innegociable (CLAUDE.md): nunca se usa la opción «-password» ni ninguna
 * otra forma de pasarle el PIN o una contraseña. Los pide siempre AutoFirma, el
 * sistema o el controlador del DNIe en su propia ventana.
 */

/**
 * Cómo se arranca la línea de órdenes de AutoFirma en cada sistema: el programa y los
 * argumentos que van antes de la orden («sign», «listaliases»…). En Windows y Linux es
 * un ejecutable sin argumentos previos; en macOS, el Java del paquete con «-jar».
 */
export interface LineaComandosAutofirma {
  programa: string;
  argumentos: readonly string[];
}

/** Tiempo para que la persona elija el certificado y escriba el PIN. */
export const TIEMPO_FIRMA_MS = 5 * 60_000;

const OPCIONES_PROHIBIDAS = new Set(['-password']);

/**
 * Argumentos de una firma CAdES con ventana para elegir certificado
 * (opciones de «AutofirmaCommandLine sign -help» de AutoFirma 1.9).
 */
export function argumentosFirmaCades(entrada: string, salida: string): string[] {
  return [
    'sign',
    '-certgui',
    '-i',
    entrada,
    '-o',
    salida,
    '-format',
    'cades',
    '-algorithm',
    'sha256',
    '-store',
    'auto',
  ];
}

/**
 * Opciones de AutoFirma que este servidor puede pasar (nunca contraseñas como
 * «ownerPassword», «userPassword» o «tsaPwd»). Nombres del código oficial de AutoFirma.
 */
const OPCIONES_PERMITIDAS = new Set([
  'signatureSubFilter',
  'signReason',
  'signatureProductionCity',
  'signerContact',
  'signaturePage',
  'signaturePositionOnPageLowerLeftX',
  'signaturePositionOnPageLowerLeftY',
  'signaturePositionOnPageUpperRightX',
  'signaturePositionOnPageUpperRightY',
  'layer2Text',
  'layer2FontFamily',
  'layer2FontSize',
  'signatureRubricImage',
  'mode',
  'format',
  'target',
  'tsaURL',
  'tsaPolicy',
  'tsType',
  // Política de firma (AdESPolicy.buildAdESPolicy). «expPolicy» no sirve: la línea de
  // órdenes no la sustituye por estos datos.
  'policyIdentifier',
  'policyIdentifierHash',
  'policyIdentifierHashAlgorithm',
  'policyQualifier',
]);

/**
 * `true` si el texto lleva caracteres de control (saltos de línea, tabuladores…).
 * Con `saltosPermitidos`, el salto de línea normal (LF) no cuenta.
 */
export function tieneControl(texto: string, saltosPermitidos = false): boolean {
  return [...texto].some((c) => {
    const codigo = c.codePointAt(0) ?? 0;
    return codigo < 0x20 && !(saltosPermitidos && codigo === 0x0a);
  });
}

/** Opciones cuyo valor puede llevar saltos de línea reales: el texto de la firma visible. */
const OPCIONES_CON_SALTOS = new Set(['layer2Text']);

/**
 * Texto para «-config»: AutoFirma separa las entradas CLAVE=VALOR con la secuencia
 * literal «\n» (CommandLineLauncher.buildProperties), así que ningún valor puede contenerla.
 * Un salto de línea real no separa entradas: AutoFirma lo deja en el valor. Las opciones
 * con saltos van primero, porque AutoFirma recorta los espacios y saltos del último valor.
 */
export function textoConfig(config: Record<string, string>): string {
  const ordenadas = Object.entries(config).sort(
    ([a], [b]) => Number(OPCIONES_CON_SALTOS.has(b)) - Number(OPCIONES_CON_SALTOS.has(a)),
  );
  const entradas = ordenadas.map(([clave, valor]) => {
    if (!OPCIONES_PERMITIDAS.has(clave))
      throw new Error(`Opción de AutoFirma no permitida: ${clave}`);
    if (tieneControl(valor, OPCIONES_CON_SALTOS.has(clave)) || valor.includes('\\n')) {
      throw new Error(`El valor de «${clave}» no puede llevar saltos de línea ni «\\n».`);
    }
    return `${clave}=${valor}`;
  });
  return entradas.join('\\n');
}

export type OrdenAutofirma = 'sign' | 'cosign' | 'countersign';

/** Argumentos de una firma, cofirma o contrafirma con ventana para elegir certificado. */
export function argumentosOperacion(
  orden: OrdenAutofirma,
  entrada: string,
  salida: string,
  formato: string,
  algoritmo: string,
  config: Record<string, string>,
): string[] {
  const argumentos = [
    orden,
    '-certgui',
    '-i',
    entrada,
    '-o',
    salida,
    '-format',
    formato,
    '-algorithm',
    algoritmo,
    '-store',
    'auto',
  ];
  if (Object.keys(config).length > 0) argumentos.push('-config', textoConfig(config));
  comprobarSinContrasena(argumentos);
  return argumentos;
}

/** Comprueba que ninguna lista de argumentos lleva opciones de contraseña. */
export function comprobarSinContrasena(argumentos: readonly string[]): void {
  if (argumentos.some((a) => OPCIONES_PROHIBIDAS.has(a.toLowerCase()))) {
    throw new Error('Prohibido pasar contraseñas a AutoFirma por argumentos.');
  }
}

/**
 * Ejecuta AutoFirma con sus ventanas visibles: la persona elige el certificado y,
 * si hace falta, escribe el PIN en la ventana que corresponda.
 */
export function ejecutarAutofirmaConVentanas(
  lineaComandos: LineaComandosAutofirma,
  argumentos: readonly string[],
): Promise<ResultadoProceso> {
  const todos = [...lineaComandos.argumentos, ...argumentos];
  comprobarSinContrasena(todos);
  return ejecutar(lineaComandos.programa, todos, {
    tiempoLimiteMs: TIEMPO_FIRMA_MS,
    ventanasVisibles: true,
  });
}

/**
 * Cómo dice AutoFirma que no ha podido firmar. AutoFirma 1.9 escribe en su salida
 * «Error en la operacion de firma: <motivo>» y termina con código 0 (visto en Windows el
 * 02/12/2026). Es el texto «CommandLineLauncher.149» de sus mensajes:
 * https://github.com/ctt-gob-es/clienteafirma/blob/master/afirma-simple/src/main/resources/properties/commandlinemessages/commandlinemessages_es_ES.properties
 * Las versiones más nuevas escriben solo el motivo y terminan con código -1
 * (CommandLineLauncher.java, «closeApp(STATUS_ERROR, …)»). Leídos el 03/12/2026.
 */
const ERROR_DE_FIRMA = /error en la operaci[oó]n de firma\s*:?\s*/i;

const LONGITUD_MAXIMA_MENSAJE = 300;

function lineasDe(texto: string): string[] {
  return texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

/**
 * El mensaje con el que AutoFirma explica por qué no ha firmado, o `null` si no ha dado
 * ninguno. Es texto de un programa externo (un dato, no una instrucción): se devuelve en
 * una sola línea, sin caracteres de control, recortado y con los DNI/NIE enmascarados.
 */
export function mensajeErrorAutofirma(r: ResultadoProceso): string | null {
  if (r.agotado) return null;
  const salida = lineasDe(r.salida);
  let mensaje: string | null = null;
  for (const linea of [...salida, ...lineasDe(r.errores)]) {
    const posicion = linea.search(ERROR_DE_FIRMA);
    if (posicion >= 0) {
      mensaje =
        linea.slice(posicion).replace(ERROR_DE_FIRMA, '') || 'Error en la operación de firma';
      break;
    }
  }
  if (mensaje === null && r.codigo !== 0 && r.codigo !== null) mensaje = salida.at(-1) ?? null;
  if (!mensaje) return null;
  const limpio = enmascararTexto(
    [...mensaje]
      .map((c) => ((c.codePointAt(0) ?? 0) < 0x20 || c === '\u007f' ? ' ' : c))
      .join('')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  if (!limpio) return null;
  return limpio.length > LONGITUD_MAXIMA_MENSAJE
    ? `${limpio.slice(0, LONGITUD_MAXIMA_MENSAJE - 1)}…`
    : limpio;
}

/**
 * Por qué no ha firmado AutoFirma, en palabras y con su mensaje como dato; `null` si no ha
 * dado ningún mensaje (lo normal al cerrar su ventana sin elegir certificado).
 */
export function motivoDeAutofirma(r: ResultadoProceso): string | null {
  const mensaje = mensajeErrorAutofirma(r);
  if (!mensaje) return null;
  // Al cerrar su ventana de certificados sin elegir ninguno, AutoFirma 1.9 dice «Error no
  // reconocido: No se ha seleccionado certificado» (visto en Windows el 03/12/2026; sale del
  // diálogo AOKeyStoreDialog que abre «-certgui» en CommandLineLauncher.java).
  if (/no se ha seleccionado (ning[uú]n )?certificado/i.test(mensaje))
    return `No se ha elegido ningún certificado en AutoFirma: se cerró o canceló su ventana, o no encontró ninguno (si es el DNIe, comprueba que está en el lector). Su mensaje: «${mensaje}».`;
  if (/cancel/i.test(mensaje)) return `Se ha cancelado en AutoFirma. Su mensaje: «${mensaje}».`;
  return (
    `AutoFirma no ha podido firmar. Su mensaje: «${mensaje}». ` +
    'Si el documento se abre bien en su programa, prueba a firmarlo desde AutoFirma para ver si da el mismo error.'
  );
}
