import type { webcrypto } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KeyUsageFlags } from '@peculiar/x509';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { guiaPinDnie, guiaRenovarCertificadosDnie } from '../../src/guias/dnie.js';
import {
  diasHasta,
  dnieCaducidadDocumento,
  leerFecha,
} from '../../src/herramientas/dnie/dnie_caducidad_documento.js';
import { dnieCertificados } from '../../src/herramientas/dnie/dnie_certificados.js';
import { dnieDetectado } from '../../src/herramientas/dnie/dnie_detectado.js';
import { dnieProbarFirma } from '../../src/herramientas/dnie/dnie_probar_firma.js';
import type { Contexto } from '../../src/herramientas/tipos.js';
import { argumentosFirmaCades, comprobarSinContrasena } from '../../src/nucleo/autofirma.js';
import { leerFirmaCms } from '../../src/nucleo/cms.js';
import type { ResultadoProceso } from '../../src/nucleo/procesos.js';
import { leerRegistroFirmas, rutaRegistroFirmas } from '../../src/nucleo/registro-firmas.js';
import type { CertificadoAlmacen, Plataforma } from '../../src/plataforma/tipos.js';
import { crearCertificadoConClaves } from '../ayudantes/certificados.js';
import { crearFirmaCms } from '../ayudantes/cms.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

/** AutoFirma simulado: cada prueba decide qué hace la «ventana». */
const simulacion = vi.hoisted(() => ({
  ejecutar: async (
    _programa: string,
    _argumentos: readonly string[],
  ): Promise<ResultadoProceso> => ({
    codigo: 1,
    salida: '',
    errores: '',
    agotado: false,
  }),
}));
vi.mock('../../src/nucleo/autofirma.js', async (original) => {
  const real = await original<typeof import('../../src/nucleo/autofirma.js')>();
  return {
    ...real,
    ejecutarAutofirmaConVentanas: (programa: string, argumentos: readonly string[]) =>
      simulacion.ejecutar(programa, argumentos),
  };
});

/** Datos inventados con el formato real del DNIe (emisor de prueba «AC DNIE 999»). */
const EMISOR_DNIE = {
  C: 'ES',
  O: 'DIRECCION GENERAL DE LA POLICIA',
  OU: 'DNIE',
  CN: 'AC DNIE 999',
};
const TITULAR = {
  '2.5.4.42': 'JUAN',
  '2.5.4.4': 'ESPAÑOL',
  '2.5.4.5': '12345678Z',
  C: 'ES',
};
const ATR_DNIE = '3B7F960000006A444E4965100101550421039000';
const AHORA = new Date('2026-11-29T10:00:00Z');
const CADUCAN = new Date('2028-02-16T12:00:00Z');

let base: string;
let firmaDnie: { der: Uint8Array; claves: webcrypto.CryptoKeyPair };
let autenticacionDnie: Uint8Array;

async function certificadoDnie(uso: 'firma' | 'autenticacion', rsa = false) {
  return crearCertificadoConClaves({
    titular: {
      ...TITULAR,
      CN: `ESPAÑOL PRUEBA, JUAN (${uso === 'firma' ? 'FIRMA' : 'AUTENTICACIÓN'})`,
    },
    emisor: EMISOR_DNIE,
    usos: KeyUsageFlags.digitalSignature,
    politicas: [uso === 'firma' ? '2.16.724.1.2.2.2.3' : '2.16.724.1.2.2.2.4'],
    hasta: CADUCAN,
    rsa,
  });
}

function enAlmacen(der: Uint8Array): CertificadoAlmacen {
  return {
    der,
    almacen: 'Windows · Personal (usuario)',
    tiene_clave_privada: true,
    proveedor_clave: 'Microsoft Smart Card Key Storage Provider',
    en_tarjeta: true,
  };
}

function contexto(cambios: Partial<Plataforma> = {}): Contexto {
  const c = contextoFalso(cambios);
  c.ahora = AHORA;
  c.configuracion.ruta = join(base, 'configuracion', 'configuracion.json');
  return c;
}

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-pruebas-'));
  firmaDnie = await certificadoDnie('firma', true);
  autenticacionDnie = (await certificadoDnie('autenticacion')).der;
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

