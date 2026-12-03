import { z } from 'zod';
import { ErrorExplicado } from '../../nucleo/errores.js';
import {
  esquemaNombrePerfil,
  esquemaOpcionesFirma,
  esquemaOpcionesPdf,
  guardarOpcionesFirma,
  leerOpcionesFirma,
  type OpcionesFirma,
  opcionesPorDefecto,
  rutaOpcionesFirma,
} from '../../nucleo/firma/opciones.js';
import { textoPagina } from '../../nucleo/firma/plan.js';
import type { Contexto } from '../tipos.js';
import { definirHerramienta } from '../tipos.js';
import { imagenRubrica } from './comun.js';

/**
 * Herramientas de configuración de la firma. Guardan las preferencias en
 * «opciones-firma.json», nunca en el archivo de configuración. No firman nada ni
 * se conectan a internet. Llamadas sin argumentos, muestran los valores actuales.
 */

const GUARDA =
  'Guarda la preferencia en «opciones-firma.json» (no en la configuración); sin argumentos, solo muestra los valores actuales. No firma nada ni se conecta a internet.';

async function actualizar(
  contexto: Contexto,
  cambiar: (o: OpcionesFirma) => OpcionesFirma,
): Promise<OpcionesFirma> {
  const ruta = rutaOpcionesFirma(contexto.configuracion);
  const datos = await leerOpcionesFirma(ruta);
  const nuevas = esquemaOpcionesFirma.parse(cambiar(structuredClone(datos.actuales)));
  await guardarOpcionesFirma(ruta, { ...datos, actuales: nuevas });
  return nuevas;
}

function sinDefinir<T extends object>(valores: T): boolean {
  return Object.values(valores).every((v) => v === undefined);
}

const MODOS_CADES: Record<OpcionesFirma['cades_modo'], string> = {
  implicita: 'implícita (el documento dentro de la firma)',
  explicita: 'explícita (el documento aparte)',
};

const MODOS_XADES: Record<OpcionesFirma['xades_modo'], string> = {
  automatico: 'automática (envuelta para XML, envolvente para lo demás)',
  envuelta: 'envuelta',
  envolvente: 'envolvente',
  separada: 'separada',
};

export function textoOpciones(o: OpcionesFirma): string[] {
  const pdf = o.pdf;
  return [
    `PDF: firma ${pdf.visible ? `visible con estilo ${pdf.estilo} en ${textoPagina(pdf.pagina)}, recuadro (${pdf.posicion.x1}, ${pdf.posicion.y1})–(${pdf.posicion.x2}, ${pdf.posicion.y2})` : 'invisible'}; ${pdf.pades_estandar ? 'PAdES estándar' : 'formato clásico de Acrobat'}${pdf.motivo ? `; motivo «${pdf.motivo}»` : ''}${pdf.lugar ? `; lugar «${pdf.lugar}»` : ''}${pdf.texto ? `; texto «${pdf.texto}»` : ''}${pdf.imagen ? '; con imagen de rúbrica' : ''}.`,
    `CAdES: ${MODOS_CADES[o.cades_modo]}. XAdES: ${MODOS_XADES[o.xades_modo]}. Algoritmo: ${o.algoritmo.toUpperCase()}.`,
    `Sello de tiempo: ${o.sello.activo && o.sello.url ? `activo (${new URL(o.sello.url).host}${o.sello.politica ? `, política ${o.sello.politica}` : ', falta la política'})` : 'no'}.`,
    `Política de firma de la Administración: ${o.politica_age ? 'sí' : 'no'}.`,
  ];
}

const salidaOpciones = { opciones: esquemaOpcionesFirma, texto: z.array(z.string()) };

