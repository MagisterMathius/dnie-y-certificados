import { createHash, KeyObject, sign, type webcrypto } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import * as x509 from '@peculiar/x509';
import * as xmldom from '@xmldom/xmldom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as xadesjs from 'xadesjs';
import { RSA_PKCS1_SHA256_NAMESPACE, SHA256_NAMESPACE } from 'xmldsigjs';
import type { Contexto } from '../../src/herramientas/tipos.js';
import {
  firmasMultiples,
  integridad,
  quienFirmo,
} from '../../src/herramientas/verificacion/lectura.js';
import {
  informeVerificacion,
  verificarLote,
} from '../../src/herramientas/verificacion/lote_informe.js';
import { verificarFirma } from '../../src/herramientas/verificacion/verificar_firma.js';
import { leerFirmaCms } from '../../src/nucleo/cms.js';
import { crearPdfTexto } from '../../src/nucleo/informe-pdf.js';
import {
  comprobarConfianza,
  estadoEnFecha,
  identificadoresClave,
  leerListaConfianza,
  leerPunterosLotl,
} from '../../src/nucleo/verificacion/confianza.js';
import { fechaPdf, textoPdf } from '../../src/nucleo/verificacion/pdf.js';
import { validezEnFecha } from '../../src/nucleo/verificacion/validez.js';
import { verificarDocumento } from '../../src/nucleo/verificacion/verificar.js';
import { canonicalizar, preparar } from '../../src/nucleo/verificacion/xml.js';
import type { Plataforma } from '../../src/plataforma/tipos.js';
import { crearCertificadoConClaves } from '../ayudantes/certificados.js';
import { crearFirmaCms, crearPdfFirmado, type Firmante } from '../ayudantes/cms.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

/** Todo con claves, certificados y documentos inventados. */

const texto = new TextEncoder().encode('Contrato de prueba sin ningún valor.\n');
const TITULAR = {
  CN: 'ESPAÑOL PRUEBA, JUAN (FIRMA)',
  '2.5.4.42': 'JUAN',
  '2.5.4.4': 'ESPAÑOL',
  '2.5.4.5': '12345678Z',
  C: 'ES',
};

let base: string;
let firmante: Firmante;
let autoridadSello: Firmante;
let otro: Firmante;
let ca: { der: Uint8Array; claves: webcrypto.CryptoKeyPair };
let emitido: Uint8Array;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-verificacion-'));
  firmante = { ...(await crearCertificadoConClaves({ titular: TITULAR, rsa: true })), rsa: true };
  autoridadSello = {
    ...(await crearCertificadoConClaves({
      titular: { CN: 'TSA DE PRUEBA', O: 'Sellos SA' },
      rsa: true,
    })),
    rsa: true,
  };
  otro = {
    ...(await crearCertificadoConClaves({ titular: { CN: 'VISTO BUENO PRUEBA' }, rsa: true })),
    rsa: true,
  };
  // Una autoridad de prueba y un certificado emitido por ella (para la lista de confianza).
  ca = await crearCertificadoConClaves({
    titular: { CN: 'AC DE PRUEBA', O: 'Prestador SA', C: 'ES' },
    autoridad: true,
  });
  const clavesHoja = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )) as webcrypto.CryptoKeyPair;
  const caX = new x509.X509Certificate(new Uint8Array(ca.der));
  const hoja = await x509.X509CertificateGenerator.create({
    serialNumber: '0b',
    subject: 'CN=HOJA DE PRUEBA, C=ES',
    issuer: caX.subject,
    notBefore: new Date('2025-01-01T00:00:00Z'),
    notAfter: new Date('2029-01-01T00:00:00Z'),
    signingAlgorithm: { name: 'ECDSA', hash: 'SHA-256' },
    publicKey: clavesHoja.publicKey,
    signingKey: ca.claves.privateKey,
    extensions: [await x509.AuthorityKeyIdentifierExtension.create(caX)],
  });
  emitido = new Uint8Array(hoja.rawData);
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

