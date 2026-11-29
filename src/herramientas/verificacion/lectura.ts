import { z } from 'zod';
import { leerCertificado } from '../../nucleo/certificado.js';
import { definirHerramienta } from '../tipos.js';
import {
  argumentoArchivo,
  argumentoDatosCompletos,
  argumentoOriginal,
  detallesDe,
  esquemaFirmante,
  fechaHora,
  firmanteDe,
  NOMBRE_TIPO,
  nombreFirmante,
  textoFecha,
  textoIntegridad,
  URL_VALIDE,
  verificarArchivo,
} from './comun.js';

const TIPOS = ['firma', 'cofirma', 'contrafirma', 'sello_documento'] as const;
const NO_RED =
  'El documento tiene que estar en una carpeta permitida; no sale del equipo y no se conecta a internet.';

export const quienFirmo = definirHerramienta({
  nombre: 'quien_firmo',
  titulo: 'Quién firmó un documento',
  descripcion:
    'Dice quién firmó un documento (PDF, CAdES, XAdES, factura electrónica, Office u ODF): titular de cada certificado, cargo o representación si consta, autoridad emisora y fecha y hora de cada firma (indicando si la garantiza un sello de tiempo). ' +
    `No juzga si las firmas son válidas. ${NO_RED} Los datos personales salen enmascarados salvo que se pidan completos.`,
  tipo: 'lectura',
  usa_red: false,
  entrada: { archivo: argumentoArchivo, mostrar_datos_completos: argumentoDatosCompletos },
  salida: {
    documento: z.string(),
    firmantes: z.array(
      z.object({
        numero: z.number().int(),
        tipo: z.enum(TIPOS),
        firmante: esquemaFirmante.nullable(),
        fecha: z.string().nullable(),
        fecha_garantizada: z.boolean(),
        detalles: z.record(z.string(), z.string()),
      }),
    ),
  },
  async ejecutar({ archivo, mostrar_datos_completos }, contexto) {
    const { nombre, documento } = await verificarArchivo(archivo, undefined, contexto);
    const firmantes = documento.firmas.map((f) => {
      const garantizada = Boolean(f.sello?.fecha && f.sello.firma_valida);
      return {
        numero: f.numero,
        tipo: f.tipo,
        firmante: firmanteDe(f.certificado, mostrar_datos_completos),
        fecha: garantizada ? (f.sello?.fecha ?? null) : f.fecha_declarada,
        fecha_garantizada: garantizada,
        detalles: detallesDe(f, mostrar_datos_completos),
      };
    });
    const lineas = [
      `${nombre}: ${firmantes.length === 0 ? 'no tiene firmas.' : `${firmantes.length} firma(s).`}`,
      '',
    ];
    for (const [i, f] of firmantes.entries()) {
      const firma = documento.firmas[i];
      lineas.push(`${f.numero}. ${NOMBRE_TIPO[f.tipo]}: ${nombreFirmante(f.firmante)}`);
      if (f.firmante?.cargo) lineas.push(`   Cargo: ${f.firmante.cargo}`);
      if (f.detalles.cargo) lineas.push(`   Cargo declarado en la firma: ${f.detalles.cargo}`);
      if (f.firmante)
        lineas.push(`   Certificado: ${f.firmante.tipo}, emitido por ${f.firmante.emisor}`);
      if (firma) lineas.push(`   Fecha: ${textoFecha(firma)}`);
      if (f.detalles.razon) lineas.push(`   Motivo indicado: ${f.detalles.razon}`);
      if (f.detalles.lugar) lineas.push(`   Lugar indicado: ${f.detalles.lugar}`);
    }
    return { texto: lineas.join('\n'), datos: { documento: nombre, firmantes } };
  },
});

