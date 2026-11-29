import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exportarRegistro, registroFirmas } from '../../src/herramientas/registro/registro.js';
import type { Contexto } from '../../src/herramientas/tipos.js';
import {
  compararHuella,
  huellaDocumento,
  prepararPdf,
} from '../../src/herramientas/utilidades/documentos.js';
import { celdaCsv } from '../../src/nucleo/csv.js';
import { leerHuella } from '../../src/nucleo/huellas.js';
import { analizarPdfParaFirmar } from '../../src/nucleo/preparar-pdf.js';
import { anotarFirma, rutaRegistroFirmas } from '../../src/nucleo/registro-firmas.js';
import type { Plataforma } from '../../src/plataforma/tipos.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

/** SHA-256 de «hola» (calculada aparte con «sha256sum»). */
const SHA256_HOLA = 'b221d9dbb083a7f33428d7c2a3c3198ae925614d70210e28716ccaa7cd4ddb79';

let base: string;
beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-utilidades-'));
  await writeFile(join(base, 'hola.txt'), 'hola');
});
afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

function contexto(cambios: Partial<Plataforma> = {}): Contexto {
  const c = contextoFalso(cambios);
  c.configuracion.configuracion.carpetas_permitidas = [base];
  c.configuracion.ruta = join(base, 'config', 'configuracion.json');
  return c;
}

const pdf = (cuerpo: string) =>
  new Uint8Array(Buffer.from(`%PDF-1.7\n${cuerpo}\n%%EOF\n`, 'latin1'));

describe('huellas', () => {
  it('reconoce huellas en hexadecimal y Base64 por su longitud', () => {
    expect(leerHuella(SHA256_HOLA.toUpperCase().match(/../g)?.join(':') ?? '')?.algoritmo).toBe(
      'sha256',
    );
    const b64 = Buffer.from(SHA256_HOLA, 'hex').toString('base64');
    expect(leerHuella(b64)).toMatchObject({ forma: 'base64', algoritmo: 'sha256' });
    expect(leerHuella('d41d8cd98f00b204e9800998ecf8427e')?.algoritmo).toBe('md5');
    expect(leerHuella('no es una huella')).toBeNull();
    expect(leerHuella('abcd')).toBeNull();
  });

  it('huella_documento y comparar_huella', async () => {
    const c = contexto();
    const r = await huellaDocumento.ejecutar(
      { archivo: join(base, 'hola.txt'), algoritmo: 'sha256' },
      c,
    );
    expect(r.datos).toMatchObject({ hexadecimal: SHA256_HOLA, tamano_bytes: 4 });
    const si = await compararHuella.ejecutar(
      {
        archivo: join(base, 'hola.txt'),
        huella: Buffer.from(SHA256_HOLA, 'hex').toString('base64'),
      },
      c,
    );
    expect(si.datos.coincide).toBe(true);
    const no = await compararHuella.ejecutar(
      { archivo: join(base, 'hola.txt'), huella: '0'.repeat(64) },
      c,
    );
    expect(no.datos.coincide).toBe(false);
    expect(no.texto).toMatch(/No coincide/);
    await expect(
      compararHuella.ejecutar({ archivo: join(base, 'hola.txt'), huella: 'xyz'.repeat(10) }, c),
    ).rejects.toThrow(/No reconozco/);
    await expect(
      huellaDocumento.ejecutar({ archivo: join(tmpdir(), 'otro.txt'), algoritmo: 'sha256' }, c),
    ).rejects.toThrow(/fuera de las carpetas permitidas/);
  });
});

describe('preparar_pdf', () => {
  it('detecta lo que impide firmar', () => {
    expect(analizarPdfParaFirmar(pdf('1 0 obj << >> endobj')).se_puede_firmar).toBe(true);
    const cifrado = analizarPdfParaFirmar(pdf('trailer << /Encrypt 5 0 R >>'));
    expect(cifrado).toMatchObject({ cifrado: true, se_puede_firmar: false });
    const certificado = analizarPdfParaFirmar(
      pdf('<< /Reference [<< /TransformMethod /DocMDP /TransformParams << /P 1 /V /1.2 >> >>] >>'),
    );
    expect(certificado).toMatchObject({ certificacion: 1, se_puede_firmar: false });
    const permite = analizarPdfParaFirmar(
      pdf('<< /TransformMethod /DocMDP /TransformParams << /P 2 /V /1.2 >> >>'),
    );
    expect(permite).toMatchObject({ certificacion: 2, se_puede_firmar: true });
    expect(
      analizarPdfParaFirmar(
        pdf('<pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance>'),
      ).pdfa,
    ).toBe('PDF/A-2B');
    expect(analizarPdfParaFirmar(new Uint8Array(Buffer.from('hola'))).es_pdf).toBe(false);
  });

  it('la herramienta resume el resultado', async () => {
    await writeFile(join(base, 'protegido.pdf'), pdf('trailer << /Encrypt 5 0 R >>'));
    const r = await prepararPdf.ejecutar({ archivo: join(base, 'protegido.pdf') }, contexto());
    expect(r.datos.se_puede_firmar).toBe(false);
    expect(r.texto).toMatch(/contraseña/);
  });
});

describe('registro de firmas', () => {
  it('escapa las celdas que una hoja de cálculo tomaría por fórmulas', () => {
    expect(celdaCsv('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(celdaCsv('a;b')).toBe('"a;b"');
    expect(celdaCsv(null)).toBe('');
  });

  it('muestra el historial y lo exporta a CSV con confirmación, sin sobrescribir', async () => {
    const vacio = await registroFirmas.ejecutar({ limite: 20 }, contexto());
    expect(vacio.texto).toMatch(/Todavía no hay/);
    const ruta = rutaRegistroFirmas(contexto().configuracion);
    for (const [fecha, documento] of [
      ['2026-01-10T10:00:00.000Z', 'antiguo.pdf'],
      ['2026-11-29T10:00:00.000Z', '=malicioso.pdf'],
    ] as const) {
      await anotarFirma(ruta, {
        fecha,
        operacion: 'firma',
        formato: 'pades',
        resultado: 'firmada',
        certificado: { id: 'abcd1234abcd1234', emisor: 'AC DE PRUEBA', uso_dnie: 'firma' },
        documento,
        archivo_resultado: documento.replace('.pdf', '_firmado.pdf'),
      });
    }
    const r = await registroFirmas.ejecutar({ limite: 20, desde: '2026-06-01' }, contexto());
    expect(r.datos.total).toBe(1);
    expect(r.datos.anotaciones[0]?.documento).toBe('=malicioso.pdf');

    await mkdir(join(base, 'exportes'));
    const no = await exportarRegistro.ejecutar(
      { carpeta: join(base, 'exportes') },
      contexto({ confirmar: async () => false }),
    );
    expect(no.datos.creado).toBe(false);
    expect(await readdir(join(base, 'exportes'))).toEqual([]);

    const si = contexto({ confirmar: async () => true });
    const primero = await exportarRegistro.ejecutar({ carpeta: join(base, 'exportes') }, si);
    const segundo = await exportarRegistro.ejecutar({ carpeta: join(base, 'exportes') }, si);
    expect(primero.datos).toMatchObject({ creado: true, filas: 2 });
    expect(segundo.datos.archivo).toMatch(/-2\.csv$/);
    const csv = await readFile(join(base, 'exportes', primero.datos.archivo ?? ''), 'utf8');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain(";'=malicioso.pdf;");
    expect(csv.split('\r\n')[0]).toBe(
      '﻿fecha;operacion;formato;resultado;documento;archivo_resultado;certificado_id;emisor;uso_dnie',
    );
  });
});
