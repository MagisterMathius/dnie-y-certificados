# DNIe y Certificados

> **Borrador: todavía no se publica.** Esta carpeta se enviará al directorio de Anthropic en la fase 5, cuando el paquete `dnie-y-certificados` esté publicado en npm.

Plugin que añade a Claude un servidor MCP local para la firma electrónica en España: diagnostica por qué «no funciona la firma» (AutoFirma, Java, lectores de tarjetas, controladores del DNIe, certificados raíz, navegadores y hora del sistema), da pasos sencillos para arreglar cada problema y revisa tus certificados (caducidad, revocación y copias).

Proyecto libre (MIT) y no oficial: no tiene relación con la Policía Nacional, el Gobierno de España ni la FNMT.

## Qué ejecuta

Arranca en tu equipo el paquete de npm `dnie-y-certificados` en una versión fija (`npx -y dnie-y-certificados@0.1.0`). El código fuente está en https://github.com/MagisterMathius/dnie-y-certificados.

## Qué lee en tu equipo

Sin cambiar nada: los programas instalados relacionados con AutoFirma y el DNIe, la carpeta de AutoFirma, el estado de los lectores de tarjetas (sin leer la tarjeta), los controladores registrados, la parte pública de tus certificados y de los certificados raíz, el almacén de certificados de Firefox (`cert9.db`, y de `key4.db` solo si existe una clave, nunca la clave), tres archivos de configuración de cada perfil de Firefox (`profiles.ini`, `pkcs11.txt` y las preferencias, nunca el historial ni las contraseñas), los archivos `.pfx`/`.p12` de las carpetas que tú permitas y la configuración de hora del sistema.

Dos herramientas no son de solo lectura: una abre el gestor de certificados en tu pantalla y otra quita un certificado caducado solo si lo confirmas en una ventana del sistema.

## Qué envía a internet

Solo estas consultas, que se pueden desactivar:

- A la API pública de GitHub, para ver si hay una versión nueva en el repositorio oficial de AutoFirma (`ctt-gob-es/clienteafirma`).
- Al servidor de hora que usa tu sistema, para comprobar el reloj (un paquete NTP vacío).
- A la autoridad que emitió un certificado, para saber si está revocado: por OCSP se envía el número de serie del certificado y la huella de su emisor; también puede descargar su lista de revocados y el certificado del emisor.

## Lo que nunca hace

No pide, recibe ni guarda el PIN ni contraseñas, no abre las claves privadas de tus certificados y no envía estadísticas de uso. Los datos personales de los certificados se devuelven enmascarados salvo que se pidan expresamente.

Política de privacidad completa: https://github.com/MagisterMathius/dnie-y-certificados/blob/main/PRIVACIDAD.md
