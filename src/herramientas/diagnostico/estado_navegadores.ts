import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { esModuloDnie, perfilesFirefox } from '../../nucleo/firefox.js';
import { type Contexto, definirHerramienta } from '../tipos.js';
import {
  esquemaComprobacion,
  Informe,
  type ResultadoComprobacion,
  textoComprobacion,
} from './comun.js';

const esquemaDatos = {
  comprobacion: esquemaComprobacion,
  navegadores: z.array(
    z.object({
      id: z.enum(['chrome', 'edge', 'firefox', 'safari']),
      nombre: z.string(),
      instalado: z.boolean(),
      version: z.string().optional(),
      usa_almacen_sistema: z.boolean(),
    }),
  ),
  protocolo_afirma: z.boolean().nullable(),
  raiz_autofirma_instalada: z.boolean().nullable(),
  perfiles_firefox: z.array(
    z.object({
      nombre: z.string(),
      predeterminado: z.boolean(),
      modulo_dnie: z.boolean(),
      raices_del_sistema: z.boolean().nullable(),
      certificados_del_sistema: z.boolean().nullable(),
    }),
  ),
};

type DatosNavegadores = Omit<z.infer<z.ZodObject<typeof esquemaDatos>>, 'comprobacion'>;

export async function comprobarNavegadores(
  contexto: Contexto,
): Promise<ResultadoComprobacion<DatosNavegadores>> {
  const informe = new Informe('navegadores', 'Navegadores');
  const { plataforma } = contexto;
  const [sistema, ubicacion] = await Promise.all([
    plataforma.navegadores(),
    plataforma.localizarAutofirma(),
  ]);

  const datos: DatosNavegadores = {
    navegadores: sistema.navegadores,
    protocolo_afirma: sistema.protocolo_afirma,
    raiz_autofirma_instalada: null,
    perfiles_firefox: [],
  };

  const instalados = sistema.navegadores.filter((n) => n.instalado);
  for (const navegador of instalados) {
    informe.detalle(
      `${navegador.nombre}${navegador.version ? ` ${navegador.version}` : ''}: ${
        navegador.usa_almacen_sistema
          ? 'usa los certificados del sistema.'
          : 'usa su propio almacén de certificados.'
      }`,
    );
  }

  if (sistema.protocolo_afirma === false) {
    informe.marcar('rojo', 'protocolo_afirma');
    informe.detalle(
      'El sistema no sabe abrir AutoFirma desde los enlaces de las sedes («afirma://»).',
    );
  } else if (sistema.protocolo_afirma === true) {
    informe.detalle('Los enlaces de las sedes («afirma://») abren AutoFirma.');
  }

  // El certificado que crea AutoFirma al instalarse debe estar entre los de confianza.
  if (ubicacion?.certificado_raiz_local) {
    try {
      const der = await readFile(ubicacion.certificado_raiz_local);
      const huella = createHash('sha1').update(der).digest('hex').toUpperCase();
      const raices = await plataforma.raices();
      datos.raiz_autofirma_instalada = raices.some(
        (r) => r.sha1 === huella && r.almacen.startsWith('Raíz'),
      );
      if (datos.raiz_autofirma_instalada) {
        informe.detalle('El certificado propio de AutoFirma está instalado como de confianza.');
      } else {
        informe.marcar('ambar', 'raiz_autofirma_no_instalada');
        informe.detalle('El certificado propio de AutoFirma no está entre los de confianza.');
      }
    } catch {
      informe.detalle('No se ha podido comprobar el certificado propio de AutoFirma.');
    }
  }

  const firefox = sistema.navegadores.find((n) => n.id === 'firefox');
  if (firefox?.instalado) {
    const perfiles = await perfilesFirefox(plataforma.carpetaPerfilesFirefox());
    datos.perfiles_firefox = perfiles.map((p) => ({
      nombre: p.nombre,
      predeterminado: p.predeterminado,
      modulo_dnie: p.modulos.some(esModuloDnie),
      raices_del_sistema: p.raices_del_sistema,
      certificados_del_sistema: p.certificados_del_sistema,
    }));
    if (perfiles.length > 0 && !datos.perfiles_firefox.some((p) => p.modulo_dnie)) {
      // En Windows y macOS, Firefox puede usar los certificados del sistema sin módulo
      // (preferencia security.osclientcerts.autoload). Solo es un problema seguro si
      // esa vía está desactivada o en Linux, donde no existe.
      const sinViaDelSistema =
        plataforma.sistema === 'linux' ||
        datos.perfiles_firefox.every((p) => p.certificados_del_sistema === false);
      if (sinViaDelSistema) {
        informe.marcar('ambar', 'firefox_sin_dnie');
        informe.detalle(
          'Firefox no tiene cargado el módulo del DNIe en ningún perfil (solo importa si usas el DNIe en Firefox).',
        );
      } else {
        informe.detalle(
          'Firefox no tiene cargado el módulo del DNIe, aunque puede usar los certificados del sistema. Si al entrar en una sede no te ofrece el DNIe, carga el módulo (guía «firefox_sin_dnie»).',
        );
      }
    }
  }

  const resumen =
    instalados.length === 0
      ? 'No se ha encontrado ningún navegador compatible.'
      : `${instalados.map((n) => n.nombre).join(', ')}.`;
  return { comprobacion: informe.cerrar(resumen), datos };
}

export const estadoNavegadores = definirHerramienta({
  nombre: 'estado_navegadores',
  titulo: 'Navegadores y AutoFirma',
  descripcion:
    'Comprueba si Chrome, Edge y Firefox están instalados y preparados para AutoFirma: si los enlaces de las sedes abren AutoFirma, si el certificado propio de AutoFirma es de confianza y si Firefox tiene cargado el módulo del DNIe. ' +
    'De Firefox solo lee la lista de perfiles, sus módulos de seguridad y dos preferencias; nunca el historial ni las contraseñas. No se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: esquemaDatos,
  async ejecutar(_argumentos, contexto) {
    const { comprobacion, datos } = await comprobarNavegadores(contexto);
    return { texto: textoComprobacion(comprobacion), datos: { comprobacion, ...datos } };
  },
});
