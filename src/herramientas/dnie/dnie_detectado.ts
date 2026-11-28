import { z } from 'zod';
import { URL_DNIE_REMOTE } from '../../guias/dnie.js';
import { textoDeError } from '../../nucleo/errores.js';
import { ICONO, SEMAFOROS, type Semaforo } from '../diagnostico/comun.js';
import { comprobarLector } from '../diagnostico/estado_lector.js';
import { definirHerramienta } from '../tipos.js';
import { certificadosDnie, nombreUso, resumirDnie } from './comun.js';

const ESTADOS = [
  'listo',
  'certificados_sin_lector',
  'sin_certificados_visibles',
  'inutilizable',
  'tarjeta_no_reconocida',
  'tarjeta_no_responde',
  'sin_dnie',
  'sin_lector',
  'no_comprobado',
] as const;
type EstadoDnie = (typeof ESTADOS)[number];

const SEMAFORO_DE: Record<EstadoDnie, Semaforo> = {
  listo: 'verde',
  certificados_sin_lector: 'verde',
  sin_certificados_visibles: 'ambar',
  inutilizable: 'rojo',
  tarjeta_no_reconocida: 'ambar',
  tarjeta_no_responde: 'rojo',
  sin_dnie: 'ambar',
  sin_lector: 'ambar',
  no_comprobado: 'gris',
};

const RESUMEN_DE: Record<EstadoDnie, string> = {
  listo: 'Hay un DNIe en el lector y el sistema ve sus certificados.',
  certificados_sin_lector:
    'El sistema ve certificados del DNIe, aunque no detecto la tarjeta en ningún lector (puede pasar si usas el móvil como lector con DNIeRemote).',
  sin_certificados_visibles:
    'Hay un DNIe en el lector, pero el sistema todavía no ve sus certificados.',
  inutilizable: 'Hay un DNIe en el lector, pero la propia tarjeta indica que está inutilizada.',
  tarjeta_no_reconocida: 'Hay una tarjeta en el lector, pero no parece un DNIe.',
  tarjeta_no_responde: 'Hay una tarjeta en el lector, pero no responde.',
  sin_dnie: 'Hay lector, pero no hay ningún DNIe dentro.',
  sin_lector: 'No hay ningún lector de tarjetas conectado.',
  no_comprobado: 'No he podido comprobar el lector en este sistema.',
};

const PASOS_DE: Partial<Record<EstadoDnie, string[]>> = {
  sin_certificados_visibles: [
    'Espera unos segundos: el sistema tarda un poco en leer la tarjeta la primera vez.',
    'Si sigue igual, saca el DNIe y vuelve a meterlo.',
    'Si tampoco, revisa los controladores del DNIe con el diagnóstico del equipo.',
  ],
  inutilizable: [
    'Una tarjeta inutilizada no se puede reactivar desde casa: en una oficina de expedición del DNI te dirán qué hacer.',
  ],
  tarjeta_no_reconocida: [
    'Comprueba que la tarjeta del lector es el DNIe y que está metida con el chip en la posición que indica el lector.',
  ],
  tarjeta_no_responde: [
    'Saca la tarjeta, limpia el chip con un paño seco y vuelve a meterla.',
    'Prueba en otro puerto USB o en otro lector. Si no responde en ninguno, puede estar dañada: en una oficina de expedición del DNI lo comprueban.',
  ],
  sin_dnie: ['Mete el DNIe en el lector con el chip hacia el lado que indique el lector.'],
  sin_lector: [
    'Para usar el DNIe en el ordenador hace falta un lector de tarjetas (USB o integrado).',
    'Con un DNIe que tenga NFC (el DNI 3.0 lo tiene) y un móvil Android con NFC, también se puede usar la aplicación oficial DNIeRemote, que convierte el móvil en lector del ordenador.',
  ],
};

