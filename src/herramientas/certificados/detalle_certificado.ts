import { z } from 'zod';
import { vistaCertificado } from '../../nucleo/certificado.js';
import { buscarCertificado, crearInventario } from '../../nucleo/inventario.js';
import { definirHerramienta } from '../tipos.js';
import {
  argumentoCertificado,
  argumentoDatosCompletos,
  esquemaResumen,
  fecha,
  nombreCorto,
  resumir,
  textoPlazo,
} from './comun.js';

/** Usos extendidos más habituales (RFC 5280). */
const USO_EXTENDIDO: Record<string, string> = {
  '1.3.6.1.5.5.7.3.1': 'identificar un servidor web',
  '1.3.6.1.5.5.7.3.2': 'identificarse en sedes y servicios',
  '1.3.6.1.5.5.7.3.3': 'firmar programas',
  '1.3.6.1.5.5.7.3.4': 'firmar y cifrar correo',
  '1.3.6.1.5.5.7.3.8': 'sellar tiempo',
  '1.3.6.1.5.5.7.3.9': 'firmar respuestas OCSP',
};

export const detalleCertificado = definirHerramienta({
  nombre: 'detalle_certificado',
  titulo: 'Detalle de un certificado',
  descripcion:
    'Muestra el detalle de un certificado: titular, emisor, tipo (ciudadano, representante, empleado público, sello), para qué se puede usar, si es cualificado, fechas y dónde está guardado. ' +
    'Solo lee la parte pública y no se conecta a internet. Los datos personales salen enmascarados salvo que se pidan completos.',
  tipo: 'lectura',
  usa_red: false,
  entrada: {
    certificado: argumentoCertificado,
    mostrar_datos_completos: argumentoDatosCompletos,
  },
  salida: {
    resumen: esquemaResumen,
    numero_serie: z.string(),
    huella_sha256: z.string(),
    valido_desde: z.string(),
    usos: z.array(z.string()),
    cualificado: z.boolean(),
    dispositivo_seguro: z.boolean(),
    politicas: z.array(z.string()),
    tipo_segun: z.enum(['politica', 'indicios']),
    emisor_organizacion: z.string().nullable(),
    servicios_revocacion: z.array(z.string()),
  },
  async ejecutar({ certificado, mostrar_datos_completos }, contexto) {
    const c = buscarCertificado(await crearInventario(contexto), certificado);
    const resumen = resumir(c, mostrar_datos_completos, contexto.ahora);
    const vista = vistaCertificado(c.info, mostrar_datos_completos);
    const usos: string[] = [];
    if (c.info.usos.no_repudio) usos.push('firmar documentos');
    if (c.info.usos.firma_digital) usos.push('identificarse y firmar electrónicamente');
    if (c.info.usos.cifrado) usos.push('cifrar');
    for (const oid of c.info.usos.extendidos) {
      const uso = USO_EXTENDIDO[oid];
      if (uso && !usos.includes(uso)) usos.push(uso);
    }

    const lineas = [
      `# ${nombreCorto(resumen)}`,
      '',
      `- Tipo: ${resumen.tipo_descripcion}${c.info.tipo_segun === 'indicios' ? ' (deducido por el nombre; el certificado no trae una política que lo diga)' : ''}`,
      ...(resumen.documento ? [`- Documento del titular: ${resumen.documento}`] : []),
      ...(resumen.organizacion ? [`- Organización: ${resumen.organizacion}`] : []),
      `- Emitido por: ${c.info.emisor.nombre_comun}${c.info.emisor.organizacion && c.info.emisor.organizacion !== c.info.emisor.nombre_comun ? ` (${c.info.emisor.organizacion})` : ''}`,
      `- Válido desde el ${fecha(c.info.valido_desde)} hasta el ${fecha(c.info.valido_hasta)}: ${textoPlazo(resumen.dias_restantes)}.`,
      `- Sirve para: ${usos.length > 0 ? usos.join(', ') : 'no lo indica'}.`,
      `- Cualificado: ${c.info.cualificado ? 'sí (certificado cualificado según el reglamento europeo eIDAS)' : 'no'}${c.info.dispositivo_seguro ? ', con la clave en un dispositivo seguro' : ''}.`,
      `- Guardado en: ${resumen.ubicaciones.join('; ')}.`,
      `- Número de serie: ${vista.numero_serie}`,
      `- Identificador: ${c.id}`,
    ];
    if (c.en_tarjeta) lineas.push('- Su clave está dentro de una tarjeta: no se puede copiar.');

    return {
      texto: lineas.join('\n'),
      datos: {
        resumen,
        numero_serie: vista.numero_serie,
        huella_sha256: c.info.huella_sha256,
        valido_desde: c.info.valido_desde,
        usos,
        cualificado: c.info.cualificado,
        dispositivo_seguro: c.info.dispositivo_seguro,
        politicas: c.info.politicas,
        tipo_segun: c.info.tipo_segun,
        emisor_organizacion: c.info.emisor.organizacion ?? null,
        servicios_revocacion: [...c.info.urls_ocsp, ...c.info.urls_crl],
      },
    };
  },
});