export const opcionesPdf = definirHerramienta({
  nombre: 'opciones_pdf',
  titulo: 'Opciones de la firma en PDF',
  descripcion: `Configura cómo se firman los PDF: firma visible o invisible, página, posición, estilo (tinta, moderno o sencillo), texto, imagen de rúbrica (JPEG dentro de una carpeta permitida), motivo, lugar y contacto. ${GUARDA}`,
  tipo: 'configuracion',
  usa_red: false,
  entrada: {
    visible: z
      .boolean()
      .optional()
      .describe('Firma visible en la página (true) o invisible (false).'),
    pagina: esquemaOpcionesPdf.shape.pagina
      .unwrap()
      .optional()
      .describe('Página: «1» primera, «-1» última, «all» todas, o listas como «1,3» o «2-4».'),
    posicion: esquemaOpcionesPdf.shape.posicion
      .unwrap()
      .optional()
      .describe(
        'Recuadro en puntos desde la esquina inferior izquierda (un A4 mide 595 × 842): x1, y1, x2, y2.',
      ),
    estilo: esquemaOpcionesPdf.shape.estilo
      .unwrap()
      .optional()
      .describe(
        '«tinta» (por defecto): una pluma estilográfica, una mancha de tinta y un trazo caligráfico en naranja, mostaza y verde, sin recuadro. «moderno»: letra Helvética sobre un fondo claro con borde fino y una plumilla tenue. «sencillo»: la misma letra, sin fondo. Si hay imagen de rúbrica, se usa la rúbrica en lugar del fondo.',
      ),
    texto: esquemaOpcionesPdf.shape.texto.describe(
      'Texto propio de la firma visible, con saltos de línea si quieres. Admite $$SUBJECTCN$$ (nombre del firmante), $$SIGNDATE=dd/MM/yyyy HH:mm$$ (fecha), $$REASON$$ (motivo) y $$LOCATION$$ (lugar). Sin texto propio: «Firmado digitalmente por», el nombre, la fecha y, si los hay, el motivo y el lugar. Un texto vacío («») vuelve al texto por defecto.',
    ),
    tamano_letra: esquemaOpcionesPdf.shape.tamano_letra.describe('Tamaño de la letra (6 a 30).'),
    imagen: esquemaOpcionesPdf.shape.imagen.describe(
      'Ruta de una imagen JPEG de la rúbrica, dentro de una carpeta permitida.',
    ),
    motivo: esquemaOpcionesPdf.shape.motivo.describe(
      'Motivo de la firma (por ejemplo, «Conforme»).',
    ),
    lugar: esquemaOpcionesPdf.shape.lugar.describe('Lugar de la firma (por ejemplo, «Madrid»).'),
    contacto: esquemaOpcionesPdf.shape.contacto.describe(
      'Contacto del firmante (por ejemplo, un correo).',
    ),
    pades_estandar: z
      .boolean()
      .optional()
      .describe(
        'true: PAdES estándar (recomendado). false: el formato clásico de Acrobat (adbe.pkcs7.detached).',
      ),
    restablecer: z
      .boolean()
      .default(false)
      .describe('Vuelve a los valores por defecto de las opciones de PDF.'),
  },
  salida: salidaOpciones,
  async ejecutar({ restablecer, ...cambios }, contexto) {
    if (!restablecer && sinDefinir(cambios)) {
      const { actuales } = await leerOpcionesFirma(rutaOpcionesFirma(contexto.configuracion));
      return {
        texto: textoOpciones(actuales).join('\n'),
        datos: { opciones: actuales, texto: textoOpciones(actuales) },
      };
    }
    const nuevas = await actualizar(contexto, (o) => {
      if (restablecer) o.pdf = opcionesPorDefecto().pdf;
      const pdf = o.pdf as Record<string, unknown>;
      for (const [clave, valor] of Object.entries(cambios)) {
        // Un texto vacío quita ese valor (por ejemplo, para volver al texto por defecto).
        if (valor === '') delete pdf[clave];
        else if (valor !== undefined) pdf[clave] = valor;
      }
      return o;
    });
    // La imagen se comprueba al guardarla: JPEG y dentro de una carpeta permitida.
    if (cambios.imagen)
      await imagenRubrica({ ...nuevas, pdf: { ...nuevas.pdf, visible: true } }, contexto);
    const texto = textoOpciones(nuevas);
    return {
      texto: ['Opciones de PDF guardadas.', ...texto].join('\n'),
      datos: { opciones: nuevas, texto },
    };
  },
});

