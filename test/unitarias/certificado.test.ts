import { KeyUsageFlags } from '@peculiar/x509';
import { describe, expect, it } from 'vitest';
import {
  diasRestantes,
  estadoValidez,
  leerCertificado,
  leerQcStatements,
  vistaCertificado,
} from '../../src/nucleo/certificado.js';
import { oidATexto } from '../../src/nucleo/der.js';
import {
  codificarOid,
  codificarQcStatements,
  crearCertificado,
} from '../ayudantes/certificados.js';

const EMISOR_FNMT = { CN: 'AC PRUEBAS USUARIOS', O: 'FNMT-RCM', C: 'ES' };
const EMISOR_DNIE = { CN: 'AC DNIE 999', O: 'DIRECCION GENERAL DE LA POLICIA', C: 'ES' };

describe('der', () => {
  it('decodifica OID', () => {
    const oid = '0.4.0.194112.1.2';
    expect(oidATexto(codificarOid(oid).subarray(2))).toBe(oid);
    expect(oidATexto(codificarOid('2.16.724.1.3.5.2.1').subarray(2))).toBe('2.16.724.1.3.5.2.1');
  });

  it('lee QcStatements con tipo', () => {
    const qc = leerQcStatements(
      codificarQcStatements(['0.4.0.1862.1.1', '0.4.0.1862.1.6'], ['0.4.0.1862.1.6.2']),
    );
    expect(qc.declaraciones).toEqual(['0.4.0.1862.1.1', '0.4.0.1862.1.6']);
    expect(qc.tipos).toEqual(['0.4.0.1862.1.6.2']);
  });
});

