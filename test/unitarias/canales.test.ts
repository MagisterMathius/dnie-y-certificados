import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Canal,
  cuentaSecreto,
  type Dependencias,
  enviarPorCanal,
  guardarCanales,
  MENSAJE_PRUEBA,
  mensajeCanales,
  peticionCanal,
  rutaCanales,
  validarCampo,
} from '../../src/avisos/canales.js';
import type { Aviso } from '../../src/avisos/comprobar.js';
import { enviarPorCanales } from '../../src/avisos/envio.js';
import { avisosCanales, avisosProbarCanales } from '../../src/herramientas/avisos/canales.js';
import {
  type AlmacenSecretos,
  almacenArchivo,
  scriptCredenciales,
} from '../../src/plataforma/secretos.js';
import { contextoFalso } from '../ayudantes/plataforma-falsa.js';

let base: string;
beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'dnie-canales-'));
});
afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

function almacenFalso(datos: Record<string, string> = {}): AlmacenSecretos {
  return {
    nombre: 'almacén de prueba',
    guardar: async (c, v) => {
      datos[c] = v;
    },
    leer: async (c) => datos[c] ?? null,
    borrar: async (c) => delete datos[c],
  };
}

const AVISO: Aviso = {
  id: 'x',
  descripcion: 'ESPAÑOL PRUEBA, JUAN (FIRMA)',
  caduca: '2027-03-12T10:00:00.000Z',
  dias: 30,
  plazo: 30,
  origen: 'dnie',
  uso_dnie: 'firma',
};

describe('mensaje de los canales', () => {
  it('no lleva datos personales', () => {
    const m = mensajeCanales([AVISO]);
    expect(m.titulo).toBe('Un certificado caduca pronto');
    expect(m.texto).toContain('El certificado de firma del DNIe caduca en 30 días (12/03/2027)');
    expect(JSON.stringify(m)).not.toMatch(/ESPAÑOL|JUAN/);
    expect(m.avisos).toEqual([
      { certificado: 'El certificado de firma del DNIe', caduca: '2027-03-12', dias: 30 },
    ]);
  });
});

describe('peticiones de cada servicio', () => {
  const m = MENSAJE_PRUEBA;
  const cuerpo = (p: { cuerpo: unknown }) => JSON.parse(p.cuerpo as string);

  it('ntfy, Telegram, Pushover y Gotify', () => {
    const ntfy = peticionCanal(
      'ntfy',
      { servidor: 'https://ntfy.sh/', tema: 'tema-secreto', token: 'tk_1' },
      m,
    );
    expect(ntfy.url).toBe('https://ntfy.sh/');
    expect(ntfy.cabeceras.Authorization).toBe('Bearer tk_1');
    expect(cuerpo(ntfy)).toMatchObject({
      topic: 'tema-secreto',
      title: m.titulo,
      message: m.texto,
    });

    const telegram = peticionCanal('telegram', { token: '123:abc', chat_id: '42' }, m);
    expect(telegram.url).toBe('https://api.telegram.org/bot123:abc/sendMessage');
    expect(cuerpo(telegram)).toEqual({ chat_id: '42', text: `${m.titulo}\n${m.texto}` });

    const pushover = peticionCanal('pushover', { token: 'a', usuario: 'u' }, m);
    expect(pushover.url).toBe('https://api.pushover.net/1/messages.json');
    expect(Object.fromEntries(pushover.cuerpo as URLSearchParams)).toMatchObject({
      token: 'a',
      user: 'u',
    });

    const gotify = peticionCanal('gotify', { servidor: 'https://push.ejemplo/', token: 'g' }, m);
    expect(gotify.url).toBe('https://push.ejemplo/message');
    expect(gotify.cabeceras['X-Gotify-Key']).toBe('g');
    expect((gotify.cuerpo as FormData).get('message')).toBe(m.texto);
  });

  it('webhooks, Teams, Matrix y Apprise', () => {
    expect(cuerpo(peticionCanal('discord', { url: 'https://d/x' }, m))).toEqual({
      content: `${m.titulo}\n${m.texto}`,
    });
    expect(cuerpo(peticionCanal('slack', { url: 'https://s/x' }, m))).toEqual({
      text: `${m.titulo}\n${m.texto}`,
    });
    expect(cuerpo(peticionCanal('google_chat', { url: 'https://g/x' }, m))).toEqual({
      text: `${m.titulo}\n${m.texto}`,
    });
    expect(cuerpo(peticionCanal('webhook', { url: 'https://n8n/x' }, m))).toMatchObject({
      origen: 'dnie-y-certificados',
      tipo: 'aviso_caducidad',
      titulo: m.titulo,
    });
    const teams = cuerpo(peticionCanal('teams', { url: 'https://t/x' }, m));
    expect(teams.type).toBe('message');
    expect(teams.attachments[0].contentType).toBe('application/vnd.microsoft.card.adaptive');
    expect(teams.attachments[0].content.type).toBe('AdaptiveCard');

    const matrix = peticionCanal(
      'matrix',
      { servidor: 'https://matrix.org', sala: '!abc:matrix.org', token: 't' },
      m,
      'txn1',
    );
    expect(matrix.metodo).toBe('PUT');
    expect(matrix.url).toBe(
      'https://matrix.org/_matrix/client/v3/rooms/!abc%3Amatrix.org/send/m.room.message/txn1',
    );
    expect(cuerpo(matrix)).toEqual({ msgtype: 'm.text', body: `${m.titulo}\n${m.texto}` });

    expect(
      peticionCanal('apprise', { servidor: 'http://apprise:8000', clave: 'casa' }, m).url,
    ).toBe('http://apprise:8000/notify/casa');
    expect(
      cuerpo(peticionCanal('apprise', { servidor: 'http://apprise:8000', urls: 'tgram://x' }, m)),
    ).toMatchObject({
      urls: 'tgram://x',
      body: m.texto,
    });
  });

  it('valida los datos que se piden en la terminal', () => {
    expect(validarCampo({ clave: 'url', pregunta: '', url: true }, 'ftp://x')).toMatch(/http/);
    expect(validarCampo({ clave: 'x', pregunta: '' }, '')).toMatch(/obligatorio/);
    expect(validarCampo({ clave: 'x', pregunta: '', opcional: true }, '')).toBeNull();
    expect(validarCampo({ clave: 'x', pregunta: '' }, 'a\nb')).toMatch(/saltos/);
  });
});

