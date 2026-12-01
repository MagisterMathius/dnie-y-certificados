import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { reconocerDnie } from '../../src/datos/dnie.js';
import { argumentosFirmaCades, ejecutarAutofirmaConVentanas } from '../../src/nucleo/autofirma.js';
import { crearPlataforma } from '../../src/plataforma/index.js';
import {
  jarDeAutofirma,
  lineaComandosMacos,
  ubicacionAutofirmaMacos,
} from '../../src/plataforma/macos/index.js';
import {
  aRaiz,
  argumentosDePlist,
  argumentosDeServicio,
  calendarioDePlist,
  certificadosPem,
  esAyudaDeAutofirma,
  fechaSystemd,
  leerFindCertificate,
  leerFindIdentity,
  leerIdsCertificadosPkcs11,
  leerLectoresOpensc,
  leerPropiedades,
  leerVersionJava,
  plistLaunchd,
  proximaEjecucion,
  textoAppleScript,
  textoPango,
  unidadesSystemd,
} from '../../src/plataforma/unix/interpretar.js';
import { crearCertificado } from '../ayudantes/certificados.js';

/**
 * Salidas simuladas construidas con los formatos exactos del código de Apple
 * (SecurityTool) y de OpenSC (opensc-tool.c, pkcs11-tool.c). Datos inventados.
 */

let uno: Uint8Array;
let dos: Uint8Array;