describe('leerCertificado', () => {
  it('reconoce un certificado de ciudadano de la FNMT', async () => {
    const der = await crearCertificado({
      titular: {
        CN: 'ESPAÑOL PRUEBA JUAN - 12345678Z',
        '2.5.4.42': 'JUAN',
        '2.5.4.4': 'ESPAÑOL PRUEBA',
        '2.5.4.5': 'IDCES-12345678Z',
        C: 'ES',
      },
      emisor: EMISOR_FNMT,
      politicas: ['0.4.0.194112.1.0'],
      usos: KeyUsageFlags.digitalSignature | KeyUsageFlags.nonRepudiation,
      qc: { declaraciones: ['0.4.0.1862.1.1'] },
      ocsp: ['http://ocsp.prueba.invalid'],
      crl: ['http://crl.prueba.invalid/lista.crl'],
    });
    const info = leerCertificado(der);
    expect(info.tipo).toBe('ciudadano');
    expect(info.tipo_segun).toBe('politica');
    expect(info.origen).toBe('fnmt');
    expect(info.cualificado).toBe(true);
    expect(info.titular.documento).toBe('IDCES-12345678Z');
    expect(info.urls_ocsp).toEqual(['http://ocsp.prueba.invalid']);
    expect(info.urls_crl).toEqual(['http://crl.prueba.invalid/lista.crl']);
    expect(info.huella_sha256).toMatch(/^[0-9A-F]{64}$/);

    const vista = vistaCertificado(info, false);
    expect(vista.titular.documento).toBe('IDCES-***4567**');
    expect(vista.titular.nombre_comun).toBe('E. P. JUAN - ***4567**');
    expect(vista.titular.apellidos).toBe('E. P.');
    expect(vista.numero_serie).not.toBe(info.numero_serie);
    expect(vistaCertificado(info, true)).toBe(info);
  });

  it('distingue los dos certificados del DNIe', async () => {
    const titular = {
      CN: 'ESPAÑOL PRUEBA, JUAN (FIRMA)',
      '2.5.4.42': 'JUAN',
      '2.5.4.4': 'ESPAÑOL PRUEBA',
      '2.5.4.5': '12345678Z',
      C: 'ES',
    };
    const firma = leerCertificado(
      await crearCertificado({
        titular,
        emisor: EMISOR_DNIE,
        usos: KeyUsageFlags.nonRepudiation,
      }),
    );
    const autenticacion = leerCertificado(
      await crearCertificado({
        titular: { ...titular, CN: 'ESPAÑOL PRUEBA, JUAN (AUTENTICACIÓN)' },
        emisor: EMISOR_DNIE,
        usos: KeyUsageFlags.digitalSignature,
      }),
    );
    expect(firma.origen).toBe('dnie');
    expect(firma.uso_dnie).toBe('firma');
    expect(autenticacion.uso_dnie).toBe('autenticacion');
    expect(firma.tipo).toBe('ciudadano');
  });

  it('reproduce el formato real del DNIe: políticas y un solo apellido en su campo', async () => {
    const titular = {
      CN: 'ESPAÑOL PRUEBA, JUAN (FIRMA)',
      '2.5.4.42': 'JUAN',
      '2.5.4.4': 'ESPAÑOL',
      '2.5.4.5': '12345678Z',
      C: 'ES',
    };
    const emisor = { C: 'ES', O: 'DIRECCION GENERAL DE LA POLICIA', OU: 'DNIE', CN: 'AC DNIE 999' };
    // La política manda sobre el uso de la clave.
    const firma = leerCertificado(
      await crearCertificado({
        titular,
        emisor,
        usos: KeyUsageFlags.digitalSignature,
        politicas: ['2.16.724.1.2.2.2.3'],
      }),
    );
    expect(firma.uso_dnie).toBe('firma');
    expect(firma.tipo).toBe('ciudadano');
    expect(firma.tipo_segun).toBe('politica');
    const vista = vistaCertificado(firma, false);
    expect(vista.titular.nombre_comun).toBe('E. P., JUAN (FIRMA)');
    expect(vista.titular.documento).toBe('***4567**');
    expect(JSON.stringify(vista.titular)).not.toMatch(/PRUEBA|12345678/);
  });

  it('reconoce representantes, sellos y autoridades', async () => {
    const representante = leerCertificado(
      await crearCertificado({
        titular: {
          CN: '12345678Z JUAN ESPAÑOL (R: B00000000)',
          '2.5.4.42': 'JUAN',
          '2.5.4.4': 'ESPAÑOL',
          '2.5.4.97': 'VATES-B00000000',
          O: 'EMPRESA DE PRUEBA SL',
        },
        emisor: { CN: 'AC REPRESENTACIÓN DE PRUEBA', O: 'FNMT-RCM' },
      }),
    );
    expect(representante.tipo).toBe('representante');

    const sello = leerCertificado(
      await crearCertificado({
        titular: { CN: 'SELLO DE PRUEBA', O: 'ORGANISMO DE PRUEBA' },
        qc: { declaraciones: ['0.4.0.1862.1.1', '0.4.0.1862.1.6'], tipos: ['0.4.0.1862.1.6.2'] },
      }),
    );
    expect(sello.tipo).toBe('sello');

    const autoridad = leerCertificado(
      await crearCertificado({ titular: { CN: 'AC RAIZ DE PRUEBA' }, autoridad: true }),
    );
    expect(autoridad.tipo).toBe('autoridad');
    expect(autoridad.autofirmado).toBe(true);
  });

  it('calcula días restantes y validez', () => {
    const ahora = new Date('2026-01-01T00:00:00Z');
    const info = { valido_desde: '2025-01-01T00:00:00Z', valido_hasta: '2026-01-31T00:00:00Z' };
    expect(diasRestantes(info, ahora)).toBe(30);
    expect(estadoValidez(info, ahora)).toBe('vigente');
    expect(estadoValidez(info, new Date('2026-02-01T00:00:00Z'))).toBe('caducado');
    expect(estadoValidez(info, new Date('2024-01-01T00:00:00Z'))).toBe('aun_no_valido');
  });
});
