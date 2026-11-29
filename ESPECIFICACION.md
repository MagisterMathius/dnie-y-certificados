# DNIe y Certificados — MCP para AutoFirma y DNIe

Especificación funcional · 28 de noviembre de 2026

## Objetivo y principios

Un servidor MCP local, libre y gratuito, para Windows, macOS y Linux que permite a Claude diagnosticar el equipo, vigilar certificados, verificar firmas y firmar con AutoFirma, sin que la clave ni el PIN pasen nunca por la IA.

- **El PIN nunca pasa por el MCP.** Lo escribe siempre la persona en la ventana de AutoFirma, del sistema o del lector. El MCP no tiene ninguna herramienta que lo pida ni lo guarde.
- **Todo local.** Ningún documento ni dato personal sale del PC, salvo las consultas de revocación (OCSP/CRL) a las autoridades de certificación, que se pueden desactivar.
- **Solo lectura por defecto.** Cada herramienta se marca como de lectura o de modificación. Firmar, sobrescribir o mover archivos pide confirmación explícita.
- **Datos protegidos.** El número de DNI, el número de serie y los datos del titular se muestran enmascarados salvo que se pidan expresamente.
- **Nada de contraseñas en archivos.** No se guardan contraseñas de .pfx/.p12; si un almacén las necesita, las pide la ventana del sistema.
- **Carpetas permitidas.** El MCP solo lee y escribe en las carpetas que el usuario configure.
- **Transparente.** Toda operación de firma queda anotada en un registro local legible.

## 1. Diagnóstico del equipo

La función que más problemas resuelve a la gente: decir por qué "no funciona la firma" y cómo arreglarlo, antes de un trámite.

| Herramienta            | Qué hace                                                                                       | Tipo    |
| ---------------------- | ---------------------------------------------------------------------------------------------- | ------- |
| `diagnostico_completo` | Revisa todo lo de abajo y da un informe con semáforo y pasos para arreglar cada fallo          | Lectura |
| `estado_autofirma`     | Si está instalado, versión, si hay una más nueva y si funciona su modo de línea de comandos    | Lectura |
| `estado_java`          | Java que usa AutoFirma y su versión                                                            | Lectura |
| `estado_lector`        | Lectores de tarjetas conectados (USB o integrados) y si hay tarjeta dentro                     | Lectura |
| `estado_drivers_dnie`  | Si están instalados los controladores del DNIe y si el sistema ve sus certificados             | Lectura |
| `estado_raices`        | Si están instalados los certificados raíz necesarios (FNMT, DNIe, otras autoridades españolas) | Lectura |
| `estado_navegadores`   | Si Chrome, Edge y Firefox están preparados para AutoFirma y ven los certificados               | Lectura |
| `estado_hora`          | Si el reloj del sistema está en hora (un reloj desajustado invalida firmas y conexiones)       | Lectura |
| `guia_reparacion`      | Instrucciones paso a paso, en lenguaje sencillo, para cada problema detectado                  | Lectura |

## 2. Certificados

Inventario completo de todos los certificados del equipo, con caducidad, validez y avisos.

| Herramienta                     | Qué hace                                                                                                                                                                | Tipo         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `listar_certificados`           | Todos los certificados con clave privada: almacén del sistema (Windows o Llavero de macOS), NSS en Linux, Firefox, DNIe y archivos .pfx/.p12 de las carpetas permitidas | Lectura      |
| `detalle_certificado`           | Titular, emisor, tipo (ciudadano, representante, empleado público, sello), usos permitidos y fechas                                                                     | Lectura      |
| `caducidades`                   | Días que quedan para cada certificado, ordenados del más urgente al menos                                                                                               | Lectura      |
| `estado_revocacion`             | Si un certificado sigue vigente o ha sido revocado, consultando a su autoridad                                                                                          | Lectura      |
| `buscar_pfx_olvidados`          | Encuentra copias de certificados en el disco (.pfx, .p12) y avisa de las que están caducadas o duplicadas                                                               | Lectura      |
| `comprobar_copia_seguridad`     | Avisa si un certificado no tiene copia en ningún sitio conocido                                                                                                         | Lectura      |
| `guia_renovacion`               | Cuándo y cómo renovar cada certificado según su emisor (FNMT online antes de caducar, DNIe en comisaría, etc.)                                                          | Lectura      |
| `guia_exportar`                 | Pasos para hacer una copia del certificado; la contraseña la pone siempre el usuario en la ventana del sistema                                                          | Lectura      |
| `abrir_gestor_certificados`     | Abre el gestor de certificados del sistema (Windows, Acceso a Llaveros de macOS o el de Firefox) en la pantalla del usuario                                             | Acción       |
| `eliminar_certificado_caducado` | Quita del almacén un certificado ya caducado, con confirmación y solo si el usuario lo pide                                                                             | Modificación |

## 3. DNIe

El DNIe tiene dos certificados (autenticación y firma) que caducan antes que el propio documento, y eso pilla a mucha gente en mitad de un trámite.