describe('firmas CMS', () => {
  const texto = new TextEncoder().encode('Texto de prueba sin valor.\n');

  it('identifica al firmante y comprueba una firma RSA como la del DNIe', () => {
    const firma = crearFirmaCms(texto, firmaDnie.der, firmaDnie.claves.privateKey, { rsa: true });
    const leida = leerFirmaCms(firma);
    expect(leida.contenido_incluido).toBe(true);
    expect(leida.firmantes).toHaveLength(1);
    expect(leida.firmantes[0]?.firma_valida).toBe(true);
    expect(leida.firmantes[0]?.huella).toBe('sha256');
    expect(leida.firmantes[0]?.fecha_declarada).toBe('2026-11-29T10:00:00.000Z');
    expect(leida.firmantes[0]?.certificado).toEqual(firmaDnie.der);
  });

  it('comprueba firmas ECDSA y firmas sin el documento dentro', async () => {
    const par = await crearCertificadoConClaves({ titular: { CN: 'PRUEBA ECDSA' } });
    const separada = crearFirmaCms(texto, par.der, par.claves.privateKey, { implicita: false });
    expect(leerFirmaCms(separada).firmantes[0]?.firma_valida).toBeNull();
    expect(leerFirmaCms(separada, texto).firmantes[0]?.firma_valida).toBe(true);
  });

  it('detecta un documento cambiado después de firmar', () => {
    const firma = crearFirmaCms(texto, firmaDnie.der, firmaDnie.claves.privateKey, {
      rsa: true,
      implicita: false,
    });
    const otro = new TextEncoder().encode('Texto cambiado.\n');
    const firmante = leerFirmaCms(firma, otro).firmantes[0];
    expect(firmante?.firma_valida).toBe(false);
    expect(firmante?.motivo).toMatch(/modificado/);
  });

  it('detecta una firma que no corresponde al certificado', async () => {
    const otro = await crearCertificadoConClaves({ titular: { CN: 'OTRA CLAVE' }, rsa: true });
    // Firmado con una clave, pero con el certificado de otra.
    const firma = crearFirmaCms(texto, firmaDnie.der, otro.claves.privateKey, { rsa: true });
    expect(leerFirmaCms(firma).firmantes[0]?.firma_valida).toBe(false);
  });

  it('explica que un archivo no es una firma', () => {
    expect(() => leerFirmaCms(new Uint8Array([1, 2, 3]))).toThrow(/no es una firma/);
  });
});

describe('AutoFirma', () => {
  it('la firma de prueba nunca lleva contraseñas en los argumentos', () => {
    const argumentos = argumentosFirmaCades('entrada.txt', 'salida.csig');
    expect(argumentos.map((a) => a.toLowerCase())).not.toContain('-password');
    expect(argumentos).toEqual([
      'sign',
      '-certgui',
      '-i',
      'entrada.txt',
      '-o',
      'salida.csig',
      '-format',
      'cades',
      '-algorithm',
      'sha256',
      '-store',
      'auto',
    ]);
    expect(() => comprobarSinContrasena(['sign', '-PASSWORD', 'x'])).toThrow();
  });
});

describe('guías del DNIe', () => {
  it('la del PIN nunca lo pide y enlaza con el portal oficial', () => {
    for (const situacion of ['general', 'olvidado', 'bloqueado', 'cambiar', 'perdido'] as const) {
      const guia = guiaPinDnie(situacion);
      expect(guia.pasos.join(' ')).toMatch(/nunca pide/);
      expect(guia.enlaces.every((e) => e.url.startsWith('https://www.'))).toBe(true);
    }
    expect(guiaPinDnie('olvidado').pasos.join(' ')).toMatch(/He olvidado mi contraseña/);
    expect(guiaPinDnie('cambiar').pasos.join(' ')).toMatch(/entre 12 y 16 caracteres/);
  });

  it('la de renovación dice que no hace falta cita y cuántos días quedan', () => {
    const guia = guiaRenovarCertificadosDnie(20);
    const texto = guia.pasos.join(' ');
    expect(texto).toMatch(/quedan 20 días/);
    expect(texto).toMatch(/No hace falta cita previa/);
    expect(guiaRenovarCertificadosDnie(-3).pasos[0]).toMatch(/caducaron hace 3 días/);
    expect(guiaRenovarCertificadosDnie(null).pasos[0]).toMatch(/gratuita/);
  });
});

