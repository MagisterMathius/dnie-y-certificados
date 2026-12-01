import { createInterface } from 'node:readline/promises';
import {
  CANALES,
  type Canal,
  cuentaSecreto,
  guardarCanales,
  leerCanales,
  MENSAJE_PRUEBA,
  rutaCanales,
  rutaSecretosArchivo,
  TIPOS_CANAL,
  type TipoCanal,
  validarCampo,
} from './avisos/canales.js';
import { enviarPorCanales } from './avisos/envio.js';
import type { ConfiguracionCargada } from './nucleo/configuracion.js';
import { almacenDelSistema } from './plataforma/secretos.js';

/**
 * Gestión de los canales de aviso desde la terminal. Las claves (tokens, contraseñas
 * de aplicación) se escriben aquí, sin que se vean en pantalla, y van directas al
 * almacén de claves del sistema: nunca pasan por Claude ni por el servidor MCP.
 */

export const AYUDA_CANALES = `Canales de aviso (además del aviso en pantalla):
  dnie-y-certificados canales tipos               Lista los tipos de canal disponibles.
  dnie-y-certificados canales listar              Muestra los canales configurados.
  dnie-y-certificados canales anadir <tipo> [nombre]   Añade un canal (pregunta los datos aquí).
  dnie-y-certificados canales probar [nombre]     Envía un aviso de prueba (a todos o a uno).
  dnie-y-certificados canales activar <nombre>    Vuelve a usar un canal.
  dnie-y-certificados canales desactivar <nombre> Deja de usar un canal sin borrarlo.
  dnie-y-certificados canales quitar <nombre>     Borra un canal y sus claves.`;

function escribir(texto: string): void {
  process.stdout.write(`${texto}\n`);
}

export async function preguntar(pregunta: string, oculto = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (oculto) {
    // No se muestra lo que se escribe (las claves): solo la pregunta.
    const interno = rl as unknown as { _writeToOutput: (s: string) => void };
    const original = interno._writeToOutput.bind(rl);
    interno._writeToOutput = (s: string) => {
      if (s.includes(pregunta)) original(s);
    };
  }
  const respuesta = await rl.question(`${pregunta}: `);
  rl.close();
  if (oculto) process.stdout.write('\n');
  return respuesta.trim();
}

const NOMBRE_VALIDO = /^[a-z0-9_-]{1,40}$/;

