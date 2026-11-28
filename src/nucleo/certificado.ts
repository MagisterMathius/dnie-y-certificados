// @peculiar/x509 necesita este complemento cargado antes que ella.
import 'reflect-metadata';
import { createHash } from 'node:crypto';
import {
  AuthorityInfoAccessExtension,
  BasicConstraintsExtension,
  CertificatePolicyExtension,
  CRLDistributionPointsExtension,
  ExtendedKeyUsageExtension,
  KeyUsageFlags,
  KeyUsagesExtension,
  type Name,
  X509Certificate,
} from '@peculiar/x509';
import { ATRIBUTO, POLITICA_AGE, POLITICA_DNIE, POLITICA_ETSI, QC } from '../datos/oids.js';
import { ETIQUETA_OID, ETIQUETA_SECUENCIA, hijos, leerNodo, oidATexto } from './der.js';
import {
  enmascararCorreo,
  enmascararDocumento,
  enmascararNombreCompleto,
  enmascararNombreComun,
  enmascararNumeroSerie,
} from './enmascarar.js';

/**
 * Lectura de certificados X.509 y clasificación según los usos habituales en España.
 * Solo trabaja con la parte pública del certificado: nunca con claves privadas.
 */

export type TipoCertificado =
  | 'ciudadano'
  | 'representante'
  | 'empleado_publico'
  | 'sello'
  | 'sede'
  | 'autoridad'
  | 'otro';

export const DESCRIPCION_TIPO: Record<TipoCertificado, string> = {
  ciudadano: 'Persona física (ciudadano)',
  representante: 'Representante de una empresa o entidad',
  empleado_publico: 'Empleado público',
  sello: 'Sello electrónico (de una organización)',
  sede: 'Sede electrónica o sitio web',
  autoridad: 'Autoridad de certificación',
  otro: 'Otro tipo',
};

export type OrigenCertificado = 'dnie' | 'fnmt' | 'otro';

export interface Persona {
  nombre_comun: string;
  nombre?: string;
  apellidos?: string;
  documento?: string;
  organizacion?: string;
  identificador_organizacion?: string;
  unidad?: string;
  cargo?: string;
  correo?: string;
  pais?: string;
}

export interface UsosCertificado {
  firma_digital: boolean;
  no_repudio: boolean;
  cifrado: boolean;
  firma_certificados: boolean;
  /** Usos extendidos (OID), por ejemplo autenticación de cliente. */
  extendidos: string[];
}

export interface InfoCertificado {
  huella_sha256: string;
  huella_sha1: string;
  numero_serie: string;
  titular: Persona;
  emisor: Persona;
  valido_desde: string;
  valido_hasta: string;
  es_autoridad: boolean;
  autofirmado: boolean;
  usos: UsosCertificado;
  politicas: string[];
  cualificado: boolean;
  dispositivo_seguro: boolean;
  tipo: TipoCertificado;
  /** Cómo se ha decidido el tipo: por política oficial o por indicios del nombre. */
  tipo_segun: 'politica' | 'indicios';
  origen: OrigenCertificado;
  /** Solo en el DNIe: cuál de sus dos certificados es. */
  uso_dnie?: 'autenticacion' | 'firma';
  urls_ocsp: string[];
  urls_crl: string[];
  urls_emisor: string[];
}

function primero(nombre: Name, oid: string): string | undefined {
  const valor = nombre.getField(oid)[0]?.trim();
  return valor === '' ? undefined : valor;
}

