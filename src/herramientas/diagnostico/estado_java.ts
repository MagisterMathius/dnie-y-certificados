import { z } from 'zod';
import { type Contexto, definirHerramienta } from '../tipos.js';
import {
  esquemaComprobacion,
  Informe,
  type ResultadoComprobacion,
  textoComprobacion,
} from './comun.js';

const esquemaDatos = {
  comprobacion: esquemaComprobacion,
  encontrado: z.boolean(),
  ruta: z.string().nullable(),
  version: z.string().nullable(),
  proveedor: z.string().nullable(),
  origen: z.enum(['autofirma', 'sistema']).nullable(),
};

type DatosJava = Omit<z.infer<z.ZodObject<typeof esquemaDatos>>, 'comprobacion'>;

export async function comprobarJava(contexto: Contexto): Promise<ResultadoComprobacion<DatosJava>> {
  const informe = new Informe('java', 'Java de AutoFirma');
  const ubicacion = await contexto.plataforma.localizarAutofirma();
  const java = await contexto.plataforma.javaDeAutofirma(ubicacion);
  const datos: DatosJava = {
    encontrado: java !== null,
    ruta: java?.ruta ?? null,
    version: java?.version ?? null,
    proveedor: java?.proveedor ?? null,
    origen: java?.origen ?? null,
  };

  if (!java) {
    informe.marcar(ubicacion ? 'rojo' : 'gris', ubicacion ? 'java_no_encontrado' : undefined);
    return {
      comprobacion: informe.cerrar(
        ubicacion
          ? 'No se encuentra el Java que necesita AutoFirma.'
          : 'No hay Java incluido porque AutoFirma no está instalada.',
      ),
      datos,
    };
  }

  const version = java.version ? `Java ${java.version}` : 'Java (versión desconocida)';
  const quien = java.proveedor ? ` de ${java.proveedor}` : '';
  informe.detalle(
    java.origen === 'autofirma'
      ? 'Es el Java que trae incluido AutoFirma, así que no depende del Java del sistema.'
      : 'Es el Java instalado en el sistema.',
  );
  return { comprobacion: informe.cerrar(`${version}${quien}.`), datos };
}

export const estadoJava = definirHerramienta({
  nombre: 'estado_java',
  titulo: 'Java de AutoFirma',
  descripcion:
    'Indica qué Java usa AutoFirma y su versión: el que trae incluido o, si no lo trae, el del sistema. No se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: esquemaDatos,
  async ejecutar(_argumentos, contexto) {
    const { comprobacion, datos } = await comprobarJava(contexto);
    return { texto: textoComprobacion(comprobacion), datos: { comprobacion, ...datos } };
  },
});
