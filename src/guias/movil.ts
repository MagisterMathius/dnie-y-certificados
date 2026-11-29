import type { GuiaTexto } from './certificados.js';
import { URL_DNIE_REMOTE } from './dnie.js';

/**
 * El DNIe y el móvil. Fuentes, consultadas el 29/11/2026:
 * - DNIeRemote, el móvil Android con NFC como lector del ordenador (portal oficial del
 *   DNIe): https://www.dnielectronico.es/PortalDNIe/PRF1_Cons02.action?pag=REF_1015 y
 *   su manual https://www.dnielectronico.es/descargas/Apps/manual_DNIeRemote.html
 * - Cliente móvil @firma para Android (Suite Cliente @firma, Administración electrónica):
 *   https://administracionelectronica.gob.es/ctt/clienteafirma/abstract
 * - Autofirma para iOS (App Store, Ministerio): https://apps.apple.com/es/app/autofirma-app/id627410001
 * - «DNI Remoto» para iPhone (App Store; no consta quién la publica, así que no se presenta
 *   como oficial; pide macOS 13 y un Mac con chip M1 o posterior): https://apps.apple.com/app/id6739016465
 * - El CAN, en el anverso del DNIe, se pide para leerlo por NFC (AEAT, guía de Cl@ve en Android).
 */

export const URL_MANUAL_DNIE_REMOTE =
  'https://www.dnielectronico.es/descargas/Apps/manual_DNIeRemote.html';
export const URL_CLIENTE_AFIRMA =
  'https://administracionelectronica.gob.es/ctt/clienteafirma/abstract';
export const URL_AUTOFIRMA_IOS = 'https://apps.apple.com/es/app/autofirma-app/id627410001';
export const URL_DNI_REMOTO_IOS = 'https://apps.apple.com/app/id6739016465';

export type SituacionMovil = 'lector_ordenador' | 'firmar_en_movil' | 'avisos_en_movil';

export function guiaMovilDnie(
  situacion: SituacionMovil,
  dnieRemoteInstalado: boolean | null,
): GuiaTexto {
  if (situacion === 'firmar_en_movil') {
    return {
      titulo: 'Firmar con el DNIe desde el móvil',
      pasos: [
        'Hace falta un DNIe 3.0 o posterior (los que tienen el símbolo de contactless) y un móvil con NFC.',
        'En Android, instala el Cliente móvil @firma desde Google Play: es la versión para móvil de AutoFirma.',
        'En iPhone, instala la app Autofirma del Ministerio desde la App Store.',
        'Al firmar, la app te pide el CAN (el número de 6 cifras del anverso del DNIe) y después el PIN. Los escribes tú en la app; este servidor nunca los ve.',
        'Pega el DNIe a la parte de atrás del móvil y no lo muevas hasta que termine: es la causa más común de fallos.',
        'Este servidor no se ejecuta en el móvil, pero puedes comprobar después el documento firmado con «verificar_firma» en el ordenador.',
      ],
      enlaces: [
        { texto: 'Suite Cliente @firma (oficial)', url: URL_CLIENTE_AFIRMA },
        { texto: 'Autofirma para iOS (App Store)', url: URL_AUTOFIRMA_IOS },
      ],
    };
  }
  if (situacion === 'avisos_en_movil') {
    return {
      titulo: 'Recibir los avisos de caducidad en el móvil',
      pasos: [
        'Elige un canal: ntfy (Android e iOS, sin cuenta), Telegram, Pushover (Android e iOS) o Gotify (Android, con servidor propio). También el correo.',
        'Instala su app en el móvil y prepara el tema, el bot o la clave que pide.',
        'En una terminal del ordenador, añade el canal: «npx dnie-y-certificados canales anadir ntfy» (o telegram, pushover…). Las claves se escriben allí y van al almacén de claves del sistema, no a Claude.',
        'Prueba que llega con «npx dnie-y-certificados canales probar», o pídeselo a Claude con «avisos_probar_canales».',
        'Los mensajes no llevan tu nombre ni tu DNI: solo qué certificado caduca y cuándo.',
      ],
      enlaces: [],
    };
  }
  return {
    titulo: 'Usar el móvil como lector del DNIe en el ordenador',
    pasos: [
      ...(dnieRemoteInstalado === true
        ? ['DNIeRemote ya está instalado en este ordenador.']
        : dnieRemoteInstalado === false
          ? ['No veo DNIeRemote instalado en este ordenador.']
          : []),
      'Con Android: la solución oficial es DNIeRemote. Tiene dos partes: la app del móvil, «Lector de DNIe para PC, usando el móvil», y el programa para el ordenador (Windows o Linux). Las dos se enlazan desde el portal oficial del DNIe.',
      'Hace falta un DNIe 3.0 o posterior y un móvil con NFC. El móvil y el ordenador se conectan por USB o por wifi, siguiendo el manual oficial.',
      'Según el manual oficial, AutoFirma solo funciona con DNIeRemote a través de Firefox, porque los dos comparten su almacén de certificados.',
      'La app del móvil pide el CAN (las 6 cifras del anverso del DNIe). El PIN lo pide después el programa que firma, en el ordenador. Este servidor nunca ve ni el CAN ni el PIN.',
      'Con iPhone: no hay versión oficial de DNIeRemote. La app «DNI Remoto» de la App Store dice hacer lo mismo, pero solo con un Mac con chip M1 o posterior y macOS 13, y no consta quién la publica: úsala bajo tu responsabilidad.',
      'Cuando esté funcionando, «dnie_detectado» debería ver el DNIe como si estuviera en un lector normal.',
    ],
    enlaces: [
      { texto: 'DNIeRemote en el portal del DNIe (oficial)', url: URL_DNIE_REMOTE },
      { texto: 'Manual de DNIeRemote (oficial)', url: URL_MANUAL_DNIE_REMOTE },
      { texto: 'DNI Remoto para iPhone (App Store, no oficial)', url: URL_DNI_REMOTO_IOS },
    ],
  };
}
