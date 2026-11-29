import { createHash } from 'node:crypto';
import { leerFirmaCms, leerSelloTiempo } from '../cms.js';
import { type FirmaVerificada, firmasDeCms } from './tipos.js';

/**
 * Firmas de un PDF (PAdES y firmas PKCS#7 de Acrobat).
 *
 * Cada firma tiene un /ByteRange [a b c d]: lo firmado son los bytes [a, a+b) y
 * [c, c+d); el hueco intermedio es el valor /Contents con la firma CMS en hexadecimal
 * (ISO 32000-1, 12.8.1). Si c+d no llega al final del archivo, el documento se
 * cambió después de esa firma (otra firma, un sello o cualquier otra modificación).
 *
 * Los textos que el firmante pone en la firma (/Reason, /Location, /Name…) son datos
 * del documento: se devuelven tal cual y nunca cambian lo que hace el servidor.
 */

interface FirmaPdfEnBruto {
  rango: [number, number, number, number];
  contenido: Uint8Array;
  diccionario: string;
}

/** Decodifica una cadena de PDF: literal «(…)» con escapes, o hexadecimal «<…>»; UTF-16 si lleva BOM. */
export function textoPdf(valor: string): string {
  let bytes: number[];
  if (valor.startsWith('<')) {
    const hex = valor.slice(1, -1).replace(/\s+/g, '');
    bytes = (hex.match(/.{1,2}/g) ?? []).map((h) => Number.parseInt(h.padEnd(2, '0'), 16));
  } else {
    bytes = [];
    const interior = valor.slice(1, -1);
    for (let i = 0; i < interior.length; i++) {
      const c = interior[i] ?? '';
      if (c !== '\\') {
        bytes.push(c.charCodeAt(0) & 0xff);
        continue;
      }
      const s = interior[++i] ?? '';
      const escapes: Record<string, number> = {
        n: 10,
        r: 13,
        t: 9,
        b: 8,
        f: 12,
        '(': 40,
        ')': 41,
        '\\': 92,
      };
      if (s in escapes) bytes.push(escapes[s] ?? 0);
      else if (/[0-7]/.test(s)) {
        let octal = s;
        while (octal.length < 3 && /[0-7]/.test(interior[i + 1] ?? '')) octal += interior[++i];
        bytes.push(Number.parseInt(octal, 8) & 0xff);
      }
      // Un «\» seguido de salto de línea continúa la cadena: no aporta nada.
    }
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    let texto = '';
    for (let i = 2; i + 1 < bytes.length; i += 2)
      texto += String.fromCharCode(((bytes[i] ?? 0) << 8) | (bytes[i + 1] ?? 0));
    return texto;
  }
  return Buffer.from(bytes).toString('latin1');
}

/** Valor de una clave del diccionario de firma: cadena literal, hexadecimal o nombre. */
function valorDe(diccionario: string, clave: string): string | null {
  const inicio = diccionario.search(new RegExp(`/${clave}(?![A-Za-z])`));
  if (inicio < 0) return null;
  let i = inicio + clave.length + 1;
  while (/\s/.test(diccionario[i] ?? '')) i++;
  const c = diccionario[i];
  if (c === '(') {
    let nivel = 0;
    for (let j = i; j < diccionario.length; j++) {
      const d = diccionario[j];
      if (d === '\\') {
        j++;
        continue;
      }
      if (d === '(') nivel++;
      if (d === ')' && --nivel === 0) return textoPdf(diccionario.slice(i, j + 1));
    }
    return null;
  }
  if (c === '<') {
    const fin = diccionario.indexOf('>', i);
    return fin > i ? textoPdf(diccionario.slice(i, fin + 1)) : null;
  }
  if (c === '/') return diccionario.slice(i + 1).match(/^[^\s/<>[\]()]+/)?.[0] ?? null;
  return null;
}

/** Fecha de PDF «D:20261129103000+01'00'» en ISO 8601. */
export function fechaPdf(texto: string | null): string | null {
  const p = texto?.match(
    /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+-])?(\d{2})?'?(\d{2})?/,
  );
  if (!p) return null;
  const [, a, mes = '01', d = '01', h = '00', mi = '00', s = '00', signo, zh = '00', zm = '00'] = p;
  const zona = !signo || signo.toUpperCase() === 'Z' ? 'Z' : `${signo}${zh}:${zm}`;
  const fecha = new Date(`${a}-${mes}-${d}T${h}:${mi}:${s}${zona}`);
  return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString();
}

function firmasEnBruto(datos: Uint8Array): FirmaPdfEnBruto[] {
  const texto = Buffer.from(datos.buffer, datos.byteOffset, datos.byteLength).toString('latin1');
  const firmas: FirmaPdfEnBruto[] = [];
  const vistos = new Set<string>();
  for (const m of texto.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)) {
    const rango = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] as [
      number,
      number,
      number,
      number,
    ];
    const [a, b, c, d] = rango;
    const clave = rango.join(',');
    if (vistos.has(clave) || a !== 0 || b <= 0 || c <= b || c + d > datos.length) continue;
    vistos.add(clave);
    // El hueco [b, c) es «<hex>»: se quitan los ángulos y el relleno de ceros.
    const hex = texto.slice(b + 1, c - 1).replace(/[^0-9A-Fa-f]/g, '');
    const contenido = new Uint8Array(Buffer.from(hex, 'hex'));
    // El diccionario de la firma: desde «obj» antes del hueco hasta «endobj» después.
    const desde = Math.max(texto.lastIndexOf('obj', b), 0);
    const hasta = texto.indexOf('endobj', c);
    const diccionario = `${texto.slice(desde, b)} ${texto.slice(c, hasta > c ? hasta : c + 4000)}`;
    firmas.push({ rango, contenido, diccionario });
  }
  // En orden de revisión: la que cubre menos, primero.
  return firmas.sort((x, y) => x.rango[2] + x.rango[3] - (y.rango[2] + y.rango[3]));
}