export const integridad = definirHerramienta({
  nombre: 'integridad',
  titulo: 'Si un documento ha cambiado después de firmarse',
  descripcion:
    'Comprueba si el contenido de un documento firmado se ha modificado después de cada firma, comparando su huella con la que se firmó. En los PDF dice además si hay cambios guardados después de la última firma. ' +
    `No juzga la validez de los certificados. ${NO_RED}`,
  tipo: 'lectura',
  usa_red: false,
  entrada: { archivo: argumentoArchivo, documento_original: argumentoOriginal },
  salida: {
    documento: z.string(),
    resultado: z.enum(['intacto', 'modificado', 'desconocido', 'sin_firmas']),
    firmas: z.array(
      z.object({
        numero: z.number().int(),
        integridad: z.enum(['intacto', 'modificado', 'desconocido']),
        cubre_todo: z.boolean().nullable(),
        motivo: z.string().nullable(),
      }),
    ),
    avisos: z.array(z.string()),
  },
  async ejecutar({ archivo, documento_original }, contexto) {
    const { nombre, documento } = await verificarArchivo(archivo, documento_original, contexto);
    const firmas = documento.firmas.map((f) => ({
      numero: f.numero,
      integridad: f.integridad,
      cubre_todo: f.cubre_todo,
      motivo: f.integridad === 'intacto' ? null : f.motivo,
    }));
    const resultado: 'intacto' | 'modificado' | 'desconocido' | 'sin_firmas' =
      firmas.length === 0
        ? 'sin_firmas'
        : firmas.some((f) => f.integridad === 'modificado')
          ? 'modificado'
          : firmas.every((f) => f.integridad === 'intacto')
            ? 'intacto'
            : 'desconocido';
    const lineas = [
      resultado === 'intacto'
        ? `🟢 ${nombre}: no ha cambiado desde que se firmó.`
        : resultado === 'modificado'
          ? `🔴 ${nombre}: HA CAMBIADO después de firmarse.`
          : resultado === 'sin_firmas'
            ? `${nombre}: no tiene firmas.`
            : `🟡 ${nombre}: no se ha podido comprobar del todo.`,
      ...documento.firmas.map(
        (f) =>
          `- ${NOMBRE_TIPO[f.tipo]} ${f.numero}: ${textoIntegridad(f)}${f.integridad !== 'intacto' && f.motivo ? ` (${f.motivo})` : ''}.`,
      ),
      ...documento.avisos.map((a) => `Aviso: ${a}`),
    ];
    return {
      texto: lineas.join('\n'),
      datos: { documento: nombre, resultado, firmas, avisos: documento.avisos },
    };
  },
});

export const selloTiempo = definirHerramienta({
  nombre: 'sello_tiempo',
  titulo: 'Sello de tiempo de las firmas',
  descripcion:
    'Dice si cada firma de un documento lleva sello de tiempo, de qué autoridad, qué fecha y hora certifica y si el sello es correcto (firma de la autoridad y que corresponde a esa firma). También los sellos de tiempo de documento de los PDF. ' +
    `No consulta la lista de confianza de la autoridad de sellado. ${NO_RED}`,
  tipo: 'lectura',
  usa_red: false,
  entrada: { archivo: argumentoArchivo },
  salida: {
    documento: z.string(),
    firmas: z.array(
      z.object({
        numero: z.number().int(),
        tiene_sello: z.boolean(),
        fecha: z.string().nullable(),
        autoridad: z.string().nullable(),
        correcto: z.boolean().nullable(),
        motivo: z.string().nullable(),
      }),
    ),
  },
  async ejecutar({ archivo }, contexto) {
    const { nombre, documento } = await verificarArchivo(archivo, undefined, contexto);
    const firmas = documento.firmas.map((f) => {
      const s = f.sello;
      let autoridad: string | null = null;
      if (s?.certificado) {
        try {
          const info = leerCertificado(s.certificado);
          autoridad = info.titular.organizacion
            ? `${info.titular.nombre_comun} (${info.titular.organizacion})`
            : info.titular.nombre_comun;
        } catch {
          autoridad = null;
        }
      }
      return {
        numero: f.numero,
        tiene_sello: s !== null,
        fecha: s?.fecha ?? null,
        autoridad,
        correcto: s
          ? s.firma_valida === true && s.huella_coincide !== false
            ? true
            : s.firma_valida === false || s.huella_coincide === false
              ? false
              : null
          : null,
        motivo: s?.motivo ?? null,
      };
    });
    const lineas = [`${nombre}:`];
    for (const f of firmas) {
      if (!f.tiene_sello) {
        lineas.push(
          `- Firma ${f.numero}: sin sello de tiempo. Su fecha es la que declara el equipo del firmante.`,
        );
        continue;
      }
      const icono = f.correcto ? '🟢' : f.correcto === false ? '🔴' : '🟡';
      lineas.push(
        `${icono} Firma ${f.numero}: sello de ${f.autoridad ?? 'una autoridad desconocida'} con fecha ${f.fecha ? fechaHora(f.fecha) : 'desconocida'}${f.correcto ? ', correcto' : f.motivo ? ` (${f.motivo})` : ''}.`,
      );
    }
    if (firmas.length === 0) lineas.push('No tiene firmas.');
    return { texto: lineas.join('\n'), datos: { documento: nombre, firmas } };
  },
});