describe('CAdES', () => {
  it('lee sello de tiempo, contrafirma y certificado firmado', () => {
    const firma = crearFirmaCms(texto, firmante.der, firmante.claves.privateKey, {
      rsa: true,
      sello: { autoridad: autoridadSello, fecha: new Date('2026-11-29T10:05:00Z') },
      contrafirma: otro,
      certificadoFirmado: firmante.der,
    });
    const leida = leerFirmaCms(firma);
    const f = leida.firmantes[0];
    expect(f?.firma_valida).toBe(true);
    expect(f?.integridad).toBe('intacto');
    expect(f?.certificado_firmado).toBe(true);
    expect(f?.sello).toMatchObject({
      fecha: '2026-11-29T10:05:00.000Z',
      firma_valida: true,
      huella_coincide: true,
    });
    expect(f?.contrafirmas[0]?.firma_valida).toBe(true);
    expect(f?.contrafirmas[0]?.certificado).toEqual(otro.der);
  });

  it('detecta un certificado firmado que no coincide', () => {
    const firma = crearFirmaCms(texto, firmante.der, firmante.claves.privateKey, {
      rsa: true,
      certificadoFirmado: otro.der,
    });
    expect(leerFirmaCms(firma).firmantes[0]?.certificado_firmado).toBe(false);
  });

  it('verificarDocumento numera firma y contrafirma', async () => {
    const firma = crearFirmaCms(texto, firmante.der, firmante.claves.privateKey, {
      rsa: true,
      contrafirma: otro,
    });
    const d = await verificarDocumento(firma);
    expect(d.tipo).toBe('firma CAdES');
    expect(d.firmas.map((f) => [f.numero, f.tipo, f.firma_de])).toEqual([
      [1, 'firma', null],
      [2, 'contrafirma', 1],
    ]);
  });

  it('avisa si falta el original de una firma separada', async () => {
    const firma = crearFirmaCms(texto, firmante.der, firmante.claves.privateKey, {
      rsa: true,
      implicita: false,
    });
    const sin = await verificarDocumento(firma);
    expect(sin.firmas[0]?.integridad).toBe('desconocido');
    expect(sin.avisos.join(' ')).toMatch(/documento original/);
    const con = await verificarDocumento(firma, texto);
    expect(con.firmas[0]?.integridad).toBe('intacto');
  });
});

describe('PDF', () => {
  const firmarPdf = () =>
    crearPdfFirmado((cubierto) =>
      crearFirmaCms(cubierto, firmante.der, firmante.claves.privateKey, {
        rsa: true,
        implicita: false,
      }),
    );

  it('verifica una firma PAdES y lee sus datos', async () => {
    const d = await verificarDocumento(firmarPdf());
    expect(d.tipo).toBe('PDF');
    const f = d.firmas[0];
    expect(f).toMatchObject({
      formato: 'PAdES',
      integridad: 'intacto',
      firma_correcta: true,
      cubre_todo: true,
    });
    expect(f?.detalles.razon).toBe('Prueba de firma');
    expect(d.avisos).toEqual([]);
  });

  it('detecta un PDF cambiado y los cambios añadidos después', async () => {
    const pdf = firmarPdf();
    const cambiado = Uint8Array.from(pdf);
    cambiado[5] = '9'.charCodeAt(0); // «%PDF-1.7» → «%PDF-9.7», dentro de lo firmado
    expect((await verificarDocumento(cambiado)).firmas[0]?.integridad).toBe('modificado');
    const ampliado = new Uint8Array(
      Buffer.concat([pdf, Buffer.from('2 0 obj\n<< >>\nendobj\n%%EOF\n')]),
    );
    const d = await verificarDocumento(ampliado);
    expect(d.firmas[0]?.cubre_todo).toBe(false);
    expect(d.avisos.join(' ')).toMatch(/cambios guardados después/);
  });

  it('decodifica cadenas y fechas de PDF', () => {
    expect(textoPdf('(Hola \\(mundo\\) \\101)')).toBe('Hola (mundo) A');
    expect(textoPdf('<FEFF00F1>')).toBe('ñ');
    expect(fechaPdf("D:20261129103000+01'00'")).toBe('2026-11-29T09:30:00.000Z');
    expect(fechaPdf('basura')).toBeNull();
  });
});

