import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KeyUsageFlags } from '@peculiar/x509';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  type CertificadoActual,
  calcularAvisos,
  comprobarAvisos,
  estadoVacio,
  plazoAlcanzado,
  rutaEstadoAvisos,
  textoNotificacion,
} from '../../src/avisos/comprobar.js';
import { avisosProgramar, avisosQuitar } from '../../src/herramientas/avisos/acciones.js';
import { avisosEstado } from '../../src/herramientas/avisos/avisos_estado.js';
import type { Contexto } from '../../src/herramientas/tipos.js';
import type { CertificadoAlmacen, Plataforma } from '../../src/plataforma/tipos.js';
import { citarArgumento, rutasEnArgumentos } from '../../src/plataforma/windows/index.js';
import {
  scriptNotificar,
  scriptProgramarTarea,
  scriptQuitarTarea,
} from '../../src/plataforma/windows/scripts.js';
import { crearCertificado } from '../ayudantes/certificados.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

const simulacion = vi.hoisted(() => ({ script: '' }));
vi.mock('../../src/avisos/tarea.js', async (original) => {
  const real = await original<typeof import('../../src/avisos/tarea.js')>();
  return {
    ...real,
    ordenComprobarAvisos: () => ({
      programa: 'C:\\Program Files\\nodejs\\node.exe',
      argumentos: [simulacion.script, 'avisos', 'comprobar'],
    }),
  };
});

const AHORA = new Date('2026-11-29T10:00:00Z');
const PLAZOS = [90, 30, 7];
const DIA = 86_400_000;

function enDias(dias: number): string {
  return new Date(AHORA.getTime() + dias * DIA + 3_600_000).toISOString();
}

function certificado(id: string, dias: number, cambios: Partial<CertificadoActual> = {}) {
  return {
    id,
    descripcion: `Certificado ${id}`,
    caduca: enDias(dias),
    origen: 'fnmt' as const,
    uso_dnie: null,
    de_tarjeta: false,
    ...cambios,
  };
}

let base: string;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-avisos-'));
  simulacion.script = join(base, 'index.js');
  await writeFile(simulacion.script, '// servidor de prueba\n');
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

function contexto(cambios: Partial<Plataforma> = {}, carpeta = 'config'): Contexto {
  const c = contextoFalso(cambios);
  c.ahora = AHORA;
  c.configuracion.ruta = join(base, carpeta, 'configuracion.json');
  return c;
}

