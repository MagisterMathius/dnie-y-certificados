import { z } from 'zod';
import { estadoValidez } from '../../nucleo/certificado.js';
import { ErrorExplicado } from '../../nucleo/errores.js';
import { buscarCertificado, crearInventario } from '../../nucleo/inventario.js';
import { definirHerramienta } from '../tipos.js';
import { argumentoCertificado, fecha, nombreCorto, resumir } from './comun.js';

export const abrirGestorCertificados = definirHerramienta({
  nombre: 'abrir_gestor_certificados',
  titulo: 'Abrir el gestor de certificados',
  descripcion:
    'Abre en la pantalla de la persona el gestor de certificados del sistema (en Windows, «Certificados - Usuario actual») o los ajustes de certificados de Firefox, para que ella misma los revise, importe o exporte. ' +
    'No cambia nada por sí solo ni se conecta a internet.',
  tipo: 'accion',
  usa_red: false,
  entrada: {
    gestor: z
      .enum(['sistema', 'firefox'])
      .default('sistema')
      .describe('«sistema» para el gestor del sistema operativo, «firefox» para el de Firefox.'),
  },
  salida: { abierto: z.boolean(), gestor: z.enum(['sistema', 'firefox']) },
  async ejecutar({ gestor }, contexto) {
    await contexto.plataforma.abrirGestorCertificados(gestor);
    const texto =
      gestor === 'firefox'
        ? 'He abierto los ajustes de Firefox en «Privacidad y seguridad». Baja hasta «Certificados» y pulsa «Ver certificados».'
        : contexto.plataforma.sistema === 'windows'
          ? 'He abierto el gestor de certificados de Windows. Tus certificados están en «Personal» > «Certificados».'
          : 'He abierto el gestor de certificados del sistema.';
    return { texto, datos: { abierto: true, gestor } };
  },
});

export const eliminarCertificadoCaducado = definirHerramienta({
  nombre: 'eliminar_certificado_caducado',
  titulo: 'Quitar un certificado caducado',
  descripcion:
    'Quita del almacén personal del usuario un certificado que ya ha caducado. Antes, la persona tiene que confirmarlo en una ventana del sistema (no en el chat); si no confirma, no se hace nada. ' +
    'Solo admite certificados caducados, nunca los de una tarjeta como el DNIe ni los del almacén del equipo. No borra copias en archivos ni se conecta a internet.',
  tipo: 'modificacion',
  usa_red: false,
  entrada: { certificado: argumentoCertificado },
  salida: {
    id: z.string(),
    eliminado: z.boolean(),
    motivo: z.enum(['eliminado', 'no_confirmado', 'ya_no_estaba']),
  },
  async ejecutar({ certificado }, contexto) {
    const c = buscarCertificado(await crearInventario(contexto, { archivos: false }), certificado);
    const r = resumir(c, false, contexto.ahora);
    if (estadoValidez(c.info, contexto.ahora) !== 'caducado') {
      throw new ErrorExplicado(
        `${nombreCorto(r)} no ha caducado (caduca el ${fecha(r.caduca)}), así que no lo quito.`,
        'Esta herramienta solo quita certificados ya caducados.',
      );
    }
    if (c.en_tarjeta) {
      throw new ErrorExplicado(
        'Ese certificado está en una tarjeta (como el DNIe); no se quita desde aquí.',
        'Al sacar la tarjeta del lector desaparece solo del almacén.',
      );
    }
    const enUsuario = c.ubicaciones.some(
      (u) => u.tipo === 'sistema' && u.nombre.includes('(usuario)'),
    );
    if (!enUsuario) {
      const soloFirefox = c.ubicaciones.every((u) => u.tipo !== 'sistema');
      throw new ErrorExplicado(
        soloFirefox
          ? 'Ese certificado está en Firefox, no en el almacén del sistema.'
          : 'Ese certificado está en el almacén del equipo, que necesita permisos de administrador.',
        soloFirefox
          ? 'Puedes quitarlo tú desde los ajustes de certificados de Firefox (puedo abrírtelos).'
          : 'Puedes quitarlo tú desde el gestor de certificados del equipo (certlm.msc), como administrador.',
      );
    }

    // La confirmación la da la persona en una ventana del sistema, con sus datos completos
    // (no salen del equipo): así el modelo no puede confirmar por ella.
    const completo = resumir(c, true, contexto.ahora);
    const confirmado = await contexto.plataforma.confirmar(
      'DNIe y Certificados: quitar certificado caducado',
      [
        '¿Quieres quitar este certificado caducado de tu almacén personal?',
        '',
        `Titular: ${completo.titular}`,
        `Emitido por: ${completo.emisor}`,
        `Caducó el: ${fecha(completo.caduca)}`,
        '',
        'No se borra ninguna copia en archivos. Esta acción no se puede deshacer desde aquí.',
      ].join('\n'),
    );
    if (!confirmado) {
      return {
        texto: `No he quitado nada: en la ventana de confirmación no se ha aceptado quitar ${nombreCorto(r)}.`,
        datos: { id: c.id, eliminado: false, motivo: 'no_confirmado' as const },
      };
    }
    const eliminado = await contexto.plataforma.eliminarCertificadoPersonal(c.info.huella_sha1);
    return {
      texto: eliminado
        ? `He quitado ${nombreCorto(r)}, caducado el ${fecha(r.caduca)}, de tu almacén personal.`
        : 'Ese certificado ya no estaba en el almacén.',
      datos: {
        id: c.id,
        eliminado,
        motivo: eliminado ? ('eliminado' as const) : ('ya_no_estaba' as const),
      },
    };
  },
});
