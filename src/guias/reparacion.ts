import type { Sistema } from '../plataforma/tipos.js';

/**
 * Guías de reparación para cada problema que detecta el diagnóstico.
 * Lenguaje sencillo; enlaces solo a páginas oficiales.
 */

export const CODIGOS_PROBLEMA = [
  'autofirma_no_instalada',
  'autofirma_desactualizada',
  'autofirma_linea_comandos',
  'java_no_encontrado',
  'servicio_tarjetas_parado',
  'sin_lectores',
  'lector_sin_tarjeta',
  'tarjeta_no_responde',
  'drivers_dnie_no_instalados',
  'drivers_dnie_incompletos',
  'propagacion_parada',
  'raiz_no_instalada',
  'protocolo_afirma',
  'raiz_autofirma_no_instalada',
  'firefox_sin_dnie',
  'hora_desajustada',
  'hora_sin_sincronizacion',
] as const;

export type CodigoProblema = (typeof CODIGOS_PROBLEMA)[number];

export interface Guia {
  titulo: string;
  /** Por qué importa, en una o dos frases. */
  porque: string;
  /** Pasos comunes o por sistema. */
  pasos: string[] | Partial<Record<Sistema, string[]>>;
  enlaces?: { texto: string; url: string }[];
}

export const URL_DESCARGA_AUTOFIRMA = 'https://firmaelectronica.gob.es/ciudadanos/descargas';
export const URL_DNIE = 'https://www.dnielectronico.es';
export const URL_RAICES_FNMT =
  'https://www.sede.fnmt.gob.es/descargas/certificados-raiz-de-la-fnmt';

const ENLACE_AUTOFIRMA = { texto: 'Descargas oficiales de AutoFirma', url: URL_DESCARGA_AUTOFIRMA };
const ENLACE_DNIE = { texto: 'Portal oficial del DNIe', url: URL_DNIE };

const REINSTALAR_AUTOFIRMA = [
  'Cierra todos los navegadores.',
  'Descarga AutoFirma desde la página oficial de descargas (enlace abajo). Elige la versión para tu sistema.',
  'Instálala aceptando las opciones que propone el instalador.',
  'Vuelve a abrir el navegador y repite el diagnóstico.',
];

