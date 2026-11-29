import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exportarCalendario } from '../../src/herramientas/avisos/calendario.js';
import { dnieGuiaMovil } from '../../src/herramientas/dnie/guia_movil.js';
import { crearCalendario, plegarLinea } from '../../src/nucleo/calendario.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

let base: string;
beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-calendario-'));
});
afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

describe('calendario (RFC 5545)', () => {
  it('pliega las líneas largas en 75 octetos sin partir caracteres', () => {
    const larga = `DESCRIPTION:${'áé, '.repeat(40)}`;
    const plegada = plegarLinea(larga);
    for (const linea of plegada.split('\r\n'))
      expect(Buffer.byteLength(linea, 'utf8')).toBeLessThanOrEqual(75);
    expect(plegada.replace(/\r\n /g, '')).toBe(larga);
  });

  it('un evento de día completo por caducidad, con alarmas y sin el identificador tal cual', () => {
    const ics = crearCalendario(
      [
        {
          id: 'HUELLA-SECRETA',
          certificado: 'El certificado de firma del DNIe',
          caduca: '2027-03-12T10:00:00.000Z',
        },
      ],
      [30, 90, 7],
      new Date('2026-11-29T12:00:00Z'),
    );
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270312\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270313\r\n');
    expect(ics).toContain('DTSTAMP:20261129T120000Z\r\n');
    expect(ics).toContain('SUMMARY:Caduca: el certificado de firma del DNIe\r\n');
    expect(ics.match(/TRIGGER:-P(\d+)D/g)).toEqual([
      'TRIGGER:-P90D',
      'TRIGGER:-P30D',
      'TRIGGER:-P7D',
    ]);
    expect(ics).not.toContain('HUELLA-SECRETA');
    expect(ics.replace(/\r\n /g, '')).toContain(
      'Renuévalo antes para no quedarte a mitad de un trámite\\; pregunta',
    );
  });

  it('la herramienta explica cuando no hay nada que exportar y respeta las carpetas permitidas', async () => {
    const c = contextoFalso({ confirmar: async () => true });
    c.configuracion.configuracion.carpetas_permitidas = [base];
    c.configuracion.ruta = join(base, 'config', 'configuracion.json');
    const r = await exportarCalendario.ejecutar({ carpeta: base }, c);
    expect(r.datos.creado).toBe(false);
    expect(r.texto).toMatch(/No hay caducidades futuras/);
    await expect(exportarCalendario.ejecutar({ carpeta: tmpdir() }, c)).rejects.toThrow(
      /fuera de las carpetas permitidas/,
    );
  });
});

describe('guía del DNIe y el móvil', () => {
  it('detecta DNIeRemote y no pide el CAN ni el PIN', async () => {
    const c = contextoFalso({
      programasRelacionados: async () => [
        { nombre: 'DNIeRemote', version: '1.0', editor: 'CNP-FNMT' },
      ],
    });
    const lector = await dnieGuiaMovil.ejecutar({ situacion: 'lector_ordenador' }, c);
    expect(lector.datos.dnie_remote_instalado).toBe(true);
    expect(lector.texto).toMatch(/ya está instalado/);
    expect(
      lector.datos.enlaces.some((e) => e.url.startsWith('https://www.dnielectronico.es/')),
    ).toBe(true);
    const firmar = await dnieGuiaMovil.ejecutar({ situacion: 'firmar_en_movil' }, c);
    expect(firmar.datos.dnie_remote_instalado).toBeNull();
    expect(firmar.texto).toMatch(/nunca los ve/);
  });
});