export const opcionesCadesXades = definirHerramienta({
  nombre: 'opciones_cades_xades',
  titulo: 'Opciones de las firmas CAdES y XAdES',
  descripcion: `Configura las firmas CAdES (implícita, con el documento dentro, o explícita, aparte) y XAdES (envuelta, envolvente o separada), y el algoritmo de huella (SHA-256, SHA-384 o SHA-512). ${GUARDA}`,
  tipo: 'configuracion',
  usa_red: false,
  entrada: {
    cades_modo: z
      .enum(['implicita', 'explicita'])
      .optional()
      .describe('«implicita»: el documento va dentro de la firma. «explicita»: va aparte.'),
    xades_modo: z
      .enum(['automatico', 'envuelta', 'envolvente', 'separada'])
      .optional()
      .describe(
        '«envuelta»: la firma dentro del XML; «envolvente»: el documento dentro de la firma; «separada»: los dos en el mismo archivo, uno al lado del otro; «automatico»: envuelta para XML y envolvente para lo demás.',
      ),
    algoritmo: z
      .enum(['sha256', 'sha384', 'sha512'])
      .optional()
      .describe('Algoritmo de huella de la firma.'),
  },
  salida: salidaOpciones,
  async ejecutar(cambios, contexto) {
    if (sinDefinir(cambios)) {
      const { actuales } = await leerOpcionesFirma(rutaOpcionesFirma(contexto.configuracion));
      return {
        texto: textoOpciones(actuales).join('\n'),
        datos: { opciones: actuales, texto: textoOpciones(actuales) },
      };
    }
    const nuevas = await actualizar(contexto, (o) => ({
      ...o,
      ...(cambios.cades_modo ? { cades_modo: cambios.cades_modo } : {}),
      ...(cambios.xades_modo ? { xades_modo: cambios.xades_modo } : {}),
      ...(cambios.algoritmo ? { algoritmo: cambios.algoritmo } : {}),
    }));
    const texto = textoOpciones(nuevas);
    return {
      texto: ['Opciones guardadas.', ...texto].join('\n'),
      datos: { opciones: nuevas, texto },
    };
  },
});

export const opcionesSelloTiempo = definirHerramienta({
  nombre: 'opciones_sello_tiempo',
  titulo: 'Sello de tiempo al firmar',
  descripcion:
    'Configura una autoridad de sellado de tiempo para que AutoFirma añada un sello a las firmas PAdES y CAdES (AutoFirma no lo admite en XAdES desde la línea de órdenes). Hace falta su dirección y su política (OID), que da la propia autoridad; este servidor no guarda usuarios ni contraseñas de sellado. ' +
    'Cuando está activo, al firmar AutoFirma envía a esa autoridad la huella de la firma (no el documento). ' +
    GUARDA,
  tipo: 'configuracion',
  usa_red: false,
  entrada: {
    activo: z.boolean().optional().describe('Activa o desactiva el sello de tiempo.'),
    url: z
      .string()
      .url()
      .max(500)
      .optional()
      .describe('Dirección del servicio de sellado (https://…).'),
    politica: z
      .string()
      .regex(/^\d+(\.\d+)+$/)
      .optional()
      .describe(
        'Política de sellado de la autoridad (un OID como 1.3.4.6.1.3.4.6). Te la da la propia autoridad.',
      ),
  },
  salida: salidaOpciones,
  async ejecutar(cambios, contexto) {
    if (sinDefinir(cambios)) {
      const { actuales } = await leerOpcionesFirma(rutaOpcionesFirma(contexto.configuracion));
      return {
        texto: textoOpciones(actuales).join('\n'),
        datos: { opciones: actuales, texto: textoOpciones(actuales) },
      };
    }
    const nuevas = await actualizar(contexto, (o) => ({
      ...o,
      sello: {
        activo: cambios.activo ?? o.sello.activo,
        url: cambios.url ?? o.sello.url,
        politica: cambios.politica ?? o.sello.politica,
      },
    }));
    if (nuevas.sello.activo && !nuevas.sello.url) {
      throw new ErrorExplicado(
        'Para activar el sello de tiempo hace falta la dirección de la autoridad.',
        'Indica «url» con la dirección del servicio de sellado.',
      );
    }
    const texto = textoOpciones(nuevas);
    return {
      texto: ['Opciones de sello guardadas.', ...texto].join('\n'),
      datos: { opciones: nuevas, texto },
    };
  },
});

