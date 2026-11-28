import { createPrivateKey, sign, webcrypto } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ContentInfo, id_data, id_encryptedData } from '@peculiar/asn1-cms';
import {
  BasicOCSPResponse,
  type CertID,
  CertStatus,
  id_pkix_ocsp_basic,
  KeyHash,
  OCSPRequest,
  OCSPResponse,
  OCSPResponseStatus,
  ResponderID,
  ResponseBytes,
  ResponseData,
  RevokedInfo,
  SingleResponse,
} from '@peculiar/asn1-ocsp';
import {
  AuthenticatedSafe,
  CertBag,
  id_certBag,
  id_x509Certificate,
  PFX,
  SafeBag,
  SafeContents,
} from '@peculiar/asn1-pfx';
import { AsnConvert, OctetString } from '@peculiar/asn1-schema';
import { AlgorithmIdentifier } from '@peculiar/asn1-x509';
import * as x509 from '@peculiar/x509';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { eliminarCertificadoCaducado } from '../../src/herramientas/certificados/acciones.js';
import { semaforoCaducidad } from '../../src/herramientas/certificados/caducidades.js';
import { buscarCertificado, crearInventario } from '../../src/nucleo/inventario.js';
import { leerPkcs12 } from '../../src/nucleo/pkcs12.js';
import { consultarOcsp, crearPeticionOcsp } from '../../src/nucleo/revocacion.js';
import type { CertificadoAlmacen } from '../../src/plataforma/tipos.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

x509.cryptoProvider.set(webcrypto as unknown as Parameters<typeof x509.cryptoProvider.set>[0]);
const ALGORITMO = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;

interface Par {
  der: Uint8Array;
  claves: webcrypto.CryptoKeyPair;
  nombre: x509.Name;
}

async function crear(
  nombre: Record<string, string>,
  opciones: { emisor?: Par; ca?: boolean; hasta?: Date; ocsp?: string } = {},
): Promise<Par> {
  const claves = (await webcrypto.subtle.generateKey(ALGORITMO, true, [
    'sign',
    'verify',
  ])) as webcrypto.CryptoKeyPair;
  const nombreX = new x509.Name(Object.entries(nombre).map(([k, v]) => ({ [k]: [v] })));
  const extensiones: x509.Extension[] = [];
  if (opciones.ca) extensiones.push(new x509.BasicConstraintsExtension(true, undefined, true));
  if (opciones.ocsp)
    extensiones.push(new x509.AuthorityInfoAccessExtension({ ocsp: opciones.ocsp }));
  const certificado = await x509.X509CertificateGenerator.create({
    serialNumber: opciones.ca ? '0a' : '0b1c2d',
    subject: nombreX,
    issuer: opciones.emisor?.nombre ?? nombreX,
    notBefore: new Date('2025-01-01T00:00:00Z'),
    notAfter: opciones.hasta ?? new Date('2029-01-01T00:00:00Z'),
    signingAlgorithm: ALGORITMO,
    publicKey: claves.publicKey,
    signingKey: opciones.emisor?.claves.privateKey ?? claves.privateKey,
    extensions: extensiones,
  });
  return { der: new Uint8Array(certificado.rawData), claves, nombre: nombreX };
}

/** PKCS#12 con certificados sin cifrar y, opcionalmente, una parte cifrada (falsa). */
function crearPkcs12(certificados: Uint8Array[], conParteCifrada = false): Uint8Array {
  const bolsas = new SafeContents(
    certificados.map(
      (der) =>
        new SafeBag({
          bagId: id_certBag,
          bagValue: AsnConvert.serialize(
            new CertBag({
              certId: id_x509Certificate,
              certValue: AsnConvert.serialize(new OctetString(der)),
            }),
          ),
        }),
    ),
  );
  const partes = [
    new ContentInfo({
      contentType: id_data,
      content: AsnConvert.serialize(new OctetString(AsnConvert.serialize(bolsas))),
    }),
  ];
  if (conParteCifrada) {
    partes.push(
      new ContentInfo({
        contentType: id_encryptedData,
        content: AsnConvert.serialize(new OctetString(new Uint8Array([1, 2, 3]))),
      }),
    );
  }
  const seguro = new AuthenticatedSafe(partes);
  const pfx = new PFX({
    version: 3,
    authSafe: new ContentInfo({
      contentType: id_data,
      content: AsnConvert.serialize(new OctetString(AsnConvert.serialize(seguro))),
    }),
  });
  return new Uint8Array(AsnConvert.serialize(pfx));
}