describe('XML y ODF', () => {
  async function firmarXml(raiz: string): Promise<string> {
    preparar();
    const documento = xadesjs.Parse(`<${raiz}><Importe>100</Importe></${raiz}>`);
    const claves = (await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    )) as webcrypto.CryptoKeyPair;
    const cert = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: '0c',
      name: 'CN=FIRMANTE XML DE PRUEBA',
      notBefore: new Date('2025-01-01T00:00:00Z'),
      notAfter: new Date('2029-01-01T00:00:00Z'),
      signingAlgorithm: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      keys: claves,
    });
    const firmado = new xadesjs.SignedXml();
    await firmado.Sign({ name: 'RSASSA-PKCS1-v1_5' }, claves.privateKey, documento, {
      references: [{ hash: 'SHA-256', transforms: ['enveloped'] }],
      x509: [cert.toString('base64')],
      signingCertificate: cert.toString('base64'),
      signingTime: { value: new Date('2026-11-29T10:00:00Z') },
    });
    documento.documentElement.appendChild(firmado.GetXml() as Node);
    return new xmldom.XMLSerializer().serializeToString(documento as unknown as xmldom.Node);
  }

  it('verifica XAdES y detecta cambios', async () => {
    const xml = await firmarXml('Documento');
    const d = await verificarDocumento(new TextEncoder().encode(xml));
    expect(d.tipo).toBe('XML firmado');
    expect(d.firmas[0]).toMatchObject({
      formato: 'XAdES',
      integridad: 'intacto',
      firma_correcta: true,
      fecha_declarada: '2026-11-29T10:00:00.000Z',
      certificado_firmado: true,
    });
    expect(d.firmas[0]?.certificado).not.toBeNull();
    const cambiado = await verificarDocumento(
      new TextEncoder().encode(xml.replace('>100<', '>900<')),
    );
    expect(cambiado.firmas[0]?.integridad).toBe('modificado');
  });

  it('reconoce una factura electrónica', async () => {
    const d = await verificarDocumento(new TextEncoder().encode(await firmarXml('Facturae')));
    expect(d.tipo).toBe('factura electrónica');
  });

  /** ZIP sin compresión, solo para las pruebas. */
  function crearZip(entradas: [string, Uint8Array][]): Uint8Array {
    const locales: Buffer[] = [];
    const centrales: Buffer[] = [];
    let desplazamiento = 0;
    for (const [nombre, datos] of entradas) {
      const n = Buffer.from(nombre, 'utf8');
      const crc = crc32(datos);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(datos.length, 18);
      local.writeUInt32LE(datos.length, 22);
      local.writeUInt16LE(n.length, 26);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt32LE(crc, 16);
      central.writeUInt32LE(datos.length, 20);
      central.writeUInt32LE(datos.length, 24);
      central.writeUInt16LE(n.length, 28);
      central.writeUInt32LE(desplazamiento, 42);
      locales.push(local, n, Buffer.from(datos));
      centrales.push(central, n);
      desplazamiento += 30 + n.length + datos.length;
    }
    const directorio = Buffer.concat(centrales);
    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0);
    fin.writeUInt16LE(entradas.length, 8);
    fin.writeUInt16LE(entradas.length, 10);
    fin.writeUInt32LE(directorio.length, 12);
    fin.writeUInt32LE(desplazamiento, 16);
    return new Uint8Array(Buffer.concat([...locales, directorio, fin]));
  }

  it('verifica un documento ODF firmado', async () => {
    preparar();
    const contenido = new TextEncoder().encode(
      '<office:document-content xmlns:office="urn:x"><t>Hola</t></office:document-content>',
    );
    const huella = createHash('sha256').update(contenido).digest('base64');
    const plantilla = `<document-signatures xmlns="urn:oasis:names:tc:opendocument:xmlns:digitalsignature:1.0"><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/><SignatureMethod Algorithm="${RSA_PKCS1_SHA256_NAMESPACE}"/><Reference URI="content.xml"><DigestMethod Algorithm="${SHA256_NAMESPACE}"/><DigestValue>${huella}</DigestValue></Reference></SignedInfo><SignatureValue>FIRMA</SignatureValue><KeyInfo><X509Data><X509Certificate>${Buffer.from(firmante.der).toString('base64')}</X509Certificate></X509Data></KeyInfo></Signature></document-signatures>`;
    const doc = xadesjs.Parse(plantilla);
    const infoFirmada = doc.getElementsByTagNameNS(
      'http://www.w3.org/2000/09/xmldsig#',
      'SignedInfo',
    )[0] as Element;
    const canonico = canonicalizar(infoFirmada, 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315');
    const valor = sign(
      'sha256',
      Buffer.from(canonico, 'utf8'),
      KeyObject.from(firmante.claves.privateKey),
    ).toString('base64');
    const firmas = new TextEncoder().encode(plantilla.replace('FIRMA', valor));
    const odf = (c: Uint8Array) =>
      crearZip([
        ['mimetype', new TextEncoder().encode('application/vnd.oasis.opendocument.text')],
        ['content.xml', c],
        ['META-INF/documentsignatures.xml', firmas],
      ]);
    const d = await verificarDocumento(odf(contenido));
    expect(d.tipo).toBe('documento ODF');
    expect(d.firmas[0]).toMatchObject({ integridad: 'intacto', firma_correcta: true });
    const cambiado = await verificarDocumento(odf(new TextEncoder().encode('<x>otro</x>')));
    expect(cambiado.firmas[0]?.integridad).toBe('modificado');
  });

  it('no confunde una firma CAdES de un PDF con un PDF', async () => {
    // La firma lleva el PDF al principio, así que «%PDF-» aparece en sus primeros bytes.
    const pdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF\n');
    const d = await verificarDocumento(
      crearFirmaCms(pdf, firmante.der, firmante.claves.privateKey, { rsa: true }),
    );
    expect(d.tipo).toBe('firma CAdES');
    expect(d.firmas[0]).toMatchObject({ integridad: 'intacto', firma_correcta: true });
  });

  it('rechaza formatos desconocidos con una explicación', async () => {
    await expect(verificarDocumento(new TextEncoder().encode('hola'))).rejects.toMatchObject({
      solucion: expect.stringMatching(/Formatos admitidos/),
    });
  });
});