/** Final real del archivo, sin los saltos de línea que siguen al último %%EOF. */
function finDelPdf(datos: Uint8Array): number {
  let fin = datos.length;
  while (
    fin > 0 &&
    (datos[fin - 1] === 0x0a ||
      datos[fin - 1] === 0x0d ||
      datos[fin - 1] === 0x20 ||
      datos[fin - 1] === 0x00)
  )
    fin--;
  return fin;
}

export function esPdf(datos: Uint8Array): boolean {
  return Buffer.from(datos.subarray(0, 1024)).toString('latin1').includes('%PDF-');
}

export function verificarPdf(datos: Uint8Array): { firmas: FirmaVerificada[]; avisos: string[] } {
  const avisos: string[] = [];
  const brutas = firmasEnBruto(datos);
  const fin = finDelPdf(datos);
  const firmas: FirmaVerificada[] = [];

  for (const bruta of brutas) {
    const [a, b, c, d] = bruta.rango;
    const firmado = Buffer.concat([datos.subarray(a, a + b), datos.subarray(c, c + d)]);
    const subfiltro = valorDe(bruta.diccionario, 'SubFilter') ?? '';
    const cubreTodo = c + d >= fin;
    const detalles = {
      ...(valorDe(bruta.diccionario, 'Reason')
        ? { razon: valorDe(bruta.diccionario, 'Reason') ?? '' }
        : {}),
      ...(valorDe(bruta.diccionario, 'Location')
        ? { lugar: valorDe(bruta.diccionario, 'Location') ?? '' }
        : {}),
      ...(valorDe(bruta.diccionario, 'ContactInfo')
        ? { contacto: valorDe(bruta.diccionario, 'ContactInfo') ?? '' }
        : {}),
      ...(valorDe(bruta.diccionario, 'Name')
        ? { nombre: valorDe(bruta.diccionario, 'Name') ?? '' }
        : {}),
    };
    const fechaM = fechaPdf(valorDe(bruta.diccionario, 'M'));
    const numero = firmas.length + 1;

    if (subfiltro === 'ETSI.RFC3161') {
      // Sello de tiempo de documento: el sello cubre directamente los bytes firmados.
      const sello = leerSelloTiempo(bruta.contenido, firmado);
      firmas.push({
        numero,
        formato: 'PAdES',
        tipo: 'sello_documento',
        firma_de: null,
        certificado: sello.certificado,
        fecha_declarada: sello.fecha,
        sello,
        integridad:
          sello.huella_coincide === null
            ? 'desconocido'
            : sello.huella_coincide
              ? 'intacto'
              : 'modificado',
        firma_correcta: sello.firma_valida,
        motivo: sello.motivo,
        cubre_todo: cubreTodo,
        detalles,
        certificado_firmado: null,
        cadena_incluida: [],
      });
      continue;
    }

    try {
      let cms: ReturnType<typeof leerFirmaCms>;
      if (subfiltro === 'adbe.pkcs7.sha1') {
        // Formato antiguo: la firma lleva dentro la huella SHA-1 de lo firmado.
        cms = leerFirmaCms(bruta.contenido);
        const huella = createHash('sha1').update(firmado).digest();
        if (cms.contenido && !Buffer.from(cms.contenido).equals(huella)) {
          for (const f of cms.firmantes) {
            f.integridad = 'modificado';
            f.firma_valida = false;
            f.motivo =
              'El documento no coincide con el que se firmó: se ha modificado después de firmar.';
          }
        }
      } else {
        cms = leerFirmaCms(bruta.contenido, new Uint8Array(firmado));
      }
      const formato = subfiltro === 'ETSI.CAdES.detached' ? 'PAdES' : 'PDF (PKCS#7)';
      for (const f of firmasDeCms(cms.firmantes, formato, numero > 1, numero, cms.certificados)) {
        firmas.push({
          ...f,
          fecha_declarada: f.fecha_declarada ?? fechaM,
          cubre_todo: cubreTodo,
          detalles: { ...detalles, ...f.detalles },
        });
      }
    } catch {
      firmas.push({
        numero,
        formato: 'PDF (PKCS#7)',
        tipo: numero > 1 ? 'cofirma' : 'firma',
        firma_de: null,
        certificado: null,
        fecha_declarada: fechaM,
        sello: null,
        integridad: 'desconocido',
        firma_correcta: null,
        motivo: `No he podido leer esta firma (formato «${subfiltro || 'desconocido'}»).`,
        cubre_todo: cubreTodo,
        detalles,
        certificado_firmado: null,
        cadena_incluida: [],
      });
    }
  }

  const ultima = brutas.at(-1);
  if (ultima && ultima.rango[2] + ultima.rango[3] < fin) {
    avisos.push(
      'El PDF tiene cambios guardados después de la última firma. Pueden ser inofensivos (rellenar un formulario, añadir anotaciones) o no: las firmas solo garantizan lo que había cuando se hicieron.',
    );
  }
  return { firmas, avisos };
}
