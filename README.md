# DNIe y Certificados

Servidor MCP **local, libre y gratuito** para que Claude te ayude con la firma electrónica en España: diagnosticar por qué «no funciona la firma», vigilar la caducidad de tus certificados, entender tu DNIe y, más adelante, verificar y firmar documentos con AutoFirma.

**El PIN y las contraseñas nunca pasan por la IA.** Los escribes tú, siempre, en la ventana de AutoFirma o del sistema.

> Proyecto no oficial. No tiene relación con la Policía Nacional, el Gobierno de España, la FNMT ni Anthropic.

## Estado

En desarrollo: **fase 1** (diagnóstico, certificados, DNIe y avisos). En Windows funcionan el **diagnóstico del equipo**, los **certificados**, las herramientas del **DNIe** y los **avisos de caducidad**, probados en un equipo real con un DNIe. En **macOS y Linux** están escritos con fuentes oficiales, pero solo se han probado en la integración continua, sin DNIe ni lector: son **experimentales** y agradecemos que nos cuentes cómo te funcionan. El plan completo está en [ESPECIFICACION.md](ESPECIFICACION.md).

✅ probado en un equipo real · 🧪 experimental (solo probado en la integración continua) · ❌ no disponible en ese sistema

| Herramienta                      | Qué hace                                                                                                      | Windows | macOS | Linux |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------- | ----- | ----- |
| `diagnostico_completo`           | Revisa todo y da un informe con semáforo y pasos para arreglar cada fallo                                     | ✅      | 🧪    | 🧪    |
| `estado_autofirma`               | Instalación, versión, si hay una más nueva y si responde                                                      | ✅      | 🧪    | 🧪    |
| `estado_java`                    | Java que usa AutoFirma                                                                                        | ✅      | 🧪    | 🧪    |
| `estado_lector`                  | Lectores de tarjetas y si hay un DNIe dentro                                                                  | ✅      | 🧪    | 🧪    |
| `estado_drivers_dnie`            | Controladores del DNIe y si el sistema ve sus certificados                                                    | ✅      | 🧪    | 🧪    |
| `estado_raices`                  | Certificados raíz de la FNMT y del DNIe                                                                       | ✅      | 🧪    | 🧪    |
| `estado_navegadores`             | Chrome, Edge y Firefox preparados para AutoFirma                                                              | ✅      | 🧪    | 🧪    |
| `estado_hora`                    | Si el reloj está en hora                                                                                      | ✅      | 🧪    | 🧪    |
| `guia_reparacion`                | Pasos sencillos para cada problema                                                                            | ✅      | ✅    | ✅    |
| `listar_certificados`            | Tus certificados: sistema, DNIe, Firefox y archivos .pfx/.p12                                                 | ✅      | 🧪    | 🧪    |
| `detalle_certificado`            | Titular, emisor, tipo, usos y fechas                                                                          | ✅      | 🧪    | 🧪    |
| `caducidades`                    | Del más urgente al menos                                                                                      | ✅      | 🧪    | 🧪    |
| `estado_revocacion`              | Si la autoridad lo ha revocado (OCSP/CRL, con firma verificada)                                               | ✅      | 🧪    | 🧪    |
| `buscar_pfx_olvidados`           | Copias de certificados en tus carpetas, caducadas o duplicadas                                                | ✅      | ✅    | ✅    |
| `comprobar_copia_seguridad`      | Qué certificados no tienen copia                                                                              | ✅      | 🧪    | 🧪    |
| `guia_renovacion`                | Cuándo y cómo renovar cada certificado                                                                        | ✅      | ✅    | ✅    |
| `guia_exportar`                  | Cómo hacer una copia, con la contraseña puesta por ti                                                         | ✅      | ✅    | ✅    |
| `abrir_gestor_certificados`      | Abre el gestor de certificados en tu pantalla (acción)                                                        | ✅      | 🧪    | 🧪    |
| `eliminar_certificado_caducado`  | Quita un certificado caducado, con confirmación en una ventana del sistema (modificación)                     | ✅      | ❌    | ❌    |
| `dnie_detectado`                 | Si hay un DNIe en el lector y si el sistema puede leerlo                                                      | ✅      | 🧪    | 🧪    |
| `dnie_certificados`              | Los dos certificados del DNIe y su caducidad                                                                  | ✅      | 🧪    | 🧪    |
| `dnie_estado_ocsp`               | Si la Policía confirma que siguen activos (OCSP, con firma verificada)                                        | ✅      | 🧪    | 🧪    |
| `dnie_caducidad_documento`       | Qué caduca antes, el DNI o sus certificados, y qué hacer                                                      | ✅      | 🧪    | 🧪    |
| `dnie_guia_renovar_certificados` | Cómo renovar los certificados en un Punto de Actualización                                                    | ✅      | ✅    | ✅    |
| `dnie_guia_pin`                  | Qué hacer si olvidas o bloqueas el PIN (solo información)                                                     | ✅      | ✅    | ✅    |
| `dnie_guia_movil`                | El DNIe con el móvil (NFC): como lector del ordenador, para firmar o para los avisos                          | ✅      | ✅    | ✅    |
| `dnie_probar_firma`              | Firma de prueba de un texto de ejemplo; el PIN lo escribes tú en AutoFirma (acción)                           | ✅      | ❌    | 🧪    |
| `verificar_firma`                | Si un documento firmado es válido y por qué (PDF, CAdES, XAdES, factura, Office, ODF)                         | ✅      | 🧪    | 🧪    |
| `quien_firmo`                    | Quién firmó, con qué cargo y cuándo                                                                           | ✅      | 🧪    | 🧪    |
| `integridad`                     | Si el documento ha cambiado después de firmarse                                                               | ✅      | 🧪    | 🧪    |
| `validez_en_fecha`               | Si el certificado era válido y no estaba revocado al firmar                                                   | ✅      | 🧪    | 🧪    |
| `sello_tiempo`                   | Sello de tiempo de cada firma: autoridad, fecha y si es correcto                                              | ✅      | 🧪    | 🧪    |
| `cadena_confianza`               | Si la autoridad está en la lista de confianza europea                                                         | ✅      | 🧪    | 🧪    |
| `firmas_multiples`               | Orden de firmas, cofirmas y contrafirmas                                                                      | ✅      | 🧪    | 🧪    |
| `verificar_lote`                 | Resumen de todos los documentos firmados de una carpeta                                                       | ✅      | 🧪    | 🧪    |
| `informe_verificacion`           | Guarda un informe PDF o de texto, con confirmación (modificación)                                             | 🧪      | 🧪    | 🧪    |
| `enlace_valide`                  | Cómo contrastarlo en el servicio oficial VALIDe                                                               | ✅      | ✅    | ✅    |
| `firmar`                         | Firma un documento con AutoFirma (PAdES, CAdES, XAdES, factura, Office, ODF), con confirmación (modificación) | 🧪      | ❌    | 🧪    |
| `firmar_lote`                    | Firma los documentos de una carpeta, con una sola confirmación (modificación)                                 | 🧪      | ❌    | 🧪    |
| `cofirmar`                       | Añade otra firma al mismo nivel (modificación)                                                                | 🧪      | ❌    | 🧪    |
| `contrafirmar`                   | Firma sobre una firma existente, como un visto bueno (modificación)                                           | 🧪      | ❌    | 🧪    |
| `opciones_pdf`                   | Firma visible o invisible, página, posición, estilo, texto, rúbrica, motivo y lugar (configuración)           | ✅      | ✅    | ✅    |
| `opciones_cades_xades`           | CAdES implícita o explícita, XAdES envuelta, envolvente o separada, algoritmo (configuración)                 | ✅      | ✅    | ✅    |
| `opciones_sello_tiempo`          | Sello de tiempo de una autoridad que configures (configuración)                                               | ✅      | ✅    | ✅    |
| `politica_firma`                 | Política de firma de la Administración General del Estado (configuración)                                     | ✅      | ✅    | ✅    |
| `perfiles`                       | Guarda combinaciones de opciones con nombre (configuración)                                                   | ✅      | ✅    | ✅    |
| `simular_firma`                  | Qué se haría al firmar y dónde quedaría cada archivo, sin firmar nada                                         | ✅      | ✅    | ✅    |
| `huella_documento`               | Huella (SHA-256 u otra) de un archivo, en hexadecimal y Base64                                                | ✅      | ✅    | ✅    |
| `comparar_huella`                | Comprueba si un archivo coincide con la huella de un justificante                                             | ✅      | ✅    | ✅    |
| `preparar_pdf`                   | Comprueba si un PDF se puede firmar (contraseña, certificación, PDF/A)                                        | ✅      | ✅    | ✅    |
| `registro_firmas`                | Historial local de firmas, sin contenidos ni datos del titular                                                | ✅      | ✅    | ✅    |
| `exportar_registro`              | Exporta el historial a CSV, con confirmación (modificación)                                                   | ✅      | ✅    | ✅    |
| `avisos_estado`                  | Si los avisos de caducidad están programados y de qué avisarían hoy                                           | ✅      | 🧪    | 🧪    |
| `avisos_programar`               | Programa la revisión semanal con aviso en pantalla, con confirmación (configuración)                          | ✅      | 🧪    | 🧪    |
| `avisos_quitar`                  | Quita la revisión semanal, con confirmación (modificación)                                                    | ✅      | 🧪    | 🧪    |
| `avisos_probar`                  | Muestra un aviso de prueba en pantalla (acción)                                                               | ✅      | 🧪    | 🧪    |
| `avisos_canales`                 | Canales de aviso configurados (ntfy, Telegram, correo, webhooks…), sin claves                                 | ✅      | ✅    | ✅    |
| `avisos_probar_canales`          | Envía un mensaje de prueba por los canales de aviso (usa internet)                                            | ✅      | 🧪    | 🧪    |
| `exportar_calendario`            | Caducidades en un archivo .ics para Google, Outlook o Apple, con confirmación (modificación)                  | ✅      | ✅    | ✅    |