export const firmasMultiples = definirHerramienta({
  nombre: 'firmas_multiples',
  titulo: 'Orden de las firmas de un documento',
  descripcion:
    'Muestra el orden de las firmas de un documento: firmas, cofirmas (varias personas firman lo mismo), contrafirmas (firma sobre otra firma, como un visto bueno) y sellos de tiempo de documento, con quién y cuándo. ' +
    `No juzga si son válidas. ${NO_RED} Los datos personales salen enmascarados salvo que se pidan completos.`,
  tipo: 'lectura',
  usa_red: false,
  entrada: { archivo: argumentoArchivo, mostrar_datos_completos: argumentoDatosCompletos },
  salida: {
    documento: z.string(),
    firmas: z.array(
      z.object({
        numero: z.number().int(),
        tipo: z.enum(TIPOS),
        firma_de: z.number().int().nullable(),
        firmante: z.string(),
        fecha: z.string().nullable(),
      }),
    ),
  },
  async ejecutar({ archivo, mostrar_datos_completos }, contexto) {
    const { nombre, documento } = await verificarArchivo(archivo, undefined, contexto);
    const firmas = documento.firmas.map((f) => ({
      numero: f.numero,
      tipo: f.tipo,
      firma_de: f.firma_de,
      firmante: nombreFirmante(firmanteDe(f.certificado, mostrar_datos_completos)),
      fecha: f.sello?.fecha ?? f.fecha_declarada,
    }));
    const lineas = [`${nombre} (${documento.tipo}):`];
    for (const f of firmas) {
      const sangria = f.firma_de ? '      ' : '';
      lineas.push(
        `${sangria}${f.numero}. ${NOMBRE_TIPO[f.tipo]}${f.firma_de ? ` sobre la firma ${f.firma_de}` : ''}: ${f.firmante}${f.fecha ? ` · ${fechaHora(f.fecha)}` : ''}`,
      );
    }
    if (firmas.length === 0) lineas.push('No tiene firmas.');
    return { texto: lineas.join('\n'), datos: { documento: nombre, firmas } };
  },
});

export const enlaceValide = definirHerramienta({
  nombre: 'enlace_valide',
  titulo: 'Contrastar en VALIDe',
  descripcion:
    'Explica cómo comprobar una firma en VALIDe, el servicio oficial y gratuito de validación de firmas del Gobierno de España, para contrastar el resultado de este servidor. Solo devuelve texto: no sube ni envía ningún documento.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: { url: z.string(), pasos: z.array(z.string()) },
  async ejecutar() {
    const pasos = [
      `Abre ${URL_VALIDE} en tu navegador.`,
      'Elige la opción de validar una firma y sube el documento firmado (y, si la firma no lo lleva dentro, también el original).',
      'VALIDe te dirá si la firma es válida según los servicios oficiales de la Administración.',
      'Ten en cuenta que, al subirlo, el documento se envía a ese servicio. Este servidor no envía nada por ti.',
    ];
    return {
      texto: [
        'Para contrastar una firma con el servicio oficial VALIDe:',
        ...pasos.map((p, i) => `${i + 1}. ${p}`),
      ].join('\n'),
      datos: { url: URL_VALIDE, pasos },
    };
  },
});