describe('dnie_detectado', () => {
  it('está listo con un DNIe en el lector y sus certificados visibles', async () => {
    const c = contexto({
      lectores: async () => ({
        servicio: 'en_marcha',
        lectores: [
          { nombre: 'Lector', tarjeta: 'presente', en_uso_exclusivo: false, atr: ATR_DNIE },
        ],
      }),
      certificadosPersonales: async () => [enAlmacen(firmaDnie.der), enAlmacen(autenticacionDnie)],
    });
    const { datos, texto } = await dnieDetectado.ejecutar({}, c);
    expect(datos.estado).toBe('listo');
    expect(datos.certificados_visibles.map((v) => v.uso_dnie).sort()).toEqual([
      'autenticacion',
      'firma',
    ]);
    expect(texto).not.toMatch(/12345678|ESPAÑOL/);
  });

  it('avisa si hay DNIe pero el sistema no ve sus certificados', async () => {
    const c = contexto({
      lectores: async () => ({
        servicio: 'en_marcha',
        lectores: [
          { nombre: 'Lector', tarjeta: 'presente', en_uso_exclusivo: false, atr: ATR_DNIE },
        ],
      }),
    });
    const { datos } = await dnieDetectado.ejecutar({}, c);
    expect(datos.estado).toBe('sin_certificados_visibles');
    expect(datos.semaforo).toBe('ambar');
  });

  it('sin lector, menciona DNIeRemote si está instalado', async () => {
    const c = contexto({
      lectores: async () => ({ servicio: 'en_marcha', lectores: [] }),
      driversDnie: async () => ({
        programas: [{ nombre: 'DNIeRemote' }],
        controladores: [],
      }),
    });
    const { datos, texto } = await dnieDetectado.ejecutar({}, c);
    expect(datos.estado).toBe('sin_lector');
    expect(datos.dnie_remote_instalado).toBe(true);
    expect(texto).toMatch(/Tienes DNIeRemote instalado/);
  });

  it('explica que no puede comprobarlo si el sistema no lo permite', async () => {
    const c = contexto({
      lectores: async () => {
        throw new Error('no disponible');
      },
    });
    const { datos } = await dnieDetectado.ejecutar({}, c);
    expect(datos.estado).toBe('no_comprobado');
    expect(datos.avisos.join(' ')).toMatch(/lectores/);
  });
});

describe('dnie_certificados', () => {
  it('enmascara los datos y avisa si falta el certificado de firma', async () => {
    const c = contexto({ certificadosPersonales: async () => [enAlmacen(autenticacionDnie)] });
    const { datos, texto } = await dnieCertificados.ejecutar({ mostrar_datos_completos: false }, c);
    expect(datos.certificados).toHaveLength(1);
    expect(datos.falta_firma).toBe(true);
    expect(texto).toMatch(/\*\*\*4567\*\*/);
    expect(texto).not.toMatch(/12345678/);
  });
});

