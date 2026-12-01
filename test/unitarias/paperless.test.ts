import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Contexto } from '../../src/herramientas/tipos.js';
import {
  archivarEnPaperless,
  conexionPaperless,
} from '../../src/herramientas/utilidades/archivar_en_paperless.js';
import { crearPdfTexto } from '../../src/nucleo/informe-pdf.js';
import {
  type ClientePaperless,
  estadoTarea,
  idEtiqueta,
  subirDocumento,
  validarUrlPaperless,
} from '../../src/nucleo/paperless.js';
import type { Plataforma } from '../../src/plataforma/tipos.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

/** Paperless falso: etiquetas, subidas y tareas en memoria, con la forma de su API. */
function paperlessFalso(opciones: { tokenValido?: string; tarea?: Record<string, unknown> } = {}) {
  const etiquetas = [{ id: 1, name: 'Justificante' }];
  const subidas: FormData[] = [];
  const llamadas: string[] = [];
  const pedir = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    const metodo = init?.method ?? 'GET';
    llamadas.push(`${metodo} ${u.pathname}${u.search}`);
    const cabeceras = init?.headers as Record<string, string>;
    if (cabeceras.Authorization !== `Token ${opciones.tokenValido ?? 'token-correcto'}`) {
      return new Response('{"detail":"Invalid token."}', { status: 401 });
    }
    const json = (datos: unknown) => new Response(JSON.stringify(datos), { status: 200 });
    if (u.pathname === '/paperless/api/tags/' && metodo === 'GET') {
      const nombre = u.searchParams.get('name__iexact')?.toLowerCase();
      const r = etiquetas.filter((e) => !nombre || e.name.toLowerCase() === nombre);
      return json({ count: r.length, next: null, previous: null, results: r });
    }
    if (u.pathname === '/paperless/api/tags/' && metodo === 'POST') {
      const nueva = { id: etiquetas.length + 1, name: JSON.parse(String(init?.body)).name };
      etiquetas.push(nueva);
      return json(nueva);
    }
    if (u.pathname === '/paperless/api/documents/post_document/' && metodo === 'POST') {
      subidas.push(init?.body as FormData);
      return json(`tarea-${subidas.length}`);
    }
    if (u.pathname === '/paperless/api/tasks/') {
      return json({
        count: 1,
        results: [
          opciones.tarea ?? {
            task_id: u.searchParams.get('task_id'),
            status: 'success',
            related_document_ids: [42],
            result_data: { document_id: 42 },
          },
        ],
      });
    }
    return new Response('', { status: 404 });
  }) as typeof fetch;
  return { etiquetas, subidas, llamadas, pedir };
}

const cliente = (
  falso: ReturnType<typeof paperlessFalso>,
  token = 'token-correcto',
): ClientePaperless => ({
  url: 'https://paperless.example.org/paperless',
  token,
  pedir: falso.pedir,
});

describe('dirección de Paperless', () => {
  it('admite HTTPS y HTTP solo en la red local', () => {
    expect(validarUrlPaperless('https://paperless.example.org/')).toBe(
      'https://paperless.example.org',
    );
    expect(validarUrlPaperless('https://example.org/paperless/')).toBe(
      'https://example.org/paperless',
    );
    expect(validarUrlPaperless('http://192.168.1.10:8000')).toBe('http://192.168.1.10:8000');
    expect(validarUrlPaperless('http://nas.local:8000')).toBe('http://nas.local:8000');
    expect(validarUrlPaperless('http://localhost:8000')).toBe('http://localhost:8000');
    expect(() => validarUrlPaperless('http://paperless.example.org')).toThrow(/https/);
    expect(() => validarUrlPaperless('http://8.8.8.8')).toThrow(/https/);
    expect(() => validarUrlPaperless('https://usuario:clave@example.org')).toThrow(/usuario/);
    expect(() => validarUrlPaperless('no es una dirección')).toThrow(/no es una dirección/);
  });
});