Todas son de **solo lectura**, salvo las marcadas:

- `abrir_gestor_certificados` y `avisos_probar` solo abren una ventana o un aviso.
- `dnie_probar_firma` abre la ventana de AutoFirma para firmar un texto de ejemplo que se borra al terminar, y el PIN lo escribes tú en esa ventana.
- `firmar`, `firmar_lote`, `cofirmar` y `contrafirmar` piden confirmación en una ventana del sistema y luego AutoFirma te pide el certificado y el PIN. Nunca sobrescriben el original.
- `eliminar_certificado_caducado`, `informe_verificacion`, `avisos_programar` y `avisos_quitar` piden confirmación en una ventana del sistema que el chat no puede contestar por ti.

Los avisos de caducidad funcionan aunque no uses Claude: una tarea programada revisa tus certificados cada semana y te avisa en pantalla 90, 30 y 7 días antes.

## Qué hace y qué no hace con tus datos

- **Todo se hace en tu equipo.** El servidor solo se conecta a internet para cuatro cosas, y puedes desactivarlas: ver si hay una versión nueva de AutoFirma (API pública de GitHub), comprobar el reloj (un servidor de hora), preguntar a la autoridad de un certificado si está revocado (le envía su número de serie) y descargar la lista de confianza oficial de la UE para verificar firmas (sin enviar nada tuyo). **Los documentos que verificas nunca salen de tu equipo.**
- **Lo que devuelve cada herramienta llega a Claude**, como cualquier otra parte de la conversación. Por eso tu DNI, tu nombre y los números de serie salen **enmascarados** por defecto (`***4567**`).
- **Solo guarda en tu equipo**: un registro de firmas (fecha, resultado y certificado usado, sin el contenido de los documentos ni tus datos), la lista de certificados que vigilan los avisos (con los nombres enmascarados), una copia de las listas de confianza públicas, tus opciones y perfiles de firma, y los informes y documentos firmados que pidas (siempre como archivos nuevos). No envía estadísticas de uso.
- De Firefox solo lee la lista de perfiles, sus módulos de seguridad y dos preferencias. Nunca el historial ni las contraseñas.

