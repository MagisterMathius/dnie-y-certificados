# Propuesta: canales de aviso, calendario, Paperless y móvil (NFC)

Estado: decidido el 29/11/2026 (claves en el almacén del sistema, avisos sin datos personales, calendario en .ics y correo con nodemailer). Hechos: canales, calendario (.ics) y guía del móvil. Pendiente: Paperless. Complementa las secciones 3 y 7 de la [especificación](../../ESPECIFICACION.md), que sigue siendo la fuente de verdad.

## 1. Canales de aviso

Hoy los avisos de caducidad salen como notificación del sistema. La especificación pide que cada persona pueda elegir su canal. Propuesta: varios canales a la vez, cada uno opcional, todos enviados por la tarea programada (sin Claude) y probados desde `avisos_probar`.

### Por HTTP, sin dependencias nuevas (`fetch` de Node)

| Canal                          | Llega a                                                            | Qué necesita                                                                               | Documentación oficial                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Webhook genérico (JSON)        | n8n, Make, Zapier, IFTTT, Node-RED, Home Assistant                 | Una URL                                                                                    | Cada servicio                                                                                                           |
| ntfy                           | Android, iOS, web; servidor propio o ntfy.sh                       | Un tema; token opcional                                                                    | [docs.ntfy.sh/publish](https://docs.ntfy.sh/publish)                                                                    |
| Telegram                       | Todas las plataformas                                              | Token de un bot y el chat                                                                  | [core.telegram.org/bots/api](https://core.telegram.org/bots/api#sendmessage)                                            |
| Gotify                         | Android, web; servidor propio                                      | URL y token de la aplicación                                                               | [gotify.net/docs/pushmsg](https://gotify.net/docs/pushmsg)                                                              |
| Pushover                       | Android, iOS, escritorio                                           | Token de la aplicación y clave del usuario                                                 | [pushover.net/api](https://pushover.net/api)                                                                            |
| Discord                        | Un canal de Discord                                                | URL del webhook                                                                            | Documentación de Discord                                                                                                |
| Slack, Mattermost, Rocket.Chat | Un canal                                                           | URL del webhook de entrada                                                                 | Documentación de cada uno                                                                                               |
| Microsoft Teams                | Un canal                                                           | URL de un webhook de Workflows (los conectores de Office 365 se retiraron en mayo de 2026) | [Microsoft](https://devblogs.microsoft.com/microsoft365dev/retirement-of-office-365-connectors-within-microsoft-teams/) |
| Google Chat                    | Un espacio                                                         | URL del webhook                                                                            | Documentación de Google                                                                                                 |
| Matrix                         | Una sala                                                           | Servidor, sala y token de acceso                                                           | Especificación de Matrix                                                                                                |
| Apprise API                    | Más de 100 servicios (SMS, Signal, WhatsApp a través de terceros…) | URL de un servidor Apprise propio                                                          | [github.com/caronc/apprise-api](https://github.com/caronc/apprise-api)                                                  |

Cada formato se tomará de la documentación oficial al programarlo (norma de CLAUDE.md), con una prueba que compruebe la petición exacta.

### Otros

- **Correo (SMTP):** necesita usuario y contraseña de aplicación del proveedor. Hay que elegir entre añadir una dependencia (nodemailer, MIT) o una implementación propia sobre `node:tls`.
- **Comando propio:** un programa de la persona recibe el aviso (sin `shell: true`, con tiempo límite). Sirve para signal-cli, la línea de órdenes de Apprise o scripts propios.
- **Fuera, a propósito:** WhatsApp directo (la API de Meta exige cuenta de empresa y plantillas aprobadas) y SMS de pago. Se pueden usar a través de Apprise, n8n o un comando propio.

### Qué se envía

Cada canal nuevo es una consulta de red declarada: se documenta en PRIVACIDAD.md y en el README y se puede desactivar. Por defecto el aviso no lleva datos personales: «Un certificado de firma del DNIe caduca el 12/03/2027 (quedan 30 días)», sin nombre ni DNI.

### Dónde se guardan las claves (tokens, contraseñas de aplicación)

Ninguna herramienta MCP las pide, recibe ni devuelve. Las da la persona en su terminal (`node dist/index.js avisos canal añadir …`) o en su propio sistema. Opciones:

1. **Almacén de claves del sistema** (Administrador de credenciales de Windows, Llavero de macOS, libsecret en Linux): lo más seguro. Más trabajo por plataforma, y en Linux sin escritorio puede no haber almacén.
2. **Archivo aparte** (`secretos.json`) solo legible por la persona, junto a la configuración: sencillo y funciona en todas partes, pero es texto plano.
3. **Variables de entorno**: cómodo en servidores. En macOS, la tarea programada no las hereda.

## 2. Calendario

- **Archivo .ics** (recomendado): un archivo con un evento y una alarma por cada caducidad. Se importa en Google Calendar, Outlook o Apple Calendar. No usa la red ni necesita claves.
- **APIs de Google y Microsoft**: crearían el evento directamente, pero exigen registrar una aplicación y guardar tokens OAuth. Mucho más complejo.

## 3. Paperless-ngx

`archivar_en_paperless` subiría el documento a la API REST de Paperless-ngx de la persona, con etiquetas (trámite, organismo, año). Necesita la URL y un token, que se guardan como las claves de los canales.

## 4. Móvil y NFC

Un servidor MCP local no se ejecuta en el móvil: la app de Claude para móvil no lanza servidores locales. El móvil puede ayudar de tres formas:

1. **Como lector NFC del ordenador:**
   - **Android:** DNIeRemote es la solución oficial: una app de Android, «Lector de DNIe para PC, usando el móvil» de CNP-FNMT, más un programa de escritorio para Windows y Linux. Se conectan por USB o por wifi con un código QR. Hace falta un DNIe 3.0 o posterior y su CAN.
   - **iPhone:** la app «DNI Remoto» de la App Store hace lo mismo, pero solo con un Mac con chip M1 o posterior y macOS 13 o posterior. No he podido confirmar quién la publica, así que no se presentará como oficial.
   - **Qué haría el servidor:** detectar DNIeRemote en el diagnóstico del lector y explicar los pasos.
2. **Para firmar en el propio móvil**, con apps oficiales: Cliente móvil @firma en Android y la app Autofirma del Ministerio en iOS. El servidor solo daría la guía.
3. **Para recibir los avisos**: ntfy, Telegram, Pushover, Gotify (solo Android) o el correo.

El CAN, igual que el PIN, lo escribe la persona en la app del móvil y nunca pasa por el servidor.

Fuentes consultadas el 29/11/2026: [AutoFirma para Android (Xataka)](https://www.xatakandroid.com/tutoriales/autofirma-para-android-asi-puedes-firmar-documentos-oficiales-directamente-movil), [Suite Cliente @firma](https://administracionelectronica.gob.es/ctt/clienteafirma/abstract), [Autofirma App (App Store)](https://apps.apple.com/es/app/autofirma-app/id627410001), [DNI Remoto (App Store)](https://apps.apple.com/app/id6739016465), [usar el móvil como lector (Xataka)](https://www.xatakandroid.com/aplicaciones-android/como-usar-movil-como-lector-dni-electronico-sirve), [Cl@ve en Android (AEAT)](https://sede.agenciatributaria.gob.es/Sede/ayuda/consultas-informaticas/aplicaciones-moviles-aeat-ayuda-tecnica/app-clave-android/activacion-dispositivo.html).