function pem(der: Uint8Array): string {
  const base64 = Buffer.from(der).toString('base64');
  const lineas = base64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN CERTIFICATE-----\n${lineas.join('\n')}\n-----END CERTIFICATE-----\n`;
}

function sha(algoritmo: string, der: Uint8Array): string {
  return createHash(algoritmo).update(der).digest('hex').toUpperCase();
}

beforeAll(async () => {
  uno = await crearCertificado({ titular: { CN: 'PRUEBA UNO' } });
  dos = await crearCertificado({ titular: { CN: 'PRUEBA DOS' } });
});

describe('security de macOS', () => {
  it('lee «find-certificate -a -Z -p»', () => {
    const salida = [uno, dos]
      .map(
        (der) =>
          `SHA-256 hash: ${sha('sha256', der)}\nSHA-1 hash: ${sha('sha1', der)}\n${pem(der)}`,
      )
      .join('');
    const leidos = leerFindCertificate(salida);
    expect(leidos.map((c) => c.sha1)).toEqual([sha('sha1', uno), sha('sha1', dos)]);
    expect(leidos[0]?.der).toEqual(uno);
    expect(certificadosPem(salida)).toHaveLength(2);
  });

  it('lee «find-identity», también las caducadas', () => {
    const salida = [
      '',
      'Policy: X.509 Basic',
      '  Matching identities',
      `  1) ${sha('sha1', uno)} "E. P., JUAN"`,
      `  2) ${sha('sha1', dos)} "Otra" (CSSMERR_TP_CERT_EXPIRED)`,
      '     2 identities found',
      '',
      '  Valid identities only',
      `  1) ${sha('sha1', uno)} "E. P., JUAN"`,
      '     1 valid identities found',
    ].join('\n');
    expect([...leerFindIdentity(salida)].sort()).toEqual(
      [sha('sha1', uno), sha('sha1', dos)].sort(),
    );
  });
});

describe('OpenSC', () => {
  it('lee los lectores y el ATR de «opensc-tool -v --list-readers»', () => {
    const fila = (n: number, tarjeta: string, extra: string, nombre: string) =>
      `${String(n).padEnd(5)}${tarjeta.padEnd(6)}${extra.padEnd(10)}${nombre}`;
    const salida = [
      '# Detected readers (pcsc)',
      'Nr.  Card  Features  Name',
      fila(0, 'Yes', '', 'Lector de prueba 00 00'),
      '     3b:7f:96:00:00:00:6a:44:4e:49:65:10:01:01:55:04:21:03:90:00 DNIe [IN USE]',
      fila(1, 'No', 'PIN pad', 'Lector con teclado 01 00'),
    ].join('\n');
    const lectores = leerLectoresOpensc(salida);
    expect(lectores).toHaveLength(2);
    expect(lectores[0]).toMatchObject({ nombre: 'Lector de prueba 00 00', tarjeta: 'presente' });
    expect(reconocerDnie(lectores[0]?.atr)).toBe('operativo');
    expect(lectores[1]).toMatchObject({ nombre: 'Lector con teclado 01 00', tarjeta: 'vacio' });
    expect(lectores[1]?.atr).toBeUndefined();
  });

  it('saca los ID de los certificados de «pkcs11-tool --list-objects --type cert»', () => {
    const salida = [
      'Certificate Object; type = X.509 cert',
      '  label:      CertAutenticacion',
      '  subject:    DN: CN=PRUEBA',
      '  ID:         41:42:43:44:45:46:47:48',
      '  uri:        pkcs11:model=x;id=%41%42;type=cert',
      'Public Key Object; RSA 2048 bits',
      '  ID:         99:99:99:99:99',
      'Certificate Object; type = X.509 cert',
      '  label:      CertFirmaDigital',
      '  ID:         69 (0x45)',
    ].join('\n');
    expect(leerIdsCertificadosPkcs11(salida)).toEqual(['4142434445464748', '45']);
  });
});

describe('utilidades comunes', () => {
  it('calcula huellas y sujeto de una raíz', () => {
    const raiz = aRaiz(uno, 'Raíces del sistema');
    expect(raiz?.sha1).toBe(sha('sha1', uno));
    expect(raiz?.sha256).toHaveLength(64);
    expect(raiz?.sujeto).toContain('PRUEBA UNO');
    expect(aRaiz(new Uint8Array([1, 2]), 'x')).toBeNull();
  });

  it('lee la versión de Java', () => {
    expect(
      leerVersionJava(
        'openjdk version "17.0.9" 2023-10-17\nOpenJDK Runtime Environment (build 17.0.9+9)\nOpenJDK 64-Bit Server VM',
      ),
    ).toEqual({ version: '17.0.9', proveedor: 'OpenJDK' });
    expect(
      leerVersionJava(
        'openjdk version "21.0.6" 2025-01-21 LTS\nOpenJDK Runtime Environment Temurin-21.0.6+7',
      ),
    ).toEqual({ version: '21.0.6', proveedor: 'Temurin' });
  });

  it('escapa los textos de AppleScript y de zenity', () => {
    expect(textoAppleScript('Dice "sí" \\ fin')).toBe('"Dice \\"sí\\" \\\\ fin"');
    expect(textoPango('a < b & c > d')).toBe('a &lt; b &amp; c &gt; d');
  });
});

describe('tareas programadas de macOS y Linux', () => {
  const argumentos = [
    '/usr/local/bin/node',
    '/Users/prueba/Mis cosas & más/index.js',
    'avisos',
    'comprobar',
  ];

  it('genera el agente de launchd (lunes = 1) y lo vuelve a leer', () => {
    const plist = plistLaunchd('dnie-y-certificados.avisos', argumentos, 'lunes', '10:00');
    expect(plist).toContain('<key>Weekday</key>\n    <integer>1</integer>');
    expect(plist).toContain('&amp; más');
    expect(argumentosDePlist(plist)).toEqual(argumentos);
    expect(calendarioDePlist(plist)).toEqual({ dia: 1, hora: 10, minuto: 0 });
    expect(calendarioDePlist(plistLaunchd('x', argumentos, 'domingo', '09:30'))).toEqual({
      dia: 0,
      hora: 9,
      minuto: 30,
    });
    expect(() => plistLaunchd('x', argumentos, 'lunes', '25:00')).toThrow(/Hora no válida/);
  });

  it('calcula la próxima revisión', () => {
    const sabado = new Date(2026, 10, 28, 12, 0);
    expect(proximaEjecucion(1, 10, 0, sabado)).toEqual(new Date(2026, 10, 30, 10, 0));
    const lunesTemprano = new Date(2026, 10, 30, 9, 0);
    expect(proximaEjecucion(1, 10, 0, lunesTemprano)).toEqual(new Date(2026, 10, 30, 10, 0));
    const lunesTarde = new Date(2026, 10, 30, 11, 0);
    expect(proximaEjecucion(1, 10, 0, lunesTarde)).toEqual(new Date(2026, 11, 7, 10, 0));
  });

  it('genera las unidades de systemd y vuelve a leer la orden', () => {
    const { servicio, temporizador } = unidadesSystemd(argumentos, 'miercoles', '09:30');
    expect(temporizador).toContain('OnCalendar=Wed *-*-* 09:30:00');
    expect(temporizador).toContain('Persistent=true');
    expect(temporizador).toContain('WantedBy=timers.target');
    expect(servicio).toContain('Type=oneshot');
    expect(servicio).toContain(
      'ExecStart=/usr/local/bin/node "/Users/prueba/Mis cosas & más/index.js" avisos comprobar',
    );
    expect(argumentosDeServicio(servicio)).toEqual(argumentos);
  });

  it('lee las propiedades y fechas de systemctl show', () => {
    const p = leerPropiedades(
      'ActiveState=active\nNextElapseUSecRealtime=Mon 2026-11-30 10:00:00 CET\nLastTriggerUSec=n/a\n',
    );
    expect(p.ActiveState).toBe('active');
    expect(fechaSystemd(p.NextElapseUSecRealtime)).toBe(
      new Date(2026, 10, 30, 10, 0, 0).toISOString(),
    );
    expect(fechaSystemd(p.LastTriggerUSec)).toBeNull();
  });
});

describe('AutoFirma en macOS', () => {
  let carpeta: string;

  /**
   * Crea una Autofirma.app simulada con la estructura del instalador oficial
   * (Info.plist del lanzador, Java en Contents/Resources/Home y los JAR en Contents/Resources/JAR).
   */
  async function app(nombre: string, archivos: { java: boolean; jars: string[] }) {
    const raiz = join(carpeta, nombre);
    const recursos = join(raiz, 'Contents', 'Resources');
    await mkdir(join(recursos, 'Home', 'bin'), { recursive: true });
    await mkdir(join(recursos, 'JAR'), { recursive: true });
    await writeFile(
      join(raiz, 'Contents', 'Info.plist'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n' +
        '\t<key>CFBundleIdentifier</key>\n\t<string>es.gob.afirma.simpleafirma.osx</string>\n' +
        '\t<key>CFBundleShortVersionString</key>\n\t<string>1.9</string>\n</dict>\n</plist>\n',
    );
    if (archivos.java) await writeFile(join(recursos, 'Home', 'bin', 'java'), '');
    for (const jar of [...archivos.jars, 'libJavaHelpHook.jnilib', 'icon.icns'])
      await writeFile(join(recursos, 'JAR', jar), '');
    return raiz;
  }

  beforeAll(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'dnie-macos-'));
  });

  afterAll(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  it('elige el JAR de AutoFirma y no el del configurador, sin distinguir mayúsculas', () => {
    expect(jarDeAutofirma(['autofirmaConfigurador.jar', 'autofirma.jar', 'icon.icns'])).toBe(
      'autofirma.jar',
    );
    // Nombre del manual oficial del instalador de macOS.
    expect(jarDeAutofirma(['AutoFirmaConfigurador.jar', 'AutoFirma.jar'])).toBe('AutoFirma.jar');
    expect(jarDeAutofirma(['autofirmaConfigurador.jar', 'libJavaHelpHook.jnilib'])).toBeNull();
  });

  it('arranca el Java del paquete con las opciones del lanzador oficial y «-jar»', () => {
    const raiz = join('Applications', 'Autofirma.app');
    const jar = join(raiz, 'Contents', 'Resources', 'JAR');
    expect(lineaComandosMacos(raiz, 'autofirma.jar')).toEqual({
      programa: join(raiz, 'Contents', 'Resources', 'Home', 'bin', 'java'),
      argumentos: [
        '-Xms1024M',
        '-Xmx2048M',
        '-Djdk.tls.maxHandshakeMessageSize=65536',
        '--add-exports',
        'java.desktop/com.apple.eawt=ALL-UNNAMED',
        '-Dcom.apple.macos.useScreenMenuBar=true',
        '-Xdock:name=Autofirma',
        `-Xdock:icon=${join(jar, 'icon.icns')}`,
        `-Djava.library.path=${jar}`,
        '-jar',
        join(jar, 'autofirma.jar'),
      ],
    });
  });

  it('encuentra la línea de órdenes dentro de Autofirma.app', async () => {
    const raiz = await app('Autofirma.app', {
      java: true,
      jars: ['autofirma.jar', 'autofirmaConfigurador.jar'],
    });
    const ubicacion = await ubicacionAutofirmaMacos(raiz);
    expect(ubicacion).toEqual({
      carpeta: raiz,
      linea_comandos: lineaComandosMacos(raiz, 'autofirma.jar'),
      version: '1.9',
      java_incluido: join(raiz, 'Contents', 'Resources', 'Home'),
      certificado_raiz_local: null,
    });
  });

  it('acepta el nombre antiguo «AutoFirma.jar»', async () => {
    // Otro nombre de carpeta: Windows y macOS no distinguen «AutoFirma.app» de «Autofirma.app».
    const raiz = await app('Antigua.app', { java: true, jars: ['AutoFirma.jar'] });
    const ubicacion = await ubicacionAutofirmaMacos(raiz);
    expect(ubicacion.linea_comandos?.argumentos.at(-1)).toBe(
      join(raiz, 'Contents', 'Resources', 'JAR', 'AutoFirma.jar'),
    );
  });

  it('sin el Java del paquete o sin el JAR no hay línea de órdenes', async () => {
    const sinJava = await app('SinJava.app', { java: false, jars: ['autofirma.jar'] });
    expect((await ubicacionAutofirmaMacos(sinJava)).linea_comandos).toBeNull();
    const sinJar = await app('SinJar.app', { java: true, jars: ['autofirmaConfigurador.jar'] });
    expect((await ubicacionAutofirmaMacos(sinJar)).linea_comandos).toBeNull();
    const vacia = join(carpeta, 'Vacia.app');
    await mkdir(vacia);
    expect(await ubicacionAutofirmaMacos(vacia)).toMatchObject({
      linea_comandos: null,
      version: null,
      java_incluido: null,
    });
  });

  it('reconoce la ayuda de «listaliases -help» y no los errores de Java', () => {
    // Formato de CommandLineParameters con los textos de commandlinemessages_es_ES.properties.
    expect(esAyudaDeAutofirma('Sintaxis: Autofirma listaliases [opciones...]\n\nOpciones:\n')).toBe(
      true,
    );
    expect(
      esAyudaDeAutofirma(
        'Error: Unable to access jarfile /Applications/Autofirma.app/Contents/Resources/JAR/autofirma.jar',
      ),
    ).toBe(false);
    expect(
      esAyudaDeAutofirma(
        'Unrecognized option: --add-exports\nError: Could not create the Java Virtual Machine.',
      ),
    ).toBe(false);
  });

  it('nunca pasa una contraseña, tampoco entre los argumentos previos', () => {
    const argumentos = argumentosFirmaCades('entrada.txt', 'salida.csig');
    expect(() =>
      ejecutarAutofirmaConVentanas(
        { programa: 'java', argumentos: ['-password', 'x'] },
        argumentos,
      ),
    ).toThrow(/contraseñas/);
  });
});

describe('plataformas', () => {
  it('crea la plataforma de cada sistema', () => {
    expect(crearPlataforma('macos').sistema).toBe('macos');
    expect(crearPlataforma('linux').sistema).toBe('linux');
    expect(crearPlataforma('windows').sistema).toBe('windows');
  });
});

/**
 * En la integración continua estas pruebas se ejecutan en un Mac y un Linux de
 * verdad. Solo leen: no muestran ventanas, avisos ni crean tareas.
 */
describe.runIf(process.platform === 'darwin')('macOS real (solo lectura)', () => {
  it('lee los certificados raíz del sistema', async () => {
    const raices = await crearPlataforma('macos').raices();
    expect(raices.length).toBeGreaterThan(50);
  }, 120_000);

  it('consulta certificados, navegadores y lectores sin fallar', async () => {
    const p = crearPlataforma('macos');
    await expect(p.certificadosPersonales()).resolves.toBeInstanceOf(Array);
    const { navegadores } = await p.navegadores();
    expect(navegadores.find((n) => n.id === 'safari')?.instalado).toBe(true);
    await expect(p.lectores()).resolves.toHaveProperty('lectores');
    await expect(p.estadoTareaAvisos()).resolves.toHaveProperty('instalada');
  }, 120_000);
});

describe.runIf(process.platform === 'linux')('Linux real (solo lectura)', () => {
  it('lee los certificados raíz del sistema', async () => {
    const raices = await crearPlataforma('linux').raices();
    expect(raices.length).toBeGreaterThan(50);
  }, 120_000);

  it('consulta certificados, navegadores, hora y lectores sin fallar', async () => {
    const p = crearPlataforma('linux');
    await expect(p.certificadosPersonales()).resolves.toBeInstanceOf(Array);
    await expect(p.navegadores()).resolves.toHaveProperty('navegadores');
    await expect(p.sincronizacionHora()).resolves.toHaveProperty('servicio');
    await expect(p.lectores()).resolves.toHaveProperty('lectores');
    await expect(p.programasRelacionados()).resolves.toBeInstanceOf(Array);
    await expect(p.estadoTareaAvisos()).resolves.toHaveProperty('instalada');
  }, 120_000);
});