Los detalles están en la [política de privacidad](PRIVACIDAD.md).

## Instalación

Necesitas [Node.js](https://nodejs.org) 22.12 o superior y, para firmar, [AutoFirma](https://firmaelectronica.gob.es/ciudadanos/descargas) 1.9 o superior.

Mientras no esté publicado, se instala desde el código:

```powershell
git clone https://github.com/MagisterMathius/dnie-y-certificados.git dnie-y-certificados
cd dnie-y-certificados
npm ci
npm run compilar
```

Después, añádelo a tu cliente de Claude. Los pasos para cada sistema están en:

- [Windows](docs/instalacion/windows.md)
- [macOS](docs/instalacion/macos.md)
- [Linux](docs/instalacion/linux.md)

## Uso

Pregúntale a Claude con tus palabras, por ejemplo:

- «¿Por qué no me funciona la firma con AutoFirma?»
- «Revisa si mi equipo está listo para firmar con el DNIe.»
- «¿Está bien la hora de mi ordenador?»
- «¿Cuándo caducan los certificados de mi DNIe?»
- «He olvidado el PIN del DNIe, ¿qué hago?»
- «Avísame cuando mis certificados vayan a caducar.»
- «¿Está bien firmado este PDF y quién lo firmó?»
- «Firma el contrato.pdf con mi DNIe, con firma visible en la última página.»

La guía de cada herramienta, con ejemplos: [diagnóstico](docs/herramientas/diagnostico.md), [certificados](docs/herramientas/certificados.md), [DNIe](docs/herramientas/dnie.md), [verificación de firmas](docs/herramientas/verificacion.md), [firma](docs/herramientas/firma.md), [utilidades y registro](docs/herramientas/utilidades.md) y [avisos](docs/herramientas/avisos.md).

## Documentación

- [Configuración](docs/configuracion.md)
- [Solución de problemas](docs/solucion-problemas.md)
- [Preguntas frecuentes](docs/preguntas-frecuentes.md)
- [Política de privacidad](PRIVACIDAD.md)
- [Seguridad](SEGURIDAD.md)
- [Cómo contribuir](CONTRIBUIR.md)

## Licencia

[MIT](LICENSE). Libre y gratuito.
