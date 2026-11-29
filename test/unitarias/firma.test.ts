import type { webcrypto } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  opcionesPdf,
  perfiles,
  politicaFirma,
} from '../../src/herramientas/firma/configuracion.js';
import { firmar, firmarLote, simularFirma } from '../../src/herramientas/firma/operaciones.js';
import type { Contexto } from '../../src/herramientas/tipos.js';
import { argumentosOperacion, textoConfig } from '../../src/nucleo/autofirma.js';
import { esquemaOpcionesFirma, opcionesPorDefecto } from '../../src/nucleo/firma/opciones.js';
import { planificar, textoPagina } from '../../src/nucleo/firma/plan.js';
import type { ResultadoProceso } from '../../src/nucleo/procesos.js';
import { leerRegistroFirmas, rutaRegistroFirmas } from '../../src/nucleo/registro-firmas.js';
import type { Plataforma } from '../../src/plataforma/tipos.js';
import { crearCertificadoConClaves } from '../ayudantes/certificados.js';
import { crearFirmaCms } from '../ayudantes/cms.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

/** AutoFirma simulado: firma en CAdES lo que recibe con «-i» y lo escribe en «-o». */
const simulacion = vi.hoisted(() => ({
  llamadas: [] as string[][],
  firmar: null as null | ((entrada: Uint8Array) => Uint8Array),
}));
vi.mock('../../src/nucleo/autofirma.js', async (original) => {
  const real = await original<typeof import('../../src/nucleo/autofirma.js')>();
  return {
    ...real,
    ejecutarAutofirmaConVentanas: async (
      _programa: string,
      argumentos: readonly string[],
    ): Promise<ResultadoProceso> => {
      simulacion.llamadas.push([...argumentos]);
      const entrada = argumentos[argumentos.indexOf('-i') + 1] ?? '';
      const salida = argumentos[argumentos.indexOf('-o') + 1] ?? '';
      if (simulacion.firmar) {
        const { readFile: leer, writeFile: escribir } = await import('node:fs/promises');
        await escribir(salida, simulacion.firmar(new Uint8Array(await leer(entrada))));
        return { codigo: 0, salida: '', errores: '', agotado: false };
      }
      return { codigo: 1, salida: '', errores: '', agotado: false };
    },
  };
});

let base: string;
let firmante: { der: Uint8Array; claves: webcrypto.CryptoKeyPair };

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-firma-'));
  firmante = await crearCertificadoConClaves({
    titular: {
      CN: 'ESPAÑOL PRUEBA, JUAN (FIRMA)',
      '2.5.4.42': 'JUAN',
      '2.5.4.4': 'ESPAÑOL',
      '2.5.4.5': '12345678Z',
    },
    rsa: true,
  });
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

function contexto(carpeta: string, cambios: Partial<Plataforma> = {}): Contexto {
  const c = contextoFalso(cambios);
  c.configuracion.configuracion.carpetas_permitidas = [join(base, carpeta)];
  c.configuracion.ruta = join(base, carpeta, 'config', 'configuracion.json');
  return c;
}

async function documento(carpeta: string, nombre: string, contenido: string): Promise<string> {
  await mkdir(join(base, carpeta), { recursive: true });
  const ruta = join(base, carpeta, nombre);
  await writeFile(ruta, contenido);
  return ruta;
}

