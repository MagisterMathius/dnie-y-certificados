# DNIe y Certificados

> **Versión previa 0.9.0.** Funciona y está probada en Windows con un DNIe real; macOS y Linux son experimentales. Faltan cuatro herramientas que llegarán en la 1.0.0.

Plugin que añade a Claude un servidor MCP local para la firma electrónica en España:

- diagnostica por qué «no funciona la firma»: AutoFirma, Java, lectores de tarjetas, controladores del DNIe, certificados raíz, navegadores y hora del sistema;
- revisa tus certificados (caducidad, revocación y copias) y el DNIe, también con el móvil por NFC;
- verifica documentos firmados;
- firma con AutoFirma, siempre con tu confirmación;
- te avisa antes de que caduquen tus certificados.

Proyecto libre (MIT) y no oficial: no tiene relación con la Policía Nacional, el Gobierno de España, la FNMT ni Anthropic.

## Qué ejecuta

Arranca en tu equipo el paquete de npm `dnie-y-certificados` en una versión fija (`npx -y dnie-y-certificados@0.9.0`), sin módulos nativos. El código fuente está en https://github.com/MagisterMathius/dnie-y-certificados.

Para su trabajo llama a programas de tu propio sistema, siempre sin intérprete de órdenes y con tiempo límite:

- PowerShell en Windows; `security`, `certutil` de NSS y `pkcs11-tool` en macOS y Linux.
- AutoFirma, cuando pides firmar (en macOS, con el Java que trae la propia AutoFirma).
- La tarea programada de avisos, si la creas.

## Qué lee en tu equipo

Sin cambiar nada:

- los programas instalados relacionados con AutoFirma y el DNIe, y la carpeta de AutoFirma;
- el estado de los lectores de tarjetas (sin leer la tarjeta) y los controladores registrados;
- la parte pública de tus certificados y de los certificados raíz; nunca abre las claves privadas;
- el almacén de certificados de Firefox y tres archivos de configuración de cada perfil, nunca el historial ni las contraseñas;
- la configuración de hora del sistema;
- los documentos y archivos `.pfx`/`.p12` de las carpetas que tú permitas.

## Qué envía a internet

Solo estas consultas, y cada una se puede desactivar:

- a la API pública de GitHub, para ver si hay una versión nueva de AutoFirma;
- al servidor de hora, para comprobar el reloj (un paquete NTP vacío);
- a la autoridad que emitió un certificado, para saber si está revocado (número de serie y huella del emisor);
- a las listas de confianza oficiales (España y UE), para verificar firmas, sin enviar nada tuyo;
- a los canales de aviso que tú añadas (ntfy, Telegram, correo, webhooks…), sin tu nombre ni tu DNI.

Si configuras un sello de tiempo, AutoFirma envía a esa autoridad la huella de la firma, no el documento. Los documentos que verificas o firmas nunca salen de tu equipo.

## Qué escribe

Solo si lo pides, y siempre como archivos nuevos:

- documentos firmados, informes, historiales en CSV y calendarios `.ics`;
- su configuración, junto al archivo de configuración: opciones de firma, canales de aviso, registro de firmas y estado de los avisos;
- las claves de los canales de aviso, que escribes tú en la terminal y van al almacén de claves del sistema.

Firmar, quitar un certificado, crear archivos o programar avisos pide confirmación en una ventana del sistema que el chat no puede contestar.

## Lo que nunca hace

No pide, recibe ni guarda el PIN ni contraseñas de certificados, no abre las claves privadas y no envía estadísticas de uso. Los datos personales se devuelven enmascarados salvo que se pidan expresamente.

Política de privacidad completa: https://github.com/MagisterMathius/dnie-y-certificados/blob/main/PRIVACIDAD.md
