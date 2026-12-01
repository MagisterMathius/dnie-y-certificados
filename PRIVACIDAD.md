# Política de privacidad

Última actualización: 29/11/2026 · Versión 0.1.0 (sección del DNIe)

DNIe y Certificados es un programa que se ejecuta **en tu equipo**. No tiene servidores propios, no tiene cuentas de usuario y sus autores no reciben ningún dato tuyo.

## Lo que nunca hace

- **No pide, recibe, guarda ni registra tu PIN ni tus contraseñas.** Los escribes tú en la ventana de AutoFirma, del sistema o del lector.
- No abre las claves privadas de tus certificados para comprobar nada. Solo se usan cuando pides una firma de prueba, y entonces el PIN lo escribes tú en la ventana de AutoFirma o del sistema.
- No lee los datos personales que guarda el chip del DNIe (para eso hace falta el PIN).
- No envía estadísticas de uso, informes de errores ni datos de ningún tipo a sus autores.
- No lee el historial, las contraseñas ni otros datos de navegación de tus navegadores.

## Qué lee en tu equipo

Solo lo necesario para cada comprobación, y siempre sin cambiar nada:

| Qué                                                                                                                                                                | Para qué                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Programas instalados relacionados con AutoFirma, el DNIe y las tarjetas (nombre, versión y fabricante)                                                             | Saber si están instalados                                    |
| La carpeta de instalación de AutoFirma y su Java                                                                                                                   | Ver la versión y si funciona                                 |
| El estado de los lectores de tarjetas (nombre, si hay tarjeta y su ATR, que identifica el tipo de tarjeta)                                                         | Saber si hay un DNIe dentro, sin leer sus datos              |
| Los controladores de tarjeta registrados en el sistema                                                                                                             | Saber si el DNIe está bien instalado                         |
| La parte pública de tus certificados personales y de los certificados raíz                                                                                         | Saber cuáles tienes, cuándo caducan y si son de confianza    |
| De Firefox: su almacén de certificados (`cert9.db`) y, de `key4.db`, solo si existe una clave para cada certificado (nunca la clave)                               | Incluir los certificados de Firefox en la lista              |
| Archivos `.pfx` y `.p12` dentro de las carpetas que tú permitas (nunca fuera de ellas): tamaño, fecha, huella y los certificados que se puedan leer sin contraseña | Encontrar copias olvidadas o caducadas                       |
| De Firefox: la lista de perfiles (`profiles.ini`), sus módulos de seguridad (`pkcs11.txt`) y dos preferencias (`prefs.js`, `user.js`)                              | Saber si Firefox está preparado para el DNIe                 |
| La configuración de hora del sistema                                                                                                                               | Saber si se pone en hora solo                                |
| Los documentos firmados que pidas verificar, solo dentro de las carpetas permitidas. Nunca salen del equipo                                                        | Comprobar sus firmas                                         |
| El texto y las firmas de los justificantes en PDF que pidas leer, solo dentro de las carpetas permitidas. Nunca salen del equipo                                   | Sacar el organismo, el número de registro, la fecha y el CSV |
| Su propio archivo de configuración                                                                                                                                 | Aplicar tus preferencias                                     |

En **macOS y Linux** (experimental) las mismas comprobaciones usan las herramientas de cada sistema, también solo para leer:

| Qué                                                                                                                                                                                                              | Para qué                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| macOS: la parte pública de los certificados del Llavero y de los llaveros de raíces (orden `security`), y la lista de paquetes (`pkgutil`) y de aplicaciones                                                     | Saber qué certificados y programas tienes                     |
| Linux: la base de certificados NSS del usuario (`~/.pki/nssdb`), el paquete de raíces del sistema y la lista de paquetes (`dpkg-query` o `rpm`), filtrada                                                        | Saber qué certificados y programas tienes                     |
| La parte pública de los certificados de la tarjeta, con `pkcs11-tool` y **sin iniciar sesión**: no se pide PIN ni se tocan las claves. Se copian un momento a una carpeta temporal propia que se borra enseguida | Ver los certificados del DNIe (en Windows lo hace el sistema) |
| El estado de los lectores y su ATR (`opensc-tool`) y del servicio `pcscd`                                                                                                                                        | Saber si hay un DNIe en el lector                             |

## Qué envía a internet

Solo estas consultas, y solo cuando usas la herramienta que las hace. Cada una se puede desactivar en la [configuración](docs/configuracion.md):