let base: string;
let ca: Par;
let personal: Par;
let caducado: Par;
let tecnico: Par;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-certificados-'));
  ca = await crear({ CN: 'AC PRUEBAS', O: 'FNMT-RCM' }, { ca: true });
  personal = await crear(
    { CN: 'ESPAÑOL PRUEBA JUAN - 12345678Z', '2.5.4.42': 'JUAN', '2.5.4.4': 'ESPAÑOL PRUEBA' },
    { emisor: ca, ocsp: 'http://ocsp.prueba.invalid' },
  );
  caducado = await crear(
    { CN: 'ESPAÑOL PRUEBA JUAN - 12345678Z', '2.5.4.42': 'JUAN', '2.5.4.4': 'ESPAÑOL PRUEBA' },
    { emisor: ca, hasta: new Date('2026-01-01T00:00:00Z') },
  );
  tecnico = await crear({ CN: '88d10fc0-cb54-4682-96ac-e4ed88c123d5' });
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PKCS#12', () => {
  it('lee los certificados sin cifrar y cuenta las partes cifradas', () => {
    const r = leerPkcs12(crearPkcs12([personal.der], true));
    expect(r.valido).toBe(true);
    expect(r.certificados).toHaveLength(1);
    expect(Buffer.from(r.certificados[0] ?? []).equals(Buffer.from(personal.der))).toBe(true);
    expect(r.partes_cifradas).toBe(1);
  });

  it('no falla con archivos que no son PKCS#12', () => {
    expect(leerPkcs12(new Uint8Array([0x30, 0x03, 0x02, 0x01, 0x00])).valido).toBe(false);
  });
});

function contextoConAlmacen(almacen: CertificadoAlmacen[], carpetas: string[] = []) {
  const contexto = contextoFalso({ certificadosPersonales: async () => almacen });
  contexto.configuracion.configuracion.carpetas_permitidas = carpetas;
  return contexto;
}

describe('inventario', () => {
  it('junta almacén y archivos, y separa los certificados técnicos', async () => {
    const carpeta = join(base, 'copias');
    await rm(carpeta, { recursive: true, force: true });
    await import('node:fs/promises').then((fs) =>
      fs.mkdir(join(carpeta, 'sub'), { recursive: true }),
    );
    await writeFile(join(carpeta, 'sub', 'copia.pfx'), crearPkcs12([personal.der]));
    await writeFile(join(carpeta, 'viejo.P12'), crearPkcs12([caducado.der]));
    await writeFile(join(carpeta, 'protegido.pfx'), crearPkcs12([], true));
    await writeFile(join(carpeta, 'nota.txt'), 'no es un certificado');

    const contexto = contextoConAlmacen(
      [
        {
          der: personal.der,
          almacen: 'Windows · Personal (usuario)',
          tiene_clave_privada: true,
          en_tarjeta: false,
        },
        {
          der: tecnico.der,
          almacen: 'Windows · Personal (usuario)',
          tiene_clave_privada: true,
          en_tarjeta: false,
        },
        {
          der: ca.der,
          almacen: 'Windows · Personal (usuario)',
          tiene_clave_privada: true,
          en_tarjeta: false,
        },
      ],
      [carpeta],
    );
    const inventario = await crearInventario(contexto);
    expect(inventario.archivos).toHaveLength(3);
    // La autoridad no cuenta como certificado personal.
    expect(inventario.certificados).toHaveLength(3);
    const p = inventario.certificados.find(
      (c) => c.der.length === personal.der.length && c.ubicaciones.length === 2,
    );
    expect(p?.ubicaciones.map((u) => u.tipo).sort()).toEqual(['archivo', 'sistema']);
    expect(inventario.certificados.filter((c) => c.tecnico)).toHaveLength(1);
    expect(inventario.archivos.find((a) => a.ruta.endsWith('protegido.pfx'))?.partes_cifradas).toBe(
      1,
    );

    const encontrado = buscarCertificado(inventario, p?.id.slice(0, 10) ?? '');
    expect(encontrado.id).toBe(p?.id);
    expect(() => buscarCertificado(inventario, 'ZZZ')).toThrow(/no parece/);
    expect(() => buscarCertificado(inventario, '00000000')).toThrow(/No encuentro/);
  });
});

describe('caducidades', () => {
  it('da color según los plazos configurados', () => {
    expect(semaforoCaducidad(-1, [90, 30, 7])).toBe('rojo');
    expect(semaforoCaducidad(5, [90, 30, 7])).toBe('rojo');
    expect(semaforoCaducidad(45, [90, 30, 7])).toBe('ambar');
    expect(semaforoCaducidad(200, [90, 30, 7])).toBe('verde');
  });
});

