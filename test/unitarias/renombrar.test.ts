import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Contexto } from '../../src/herramientas/tipos.js';
import { renombrarJustificantes } from '../../src/herramientas/utilidades/renombrar_justificantes.js';
import { crearPdfTexto } from '../../src/nucleo/informe-pdf.js';
import {
  marcadoresDesconocidos,
  nombreArchivoSeguro,
  nombreLibre,
  nombrePropio,
  nombreSegunPatron,
  renombrarSinSobrescribir,
  tramiteCorto,
} from '../../src/nucleo/nombre-justificante.js';
import type { Plataforma } from '../../src/plataforma/tipos.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

/** Justificantes inventados, con la forma de dos reales. */
const AGENCIA = crearPdfTexto('JUSTIFICANTE DE REGISTRO', [
  'AGENCIA INVENTADA DE PRUEBAS',
  'Asunto de la solicitud',
  'Cambio de domicilio a la calle Falsa 123',
  'Número de Registro: 2026000001',
  'Fecha creación: 15/07/2026 22:43',
]);
const COMUNIDAD = crearPdfTexto('REGISTRO DE ENTRADA', [
  'Ref:12/345678.9/26 Fecha:11/11/2026 14:42',
  'Destino: Registro de la Consejería de Pruebas (Oficina)',
]);
const RECIBO = crearPdfTexto('Justificante de transferencia', ['Fecha: 29/09/2026']);

describe('nombres de justificantes', () => {
  it('pasa a nombre propio lo que está en mayúsculas', () => {
    expect(nombrePropio('AGENCIA DE LA ENERGÍA Y DEL AGUA')).toBe(
      'Agencia de la Energía y del Agua',
    );
    expect(nombrePropio('Ayuntamiento de Prueba')).toBe('Ayuntamiento de Prueba');
  });

  it('acorta el trámite a sus primeras palabras', () => {
    expect(tramiteCorto('Domiciliación de pagos, recibos e IBI referentes a la vivienda')).toBe(
      'Domiciliación de pagos, recibos e IBI',
    );
  });

  it('limpia los nombres de archivo para cualquier sistema', () => {
    expect(nombreArchivoSeguro('2026-01-01 - A/B: C*D?"E<F>G|H')).toBe(
      '2026-01-01 - A-B- C-D-E-F-G-H',
    );
    expect(nombreArchivoSeguro('..\\..\\otra')).toBe('..-..-otra');
    expect(nombreArchivoSeguro('termina en punto. ')).toBe('termina en punto');
    expect(nombreArchivoSeguro('CON')).toBe('justificante CON');
    expect(nombreArchivoSeguro('con\u0000control‮')).toBe('concontrol');
    expect(nombreArchivoSeguro('x'.repeat(400))).toHaveLength(150);
  });

  it('forma el nombre con el patrón y no lo hace si falta un dato', () => {
    const datos = {
      fecha: '2026-07-15T22:43:00',
      organismo: 'AGENCIA INVENTADA DE PRUEBAS',
      numero: '12/345',
      tramite: 'Solicitud de prueba de algo muy largo que no cabe',
    };
    expect(nombreSegunPatron(datos, '{fecha} - {organismo} - {numero}')).toBe(
      '2026-07-15 - Agencia Inventada de Pruebas - 12-345',
    );
    expect(nombreSegunPatron(datos, '{fecha} {tramite}')).toBe(
      '2026-07-15 Solicitud de prueba de algo muy',
    );
    expect(nombreSegunPatron({ ...datos, numero: null }, '{fecha} {numero}')).toBeNull();
    expect(marcadoresDesconocidos('{fecha} {nombre} {numero}')).toEqual(['nombre']);
  });
});

