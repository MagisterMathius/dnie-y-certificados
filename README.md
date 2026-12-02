# DNIe y Certificados

[![npm](https://img.shields.io/npm/v/dnie-y-certificados)](https://www.npmjs.com/package/dnie-y-certificados) [![Pruebas](https://github.com/MagisterMathius/dnie-y-certificados/actions/workflows/ci.yml/badge.svg)](https://github.com/MagisterMathius/dnie-y-certificados/actions/workflows/ci.yml) [![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-green)](LICENSE)

Servidor MCP **local, libre y gratuito** para que Claude te ayude con la firma electrónica en España. Puede:

- diagnosticar por qué «no funciona la firma»;
- vigilar la caducidad de tus certificados y avisarte (en pantalla, en el móvil, por correo o en tu calendario);
- entender tu DNIe, también con el móvil por NFC;
- verificar documentos firmados;
- firmar con AutoFirma;
- ordenar tus justificantes: leerlos, darles un nombre claro y archivarlos en tu Paperless-ngx.

**El PIN y las contraseñas nunca pasan por la IA.** Los escribes tú, siempre, en la ventana de AutoFirma o del sistema.

> Proyecto no oficial. No tiene relación con la Policía Nacional, el Gobierno de España, la FNMT ni Anthropic.

## Estado

**Versión previa 0.9.0**, [publicada en npm](https://www.npmjs.com/package/dnie-y-certificados) ya compilada y disponible como plugin de Claude. La **1.0.0** está en camino.

En este repositorio ya hay cosas que **todavía no están en npm** y llegarán con la 1.0.0: `extraer_documento`, `identificar_justificante`, `renombrar_justificantes`, `archivar_en_paperless`, la firma en macOS (experimental) y dos correcciones al leer firmas CAdES. Si lo instalas desde npm o como plugin tienes la 0.9.0; para probar lo nuevo, instálalo [desde el código](#instalación). Todos los cambios están en [CHANGELOG.md](CHANGELOG.md).

| Fase | Qué incluye                                                                                      | Estado                                                                           |
| ---- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| 1    | Diagnóstico del equipo, certificados, DNIe y avisos de caducidad                                 | ✅ Hecha. Probada en Windows con un DNIe real                                    |
| 2    | Verificación de firmas (PDF, CAdES, XAdES, factura, Office, ODF), lista de confianza e informes  | ✅ Hecha. Probada con justificantes y documentos del BOE reales                  |
| 3    | Firma con AutoFirma: firma, lotes, cofirma, contrafirma, firma visible, perfiles y simulación    | ✅ Hecha. Probada con el DNIe en todos los formatos; la política de la AGE falla |
| 4    | Utilidades de documentos e integraciones: huellas, registro, canales de aviso, calendario, móvil | ✅ Hecha. Probada en Windows, salvo Paperless (sin servidor real)                |
| 5    | Publicación: npm, pruebas en más equipos y directorio de Anthropic                               | 🔄 En curso. La 0.9.0 ya está en npm y GitHub                                    |

En **Windows** todo está probado en un equipo real salvo lo marcado. En **macOS y Linux** está escrito con fuentes oficiales y se prueba en la integración continua, pero sin DNIe ni lector: es **experimental**, y agradecemos que nos cuentes cómo te funciona. El plan completo está en [ESPECIFICACION.md](ESPECIFICACION.md) y los cambios, en [CHANGELOG.md](CHANGELOG.md).

### Qué falta para la 1.0.0

Todas las herramientas de la especificación ya están escritas. Falta arreglar dos fallos que salieron al probar con el DNIe y, sobre todo, **probar en equipos reales** lo que queda:

- **Arreglar `politica_firma`:** la firma sale sin la política de la AGE, porque AutoFirma no la aplica desde la línea de órdenes.
- **Explicar por qué AutoFirma no firma un archivo:** ahora se dice «puede que se cancelara» aunque AutoFirma dé el motivo (por ejemplo, que el documento de Word no es válido).
- **macOS y Linux** con un DNIe y un lector de verdad, incluida la firma.
- **En Windows, con el DNIe:** el sello de tiempo, y que un lote se pare al cancelar un documento del medio.
- **Las ventanas de confirmación** que aún no ha contestado nadie de verdad: quitar un certificado caducado, guardar el informe de verificación, sacar el documento de una firma, renombrar justificantes, exportar el calendario y quitar los avisos.
- **Un certificado de la FNMT en archivo** y documentos firmados con Acrobat, Word y LibreOffice.
- **Integraciones:** `archivar_en_paperless` con un Paperless-ngx real y un canal de aviso que llegue al móvil.
- **El plugin instalado** en Claude Code y Claude Desktop, también en Windows.

Después: publicar la 1.0.0 en npm y GitHub y enviarla al directorio de Anthropic. Las listas de comprobación están en [test/manual](test/manual); si pruebas algo, cuéntanos cómo te ha ido en una [incidencia](https://github.com/MagisterMathius/dnie-y-certificados/issues).

## Herramientas

✅ probado en un equipo real · 🧪 experimental (solo probado en la integración continua) · ❌ no disponible en ese sistema

### Diagnóstico del equipo

| Herramienta            | Qué hace                                                                  | Windows | macOS | Linux |
| ---------------------- | ------------------------------------------------------------------------- | ------- | ----- | ----- |
| `diagnostico_completo` | Revisa todo y da un informe con semáforo y pasos para arreglar cada fallo | ✅      | 🧪    | 🧪    |
| `estado_autofirma`     | Instalación, versión, si hay una más nueva y si responde                  | ✅      | 🧪    | 🧪    |
| `estado_java`          | Java que usa AutoFirma                                                    | ✅      | 🧪    | 🧪    |
| `estado_lector`        | Lectores de tarjetas y si hay un DNIe dentro                              | ✅      | 🧪    | 🧪    |
| `estado_drivers_dnie`  | Controladores del DNIe y si el sistema ve sus certificados                | ✅      | 🧪    | 🧪    |
| `estado_raices`        | Certificados raíz de la FNMT y del DNIe                                   | ✅      | 🧪    | 🧪    |
| `estado_navegadores`   | Chrome, Edge y Firefox preparados para AutoFirma                          | ✅      | 🧪    | 🧪    |
| `estado_hora`          | Si el reloj está en hora                                                  | ✅      | 🧪    | 🧪    |
| `guia_reparacion`      | Pasos sencillos para cada problema                                        | ✅      | ✅    | ✅    |

### Certificados

| Herramienta                     | Qué hace                                                                      | Windows | macOS | Linux |
| ------------------------------- | ----------------------------------------------------------------------------- | ------- | ----- | ----- |
| `listar_certificados`           | Tus certificados: sistema, DNIe, Firefox y archivos .pfx/.p12                 | ✅      | 🧪    | 🧪    |
| `detalle_certificado`           | Titular, emisor, tipo, usos y fechas                                          | ✅      | 🧪    | 🧪    |
| `caducidades`                   | Del más urgente al menos                                                      | ✅      | 🧪    | 🧪    |
| `estado_revocacion`             | Si la autoridad lo ha revocado (OCSP/CRL, con firma verificada)               | ✅      | 🧪    | 🧪    |
| `buscar_pfx_olvidados`          | Copias de certificados en tus carpetas, caducadas o duplicadas                | ✅      | ✅    | ✅    |
| `comprobar_copia_seguridad`     | Qué certificados no tienen copia                                              | ✅      | 🧪    | 🧪    |
| `guia_renovacion`               | Cuándo y cómo renovar cada certificado                                        | ✅      | ✅    | ✅    |
| `guia_exportar`                 | Cómo hacer una copia, con la contraseña puesta por ti                         | ✅      | ✅    | ✅    |
| `abrir_gestor_certificados`     | Abre el gestor de certificados en tu pantalla (acción)                        | ✅      | 🧪    | 🧪    |
| `eliminar_certificado_caducado` | Quita un certificado caducado, con confirmación en una ventana (modificación) | 🧪      | ❌    | ❌    |

### DNIe

| Herramienta                      | Qué hace                                                                             | Windows | macOS | Linux |
| -------------------------------- | ------------------------------------------------------------------------------------ | ------- | ----- | ----- |
| `dnie_detectado`                 | Si hay un DNIe en el lector y si el sistema puede leerlo                             | ✅      | 🧪    | 🧪    |
| `dnie_certificados`              | Los dos certificados del DNIe y su caducidad                                         | ✅      | 🧪    | 🧪    |
| `dnie_estado_ocsp`               | Si la Policía confirma que siguen activos (OCSP, con firma verificada)               | ✅      | 🧪    | 🧪    |
| `dnie_caducidad_documento`       | Qué caduca antes, el DNI o sus certificados, y qué hacer                             | ✅      | 🧪    | 🧪    |
| `dnie_guia_renovar_certificados` | Cómo renovar los certificados en un Punto de Actualización                           | ✅      | ✅    | ✅    |
| `dnie_guia_pin`                  | Qué hacer si olvidas o bloqueas el PIN (solo información)                            | ✅      | ✅    | ✅    |
| `dnie_guia_movil`                | El DNIe con el móvil (NFC): como lector del ordenador, para firmar o para los avisos | ✅      | ✅    | ✅    |
| `dnie_probar_firma`              | Firma de prueba de un texto de ejemplo; el PIN lo escribes tú en AutoFirma (acción)  | ✅      | 🧪    | 🧪    |

### Verificación de firmas

| Herramienta            | Qué hace                                                                              | Windows | macOS | Linux |
| ---------------------- | ------------------------------------------------------------------------------------- | ------- | ----- | ----- |
| `verificar_firma`      | Si un documento firmado es válido y por qué (PDF, CAdES, XAdES, factura, Office, ODF) | ✅      | 🧪    | 🧪    |
| `quien_firmo`          | Quién firmó, con qué cargo y cuándo                                                   | ✅      | 🧪    | 🧪    |
| `integridad`           | Si el documento ha cambiado después de firmarse                                       | ✅      | 🧪    | 🧪    |
| `validez_en_fecha`     | Si el certificado era válido y no estaba revocado al firmar                           | ✅      | 🧪    | 🧪    |
| `sello_tiempo`         | Sello de tiempo de cada firma: autoridad, fecha y si es correcto                      | ✅      | 🧪    | 🧪    |
| `cadena_confianza`     | Si la autoridad está en la lista de confianza oficial (España y UE)                   | ✅      | 🧪    | 🧪    |
| `firmas_multiples`     | Orden de firmas, cofirmas y contrafirmas                                              | ✅      | 🧪    | 🧪    |
| `verificar_lote`       | Resumen de todos los documentos firmados de una carpeta                               | ✅      | 🧪    | 🧪    |
| `informe_verificacion` | Guarda un informe PDF o de texto, con confirmación (modificación)                     | 🧪      | 🧪    | 🧪    |
| `enlace_valide`        | Cómo contrastarlo en el servicio oficial VALIDe                                       | ✅      | ✅    | ✅    |

### Firma con AutoFirma

| Herramienta             | Qué hace                                                                                                        | Windows | macOS | Linux |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- | ------- | ----- | ----- |
| `firmar`                | Firma un documento con AutoFirma (PAdES, CAdES, XAdES, factura, Office, ODF), con confirmación (modificación)   | ✅      | 🧪    | 🧪    |
| `firmar_lote`           | Firma los documentos de una carpeta, con una sola confirmación (modificación)                                   | ✅      | 🧪    | 🧪    |
| `cofirmar`              | Añade otra firma al mismo nivel (modificación)                                                                  | ✅      | 🧪    | 🧪    |
| `contrafirmar`          | Firma sobre una firma existente, como un visto bueno (modificación)                                             | ✅      | 🧪    | 🧪    |
| `opciones_pdf`          | Firma visible o invisible, estilo (tinta, moderno o sencillo), página, posición, texto, rúbrica, motivo y lugar | ✅      | ✅    | ✅    |
| `opciones_cades_xades`  | CAdES implícita o explícita, XAdES envuelta, envolvente o separada, algoritmo (configuración)                   | ✅      | ✅    | ✅    |
| `opciones_sello_tiempo` | Sello de tiempo de una autoridad que configures (configuración)                                                 | ✅      | ✅    | ✅    |
| `politica_firma`        | Política de firma de la Administración General del Estado (configuración)                                       | ❌      | ❌    | ❌    |
| `perfiles`              | Guarda combinaciones de opciones con nombre (configuración)                                                     | ✅      | ✅    | ✅    |
| `simular_firma`         | Qué se haría al firmar y dónde quedaría cada archivo, sin firmar nada                                           | ✅      | ✅    | ✅    |

En Windows, con el DNIe, están probados todos los formatos (PAdES, CAdES, XAdES, Word, LibreOffice y factura electrónica), la cofirma, la contrafirma y los lotes; falta el sello de tiempo. **Error conocido:** `politica_firma` guarda la opción, pero la firma sale sin la política de la AGE ([detalles](docs/herramientas/firma.md)). La firma visible en PDF lleva por defecto el estilo «tinta»: una pluma, una mancha de tinta y un trazo de colores, sin recuadro.

### Utilidades de documentos

| Herramienta                | Qué hace                                                                                                          | Windows | macOS | Linux |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------- | ----- | ----- |
| `huella_documento`         | Huella (SHA-256 u otra) de un archivo, en hexadecimal y Base64                                                    | ✅      | 🧪    | 🧪    |
| `comparar_huella`          | Comprueba si un archivo coincide con la huella de un justificante                                                 | ✅      | 🧪    | 🧪    |
| `extraer_documento`        | Saca el documento de dentro de una firma .csig o .xsig (modificación)                                             | 🧪      | 🧪    | 🧪    |
| `preparar_pdf`             | Comprueba si un PDF se puede firmar (contraseña, certificación, PDF/A)                                            | ✅      | 🧪    | 🧪    |
| `identificar_justificante` | Lee de un justificante el organismo, el número de registro, la fecha y el CSV                                     | ✅      | 🧪    | 🧪    |
| `registro_firmas`          | Historial local de firmas, sin contenidos ni datos del titular                                                    | ✅      | 🧪    | 🧪    |
| `exportar_registro`        | Exporta el historial a CSV, con confirmación (modificación)                                                       | ✅      | 🧪    | 🧪    |
| `renombrar_justificantes`  | Da a los justificantes de una carpeta un nombre claro (fecha, organismo, número), con confirmación (modificación) | 🧪      | 🧪    | 🧪    |

### Avisos e integraciones

| Herramienta             | Qué hace                                                                                                                | Windows | macOS | Linux |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------- | ----- | ----- |
| `avisos_estado`         | Si los avisos de caducidad están programados y de qué avisarían hoy                                                     | ✅      | 🧪    | 🧪    |
| `avisos_programar`      | Programa la revisión semanal, con confirmación (configuración)                                                          | ✅      | 🧪    | 🧪    |
| `avisos_quitar`         | Quita la revisión semanal, con confirmación (modificación)                                                              | 🧪      | 🧪    | 🧪    |
| `avisos_probar`         | Muestra un aviso de prueba en pantalla (acción)                                                                         | ✅      | 🧪    | 🧪    |
| `avisos_canales`        | Canales de aviso configurados (ntfy, Telegram, correo, webhooks…), sin claves                                           | ✅      | ✅    | ✅    |
| `avisos_probar_canales` | Envía un mensaje de prueba por los canales de aviso (acción, usa internet)                                              | 🧪      | 🧪    | 🧪    |
| `exportar_calendario`   | Caducidades en un archivo .ics para Google, Outlook o Apple, con confirmación (modificación)                            | 🧪      | 🧪    | 🧪    |
| `archivar_en_paperless` | Envía justificantes y documentos firmados a tu Paperless-ngx con etiquetas, con confirmación (modificación, usa la red) | 🧪      | 🧪    | 🧪    |

Los avisos de caducidad funcionan aunque no uses Claude: una tarea programada revisa tus certificados cada semana y te avisa 90, 30 y 7 días antes. Por defecto el aviso sale en pantalla; además, puede llegarte por **ntfy, Telegram, Pushover, Gotify, correo, un webhook (n8n, Make, Zapier, Home Assistant), Discord, Slack, Teams, Google Chat, Matrix, Apprise o un comando propio**. Los canales se añaden en la terminal (`npx dnie-y-certificados canales anadir ntfy`); sus claves van al almacén de claves del sistema y nunca pasan por Claude. Más detalles en [avisos](docs/herramientas/avisos.md).

Si usas [Paperless-ngx](https://docs.paperless-ngx.com/), `archivar_en_paperless` envía allí tus justificantes con etiquetas de organismo, año y trámite. Su dirección y su token se configuran en la terminal (`npx dnie-y-certificados paperless configurar`) y el token va al almacén de claves del sistema. Más detalles en [utilidades](docs/herramientas/utilidades.md#archivar_en_paperless).

### Qué cambia algo y cómo te lo pregunta

Todas las herramientas son de **solo lectura**, salvo:

- `abrir_gestor_certificados` y `avisos_probar` solo abren una ventana o un aviso.
- `avisos_probar_canales` envía un mensaje de prueba, sin datos personales, por tus canales.
- `dnie_probar_firma` abre la ventana de AutoFirma para firmar un texto de ejemplo que se borra al terminar; el PIN lo escribes tú en esa ventana.
- `firmar`, `firmar_lote`, `cofirmar` y `contrafirmar` piden confirmación en una ventana del sistema y luego AutoFirma te pide el certificado y el PIN. Nunca sobrescriben el original.
- `archivar_en_paperless` envía a tu Paperless los documentos que elijas, después de confirmarlo en una ventana del sistema.
- `eliminar_certificado_caducado`, `informe_verificacion`, `extraer_documento`, `renombrar_justificantes`, `exportar_registro`, `exportar_calendario`, `avisos_programar` y `avisos_quitar` piden confirmación en una ventana del sistema que el chat no puede contestar por ti.

## Qué hace y qué no hace con tus datos

- **Todo se hace en tu equipo.** El servidor solo se conecta a internet para estas cosas, y cada una se puede desactivar:
  - ver si hay una versión nueva de AutoFirma (API pública de GitHub);
  - comprobar el reloj (un servidor de hora);
  - preguntar a la autoridad de un certificado si está revocado (le envía su número de serie);
  - descargar la lista de confianza oficial para verificar firmas (sin enviar nada tuyo);
  - enviar los avisos por los canales que tú añadas (sin tu nombre ni tu DNI);
  - archivar en tu propio Paperless-ngx los documentos que elijas, si lo configuras.

  Si configuras un sello de tiempo, AutoFirma envía a esa autoridad la huella de la firma, no el documento. **Los documentos que verificas o firmas nunca salen de tu equipo**; solo los que tú pidas archivar en tu Paperless, y después de confirmarlo.
- **Lo que devuelve cada herramienta llega a Claude**, como cualquier otra parte de la conversación. Por eso tu DNI, tu nombre y los números de serie salen **enmascarados** por defecto (`***4567**`).
- **Las claves de los canales de aviso y el token de Paperless** (tokens, contraseñas de aplicación) las escribes tú en la terminal y se guardan en el almacén de claves del sistema (Windows, macOS o Linux). Nunca llegan a Claude.
- **Solo guarda en tu equipo**:
  - un registro de firmas (fecha, resultado y certificado usado, sin el contenido de los documentos ni tus datos);
  - la lista de certificados que vigilan los avisos (con los nombres enmascarados);
  - una copia de las listas de confianza públicas;
  - tus opciones y perfiles de firma y tus canales de aviso;
  - los informes, documentos firmados, CSV y calendarios que pidas, siempre como archivos nuevos.

  No envía estadísticas de uso.
- De Firefox solo lee la lista de perfiles, sus módulos de seguridad y dos preferencias. Nunca el historial ni las contraseñas.

Los detalles están en la [política de privacidad](PRIVACIDAD.md).

## Instalación

Necesitas [Node.js](https://nodejs.org) 22.12 o superior y, para firmar, [AutoFirma](https://firmaelectronica.gob.es/ciudadanos/descargas) 1.9 o superior. No hace falta compilar nada: el paquete de npm ya va compilado.

**Como plugin de Claude Code** (lo más sencillo):

```powershell
claude plugin marketplace add MagisterMathius/dnie-y-certificados
```

```powershell
claude plugin install dnie-y-certificados@dnie-y-certificados
```

**En cualquier cliente de Claude con MCP** (Claude Desktop, Claude Code…), añade este servidor:

```json
{
  "mcpServers": {
    "dnie-y-certificados": { "command": "npx", "args": ["-y", "dnie-y-certificados@0.9.0"] }
  }
}
```

Los pasos detallados para cada sistema están en:

- [Windows](docs/instalacion/windows.md)
- [macOS](docs/instalacion/macos.md)
- [Linux](docs/instalacion/linux.md)

**Desde el código**, si quieres modificarlo o probar lo que aún no está en npm:

```powershell
git clone https://github.com/MagisterMathius/dnie-y-certificados.git dnie-y-certificados
cd dnie-y-certificados
npm ci
npm run compilar
```

## Uso

Pregúntale a Claude con tus palabras, por ejemplo:

- «¿Por qué no me funciona la firma con AutoFirma?»
- «Revisa si mi equipo está listo para firmar con el DNIe.»
- «¿Cuándo caducan los certificados de mi DNIe?»
- «He olvidado el PIN del DNIe, ¿qué hago?»
- «No tengo lector de tarjetas, ¿puedo usar el móvil?»
- «Avísame cuando mis certificados vayan a caducar.»
- «Pon las caducidades de mis certificados en mi calendario.»
- «¿Está bien firmado este PDF y quién lo firmó?»
- «¿Este archivo es el que presenté? El justificante dice que su huella es 3f7a…»
- «Firma el contrato.pdf con mi DNIe, con firma visible en la última página.»
- «¿Qué he firmado este mes?»
- «Pon un nombre claro a los justificantes de mi carpeta de descargas.»
- «Saca el PDF que va dentro de esta firma .csig.»

La guía de cada herramienta, con ejemplos: [diagnóstico](docs/herramientas/diagnostico.md), [certificados](docs/herramientas/certificados.md), [DNIe](docs/herramientas/dnie.md), [verificación de firmas](docs/herramientas/verificacion.md), [firma](docs/herramientas/firma.md), [utilidades y registro](docs/herramientas/utilidades.md) y [avisos](docs/herramientas/avisos.md).

### Sin Claude, desde la terminal

```powershell
npx dnie-y-certificados diagnostico
```

```powershell
npx dnie-y-certificados avisos estado
```

```powershell
npx dnie-y-certificados canales anadir ntfy
```

Todas las órdenes: `npx dnie-y-certificados --ayuda`. Desde el código, usa `node dist/index.js` en lugar de `npx dnie-y-certificados`.

## Documentación

- [Configuración](docs/configuracion.md)
- [Solución de problemas](docs/solucion-problemas.md)
- [Preguntas frecuentes](docs/preguntas-frecuentes.md)
- [Política de privacidad](PRIVACIDAD.md)
- [Seguridad](SEGURIDAD.md)
- [Cómo contribuir](CONTRIBUIR.md)
- [Propuesta de canales, calendario y móvil](docs/diseno/canales-y-movil.md)

## Licencia

[MIT](LICENSE). Libre y gratuito.
