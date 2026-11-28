# DNIe y Certificados

> **Borrador: todavía no se publica.** Esta carpeta se enviará al directorio de Anthropic en la fase 5, cuando el paquete `dnie-y-certificados` esté publicado en npm.

Plugin que añade a Claude un servidor MCP local para la firma electrónica en España: diagnostica por qué «no funciona la firma» (AutoFirma, Java, lectores de tarjetas, controladores del DNIe, certificados raíz, navegadores y hora del sistema) y da pasos sencillos para arreglar cada problema.

Proyecto libre (MIT) y no oficial: no tiene relación con la Policía Nacional, el Gobierno de España ni la FNMT.

## Qué ejecuta

Arranca en tu equipo el paquete de npm `dnie-y-certificados` en una versión fija (`npx -y dnie-y-certificados@0.1.0`). El código fuente está en https://github.com/MagisterMathius/dnie-y-certificados.

## Qué lee en tu equipo

Sin cambiar nada: los programas instalados relacionados con AutoFirma y el DNIe, la carpeta de AutoFirma, el estado de los lectores de tarjetas (sin leer la tarjeta), los controladores registrados, la parte pública de tus certificados y de los certificados raíz, tres archivos de configuración de cada perfil de Firefox (`profiles.ini`, `pkcs11.txt` y las preferencias, nunca el historial ni las contraseñas) y la configuración de hora del sistema.

## Qué envía a internet

Solo dos consultas sin datos personales, que se pueden desactivar:

- A la API pública de GitHub, para ver si hay una versión nueva en el repositorio oficial de AutoFirma (`ctt-gob-es/clienteafirma`).
- Al servidor de hora que usa tu sistema, para comprobar el reloj (un paquete NTP vacío).

## Lo que nunca hace

No pide, recibe ni guarda el PIN ni contraseñas, no abre las claves privadas de tus certificados y no envía estadísticas de uso. Los datos personales de los certificados se devuelven enmascarados salvo que se pidan expresamente.

Política de privacidad completa: https://github.com/MagisterMathius/dnie-y-certificados/blob/main/PRIVACIDAD.md
