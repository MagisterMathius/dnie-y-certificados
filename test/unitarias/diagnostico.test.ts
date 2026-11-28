import { describe, expect, it } from 'vitest';
import { reconocerDnie } from '../../src/datos/dnie.js';
import { comprobarDriversDnie } from '../../src/herramientas/diagnostico/estado_drivers_dnie.js';
import { comprobarLector } from '../../src/herramientas/diagnostico/estado_lector.js';
import { cruzarAutoridades } from '../../src/herramientas/diagnostico/estado_raices.js';
import { leerModulosPkcs11, leerPreferencia } from '../../src/nucleo/firefox.js';
import { versionMasAlta } from '../../src/nucleo/red.js';
import { compararVersiones } from '../../src/nucleo/version.js';
import {
  estadoTarjetaDesdeBanderas,
  interpretarLectores,
  normalizarVersion,
  servidorDeW32Time,
} from '../../src/plataforma/windows/index.js';
import {
  literal,
  scriptAbrirGestor,
  scriptConfirmar,
  scriptEliminarCertificado,
} from '../../src/plataforma/windows/scripts.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

describe('versiones', () => {
  it('compara y normaliza', () => {
    expect(compararVersiones('1.9.2', '1.9')).toBeGreaterThan(0);
    expect(compararVersiones('1.9', '1.9.0')).toBe(0);
    expect(compararVersiones('1.8.3', '1.9')).toBeLessThan(0);
    expect(normalizarVersion('1.9.0.0')).toBe('1.9');
    expect(normalizarVersion('1.9.2')).toBe('1.9.2');
    expect(normalizarVersion('')).toBeNull();
  });

  it('elige la etiqueta más alta sin versiones de prueba', () => {
    expect(versionMasAlta(['v1.9.2', 'v1.9.1', 'v1.9', 'v1.9_RC', 'v1.8.3', 'v1.10_beta'])).toBe(
      '1.9.2',
    );
    expect(versionMasAlta([])).toBeNull();
  });
});

describe('Windows', () => {
  it('interpreta el estado de WinSCard', () => {
    expect(estadoTarjetaDesdeBanderas(0x10)).toBe('vacio');
    expect(estadoTarjetaDesdeBanderas(0x22)).toBe('presente');
    expect(estadoTarjetaDesdeBanderas(0x220)).toBe('no_responde');
    const sinServicio = interpretarLectores({
      servicio: 'parado',
      codigo: 0x8010001d | 0,
      lectores: null,
    });
    expect(sinServicio.problema).toMatch(/servicio/);
    const sinLectores = interpretarLectores({
      servicio: 'en_marcha',
      codigo: 0x8010002e | 0,
      lectores: null,
    });
    expect(sinLectores.problema).toBeUndefined();
  });

  it('extrae el servidor de hora de W32Time', () => {
    expect(servidorDeW32Time('time.windows.com,0x9')).toBe('time.windows.com');
    expect(servidorDeW32Time('hora.ejemplo,0x1 otro.ejemplo,0x1')).toBe('hora.ejemplo');
    expect(servidorDeW32Time('')).toBeNull();
  });
});

describe('scripts de Windows', () => {
  it('quitar un certificado solo toca ese certificado del almacén personal', () => {
    const huella = 'AB'.repeat(20);
    const script = scriptEliminarCertificado(huella);
    expect(script).toContain("X509Store('My', 'CurrentUser')");
    expect(script).toContain(`$_.Thumbprint -eq '${huella}'`);
    expect(script).not.toContain('${');
    expect(script).not.toMatch(/Remove-Item|Cert:/);
    expect(() => scriptEliminarCertificado("A' ; Remove-Item C:\\ ; '")).toThrow();
  });

  it('abre certmgr.msc de la carpeta del sistema', () => {
    expect(scriptAbrirGestor('sistema')).toBe(
      "Start-Process -FilePath (Join-Path (Join-Path $env:SystemRoot 'System32') 'certmgr.msc')",
    );
  });

  it('escapa las comillas en los textos de la ventana de confirmación', () => {
    expect(literal("D'Artagnan")).toBe("'D''Artagnan'");
    expect(scriptConfirmar('Título', "Texto con ' comilla")).toContain("'Texto con '' comilla'");
  });
});

