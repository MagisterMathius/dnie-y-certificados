import { z } from 'zod';
import { textoGuiaSimple } from '../../guias/certificados.js';
import { guiaPinDnie, guiaRenovarCertificadosDnie } from '../../guias/dnie.js';
import { definirHerramienta } from '../tipos.js';
import { certificadosDnie, diasCertificadosActuales, resumirDnie } from './comun.js';

const esquemaGuia = {
  titulo: z.string(),
  pasos: z.array(z.string()),
  enlaces: z.array(z.object({ texto: z.string(), url: z.string() })),
};

export const dnieGuiaRenovarCertificados = definirHerramienta({
  nombre: 'dnie_guia_renovar_certificados',
  titulo: 'Cómo renovar los certificados del DNIe',
  descripcion:
    'Explica, con los datos del portal oficial del DNIe, cómo renovar los certificados en un Punto de Actualización de una oficina de expedición: qué llevar, si hace falta cita y qué pasos seguir. ' +
    'Si el DNIe está en el lector, añade los días que les quedan (solo lee su parte pública). No pide PIN, no cambia nada y no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: { ...esquemaGuia, dias_restantes: z.number().int().nullable() },
  async ejecutar(_argumentos, contexto) {
    const { certificados } = await certificadosDnie(contexto).catch(() => ({ certificados: [] }));
    const dias = diasCertificadosActuales(resumirDnie(certificados, contexto));
    const guia = guiaRenovarCertificadosDnie(dias);
    return { texto: textoGuiaSimple(guia), datos: { ...guia, dias_restantes: dias } };
  },
});

export const dnieGuiaPin = definirHerramienta({
  nombre: 'dnie_guia_pin',
  titulo: 'Qué hacer con el PIN del DNIe',
  descripcion:
    'Explica, con los datos del portal oficial del DNIe, qué hacer si se olvida o se bloquea el PIN, cómo cambiarlo y qué hacer si se pierde el DNIe. ' +
    'Solo información: no pide, comprueba, guarda ni cambia el PIN, y no se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    situacion: z
      .enum(['general', 'olvidado', 'bloqueado', 'cambiar', 'perdido'])
      .default('general')
      .describe(
        'Qué le pasa a la persona: «olvidado» (no recuerda el PIN), «bloqueado» (tras varios intentos fallidos), «cambiar» (lo conoce y quiere otro), «perdido» (ha perdido el DNIe o se lo han robado) o «general».',
      ),
  },
  salida: esquemaGuia,
  async ejecutar({ situacion }) {
    const guia = guiaPinDnie(situacion);
    return { texto: textoGuiaSimple(guia), datos: guia };
  },
});
