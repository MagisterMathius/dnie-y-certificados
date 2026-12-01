import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Contexto } from '../../src/herramientas/tipos.js';
import { identificarJustificante as herramienta } from '../../src/herramientas/utilidades/identificar_justificante.js';
import { crearPdfTexto } from '../../src/nucleo/informe-pdf.js';
import { identificarJustificante, leerFecha } from '../../src/nucleo/justificante.js';
import { textoDePdf, unirEnLineas } from '../../src/nucleo/texto-pdf.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

/**
 * Justificantes inventados que imitan la forma de dos reales (una agencia
 * tributaria municipal y la Comunidad de Madrid), sin ningún dato suyo.
 */
const AGENCIA = [
  'JUSTIFICANTE DE REGISTRO',
  'AGENCIA INVENTADA DE PRUEBAS',
  'Asunto de la solicitud',
  'Cambio de domicilio a la calle Falsa 123',
  'Documento Descripción CSV*',
  'Número de Registro: 2026000001',
  'Fecha creación: 15/07/2026 22:43',
  'Fecha para inicio del cómputo de plazos: 16/07/2026 08:00',
  'Código Seguro de Verificación*: 12345678901234567890',
  '*El Código Seguro de Verificación (CSV) permite verificar la validez del justificante',
];

const COMUNIDAD = [
  'REGISTRO DE ENTRADA',
  'Ref:12/345678.9/26 Fecha:11/11/2026 14:42',
  'Destino: Registro de la Consejería de Pruebas (Oficina)',
  'Localizador:',
  'ASUNTO:',
  'Texto libre de la persona',
  'Organismo destinatario',
  'Consejería',
  'Consejería de Pruebas',
  'Fecha 2026.11.11 14:42:05 CET',
];

const BANCO = [
  'Justificante de transferencia',
  'Fecha impresión: 29/09/2026',
  'El dinero llegará a su destino el día 1 de octubre.',
  'Fecha: 29/09/2026 Hora: 23:44:08',
  'Número de cuenta: ES00 0000 0000 0000',
];

describe('leer un justificante a partir de su texto', () => {
  it('formato de agencia: etiquetas con dos puntos y CSV con asterisco', () => {
    expect(identificarJustificante(AGENCIA)).toEqual({
      titulo: 'JUSTIFICANTE DE REGISTRO',
      numero_registro: '2026000001',
      organismo: null,
      organismo_en_cabecera: 'AGENCIA INVENTADA DE PRUEBAS',
      fecha: '2026-07-15T22:43:00',
      fecha_texto: '15/07/2026 22:43',
      csv: '12345678901234567890',
      asunto: 'Cambio de domicilio a la calle Falsa 123',
    });
  });

  it('formato de registro autonómico: «Ref:» y «Fecha:» en la misma línea, y «Destino:»', () => {
    expect(identificarJustificante(COMUNIDAD)).toMatchObject({
      titulo: 'REGISTRO DE ENTRADA',
      numero_registro: '12/345678.9/26',
      organismo: 'Registro de la Consejería de Pruebas (Oficina)',
      fecha: '2026-11-11T14:42:00',
      csv: null,
    });
  });

  it('valores en la línea siguiente a su etiqueta', () => {
    const r = identificarJustificante([
      'Justificante de presentación',
      'Nº de registro',
      'REG-2026-000123',
      'Fecha y hora de presentación',
      '03/02/2026 09:05:07',
      'Órgano destinatario',
      'Dirección General de Pruebas',
    ]);
    expect(r).toMatchObject({
      numero_registro: 'REG-2026-000123',
      fecha: '2026-02-03T09:05:07',
      fecha_texto: '03/02/2026 09:05:07',
      organismo: 'Dirección General de Pruebas',
    });
  });

  it('prefiere la fecha de presentación a otras fechas', () => {
    const r = identificarJustificante([
      'Fecha de impresión: 05/05/2026',
      'Fecha: 01/01/2026',
      'Fecha de registro: 04/05/2026 10:00',
    ]);
    expect(r.fecha).toBe('2026-05-04T10:00:00');
  });

  it('un recibo bancario no da número de registro ni organismo', () => {
    expect(identificarJustificante(BANCO)).toMatchObject({
      numero_registro: null,
      organismo: null,
      csv: null,
      fecha: '2026-09-29T23:44:08',
      fecha_texto: '29/09/2026 23:44:08',
    });
  });

  it('no toma «Ref:» si el documento no habla de registro', () => {
    expect(identificarJustificante(['Factura', 'Ref: ABC12345']).numero_registro).toBeNull();
  });

  it('lee fechas en los formatos habituales y rechaza las imposibles', () => {
    expect(leerFecha('el 7-3-2026 a las 9:05')).toEqual({
      iso: '2026-03-07T09:05:00',
      texto: '07/03/2026 09:05',
    });
    expect(leerFecha('2026.11.11 14:42:05 CET')?.iso).toBe('2026-11-11T14:42:05');
    expect(leerFecha('31/13/2026')).toBeNull();
    expect(leerFecha('01/01/2026 25:00')).toBeNull();
    expect(leerFecha('sin fecha')).toBeNull();
  });
});

