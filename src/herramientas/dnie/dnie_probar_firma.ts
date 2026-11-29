import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { URL_DESCARGA_AUTOFIRMA } from '../../guias/reparacion.js';
import {
  argumentosFirmaCades,
  ejecutarAutofirmaConVentanas,
  TIEMPO_FIRMA_MS,
} from '../../nucleo/autofirma.js';
import { leerCertificado } from '../../nucleo/certificado.js';
import { leerFirmaCms } from '../../nucleo/cms.js';
import { ErrorExplicado, textoDeError } from '../../nucleo/errores.js';
import type { CertificadoInventario } from '../../nucleo/inventario.js';
import { anotarFirma, rutaRegistroFirmas } from '../../nucleo/registro-firmas.js';
import { esquemaResumen, fecha, nombreCorto, resumir } from '../certificados/comun.js';
import { definirHerramienta } from '../tipos.js';

/** Texto de ejemplo: sin datos de la persona y sin ningún valor. */
export function textoDePrueba(ahora: Date): string {
  const hora = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
  return (
    `Firma de prueba hecha con DNIe y Certificados el ${fecha(ahora.toISOString())} a las ${hora}.\n` +
    'Este texto no tiene ningún valor: solo sirve para comprobar que la firma funciona.\n'
  );
}

const MINUTOS = TIEMPO_FIRMA_MS / 60_000;

