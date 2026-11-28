import { describe, expect, it } from 'vitest';
import {
  enmascararCorreo,
  enmascararDocumento,
  enmascararNombreCompleto,
  enmascararNombreComun,
  enmascararNumeroSerie,
  enmascararTexto,
} from '../../src/nucleo/enmascarar.js';

describe('enmascarar', () => {
  it('enmascara un DNI al estilo de la AEPD', () => {
    expect(enmascararDocumento('12345678Z')).toBe('***4567**');
  });

  it('enmascara un NIE', () => {
    expect(enmascararDocumento('X1234567L')).toBe('****4567*');
  });

  it('respeta los prefijos como IDCES-', () => {
    expect(enmascararDocumento('IDCES-12345678Z')).toBe('IDCES-***4567**');
  });

  it('deja ver solo el final de identificadores desconocidos', () => {
    expect(enmascararDocumento('PASAPORTE99')).toBe('********E99');
  });

  it('enmascara los DNI dentro de un texto', () => {
    expect(enmascararTexto('ESPAÑOL ESPAÑOL JUAN - 12345678Z')).toBe(
      'ESPAÑOL ESPAÑOL JUAN - ***4567**',
    );
  });

  it('pasa los apellidos a iniciales', () => {
    expect(enmascararNombreCompleto('JUAN', 'ESPAÑOL PRUEBA')).toBe('JUAN E. P.');
  });

  it('enmascara el nombre común con apellidos y DNI', () => {
    expect(enmascararNombreComun('ESPAÑOL PRUEBA JUAN - 12345678Z', 'ESPAÑOL PRUEBA')).toBe(
      'E. P. JUAN - ***4567**',
    );
    expect(enmascararNombreComun('ESPAÑOL PRUEBA, JUAN (FIRMA)', 'ESPAÑOL PRUEBA')).toBe(
      'E. P., JUAN (FIRMA)',
    );
  });

  it('enmascara correos y números de serie', () => {
    expect(enmascararCorreo('persona@ejemplo.es')).toBe('p***@ejemplo.es');
    expect(enmascararNumeroSerie('0123456789ABCDEF')).toBe('…ABCDEF');
  });
});