describe('eliminar_certificado_caducado', () => {
  const almacen = (
    der: Uint8Array,
    extra: Partial<CertificadoAlmacen> = {},
  ): CertificadoAlmacen[] => [
    {
      der,
      almacen: 'Windows · Personal (usuario)',
      tiene_clave_privada: true,
      en_tarjeta: false,
      ...extra,
    },
  ];
  const idDe = async (der: Uint8Array) =>
    (await crearInventario(contextoConAlmacen(almacen(der)))).certificados[0]?.id ?? '';

  it('no quita certificados vigentes ni de tarjeta', async () => {
    await expect(
      eliminarCertificadoCaducado.ejecutar(
        { certificado: await idDe(personal.der) },
        contextoConAlmacen(almacen(personal.der)),
      ),
    ).rejects.toThrow(/no ha caducado/);
    await expect(
      eliminarCertificadoCaducado.ejecutar(
        { certificado: await idDe(caducado.der) },
        contextoConAlmacen(almacen(caducado.der, { en_tarjeta: true })),
      ),
    ).rejects.toThrow(/tarjeta/);
  });

  it('solo quita si la persona confirma en la ventana del sistema', async () => {
    const id = await idDe(caducado.der);
    const eliminar = vi.fn(async () => true);

    const sinConfirmar = contextoConAlmacen(almacen(caducado.der));
    sinConfirmar.plataforma.eliminarCertificadoPersonal = eliminar;
    sinConfirmar.plataforma.confirmar = async () => false;
    const r1 = await eliminarCertificadoCaducado.ejecutar({ certificado: id }, sinConfirmar);
    expect(r1.datos.eliminado).toBe(false);
    expect(eliminar).not.toHaveBeenCalled();

    const confirmado = contextoConAlmacen(almacen(caducado.der));
    confirmado.plataforma.eliminarCertificadoPersonal = eliminar;
    let mensaje = '';
    confirmado.plataforma.confirmar = async (_t, m) => {
      mensaje = m;
      return true;
    };
    const r2 = await eliminarCertificadoCaducado.ejecutar({ certificado: id }, confirmado);
    expect(r2.datos.eliminado).toBe(true);
    expect(eliminar).toHaveBeenCalledTimes(1);
    // La ventana es local: muestra el nombre completo para que la persona sepa qué borra.
    expect(mensaje).toContain('ESPAÑOL PRUEBA JUAN');
    // Lo que vuelve al chat va enmascarado.
    expect(r2.texto).not.toContain('PRUEBA');
  });
});

describe('OCSP', () => {
  async function respuestaFirmada(estado: CertStatus, manipular = false): Promise<Uint8Array> {
    const peticion = AsnConvert.parse(crearPeticionOcsp(personal.der, ca.der), OCSPRequest);
    const idCert = peticion.tbsRequest.requestList[0]?.reqCert as CertID;
    const datos = new ResponseData({
      responderID: new ResponderID({ byKey: new KeyHash(new Uint8Array(20)) }),
      producedAt: new Date(),
      responses: [
        new SingleResponse({
          certID: idCert,
          certStatus: estado,
          thisUpdate: new Date(Date.now() - 60_000),
        }),
      ],
    });
    const firmado = Buffer.from(AsnConvert.serialize(datos));
    const pkcs8 = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', ca.claves.privateKey));
    const firma = sign(
      'sha256',
      firmado,
      createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' }),
    );
    if (manipular)
      datos.responses[0] = new SingleResponse({
        certID: idCert,
        certStatus: new CertStatus({ good: null }),
        thisUpdate: new Date(),
      });
    const basica = new BasicOCSPResponse({
      tbsResponseData: datos,
      signatureAlgorithm: new AlgorithmIdentifier({ algorithm: '1.2.840.10045.4.3.2' }),
      signature: new Uint8Array(firma).buffer,
    });
    return new Uint8Array(
      AsnConvert.serialize(
        new OCSPResponse({
          responseStatus: OCSPResponseStatus.successful,
          responseBytes: new ResponseBytes({
            responseType: id_pkix_ocsp_basic,
            response: new OctetString(AsnConvert.serialize(basica)),
          }),
        }),
      ),
    );
  }

  function servirRespuesta(bytes: Uint8Array) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(Buffer.from(bytes), { status: 200 })),
    );
  }

  it('acepta una respuesta firmada por el emisor', async () => {
    servirRespuesta(await respuestaFirmada(new CertStatus({ good: null })));
    const r = await consultarOcsp(personal.der, ca.der, 'http://ocsp.prueba.invalid');
    expect(r.estado).toBe('vigente');
    expect(r.firma_verificada).toBe(true);
  });

  it('informa de un certificado revocado', async () => {
    servirRespuesta(
      await respuestaFirmada(
        new CertStatus({
          revoked: new RevokedInfo({ revocationTime: new Date('2026-06-01T00:00:00Z') }),
        }),
      ),
    );
    const r = await consultarOcsp(personal.der, ca.der, 'http://ocsp.prueba.invalid');
    expect(r.estado).toBe('revocado');
    expect(r.revocado_el).toBe('2026-06-01T00:00:00.000Z');
  });

  it('no se fía de una respuesta manipulada', async () => {
    servirRespuesta(
      await respuestaFirmada(
        new CertStatus({ revoked: new RevokedInfo({ revocationTime: new Date() }) }),
        true,
      ),
    );
    const r = await consultarOcsp(personal.der, ca.der, 'http://ocsp.prueba.invalid');
    expect(r.estado).toBe('desconocido');
    expect(r.firma_verificada).toBe(false);
  });
});
