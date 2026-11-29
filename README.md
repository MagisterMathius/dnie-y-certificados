# DNIe y Certificados

Servidor MCP **local, libre y gratuito** para que Claude te ayude con la firma electrónica en España: diagnosticar por qué «no funciona la firma», vigilar la caducidad de tus certificados, entender tu DNIe y, más adelante, verificar y firmar documentos con AutoFirma.

**El PIN y las contraseñas nunca pasan por la IA.** Los escribes tú, siempre, en la ventana de AutoFirma o del sistema.

> Proyecto no oficial. No tiene relación con la Policía Nacional, el Gobierno de España, la FNMT ni Anthropic.

## Estado

En desarrollo: **fase 1** (diagnóstico, certificados, DNIe y avisos). En Windows ya funcionan el **diagnóstico del equipo**, los **certificados**, las herramientas del **DNIe**, probadas con un DNIe real, y los **avisos de caducidad** en pantalla. macOS y Linux llegan en el último paso de la fase 1. El plan completo está en [ESPECIFICACION.md](ESPECIFICACION.md).

| Herramienta                      | Qué hace                                                                                  | Windows | macOS     | Linux     |
| -------------------------------- | ----------------------------------------------------------------------------------------- | ------- | --------- | --------- |
| `diagnostico_completo`           | Revisa todo y da un informe con semáforo y pasos para arreglar cada fallo                 | ✅      | parcial   | parcial   |
| `estado_autofirma`               | Instalación, versión, si hay una más nueva y si responde                                  | ✅      | parcial   | parcial   |
| `estado_java`                    | Java que usa AutoFirma                                                                    | ✅      | pendiente | pendiente |
| `estado_lector`                  | Lectores de tarjetas y si hay un DNIe dentro                                              | ✅      | pendiente | pendiente |
| `estado_drivers_dnie`            | Controladores del DNIe y si el sistema ve sus certificados                                | ✅      | pendiente | pendiente |
| `estado_raices`                  | Certificados raíz de la FNMT y del DNIe                                                   | ✅      | pendiente | pendiente |
| `estado_navegadores`             | Chrome, Edge y Firefox preparados para AutoFirma                                          | ✅      | pendiente | pendiente |
| `estado_hora`                    | Si el reloj está en hora                                                                  | ✅      | parcial   | parcial   |
| `guia_reparacion`                | Pasos sencillos para cada problema                                                        | ✅      | ✅        | ✅        |
| `listar_certificados`            | Tus certificados: sistema, DNIe, Firefox y archivos .pfx/.p12                             | ✅      | parcial   | parcial   |
| `detalle_certificado`            | Titular, emisor, tipo, usos y fechas                                                      | ✅      | parcial   | parcial   |
| `caducidades`                    | Del más urgente al menos                                                                  | ✅      | parcial   | parcial   |
| `estado_revocacion`              | Si la autoridad lo ha revocado (OCSP/CRL, con firma verificada)                           | ✅      | parcial   | parcial   |
| `buscar_pfx_olvidados`           | Copias de certificados en tus carpetas, caducadas o duplicadas                            | ✅      | ✅        | ✅        |
| `comprobar_copia_seguridad`      | Qué certificados no tienen copia                                                          | ✅      | parcial   | parcial   |
| `guia_renovacion`                | Cuándo y cómo renovar cada certificado                                                    | ✅      | ✅        | ✅        |
| `guia_exportar`                  | Cómo hacer una copia, con la contraseña puesta por ti                                     | ✅      | ✅        | ✅        |
| `abrir_gestor_certificados`      | Abre el gestor de certificados en tu pantalla (acción)                                    | ✅      | pendiente | pendiente |
| `eliminar_certificado_caducado`  | Quita un certificado caducado, con confirmación en una ventana del sistema (modificación) | ✅      | pendiente | pendiente |
| `dnie_detectado`                 | Si hay un DNIe en el lector y si el sistema puede leerlo                                  | ✅      | pendiente | pendiente |
| `dnie_certificados`              | Los dos certificados del DNIe y su caducidad                                              | ✅      | pendiente | pendiente |
| `dnie_estado_ocsp`               | Si la Policía confirma que siguen activos (OCSP, con firma verificada)                    | ✅      | pendiente | pendiente |
| `dnie_caducidad_documento`       | Qué caduca antes, el DNI o sus certificados, y qué hacer                                  | ✅      | parcial   | parcial   |
| `dnie_guia_renovar_certificados` | Cómo renovar los certificados en un Punto de Actualización                                | ✅      | ✅        | ✅        |
| `dnie_guia_pin`                  | Qué hacer si olvidas o bloqueas el PIN (solo información)                                 | ✅      | ✅        | ✅        |
| `dnie_probar_firma`              | Firma de prueba de un texto de ejemplo; el PIN lo escribes tú en AutoFirma (acción)       | ✅      | pendiente | pendiente |
| `avisos_estado`                  | Si los avisos de caducidad están programados y de qué avisarían hoy                       | ✅      | pendiente | pendiente |
| `avisos_programar`               | Programa la revisión semanal con aviso en pantalla, con confirmación (configuración)      | ✅      | pendiente | pendiente |
| `avisos_quitar`                  | Quita la revisión semanal, con confirmación (modificación)                                | ✅      | pendiente | pendiente |
| `avisos_probar`                  | Muestra un aviso de prueba en pantalla (acción)                                           | ✅      | pendiente | pendiente |

Todas son de **solo lectura**, salvo las marcadas:

- `abrir_gestor_certificados` y `avisos_probar` solo abren una ventana o un aviso.
- `dnie_probar_firma` abre la ventana de AutoFirma para firmar un texto de ejemplo que se borra al terminar, y el PIN lo escribes tú en esa ventana.
- `eliminar_certificado_caducado`, `avisos_programar` y `avisos_quitar` piden confirmación en una ventana del sistema que el chat no puede contestar por ti.

Los avisos de caducidad funcionan aunque no uses Claude: una tarea programada revisa tus certificados cada semana y te avisa en pantalla 90, 30 y 7 días antes.

## Qué hace y qué no hace con tus datos

- **Todo se hace en tu equipo.** El servidor solo se conecta a internet para tres cosas, y puedes desactivarlas: ver si hay una versión nueva de AutoFirma (API pública de GitHub), comprobar el reloj (un servidor de hora) y preguntar a la autoridad de un certificado si está revocado (le envía su número de serie).
- **Lo que devuelve cada herramienta llega a Claude**, como cualquier otra parte de la conversación. Por eso tu DNI, tu nombre y los números de serie salen **enmascarados** por defecto (`***4567**`).
- **Solo guarda dos archivos en tu equipo**: un registro de firmas (fecha, resultado y certificado usado, sin el contenido de los documentos ni tus datos) y la lista de certificados que vigilan los avisos (con los nombres enmascarados). No envía estadísticas de uso.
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

La guía de cada herramienta, con ejemplos: [diagnóstico](docs/herramientas/diagnostico.md), [certificados](docs/herramientas/certificados.md), [DNIe](docs/herramientas/dnie.md) y [avisos](docs/herramientas/avisos.md).

## Documentación

- [Configuración](docs/configuracion.md)
- [Solución de problemas](docs/solucion-problemas.md)
- [Preguntas frecuentes](docs/preguntas-frecuentes.md)
- [Política de privacidad](PRIVACIDAD.md)
- [Seguridad](SEGURIDAD.md)
- [Cómo contribuir](CONTRIBUIR.md)

## Licencia

[MIT](LICENSE). Libre y gratuito.
