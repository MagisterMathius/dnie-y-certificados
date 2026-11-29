import { stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { certificadoSinDatos } from '../../avisos/canales.js';
import {
  certificadosParaVigilar,
  leerEstadoAvisos,
  rutaEstadoAvisos,
} from '../../avisos/comprobar.js';
import { crearCalendario, type EventoCaducidad } from '../../nucleo/calendario.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { rutaLibre } from '../../nucleo/firma/plan.js';
import { crearInventario } from '../../nucleo/inventario.js';
import { comprobarRutaPermitida } from '../../nucleo/rutas.js';
import { definirHerramienta } from '../tipos.js';

export const exportarCalendario = definirHerramienta({
  nombre: 'exportar_calendario',
  titulo: 'Exportar las caducidades a un calendario',
  descripcion:
    'Crea un archivo de calendario (.ics) con un evento el día que caduca cada certificado (los del equipo y los del DNIe ya vistos) y alarmas con los mismos plazos que los avisos. Se importa en Google Calendar, Outlook o Apple Calendar. ' +
    'Los eventos no llevan nombres ni DNI. Antes de crear el archivo pregunta a la persona en una ventana del sistema; nunca sobrescribe. No se conecta a internet.',
  tipo: 'modificacion',
  usa_red: false,
  entrada: {
    carpeta: z
      .string()
      .min(1)
      .max(1024)
      .describe('Carpeta donde guardar el archivo .ics. Tiene que ser una carpeta permitida.'),
  },
  salida: { creado: z.boolean(), archivo: z.string().nullable(), eventos: z.number().int() },
  async ejecutar({ carpeta }, contexto) {
    const real = await comprobarRutaPermitida(
      carpeta,
      contexto.configuracion.configuracion.carpetas_permitidas,
    );
    if (!(await stat(real).catch(() => null))?.isDirectory()) {
      throw new ErrorExplicado(`«${carpeta}» no es una carpeta.`, 'Indica una carpeta permitida.');
    }
    // Certificados del equipo y, además, los del DNIe recordados por los avisos.
    const inventario = await crearInventario(contexto);
    const eventos = new Map<string, EventoCaducidad>();
    for (const c of certificadosParaVigilar(inventario.certificados, contexto.ahora)) {
      eventos.set(c.id, { id: c.id, certificado: certificadoSinDatos(c), caduca: c.caduca });
    }
    const estado = await leerEstadoAvisos(rutaEstadoAvisos(contexto.configuracion));
    for (const [id, v] of Object.entries(estado.certificados)) {
      if (v.de_tarjeta && !eventos.has(id)) {
        eventos.set(id, { id, certificado: certificadoSinDatos(v), caduca: v.caduca });
      }
    }
    const futuros = [...eventos.values()]
      .filter((e) => e.caduca >= contexto.ahora.toISOString().slice(0, 10))
      .sort((a, b) => a.caduca.localeCompare(b.caduca));
    if (futuros.length === 0) {
      return {
        texto:
          'No hay caducidades futuras que poner en el calendario: no veo certificados vigentes en el equipo ni en el DNIe.',
        datos: { creado: false, archivo: null, eventos: 0 },
      };
    }
    const destino = await rutaLibre(join(real, 'caducidad-certificados.ics'));
    const confirmado = await contexto.plataforma.confirmar(
      'DNIe y Certificados: calendario de caducidades',
      `Se va a crear el archivo «${basename(destino)}» con ${futuros.length} caducidad(es) de certificados, en la carpeta «${basename(real)}».\n\nLos eventos no llevan nombres ni DNI.\n\n¿Quieres crearlo?`,
    );
    if (!confirmado) {
      return {
        texto:
          'No he creado el calendario: no se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar).',
        datos: { creado: false, archivo: null, eventos: 0 },
      };
    }
    const plazos = contexto.configuracion.configuracion.avisos.dias_antelacion;
    // «wx»: falla si el archivo apareció entre medias, así nunca se sobrescribe nada.
    await writeFile(destino, crearCalendario(futuros, plazos, contexto.ahora), { flag: 'wx' });
    return {
      texto: [
        `He guardado «${basename(destino)}» con ${futuros.length} caducidad(es) y alarmas ${plazos.join(', ')} días antes.`,
        'Para añadirlo: en Google Calendar, Configuración > Importar y exportar > Importar; en Outlook, Agregar calendario > Cargar desde archivo; en Apple Calendar, Archivo > Importar.',
        'Si lo vuelves a importar más adelante, los eventos se actualizan en vez de duplicarse.',
      ].join('\n'),
      datos: { creado: true, archivo: basename(destino), eventos: futuros.length },
    };
  },
});