describe('cliente de Paperless', () => {
  it('busca etiquetas sin distinguir mayúsculas y crea las que faltan', async () => {
    const falso = paperlessFalso();
    expect(await idEtiqueta(cliente(falso), 'justificante')).toBe(1);
    expect(await idEtiqueta(cliente(falso), 'Agencia de Pruebas')).toBe(2);
    expect(falso.llamadas).toContain(
      'GET /paperless/api/tags/?name__iexact=Agencia%20de%20Pruebas',
    );
    expect(falso.llamadas).toContain('POST /paperless/api/tags/');
  });

  it('sube el documento con título, fecha y etiquetas repetidas', async () => {
    const falso = paperlessFalso();
    const tarea = await subirDocumento(cliente(falso), {
      datos: new TextEncoder().encode('%PDF-1.7'),
      nombreArchivo: 'justificante.pdf',
      titulo: 'Justificante 2026000001',
      fecha: '2026-07-15',
      etiquetas: [1, 2],
    });
    expect(tarea).toBe('tarea-1');
    const formulario = falso.subidas[0];
    expect(formulario?.get('title')).toBe('Justificante 2026000001');
    expect(formulario?.get('created')).toBe('2026-07-15');
    expect(formulario?.getAll('tags')).toEqual(['1', '2']);
    expect((formulario?.get('document') as File | null)?.name).toBe('justificante.pdf');
  });

  it('lee el estado de la tarea, también si es un duplicado', async () => {
    expect(await estadoTarea(cliente(paperlessFalso()), 'tarea-1')).toEqual({
      estado: 'hecho',
      documento: 42,
    });
    const duplicado = paperlessFalso({
      tarea: { status: 'failure', related_document_ids: [7], result_data: { duplicate_of: 7 } },
    });
    expect(await estadoTarea(cliente(duplicado), 'tarea-1')).toEqual({
      estado: 'duplicado',
      documento: 7,
    });
  });

  it('explica un token rechazado', async () => {
    await expect(idEtiqueta(cliente(paperlessFalso(), 'otro'), 'x')).rejects.toMatchObject({
      message: expect.stringMatching(/no acepta el token/),
      solucion: expect.stringMatching(/paperless configurar/),
    });
  });
});

describe('herramienta archivar_en_paperless', () => {
  let base: string;
  const crearOriginal = conexionPaperless.crear;
  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dnie-paperless-'));
    await writeFile(
      join(base, 'justificante.pdf'),
      crearPdfTexto('JUSTIFICANTE DE REGISTRO', [
        'AGENCIA INVENTADA DE PRUEBAS',
        'Asunto de la solicitud',
        'Cambio de domicilio a la calle Falsa 123',
        'Número de Registro: 2026000001',
        'Fecha creación: 15/07/2026 22:43',
        'Código Seguro de Verificación: 12345678901234567890',
      ]),
    );
    conexionPaperless.esperaMs = 0;
  });
  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });
  afterEach(() => {
    conexionPaperless.crear = crearOriginal;
  });

  function contexto(cambios: Partial<Plataforma> = {}, paperless = true): Contexto {
    const c = contextoFalso(cambios);
    c.configuracion.configuracion.carpetas_permitidas = [base];
    c.configuracion.configuracion.red.paperless = paperless;
    return c;
  }

  it('no hace nada si está desactivado o sin configurar', async () => {
    await expect(
      archivarEnPaperless.ejecutar(
        { archivos: [join(base, 'justificante.pdf')], etiquetas: [] },
        contexto({}, false),
      ),
    ).rejects.toThrow(/red\.paperless/);
    conexionPaperless.crear = async () => null;
    await expect(
      archivarEnPaperless.ejecutar(
        { archivos: [join(base, 'justificante.pdf')], etiquetas: [] },
        contexto(),
      ),
    ).rejects.toMatchObject({ solucion: expect.stringMatching(/paperless configurar/) });
  });

  it('pide confirmación y, si no se acepta, no se conecta', async () => {
    const falso = paperlessFalso();
    conexionPaperless.crear = async () => cliente(falso);
    let mensaje = '';
    const r = await archivarEnPaperless.ejecutar(
      { archivos: [join(base, 'justificante.pdf')], tramite: 'IBI', etiquetas: [] },
      contexto({
        confirmar: async (_t, texto) => {
          mensaje = texto;
          return false;
        },
      }),
    );
    expect(mensaje).toMatch(/paperless\.example\.org/);
    expect(mensaje).toMatch(/Agencia Inventada de Pruebas, 2026, Justificante, IBI/);
    expect(r.datos.enviado).toBe(false);
    expect(falso.llamadas).toEqual([]);
  });

  it('sube el justificante con sus etiquetas y sin el CSV ni el asunto', async () => {
    const falso = paperlessFalso();
    conexionPaperless.crear = async () => cliente(falso);
    const r = await archivarEnPaperless.ejecutar(
      { archivos: [join(base, 'justificante.pdf')], tramite: 'IBI', etiquetas: ['Casa'] },
      contexto({ confirmar: async () => true }),
    );
    expect(r.datos.documentos[0]).toMatchObject({
      archivo: 'justificante.pdf',
      titulo: 'Justificante 2026000001 · Agencia Inventada de Pruebas',
      etiquetas: ['Agencia Inventada de Pruebas', '2026', 'Justificante', 'IBI', 'Casa'],
      estado: 'hecho',
      documento_id: 42,
    });
    const formulario = falso.subidas[0];
    expect(formulario?.getAll('tags')).toHaveLength(5);
    expect(formulario?.get('created')).toBe('2026-07-15');
    const enviado = JSON.stringify(
      [...(formulario?.entries() ?? [])].filter(([k]) => k !== 'document'),
    );
    expect(enviado).not.toMatch(/12345678901234567890|Falsa/);
    expect(falso.etiquetas.map((e) => e.name)).toContain('Agencia Inventada de Pruebas');
  });
});
