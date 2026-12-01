import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as x509 from '@peculiar/x509';
import * as xmldom from '@xmldom/xmldom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as xadesjs from 'xadesjs';
import type { Contexto } from '../../src/herramientas/tipos.js';
import { extraerDocumento as herramienta } from '../../src/herramientas/utilidades/extraer_documento.js';
import {
  detectarTipo,
  extraerDocumento,
  nombreExtraido,
} from '../../src/nucleo/extraer-documento.js';
import { preparar } from '../../src/nucleo/verificacion/xml.js';
import type { Plataforma } from '../../src/plataforma/tipos.js';
import { crearCertificadoConClaves } from '../ayudantes/certificados.js';
import { crearFirmaCms } from '../ayudantes/cms.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

/** Todo inventado: ni certificados, ni nombres, ni documentos reales. */
const PDF = new Uint8Array(Buffer.from('%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF\n', 'latin1'));
const NS_DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const BASE64 = 'http://www.w3.org/2000/09/xmldsig#base64';

let base: string;
let firmante: Awaited<ReturnType<typeof crearCertificadoConClaves>>;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-extraer-'));
  firmante = await crearCertificadoConClaves({
    titular: { CN: 'FIRMANTE INVENTADO DE PRUEBA' },
    rsa: true,
  });
});
afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

function contexto(cambios: Partial<Plataforma> = {}): Contexto {
  const c = contextoFalso(cambios);
  c.configuracion.configuracion.carpetas_permitidas = [base];
  return c;
}

const texto = (datos: Uint8Array) => Buffer.from(datos).toString('utf8');

/** Firma XAdES real con xadesjs sobre `xml`, añadida al final de la raíz. */
async function firmarXades(
  xml: string,
  referencia: { uri?: string; transforms: string[] },
): Promise<Uint8Array> {
  preparar();
  const documento = xadesjs.Parse(xml);
  const claves = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: '0d',
    name: 'CN=FIRMANTE XML INVENTADO',
    notBefore: new Date('2025-01-01T00:00:00Z'),
    notAfter: new Date('2029-01-01T00:00:00Z'),
    signingAlgorithm: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    keys: claves,
  });
  const firmado = new xadesjs.SignedXml();
  await firmado.Sign({ name: 'RSASSA-PKCS1-v1_5' }, claves.privateKey, documento, {
    references: [{ hash: 'SHA-256', ...referencia }],
    x509: [cert.toString('base64')],
    signingCertificate: cert.toString('base64'),
  });
  documento.documentElement.appendChild(firmado.GetXml() as Node);
  return new TextEncoder().encode(
    new xmldom.XMLSerializer().serializeToString(documento as unknown as xmldom.Node),
  );
}

/** Firma XML a mano (sin firma válida), para probar solo dónde va el documento. */
function firmaAMano(referencias: string, despues = '', fuera = ''): Uint8Array {
  return new TextEncoder().encode(
    `<?xml version="1.0" encoding="UTF-8"?><AFIRMA>${fuera}<ds:Signature xmlns:ds="${NS_DSIG}" Id="Signature-1"><ds:SignedInfo>${referencias}</ds:SignedInfo><ds:SignatureValue>AAAA</ds:SignatureValue>${despues}</ds:Signature></AFIRMA>`,
  );
}

const referencia = (uri: string, base64 = false) =>
  `<ds:Reference URI="${uri}">${base64 ? `<ds:Transforms><ds:Transform Algorithm="${BASE64}"/></ds:Transforms>` : ''}<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/><ds:DigestValue>AAAA</ds:DigestValue></ds:Reference>`;