describe('renombrar sin pisar nada', () => {
  let base: string;
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'dnie-renombrar-'));
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('busca un nombre libre teniendo en cuenta los ya elegidos', async () => {
    await writeFile(join(base, 'a.pdf'), 'x');
    expect(await nombreLibre(base, 'a', '.pdf', new Set())).toBe('a (2).pdf');
    expect(await nombreLibre(base, 'b', '.pdf', new Set(['b.pdf']))).toBe('b (2).pdf');
  });

  it('renombra y nunca sobrescribe', async () => {
    await writeFile(join(base, 'uno.pdf'), 'uno');
    await writeFile(join(base, 'dos.pdf'), 'dos');
    await renombrarSinSobrescribir(join(base, 'uno.pdf'), join(base, 'nuevo.pdf'));
    expect((await readdir(base)).sort()).toEqual(['dos.pdf', 'nuevo.pdf']);
    await expect(
      renombrarSinSobrescribir(join(base, 'nuevo.pdf'), join(base, 'dos.pdf')),
    ).rejects.toThrow(/Ya existe/);
    expect(await readFile(join(base, 'dos.pdf'), 'utf8')).toBe('dos');
    expect(await readFile(join(base, 'nuevo.pdf'), 'utf8')).toBe('uno');
    await mkdir(join(base, 'otra'));
    await expect(
      renombrarSinSobrescribir(join(base, 'nuevo.pdf'), join(base, 'otra', 'x.pdf')),
    ).rejects.toThrow(/misma carpeta/);
  });
});

describe('herramienta renombrar_justificantes', () => {
  let base: string;
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'dnie-renombrar-'));
    await writeFile(join(base, 'descarga (1).pdf'), AGENCIA);
    await writeFile(join(base, 'justificante.PDF'), COMUNIDAD);
    await writeFile(join(base, 'recibo.pdf'), RECIBO);
    await writeFile(join(base, 'notas.txt'), 'no es un PDF');
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  function contexto(cambios: Partial<Plataforma> = {}): Contexto {
    const c = contextoFalso(cambios);
    c.configuracion.configuracion.carpetas_permitidas = [base];
    return c;
  }

  const AGENCIA_NUEVO = '2026-07-15 - Agencia Inventada de Pruebas - 2026000001.pdf';
  const COMUNIDAD_NUEVO =
    '2026-11-11 - Registro de la Consejería de Pruebas (Oficina) - 12-345678.9-26.pdf';

  it('enseña el plan en la ventana y no cambia nada si no se acepta', async () => {
    let mensaje = '';
    const r = await renombrarJustificantes.ejecutar(
      { carpeta: base, patron: '{fecha} - {organismo} - {numero}' },
      contexto({
        confirmar: async (_t, texto) => {
          mensaje = texto;
          return false;
        },
      }),
    );
    expect(mensaje).toContain(AGENCIA_NUEVO);
    expect(r.datos.renombrado).toBe(false);
    expect(r.datos.cambios).toHaveLength(2);
    expect(r.datos.sin_cambiar).toEqual([
      { archivo: 'recibo.pdf', motivo: 'no parece un justificante de registro' },
    ]);
    expect((await readdir(base)).sort()).toEqual([
      'descarga (1).pdf',
      'justificante.PDF',
      'notas.txt',
      'recibo.pdf',
    ]);
  });

  it('renombra los justificantes, sin pisar un archivo que ya tenga el nombre', async () => {
    await writeFile(join(base, AGENCIA_NUEVO), 'otro archivo');
    const r = await renombrarJustificantes.ejecutar(
      { carpeta: base, patron: '{fecha} - {organismo} - {numero}' },
      contexto({ confirmar: async () => true }),
    );
    expect(r.datos.renombrado).toBe(true);
    const archivos = (await readdir(base)).sort();
    expect(archivos).toContain(COMUNIDAD_NUEVO);
    expect(archivos).toContain('2026-07-15 - Agencia Inventada de Pruebas - 2026000001 (2).pdf');
    expect(await readFile(join(base, AGENCIA_NUEVO), 'utf8')).toBe('otro archivo');
    expect(archivos).not.toContain('descarga (1).pdf');
    expect(archivos).toContain('recibo.pdf');
  });

  it('rechaza patrones que no sirven', async () => {
    await expect(
      renombrarJustificantes.ejecutar({ carpeta: base, patron: '{nombre}' }, contexto()),
    ).rejects.toThrow(/no conozco/);
    await expect(
      renombrarJustificantes.ejecutar({ carpeta: base, patron: '{organismo}' }, contexto()),
    ).rejects.toThrow(/\{fecha\} o \{numero\}/);
    await expect(
      renombrarJustificantes.ejecutar(
        { carpeta: tmpdir(), patron: '{fecha} {numero}' },
        contexto(),
      ),
    ).rejects.toThrow(/fuera de las carpetas permitidas/);
  });
});