export const politicaFirma = definirHerramienta({
  nombre: 'politica_firma',
  titulo: 'Política de firma de la Administración',
  descripcion:
    'Activa o desactiva la política de firma de la Administración General del Estado (la que AutoFirma llama «FirmaAGE», versión 1.9), que algunos trámites exigen. Se aplica a las firmas PAdES, CAdES y XAdES; en XAdES, AutoFirma usa entonces la firma separada o envuelta. Al firmar, se comprueba que la firma la lleva. ' +
    GUARDA,
  tipo: 'configuracion',
  usa_red: false,
  entrada: {
    activar: z
      .boolean()
      .optional()
      .describe('true para aplicarla en las próximas firmas; false para quitarla.'),
  },
  salida: salidaOpciones,
  async ejecutar({ activar }, contexto) {
    if (activar === undefined) {
      const { actuales } = await leerOpcionesFirma(rutaOpcionesFirma(contexto.configuracion));
      return {
        texto: textoOpciones(actuales).join('\n'),
        datos: { opciones: actuales, texto: textoOpciones(actuales) },
      };
    }
    const nuevas = await actualizar(contexto, (o) => ({ ...o, politica_age: activar }));
    const texto = textoOpciones(nuevas);
    return {
      texto: [
        `Política de firma de la Administración ${activar ? 'activada' : 'desactivada'}.`,
        ...texto,
      ].join('\n'),
      datos: { opciones: nuevas, texto },
    };
  },
});

export const perfiles = definirHerramienta({
  nombre: 'perfiles',
  titulo: 'Perfiles de firma',
  descripcion:
    'Guarda las opciones de firma actuales con un nombre («factura», «contrato», «trámite AEAT»), las recupera, las lista o borra un perfil. Los perfiles se usan con el argumento «perfil» de firmar, cofirmar, contrafirmar, firmar_lote y simular_firma. ' +
    'Se guardan en «opciones-firma.json»; no firma nada ni se conecta a internet.',
  tipo: 'configuracion',
  usa_red: false,
  entrada: {
    accion: z
      .enum(['listar', 'guardar', 'usar', 'borrar'])
      .default('listar')
      .describe(
        '«guardar»: guarda las opciones actuales con ese nombre; «usar»: copia el perfil a las opciones actuales; «borrar»: lo quita; «listar»: los muestra.',
      ),
    nombre: esquemaNombrePerfil
      .optional()
      .describe('Nombre del perfil (letras, números, espacios y guiones).'),
  },
  salida: {
    perfiles: z.array(z.object({ nombre: z.string(), resumen: z.array(z.string()) })),
    mensaje: z.string(),
  },
  async ejecutar({ accion, nombre }, contexto) {
    const ruta = rutaOpcionesFirma(contexto.configuracion);
    const datos = await leerOpcionesFirma(ruta);
    const buscar = () =>
      Object.keys(datos.perfiles).find((n) => n.toLowerCase() === (nombre ?? '').toLowerCase());
    let mensaje = '';
    if (accion !== 'listar') {
      if (!nombre) throw new ErrorExplicado('Falta el nombre del perfil.', 'Indica «nombre».');
      const existente = buscar();
      if (accion === 'guardar') {
        datos.perfiles[existente ?? nombre] = datos.actuales;
        mensaje = `Perfil «${existente ?? nombre}» guardado con las opciones actuales.`;
      } else if (!existente) {
        throw new ErrorExplicado(
          `No existe el perfil «${nombre}».`,
          'Mira los perfiles con «listar».',
        );
      } else if (accion === 'usar') {
        datos.actuales = datos.perfiles[existente] ?? datos.actuales;
        mensaje = `Ahora las opciones actuales son las del perfil «${existente}».`;
      } else {
        delete datos.perfiles[existente];
        mensaje = `Perfil «${existente}» borrado.`;
      }
      await guardarOpcionesFirma(ruta, datos);
    }
    const lista = Object.entries(datos.perfiles).map(([n, o]) => ({
      nombre: n,
      resumen: textoOpciones(o),
    }));
    const lineas = [
      mensaje,
      lista.length ? 'Perfiles guardados:' : 'No hay perfiles guardados.',
    ].filter(Boolean);
    for (const p of lista) lineas.push(`• ${p.nombre}`, ...p.resumen.map((r) => `  ${r}`));
    return { texto: lineas.join('\n'), datos: { perfiles: lista, mensaje } };
  },
});