export const dnieDetectado = definirHerramienta({
  nombre: 'dnie_detectado',
  titulo: 'Detectar el DNIe',
  descripcion:
    'Comprueba si hay un DNIe en algún lector (por la respuesta de la tarjeta al encenderse, su ATR), si la tarjeta indica que está inutilizada y si el sistema ve sus certificados. ' +
    'No lee los datos personales del chip, no usa sus claves y no pide PIN. No se conecta a internet.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {},
  salida: {
    estado: z.enum(ESTADOS),
    semaforo: z.enum(SEMAFOROS),
    resumen: z.string(),
    lectores: z.array(z.object({ nombre: z.string(), tarjeta: z.string(), es_dnie: z.boolean() })),
    certificados_visibles: z.array(
      z.object({ id: z.string(), uso_dnie: z.enum(['autenticacion', 'firma']).nullable() }),
    ),
    dnie_remote_instalado: z.boolean().nullable(),
    pasos: z.array(z.string()),
    avisos: z.array(z.string()),
  },
  async ejecutar(_argumentos, contexto) {
    const avisos: string[] = [];

    let lectores: { nombre: string; tarjeta: string; es_dnie: boolean; inutilizable: boolean }[] =
      [];
    let lectorComprobado = true;
    try {
      const { datos } = await comprobarLector(contexto);
      lectores = datos.lectores.map((l) => ({
        nombre: l.nombre,
        tarjeta: l.tarjeta,
        es_dnie: l.es_dnie,
        inutilizable: l.dnie_inutilizable,
      }));
    } catch (error) {
      lectorComprobado = false;
      avisos.push(`No he podido consultar los lectores: ${textoDeError(error)}`);
    }

    let dnieRemote: boolean | null = null;
    try {
      const drivers = await contexto.plataforma.driversDnie();
      dnieRemote = drivers.programas.some((p) => /dnie\s*remote/i.test(p.nombre));
    } catch {
      dnieRemote = null;
    }

    const { certificados, avisos: avisosInventario } = await certificadosDnie(contexto).catch(
      (error: unknown) => ({
        certificados: [],
        avisos: [`No he podido mirar los certificados: ${textoDeError(error)}`],
      }),
    );
    avisos.push(...avisosInventario);
    const visibles = resumirDnie(certificados, contexto);

    const conDnie = lectores.filter((l) => l.es_dnie);
    const conTarjeta = lectores.filter(
      (l) => l.tarjeta === 'presente' || l.tarjeta === 'no_responde',
    );
    let estado: EstadoDnie;
    if (conDnie.some((l) => !l.inutilizable)) {
      estado = visibles.length > 0 ? 'listo' : 'sin_certificados_visibles';
    } else if (conDnie.length > 0) {
      estado = 'inutilizable';
    } else if (visibles.length > 0) {
      estado = 'certificados_sin_lector';
    } else if (!lectorComprobado) {
      estado = 'no_comprobado';
    } else if (conTarjeta.some((l) => l.tarjeta === 'no_responde')) {
      estado = 'tarjeta_no_responde';
    } else if (conTarjeta.length > 0) {
      estado = 'tarjeta_no_reconocida';
    } else if (lectores.length > 0) {
      estado = 'sin_dnie';
    } else {
      estado = 'sin_lector';
    }

    const pasos = [...(PASOS_DE[estado] ?? [])];
    if (estado === 'sin_lector' && dnieRemote) {
      pasos.push(
        'Tienes DNIeRemote instalado: abre la aplicación en el ordenador y en el móvil, vincúlalos y acerca el DNIe al móvil.',
      );
    }

    const semaforo = SEMAFORO_DE[estado];
    const lineas = [`${ICONO[semaforo]} ${RESUMEN_DE[estado]}`];
    for (const l of lectores) {
      const tarjeta = l.es_dnie
        ? l.inutilizable
          ? 'DNIe inutilizado'
          : 'DNIe'
        : l.tarjeta === 'presente'
          ? 'otra tarjeta'
          : l.tarjeta === 'vacio'
            ? 'vacío'
            : l.tarjeta === 'no_responde'
              ? 'tarjeta que no responde'
              : 'estado desconocido';
      lineas.push(`- Lector «${l.nombre}»: ${tarjeta}.`);
    }
    if (visibles.length > 0) {
      lineas.push(
        `- Certificados del DNIe que ve el sistema: ${visibles.map((c) => `${nombreUso(c.uso_dnie)} [${c.id}]`).join(', ')}.`,
      );
    }
    if (pasos.length > 0) {
      lineas.push('', 'Qué puedes hacer:', ...pasos.map((p, i) => `${i + 1}. ${p}`));
      if (estado === 'sin_lector') lineas.push(`   DNIeRemote: ${URL_DNIE_REMOTE}`);
    }
    if (avisos.length > 0) lineas.push('', ...avisos.map((a) => `Aviso: ${a}`));

    return {
      texto: lineas.join('\n'),
      datos: {
        estado,
        semaforo,
        resumen: RESUMEN_DE[estado],
        lectores: lectores.map(({ nombre, tarjeta, es_dnie }) => ({ nombre, tarjeta, es_dnie })),
        certificados_visibles: visibles.map((c) => ({ id: c.id, uso_dnie: c.uso_dnie })),
        dnie_remote_instalado: dnieRemote,
        pasos,
        avisos,
      },
    };
  },
});
