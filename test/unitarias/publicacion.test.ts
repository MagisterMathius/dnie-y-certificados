import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Normas de publicación de CLAUDE.md: versión fija y coincidente, y plugin solo legible. */

const leerJson = async (ruta: string) => JSON.parse(await readFile(ruta, 'utf8'));

async function archivos(carpeta: string): Promise<string[]> {
  const lista: string[] = [];
  for (const e of await readdir(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) lista.push(...(await archivos(ruta)));
    else lista.push(ruta);
  }
  return lista;
}

describe('publicación', () => {
  it('la versión coincide y el plugin arranca esa versión exacta', async () => {
    const paquete = await leerJson('package.json');
    const plugin = await leerJson('plugin/.claude-plugin/plugin.json');
    const mcp = await leerJson('plugin/.mcp.json');
    expect(plugin.version).toBe(paquete.version);
    expect(plugin.name).toBe(paquete.name);
    expect(mcp.mcpServers['dnie-y-certificados'].args).toEqual([
      '-y',
      `dnie-y-certificados@${paquete.version}`,
    ]);
    expect(JSON.stringify(mcp)).not.toMatch(/@latest|@\^|@~/);
  });

  it('el catálogo apunta al plugin', async () => {
    const catalogo = await leerJson('.claude-plugin/marketplace.json');
    expect(catalogo.plugins).toEqual([
      expect.objectContaining({ name: 'dnie-y-certificados', source: './plugin' }),
    ]);
  });

  it('la carpeta del plugin solo tiene archivos legibles y un README suficiente', async () => {
    const lista = await archivos('plugin');
    expect(lista.every((r) => ['.json', '.md'].includes(extname(r)))).toBe(true);
    const palabras = (await readFile('plugin/README.md', 'utf8')).split(/\s+/).filter(Boolean);
    expect(palabras.length).toBeGreaterThanOrEqual(40);
  });
});