describe('envío', () => {
  const canal: Canal = { id: 'movil', tipo: 'telegram', activo: true, opciones: { chat_id: '42' } };

  it('lee la clave del almacén y no la muestra en los errores', async () => {
    const llamadas: string[] = [];
    const dependencias: Dependencias = {
      almacen: almacenFalso({ [cuentaSecreto('movil', 'token')]: 'SECRETO-123' }),
      fetch: (async (url: string) => {
        llamadas.push(url);
        return new Response('', { status: 401 });
      }) as unknown as typeof fetch,
    };
    const r = await enviarPorCanal(canal, MENSAJE_PRUEBA, dependencias);
    expect(llamadas[0]).toContain('SECRETO-123');
    expect(r).toMatchObject({ enviado: false });
    expect(r.detalle).toMatch(/401/);
    expect(r.detalle).not.toContain('SECRETO');

    const sinClave = await enviarPorCanal(canal, MENSAJE_PRUEBA, { almacen: almacenFalso() });
    expect(sinClave.enviado).toBe(false);
    expect(sinClave.detalle).toMatch(/falta «token»/);
  });

  it('correo y comando propio, a través de sus dependencias', async () => {
    let correo: Record<string, string> = {};
    let entrada = '';
    const dependencias: Dependencias = {
      almacen: almacenFalso({ [cuentaSecreto('mail', 'contrasena')]: 'clave-app' }),
      enviarCorreo: async (v) => {
        correo = v;
      },
      ejecutarComando: async (_p, _a, e) => {
        entrada = e;
        return 0;
      },
    };
    const r1 = await enviarPorCanal(
      {
        id: 'mail',
        tipo: 'correo',
        activo: true,
        opciones: { servidor: 'smtp.ejemplo', usuario: 'yo', de: 'a@b', para: 'a@b' },
      },
      MENSAJE_PRUEBA,
      dependencias,
    );
    expect(r1.enviado).toBe(true);
    expect(correo.contrasena).toBe('clave-app');
    const r2 = await enviarPorCanal(
      { id: 'cmd', tipo: 'comando', activo: true, opciones: { programa: '/usr/bin/true' } },
      MENSAJE_PRUEBA,
      dependencias,
    );
    expect(r2.enviado).toBe(true);
    expect(entrada).toContain(MENSAJE_PRUEBA.titulo);
  });

  it('envía por los canales activos o por uno concreto, y las herramientas lo explican', async () => {
    const c = contextoFalso();
    c.configuracion.ruta = join(base, 'config', 'configuracion.json');
    await guardarCanales(rutaCanales(c.configuracion), {
      version: 1,
      canales: [
        { id: 'a', tipo: 'slack', activo: true, opciones: {} },
        { id: 'b', tipo: 'discord', activo: false, opciones: {} },
      ],
    });
    const dependencias: Dependencias = {
      almacen: almacenFalso({ 'canal:a:url': 'https://s/a', 'canal:b:url': 'https://d/b' }),
      fetch: (async () => new Response('ok')) as unknown as typeof fetch,
    };
    const activos = await enviarPorCanales(c.configuracion, MENSAJE_PRUEBA, { dependencias });
    expect(activos.map((r) => r.id)).toEqual(['a']);
    const uno = await enviarPorCanales(c.configuracion, MENSAJE_PRUEBA, {
      soloId: 'b',
      dependencias,
    });
    expect(uno.map((r) => [r.id, r.enviado])).toEqual([['b', true]]);

    const lista = await avisosCanales.ejecutar({}, c);
    expect(lista.datos.canales.map((x) => x.nombre)).toEqual(['a', 'b']);
    expect(lista.texto).not.toContain('https://');
    // En las pruebas la red está desactivada: no se envía nada y se dice por qué.
    const prueba = await avisosProbarCanales.ejecutar({}, c);
    expect(prueba.datos.enviado).toBe(false);
    expect(prueba.texto).toMatch(/desactivado/);
  });
});

describe('almacén de claves', () => {
  it('archivo aparte para Linux sin almacén', async () => {
    const a = almacenArchivo(join(base, 'secretos.json'));
    await a.guardar('canal:x:token', 'valor');
    expect(await a.leer('canal:x:token')).toBe('valor');
    expect(await a.borrar('canal:x:token')).toBe(true);
    expect(await a.leer('canal:x:token')).toBeNull();
    await expect(a.guardar('mal nombre', 'v')).rejects.toThrow();
  });

  it('el script de Windows no lleva el valor y solo acepta nombres seguros', () => {
    const script = scriptCredenciales('guardar', 'canal:movil:token');
    expect(script).toContain("'dnie-y-certificados:canal:movil:token'");
    expect(script).toContain('[Console]::In.ReadToEnd()');
    expect(() => scriptCredenciales('leer', "x'; rm")).toThrow();
  });
});
