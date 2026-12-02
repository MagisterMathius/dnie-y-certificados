# Utilidades, registro de firmas y Paperless

Herramientas pequeñas que acompañan a la firma. Ninguna se conecta a internet salvo `archivar_en_paperless`, que solo se conecta a tu propio Paperless, y los archivos tienen que estar en una [carpeta permitida](../configuracion.md).

| Herramienta                | Tipo                      | Windows | macOS | Linux |
| -------------------------- | ------------------------- | ------- | ----- | ----- |
| `huella_documento`         | Lectura                   | ✅      | 🧪    | 🧪    |
| `comparar_huella`          | Lectura                   | ✅      | 🧪    | 🧪    |
| `extraer_documento`        | Modificación              | 🧪      | 🧪    | 🧪    |
| `preparar_pdf`             | Lectura                   | ✅      | 🧪    | 🧪    |
| `identificar_justificante` | Lectura                   | ✅      | 🧪    | 🧪    |
| `renombrar_justificantes`  | Modificación              | 🧪      | 🧪    | 🧪    |
| `registro_firmas`          | Lectura                   | ✅      | 🧪    | 🧪    |
| `exportar_registro`        | Modificación              | ✅      | 🧪    | 🧪    |
| `archivar_en_paperless`    | Modificación (usa la red) | 🧪      | 🧪    | 🧪    |

## `huella_documento`

Calcula la huella (hash) de un archivo: SHA-256 por defecto, o SHA-384, SHA-512, SHA-1 o MD5. La devuelve en hexadecimal y en Base64, las dos formas en que suele aparecer en los justificantes. SHA-1 y MD5 ya no se consideran seguros: solo sirven para comparar con justificantes antiguos.

**Ejemplo:** «¿Cuál es la huella SHA-256 de la solicitud.pdf?»

## `comparar_huella`

Comprueba si un archivo es exactamente el que indica una huella, por ejemplo la de un justificante de registro. Acepta la huella en hexadecimal (con o sin espacios, dos puntos o guiones) o en Base64, y reconoce el algoritmo por su longitud.

**Ejemplo:** «¿Este PDF es el que presenté? El justificante dice que su huella es 3f7a…»

## `extraer_documento`

Saca el documento original que va dentro de una firma y lo guarda como un archivo nuevo junto a ella: de `factura.pdf.csig` sale `factura_extraido.pdf`. Antes aparece una ventana del sistema para confirmar. La firma no se toca y nunca se sobrescribe nada: si el archivo ya existe, se añade un número.

Sirve para:

- firmas CAdES implícitas (`.csig`, `.p7s`, `.p7m`), las que llevan el documento dentro;
- firmas XAdES de AutoFirma (`.xsig`) «envolventes» (enveloping) y «separadas» en el mismo archivo (detached, con el documento en un elemento `CONTENT`);
- firmas XAdES «envueltas» (enveloped) y facturas electrónicas: sale el XML sin las firmas.

No sirve para las firmas separadas que solo guardan la huella del documento (CAdES explícita o XAdES que apunta a otro archivo): ahí el documento es otro archivo, que suele estar junto a la firma. En un PDF, un Word o un documento de LibreOffice la firma va dentro del propio documento, así que no hay nada que sacar.

Además dice si el documento sigue igual que cuando se firmó y da su huella SHA-256, para compararla con la de un justificante. No comprueba quién firmó ni si su certificado era válido: eso lo hace [`verificar_firma`](verificacion.md).

Si el documento es XML, se escribe de nuevo a partir de la firma: el contenido es el mismo, pero los espacios o la primera línea pueden no ser idénticos al archivo original, y entonces su huella no coincide con la de ese archivo.

Si dos elementos de la firma tienen el mismo identificador, no saca nada: no se podría saber cuál es el que se firmó, y es una señal típica de manipulación.

**Ejemplo:** «Saca el PDF que hay dentro de contrato.pdf.csig.»

## `preparar_pdf`

Comprueba si un PDF se puede firmar con AutoFirma antes de intentarlo:

- que sea un PDF y no esté dañado o a medio descargar;
- que no esté protegido con contraseña (este servidor nunca maneja contraseñas: hay que quitar la protección antes, desde el programa que lo creó);
- que no tenga una firma de certificación que prohíba cualquier cambio;
- si ya tiene firmas o declara ser PDF/A (formato de archivo a largo plazo). No comprueba si cumple esa norma.

Solo lee la estructura del PDF: no lo abre con contraseña ni lo cambia.

## `identificar_justificante`

Lee un justificante de registro en PDF (el que da una sede o un registro electrónico al presentar algo) y saca:

- el **organismo**: del texto («Organismo destinatario:», «Destino:», «Órgano:»…); si no aparece, del sello electrónico que firma el justificante; y si tampoco, de la cabecera («AGENCIA …», «Ayuntamiento de …»);
- el **número de registro** («Número de Registro:», «Nº de entrada:», «Ref:» en los registros de entrada…);
- la **fecha** de presentación o de registro; si el texto no la dice, la del sello de tiempo de la firma;
- el **código seguro de verificación (CSV)**.

Dice también si el PDF está firmado y si ha cambiado desde que se firmó, sin comprobar la revocación ni la confianza (eso lo hace [`verificar_firma`](verificacion.md)).