describe('extraer el documento de una firma', () => {
  it('CAdES implícita: devuelve el contenido exacto', () => {
    const firma = crearFirmaCms(PDF, firmante.der, firmante.claves.privateKey, { rsa: true });
    const r = extraerDocumento(firma);
    expect(r).toMatchObject({ formato: 'CAdES', forma: 'implicita', xml_reescrito: false });
    expect(Buffer.from(r.datos).equals(Buffer.from(PDF))).toBe(true);
  });

  it('CAdES en PEM', () => {
    const der = crearFirmaCms(PDF, firmante.der, firmante.claves.privateKey, { rsa: true });
    const pem = `-----BEGIN PKCS7-----\n${Buffer.from(der).toString('base64')}\n-----END PKCS7-----\n`;
    expect(texto(extraerDocumento(new TextEncoder().encode(pem)).datos)).toBe(texto(PDF));
  });

  it('CAdES explícita: explica que el documento es un archivo aparte', () => {
    const firma = crearFirmaCms(PDF, firmante.der, firmante.claves.privateKey, {
      rsa: true,
      implicita: false,
    });
    expect(() => extraerDocumento(firma)).toThrow(/no lleva el documento dentro/);
  });

  it('XAdES separada interna (CONTENT de AutoFirma) en Base64', async () => {
    const firma = await firmarXades(
      `<AFIRMA><CONTENT Id="CONTENT-1" Encoding="${BASE64}" MimeType="application/pdf">${Buffer.from(PDF).toString('base64')}</CONTENT></AFIRMA>`,
      { uri: '#CONTENT-1', transforms: ['base64'] },
    );
    const r = extraerDocumento(firma);
    expect(r).toMatchObject({ formato: 'XAdES', forma: 'separada_interna', partes: 1 });
    expect(texto(r.datos)).toBe(texto(PDF));
  });

  it('XAdES separada interna con un XML dentro', async () => {
    const firma = await firmarXades(
      '<AFIRMA><CONTENT Id="CONTENT-2" MimeType="text/xml"><Pedido><Linea>3</Linea></Pedido></CONTENT></AFIRMA>',
      { uri: '#CONTENT-2', transforms: ['c14n'] },
    );
    const r = extraerDocumento(firma);
    expect(r).toMatchObject({ forma: 'separada_interna', xml_reescrito: true });
    expect(texto(r.datos)).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Pedido><Linea>3</Linea></Pedido>',
    );
  });

  it('XAdES envuelta: el XML sin la firma', async () => {
    const firma = await firmarXades('<Factura><Importe>100</Importe></Factura>', {
      transforms: ['enveloped'],
    });
    const r = extraerDocumento(firma);
    expect(r).toMatchObject({ forma: 'envuelta', xml_reescrito: true });
    expect(texto(r.datos)).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Factura><Importe>100</Importe></Factura>',
    );
  });

  it('XAdES envolvente: el contenido del ds:Object', () => {
    const binario = firmaAMano(
      referencia('#Object-1', true),
      `<ds:Object Id="Object-1" MimeType="text/plain" Encoding="${BASE64}">${Buffer.from('hola').toString('base64')}</ds:Object>`,
    );
    expect(extraerDocumento(binario)).toMatchObject({ forma: 'envolvente', xml_reescrito: false });
    expect(texto(extraerDocumento(binario).datos)).toBe('hola');
    const xml = firmaAMano(
      referencia('#Object-2'),
      '<ds:Object Id="Object-2" MimeType="text/xml"><Nota xmlns="urn:prueba">Hola</Nota></ds:Object>',
    );
    expect(texto(extraerDocumento(xml).datos)).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Nota xmlns="urn:prueba">Hola</Nota>',
    );
  });

  it('salta las referencias a KeyInfo y a las propiedades firmadas', () => {
    const firma = firmaAMano(
      `${referencia('#KeyInfo-1')}<ds:Reference Type="http://uri.etsi.org/01903#SignedProperties" URI="#Props-1"><ds:DigestValue>AAAA</ds:DigestValue></ds:Reference>${referencia('#CONTENT-3', true)}`,
      '<ds:KeyInfo Id="KeyInfo-1"/>',
      `<CONTENT Id="CONTENT-3">${Buffer.from('dato').toString('base64')}</CONTENT>`,
    );
    expect(texto(extraerDocumento(firma).datos)).toBe('dato');
  });

  it('XAdES separada externa: explica que el documento es un archivo aparte', () => {
    const firma = firmaAMano(referencia('factura.pdf'));
    expect(() => extraerDocumento(firma)).toThrow(/no lleva el documento dentro/);
  });

  it('rechaza identificadores repetidos (posible manipulación)', () => {
    const firma = firmaAMano(
      referencia('#CONTENT-4', true),
      '',
      '<CONTENT Id="CONTENT-4">aG9sYQ==</CONTENT><CONTENT Id="CONTENT-4">YWRpb3M=</CONTENT>',
    );
    expect(() => extraerDocumento(firma)).toThrow(/mismo identificador/);
  });

  it('rechaza un Base64 dañado', () => {
    const firma = firmaAMano(
      referencia('#CONTENT-5', true),
      '',
      '<CONTENT Id="CONTENT-5">esto no es base64!</CONTENT>',
    );
    expect(() => extraerDocumento(firma)).toThrow(/no lo está/);
  });

  it('explica que en un PDF no hay nada que sacar', () => {
    expect(() => extraerDocumento(PDF)).toThrow(/propio documento/);
    expect(() => extraerDocumento(new TextEncoder().encode('hola'))).toThrow(/No reconozco/);
  });
});

