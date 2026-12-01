import { avisosProbar, avisosProgramar, avisosQuitar } from './avisos/acciones.js';
import { avisosEstado } from './avisos/avisos_estado.js';
import { exportarCalendario } from './avisos/calendario.js';
import { avisosCanales, avisosProbarCanales } from './avisos/canales.js';
import { abrirGestorCertificados, eliminarCertificadoCaducado } from './certificados/acciones.js';
import { buscarPfxOlvidados } from './certificados/buscar_pfx_olvidados.js';
import { caducidades } from './certificados/caducidades.js';
import { comprobarCopiaSeguridad } from './certificados/comprobar_copia_seguridad.js';
import { detalleCertificado } from './certificados/detalle_certificado.js';
import { estadoRevocacion } from './certificados/estado_revocacion.js';
import { guiaExportar, guiaRenovacion } from './certificados/guias.js';
import { listarCertificados } from './certificados/listar_certificados.js';
import { diagnosticoCompleto } from './diagnostico/diagnostico_completo.js';
import { estadoAutofirma } from './diagnostico/estado_autofirma.js';
import { estadoDriversDnie } from './diagnostico/estado_drivers_dnie.js';
import { estadoHora } from './diagnostico/estado_hora.js';
import { estadoJava } from './diagnostico/estado_java.js';
import { estadoLector } from './diagnostico/estado_lector.js';
import { estadoNavegadores } from './diagnostico/estado_navegadores.js';
import { estadoRaices } from './diagnostico/estado_raices.js';
import { guiaReparacion } from './diagnostico/guia_reparacion.js';
import { dnieCaducidadDocumento } from './dnie/dnie_caducidad_documento.js';
import { dnieCertificados } from './dnie/dnie_certificados.js';
import { dnieDetectado } from './dnie/dnie_detectado.js';
import { dnieEstadoOcsp } from './dnie/dnie_estado_ocsp.js';
import { dnieProbarFirma } from './dnie/dnie_probar_firma.js';
import { dnieGuiaMovil } from './dnie/guia_movil.js';
import { dnieGuiaPin, dnieGuiaRenovarCertificados } from './dnie/guias.js';
import {
  opcionesCadesXades,
  opcionesPdf,
  opcionesSelloTiempo,
  perfiles,
  politicaFirma,
} from './firma/configuracion.js';
import { cofirmar, contrafirmar, firmar, firmarLote, simularFirma } from './firma/operaciones.js';
import { exportarRegistro, registroFirmas } from './registro/registro.js';
import type { Herramienta } from './tipos.js';
import { archivarEnPaperless } from './utilidades/archivar_en_paperless.js';
import { compararHuella, huellaDocumento, prepararPdf } from './utilidades/documentos.js';
import { extraerDocumento } from './utilidades/extraer_documento.js';
import { identificarJustificante } from './utilidades/identificar_justificante.js';
import { renombrarJustificantes } from './utilidades/renombrar_justificantes.js';
import {
  enlaceValide,
  firmasMultiples,
  integridad,
  quienFirmo,
  selloTiempo,
} from './verificacion/lectura.js';
import { informeVerificacion, verificarLote } from './verificacion/lote_informe.js';
import { cadenaConfianza, validezEnFechaHerramienta } from './verificacion/red.js';
import { verificarFirma } from './verificacion/verificar_firma.js';

/** Todas las herramientas del servidor, en el orden de la especificación. */
export const HERRAMIENTAS: readonly Herramienta[] = [
  // Sección 1. Diagnóstico del equipo
  diagnosticoCompleto,
  estadoAutofirma,
  estadoJava,
  estadoLector,
  estadoDriversDnie,
  estadoRaices,
  estadoNavegadores,
  estadoHora,
  guiaReparacion,
  // Sección 2. Certificados
  listarCertificados,
  detalleCertificado,
  caducidades,
  estadoRevocacion,
  buscarPfxOlvidados,
  comprobarCopiaSeguridad,
  guiaRenovacion,
  guiaExportar,
  abrirGestorCertificados,
  eliminarCertificadoCaducado,
  // Sección 3. DNIe
  dnieDetectado,
  dnieCertificados,
  dnieEstadoOcsp,
  dnieCaducidadDocumento,
  dnieGuiaRenovarCertificados,
  dnieGuiaPin,
  dnieGuiaMovil,
  dnieProbarFirma,
  // Sección 4. Verificación de firmas
  verificarFirma,
  quienFirmo,
  integridad,
  validezEnFechaHerramienta,
  selloTiempo,
  cadenaConfianza,
  firmasMultiples,
  verificarLote,
  informeVerificacion,
  enlaceValide,
  // Sección 5. Firma («opciones_sello_tiempo» se llama así para no repetir «sello_tiempo»)
  firmar,
  firmarLote,
  cofirmar,
  contrafirmar,
  opcionesPdf,
  opcionesCadesXades,
  opcionesSelloTiempo,
  politicaFirma,
  perfiles,
  simularFirma,
  // Sección 6. Utilidades de documentos (fase 4)
  huellaDocumento,
  compararHuella,
  extraerDocumento,
  prepararPdf,
  identificarJustificante,
  renombrarJustificantes,
  // Sección 7. Registro de firmas (fase 4)
  registroFirmas,
  exportarRegistro,
  // Sección 7. Paperless-ngx (fase 4)
  archivarEnPaperless,
  // Sección 7. Avisos de caducidad (fase 1; nombres acordados, no están en la especificación)
  avisosEstado,
  avisosProgramar,
  avisosQuitar,
  avisosProbar,
  avisosCanales,
  avisosProbarCanales,
  exportarCalendario,
] as unknown as readonly Herramienta[];