describe('lista de confianza', () => {
  function lista(estados: [string, string][]): string {
    const caB64 = Buffer.from(ca.der).toString('base64');
    // El identificador de la clave de la autoridad, como lo publica la lista (X509SKI).
    const skiB64 = Buffer.from(identificadoresClave(emitido).aki ?? '', 'hex').toString('base64');
    const [actual, ...historial] = estados;
    const estado = (e: string) => `http://uri.etsi.org/TrstSvc/TrustedList/Svcstatus/${e}`;
    return `<?xml version="1.0"?><TrustServiceStatusList xmlns="http://uri.etsi.org/02231/v2#"><SchemeInformation><SchemeTerritory>ES</SchemeTerritory></SchemeInformation><TrustServiceProviderList><TrustServiceProvider><TSPInformation><TSPName><Name xml:lang="es">Prestador SA</Name></TSPName></TSPInformation><TSPServices><TSPService><ServiceInformation><ServiceTypeIdentifier>http://uri.etsi.org/TrstSvc/Svctype/CA/QC</ServiceTypeIdentifier><ServiceName><Name xml:lang="es">AC de prueba</Name></ServiceName><ServiceDigitalIdentity><DigitalId><X509Certificate>${caB64}</X509Certificate></DigitalId><DigitalId><X509SKI>${skiB64}</X509SKI></DigitalId></ServiceDigitalIdentity><ServiceStatus>${estado(actual?.[0] ?? '')}</ServiceStatus><StatusStartingTime>${actual?.[1]}</StatusStartingTime></ServiceInformation>${historial.length ? `<ServiceHistory>${historial.map(([e, d]) => `<ServiceHistoryInstance><ServiceStatus>${estado(e)}</ServiceStatus><StatusStartingTime>${d}</StatusStartingTime></ServiceHistoryInstance>`).join('')}</ServiceHistory>` : ''}</TSPService></TSPServices></TrustServiceProvider></TrustServiceProviderList></TrustServiceStatusList>`;
  }

  async function guardar(xml: string, carpeta: string) {
    await mkdir(join(base, carpeta, 'listas-confianza'), { recursive: true });
    await writeFile(join(base, carpeta, 'listas-confianza', 'ES.xml'), xml);
  }

  it('lee los servicios y su estado en cada fecha', () => {
    const { pais, servicios } = leerListaConfianza(
      lista([
        ['withdrawn', '2027-06-01T00:00:00Z'],
        ['granted', '2020-01-01T00:00:00Z'],
      ]),
    );
    expect(pais).toBe('ES');
    const s = servicios[0];
    expect(s?.proveedor).toBe('Prestador SA');
    expect(s && estadoEnFecha(s, new Date('2026-11-29'))).toMatch(/granted$/);
    expect(s && estadoEnFecha(s, new Date('2028-01-01'))).toMatch(/withdrawn$/);
    expect(s && estadoEnFecha(s, new Date('2019-01-01'))).toBeNull();
  });

  it('encuentra la autoridad de un certificado con la copia guardada, sin red', async () => {
    await guardar(lista([['granted', '2020-01-01T00:00:00Z']]), 'conf-ok');
    const c = contexto();
    c.configuracion.ruta = join(base, 'conf-ok', 'configuracion.json');
    const r = await comprobarConfianza(emitido, [ca.der], new Date('2026-11-29'), c.configuracion);
    expect(r).toMatchObject({
      en_lista: true,
      cualificado: true,
      de_confianza_en_fecha: true,
      proveedor: 'Prestador SA',
      cadena: 2,
    });
    // Sin la autoridad en la firma, la encuentra por el identificador de su clave.
    const solo = await comprobarConfianza(emitido, [], new Date('2026-11-29'), c.configuracion);
    expect(solo.en_lista).toBe(true);
  });

  it('dice que no es de confianza si la autoridad estaba retirada', async () => {
    await guardar(lista([['withdrawn', '2020-01-01T00:00:00Z']]), 'conf-retirada');
    const c = contexto();
    c.configuracion.ruta = join(base, 'conf-retirada', 'configuracion.json');
    const r = await comprobarConfianza(emitido, [ca.der], new Date('2026-11-29'), c.configuracion);
    expect(r.de_confianza_en_fecha).toBe(false);
  });

  it('explica que la descarga está desactivada si no hay copia', async () => {
    const c = contexto();
    c.configuracion.ruta = join(base, 'sin-copia', 'configuracion.json');
    const r = await comprobarConfianza(emitido, [], new Date(), c.configuracion);
    expect(r.consultada).toBe(false);
    expect(r.detalle).toMatch(/red\.lista_confianza/);
  });

  it('lee los punteros de la lista europea', () => {
    const lotl = `<TrustServiceStatusList xmlns="http://uri.etsi.org/02231/v2#" xmlns:ns3="http://uri.etsi.org/02231/v2/additionaltypes#"><SchemeInformation><PointersToOtherTSL><OtherTSLPointer><TSLLocation>https://ejemplo.invalid/de.pdf</TSLLocation><AdditionalInformation><OtherInformation><SchemeTerritory>DE</SchemeTerritory></OtherInformation><OtherInformation><ns3:MimeType>application/pdf</ns3:MimeType></OtherInformation></AdditionalInformation></OtherTSLPointer><OtherTSLPointer><TSLLocation>https://ejemplo.invalid/de.xml</TSLLocation><AdditionalInformation><OtherInformation><SchemeTerritory>DE</SchemeTerritory></OtherInformation><OtherInformation><ns3:MimeType>application/vnd.etsi.tsl+xml</ns3:MimeType></OtherInformation></AdditionalInformation></OtherTSLPointer></PointersToOtherTSL></SchemeInformation></TrustServiceStatusList>`;
    expect(leerPunterosLotl(lotl).get('DE')).toBe('https://ejemplo.invalid/de.xml');
  });
});

