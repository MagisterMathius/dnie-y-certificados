import { z } from 'zod';
import { argumentoDatosCompletos, fecha, textoPlazo } from '../certificados/comun.js';
import { ICONO } from '../diagnostico/comun.js';
import { definirHerramienta } from '../tipos.js';
import {
  certificadosDnie,
  diasCertificadosActuales,
  esquemaCertificadoDnie,
  nombreUso,
  resumirDnie,
} from './comun.js';

export const dnieCertificados = definirHerramienta({
  nombre: 'dnie_certificados',
  titulo: 'Certificados del DNIe',
  descripcion:
    'Muestra los certificados del DNIe que ve el equipo (el de autenticación y el de firma): si están vigentes, cuándo caducan y un color según los plazos de aviso configurados. ' +
    'Solo lee su parte pública: no usa sus claves ni pide PIN. No consulta la revocación ni se conecta a internet. El DNI y el nombre salen enmascarados salvo que se pidan completos.',
  tipo: 'lectura',
  usa_red: false,
  entrada: { mostrar_datos_completos: argumentoDatosCompletos },
  salida: {
    certificados: z.array(esquemaCertificadoDnie),
    dias_restantes: z.number().int().nullable(),
    falta_firma: z.boolean(),
    avisos: z.array(z.string()),
  },
  async ejecutar({ mostrar_datos_completos }, contexto) {
    const { certificados, avisos } = await certificadosDnie(contexto);
    const lista = resumirDnie(certificados, contexto, mostrar_datos_completos);
    const dias = diasCertificadosActuales(lista);
    const actuales = lista.filter((c) => c.dias_restantes === dias);
    const faltaFirma = actuales.length > 0 && !actuales.some((c) => c.uso_dnie === 'firma');

    const lineas: string[] = [];
    if (lista.length === 0) {
      lineas.push(
        'El equipo no ve ningún certificado del DNIe.',
        'Mete el DNIe en el lector y espera unos segundos. Si sigue sin aparecer, comprueba que el sistema detecta la tarjeta.',
      );
    } else {
      lineas.push(`Certificados del DNIe (${lista.length}):`, '');
      for (const c of lista) {
        lineas.push(
          `${ICONO[c.semaforo]} [${c.id}] ${nombreUso(c.uso_dnie)} · ${c.titular}${c.documento ? ` · ${c.documento}` : ''} · ${textoPlazo(c.dias_restantes)} (${fecha(c.caduca)}) · ${c.ubicaciones.join('; ')}`,
        );
      }
      if (faltaFirma) {
        lineas.push(
          '',
          'Falta el certificado de firma. Puede que se revocara a petición tuya (al de autenticación no se puede renunciar); se vuelve a emitir al renovar los certificados en un Punto de Actualización del DNIe.',
        );
      }
      if (dias !== null && dias < 0) {
        lineas.push(
          '',
          'Los certificados han caducado: hasta que los renueves no podrás identificarte ni firmar con el DNIe. Se renuevan en persona, gratis y sin cita, en un Punto de Actualización del DNIe.',
        );
      } else if (dias !== null && dias <= 90) {
        lineas.push(
          '',
          'Quedan menos de 90 días. Se pueden renovar ya, en persona, gratis y sin cita, en un Punto de Actualización del DNIe.',
        );
      }
      lineas.push(
        '',
        'Estos certificados duran 2 años y caducan antes que el propio DNI. Esta comprobación no pregunta a la Policía si están revocados.',
      );
    }
    if (avisos.length > 0) lineas.push('', ...avisos.map((a) => `Aviso: ${a}`));

    return {
      texto: lineas.join('\n'),
      datos: { certificados: lista, dias_restantes: dias, falta_firma: faltaFirma, avisos },
    };
  },
});
