import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cargarConfiguracion, carpetaConfiguracion } from '../../src/nucleo/configuracion.js';
import { ErrorExplicado } from '../../src/nucleo/errores.js';
import { comprobarRutaPermitida, estaDentro } from '../../src/nucleo/rutas.js';

let base: string;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-pruebas-'));
  await mkdir(join(base, 'permitida', 'sub'), { recursive: true });
  await mkdir(join(base, 'fuera'), { recursive: true });
  await writeFile(join(base, 'permitida', 'sub', 'a.txt'), 'hola');
  await writeFile(join(base, 'fuera', 'secreto.txt'), 'no');
  // En Windows, «junction» no necesita permisos de administrador.
  await symlink(join(base, 'fuera'), join(base, 'permitida', 'enlace'), 'junction');
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

describe('estaDentro', () => {
  it('compara sin mayúsculas en Windows', () => {
    expect(estaDentro('C:\\Users\\A\\Docs\\x.pdf', 'c:\\users\\a', 'win32')).toBe(true);
    expect(estaDentro('C:\\Users\\B\\x.pdf', 'C:\\Users\\A', 'win32')).toBe(false);
  });
  it('no confunde prefijos parecidos', () => {
    expect(estaDentro('/home/ana2/x', '/home/ana', 'linux')).toBe(false);
  });
});

describe('comprobarRutaPermitida', () => {
  it('acepta rutas dentro de una carpeta permitida, existan o no', async () => {
    const carpetas = [join(base, 'permitida')];
    await expect(
      comprobarRutaPermitida(join(base, 'permitida', 'sub', 'a.txt'), carpetas),
    ).resolves.toContain('a.txt');
    await expect(
      comprobarRutaPermitida(join(base, 'permitida', 'nuevo', 'b.txt'), carpetas),
    ).resolves.toContain('b.txt');
  });

  it('rechaza rutas fuera, también a través de enlaces', async () => {
    const carpetas = [join(base, 'permitida')];
    await expect(
      comprobarRutaPermitida(join(base, 'fuera', 'secreto.txt'), carpetas),
    ).rejects.toBeInstanceOf(ErrorExplicado);
    await expect(
      comprobarRutaPermitida(join(base, 'permitida', 'enlace', 'secreto.txt'), carpetas),
    ).rejects.toBeInstanceOf(ErrorExplicado);
    await expect(
      comprobarRutaPermitida(join(base, 'permitida', '..', 'fuera', 'secreto.txt'), carpetas),
    ).rejects.toBeInstanceOf(ErrorExplicado);
  });

  it('rechaza todo si no hay carpetas configuradas', async () => {
    await expect(comprobarRutaPermitida(join(base, 'permitida'), [])).rejects.toThrow(
      /No hay ninguna carpeta permitida/,
    );
  });
});

describe('configuración', () => {
  it('elige la carpeta de cada sistema', () => {
    expect(carpetaConfiguracion('win32', { APPDATA: 'C:\\AD' }, 'C:\\U')).toBe(
      join('C:\\AD', 'dnie-y-certificados'),
    );
    expect(carpetaConfiguracion('darwin', {}, '/Users/ana')).toBe(
      join('/Users/ana', 'Library', 'Application Support', 'dnie-y-certificados'),
    );
    expect(carpetaConfiguracion('linux', {}, '/home/ana')).toBe(
      join('/home/ana', '.config', 'dnie-y-certificados'),
    );
  });

  it('usa valores por defecto si no hay archivo', async () => {
    const cargada = await cargarConfiguracion({ DNIE_CONFIGURACION: join(base, 'no-existe.json') });
    expect(cargada.existe).toBe(false);
    expect(cargada.avisos).toEqual([]);
    expect(cargada.configuracion.carpetas_permitidas).toEqual([]);
    expect(cargada.configuracion.red.revocacion).toBe(true);
    expect(cargada.configuracion.avisos.dias_antelacion).toEqual([90, 30, 7]);
  });

  it('lee el archivo y suma las carpetas de la variable de entorno', async () => {
    const ruta = join(base, 'configuracion.json');
    await writeFile(
      ruta,
      JSON.stringify({ carpetas_permitidas: ['/a'], red: { hora: false } }),
      'utf8',
    );
    const cargada = await cargarConfiguracion({
      DNIE_CONFIGURACION: ruta,
      DNIE_CARPETAS_PERMITIDAS: '/b',
    });
    expect(cargada.existe).toBe(true);
    expect(cargada.configuracion.carpetas_permitidas).toEqual(['/a', '/b']);
    expect(cargada.configuracion.red.hora).toBe(false);
    expect(cargada.configuracion.red.revocacion).toBe(true);
  });

  it('avisa si el archivo no es válido', async () => {
    const ruta = join(base, 'mala.json');
    await writeFile(ruta, JSON.stringify({ carpetas_permitidas: 'no-es-lista' }), 'utf8');
    const cargada = await cargarConfiguracion({ DNIE_CONFIGURACION: ruta });
    expect(cargada.avisos[0]).toMatch(/valores no válidos/);
    expect(cargada.configuracion.carpetas_permitidas).toEqual([]);
  });
});