function leerPersona(nombre: Name): Persona {
  const persona: Persona = { nombre_comun: primero(nombre, ATRIBUTO.nombreComun) ?? '' };
  const campos: [keyof Persona, string][] = [
    ['nombre', ATRIBUTO.nombre],
    ['apellidos', ATRIBUTO.apellidos],
    ['documento', ATRIBUTO.numeroSerie],
    ['organizacion', ATRIBUTO.organizacion],
    ['identificador_organizacion', ATRIBUTO.identificadorOrganizacion],
    ['unidad', ATRIBUTO.unidad],
    ['cargo', ATRIBUTO.cargo],
    ['correo', ATRIBUTO.correo],
    ['pais', ATRIBUTO.pais],
  ];
  for (const [clave, oid] of campos) {
    const valor = primero(nombre, oid);
    if (valor !== undefined) persona[clave] = valor;
  }
  if (persona.nombre_comun === '') {
    persona.nombre_comun = persona.organizacion ?? persona.unidad ?? '(sin nombre)';
  }
  return persona;
}

/** Interpreta la extensión QcStatements (RFC 3739 / ETSI EN 319 412-5). */
export function leerQcStatements(valor: Uint8Array): { declaraciones: string[]; tipos: string[] } {
  const declaraciones: string[] = [];
  const tipos: string[] = [];
  const { nodo: raiz } = leerNodo(valor);
  if (raiz.etiqueta !== ETIQUETA_SECUENCIA) return { declaraciones, tipos };
  for (const declaracion of hijos(raiz)) {
    if (declaracion.etiqueta !== ETIQUETA_SECUENCIA) continue;
    const [id, info] = hijos(declaracion);
    if (!id || id.etiqueta !== ETIQUETA_OID) continue;
    const oid = oidATexto(id.contenido);
    declaraciones.push(oid);
    if (oid === QC.tipo && info && info.etiqueta === ETIQUETA_SECUENCIA) {
      for (const tipo of hijos(info)) {
        if (tipo.etiqueta === ETIQUETA_OID) tipos.push(oidATexto(tipo.contenido));
      }
    }
  }
  return { declaraciones, tipos };
}

function urls(nombres: { type: string; value: string }[]): string[] {
  return nombres.filter((n) => n.type === 'url').map((n) => n.value);
}

function contiene(texto: string | undefined, ...patrones: RegExp[]): boolean {
  return texto !== undefined && patrones.some((p) => p.test(texto));
}