export async function ordenCanales(
  configuracion: ConfiguracionCargada,
  orden: string | undefined,
  argumentos: string[],
): Promise<number> {
  const ruta = rutaCanales(configuracion);
  const datos = await leerCanales(ruta);
  const buscar = (nombre: string | undefined) => datos.canales.find((c) => c.id === nombre);

  switch (orden) {
    case 'tipos':
      for (const tipo of TIPOS_CANAL)
        escribir(`- ${tipo}: ${CANALES[tipo].nombre}. ${CANALES[tipo].descripcion}`);
      return 0;

    case 'listar':
    case undefined:
      if (datos.canales.length === 0) {
        escribir('No hay canales: los avisos salen en la pantalla del equipo.');
        escribir(`\n${AYUDA_CANALES}`);
        return 0;
      }
      for (const c of datos.canales) {
        const visibles = Object.entries(c.opciones)
          .map(([k, v]) => `${k}=${v}`)
          .join(', ');
        escribir(
          `- ${c.id} (${CANALES[c.tipo].nombre})${c.activo ? '' : ' [desactivado]'}${visibles ? `: ${visibles}` : ''}`,
        );
      }
      if (!configuracion.configuracion.red.canales_aviso) {
        escribir(
          '\nAtención: «red.canales_aviso» está desactivado en la configuración; no se envía nada.',
        );
      }
      return 0;

    case 'anadir':
    case 'añadir': {
      const tipo = argumentos[0] as TipoCanal | undefined;
      if (!tipo || !(TIPOS_CANAL as readonly string[]).includes(tipo)) {
        process.stderr.write(`Indica el tipo de canal: ${TIPOS_CANAL.join(', ')}.\n`);
        return 64;
      }
      let id = (argumentos[1] ?? tipo).toLowerCase();
      if (!NOMBRE_VALIDO.test(id)) {
        process.stderr.write(
          'El nombre solo puede llevar letras minúsculas, números, «_» y «-».\n',
        );
        return 64;
      }
      if (!argumentos[1]) for (let n = 2; buscar(id); n++) id = `${tipo}-${n}`;
      if (buscar(id)) {
        process.stderr.write(
          `Ya hay un canal llamado «${id}». Elige otro nombre o quítalo antes.\n`,
        );
        return 64;
      }
      const almacen = await almacenDelSistema(rutaSecretosArchivo(configuracion));
      const definicion = CANALES[tipo];
      escribir(`${definicion.nombre}: ${definicion.descripcion}`);
      escribir(`Las claves se guardan en: ${almacen.nombre}. No se muestran al escribirlas.\n`);
      const opciones: Record<string, string> = {};
      const secretos: Record<string, string> = {};
      for (const campo of definicion.campos) {
        let valor = '';
        for (;;) {
          const etiqueta = campo.defecto ? `${campo.pregunta} [${campo.defecto}]` : campo.pregunta;
          valor = (await preguntar(etiqueta, campo.secreto)) || campo.defecto || '';
          const problema = validarCampo(campo, valor);
          if (!problema) break;
          escribir(`  ${problema}`);
        }
        if (valor === '') continue;
        if (campo.secreto) secretos[campo.clave] = valor;
        else opciones[campo.clave] = valor;
      }
      for (const [clave, valor] of Object.entries(secretos)) {
        await almacen.guardar(cuentaSecreto(id, clave), valor);
      }
      const canal: Canal = { id, tipo, activo: true, opciones };
      datos.canales.push(canal);
      await guardarCanales(ruta, datos);
      escribir(`\nCanal «${id}» añadido.`);
      if (
        (await preguntar('¿Envío ahora un aviso de prueba? (s/n)')).toLowerCase().startsWith('s')
      ) {
        return mostrarPrueba(configuracion, id);
      }
      return 0;
    }

    case 'probar':
      return mostrarPrueba(configuracion, argumentos[0]);

    case 'activar':
    case 'desactivar': {
      const canal = buscar(argumentos[0]);
      if (!canal) {
        process.stderr.write(`No hay ningún canal llamado «${argumentos[0] ?? ''}».\n`);
        return 64;
      }
      canal.activo = orden === 'activar';
      await guardarCanales(ruta, datos);
      escribir(`Canal «${canal.id}» ${canal.activo ? 'activado' : 'desactivado'}.`);
      return 0;
    }

    case 'quitar': {
      const canal = buscar(argumentos[0]);
      if (!canal) {
        process.stderr.write(`No hay ningún canal llamado «${argumentos[0] ?? ''}».\n`);
        return 64;
      }
      const almacen = await almacenDelSistema(rutaSecretosArchivo(configuracion));
      for (const campo of CANALES[canal.tipo].campos) {
        if (campo.secreto) await almacen.borrar(cuentaSecreto(canal.id, campo.clave));
      }
      datos.canales = datos.canales.filter((c) => c !== canal);
      await guardarCanales(ruta, datos);
      escribir(`Canal «${canal.id}» quitado, con sus claves.`);
      return 0;
    }

    default:
      process.stderr.write(`Orden de canales desconocida: ${orden}\n\n${AYUDA_CANALES}\n`);
      return 64;
  }
}

async function mostrarPrueba(
  configuracion: ConfiguracionCargada,
  id: string | undefined,
): Promise<number> {
  const resultados = await enviarPorCanales(configuracion, MENSAJE_PRUEBA, { soloId: id });
  if (resultados.length === 0) {
    escribir(id ? `No hay ningún canal llamado «${id}».` : 'No hay canales activos.');
    return id ? 64 : 0;
  }
  for (const r of resultados) escribir(`- ${r.id}: ${r.enviado ? '✓' : '✗'} ${r.detalle}`);
  return resultados.every((r) => r.enviado) ? 0 : 1;
}
