import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HERRAMIENTAS } from '../../src/herramientas/index.js';
import { crearServidor } from '../../src/servidor.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

let cliente: Client;

beforeAll(async () => {
  const servidor = crearServidor(async () =>
    contextoFalso({
      lectores: async () => ({ servicio: 'parado', lectores: [], problema: 'parado' }),
      navegadores: async () => ({ navegadores: [], protocolo_afirma: false }),
    }),
  );
  const [extremoCliente, extremoServidor] = InMemoryTransport.createLinkedPair();
  cliente = new Client({ name: 'pruebas', version: '0.0.0' });
  await Promise.all([servidor.connect(extremoServidor), cliente.connect(extremoCliente)]);
});

afterAll(async () => {
  await cliente.close();
});

describe('servidor MCP', () => {
  it('publica todas las herramientas con título, anotaciones y descripción', async () => {
    const { tools } = await cliente.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(HERRAMIENTAS.map((h) => h.nombre).sort());
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z0-9_]{1,64}$/);
      expect(tool.title).toBeTruthy();
      expect(tool.annotations?.title).toBeTruthy();
      expect(
        tool.annotations?.readOnlyHint === true || tool.annotations?.destructiveHint !== undefined,
      ).toBe(true);
      expect(typeof tool.annotations?.openWorldHint).toBe('boolean');
      expect(tool.description?.length ?? 0).toBeGreaterThan(40);
      // Las descripciones no dan órdenes al modelo.
      expect(tool.description).not.toMatch(/llama a|invoca|usa la herramienta/i);
      expect(tool.outputSchema).toBeDefined();
    }
  });

  it('las herramientas de red lo declaran', async () => {
    const { tools } = await cliente.listTools();
    const deRed = tools.filter((t) => t.annotations?.openWorldHint).map((t) => t.name);
    expect(deRed.sort()).toEqual([
      'archivar_en_paperless',
      'avisos_probar_canales',
      'cadena_confianza',
      'cofirmar',
      'contrafirmar',
      'diagnostico_completo',
      'dnie_estado_ocsp',
      'estado_autofirma',
      'estado_hora',
      'estado_revocacion',
      'firmar',
      'firmar_lote',
      'informe_verificacion',
      'validez_en_fecha',
      'verificar_firma',
    ]);
  });

  it('el diagnóstico completo da semáforo y pasos para cada fallo', async () => {
    const resultado = await cliente.callTool({ name: 'diagnostico_completo', arguments: {} });
    expect(resultado.isError).toBeFalsy();
    const datos = resultado.structuredContent as {
      estado_general: string;
      problemas: string[];
      comprobaciones: { id: string; estado: string }[];
    };
    expect(datos.comprobaciones).toHaveLength(7);
    expect(datos.estado_general).toBe('rojo');
    expect(datos.problemas[0]).toBe('protocolo_afirma');
    expect(datos.problemas).toContain('sin_lectores');
    const texto = (resultado.content as { type: string; text: string }[])[0]?.text ?? '';
    expect(texto).toContain('# Cómo arreglarlo');
    expect(texto).toContain('El navegador no puede abrir AutoFirma');
  });

  it('la guía de reparación lista y explica problemas', async () => {
    const lista = await cliente.callTool({ name: 'guia_reparacion', arguments: {} });
    expect((lista.structuredContent as { guias: unknown[] }).guias.length).toBeGreaterThan(10);
    const una = await cliente.callTool({
      name: 'guia_reparacion',
      arguments: { problema: 'hora_desajustada', sistema: 'linux' },
    });
    const texto = (una.content as { text: string }[])[0]?.text ?? '';
    expect(texto).toContain('timedatectl');
  });

  it('rechaza argumentos no válidos', async () => {
    const resultado = await cliente.callTool({
      name: 'guia_reparacion',
      arguments: { problema: 'no_existe' },
    });
    expect(resultado.isError).toBe(true);
  });
});