/** Lee un certificado (DER, PEM o Base64) y extrae lo que necesitan las herramientas. */
export function leerCertificado(datos: Uint8Array | string): InfoCertificado {
  const certificado =
    typeof datos === 'string'
      ? new X509Certificate(datos)
      : new X509Certificate(Buffer.from(datos));
  const der = Buffer.from(certificado.rawData);

  const titular = leerPersona(certificado.subjectName);
  const emisor = leerPersona(certificado.issuerName);

  const usoClave = certificado.getExtension(KeyUsagesExtension)?.usages ?? 0;
  const usos: UsosCertificado = {
    firma_digital: Boolean(usoClave & KeyUsageFlags.digitalSignature),
    no_repudio: Boolean(usoClave & KeyUsageFlags.nonRepudiation),
    cifrado: Boolean(usoClave & (KeyUsageFlags.keyEncipherment | KeyUsageFlags.dataEncipherment)),
    firma_certificados: Boolean(usoClave & KeyUsageFlags.keyCertSign),
    extendidos: (certificado.getExtension(ExtendedKeyUsageExtension)?.usages ?? []).map(String),
  };

  const politicas = [...(certificado.getExtension(CertificatePolicyExtension)?.policies ?? [])];
  const restricciones = certificado.getExtension(BasicConstraintsExtension);
  const es_autoridad = restricciones?.ca === true;

  let declaracionesQc: string[] = [];
  let tiposQc: string[] = [];
  const extensionQc = certificado.extensions.find((e) => e.type === QC.extension);
  if (extensionQc) {
    try {
      const qc = leerQcStatements(new Uint8Array(extensionQc.value));
      declaracionesQc = qc.declaraciones;
      tiposQc = qc.tipos;
    } catch {
      // Una extensión mal formada no impide leer el resto del certificado.
    }
  }

  const acceso = certificado.getExtension(AuthorityInfoAccessExtension);
  const distribucion = certificado.getExtension(CRLDistributionPointsExtension);
  const urls_crl = (distribucion?.distributionPoints ?? []).flatMap((punto) =>
    (punto.distributionPoint?.fullName ?? [])
      .map((n) => n.uniformResourceIdentifier)
      .filter((u): u is string => typeof u === 'string'),
  );

  const autofirmado = certificado.subject === certificado.issuer;
  const origen = origenDe(emisor);
  const { tipo, tipo_segun } = clasificar({
    titular,
    emisor,
    politicas,
    tiposQc,
    es_autoridad,
  });

  const info: InfoCertificado = {
    huella_sha256: createHash('sha256').update(der).digest('hex').toUpperCase(),
    huella_sha1: createHash('sha1').update(der).digest('hex').toUpperCase(),
    numero_serie: certificado.serialNumber.toUpperCase(),
    titular,
    emisor,
    valido_desde: certificado.notBefore.toISOString(),
    valido_hasta: certificado.notAfter.toISOString(),
    es_autoridad,
    autofirmado,
    usos,
    politicas,
    cualificado: declaracionesQc.includes(QC.cumplimiento),
    dispositivo_seguro:
      declaracionesQc.includes(QC.dispositivoSeguro) ||
      politicas.includes(POLITICA_ETSI.qcpPersonaFisicaQscd) ||
      politicas.includes(POLITICA_ETSI.qcpPersonaJuridicaQscd),
    tipo,
    tipo_segun,
    origen,
    urls_ocsp: acceso ? urls(acceso.ocsp.map((n) => n.toJSON())) : [],
    urls_crl,
    urls_emisor: acceso ? urls(acceso.caIssuers.map((n) => n.toJSON())) : [],
  };
  if (origen === 'dnie' && !es_autoridad) {
    // Primero por su política; si no la trae, por el uso de la clave.
    if (politicas.includes(POLITICA_DNIE.firma)) info.uso_dnie = 'firma';
    else if (politicas.includes(POLITICA_DNIE.autenticacion)) info.uso_dnie = 'autenticacion';
    else info.uso_dnie = usos.no_repudio ? 'firma' : 'autenticacion';
  }
  return info;
}

/**
 * De qué autoridad viene. El DNIe se reconoce por el nombre de sus autoridades
 * («AC DNIE …», de la Dirección General de la Policía).
 * Comprobado con un DNIe real (emisor «AC DNIE 004», O=DIRECCION GENERAL DE LA
 * POLICIA, OU=DNIE) el 28/11/2026; ver test/manual/resultados.md.
 */
export function origenDe(emisor: Persona): OrigenCertificado {
  const nombre = `${emisor.nombre_comun} ${emisor.organizacion ?? ''}`;
  if (/\bDNIE\b/i.test(emisor.nombre_comun) && /POLIC/i.test(nombre)) return 'dnie';
  if (/FNMT/i.test(nombre)) return 'fnmt';
  return 'otro';
}

interface DatosClasificacion {
  titular: Persona;
  emisor: Persona;
  politicas: string[];
  tiposQc: string[];
  es_autoridad: boolean;
}

/**
 * Decide el tipo de certificado. Primero por políticas oficiales (ETSI, AGE);
 * si no bastan, por indicios del nombre del titular y del emisor.
 */
