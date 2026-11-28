/**
 * Autoridades de certificación españolas que el diagnóstico comprueba.
 *
 * Norma del proyecto: cada huella lleva su fuente oficial. No se añaden de memoria.
 */

export interface Autoridad {
  id: string;
  nombre: string;
  tipo: 'raiz' | 'intermedia';
  /** Para qué hace falta, en palabras sencillas. */
  para: string;
  huella_sha1?: string;
  huella_sha256?: string;
  /** De dónde sale la huella. */
  fuente: string;
  /** Página oficial donde descargarla. */
  descarga: string;
}

const PAGINA_RAICES_FNMT = 'https://www.sede.fnmt.gob.es/descargas/certificados-raiz-de-la-fnmt';

export const AUTORIDADES: readonly Autoridad[] = [
  {
    id: 'fnmt_raiz',
    nombre: 'AC RAIZ FNMT-RCM',
    tipo: 'raiz',
    para: 'certificados de la FNMT (persona física, representante, empleado público)',
    huella_sha1: 'EC503507B215C4956219E2A89A5B42992C4C2C20',
    fuente: PAGINA_RAICES_FNMT,
    descarga: PAGINA_RAICES_FNMT,
  },
  {
    id: 'fnmt_usuarios',
    nombre: 'AC FNMT Usuarios',
    tipo: 'intermedia',
    para: 'certificados de persona física de la FNMT',
    huella_sha1: '808B72E43B574CF5877CB841A8DF88396D38AB94',
    fuente: PAGINA_RAICES_FNMT,
    descarga: PAGINA_RAICES_FNMT,
  },
  {
    id: 'fnmt_representacion',
    nombre: 'AC Representación',
    tipo: 'intermedia',
    para: 'certificados de representante de la FNMT',
    huella_sha1: 'EEEBD3F6990B036D79D504EA7E4EC7C1EE2A8C13',
    fuente: PAGINA_RAICES_FNMT,
    descarga: PAGINA_RAICES_FNMT,
  },
  {
    id: 'dnie_raiz_2',
    nombre: 'AC RAIZ DNIE 2',
    tipo: 'raiz',
    para: 'certificados del DNIe',
    huella_sha256: 'C5C380EB9240FB36A16E15F5D6BAD0BF611F6D03F0EF24229919E7D2D8126C11',
    fuente:
      'Archivo «AC RAIZ DNIE 2.crt» del Instalable DNIe 15.0.2 de la Policía Nacional (Windows).',
    descarga: 'https://www.dnielectronico.es',
  },
];