Por defecto, el CSV sale enmascarado, porque con él cualquiera puede descargar el documento completo de la sede, y el asunto no se muestra, porque suele llevar datos personales (direcciones, motivos de salud…). Los dos se muestran si pides los datos completos.

Cada sede escribe sus justificantes a su manera: la herramienta busca etiquetas habituales en español y dice qué dato no encuentra. Se ha probado con justificantes reales de una agencia tributaria municipal y de la Comunidad de Madrid. No lee PDF escaneados, que son imágenes sin texto.

El texto del PDF se lee en tu equipo con pdf.js, el lector de PDF de Mozilla (a través del paquete unpdf), sin conectarse a internet.

**Ejemplo:** «¿De qué organismo es este justificante y qué número de registro tiene?»

## `renombrar_justificantes`

Da un nombre claro a los justificantes en PDF de una carpeta permitida, con los datos que saca `identificar_justificante`. Por defecto, `{fecha} - {organismo} - {numero}`: por ejemplo, `descarga (3).pdf` pasa a `2026-07-15 - Agencia Municipal Tributaria - 2026018578.pdf`.

- Solo cambia los PDF que son justificantes de registro y tienen todos los datos del patrón; los demás los deja como están y dice por qué. Tampoco toca los que han cambiado después de firmarse.
- Antes de renombrar, enseña la lista de cambios en una ventana del sistema; si no pulsas «Sí», no cambia nada.
- No cambia el contenido de los archivos, no mira subcarpetas y nunca pisa otro archivo: si el nombre ya existe, añade un número (`… (2).pdf`).
- Se puede pedir otro patrón con `{fecha}` (AAAA-MM-DD), `{organismo}`, `{numero}` y `{tramite}` (las primeras palabras del asunto). `{tramite}` puede llevar datos personales, así que no se usa salvo que lo pidas. El patrón tiene que llevar `{fecha}` o `{numero}`.
- Los nombres se limpian para que valgan en Windows, macOS y Linux (sin `\ / : * ? " < > |`).

**Ejemplo:** «Pon nombres claros a los justificantes de la carpeta Trámites.»

## `registro_firmas`

Muestra el historial local de firmas hechas con este servidor: fecha, operación, formato, resultado, documento, archivo resultante y certificado usado (identificador corto y emisor). Se puede limitar el número de anotaciones o pedir solo las de una fecha en adelante (`desde`, en formato AAAA-MM-DD).

El historial no guarda contenidos, nombres del titular ni DNI. Está en `registro-firmas.jsonl`, junto a la configuración.

## `exportar_registro`

Guarda el historial en un archivo CSV nuevo (`registro-firmas-AAAA-MM-DD.csv`) en la carpeta permitida que indiques, listo para Excel o LibreOffice: separador `;` y codificación UTF-8. Antes aparece una ventana del sistema para confirmar. Nunca sobrescribe: si el archivo ya existe, añade un número.

Los nombres de archivo que empiezan por `=`, `+`, `-` o `@` se escriben precedidos de `'`, para que la hoja de cálculo no los tome por fórmulas.

## `archivar_en_paperless`

Envía a tu [Paperless-ngx](https://docs.paperless-ngx.com/), el gestor documental que tengas instalado en tu equipo o en tu servidor, los justificantes y documentos firmados que elijas (hasta 20 cada vez), con:

- **título**: «Justificante 2026018578 · Agencia Municipal Tributaria» en los justificantes, o el nombre del archivo en los demás;
- **fecha** del documento (la de registro, o la de la firma);
- **etiquetas**: el organismo, el año, «Justificante» y, si los pides, el trámite (`tramite`, por ejemplo «IBI 2026») y otras etiquetas. Las que no existen en Paperless se crean.

El CSV y el asunto nunca se envían como título ni como etiqueta. Antes de enviar aparece una ventana del sistema con la lista de documentos y etiquetas; si no pulsas «Sí», no se envía nada. Paperless procesa cada documento aparte: la herramienta espera unos segundos y dice si ya está archivado, si sigue en proceso o si ya estaba (Paperless no guarda duplicados).

### Configurarlo

En una terminal (nunca en el chat):

```
npx dnie-y-certificados paperless configurar
```

Pide la dirección de tu Paperless y su token de la API, que se crea en Paperless, en «Mi perfil». Comprueba que funcionan antes de guardarlos: la dirección en `paperless.json`, junto a la configuración, y el token en el almacén de claves del sistema. La dirección tiene que ser HTTPS; solo se admite HTTP dentro de tu red local (`localhost`, `192.168.…`, `10.…`, `*.local`…), para que el token no viaje sin cifrar por internet.

Otras órdenes: `paperless estado`, `paperless probar` (comprueba la conexión sin enviar nada) y `paperless quitar`. Para no enviar nada aunque esté configurado, pon `"red": { "paperless": false }` en la [configuración](../configuracion.md).

Datos de la API tomados de la [documentación](https://github.com/paperless-ngx/paperless-ngx/blob/dev/docs/api.md) y del código oficiales de Paperless-ngx.

**Ejemplo:** «Archiva en Paperless los justificantes del IBI, con la etiqueta IBI 2026.»
