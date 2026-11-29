/**
 * Identificadores (OID) que usa el servidor para entender los certificados.
 *
 * Norma del proyecto: cada OID de terceros lleva su fuente. No se añaden de memoria.
 */

/** Atributos de nombre X.500 (ITU-T X.520) y PKCS #9. */
export const ATRIBUTO = {
  nombreComun: '2.5.4.3',
  apellidos: '2.5.4.4',
  numeroSerie: '2.5.4.5',
  pais: '2.5.4.6',
  localidad: '2.5.4.7',
  organizacion: '2.5.4.10',
  unidad: '2.5.4.11',
  cargo: '2.5.4.12',
  descripcion: '2.5.4.13',
  nombre: '2.5.4.42',
  identificadorOrganizacion: '2.5.4.97',
  correo: '1.2.840.113549.1.9.1',
} as const;

/**
 * Políticas de certificado cualificado de ETSI EN 319 411-2.
 * Fuente: https://oid-base.com/get/0.4.0.194112.1.0 (y hermanos .1 a .4)
 */
export const POLITICA_ETSI = {
  qcpPersonaFisica: '0.4.0.194112.1.0',
  qcpPersonaJuridica: '0.4.0.194112.1.1',
  qcpPersonaFisicaQscd: '0.4.0.194112.1.2',
  qcpPersonaJuridicaQscd: '0.4.0.194112.1.3',
  qcpWeb: '0.4.0.194112.1.4',
} as const;

/**
 * Declaraciones QcStatements de ETSI EN 319 412-5.
 * Fuentes: https://oid-base.com/get/0.4.0.1862.1.1, https://oid-base.com/get/0.4.0.1862.1.4,
 * https://oid-base.com/get/0.4.0.1862.1.6
 */
export const QC = {
  extension: '1.3.6.1.5.5.7.1.3', // id-pe-qcStatements, RFC 3739
  cumplimiento: '0.4.0.1862.1.1',
  dispositivoSeguro: '0.4.0.1862.1.4',
  tipo: '0.4.0.1862.1.6',
  tipoFirma: '0.4.0.1862.1.6.1',
  tipoSello: '0.4.0.1862.1.6.2',
  tipoWeb: '0.4.0.1862.1.6.3',
} as const;

/**
 * Políticas de los dos certificados del DNIe.
 * Fuente: extensión «Certificate Policies» de los certificados de un DNIe real
 * (emisor «AC DNIE 004», Dirección General de la Policía), leídos el 28/11/2026.
 */
export const POLITICA_DNIE = {
  firma: '2.16.724.1.2.2.2.3',
  autenticacion: '2.16.724.1.2.2.2.4',
} as const;

/**
 * Perfiles de certificados de la Administración General del Estado.
 * Fuentes: https://oid-base.com/get/2.16.724.1.3.5.1 (sede electrónica) y
 * https://oid-base.com/get/2.16.724.1.3.5.2 (sello electrónico).
 */
export const POLITICA_AGE = {
  sede: '2.16.724.1.3.5.1',
  sello: '2.16.724.1.3.5.2',
} as const;

/**
 * Atributos de las firmas CAdES/CMS, comprobados en los textos oficiales el 29/11/2026:
 * - Sello de tiempo de la firma: RFC 3161, apéndice A (id-aa-timeStampToken) y
 *   RFC 5126, anexo A.1 (id-aa-signatureTimeStampToken), el mismo valor.
 *   https://www.rfc-editor.org/rfc/rfc3161.txt y https://www.rfc-editor.org/rfc/rfc5126.txt
 * - Certificado firmado: RFC 2634, sección 5.4 (v1, SHA-1) y RFC 5035 (v2, SHA-256 por defecto).
 *   https://www.rfc-editor.org/rfc/rfc2634.txt y https://www.rfc-editor.org/rfc/rfc5035.txt
 * - Política de firma: RFC 5126, anexo A.1 (id-aa-ets-sigPolicyId).
 * - Contrafirma: RFC 5652, sección 11.4 (id-countersignature).
 *   https://www.rfc-editor.org/rfc/rfc5652.txt
 */
export const ATRIBUTO_CADES = {
  selloTiempo: '1.2.840.113549.1.9.16.2.14',
  certificadoFirmado: '1.2.840.113549.1.9.16.2.12',
  certificadoFirmadoV2: '1.2.840.113549.1.9.16.2.47',
  politica: '1.2.840.113549.1.9.16.2.15',
  contrafirma: '1.2.840.113549.1.9.6',
} as const;