describe('opciones para AutoFirma', () => {
  it('separa las opciones con «\\n» literal y nunca admite contraseñas', () => {
    expect(textoConfig({ mode: 'implicit', signReason: 'Conforme' })).toBe(
      'mode=implicit\\nsignReason=Conforme',
    );
    expect(() => textoConfig({ ownerPassword: 'x' })).toThrow(/no permitida/);
    expect(() => textoConfig({ tsaPwd: 'x' })).toThrow(/no permitida/);
    expect(() => textoConfig({ signReason: 'línea 1\\nmode=explicit' })).toThrow(/\\n/);
    expect(() => textoConfig({ signReason: 'línea 1\nlínea 2' })).toThrow();
    const argumentos = argumentosOperacion('sign', 'a.pdf', 'b.pdf', 'pades', 'sha256', {
      signReason: 'Conforme',
    });
    expect(argumentos.map((a) => a.toLowerCase())).not.toContain('-password');
    expect(argumentos).toContain('-certgui');
  });

  it('valida los textos de las opciones guardadas', () => {
    expect(esquemaOpcionesFirma.safeParse({ pdf: { motivo: 'Visto\\nbueno' } }).success).toBe(
      false,
    );
    expect(esquemaOpcionesFirma.safeParse({ pdf: { pagina: '2-4' } }).success).toBe(true);
    expect(esquemaOpcionesFirma.safeParse({ pdf: { pagina: '1; rm' } }).success).toBe(false);
  });
});

describe('plan de firma', () => {
  it('PDF: PAdES estándar, salida «_firmado» y firma visible con la ruta de la imagen en barras normales', async () => {
    const pdf = await documento('plan', 'contrato.pdf', '%PDF-1.7\n%%EOF\n');
    const o = opcionesPorDefecto();
    o.pdf.visible = true;
    o.pdf.motivo = 'Conforme';
    const plan = await planificar(pdf, 'firma', o, { imagen: 'C:\\Users\\nadia\\rubrica.jpg' });
    expect(plan.formato).toBe('pades');
    expect(plan.salida.endsWith('contrato_firmado.pdf')).toBe(true);
    expect(plan.config).toMatchObject({
      signatureSubFilter: 'ETSI.CAdES.detached',
      signReason: 'Conforme',
      signaturePage: '-1',
      signatureRubricImage: 'C:/Users/nadia/rubrica.jpg',
    });
    expect(() => textoConfig(plan.config)).not.toThrow();
    expect(plan.avisos.join(' ')).toMatch(/sin firma visible/);
  });

  it('XML: XAdES envuelta; factura electrónica; otros archivos en CAdES implícita', async () => {
    const xml = await documento('plan', 'datos.xml', '<?xml version="1.0"?><datos/>');
    expect((await planificar(xml, 'firma', opcionesPorDefecto())).config.format).toBe(
      'XAdES Enveloped',
    );
    const factura = await documento(
      'plan',
      'factura.xml',
      '<fe:Facturae xmlns:fe="x"></fe:Facturae>',
    );
    const planFactura = await planificar(factura, 'firma', opcionesPorDefecto());
    expect(planFactura.formato).toBe('facturae');
    expect(planFactura.salida.endsWith('factura_firmada.xsig')).toBe(true);
    const txt = await documento('plan', 'nota.txt', 'Hola');
    const planTxt = await planificar(txt, 'firma', opcionesPorDefecto());
    expect(planTxt.formato).toBe('cades');
    expect(planTxt.config.mode).toBe('implicit');
    expect(planTxt.salida.endsWith('nota.txt.csig')).toBe(true);
  });

  it('política de la Administración y sello de tiempo', async () => {
    const txt = await documento('plan', 'oficio.txt', 'Oficio');
    const o = opcionesPorDefecto();
    o.politica_age = true;
    o.sello = { activo: true, url: 'https://sello.ejemplo.invalid/tsa', politica: '1.2.3.4' };
    const cades = await planificar(txt, 'firma', o);
    expect(cades.config).toMatchObject({
      expPolicy: 'FirmaAGE',
      tsaURL: 'https://sello.ejemplo.invalid/tsa',
      tsaPolicy: '1.2.3.4',
    });
    const xades = await planificar(txt, 'firma', o, { formato: 'xades' });
    expect(xades.config.format).toBe('XAdES Detached');
    expect(xades.config.tsaURL).toBeUndefined();
    expect(xades.avisos.join(' ')).toMatch(/solo añade sello de tiempo en PAdES y CAdES/);
  });

  it('cofirma y contrafirma; nunca reutiliza un nombre existente', async () => {
    const firmado = await documento('plan', 'acta.pdf', '%PDF-1.7\n%%EOF\n');
    await documento('plan', 'acta_cofirmado.pdf', 'ya existe');
    const cofirma = await planificar(firmado, 'cofirma', opcionesPorDefecto());
    expect(cofirma.salida.endsWith('acta_cofirmado-2.pdf')).toBe(true);
    const contra = await planificar(firmado, 'contrafirma', opcionesPorDefecto(), {
      alcance: 'todas',
    });
    expect(contra.config.target).toBe('tree');
    expect(contra.salida.endsWith('acta_contrafirmado.pdf')).toBe(true);
  });

  it('describe la página de la firma visible en palabras', () => {
    expect(textoPagina('-1')).toBe('la última página');
    expect(textoPagina('all')).toBe('todas las páginas');
    expect(textoPagina('2')).toBe('la página 2');
    expect(textoPagina('1,3')).toBe('las páginas 1,3');
  });
});

