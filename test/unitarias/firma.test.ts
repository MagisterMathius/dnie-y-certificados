import type { webcrypto } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, inflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  opcionesPdf,
  perfiles,
  politicaFirma,
} from '../../src/herramientas/firma/configuracion.js';
import { firmar, firmarLote, simularFirma } from '../../src/herramientas/firma/operaciones.js';
import type { Contexto } from '../../src/herramientas/tipos.js';
import {
  argumentosOperacion,
  mensajeErrorAutofirma,
  motivoDeAutofirma,
  textoConfig,
} from '../../src/nucleo/autofirma.js';
import {
  centrarTextoFirma,
  fondoFirmaPng,
  tamanoLetraFirma,
  textoFirmaVisible,
} from '../../src/nucleo/firma/apariencia.js';
import { fondoTintaPng } from '../../src/nucleo/firma/fondo-tinta.js';
import { esquemaOpcionesFirma, opcionesPorDefecto } from '../../src/nucleo/firma/opciones.js';
import { planificar, textoPagina } from '../../src/nucleo/firma/plan.js';
import type { ResultadoProceso } from '../../src/nucleo/procesos.js';
import { leerRegistroFirmas, rutaRegistroFirmas } from '../../src/nucleo/registro-firmas.js';
import { lineaComandosMacos } from '../../src/plataforma/macos/index.js';
import type { Plataforma } from '../../src/plataforma/tipos.js';
import { crearCertificadoConClaves } from '../ayudantes/certificados.js';
import { crearFirmaCms } from '../ayudantes/cms.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

/** AutoFirma simulado: firma en CAdES lo que recibe con «-i» y lo escribe en «-o». */
const simulacion = vi.hoisted(() => ({
  llamadas: [] as string[][],
  /** Cómo se ha arrancado AutoFirma en cada llamada. */
  lineas: [] as unknown[],
  firmar: null as null | ((entrada: Uint8Array) => Uint8Array),
  /** Cabecera del fondo de la firma visible, leída mientras «AutoFirma» firmaba. */
  fondo: null as null | string,
  /** Lo que devuelve «AutoFirma» cuando no firma (por defecto, nada y código 1). */
  respuesta: null as null | ResultadoProceso,
}));
vi.mock('../../src/nucleo/autofirma.js', async (original) => {
  const real = await original<typeof import('../../src/nucleo/autofirma.js')>();
  return {
    ...real,
    ejecutarAutofirmaConVentanas: async (
      linea: unknown,
      argumentos: readonly string[],
    ): Promise<ResultadoProceso> => {
      simulacion.llamadas.push([...argumentos]);
      simulacion.lineas.push(linea);
      const config = argumentos[argumentos.indexOf('-config') + 1] ?? '';
      const imagen = config
        .split('\\n')
        .find((e) => e.startsWith('signatureRubricImage='))
        ?.slice('signatureRubricImage='.length);
      if (imagen) {
        const { readFile: leer } = await import('node:fs/promises');
        simulacion.fondo = (await leer(imagen)).subarray(1, 4).toString('latin1');
      }
      const entrada = argumentos[argumentos.indexOf('-i') + 1] ?? '';
      const salida = argumentos[argumentos.indexOf('-o') + 1] ?? '';
      if (simulacion.firmar) {
        const { readFile: leer, writeFile: escribir } = await import('node:fs/promises');
        await escribir(salida, simulacion.firmar(new Uint8Array(await leer(entrada))));
        return { codigo: 0, salida: '', errores: '', agotado: false };
      }
      return simulacion.respuesta ?? { codigo: 1, salida: '', errores: '', agotado: false };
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
    // El texto de la firma visible sí admite saltos de línea reales (no separan opciones).
    expect(textoConfig({ layer2Text: 'Firmado por\n$$SUBJECTCN$$', layer2FontFamily: '1' })).toBe(
      'layer2Text=Firmado por\n$$SUBJECTCN$$\\nlayer2FontFamily=1',
    );
    // Va primero: AutoFirma recorta los saltos del último valor.
    expect(textoConfig({ signaturePage: '-1', layer2Text: '\nHola' })).toBe(
      'layer2Text=\nHola\\nsignaturePage=-1',
    );
    expect(() => textoConfig({ layer2Text: 'a\tb' })).toThrow();
    expect(() => textoConfig({ layer2Text: 'a\\nmode=explicit' })).toThrow(/\\n/);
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
    expect(esquemaOpcionesFirma.safeParse({ pdf: { texto: 'Uno\r\nDos' } }).success).toBe(true);
    expect(esquemaOpcionesFirma.safeParse({ pdf: { texto: 'Uno\tDos' } }).success).toBe(false);
    expect(esquemaOpcionesFirma.safeParse({ pdf: { estilo: 'chillon' } }).success).toBe(false);
    expect(opcionesPorDefecto().pdf.estilo).toBe('tinta');
  });
});