| Herramienta                      | Qué hace                                                                                              | Tipo    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- | ------- |
| `dnie_detectado`                 | Si hay un DNIe en el lector y si el sistema puede leerlo                                              | Lectura |
| `dnie_certificados`              | Los dos certificados del DNIe, su estado y su caducidad                                               | Lectura |
| `dnie_estado_ocsp`               | Consulta al servicio de validación de la Policía si los certificados siguen activos                   | Lectura |
| `dnie_caducidad_documento`       | Diferencia entre la caducidad del DNI físico y la de sus certificados, si el usuario la indica        | Lectura |
| `dnie_guia_renovar_certificados` | Cómo renovar los certificados en un punto de actualización de comisaría, qué llevar y cómo pedir cita | Lectura |
| `dnie_guia_pin`                  | Qué hacer si se olvida o se bloquea el PIN (solo información; el MCP nunca toca el PIN)               | Lectura |
| `dnie_probar_firma`              | Firma de prueba de un texto de ejemplo para comprobar que todo funciona; el PIN lo escribe el usuario | Acción  |

Pendiente de comprobar: qué datos expone el DNIe sin PIN según su versión (3.0, 4.0), si el lector NFC del móvil se puede usar desde el ordenador, y qué controlador del DNIe es más fiable en macOS y Linux.

## 4. Verificación de firmas

Responder en lenguaje sencillo a "¿este documento está bien firmado y por quién?", también con firmas de Acrobat o Word.

| Herramienta            | Qué hace                                                                                                                                | Tipo         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `verificar_firma`      | Comprueba un documento firmado (PDF/PAdES, CAdES .csig/.p7s, XAdES .xsig/.xml, Office, ODF, factura electrónica): válida o no y por qué | Lectura      |
| `quien_firmo`          | Firmantes, cargo o representación si consta, fecha y hora de cada firma                                                                 | Lectura      |
| `integridad`           | Si el documento se ha modificado después de firmarse                                                                                    | Lectura      |
| `validez_en_fecha`     | Si el certificado era válido y no estaba revocado en el momento de la firma                                                             | Lectura      |
| `sello_tiempo`         | Si la firma lleva sello de tiempo, de qué autoridad y si es válido                                                                      | Lectura      |
| `cadena_confianza`     | Si el certificado viene de una autoridad reconocida en la lista de confianza europea                                                    | Lectura      |
| `firmas_multiples`     | Orden de firmas, cofirmas y contrafirmas en un mismo documento                                                                          | Lectura      |
| `verificar_lote`       | Revisa todos los documentos de una carpeta y da un resumen                                                                              | Lectura      |
| `informe_verificacion` | Genera un informe PDF o de texto con el resultado, para guardar o enviar                                                                | Modificación |
| `enlace_valide`        | Indica cómo contrastar el resultado en el servicio oficial VALIDe                                                                       | Lectura      |

## 5. Firma

Todo lo que permite el modo de línea de comandos de AutoFirma, con el PIN siempre en manos del usuario.

| Herramienta            | Qué hace                                                                                                      | Tipo          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- | ------------- |
| `firmar`               | Firma un documento eligiendo certificado y formato (automático, PAdES, CAdES, XAdES, FacturaE, Office, ODF)   | Modificación  |
| `firmar_lote`          | Firma todos los documentos de una carpeta con las mismas opciones; muestra la lista y pide confirmación antes | Modificación  |
| `cofirmar`             | Añade otra firma al mismo nivel (varias personas firman el mismo documento)                                   | Modificación  |
| `contrafirmar`         | Firma sobre una firma existente (por ejemplo, un visto bueno)                                                 | Modificación  |
| `opciones_pdf`         | Firma visible o invisible, página, posición, imagen o rúbrica, motivo y lugar                                 | Configuración |
| `opciones_cades_xades` | Implícita o explícita, envolvente o envuelta, algoritmo                                                       | Configuración |
| `sello_tiempo`         | Añadir sello de tiempo de una autoridad configurada, si está disponible                                       | Configuración |
| `politica_firma`       | Aplicar la política de firma de la Administración (AGE) cuando el trámite lo exija                            | Configuración |
| `perfiles`             | Guardar combinaciones de opciones con nombre ("factura", "contrato", "trámite AEAT")                          | Configuración |
| `simular_firma`        | Muestra qué se haría y dónde quedaría cada archivo, sin firmar nada                                           | Lectura       |

Nunca se sobrescribe el original: el documento firmado se guarda con un nombre nuevo junto al original o en la carpeta elegida.

## 6. Utilidades de documentos

Pequeñas herramientas que acompañan a la firma y que hoy obligan a buscar programas sueltos.

| Herramienta                | Qué hace                                                                                           | Tipo         |
| -------------------------- | -------------------------------------------------------------------------------------------------- | ------------ |
| `huella_documento`         | Calcula la huella (hash SHA-256 u otra) de un archivo                                              | Lectura      |
| `comparar_huella`          | Comprueba si un archivo coincide con una huella dada, por ejemplo la de un justificante            | Lectura      |
| `extraer_documento`        | Saca el documento original de dentro de una firma .csig o .xsig                                    | Modificación |
| `preparar_pdf`             | Comprueba que un PDF se puede firmar (sin contraseña, sin protección que lo impida, no PDF/A roto) | Lectura      |
| `identificar_justificante` | Lee un justificante firmado y saca organismo, número de registro y fecha                           | Lectura      |
| `renombrar_justificantes`  | Renombra justificantes con un patrón claro (fecha, organismo, trámite), con confirmación           | Modificación |