describe('dnie_caducidad_documento', () => {
  it('lee fechas en los formatos habituales y rechaza las imposibles', () => {
    expect(leerFecha('28/11/2031')).toEqual({ anio: 2031, mes: 11, dia: 28 });
    expect(leerFecha('2031-11-28')).toEqual({ anio: 2031, mes: 11, dia: 28 });
    expect(leerFecha('1.2.2030')).toEqual({ anio: 2030, mes: 2, dia: 1 });
    expect(leerFecha('31/02/2030')).toBeNull();
    expect(leerFecha('mañana')).toBeNull();
    expect(diasHasta({ anio: 2026, mes: 12, dia: 1 }, new Date(2026, 10, 29, 10))).toBe(2);
  });

  const conCertificados = () =>
    contexto({ certificadosPersonales: async () => [enAlmacen(firmaDnie.der)] });

  it('si los certificados caducan antes, basta con renovarlos', async () => {
    const { datos } = await dnieCaducidadDocumento.ejecutar(
      { fecha_caducidad_documento: '28/11/2031' },
      conCertificados(),
    );
    expect(datos.situacion).toBe('certificados_antes');
    expect(datos.explicacion.join(' ')).toMatch(/sin cita/);
  });

  it('si el documento caduca antes, hay que renovarlo con cita', async () => {
    const { datos, texto } = await dnieCaducidadDocumento.ejecutar(
      { fecha_caducidad_documento: '2027-06-01' },
      conCertificados(),
    );
    expect(datos.situacion).toBe('documento_antes');
    expect(texto).toMatch(/citapreviadnie/);
  });

  it('con el documento caducado, los certificados no valen', async () => {
    const { datos } = await dnieCaducidadDocumento.ejecutar(
      { fecha_caducidad_documento: '01/01/2026' },
      conCertificados(),
    );
    expect(datos.situacion).toBe('documento_caducado');
  });

  it('sin fecha, explica la diferencia', async () => {
    const { datos, texto } = await dnieCaducidadDocumento.ejecutar({}, conCertificados());
    expect(datos.situacion).toBe('sin_fecha');
    expect(texto).toMatch(/De 30 a 69 años: 10 años/);
  });

  it('explica cómo escribir una fecha que no entiende', async () => {
    await expect(
      dnieCaducidadDocumento.ejecutar({ fecha_caducidad_documento: '31/02/2030' }, contexto()),
    ).rejects.toThrow(/No entiendo la fecha/);
  });
});

describe('dnie_probar_firma', () => {
  it('firma un texto temporal, identifica el certificado y lo anota sin datos personales', async () => {
    let carpetaTemporal = '';
    simulacion.ejecutar = async (_programa, argumentos) => {
      const entrada = argumentos[argumentos.indexOf('-i') + 1] ?? '';
      const salida = argumentos[argumentos.indexOf('-o') + 1] ?? '';
      carpetaTemporal = join(entrada, '..');
      const contenido = await readFile(entrada);
      await writeFile(
        salida,
        crearFirmaCms(contenido, firmaDnie.der, firmaDnie.claves.privateKey, { rsa: true }),
      );
      return { codigo: 0, salida: '', errores: '', agotado: false };
    };
    const c = contexto();
    const { datos, texto } = await dnieProbarFirma.ejecutar({}, c);

    expect(datos.firmada).toBe(true);
    expect(datos.firma_valida).toBe(true);
    expect(datos.es_dnie).toBe(true);
    expect(datos.certificado?.uso_dnie).toBe('firma');
    expect(texto).not.toMatch(/12345678|ESPAÑOL/);
    // La carpeta temporal se borra al terminar.
    await expect(readFile(join(carpetaTemporal, 'texto-de-prueba.txt'))).rejects.toThrow();

    const registro = await leerRegistroFirmas(rutaRegistroFirmas(c.configuracion));
    const ultima = registro.at(-1);
    expect(ultima?.operacion).toBe('prueba');
    expect(ultima?.resultado).toBe('firmada');
    expect(ultima?.certificado?.uso_dnie).toBe('firma');
    expect(JSON.stringify(registro)).not.toMatch(/12345678|ESPAÑOL|JUAN/);
  });

  it('si se cancela, no hay firma y queda anotado el intento', async () => {
    simulacion.ejecutar = async () => ({ codigo: 1, salida: '', errores: '', agotado: false });
    const c = contexto();
    const { datos } = await dnieProbarFirma.ejecutar({}, c);
    expect(datos.firmada).toBe(false);
    expect(datos.motivo).toMatch(/cancelara/);
    const registro = await leerRegistroFirmas(rutaRegistroFirmas(c.configuracion));
    expect(registro.at(-1)?.resultado).toBe('no_completada');
  });

  it('explica cómo instalar AutoFirma si no está', async () => {
    const c = contexto({ localizarAutofirma: async () => null });
    await expect(dnieProbarFirma.ejecutar({}, c)).rejects.toMatchObject({
      solucion: expect.stringMatching(/firmaelectronica\.gob\.es/),
    });
  });
});