export const GUIAS: Record<CodigoProblema, Guia> = {
  autofirma_no_instalada: {
    titulo: 'AutoFirma no está instalada',
    porque:
      'AutoFirma es el programa oficial que usan las sedes electrónicas para firmar. Sin él, los trámites que piden firma no funcionan.',
    pasos: REINSTALAR_AUTOFIRMA,
    enlaces: [ENLACE_AUTOFIRMA],
  },
  autofirma_desactualizada: {
    titulo: 'Hay una versión más nueva de AutoFirma',
    porque:
      'Las versiones nuevas corrigen fallos y se adaptan a cambios de las sedes electrónicas. Algunas sedes dejan de funcionar con versiones antiguas.',
    pasos: [
      'No hace falta desinstalar la versión actual: el instalador nuevo la sustituye.',
      ...REINSTALAR_AUTOFIRMA,
    ],
    enlaces: [ENLACE_AUTOFIRMA],
  },
  autofirma_linea_comandos: {
    titulo: 'AutoFirma no responde',
    porque:
      'AutoFirma está instalada pero su programa no arranca bien. Suele deberse a una instalación incompleta o dañada.',
    pasos: [
      'Reinicia el equipo y repite el diagnóstico.',
      'Si sigue fallando, desinstala AutoFirma desde la configuración del sistema y vuelve a instalarla:',
      ...REINSTALAR_AUTOFIRMA,
    ],
    enlaces: [ENLACE_AUTOFIRMA],
  },
  java_no_encontrado: {
    titulo: 'No se encuentra el Java que usa AutoFirma',
    porque: 'AutoFirma necesita Java para funcionar. Las versiones actuales lo traen incluido.',
    pasos: {
      windows: [
        'En Windows, AutoFirma incluye su propio Java: reinstalar AutoFirma lo repara.',
        ...REINSTALAR_AUTOFIRMA,
      ],
      macos: ['Reinstala AutoFirma desde la página oficial y sigue sus indicaciones sobre Java.'],
      linux: [
        'Instala el Java (OpenJDK) que indique la página de descargas de AutoFirma para tu distribución.',
      ],
    },
    enlaces: [ENLACE_AUTOFIRMA],
  },
  servicio_tarjetas_parado: {
    titulo: 'El servicio de tarjetas inteligentes está parado',
    porque:
      'Es el servicio del sistema que habla con los lectores. Si está parado, el sistema no ve el lector ni el DNIe.',
    pasos: {
      windows: [
        'Conecta el lector. Windows suele arrancar el servicio solo al detectar un lector.',
        'Si sigue parado: pulsa las teclas Windows + R, escribe services.msc y pulsa Intro.',
        'Busca «Tarjeta inteligente», haz doble clic, elige el tipo de inicio «Automático» y pulsa «Iniciar».',
      ],
      macos: ['Desconecta y vuelve a conectar el lector. Si no lo detecta, reinicia el equipo.'],
      linux: [
        'El servicio se llama pcscd. En una terminal: sudo systemctl enable --now pcscd',
        'Si no existe, instala el paquete pcscd de tu distribución.',
      ],
    },
  },
  sin_lectores: {
    titulo: 'No hay ningún lector de tarjetas',
    porque: 'Para usar el DNIe hace falta un lector de tarjetas conectado (USB o integrado).',
    pasos: [
      'Conecta el lector a un puerto USB. Si es integrado (teclado o portátil), comprueba que no esté desactivado.',
      'Espera unos segundos a que el sistema lo reconozca y repite el diagnóstico.',
      'Si no aparece, prueba en otro puerto USB y, si el fabricante lo indica, instala su controlador.',
    ],
  },
  lector_sin_tarjeta: {
    titulo: 'El lector no tiene ninguna tarjeta dentro',
    porque: 'El lector funciona, pero para usar el DNIe tiene que estar dentro.',
    pasos: [
      'Mete el DNIe en el lector con el chip hacia el lado que indique el lector (normalmente hacia arriba y hacia dentro).',
      'Espera unos segundos y repite la comprobación.',
    ],
  },
  tarjeta_no_responde: {
    titulo: 'La tarjeta no responde',
    porque:
      'El lector detecta una tarjeta pero no consigue comunicarse con ella. Suele ser por suciedad del chip, mala colocación o un controlador que falta.',
    pasos: [
      'Saca la tarjeta, limpia el chip con un paño seco y vuelve a meterla bien al fondo.',
      'Prueba en otro lector si tienes uno.',
      'Comprueba que los controladores del DNIe están instalados (diagnóstico de controladores).',
      'Si el DNIe no responde en ningún lector, puede estar dañado: en una oficina de expedición del DNIe lo comprueban.',
    ],
    enlaces: [ENLACE_DNIE],
  },
  drivers_dnie_no_instalados: {
    titulo: 'Los controladores del DNIe no están instalados',
    porque:
      'El sistema necesita el controlador del DNIe para leer sus certificados y firmar con él.',
    pasos: {
      windows: [
        'Entra en el portal oficial del DNIe, sección de descargas de software, y descarga el instalador para Windows.',
        'Instálalo y reinicia el equipo.',
        'Mete el DNIe y repite el diagnóstico.',
      ],
      macos: [
        'Entra en el portal oficial del DNIe y descarga el software para macOS (módulo PKCS#11).',
        'Instálalo y reinicia el equipo.',
      ],
      linux: [
        'Entra en el portal oficial del DNIe y descarga el paquete para tu distribución, o instala OpenSC desde los repositorios de tu sistema.',
        'Asegúrate de que el servicio pcscd está en marcha.',
      ],
    },
    enlaces: [ENLACE_DNIE],
  },
  drivers_dnie_incompletos: {
    titulo: 'La instalación del controlador del DNIe está incompleta',
    porque:
      'El sistema tiene registrado el controlador, pero falta su archivo. Suele pasar tras una desinstalación a medias o una actualización del sistema.',
    pasos: [
      'Desinstala el software del DNIe desde la configuración del sistema.',
      'Descárgalo de nuevo desde el portal oficial del DNIe e instálalo.',
      'Reinicia el equipo.',
    ],
    enlaces: [ENLACE_DNIE],
  },
  propagacion_parada: {
    titulo: 'El servicio «Propagación de certificados» está parado',
    porque:
      'En Windows, este servicio copia los certificados del DNIe al almacén del sistema al meter la tarjeta. Sin él, los navegadores y AutoFirma pueden no verlos.',
    pasos: {
      windows: [
        'Pulsa las teclas Windows + R, escribe services.msc y pulsa Intro.',
        'Busca «Propagación de certificados», haz doble clic, elige el tipo de inicio «Automático» y pulsa «Iniciar».',
        'Saca y vuelve a meter el DNIe.',
      ],
    },
  },
  raiz_no_instalada: {
    titulo: 'Falta un certificado raíz de una autoridad española',
    porque:
      'Los certificados raíz permiten al sistema confiar en los certificados de la FNMT o del DNIe. Si faltan, algunas sedes o programas dicen que el certificado no es de confianza.',
    pasos: {
      windows: [
        'Windows descarga muchas raíces automáticamente cuando las necesita, así que puede no ser un problema real.',
        'Si una sede te dice que el certificado no es de confianza, descarga la raíz desde la página oficial de su autoridad (enlace abajo), ábrela con doble clic y pulsa «Instalar certificado».',
      ],
      macos: [
        'Descarga la raíz desde la página oficial de su autoridad, ábrela con doble clic y añádela al llavero «Sistema». Después, en Acceso a Llaveros, marca «Confiar siempre».',
      ],
      linux: [
        'Descarga la raíz desde la página oficial de su autoridad e impórtala en el almacén del navegador (Firefox: Ajustes > Privacidad y seguridad > Ver certificados > Autoridades > Importar).',
      ],
    },
    enlaces: [{ texto: 'Certificados raíz de la FNMT', url: URL_RAICES_FNMT }, ENLACE_DNIE],
  },
  protocolo_afirma: {
    titulo: 'El navegador no puede abrir AutoFirma',
    porque:
      'Las sedes electrónicas abren AutoFirma con enlaces especiales («afirma://»). Si el sistema no los tiene asociados a AutoFirma, al pulsar «Firmar» no pasa nada.',
    pasos: REINSTALAR_AUTOFIRMA,
    enlaces: [ENLACE_AUTOFIRMA],
  },
  raiz_autofirma_no_instalada: {
    titulo: 'Falta el certificado propio de AutoFirma',
    porque:
      'AutoFirma crea al instalarse un certificado para que el navegador hable con ella de forma segura. Si falta, algunas sedes no consiguen comunicarse con AutoFirma.',
    pasos: ['Reinstalar AutoFirma lo vuelve a crear e instalar:', ...REINSTALAR_AUTOFIRMA],
    enlaces: [ENLACE_AUTOFIRMA],
  },
  firefox_sin_dnie: {
    titulo: 'Firefox no tiene cargado el módulo del DNIe',
    porque:
      'Firefox usa su propio almacén de certificados. En Windows y macOS puede usar también los del sistema, pero si al entrar en una sede no te ofrece el DNIe, hay que cargar su módulo (los demás navegadores usan siempre el del sistema).',
    pasos: [
      'Normalmente el instalador del DNIe lo configura. Si no, en Firefox: Ajustes > Privacidad y seguridad > Dispositivos de seguridad > Cargar.',
      'Pon un nombre (por ejemplo, «DNIe») y elige el archivo del módulo PKCS#11 que instaló el software del DNIe.',
      'Reinicia Firefox.',
    ],
    enlaces: [ENLACE_DNIE],
  },
  hora_desajustada: {
    titulo: 'El reloj del equipo no está en hora',
    porque:
      'Un reloj desajustado hace que los certificados parezcan caducados o aún no válidos, que fallen las conexiones seguras y que las firmas lleven una hora incorrecta.',
    pasos: {
      windows: [
        'Abre Configuración > Hora e idioma > Fecha y hora.',
        'Activa «Establecer la hora automáticamente» y pulsa «Sincronizar ahora».',
        'Comprueba también que la zona horaria es la correcta.',
      ],
      macos: [
        'Abre Ajustes del Sistema > General > Fecha y hora.',
        'Activa el ajuste automático de fecha y hora y comprueba la zona horaria.',
      ],
      linux: [
        'En una terminal: sudo timedatectl set-ntp true',
        'Comprueba la zona horaria con: timedatectl',
      ],
    },
  },
  hora_sin_sincronizacion: {
    titulo: 'El equipo no se pone en hora automáticamente',
    porque:
      'Sin sincronización automática el reloj se va desajustando poco a poco, y con él la validez de certificados y firmas.',
    pasos: {
      windows: [
        'Abre Configuración > Hora e idioma > Fecha y hora y activa «Establecer la hora automáticamente».',
      ],
      macos: ['Abre Ajustes del Sistema > General > Fecha y hora y activa el ajuste automático.'],
      linux: ['En una terminal: sudo timedatectl set-ntp true'],
    },
  },
};

/** Pasos de una guía para un sistema concreto. */
export function pasosPara(guia: Guia, sistema: Sistema): string[] {
  if (Array.isArray(guia.pasos)) return guia.pasos;
  return (
    guia.pasos[sistema] ?? [
      'Esta guía todavía no tiene pasos para tu sistema. Consulta los enlaces oficiales.',
    ]
  );
}

/** Texto de una guía, listo para mostrar. */
export function textoGuia(codigo: CodigoProblema, sistema: Sistema): string {
  const guia = GUIAS[codigo];
  const lineas = [`## ${guia.titulo}`, '', guia.porque, '', 'Pasos:'];
  pasosPara(guia, sistema).forEach((paso, i) => {
    lineas.push(`${i + 1}. ${paso}`);
  });
  if (guia.enlaces?.length) {
    lineas.push('', 'Enlaces oficiales:');
    for (const enlace of guia.enlaces) lineas.push(`- ${enlace.texto}: ${enlace.url}`);
  }
  return lineas.join('\n');
}
