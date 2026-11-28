import { z } from 'zod';
import { leerCertificado } from '../../nucleo/certificado.js';
import { textoDeError } from '../../nucleo/errores.js';
import { type Contexto, definirHerramienta } from '../tipos.js';
import {
  esquemaComprobacion,
  Informe,
  type ResultadoComprobacion,
  textoComprobacion,
} from './comun.js';

const esquemaDatos = {
  comprobacion: esquemaComprobacion,
  programas: z.array(z.object({ nombre: z.string(), version: z.string().optional() })),
  controladores: z.array(
    z.object({ nombre: z.string(), ruta: z.string().optional(), existe: z.boolean().optional() }),
  ),
  propagacion_certificados: z
    .enum(['en_marcha', 'parado', 'no_encontrado', 'desconocido'])
    .nullable(),
  certificados_dnie_visibles: z.number().int().nullable(),
};

type DatosDrivers = Omit<z.infer<z.ZodObject<typeof esquemaDatos>>, 'comprobacion'>;

export async function comprobarDriversDnie(
  contexto: Contexto,
): Promise<ResultadoComprobacion<DatosDrivers>> {
  const informe = new Informe('drivers_dnie', 'Controladores del DNIe');
  const estado = await contexto.plataforma.driversDnie();
  const datos: DatosDrivers = {
    programas: estado.programas.map((p) =>
      p.version ? { nombre: p.nombre, version: p.version } : { nombre: p.nombre },
    ),
    controladores: estado.controladores,
    propagacion_certificados: estado.propagacion_certificados ?? null,
    certificados_dnie_visibles: null,
  };

  if (estado.programas.length === 0 && estado.controladores.length === 0) {
    informe.marcar('rojo', 'drivers_dnie_no_instalados');
    return {
      comprobacion: informe.cerrar('No están instalados.'),
      datos,
    };
  }

  for (const programa of estado.programas) {
    const conVersion =
      programa.version && !programa.nombre.includes(programa.version)
        ? ` (versión ${programa.version})`
        : '';
    informe.detalle(`${programa.nombre.replace(/\s+/g, ' ').trim()}${conVersion}.`);
  }
  if (estado.controladores.length === 0) {
    informe.marcar('ambar', 'drivers_dnie_incompletos');
    informe.detalle(
      'Hay software del DNIe, pero el sistema no tiene registrado su controlador de tarjeta.',
    );
  }
  for (const controlador of estado.controladores) {
    if (controlador.existe === false) {
      informe.marcar('rojo', 'drivers_dnie_incompletos');
      informe.detalle(
        `El controlador «${controlador.nombre}» está registrado, pero falta su archivo.`,
      );
    }
  }

  if (
    estado.propagacion_certificados === 'parado' ||
    estado.propagacion_certificados === 'no_encontrado'
  ) {
    informe.marcar('ambar', 'propagacion_parada');
    informe.detalle(
      'El servicio que copia los certificados del DNIe al sistema no está en marcha.',
    );
  }

  try {
    const certificados = await contexto.plataforma.certificadosPersonales();
    datos.certificados_dnie_visibles = certificados.filter((c) => {
      try {
        return leerCertificado(c.der).origen === 'dnie';
      } catch {
        return false;
      }
    }).length;
    informe.detalle(
      datos.certificados_dnie_visibles > 0
        ? `El sistema ve ${datos.certificados_dnie_visibles} certificado(s) del DNIe.`
        : 'Ahora mismo el sistema no ve certificados del DNIe (es normal si no está metido en el lector).',
    );
  } catch (error) {
    informe.detalle(
      `No se ha podido mirar si el sistema ve los certificados: ${textoDeError(error)}`,
    );
  }

  return {
    comprobacion: informe.cerrar(
      informe.estado === 'verde' ? 'Instalados y registrados.' : 'Instalados, con avisos.',
    ),
    datos,
  };
}

export const estadoDriversDnie = definirHerramienta({
  nombre: 'estado_drivers_dnie',
  titulo: 'Controladores del DNIe',
  descripcion:
    'Comprueba si están instalados los controladores del DNIe, si el sistema los tiene bien registrados y si ve los certificados del DNIe (solo cuenta cuántos hay; no usa sus claves ni pide PIN). No se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: esquemaDatos,
  async ejecutar(_argumentos, contexto) {
    const { comprobacion, datos } = await comprobarDriversDnie(contexto);
    return { texto: textoComprobacion(comprobacion), datos: { comprobacion, ...datos } };
  },
});
