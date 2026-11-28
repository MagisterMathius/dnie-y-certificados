import { z } from 'zod';
import { crearInventario } from '../../nucleo/inventario.js';
import { definirHerramienta } from '../tipos.js';
import {
  argumentoDatosCompletos,
  argumentoIncluirOtros,
  esquemaResumen,
  lineaCertificado,
  resumir,
} from './comun.js';

export const listarCertificados = definirHerramienta({
  nombre: 'listar_certificados',
  titulo: 'Listar certificados',
  descripcion:
    'Lista los certificados con clave privada de la persona: almacén del sistema (incluidos los del DNIe si está en el lector), Firefox y archivos .pfx/.p12 de las carpetas permitidas. ' +
    'Solo lee la parte pública; no pide PIN ni contraseñas y no se conecta a internet. El DNI, el nombre y el número de serie salen enmascarados salvo que se pidan completos.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    mostrar_datos_completos: argumentoDatosCompletos,
    incluir_otros: argumentoIncluirOtros,
  },
  salida: {
    certificados: z.array(esquemaResumen),
    tecnicos_ocultos: z.number().int(),
    archivos_sin_leer: z.number().int(),
    carpetas_revisadas: z.number().int(),
    avisos: z.array(z.string()),
  },
  async ejecutar({ mostrar_datos_completos, incluir_otros }, contexto) {
    const inventario = await crearInventario(contexto);
    const todos = inventario.certificados
      .map((c) => resumir(c, mostrar_datos_completos, contexto.ahora))
      .sort((a, b) => Number(a.tecnico) - Number(b.tecnico) || a.dias_restantes - b.dias_restantes);
    const visibles = incluir_otros ? todos : todos.filter((c) => !c.tecnico);
    const tecnicosOcultos = todos.length - visibles.length;
    const archivosSinLeer = inventario.archivos.filter((a) => a.certificados.length === 0).length;

    const lineas: string[] = [];
    if (visibles.length === 0) {
      lineas.push('No he encontrado certificados personales con clave privada.');
    } else {
      lineas.push(
        `Certificados encontrados (${visibles.length}):`,
        '',
        ...visibles.map(lineaCertificado),
      );
    }
    if (tecnicosOcultos > 0) {
      lineas.push(
        '',
        `Además hay ${tecnicosOcultos} certificado${tecnicosOcultos === 1 ? '' : 's'} técnico${tecnicosOcultos === 1 ? '' : 's'} de aplicaciones o del sistema que no sirve${tecnicosOcultos === 1 ? '' : 'n'} para trámites.`,
      );
    }
    if (archivosSinLeer > 0) {
      lineas.push(
        '',
        `Hay ${archivosSinLeer} archivo${archivosSinLeer === 1 ? '' : 's'} .pfx/.p12 protegido${archivosSinLeer === 1 ? '' : 's'} con contraseña: no se puede saber qué contiene${archivosSinLeer === 1 ? '' : 'n'} sin abrirlo${archivosSinLeer === 1 ? '' : 's'}.`,
      );
    }
    if (inventario.carpetas_revisadas.length === 0) {
      lineas.push(
        '',
        'No hay carpetas permitidas configuradas, así que no se han buscado archivos .pfx/.p12.',
      );
    }
    if (!visibles.some((c) => c.origen === 'dnie') && contexto.plataforma.sistema === 'windows') {
      lineas.push('', 'Si tienes DNIe, mételo en el lector para que aparezcan sus certificados.');
    }
    for (const aviso of inventario.avisos) lineas.push(`Aviso: ${aviso}`);

    return {
      texto: lineas.join('\n'),
      datos: {
        certificados: visibles,
        tecnicos_ocultos: tecnicosOcultos,
        archivos_sin_leer: archivosSinLeer,
        carpetas_revisadas: inventario.carpetas_revisadas.length,
        avisos: inventario.avisos,
      },
    };
  },
});
