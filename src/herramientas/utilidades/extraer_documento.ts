import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { z } from 'zod';
import { ErrorExplicado } from '../../nucleo/errores.js';
import {
  detectarTipo,
  extraerDocumento as extraer,
  NOMBRE_FORMA,
  nombreExtraido,
} from '../../nucleo/extraer-documento.js';
import { rutaLibre } from '../../nucleo/firma/plan.js';
import {
  TAMANO_MAXIMO_DOCUMENTO,
  verificarDocumento,
} from '../../nucleo/verificacion/verificar.js';
import { archivoPermitido } from '../firma/comun.js';
import { definirHerramienta } from '../tipos.js';

/** «12 bytes», «3,4 KB», «1,2 MB». */
function tamanoLegible(bytes: number): string {
  const numero = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${numero(bytes / 1024)} KB`;
  return `${numero(bytes / 1024 / 1024)} MB`;
}

/**
 * Si el contenido sigue igual que cuando se firmó: `true` si todas las firmas cuadran,
 * `false` si alguna dice que ha cambiado y `null` si no se ha podido comprobar.
 * No mira certificados, revocación ni confianza: eso es verificar la firma.
 */
async function contenidoIntacto(datos: Uint8Array): Promise<boolean | null> {
  try {
    const { firmas } = await verificarDocumento(datos);
    if (firmas.some((f) => f.integridad === 'modificado')) return false;
    return firmas.length > 0 && firmas.every((f) => f.integridad === 'intacto') ? true : null;
  } catch {
    return null;
  }
}

export const extraerDocumento = definirHerramienta({
  nombre: 'extraer_documento',
  titulo: 'Sacar el documento de una firma',
  descripcion:
    'Saca el documento original que va dentro de una firma CAdES (.csig, .p7s, .p7m) o XAdES (.xsig, .xml) y lo guarda como un archivo nuevo en la misma carpeta, con «_extraido» en el nombre. Antes de crearlo pregunta a la persona en una ventana del sistema; si no pulsa «Sí», no se crea nada. Nunca sobrescribe ni cambia la firma. Dice también si el documento sigue igual que cuando se firmó, pero no comprueba el certificado, la revocación ni la confianza. No sirve para firmas separadas, que no llevan el documento dentro, ni para PDF, Office u ODF, donde el archivo ya es el documento. La firma tiene que estar en una carpeta permitida; no se conecta a internet.',
  tipo: 'modificacion',
  usa_red: false,
  entrada: {
    archivo: z
      .string()
      .min(1)
      .max(1024)
      .describe(
        'Ruta de la firma (.csig, .p7s, .p7m, .xsig o .xml). Tiene que estar dentro de una carpeta permitida.',
      ),
  },
  salida: {
    creado: z.boolean(),
    archivo: z.string().nullable(),
    firma: z.string(),
    formato_firma: z.enum(['CAdES', 'XAdES']),
    forma: z.enum(['implicita', 'envolvente', 'separada_interna', 'envuelta']),
    tipo_documento: z.string().nullable(),
    tamano_bytes: z.number().int(),
    huella_sha256: z.string(),
    contenido_intacto: z.boolean().nullable(),
    avisos: z.array(z.string()),
  },
  async ejecutar({ archivo }, contexto) {
    const ruta = await archivoPermitido(archivo, contexto);
    const nombreFirma = basename(ruta);
    if ((await stat(ruta)).size > TAMANO_MAXIMO_DOCUMENTO) {
      throw new ErrorExplicado(
        `«${nombreFirma}» es demasiado grande para abrirlo aquí (más de 50 MB).`,
        'Puedes sacar el documento abriendo la firma con AutoFirma.',
      );
    }
    const datos = new Uint8Array(await readFile(ruta));
    const extraido = extraer(datos);
    const tipo = detectarTipo(extraido.datos);
    const destino = await rutaLibre(join(dirname(ruta), nombreExtraido(nombreFirma, tipo)));
    const intacto = await contenidoIntacto(datos);
    const huella = createHash('sha256').update(extraido.datos).digest('hex');
    const tamano = tamanoLegible(extraido.datos.length);

    // Avisos sobre el archivo que se crea; el de integridad va aparte, con su icono.
    const otros: string[] = [];
    if (extraido.xml_reescrito) {
      otros.push(
        'El documento es XML y se escribe de nuevo a partir de la firma: el contenido es el mismo, pero los espacios o la primera línea pueden no ser idénticos al archivo original, así que su huella puede no coincidir con la de ese archivo.',
      );
    }
    if (extraido.partes > 1) {
      otros.push(
        `La firma cubre ${extraido.partes} partes; se saca la primera, como hace AutoFirma.`,
      );
    }
    if (!tipo?.seguro) {
      otros.push(
        `No reconozco el tipo de documento por su contenido; se guarda con la extensión «${extname(destino)}».`,
      );
    }
    const avisos = [
      ...(intacto === false
        ? ['El documento no coincide con lo que se firmó: ha cambiado después de firmar.']
        : []),
      ...otros,
    ];

    const datosComunes = {
      firma: nombreFirma,
      formato_firma: extraido.formato,
      forma: extraido.forma,
      tipo_documento: tipo?.descripcion ?? null,
      tamano_bytes: extraido.datos.length,
      huella_sha256: huella,
      contenido_intacto: intacto,
      avisos,
    };
    const detalles = [
      `- Tipo de firma: ${NOMBRE_FORMA[extraido.forma]}.`,
      `- Huella SHA-256 del documento: ${huella}`,
      intacto === true
        ? '- 🟢 El documento es el mismo que se firmó.'
        : intacto === false
          ? '- 🔴 El documento NO es el que se firmó: ha cambiado después de firmar.'
          : '- ⚪ No he podido comprobar si el documento es el mismo que se firmó.',
      ...otros.map((a) => `- ${a}`),
      '- Sacar el documento no comprueba quién firmó ni si su certificado era válido: eso se hace verificando la firma.',
    ];

    const confirmado = await contexto.plataforma.confirmar(
      'DNIe y Certificados: sacar documento',
      `Se va a crear el archivo «${basename(destino)}» (${tipo?.descripcion ?? 'tipo desconocido'}, ${tamano}) con el documento que va dentro de la firma «${nombreFirma}», en la misma carpeta.\n\nLa firma no se cambia.${intacto === false ? '\n\nAviso: el documento NO coincide con lo que se firmó.' : ''}\n\n¿Quieres crearlo?`,
    );
    if (!confirmado) {
      return {
        texto: [
          `No he creado el archivo: no se ha pulsado «Sí» en la ventana de confirmación (o no se ha podido mostrar). La firma «${nombreFirma}» lleva dentro un documento (${tipo?.descripcion ?? 'tipo desconocido'}, ${tamano}).`,
          ...detalles,
        ].join('\n'),
        datos: { creado: false, archivo: null, ...datosComunes },
      };
    }
    // «wx»: falla si el archivo apareció entre medias, así nunca se sobrescribe nada.
    await writeFile(destino, extraido.datos, { flag: 'wx' });
    return {
      texto: [
        `He sacado el documento de «${nombreFirma}» y lo he guardado como «${basename(destino)}» (${tipo?.descripcion ?? 'tipo desconocido'}, ${tamano}), en la misma carpeta. La firma no se ha tocado.`,
        ...detalles,
      ].join('\n'),
      datos: { creado: true, archivo: basename(destino), ...datosComunes },
    };
  },
});