export const dnieProbarFirma = definirHerramienta({
  nombre: 'dnie_probar_firma',
  titulo: 'Firma de prueba',
  descripcion:
    'Hace una firma de prueba (CAdES) de un texto de ejemplo con AutoFirma para comprobar que firmar funciona, y dice con qué certificado se ha firmado y si la firma es correcta. ' +
    'Abre en la pantalla de la persona la ventana de AutoFirma para elegir el certificado y, si hace falta, la del PIN: el PIN lo escribe la persona en esa ventana y nunca pasa por aquí. ' +
    'No firma ningún documento de la persona: el texto y la firma se crean en una carpeta temporal y se borran al terminar. ' +
    'Anota el intento en el registro local de firmas (fecha, resultado y certificado usado, sin contenido ni datos personales). No se conecta a internet.',
  tipo: 'accion',
  usa_red: false,
  entrada: {},
  salida: {
    firmada: z.boolean(),
    motivo: z.string().nullable(),
    firma_valida: z.boolean().nullable(),
    certificado: esquemaResumen.nullable(),
    es_dnie: z.boolean().nullable(),
    anotada_en_registro: z.boolean(),
  },
  async ejecutar(_argumentos, contexto) {
    const ubicacion = await contexto.plataforma.localizarAutofirma();
    if (!ubicacion) {
      throw new ErrorExplicado(
        'No encuentro AutoFirma instalado, y la firma de prueba se hace con AutoFirma.',
        `Puedes instalarlo desde ${URL_DESCARGA_AUTOFIRMA}.`,
      );
    }
    if (!ubicacion.linea_comandos && contexto.plataforma.sistema === 'macos') {
      throw new ErrorExplicado(
        'En macOS, AutoFirma no tiene un modo de línea de órdenes documentado, así que la firma de prueba no está disponible.',
        'Puedes comprobar que firmar funciona abriendo AutoFirma y firmando cualquier documento de prueba.',
      );
    }
    if (!ubicacion.linea_comandos) {
      throw new ErrorExplicado(
        `AutoFirma está en «${ubicacion.carpeta}», pero no encuentro su programa de línea de órdenes.`,
        `Reinstala AutoFirma desde ${URL_DESCARGA_AUTOFIRMA}.`,
      );
    }

    const carpeta = await mkdtemp(join(tmpdir(), 'dnie-y-certificados-prueba-'));
    const entrada = join(carpeta, 'texto-de-prueba.txt');
    const salida = join(carpeta, 'texto-de-prueba.csig');
    const contenido = Buffer.from(textoDePrueba(contexto.ahora), 'utf8');

    let firmada = false;
    let motivo: string | null = null;
    let firmaValida: boolean | null = null;
    let certificado: CertificadoInventario | null = null;
    try {
      await writeFile(entrada, contenido);
      const resultado = await ejecutarAutofirmaConVentanas(
        ubicacion.linea_comandos,
        argumentosFirmaCades(entrada, salida),
      );
      const firma = await readFile(salida).catch(() => null);
      if (firma && firma.length > 0) {
        firmada = true;
        const leida = leerFirmaCms(new Uint8Array(firma), contenido);
        const firmante = leida.firmantes[0];
        firmaValida = firmante?.firma_valida ?? null;
        if (firmante && firmante.firma_valida !== true && firmante.motivo) motivo = firmante.motivo;
        if (firmante?.certificado) {
          const info = leerCertificado(firmante.certificado);
          certificado = {
            id: info.huella_sha256.slice(0, 16),
            info,
            der: firmante.certificado,
            ubicaciones: [],
            tiene_clave_privada: true,
            en_tarjeta: info.origen === 'dnie',
            tecnico: false,
          };
        }
      } else if (resultado.agotado) {
        motivo = `Han pasado ${MINUTOS} minutos sin terminar la firma, así que la he cancelado.`;
      } else {
        motivo =
          'No se ha completado la firma: puede que se cancelara la ventana de AutoFirma o la del PIN, o que AutoFirma no encontrara ningún certificado.';
      }
    } catch (error) {
      if (!firmada) throw error;
      motivo = `Se ha firmado, pero no he podido leer la firma: ${textoDeError(error)}`;
    } finally {
      await rm(carpeta, { recursive: true, force: true });
    }

    // Registro local (principio «Transparente»): nunca guarda contenido ni datos personales.
    let anotada = true;
    try {
      await anotarFirma(rutaRegistroFirmas(contexto.configuracion), {
        fecha: contexto.ahora.toISOString(),
        operacion: 'prueba',
        formato: 'cades',
        resultado: firmada ? 'firmada' : 'no_completada',
        certificado: certificado
          ? {
              id: certificado.id,
              emisor: certificado.info.emisor.nombre_comun,
              uso_dnie: certificado.info.uso_dnie ?? null,
            }
          : null,
        documento: null,
        archivo_resultado: null,
      });
    } catch {
      anotada = false;
    }

    const resumen = certificado ? resumir(certificado, false, contexto.ahora) : null;
    const esDnie = certificado ? certificado.info.origen === 'dnie' : null;
    const lineas: string[] = [];
    if (!firmada) {
      lineas.push(`⚪ No se ha hecho la firma de prueba. ${motivo ?? ''}`.trim());
      lineas.push(
        '',
        'Si no ha aparecido ninguna ventana, revisa que AutoFirma funciona con el diagnóstico del equipo. Si el DNIe no aparecía en la lista, comprueba que el sistema lo detecta.',
      );
    } else {
      const icono = firmaValida === true ? '🟢' : firmaValida === false ? '🔴' : '🟡';
      lineas.push(
        `${icono} Firma de prueba hecha${resumen ? ` con ${nombreCorto(resumen)}` : ''}.`,
      );
      if (firmaValida === true)
        lineas.push('- La firma es correcta: cuadra con el texto y con el certificado.');
      else if (motivo) lineas.push(`- ${motivo}`);
      if (resumen)
        lineas.push(
          `- Certificado: [${resumen.id}] ${resumen.tipo_descripcion}, emitido por ${resumen.emisor}.`,
        );
      if (esDnie === false) {
        lineas.push(
          '- Este certificado no es del DNIe. Si querías probar el DNIe, repite la prueba y elige su certificado de firma.',
        );
      } else if (resumen?.uso_dnie === 'autenticacion') {
        lineas.push(
          '- Has usado el certificado de autenticación del DNIe. Para firmar documentos se usa el de firma.',
        );
      }
      lineas.push('- El texto de prueba y su firma ya se han borrado.');
    }
    lineas.push(
      '',
      anotada
        ? 'Anotado en el registro local de firmas (registro-firmas.jsonl, junto al archivo de configuración).'
        : 'No he podido anotarlo en el registro local de firmas.',
    );

    return {
      texto: lineas.join('\n'),
      datos: {
        firmada,
        motivo,
        firma_valida: firmaValida,
        certificado: resumen,
        es_dnie: esDnie,
        anotada_en_registro: anotada,
      },
    };
  },
});
