import { z } from 'zod';
import { crearInventario } from '../../nucleo/inventario.js';
import { definirHerramienta } from '../tipos.js';
import { nombreCorto, resumir } from './comun.js';

export const comprobarCopiaSeguridad = definirHerramienta({
  nombre: 'comprobar_copia_seguridad',
  titulo: 'Comprobar copias de seguridad',
  descripcion:
    'Avisa de los certificados que no tienen una copia (.pfx/.p12) en las carpetas permitidas. Los de tarjeta, como el DNIe, no se pueden ni necesitan copiar. ' +
    'Los archivos protegidos con contraseña no se pueden comprobar sin abrirlos, y así lo indica. No se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: {
    certificados: z.array(
      z.object({
        id: z.string(),
        titular: z.string(),
        estado: z.enum(['con_copia', 'sin_copia_conocida', 'no_necesita']),
        copias: z.array(z.string()),
      }),
    ),
    archivos_protegidos: z.number().int(),
    carpetas_revisadas: z.number().int(),
  },
  async ejecutar(_argumentos, contexto) {
    const inventario = await crearInventario(contexto);
    const protegidos = inventario.archivos.filter(
      (a) => a.valido && a.certificados.length === 0,
    ).length;
    const certificados = inventario.certificados
      .filter((c) => !c.tecnico && c.tiene_clave_privada && c.info.tipo !== 'sede')
      .map((c) => {
        const copias = c.ubicaciones
          .filter((u) => u.tipo === 'archivo')
          .map((u) => u.ruta ?? u.nombre);
        const estado: 'con_copia' | 'sin_copia_conocida' | 'no_necesita' = c.en_tarjeta
          ? 'no_necesita'
          : copias.length > 0
            ? 'con_copia'
            : 'sin_copia_conocida';
        return {
          id: c.id,
          titular: nombreCorto(resumir(c, false, contexto.ahora)),
          estado,
          copias,
        };
      });

    const lineas: string[] = [];
    if (certificados.length === 0)
      lineas.push('No he encontrado certificados personales que copiar.');
    for (const c of certificados) {
      if (c.estado === 'no_necesita') {
        lineas.push(
          `🟢 [${c.id}] ${c.titular}: está en una tarjeta; no se puede ni hace falta copiarlo.`,
        );
      } else if (c.estado === 'con_copia') {
        lineas.push(`🟢 [${c.id}] ${c.titular}: hay copia en ${c.copias.join(', ')}.`);
      } else {
        lineas.push(`🟡 [${c.id}] ${c.titular}: no he encontrado ninguna copia.`);
      }
    }
    if (certificados.some((c) => c.estado === 'sin_copia_conocida')) {
      if (protegidos > 0) {
        lineas.push(
          '',
          `Hay ${protegidos} archivo${protegidos === 1 ? '' : 's'} protegido${protegidos === 1 ? '' : 's'} con contraseña: puede que alguno sea la copia, pero no se puede comprobar sin abrirlo.`,
        );
      }
      if (inventario.carpetas_revisadas.length === 0) {
        lineas.push(
          '',
          'No hay carpetas permitidas configuradas, así que no he podido buscar copias en el disco.',
        );
      }
      lineas.push(
        '',
        'Una copia en un lugar seguro (por ejemplo, un USB guardado aparte) evita tener que pedir un certificado nuevo si se estropea el equipo. Puedo explicarte cómo hacerla.',
      );
    }
    return {
      texto: lineas.join('\n'),
      datos: {
        certificados,
        archivos_protegidos: protegidos,
        carpetas_revisadas: inventario.carpetas_revisadas.length,
      },
    };
  },
});