describe('opciones y perfiles', () => {
  it('guarda opciones en su propio archivo y gestiona perfiles', async () => {
    const c = contexto('perfiles');
    await mkdir(join(base, 'perfiles'), { recursive: true });
    const sinCambios = await opcionesPdf.ejecutar({ restablecer: false }, c);
    expect(sinCambios.datos.opciones.pdf.visible).toBe(false);
    await opcionesPdf.ejecutar({ visible: true, motivo: 'Visto bueno', restablecer: false }, c);
    await politicaFirma.ejecutar({ activar: true }, c);
    await perfiles.ejecutar({ accion: 'guardar', nombre: 'Trámite AEAT' }, c);
    await opcionesPdf.ejecutar({ restablecer: true }, c);
    const lista = await perfiles.ejecutar({ accion: 'listar' }, c);
    expect(lista.datos.perfiles.map((p) => p.nombre)).toEqual(['Trámite AEAT']);
    const usado = await perfiles.ejecutar({ accion: 'usar', nombre: 'trámite aeat' }, c);
    expect(usado.datos.mensaje).toMatch(/Trámite AEAT/);
    const ahora = await opcionesPdf.ejecutar({ restablecer: false }, c);
    expect(ahora.datos.opciones.pdf).toMatchObject({ visible: true, motivo: 'Visto bueno' });
    expect(ahora.datos.opciones.politica_age).toBe(true);
    await perfiles.ejecutar({ accion: 'borrar', nombre: 'Trámite AEAT' }, c);
    expect((await perfiles.ejecutar({ accion: 'listar' }, c)).datos.perfiles).toEqual([]);
    // La configuración de seguridad no se toca: solo existe opciones-firma.json.
    expect(await readdir(join(base, 'perfiles', 'config'))).toEqual(['opciones-firma.json']);
  });
});