describe('texto de un PDF', () => {
  it('une los trozos en líneas por su altura y su posición', () => {
    const t = (texto: string, x: number, y: number, ancho = texto.length * 5) => ({
      texto,
      x,
      y,
      ancho,
      tamano: 10,
    });
    expect(
      unirEnLineas([
        t('valor', 100, 700),
        t('Etiqueta:', 10, 701),
        t('Seg', 10, 680, 15),
        t('unda', 25, 680),
        t('Primera', 10, 720),
      ]),
    ).toEqual(['Primera', 'Etiqueta: valor', 'Segunda']);
  });

  it('lee el texto de un PDF generado', async () => {
    const pdf = crearPdfTexto('Justificante inventado', ['Número de registro: PRUEBA-0001']);
    const paginas = await textoDePdf(pdf);
    expect(paginas[0]).toContain('Número de registro: PRUEBA-0001');
  });
});

describe('herramienta identificar_justificante', () => {
  let base: string;
  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dnie-justificante-'));
    await writeFile(join(base, 'agencia.pdf'), crearPdfTexto(AGENCIA[0] ?? '', AGENCIA.slice(1)));
    await writeFile(join(base, 'banco.pdf'), crearPdfTexto(BANCO[0] ?? '', BANCO.slice(1)));
    await writeFile(join(base, 'nota.txt'), 'Número de registro: 1234');
  });
  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  function contexto(): Contexto {
    const c = contextoFalso();
    c.configuracion.configuracion.carpetas_permitidas = [base];
    return c;
  }

  it('saca los datos y oculta por defecto el CSV y el asunto', async () => {
    const r = await herramienta.ejecutar(
      { archivo: join(base, 'agencia.pdf'), mostrar_datos_completos: false },
      contexto(),
    );
    expect(r.datos).toMatchObject({
      es_justificante: true,
      numero_registro: '2026000001',
      organismo: 'AGENCIA INVENTADA DE PRUEBAS',
      organismo_segun: 'cabecera',
      fecha: '2026-07-15T22:43:00',
      fecha_segun: 'texto',
      csv: '*****************890',
      asunto: null,
      firma: 'sin_firma',
    });
    expect(r.texto).not.toMatch(/Falsa|12345678901234567890/);
  });

  it('muestra el CSV y el asunto si se piden los datos completos', async () => {
    const r = await herramienta.ejecutar(
      { archivo: join(base, 'agencia.pdf'), mostrar_datos_completos: true },
      contexto(),
    );
    expect(r.datos).toMatchObject({
      csv: '12345678901234567890',
      asunto: 'Cambio de domicilio a la calle Falsa 123',
    });
  });

  it('avisa si no parece un justificante de registro', async () => {
    const r = await herramienta.ejecutar(
      { archivo: join(base, 'banco.pdf'), mostrar_datos_completos: false },
      contexto(),
    );
    expect(r.datos.es_justificante).toBe(false);
    expect(r.texto).toMatch(/No parece un justificante de registro/);
  });

  it('explica que solo lee PDF y solo en carpetas permitidas', async () => {
    await expect(
      herramienta.ejecutar(
        { archivo: join(base, 'nota.txt'), mostrar_datos_completos: false },
        contexto(),
      ),
    ).rejects.toThrow(/no es un PDF/);
    await expect(
      herramienta.ejecutar(
        { archivo: join(tmpdir(), 'otro.pdf'), mostrar_datos_completos: false },
        contexto(),
      ),
    ).rejects.toThrow(/fuera de las carpetas permitidas/);
  });
});