describe('nombre y tipo del documento extraído', () => {
  const pdf = detectarTipo(PDF);

  it('reconoce el tipo por su contenido', () => {
    expect(pdf).toMatchObject({ extension: '.pdf', seguro: true });
    expect(detectarTipo(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))?.extension).toBe('.png');
    expect(detectarTipo(new TextEncoder().encode('<?xml version="1.0"?><a/>'))?.extension).toBe(
      '.xml',
    );
    expect(detectarTipo(new TextEncoder().encode('Hola, ¿qué tal?'))).toMatchObject({
      extension: '.txt',
      seguro: false,
    });
    expect(detectarTipo(new Uint8Array([0x00, 0x01, 0xfe, 0xff]))).toBeNull();
  });

  it('forma el nombre a partir de la firma', () => {
    expect(nombreExtraido('factura.pdf.csig', pdf)).toBe('factura_extraido.pdf');
    expect(nombreExtraido('Factura.PDF.XSIG', pdf)).toBe('Factura_extraido.pdf');
    expect(nombreExtraido('solicitud.csig', pdf)).toBe('solicitud_extraido.pdf');
    expect(
      nombreExtraido('contrato.docx.csig', detectarTipo(new Uint8Array([0x50, 0x4b, 3, 4]))),
    ).toBe('contrato_extraido.docx');
    expect(nombreExtraido('datos.p7m', null)).toBe('datos_extraido.bin');
    expect(nombreExtraido('.csig', null)).toBe('documento_extraido.bin');
  });
});

describe('herramienta extraer_documento', () => {
  it('pide confirmación y no crea nada si no se acepta', async () => {
    await writeFile(
      join(base, 'aviso.pdf.csig'),
      crearFirmaCms(PDF, firmante.der, firmante.claves.privateKey, { rsa: true }),
    );
    let mensaje = '';
    const c = contexto({
      confirmar: async (_titulo, texto) => {
        mensaje = texto;
        return false;
      },
    });
    const r = await herramienta.ejecutar({ archivo: join(base, 'aviso.pdf.csig') }, c);
    expect(mensaje).toMatch(/aviso_extraido\.pdf/);
    expect(r.datos).toMatchObject({ creado: false, archivo: null, contenido_intacto: true });
    expect(await readdir(base)).not.toContain('aviso_extraido.pdf');
  });

  it('crea el documento, nunca sobrescribe y comprueba que no ha cambiado', async () => {
    await writeFile(
      join(base, 'carta.pdf.csig'),
      crearFirmaCms(PDF, firmante.der, firmante.claves.privateKey, { rsa: true }),
    );
    const c = contexto({ confirmar: async () => true });
    const r = await herramienta.ejecutar({ archivo: join(base, 'carta.pdf.csig') }, c);
    expect(r.datos).toMatchObject({
      creado: true,
      archivo: 'carta_extraido.pdf',
      formato_firma: 'CAdES',
      tipo_documento: 'PDF',
      contenido_intacto: true,
    });
    expect(r.texto).toMatch(/🟢/);
    expect(
      Buffer.from(await readFile(join(base, 'carta_extraido.pdf'))).equals(Buffer.from(PDF)),
    ).toBe(true);
    const otra = await herramienta.ejecutar({ archivo: join(base, 'carta.pdf.csig') }, c);
    expect(otra.datos.archivo).toBe('carta_extraido-2.pdf');
  });

  it('avisa si el documento ha cambiado después de firmar', async () => {
    const firma = Buffer.from(
      crearFirmaCms(PDF, firmante.der, firmante.claves.privateKey, { rsa: true }),
    );
    const posicion = firma.indexOf('endobj');
    firma[posicion] = 'E'.charCodeAt(0);
    await writeFile(join(base, 'cambiada.pdf.csig'), firma);
    const r = await herramienta.ejecutar(
      { archivo: join(base, 'cambiada.pdf.csig') },
      contexto({ confirmar: async () => true }),
    );
    expect(r.datos.contenido_intacto).toBe(false);
    expect(r.texto).toMatch(/🔴/);
  });

  it('XAdES separada interna: saca el documento y comprueba la firma real', async () => {
    await writeFile(
      join(base, 'informe.pdf.xsig'),
      await firmarXades(
        `<AFIRMA><CONTENT Id="CONTENT-9" Encoding="${BASE64}" MimeType="application/pdf">${Buffer.from(PDF).toString('base64')}</CONTENT></AFIRMA>`,
        { uri: '#CONTENT-9', transforms: ['base64'] },
      ),
    );
    const r = await herramienta.ejecutar(
      { archivo: join(base, 'informe.pdf.xsig') },
      contexto({ confirmar: async () => true }),
    );
    expect(r.datos).toMatchObject({
      creado: true,
      archivo: 'informe_extraido.pdf',
      formato_firma: 'XAdES',
      forma: 'separada_interna',
      contenido_intacto: true,
    });
    expect(await readFile(join(base, 'informe_extraido.pdf'), 'latin1')).toBe(texto(PDF));
  });

  it('solo abre firmas dentro de las carpetas permitidas', async () => {
    await expect(
      herramienta.ejecutar({ archivo: join(tmpdir(), 'otra.csig') }, contexto()),
    ).rejects.toThrow(/fuera de las carpetas permitidas/);
  });
});