describe('firmar con AutoFirma simulado', () => {
  const firmarCades = (entrada: Uint8Array) =>
    crearFirmaCms(entrada, firmante.der, firmante.claves.privateKey, { rsa: true });

  it('no hace nada sin el «Sí» de la ventana del sistema', async () => {
    const ruta = await documento('firmar', 'carta.txt', 'Carta de prueba');
    simulacion.llamadas = [];
    simulacion.firmar = firmarCades;
    const { datos } = await firmar.ejecutar(
      { archivo: ruta, formato: 'auto' },
      contexto('firmar', { confirmar: async () => false }),
    );
    expect(datos.hecho).toBe(false);
    expect(simulacion.llamadas).toEqual([]);
  });

  it('firma, comprueba el resultado, no toca el original y lo anota', async () => {
    const ruta = await documento('firmar', 'carta.txt', 'Carta de prueba');
    simulacion.firmar = firmarCades;
    const c = contexto('firmar', { confirmar: async () => true });
    const primero = await firmar.ejecutar({ archivo: ruta, formato: 'auto' }, c);
    expect(primero.datos).toMatchObject({
      hecho: true,
      archivo: 'carta.txt.csig',
      firma_correcta: true,
    });
    expect(primero.texto).not.toMatch(/12345678|PRUEBA/);
    const segundo = await firmar.ejecutar({ archivo: ruta, formato: 'auto' }, c);
    expect(segundo.datos.archivo).toBe('carta.txt-2.csig');
    expect(await readFile(ruta, 'utf8')).toBe('Carta de prueba');
    const ficheros = await readdir(join(base, 'firmar'));
    expect(ficheros.some((f) => f.startsWith('~firmando-'))).toBe(false);
    const registro = await leerRegistroFirmas(rutaRegistroFirmas(c.configuracion));
    expect(registro.at(-1)).toMatchObject({
      operacion: 'firma',
      formato: 'cades',
      resultado: 'firmada',
      documento: 'carta.txt',
      archivo_resultado: 'carta.txt-2.csig',
    });
  });

  it('si se cancela AutoFirma, no queda nada y se anota el intento', async () => {
    const ruta = await documento('cancelar', 'nota.txt', 'Nota');
    simulacion.firmar = null;
    const c = contexto('cancelar', { confirmar: async () => true });
    const { datos } = await firmar.ejecutar({ archivo: ruta, formato: 'auto' }, c);
    expect(datos.hecho).toBe(false);
    expect((await readdir(join(base, 'cancelar'))).filter((f) => f !== 'config')).toEqual([
      'nota.txt',
    ]);
    expect((await leerRegistroFirmas(rutaRegistroFirmas(c.configuracion))).at(-1)?.resultado).toBe(
      'no_completada',
    );
  });

  it('no firma documentos fuera de las carpetas permitidas', async () => {
    await expect(
      firmar.ejecutar(
        { archivo: join(tmpdir(), 'cualquiera.pdf'), formato: 'auto' },
        contexto('firmar'),
      ),
    ).rejects.toThrow(/fuera de las carpetas permitidas/);
  });
});

describe('lotes y simulación', () => {
  it('firmar_lote pide una confirmación, se salta lo ya firmado y para si se cancela', async () => {
    await documento('lote', 'uno.txt', 'Uno');
    await documento('lote', 'dos.txt', 'Dos');
    await documento('lote', 'tres_firmado.pdf', '%PDF-1.7');
    let ventanas = 0;
    const c = contexto('lote', {
      confirmar: async () => {
        ventanas++;
        return true;
      },
    });
    simulacion.firmar = (e) =>
      crearFirmaCms(e, firmante.der, firmante.claves.privateKey, { rsa: true });
    const { datos } = await firmarLote.ejecutar(
      { carpeta: join(base, 'lote'), formato: 'auto' },
      c,
    );
    expect(ventanas).toBe(1);
    expect(datos.firmados).toBe(2);
    expect(datos.resultados.map((r) => r.resultado)).toEqual(['dos.txt.csig', 'uno.txt.csig']);

    await documento('lote2', 'a.txt', 'A');
    await documento('lote2', 'b.txt', 'B');
    simulacion.firmar = null;
    const cancelado = await firmarLote.ejecutar(
      { carpeta: join(base, 'lote2'), formato: 'auto' },
      contexto('lote2', { confirmar: async () => true }),
    );
    expect(cancelado.datos.resultados).toHaveLength(1);
    expect(cancelado.texto).toMatch(/Se ha parado el lote/);
  });

  it('simular_firma no abre AutoFirma', async () => {
    await documento('simular', 'informe.pdf', '%PDF-1.7\n%%EOF\n');
    await documento('simular', 'anexo.txt', 'Anexo');
    simulacion.llamadas = [];
    const { datos, texto } = await simularFirma.ejecutar(
      { carpeta: join(base, 'simular'), operacion: 'firma', formato: 'auto' },
      contexto('simular'),
    );
    expect(simulacion.llamadas).toEqual([]);
    expect(datos.simulaciones.map((s) => s.resultado)).toEqual([
      'anexo.txt.csig',
      'informe_firmado.pdf',
    ]);
    expect(texto).toMatch(/no se ha firmado nada/);
  });
});