| Consulta                                                                                                                                                                        | A quién                                                                                                                                     | Qué se envía                                                                                   | Cómo desactivarla                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| ¿Hay una versión nueva de AutoFirma?                                                                                                                                            | API pública de GitHub (`api.github.com`), repositorio oficial `ctt-gob-es/clienteafirma`                                                    | Una petición anónima de la lista de versiones                                                  | `"red": { "version_autofirma": false }`                       |
| ¿Está en hora el reloj?                                                                                                                                                         | El servidor de hora que usa tu sistema (por ejemplo `time.windows.com`) u otro que configures                                               | Un paquete de hora (NTP) vacío                                                                 | `"red": { "hora": false }`                                    |
| ¿Sigue vigente este certificado? (OCSP; herramientas `estado_revocacion` y `dnie_estado_ocsp`)                                                                                  | El servicio que indica el propio certificado, de la autoridad que lo emitió (por ejemplo `ocsp.dnie.es` o la FNMT)                          | El número de serie del certificado y la huella de su emisor, que el protocolo necesita         | `"red": { "revocacion": false }`                              |
| ¿Sigue vigente este certificado? (lista de revocados, CRL)                                                                                                                      | La dirección que indica el propio certificado                                                                                               | Nada: solo se descarga la lista pública                                                        | `"red": { "revocacion": false }`                              |
| Certificado de la autoridad emisora                                                                                                                                             | La dirección que indica el propio certificado                                                                                               | Nada: solo se descarga, para poder hacer la consulta anterior                                  | `"red": { "revocacion": false }`                              |
| Lista de confianza oficial (verificación de firmas)                                                                                                                             | `tsl.digital.gob.es` (España), `ec.europa.eu` (lista europea) y, para certificados de otro país, la lista de ese país que indica la europea | Nada: solo se descargan listas públicas, que se guardan 7 días                                 | `"red": { "lista_confianza": false }`                         |
| Sello de tiempo al firmar, solo si lo configuras con `opciones_sello_tiempo`                                                                                                    | La autoridad de sellado que tú indiques; lo envía AutoFirma                                                                                 | La huella de la firma (no el documento)                                                        | No configurar el sello o desactivarlo                         |
| Avisos de caducidad por los canales que tú añadas (ntfy, Telegram, Pushover, Gotify, correo, webhooks, Discord, Slack, Teams, Google Chat, Matrix, Apprise o un comando propio) | El servicio de cada canal, con las claves que tú le des                                                                                     | El tipo de certificado, su fecha de caducidad y los días que faltan; nunca tu nombre ni tu DNI | No añadir canales, desactivarlos o `red.canales_aviso: false` |

Como en cualquier conexión, el servidor de destino ve tu dirección IP.

La consulta de revocación por OCSP le dice a la autoridad qué certificado estás comprobando (su número de serie). Es la misma consulta que hacen los navegadores y las sedes electrónicas cuando usas el certificado.

## Qué llega a Claude

Lo que devuelve cada herramienta pasa a formar parte de tu conversación con Claude y se trata según la política de privacidad de Anthropic y la configuración de tu cuenta. Para reducir lo que se comparte:

- El DNI o NIE, los números de serie y los datos del titular salen **enmascarados** por defecto: del DNI solo se ven las cifras 4.ª a 7.ª (`***4567**`) y de los apellidos, las iniciales.
- Solo se muestran completos si lo pides expresamente.
- De los justificantes, el código seguro de verificación (CSV) sale enmascarado, porque con él se puede descargar el documento completo de la sede, y el asunto no se muestra, porque suele llevar datos personales. Los dos se muestran solo si lo pides.

## Qué escribe en tu equipo