## 7. Integraciones y avisos

Los avisos de caducidad necesitan funcionar aunque no se hable con Claude, así que el proyecto incluye una pieza que corre sola.

| Pieza                        | Qué hace                                                                                                                                                                             | Tipo         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| Tarea programada del sistema | Programador de tareas en Windows, launchd en macOS, systemd o cron en Linux: comprueba los certificados cada semana y avisa con 90, 30 y 7 días de antelación (plazos configurables) | Instalable   |
| Canales de aviso             | Cada persona elige el suyo: webhook genérico (n8n, Make, Zapier, Home Assistant), correo, ntfy, Telegram o un comando propio                                                         | Opcional     |
| Notificación del sistema     | Aviso en pantalla en Windows, macOS o Linux si no se configura otro canal                                                                                                            | Por defecto  |
| Evento en calendario         | Crea un recordatorio en Google Calendar u Outlook antes de cada caducidad                                                                                                            | Opcional     |
| `archivar_en_paperless`      | Envía justificantes y documentos firmados a Paperless-ngx con etiquetas (trámite, organismo, año)                                                                                    | Modificación |
| `registro_firmas`            | Historial local de qué se firmó, cuándo, con qué certificado y dónde quedó (sin guardar el contenido)                                                                                | Lectura      |
| `exportar_registro`          | Exporta ese historial a CSV                                                                                                                                                          | Modificación |

## 8. Fuera de alcance y fases

Se construye por fases para tener algo útil cuanto antes. Acordado el 29/11/2026: la primera publicación es una versión previa (0.9.0) con lo hecho hasta la fase 4, y la 1.0.0 incluirá todas las fases.

**Queda fuera, a propósito:**

- Escribir, guardar o recordar el PIN o contraseñas de certificados.
- Entrar en sedes electrónicas (Cl@ve, Carpeta Ciudadana, notificaciones DEHú) o presentar trámites: se hacen en el navegador, con el usuario delante.
- Pedir o descargar certificados nuevos de la FNMT: el MCP solo guía.
- Desbloquear o cambiar el PIN del DNIe.

**Fases:**

1. **Diagnóstico y certificados:** secciones 1, 2 y 3, y tarea programada con avisos.
2. **Verificación:** sección 4 completa e informes.
3. **Firma:** sección 5 completa, con perfiles y firma por lotes.
4. **Utilidades e integraciones:** secciones 6 y 7 (Paperless, calendario, registro).
5. **Publicación:** documentación, pruebas en varios equipos, GitHub y, cuando esté maduro, directorio de Anthropic.

## 9. Requisitos técnicos y publicación

Node.js y TypeScript para Windows, macOS y Linux, apoyado en AutoFirma (`AutoFirmaCommandLine.exe` en Windows) y en los almacenes de certificados de cada sistema.

- **Plataforma:** Windows 10/11, macOS (Intel y Apple Silicon) y Linux desde la primera versión.
- **Dependencias:** AutoFirma 1.9 o superior, Node.js y controladores del DNIe para las funciones del DNIe (en macOS y Linux, a través de su módulo PKCS#11).
- **Pruebas:** en Windows, macOS y Linux, con DNIe real y lector, con certificado FNMT y con documentos firmados por Acrobat, Word y AutoFirma.
- **Idioma:** herramientas, mensajes y documentación en español; inglés más adelante.
- **Licencia:** MIT, libre y gratuita.
- **GitHub:** repositorio con documentación completa en español: instalación paso a paso para cada sistema, guía de cada herramienta con ejemplos, solución de problemas, preguntas frecuentes, configuración de avisos y política de privacidad.
- **Directorio de Anthropic:** cada herramienta marcada como de lectura o de modificación, política de privacidad en el README e instrucciones claras; un MCP local se envía dentro de un plugin.

**Decisiones tomadas:**

- Nombre: **DNIe y Certificados**.
- La versión previa 0.9.0 se publica con lo hecho hasta la fase 4; la 1.0.0 incluye todas las fases.
- Avisos con canales configurables; cada persona usa su plataforma.
- Publicación en GitHub y después en el directorio de Anthropic.

## Fuentes

- [Uso de AutoFirma por línea de comandos (ejemplos)](https://clubdelphi.com/foros/showthread.php?p=561159)
- [Código de AutoFirma en GitHub](https://github.com/ctt-gob-es/clienteafirma/issues/47)
- [Manual de AutoFirma 1.9](https://firmaelectronica.gob.es/content/dam/firmaelectronica/ciudadanos/descargas/pdf/AF-manual-instalacion-usuarios-ES%20v1-9.pdf)
- [Requisitos del directorio de Anthropic](https://claude.com/docs/connectors/building/submission)