describe('validez en la fecha de la firma', () => {
  it('usa el sello si es correcto y explica la falta de revocación', async () => {
    const firma = crearFirmaCms(texto, firmante.der, firmante.claves.privateKey, {
      rsa: true,
      sello: { autoridad: autoridadSello, fecha: new Date('2026-11-29T10:05:00Z') },
    });
    const d = await verificarDocumento(firma);
    const f = d.firmas[0];
    if (!f?.certificado) throw new Error('sin certificado');
    const v = await validezEnFecha(f.certificado, f, new Date('2026-12-01'), false);
    expect(v).toMatchObject({
      origen_momento: 'sello',
      dentro_de_fechas: true,
      vigente_en_fecha: null,
    });
    expect(v.detalle).toMatch(/desactivada/);
    const caducado = await validezEnFecha(
      f.certificado,
      { ...f, sello: null, fecha_declarada: '2030-01-01T00:00:00Z' },
      new Date(),
      false,
    );
    expect(caducado.vigente_en_fecha).toBe(false);
    expect(caducado.detalle).toMatch(/ya había caducado/);
  });
});

describe('herramientas de verificación', () => {
  async function guardarEn(nombre: string, datos: Uint8Array) {
    const ruta = join(base, 'docs', nombre);
    await mkdir(join(base, 'docs'), { recursive: true });
    await writeFile(ruta, datos);
    return ruta;
  }

  it('verificar_firma da un resultado claro, enmascarado y sin red', async () => {
    const ruta = await guardarEn(
      'contrato.csig',
      crearFirmaCms(texto, firmante.der, firmante.claves.privateKey, { rsa: true }),
    );
    const { datos, texto: salida } = await verificarFirma.ejecutar(
      { archivo: ruta, mostrar_datos_completos: false },
      contexto(),
    );
    expect(datos.resultado).toBe('indeterminada');
    expect(datos.firmas[0]).toMatchObject({
      firma_correcta: true,
      integridad: 'intacto',
      veredicto: 'indeterminada',
    });
    expect(salida).toMatch(/valide\.redsara\.es/);
    expect(salida).not.toMatch(/12345678|PRUEBA/);
  });

  it('no lee documentos fuera de las carpetas permitidas', async () => {
    await expect(
      quienFirmo.ejecutar(
        { archivo: join(tmpdir(), 'otro.pdf'), mostrar_datos_completos: false },
        contexto(),
      ),
    ).rejects.toThrow(/fuera de las carpetas permitidas/);
  });

  it('quien_firmo, integridad y firmas_multiples', async () => {
    const ruta = await guardarEn(
      'con-visto-bueno.csig',
      crearFirmaCms(texto, firmante.der, firmante.claves.privateKey, {
        rsa: true,
        contrafirma: otro,
      }),
    );
    const quien = await quienFirmo.ejecutar(
      { archivo: ruta, mostrar_datos_completos: false },
      contexto(),
    );
    expect(quien.datos.firmantes[0]?.firmante?.documento).toBe('***4567**');
    const integro = await integridad.ejecutar({ archivo: ruta }, contexto());
    expect(integro.datos.resultado).toBe('intacto');
    const orden = await firmasMultiples.ejecutar(
      { archivo: ruta, mostrar_datos_completos: false },
      contexto(),
    );
    expect(orden.texto).toMatch(/Contrafirma sobre la firma 1/);
  });

  it('verificar_lote resume una carpeta', async () => {
    const carpeta = join(base, 'lote');
    await mkdir(carpeta, { recursive: true });
    await writeFile(
      join(carpeta, 'bueno.csig'),
      crearFirmaCms(texto, firmante.der, firmante.claves.privateKey, { rsa: true }),
    );
    const pdf = crearPdfFirmado((c) =>
      crearFirmaCms(c, firmante.der, firmante.claves.privateKey, { rsa: true, implicita: false }),
    );
    pdf[5] = '9'.charCodeAt(0);
    await writeFile(join(carpeta, 'cambiado.pdf'), pdf);
    await writeFile(join(carpeta, 'nota.xml'), '<nota>sin firma</nota>');
    await writeFile(join(carpeta, 'ignorado.txt'), 'no es un documento firmado');
    const { datos } = await verificarLote.ejecutar({ carpeta }, contexto());
    const por = Object.fromEntries(datos.documentos.map((d) => [d.archivo, d.resultado]));
    expect(por).toEqual({
      'bueno.csig': 'correcto',
      'cambiado.pdf': 'modificado',
      'nota.xml': 'sin_firmas',
    });
  });

  it('informe_verificacion pide confirmación y nunca sobrescribe', async () => {
    const ruta = await guardarEn(
      'informe.csig',
      crearFirmaCms(texto, firmante.der, firmante.claves.privateKey, { rsa: true }),
    );
    const no = await informeVerificacion.ejecutar(
      { archivo: ruta, formato: 'pdf' },
      contexto({ confirmar: async () => false }),
    );
    expect(no.datos.creado).toBe(false);
    const si = contexto({ confirmar: async () => true });
    const primero = await informeVerificacion.ejecutar({ archivo: ruta, formato: 'pdf' }, si);
    const segundo = await informeVerificacion.ejecutar({ archivo: ruta, formato: 'texto' }, si);
    const tercero = await informeVerificacion.ejecutar({ archivo: ruta, formato: 'pdf' }, si);
    expect([primero.datos.archivo, segundo.datos.archivo, tercero.datos.archivo]).toEqual([
      'informe.verificacion.pdf',
      'informe.verificacion.txt',
      'informe.verificacion-2.pdf',
    ]);
    const txt = await readFile(join(base, 'docs', 'informe.verificacion.txt'), 'utf8');
    expect(txt).toMatch(/12345678Z/); // el informe local lleva los datos completos
    expect(primero.texto).not.toMatch(/12345678/);
    expect(
      (await readdir(join(base, 'docs'))).filter((n) => n.startsWith('informe.verificacion')),
    ).toHaveLength(3);
  });
});

describe('informe en PDF', () => {
  it('crea un PDF bien formado con tildes', () => {
    const pdf = Buffer.from(
      crearPdfTexto('Informe', ['Línea con eñe y acentos: áéíóú', 'x'.repeat(300)]),
    );
    const textoPdf = pdf.toString('latin1');
    expect(textoPdf.startsWith('%PDF-1.4')).toBe(true);
    const inicioTabla = Number(textoPdf.match(/startxref\n(\d+)/)?.[1]);
    expect(textoPdf.slice(inicioTabla, inicioTabla + 4)).toBe('xref');
    expect(textoPdf).toContain('(Línea con eñe y acentos: áéíóú)');
  });
});