describe('plazos de aviso', () => {
  it('elige el plazo más corto alcanzado', () => {
    expect(plazoAlcanzado(120, PLAZOS)).toBeNull();
    expect(plazoAlcanzado(90, PLAZOS)).toBe(90);
    expect(plazoAlcanzado(20, PLAZOS)).toBe(30);
    expect(plazoAlcanzado(3, PLAZOS)).toBe(7);
    expect(plazoAlcanzado(-1, PLAZOS)).toBe(-1);
  });

  it('avisa una sola vez por plazo, y otra al caducar', () => {
    let estado = estadoVacio();
    const avisosEn = (dias: number) => {
      const momento = new Date(AHORA.getTime() + (80 - dias) * DIA);
      const r = calcularAvisos([certificado('A', 80)], estado, PLAZOS, momento);
      estado = r.estado;
      return r.avisos.map((a) => a.plazo);
    };
    expect(avisosEn(80)).toEqual([90]);
    expect(avisosEn(73)).toEqual([]);
    expect(avisosEn(25)).toEqual([30]);
    expect(avisosEn(18)).toEqual([]);
    expect(avisosEn(5)).toEqual([7]);
    expect(avisosEn(-2)).toEqual([-1]);
    expect(avisosEn(-9)).toEqual([]);
    // Pasado un mes desde que caducó, se deja de vigilar.
    avisosEn(-40);
    expect(Object.keys(estado.certificados)).toEqual([]);
  });

  it('recuerda el DNIe aunque no esté en el lector, y olvida los demás al desaparecer', () => {
    const dnie = certificado('D', 60, { origen: 'dnie', uso_dnie: 'firma', de_tarjeta: true });
    const primera = calcularAvisos([dnie, certificado('F', 200)], estadoVacio(), PLAZOS, AHORA);
    const segunda = calcularAvisos([], primera.estado, PLAZOS, AHORA);
    expect(Object.keys(segunda.estado.certificados)).toEqual(['D']);
  });

  it('al renovar el DNIe, deja de avisar de los certificados anteriores', () => {
    const viejo = certificado('VIEJO', 5, { origen: 'dnie', uso_dnie: 'firma', de_tarjeta: true });
    const nuevo = certificado('NUEVO', 730, {
      origen: 'dnie',
      uso_dnie: 'firma',
      de_tarjeta: true,
    });
    const antes = calcularAvisos([viejo], estadoVacio(), PLAZOS, AHORA);
    const despues = calcularAvisos([nuevo], antes.estado, PLAZOS, AHORA);
    expect(Object.keys(despues.estado.certificados)).toEqual(['NUEVO']);
    expect(despues.avisos).toEqual([]);
  });

  it('resume la notificación', () => {
    const avisos = [1, 2, 3, 4].map((n) => ({
      id: `X${n}`,
      descripcion: `Certificado ${n}`,
      caduca: enDias(n),
      dias: n,
      plazo: 7,
    }));
    const { titulo, mensaje } = textoNotificacion(avisos);
    expect(titulo).toBe('4 certificados caducan pronto');
    expect(mensaje).toMatch(/Certificado 1: caduca en 1 día \(/);
    expect(mensaje).toMatch(/Y 1 más\./);
    expect(textoNotificacion([{ ...avisos[0], dias: -2 } as never]).titulo).toBe(
      'Un certificado ha caducado',
    );
  });
});

describe('comprobación con el equipo', () => {
  async function enAlmacen(dias: number, titular: string): Promise<CertificadoAlmacen> {
    return {
      der: await crearCertificado({
        titular: { CN: titular, '2.5.4.42': 'JUAN', '2.5.4.4': 'ESPAÑOL', '2.5.4.5': '12345678Z' },
        emisor: { CN: 'AC FNMT Usuarios', O: 'FNMT-RCM', C: 'ES' },
        usos: KeyUsageFlags.digitalSignature,
        hasta: new Date(AHORA.getTime() + dias * DIA),
      }),
      almacen: 'Windows · Personal (usuario)',
      tiene_clave_privada: true,
      en_tarjeta: false,
    };
  }

  it('avisa en pantalla una vez, con el nombre enmascarado, e ignora los renovados', async () => {
    const almacen = [
      await enAlmacen(20, 'ESPAÑOL PRUEBA JUAN - 12345678Z'),
      // El mismo titular renovado con otro certificado: el viejo ya no importa.
      await enAlmacen(10, 'ESPAÑOL OTRO JUAN - 12345678Z'),
      await enAlmacen(400, 'ESPAÑOL OTRO JUAN - 12345678Z'),
    ];
    const notificar = vi.fn(async () => {});
    const c = contexto({ certificadosPersonales: async () => almacen, notificar }, 'pantalla');

    const primera = await comprobarAvisos(c, { guardar: true, notificar: true });
    expect(primera.avisos).toHaveLength(1);
    expect(notificar).toHaveBeenCalledTimes(1);
    const [titulo, mensaje] = notificar.mock.calls[0] as unknown as [string, string];
    expect(titulo).toBe('Un certificado caduca pronto');
    expect(mensaje).toMatch(/caduca en 20 días/);
    expect(mensaje).not.toMatch(/12345678|PRUEBA/);

    const guardado = await readFile(rutaEstadoAvisos(c.configuracion), 'utf8');
    expect(guardado).not.toMatch(/12345678|PRUEBA/);

    const segunda = await comprobarAvisos(c, { guardar: true, notificar: true });
    expect(segunda.avisos).toEqual([]);
    expect(notificar).toHaveBeenCalledTimes(1);
  });

  it('si la notificación falla, no da el aviso por hecho', async () => {
    const almacen = [await enAlmacen(5, 'ESPAÑOL PRUEBA JUAN - 12345678Z')];
    const c = contexto(
      {
        certificadosPersonales: async () => almacen,
        notificar: async () => {
          throw new Error('sin notificaciones');
        },
      },
      'fallo',
    );
    await expect(comprobarAvisos(c, { guardar: true, notificar: true })).rejects.toThrow();
    const otra = await comprobarAvisos(
      contexto({ certificadosPersonales: async () => almacen }, 'fallo'),
      {
        guardar: false,
        notificar: false,
      },
    );
    expect(otra.avisos).toHaveLength(1);
  });

  it('avisos_estado dice de qué avisaría sin notificar ni guardar', async () => {
    const notificar = vi.fn(async () => {});
    const c = contexto(
      {
        certificadosPersonales: async () => [
          await enAlmacen(25, 'ESPAÑOL PRUEBA JUAN - 12345678Z'),
        ],
        notificar,
      },
      'estado',
    );
    const { datos, texto } = await avisosEstado.ejecutar({}, c);
    expect(datos.avisaria_ahora).toHaveLength(1);
    expect(datos.tarea?.instalada).toBe(false);
    expect(texto).toMatch(/no están programados/);
    expect(notificar).not.toHaveBeenCalled();
    await expect(readFile(rutaEstadoAvisos(c.configuracion))).rejects.toThrow();
  });
});

describe('herramientas que cambian la tarea', () => {
  it('avisos_programar no hace nada sin el «Sí» de la ventana del sistema', async () => {
    const programar = vi.fn(async () => {});
    const c = contexto({ confirmar: async () => false, programarTareaAvisos: programar });
    const { datos } = await avisosProgramar.ejecutar({ dia: 'lunes', hora: '10:00' }, c);
    expect(datos.programada).toBe(false);
    expect(programar).not.toHaveBeenCalled();
  });

  it('avisos_programar crea la tarea si la persona confirma', async () => {
    const programar = vi.fn(async () => {});
    const confirmar = vi.fn(async (_titulo: string, _mensaje: string) => true);
    const c = contexto({
      confirmar,
      programarTareaAvisos: programar,
      estadoTareaAvisos: async () => ({
        instalada: true,
        rutas_correctas: true,
        activa: true,
        proxima: '2026-12-02T09:30:00+01:00',
        ultima: null,
        ultimo_resultado: null,
      }),
    });
    const { datos, texto } = await avisosProgramar.ejecutar({ dia: 'miercoles', hora: '09:30' }, c);
    expect(datos.programada).toBe(true);
    expect(confirmar.mock.calls[0]?.[1]).toMatch(/cada miércoles a las 09:30/);
    expect(programar).toHaveBeenCalledWith(
      expect.objectContaining({ argumentos: [simulacion.script, 'avisos', 'comprobar'] }),
      'miercoles',
      '09:30',
    );
    expect(texto).toMatch(/Aún no se ha ejecutado/);
  });

  it('avisos_quitar pide confirmación y no hace nada si no hay tarea', async () => {
    const quitar = vi.fn(async () => true);
    const sinTarea = await avisosQuitar.ejecutar({}, contexto({ quitarTareaAvisos: quitar }));
    expect(sinTarea.datos.quitada).toBe(false);
    const conTarea = contexto({
      estadoTareaAvisos: async () => ({ instalada: true }),
      confirmar: async () => false,
      quitarTareaAvisos: quitar,
    });
    expect((await avisosQuitar.ejecutar({}, conTarea)).datos.quitada).toBe(false);
    expect(quitar).not.toHaveBeenCalled();
  });
});

describe('scripts de Windows para los avisos', () => {
  it('la tarea se lanza sin ventana y comprueba la hora', () => {
    const script = scriptProgramarTarea({
      nombre: 'Tarea de prueba',
      descripcion: "Descripción con «comillas» y l'apóstrofo",
      programa: 'C:\\Program Files\\nodejs\\node.exe',
      argumentos: '"C:\\Mis cosas\\index.js" avisos comprobar',
      dia: 'Monday',
      hora: '10:00',
    });
    expect(script).toContain(
      "$conhost = Join-Path (Join-Path $env:SystemRoot 'System32') 'conhost.exe'",
    );
    expect(script).toContain(`-Argument ('--headless "' + $programa + '" ' + $argumentos)`);
    expect(script).toContain("$programa = 'C:\\Program Files\\nodejs\\node.exe'");
    expect(script).toContain("-Weekly -DaysOfWeek Monday -At '10:00'");
    expect(script).toContain("l''apóstrofo");
    expect(script).toContain('-LogonType Interactive -RunLevel Limited');
    expect(() =>
      scriptProgramarTarea({
        nombre: 'x',
        descripcion: 'x',
        programa: 'x',
        argumentos: 'x',
        dia: 'Monday',
        hora: "10:00'; Remove-Item x; '",
      }),
    ).toThrow(/Hora no válida/);
  });

  it('las notificaciones escapan las comillas', () => {
    const script = scriptNotificar("Título d'ejemplo", 'Mensaje');
    expect(script).toContain("$titulo = 'Título d''ejemplo'");
    expect(script).toContain('[System.Security.SecurityElement]::Escape($titulo)');
    expect(scriptQuitarTarea('Tarea')).toContain(
      "Unregister-ScheduledTask -TaskName 'Tarea' -Confirm:$false",
    );
  });

  it('encuentra las rutas de la orden para comprobar que siguen existiendo', () => {
    expect(
      rutasEnArgumentos(
        '--headless "C:\\Program Files\\nodejs\\node.exe" "C:\\a b\\index.js" avisos comprobar',
      ),
    ).toEqual(['C:\\Program Files\\nodejs\\node.exe', 'C:\\a b\\index.js']);
    expect(citarArgumento('C:\\a b\\index.js')).toBe('"C:\\a b\\index.js"');
    expect(citarArgumento('avisos')).toBe('avisos');
  });
});