describe('DNIe por ATR', () => {
  it('reconoce el ATR de un DNIe activado y uno finalizado', () => {
    // ATR sintéticos que siguen el patrón y la máscara de OpenSC (no son de tarjetas reales).
    expect(reconocerDnie('3B7F960000006A444E4965100101550421039000')).toBe('operativo');
    expect(reconocerDnie('3B:7F:96:00:00:00:6A:44:4E:49:65:10:01:01:55:04:21:0F:65:81')).toBe(
      'inutilizable',
    );
    expect(reconocerDnie('3B7F960000006A444E4966100101550421039000')).toBeNull();
    expect(reconocerDnie('3B8F8001804F0CA000000306030001000000006A')).toBeNull();
    expect(reconocerDnie(undefined)).toBeNull();
  });
});

describe('comprobaciones', () => {
  it('lector: avisa si no hay tarjeta y reconoce un DNIe', async () => {
    const vacio = await comprobarLector(contextoFalso());
    expect(vacio.comprobacion.estado).toBe('ambar');
    expect(vacio.comprobacion.problemas).toEqual(['lector_sin_tarjeta']);

    const conDnie = await comprobarLector(
      contextoFalso({
        lectores: async () => ({
          servicio: 'en_marcha',
          lectores: [
            {
              nombre: 'Lector',
              tarjeta: 'presente',
              en_uso_exclusivo: false,
              atr: '3B7F960000006A444E4965100101550421039000',
            },
          ],
        }),
      }),
    );
    expect(conDnie.comprobacion.estado).toBe('verde');
    expect(conDnie.datos.hay_dnie).toBe(true);
  });

  it('drivers: detecta controladores sin archivo y propagación parada', async () => {
    const resultado = await comprobarDriversDnie(
      contextoFalso({
        driversDnie: async () => ({
          programas: [{ nombre: 'Instalable DNIe' }],
          controladores: [{ nombre: 'DNIeCM', existe: false }],
          propagacion_certificados: 'parado',
        }),
      }),
    );
    expect(resultado.comprobacion.estado).toBe('rojo');
    expect(resultado.comprobacion.problemas).toEqual([
      'drivers_dnie_incompletos',
      'propagacion_parada',
    ]);
  });

  it('raíces: cruza por huella SHA-1 y SHA-256', () => {
    const autoridades = cruzarAutoridades([
      {
        almacen: 'Raíz (equipo)',
        sujeto: 'x',
        sha1: 'EC503507B215C4956219E2A89A5B42992C4C2C20',
        sha256: '0',
      },
      {
        almacen: 'Raíz (usuario)',
        sujeto: 'y',
        sha1: '0',
        sha256: 'C5C380EB9240FB36A16E15F5D6BAD0BF611F6D03F0EF24229919E7D2D8126C11',
      },
    ]);
    const instaladas = autoridades.filter((a) => a.instalada).map((a) => a.id);
    expect(instaladas).toEqual(['fnmt_raiz', 'dnie_raiz_2']);
  });
});

describe('Firefox', () => {
  it('lee módulos PKCS#11 y preferencias', () => {
    const modulos = leerModulosPkcs11(
      'library=\nname=NSS Internal PKCS #11 Module\n\nlibrary=C:\\Windows\\System32\\DNIe_P11.dll\nname=DNIe\n',
    );
    expect(modulos).toEqual([
      { nombre: 'DNIe', biblioteca: 'C:\\Windows\\System32\\DNIe_P11.dll' },
    ]);
    expect(
      leerPreferencia(
        'user_pref("security.enterprise_roots.enabled", false);\nuser_pref("security.enterprise_roots.enabled", true);',
        'security.enterprise_roots.enabled',
      ),
    ).toBe(true);
    expect(leerPreferencia('', 'security.enterprise_roots.enabled')).toBeNull();
  });
});
