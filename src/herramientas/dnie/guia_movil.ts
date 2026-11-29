import { z } from 'zod';
import { textoGuiaSimple } from '../../guias/certificados.js';
import { guiaMovilDnie } from '../../guias/movil.js';
import { definirHerramienta } from '../tipos.js';

export const dnieGuiaMovil = definirHerramienta({
  nombre: 'dnie_guia_movil',
  titulo: 'El DNIe y el móvil (NFC)',
  descripcion:
    'Explica cómo usar el móvil con NFC con el DNIe: como lector del ordenador (DNIeRemote, la solución oficial para Android, y si está instalada en este equipo), para firmar desde el propio móvil (apps oficiales de Android e iOS) o para recibir los avisos de caducidad. ' +
    'Solo información: no pide el CAN ni el PIN, no cambia nada y no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    situacion: z
      .enum(['lector_ordenador', 'firmar_en_movil', 'avisos_en_movil'])
      .default('lector_ordenador')
      .describe(
        '«lector_ordenador»: el móvil como lector del DNIe en el ordenador. «firmar_en_movil»: firmar desde el móvil. «avisos_en_movil»: recibir los avisos de caducidad en el móvil.',
      ),
  },
  salida: {
    titulo: z.string(),
    pasos: z.array(z.string()),
    enlaces: z.array(z.object({ texto: z.string(), url: z.string() })),
    dnie_remote_instalado: z.boolean().nullable(),
  },
  async ejecutar({ situacion }, contexto) {
    let instalado: boolean | null = null;
    if (situacion === 'lector_ordenador') {
      const programas = await contexto.plataforma.programasRelacionados().catch(() => null);
      instalado = programas ? programas.some((p) => /dnie\s*remote/i.test(p.nombre)) : null;
    }
    const guia = guiaMovilDnie(situacion, instalado);
    return { texto: textoGuiaSimple(guia), datos: { ...guia, dnie_remote_instalado: instalado } };
  },
});