export function clasificar(datos: DatosClasificacion): {
  tipo: TipoCertificado;
  tipo_segun: 'politica' | 'indicios';
} {
  const { titular, emisor, politicas, tiposQc, es_autoridad } = datos;
  const tienePolitica = (...oids: string[]) =>
    politicas.some((p) => oids.some((o) => p === o || p.startsWith(`${o}.`)));

  if (es_autoridad) return { tipo: 'autoridad', tipo_segun: 'politica' };

  if (
    tiposQc.includes(QC.tipoSello) ||
    tienePolitica(
      POLITICA_ETSI.qcpPersonaJuridica,
      POLITICA_ETSI.qcpPersonaJuridicaQscd,
      POLITICA_AGE.sello,
    )
  ) {
    return { tipo: 'sello', tipo_segun: 'politica' };
  }
  if (tiposQc.includes(QC.tipoWeb) || tienePolitica(POLITICA_ETSI.qcpWeb, POLITICA_AGE.sede)) {
    return { tipo: 'sede', tipo_segun: 'politica' };
  }
  if (tienePolitica(POLITICA_DNIE.firma, POLITICA_DNIE.autenticacion)) {
    return { tipo: 'ciudadano', tipo_segun: 'politica' };
  }

  const textoTitular = [titular.nombre_comun, titular.unidad, titular.cargo].join(' ');
  if (
    contiene(textoTitular, /EMPLEADO\s+P[UÚ]BLICO/i) ||
    contiene(emisor.nombre_comun, /SECTOR\s+P[UÚ]BLICO/i)
  ) {
    return { tipo: 'empleado_publico', tipo_segun: 'indicios' };
  }

  const esPersona =
    titular.nombre !== undefined ||
    titular.apellidos !== undefined ||
    contiene(titular.documento, /^(IDC[A-Z]{2}-)?[XYZ0-9]\d{7}[A-Z]$/);
  if (
    contiene(titular.nombre_comun, /\(R:\s*[A-Z0-9]/i) ||
    contiene(emisor.nombre_comun, /REPRESENTACI[OÓ]N/i) ||
    (esPersona && titular.identificador_organizacion !== undefined)
  ) {
    return { tipo: 'representante', tipo_segun: 'indicios' };
  }

  if (esPersona) {
    const porPolitica = tienePolitica(
      POLITICA_ETSI.qcpPersonaFisica,
      POLITICA_ETSI.qcpPersonaFisicaQscd,
    );
    return { tipo: 'ciudadano', tipo_segun: porPolitica ? 'politica' : 'indicios' };
  }
  return { tipo: 'otro', tipo_segun: 'indicios' };
}

/** Días completos que faltan para la caducidad (negativo si ya caducó). */
export function diasRestantes(info: Pick<InfoCertificado, 'valido_hasta'>, ahora = new Date()) {
  const milisegundos = new Date(info.valido_hasta).getTime() - ahora.getTime();
  return Math.floor(milisegundos / 86_400_000);
}

export type EstadoValidez = 'vigente' | 'caducado' | 'aun_no_valido';

export function estadoValidez(
  info: Pick<InfoCertificado, 'valido_desde' | 'valido_hasta'>,
  ahora = new Date(),
): EstadoValidez {
  if (ahora < new Date(info.valido_desde)) return 'aun_no_valido';
  if (ahora > new Date(info.valido_hasta)) return 'caducado';
  return 'vigente';
}

/** Copia de una persona con sus datos enmascarados. */
export function enmascararPersona(persona: Persona): Persona {
  const resultado: Persona = {
    ...persona,
    nombre_comun: enmascararNombreComun(persona.nombre_comun, persona.apellidos, persona.nombre),
  };
  if (persona.apellidos !== undefined) {
    resultado.apellidos = enmascararNombreCompleto(undefined, persona.apellidos);
  }
  if (persona.documento !== undefined) resultado.documento = enmascararDocumento(persona.documento);
  if (persona.correo !== undefined) resultado.correo = enmascararCorreo(persona.correo);
  return resultado;
}

/**
 * Versión para mostrar: enmascara titular y número de serie salvo que se pida lo contrario.
 * Los datos del emisor (una autoridad) no son personales y se dejan como están.
 */
export function vistaCertificado(info: InfoCertificado, datosCompletos: boolean): InfoCertificado {
  if (datosCompletos) return info;
  return {
    ...info,
    numero_serie: enmascararNumeroSerie(info.numero_serie),
    titular: info.tipo === 'autoridad' ? info.titular : enmascararPersona(info.titular),
  };
}