| Qué                                                                                                                                                    | Dónde                                                                                                                                                                           | Cuánto dura                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Registro de firmas (`registro-firmas.jsonl`): una línea por cada firma o intento                                                                       | Junto al [archivo de configuración](docs/configuracion.md#registro-de-firmas)                                                                                                   | Hasta que lo borres tú         |
| Firma de prueba: un texto de ejemplo sin datos tuyos y su firma                                                                                        | Una carpeta temporal del sistema                                                                                                                                                | Se borra al terminar la prueba |
| Certificados vigilados para los avisos (`avisos.json`)                                                                                                 | Junto al archivo de configuración                                                                                                                                               | Hasta que lo borres tú         |
| Copia de las listas de confianza públicas                                                                                                              | `listas-confianza/`, junto al archivo de configuración                                                                                                                          | Se renueva cada 7 días         |
| Informes de verificación, solo si los pides y lo confirmas en una ventana                                                                              | Junto al documento verificado (`nombre.verificacion.pdf`), con los datos completos de los firmantes                                                                             | Hasta que los borres tú        |
| Historial de firmas en CSV, solo si lo pides con `exportar_registro` y lo confirmas en una ventana                                                     | La carpeta permitida que indiques                                                                                                                                               | Hasta que lo borres tú         |
| Calendario de caducidades (`caducidad-certificados.ics`), solo si lo pides con `exportar_calendario` y lo confirmas en una ventana; sin nombres ni DNI | La carpeta permitida que indiques                                                                                                                                               | Hasta que lo borres tú         |
| Opciones y perfiles de firma (`opciones-firma.json`)                                                                                                   | Junto al archivo de configuración                                                                                                                                               | Hasta que los borres tú        |
| Canales de aviso (`canales.json`): tipo, nombre y datos que no son secretos (servidor, chat, destinatario)                                             | Junto al archivo de configuración                                                                                                                                               | Hasta que los quites tú        |
| Claves de los canales (tokens, contraseñas de aplicación), solo las que tú escribas en la terminal                                                     | El almacén de claves del sistema (en Linux sin almacén, `secretos.json` solo legible por ti)                                                                                    | Hasta que quites el canal      |
| Documentos firmados, solo si lo pides y lo confirmas en una ventana                                                                                    | Un archivo nuevo junto al original (`nombre_firmado.pdf`, `nombre.ext.csig`…); el original no se toca                                                                           | Hasta que los borres tú        |
| Documento sacado de una firma, solo si lo pides con `extraer_documento` y lo confirmas en una ventana                                                  | Un archivo nuevo junto a la firma (`nombre_extraido.pdf`…); la firma no se toca                                                                                                 | Hasta que lo borres tú         |
| Nombres nuevos de los justificantes, solo si lo pides con `renombrar_justificantes` y lo confirmas en una ventana; el contenido no cambia              | La misma carpeta                                                                                                                                                                | Hasta que los cambies tú       |
| Copia temporal y fondo de la firma visible mientras AutoFirma firma (`~firmando-…`)                                                                    | La carpeta del documento                                                                                                                                                        | Se borran al terminar          |
| Tarea programada de avisos, solo si la creas tú y lo confirmas en una ventana                                                                          | Windows: Programador de tareas. macOS: `~/Library/LaunchAgents/dnie-y-certificados.avisos.plist`. Linux: `~/.config/systemd/user/dnie-y-certificados-avisos.service` y `.timer` | Hasta que la quites            |

El registro de firmas cumple el principio de que toda firma quede anotada. De cada operación guarda la fecha, el tipo (prueba, firma, cofirma o contrafirma), el formato, el resultado, el nombre del documento y del archivo resultante (nunca su contenido) y el identificador del certificado usado (los 16 primeros caracteres de su huella), con su emisor y si es el de firma o el de autenticación del DNIe. **Nunca** guarda el contenido de los documentos, el PIN, tu nombre ni tu DNI.

Para los [avisos de caducidad](docs/herramientas/avisos.md), `avisos.json` guarda de cada certificado vigilado su identificador, su fecha de caducidad, cuándo se vio por última vez y el último aviso enviado. Como descripción guarda, del DNIe, solo «certificado de firma» o «de autenticación»; de los demás, el nombre **enmascarado** (`E. P., JUAN`) y el emisor. Los avisos se muestran en tu pantalla con esa misma descripción, así que los puede ver quien esté delante. La revisión no se conecta a internet.

La configuración la escribes tú; el servidor nunca la cambia.

## Lo que le dices tú

Algunas herramientas usan datos que escribes en la conversación. Por ejemplo, `dnie_caducidad_documento` usa la fecha de caducidad de tu DNI, si se la das, para compararla con la de sus certificados. Esos datos se usan solo para esa respuesta: el servidor no los guarda.

## Menores

Este programa no está pensado para menores de 18 años.

## Contacto

Para dudas sobre privacidad, abre una incidencia en https://github.com/MagisterMathius/dnie-y-certificados/issues. Para avisar de un problema de seguridad, sigue [SEGURIDAD.md](SEGURIDAD.md).
