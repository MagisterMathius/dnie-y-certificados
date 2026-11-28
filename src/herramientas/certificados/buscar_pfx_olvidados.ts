import { z } from 'zod';
import { crearInventario } from '../../nucleo/inventario.js';
import { definirHerramienta } from '../tipos.js';
import { fecha, nombreCorto, resumir, textoPlazo } from './comun.js';

export const buscarPfxOlvidados = definirHerramienta({
  nombre: 'buscar_pfx_olvidados',
  titulo: 'Buscar copias de certificados',
  descripcion:
    'Busca archivos .pfx y .p12 (copias de certificados) en las carpetas permitidas y avisa de los caducados y de los duplicados. ' +
    'No pide ni prueba contraseñas: de los archivos protegidos solo puede decir que existen. Solo lee dentro de las carpetas configuradas y no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: {
    carpetas_revisadas: z.array(z.string()),
    archivos: z.array(
      z.object({
        ruta: z.string(),
        tamano: z.number().int(),
        modificado: z.string(),
        valido: z.boolean(),
        protegido: z.boolean(),
        certificados: z.array(
          z.object({
            id: z.string(),
            titular: z.string(),
            caduca: z.string(),
            caducado: z.boolean(),
            instalado: z.boolean(),
          }),
        ),
        copias_identicas: z.array(z.string()),
      }),
    ),
    caducados: z.number().int(),
    duplicados: z.number().int(),
    protegidos: z.number().int(),
  },
  async ejecutar(_argumentos, contexto) {
    const inventario = await crearInventario(contexto);
    if (inventario.carpetas_revisadas.length === 0) {
      return {
        texto: [
          'No hay carpetas permitidas configuradas, así que no he buscado nada.',
          `Para que busque copias de certificados, añade las carpetas que quieras revisar (por ejemplo, Documentos y Descargas) en «carpetas_permitidas» del archivo de configuración: ${contexto.configuracion.ruta}`,
        ].join('\n'),
        datos: { carpetas_revisadas: [], archivos: [], caducados: 0, duplicados: 0, protegidos: 0 },
      };
    }

    const porId = new Map(inventario.certificados.map((c) => [c.id, c]));
    const archivos = inventario.archivos.map((a) => ({
      ruta: a.ruta,
      tamano: a.tamano,
      modificado: a.modificado,
      valido: a.valido,
      protegido: a.certificados.length === 0 && a.valido,
      certificados: a.certificados.flatMap((id) => {
        const c = porId.get(id);
        if (!c) return [];
        const r = resumir(c, false, contexto.ahora);
        return [
          {
            id,
            titular: nombreCorto(r),
            caduca: r.caduca,
            caducado: r.dias_restantes < 0,
            instalado: c.ubicaciones.some((u) => u.tipo !== 'archivo'),
          },
        ];
      }),
      copias_identicas: inventario.archivos
        .filter((otro) => otro !== a && otro.huella_archivo === a.huella_archivo)
        .map((otro) => otro.ruta),
    }));

    const caducados = archivos.filter((a) => a.certificados.some((c) => c.caducado)).length;
    const duplicados = archivos.filter((a) => a.copias_identicas.length > 0).length;
    const protegidos = archivos.filter((a) => a.protegido).length;

    const lineas = [
      `He revisado ${inventario.carpetas_revisadas.length} carpeta${inventario.carpetas_revisadas.length === 1 ? '' : 's'} y he encontrado ${archivos.length} archivo${archivos.length === 1 ? '' : 's'} .pfx/.p12.`,
    ];
    for (const a of archivos) {
      lineas.push('', `- ${a.ruta} (${fecha(a.modificado)})`);
      if (!a.valido) lineas.push('  No es un archivo de certificado válido o está dañado.');
      else if (a.protegido) {
        lineas.push(
          '  Protegido con contraseña: no se puede ver qué certificado contiene sin abrirlo.',
        );
      }
      for (const c of a.certificados) {
        const r = porId.get(c.id);
        const dias = r ? resumir(r, false, contexto.ahora).dias_restantes : 0;
        lineas.push(
          `  [${c.id}] ${c.titular}: ${textoPlazo(dias)}${c.instalado ? '; también está instalado en el equipo' : ''}.`,
        );
      }
      if (a.copias_identicas.length > 0)
        lineas.push(`  Es idéntico a: ${a.copias_identicas.join(', ')}.`);
    }
    if (caducados > 0) {
      lineas.push(
        '',
        `${caducados} archivo${caducados === 1 ? ' contiene' : 's contienen'} certificados caducados: ya no sirven y puedes borrarlos tú si quieres.`,
      );
    }
    return {
      texto: lineas.join('\n'),
      datos: {
        carpetas_revisadas: inventario.carpetas_revisadas,
        archivos,
        caducados,
        duplicados,
        protegidos,
      },
    };
  },
});
