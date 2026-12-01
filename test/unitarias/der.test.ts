import { beforeAll, describe, expect, it } from 'vitest';
import { leerFirmaCms } from '../../src/nucleo/cms.js';
import { berADer, leerNodo } from '../../src/nucleo/der.js';
import { extraerDocumento } from '../../src/nucleo/extraer-documento.js';
import { crearCertificadoConClaves } from '../ayudantes/certificados.js';
import { crearFirmaCms } from '../ayudantes/cms.js';

const b = (...bytes: number[]) => Uint8Array.from(bytes);
const hex = (datos: Uint8Array) => Buffer.from(datos).toString('hex');

/**
 * Pasa DER a BER como hacen los programas que firman «en streaming» (por ejemplo,
 * `openssl cms -stream`): todo lo construido con longitud indefinida y las OCTET
 * STRING de más de 8 bytes partidas en trozos de 8.
 */
function derABer(datos: Uint8Array): Uint8Array {
  const partes: Uint8Array[] = [];
  let posicion = 0;
  while (posicion < datos.length) {
    const { nodo, siguiente } = leerNodo(datos, posicion);
    if (nodo.etiqueta & 0x20) {
      partes.push(b(nodo.etiqueta, 0x80), derABer(nodo.contenido), b(0, 0));
    } else if (nodo.etiqueta === 0x04 && nodo.contenido.length > 8) {
      partes.push(b(0x24, 0x80));
      for (let i = 0; i < nodo.contenido.length; i += 8) {
        const trozo = nodo.contenido.subarray(i, i + 8);
        partes.push(b(0x04, trozo.length), trozo);
      }
      partes.push(b(0, 0));
    } else {
      partes.push(datos.subarray(posicion, siguiente));
    }
    posicion = siguiente;
  }
  return new Uint8Array(Buffer.concat(partes));
}

describe('BER a DER', () => {
  it('devuelve lo que ya es DER sin tocarlo y sin lo que va detrás', () => {
    const der = b(0x30, 0x06, 0x02, 0x01, 0x05, 0x04, 0x01, 0xaa);
    expect(hex(berADer(der))).toBe(hex(der));
    expect(hex(berADer(new Uint8Array([...der, 0, 0, 0, 0])))).toBe(hex(der));
    // Una longitud DER no mínima dentro de algo que no cambia también se respeta.
    const largo = b(0x30, 0x81, 0x03, 0x02, 0x01, 0x07);
    expect(hex(berADer(largo))).toBe(hex(largo));
  });

  it('pasa las longitudes indefinidas a definidas', () => {
    const ber = b(0x30, 0x80, 0x02, 0x01, 0x05, 0xa0, 0x80, 0x04, 0x01, 0xaa, 0, 0, 0, 0, 0xff);
    expect(hex(berADer(ber))).toBe(
      hex(b(0x30, 0x08, 0x02, 0x01, 0x05, 0xa0, 0x03, 0x04, 0x01, 0xaa)),
    );
  });

  it('une las cadenas partidas en trozos, también anidados', () => {
    const ber = b(0x24, 0x80, 0x04, 0x02, 0x61, 0x62, 0x24, 0x04, 0x04, 0x02, 0x63, 0x64, 0, 0);
    expect(hex(berADer(ber))).toBe(hex(b(0x04, 0x04, 0x61, 0x62, 0x63, 0x64)));
    // BIT STRING: el primer byte de cada trozo son sus bits sobrantes; vale el del último.
    const bits = b(0x23, 0x80, 0x03, 0x02, 0x00, 0xf0, 0x03, 0x02, 0x04, 0xa0, 0, 0);
    expect(hex(berADer(bits))).toBe(hex(b(0x03, 0x03, 0x04, 0xf0, 0xa0)));
  });

  it('escribe las longitudes largas en la forma más corta', () => {
    const contenido = new Uint8Array(300).fill(0x41);
    const ber = new Uint8Array([0x30, 0x80, 0x04, 0x82, 0x01, 0x2c, ...contenido, 0, 0]);
    expect(hex(berADer(ber).subarray(0, 8))).toBe('308201300482012c');
  });

  it('rechaza datos dañados o manipulados', () => {
    expect(() => berADer(b(0x30, 0x80, 0x02, 0x01, 0x05))).toThrow(/truncada/);
    expect(() => berADer(b(0x04, 0x80, 0x00, 0x00))).toThrow(/indefinida/);
    expect(() => berADer(b(0x30, 0x05, 0x02, 0x01))).toThrow(/truncada/);
    expect(() => berADer(b(0x24, 0x80, 0x02, 0x01, 0x05, 0, 0))).toThrow(/otro tipo/);
    const anidada = new Uint8Array([
      ...Array.from({ length: 100 }, () => [0x30, 0x80]).flat(),
      ...new Array(200).fill(0),
    ]);
    expect(() => berADer(anidada)).toThrow(/anidada/);
  });
});

describe('firmas CAdES en BER', () => {
  const contenido = new TextEncoder().encode('Documento inventado para probar firmas en BER.');
  let firma: Uint8Array;

  beforeAll(async () => {
    const f = await crearCertificadoConClaves({
      titular: { CN: 'FIRMANTE BER INVENTADO' },
      rsa: true,
    });
    firma = crearFirmaCms(contenido, f.der, f.claves.privateKey, { rsa: true });
  });

  it('BER y vuelta a DER deja la firma exactamente igual', () => {
    const ber = derABer(firma);
    expect(ber.length).toBeGreaterThan(firma.length);
    expect(hex(berADer(ber))).toBe(hex(firma));
  });

  it('se lee, se comprueba y se saca el documento', () => {
    const cms = leerFirmaCms(derABer(firma));
    expect(cms.contenido_incluido).toBe(true);
    expect(cms.firmantes[0]).toMatchObject({ firma_valida: true, integridad: 'intacto' });
    expect(Buffer.from(extraerDocumento(derABer(firma)).datos).toString('utf8')).toBe(
      'Documento inventado para probar firmas en BER.',
    );
  });
});