describe('mensajes de AutoFirma cuando no firma', () => {
  const r = (salida: string, codigo: number | null = 0) => ({
    codigo,
    salida,
    errores: '',
    agotado: false,
  });

  it('toma el motivo de «Error en la operacion de firma» aunque termine con código 0', () => {
    const salida =
      'Lector (Lector de prueba 0)\r\nError en la operacion de firma: Los datos introducidos no se corresponden con un documento OOXML\r\n';
    expect(mensajeErrorAutofirma(r(salida))).toBe(
      'Los datos introducidos no se corresponden con un documento OOXML',
    );
    expect(motivoDeAutofirma(r(salida))).toMatch(
      /^AutoFirma no ha podido firmar\. Su mensaje: «Los datos introducidos no se corresponden con un documento OOXML»\./,
    );
    expect(mensajeErrorAutofirma(r('Error en la operacion de firma'))).toBe(
      'Error en la operación de firma',
    );
  });

  it('en versiones nuevas, sin ese texto, toma la última línea si el código no es 0', () => {
    expect(mensajeErrorAutofirma(r('Algo\nNo se pudo leer el PDF\n', -1))).toBe(
      'No se pudo leer el PDF',
    );
    expect(mensajeErrorAutofirma(r('La operacion ha terminado correctamente\n', 0))).toBeNull();
    expect(mensajeErrorAutofirma(r('', 1))).toBeNull();
    expect(
      mensajeErrorAutofirma({ ...r('Error en la operacion de firma: x'), agotado: true }),
    ).toBeNull();
  });

  it('distingue una cancelación y trata el mensaje como dato', () => {
    expect(
      motivoDeAutofirma(r('Error en la operacion de firma: El usuario canceló la operación.')),
    ).toMatch(/^Se ha cancelado en AutoFirma/);
    // Lo que dice AutoFirma 1.9 al cerrar su ventana de certificados (código distinto de 0).
    const sinCertificado = r('Error no reconocido: No se ha seleccionado certificado\r\n', -1);
    expect(mensajeErrorAutofirma(sinCertificado)).toBe(
      'Error no reconocido: No se ha seleccionado certificado',
    );
    expect(motivoDeAutofirma(sinCertificado)).toMatch(/^No se ha elegido ningún certificado/);
    const largo = mensajeErrorAutofirma(
      r(`Error en la operacion de firma: titular 12345678Z\t${'x'.repeat(400)}`),
    );
    expect(largo).not.toMatch(/12345678Z|\t/);
    expect(largo).toMatch(/^titular \*\*\*4567\*\* x+…$/);
    expect(largo?.length).toBe(300);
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
    // Los datos de la política van directamente: la línea de órdenes de AutoFirma no
    // sustituye «expPolicy=FirmaAGE» por ellos.
    expect(cades.config).toMatchObject({
      policyIdentifier: 'urn:oid:2.16.724.1.3.1.1.2.1.9',
      policyIdentifierHash: 'G7roucf600+f03r/o0bAOQ6WAs0=',
      policyIdentifierHashAlgorithm: 'http://www.w3.org/2000/09/xmldsig#sha1',
      policyQualifier: 'https://sede.administracion.gob.es/politica_de_firma_anexo_1.pdf',
      tsaURL: 'https://sello.ejemplo.invalid/tsa',
      tsaPolicy: '1.2.3.4',
    });
    expect(cades.config.expPolicy).toBeUndefined();
    expect(textoConfig(cades.config)).toContain(
      'policyIdentifier=urn:oid:2.16.724.1.3.1.1.2.1.9\\npolicyIdentifierHash=G7roucf600+f03r/o0bAOQ6WAs0=',
    );
    expect(() => textoConfig({ expPolicy: 'FirmaAGE' })).toThrow(/no permitida/);
    const pdf = await documento('plan', 'oficio.pdf', '%PDF-1.7\n%%EOF\n');
    o.pdf.pades_estandar = false;
    const pades = await planificar(pdf, 'firma', o);
    expect(pades.config.signatureSubFilter).toBe('ETSI.CAdES.detached');
    expect(pades.config.policyIdentifier).toBe('urn:oid:2.16.724.1.3.1.1.2.1.9');
    const xades = await planificar(txt, 'firma', o, { formato: 'xades' });
    expect(xades.config.format).toBe('XAdES Detached');
    expect(xades.config.policyQualifier).toBe(
      'https://sede.administracion.gob.es/politica_de_firma_anexo_1.pdf',
    );
    const factura = await documento('plan', 'factura-age.xml', '<Facturae></Facturae>');
    const planFactura = await planificar(factura, 'firma', o);
    expect(planFactura.config.policyIdentifier).toBeUndefined();
    expect(planFactura.avisos.join(' ')).toMatch(/no se aplica a este formato/);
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

describe('apariencia de la firma visible', () => {
  it('texto ordenado en líneas y letra que cabe en el recuadro', () => {
    expect(textoFirmaVisible({})).toBe(
      'Firmado digitalmente por\n$$SUBJECTCN$$\nFecha: $$SIGNDATE=dd/MM/yyyy HH:mm$$',
    );
    expect(textoFirmaVisible({ motivo: 'x', lugar: 'y' }).split('\n')).toEqual([
      'Firmado digitalmente por',
      '$$SUBJECTCN$$',
      'Fecha: $$SIGNDATE=dd/MM/yyyy HH:mm$$',
      'Motivo: $$REASON$$',
      'Lugar: $$LOCATION$$',
    ]);
    expect(textoFirmaVisible({ texto: 'Uno\r\nDos' })).toBe('Uno\nDos');
    const texto = textoFirmaVisible({ motivo: 'x' });
    expect(tamanoLetraFirma(texto, 200, 70)).toBe(9);
    expect(tamanoLetraFirma(texto, 60, 20)).toBe(6);
    expect(tamanoLetraFirma(texto, 600, 300)).toBe(11);
  });

  it('el fondo es un PNG correcto con la proporción del recuadro', () => {
    const png = fondoFirmaPng(200, 70);
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    const bloques = new Map<string, Buffer>();
    for (let i = 8; i < png.length; ) {
      const largo = png.readUInt32BE(i);
      const tipo = png.subarray(i + 4, i + 8).toString('latin1');
      const datos = png.subarray(i + 8, i + 8 + largo);
      expect(png.readUInt32BE(i + 8 + largo)).toBe(crc32(png.subarray(i + 4, i + 8 + largo)) >>> 0);
      bloques.set(tipo, datos);
      i += 12 + largo;
    }
    const cabecera = bloques.get('IHDR') as Buffer;
    const ancho = cabecera.readUInt32BE(0);
    const alto = cabecera.readUInt32BE(4);
    expect([ancho, alto]).toEqual([800, 280]);
    const filas = inflateSync(bloques.get('IDAT') as Buffer);
    expect(filas.length).toBe((ancho * 3 + 1) * alto);
    const pixel = (x: number, y: number) => {
      const k = y * (ancho * 3 + 1) + 1 + x * 3;
      return [filas[k], filas[k + 1], filas[k + 2]];
    };
    expect(pixel(0, 0)).toEqual([255, 255, 255]); // fuera de la esquina redondeada
    expect(pixel(100, 140)).toEqual([244, 247, 251]); // panel claro
    expect(pixel(400, 1)[0]).toBeLessThan(200); // borde
    // La plumilla, a la derecha, es un poco más oscura que el panel.
    const plumilla = Array.from({ length: 200 }, (_, x) => pixel(560 + x, 140)[0] as number);
    expect(Math.min(...plumilla)).toBeLessThan(235);
  });

  it('el fondo «tinta» deja casi blanca la zona del texto y pinta pluma y mancha', () => {
    const png = fondoTintaPng(200, 70);
    let i = 8;
    let ancho = 0;
    const idat: Buffer[] = [];
    while (i < png.length) {
      const largo = png.readUInt32BE(i);
      const tipo = png.subarray(i + 4, i + 8).toString('latin1');
      if (tipo === 'IHDR') ancho = png.readUInt32BE(i + 8);
      if (tipo === 'IDAT') idat.push(png.subarray(i + 8, i + 8 + largo));
      i += 12 + largo;
    }
    expect(ancho).toBe(800);
    const filas = inflateSync(Buffer.concat(idat));
    const pixel = (x: number, y: number) => {
      const k = y * (ancho * 3 + 1) + 1 + x * 3;
      return [filas[k], filas[k + 1], filas[k + 2]] as [number, number, number];
    };
    // Zona del texto (izquierda): casi blanca, para que se lea el texto negro.
    expect(Math.min(...pixel(150, 120))).toBeGreaterThan(235);
    // Cara derecha de la plumilla: naranja.
    const [r, , b] = pixel(670, 189);
    expect(r).toBeGreaterThan(180);
    expect(b).toBeLessThan(100);
    // Centro de la mancha: verde.
    const [mr, mg] = pixel(608, 224);
    expect(mg).toBeGreaterThan(mr);
  });

  it('estilo moderno con fondo, sencillo sin fondo; con rúbrica y sin texto, solo la rúbrica', async () => {
    const pdf = await documento('apariencia', 'acta.pdf', '%PDF-1.7\n%%EOF\n');
    const o = opcionesPorDefecto();
    o.pdf.visible = true;
    const tinta = await planificar(pdf, 'firma', o);
    expect(tinta.fondo).toEqual({ ancho: 200, alto: 70, estilo: 'tinta' });
    expect(tinta.resumen.join(' ')).toMatch(/estilo tinta/);
    o.pdf.estilo = 'moderno';
    const moderno = await planificar(pdf, 'firma', o);
    expect(moderno.fondo).toEqual({ ancho: 200, alto: 70, estilo: 'moderno' });
    expect(moderno.config).toMatchObject({ layer2FontFamily: '1', layer2FontSize: '9' });
    expect(moderno.config.layer2FontColor).toBeUndefined();
    // Una línea vacía arriba para centrar el texto en el recuadro.
    expect(moderno.config.layer2Text).toBe(
      '\nFirmado digitalmente por\n$$SUBJECTCN$$\nFecha: $$SIGNDATE=dd/MM/yyyy HH:mm$$',
    );
    expect(moderno.resumen.join(' ')).toMatch(/estilo moderno/);
    o.pdf.estilo = 'sencillo';
    o.pdf.tamano_letra = 12;
    const sencillo = await planificar(pdf, 'firma', o);
    expect(sencillo.fondo).toBeNull();
    expect(sencillo.config.layer2FontSize).toBe('12');
    const rubrica = await planificar(pdf, 'firma', o, { imagen: 'C:/firmas/rubrica.jpg' });
    expect(rubrica.fondo).toBeNull();
    expect(rubrica.config.layer2Text).toBeUndefined();
    o.pdf.texto = 'Visto bueno';
    const conTexto = await planificar(pdf, 'firma', o, { imagen: 'C:/firmas/rubrica.jpg' });
    expect(conTexto.config.layer2Text).toBe('\nVisto bueno');
    // Recuadro justo: sin líneas vacías.
    expect(centrarTextoFirma('a\nb\nc\nd\ne', 70, 9)).toBe('a\nb\nc\nd\ne');
  });

  it('al firmar crea el fondo mientras firma AutoFirma y después lo borra', async () => {
    const ruta = await documento('fondo', 'acta.pdf', '%PDF-1.7\n%%EOF\n');
    const c = contexto('fondo', { confirmar: async () => true });
    await opcionesPdf.ejecutar({ visible: true, restablecer: false }, c);
    simulacion.fondo = null;
    simulacion.firmar = (entrada) =>
      crearFirmaCms(entrada, firmante.der, firmante.claves.privateKey, { rsa: true });
    const { datos } = await firmar.ejecutar({ archivo: ruta, formato: 'auto' }, c);
    expect(datos.hecho).toBe(true);
    expect(simulacion.fondo).toBe('PNG');
    const ficheros = await readdir(join(base, 'fondo'));
    expect(ficheros.some((f) => f.startsWith('~firmando-'))).toBe(false);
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
    // Un texto vacío quita el valor guardado.
    const sinMotivo = await opcionesPdf.ejecutar({ motivo: '', restablecer: false }, c);
    expect(sinMotivo.datos.opciones.pdf.motivo).toBeUndefined();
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

  it('si AutoFirma no puede firmar, da su motivo', async () => {
    const ruta = await documento('error', 'carta.docx', 'No es un Office de verdad');
    simulacion.firmar = null;
    simulacion.respuesta = {
      codigo: 0,
      salida:
        'Error en la operacion de firma: Los datos introducidos no se corresponden con un documento OOXML\n',
      errores: '',
      agotado: false,
    };
    try {
      const { datos, texto } = await firmar.ejecutar(
        { archivo: ruta, formato: 'auto' },
        contexto('error', { confirmar: async () => true }),
      );
      expect(datos.hecho).toBe(false);
      expect(datos.motivo).toMatch(/no se corresponden con un documento OOXML/);
      expect(texto).not.toMatch(/puede que se cancelara/);
    } finally {
      simulacion.respuesta = null;
    }
  });

  it('con la política de la Administración, avisa si la firma no la lleva', async () => {
    const ruta = await documento('politica', 'oficio.txt', 'Oficio');
    const c = contexto('politica', { confirmar: async () => true });
    await politicaFirma.ejecutar({ activar: true }, c);
    simulacion.firmar = firmarCades;
    const sin = await firmar.ejecutar({ archivo: ruta, formato: 'auto' }, c);
    expect(sin.datos.hecho).toBe(true);
    expect(sin.datos.avisos.join(' ')).toMatch(/la nueva firma no la lleva/);
    expect(simulacion.llamadas.at(-1)?.join(' ')).toMatch(
      /policyIdentifier=urn:oid:2\.16\.724\.1\.3\.1\.1\.2\.1\.9/,
    );
    simulacion.firmar = (e) =>
      crearFirmaCms(e, firmante.der, firmante.claves.privateKey, {
        rsa: true,
        politica: '2.16.724.1.3.1.1.2.1.9',
      });
    const con = await firmar.ejecutar({ archivo: ruta, formato: 'auto' }, c);
    expect(con.datos).toMatchObject({ hecho: true, firma_correcta: true });
    expect(con.datos.avisos.join(' ')).not.toMatch(/no la lleva/);
  });

  it('en macOS firma con el Java de Autofirma.app', async () => {
    const ruta = await documento('macos', 'carta.txt', 'Carta de prueba');
    const app = join('Applications', 'Autofirma.app');
    const linea = lineaComandosMacos(app, 'autofirma.jar');
    simulacion.firmar = firmarCades;
    simulacion.lineas = [];
    const { datos } = await firmar.ejecutar(
      { archivo: ruta, formato: 'auto' },
      contexto('macos', {
        sistema: 'macos',
        confirmar: async () => true,
        localizarAutofirma: async () => ({
          carpeta: app,
          linea_comandos: linea,
          version: '1.9',
          java_incluido: join(app, 'Contents', 'Resources', 'Home'),
          certificado_raiz_local: null,
        }),
      }),
    );
    expect(datos).toMatchObject({ hecho: true, firma_correcta: true });
    expect(simulacion.lineas).toEqual([linea]);
    expect(simulacion.llamadas.at(-1)).toContain('-certgui');
  });

  it('en macOS explica qué falta si Autofirma.app no trae su Java o su JAR', async () => {
    const ruta = await documento('macos', 'otra.txt', 'Otra carta');
    simulacion.llamadas = [];
    await expect(
      firmar.ejecutar(
        { archivo: ruta, formato: 'auto' },
        contexto('macos', {
          sistema: 'macos',
          confirmar: async () => true,
          localizarAutofirma: async () => ({
            carpeta: '/Applications/Autofirma.app',
            linea_comandos: null,
            version: '1.6',
            java_incluido: null,
            certificado_raiz_local: null,
          }),
        }),
      ),
    ).rejects.toThrow(/autofirma\.jar/);
    expect(simulacion.llamadas).toEqual([]);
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
