# Resultados de las pruebas manuales

Solo resultados y datos técnicos públicos. **Nunca datos personales** (nombre, DNI, número de serie, ATR completo).

## 28/11/2026 · Windows 11 Pro · Lector integrado HP Skylab · DNIe emitido en 2026

Versión del servidor: 0.1.0 (commit posterior a `4b3e4d3`). Software: Instalable DNIe 15.0.2, AutoFirma 1.9.

### Sin tarjeta

- [x] `estado_lector`: aparece el lector y dice «sin tarjeta» (ámbar).
- [x] `estado_drivers_dnie`: el sistema no ve certificados del DNIe y lo explica como normal.

### Con el DNIe dentro

- [x] `estado_lector`: «hay un DNIe dentro». El ATR encaja con el patrón de OpenSC.
- [x] `estado_drivers_dnie`: el sistema ve 2 certificados del DNIe (propagados al almacén «Personal» del usuario por Windows).
- [x] Clave de ambos en «Microsoft Smart Card Key Storage Provider» (se detecta `en_tarjeta`) sin abrir la clave.
- [x] Emisor de los dos certificados: `CN=AC DNIE 004, OU=DNIE, O=DIRECCION GENERAL DE LA POLICIA, C=ES`.
- [x] Políticas: firma `2.16.724.1.2.2.2.3`, autenticación `2.16.724.1.2.2.2.4`.
- [x] Firma: uso «no repudio», cualificado (QcCompliance) y en dispositivo seguro (QSCD). Autenticación: uso «firma digital», no cualificado.
- [x] Validez de los certificados: 2 años.
- [x] Revocación: OCSP en `http://ocsp.dnie.es`; los certificados **no** traen punto de distribución de CRL. Certificado del emisor en `http://pki.policia.es/dnie/certs/AC004.crt`.
- [x] `diagnostico_completo` con el DNIe dentro: lector, controladores, raíces, navegadores y hora en verde; solo avisa de AutoFirma 1.9.2.
- [x] Ninguna ventana de PIN durante las comprobaciones (confirmado por la persona que hizo la prueba).

### Fallo encontrado y corregido

- En el DNIe, el atributo de apellidos (`2.5.4.4`) **solo trae el primer apellido**; el segundo aparece únicamente en el nombre común (CN). El enmascarado dejaba ver ese segundo apellido. Corregido: si se conoce el nombre de pila, toda otra palabra del CN fuera de paréntesis pasa a inicial. Prueba de regresión en `test/unitarias/certificado.test.ts`.

## 28/11/2026 · Sección 2 (certificados) en el mismo equipo, con el DNIe en el lector

- [x] `listar_certificados`: los 2 certificados del DNIe, enmascarados; 4 certificados técnicos de Windows contados aparte.
- [x] `caducidades`, `detalle_certificado`, `guia_renovacion`, `guia_exportar` y `comprobar_copia_seguridad` (el DNIe «no se puede ni hace falta copiar»).
- [x] `estado_revocacion`: OCSP de `ocsp.dnie.es` responde «vigente» con la firma verificada (unos 100 ms).
- [x] Revocación de un certificado público de la FNMT (el de su sede): OCSP y CRL responden «vigente» con firma verificada.
- [x] Firefox: se lee `cert9.db` del perfil (sin certificados personales en este equipo).
- [x] Archivos .pfx/.p12 generados con OpenSSL 3.5: el que va sin cifrar se lee; el cifrado solo se detecta como protegido.
- [x] `abrir_gestor_certificados`: abre «Certificados - Usuario actual».
- [ ] `eliminar_certificado_caducado` con un certificado caducado de prueba: aparece la ventana, «No» no borra nada y «Sí» lo quita (pendiente: necesita que la persona conteste la ventana).
- [ ] `buscar_pfx_olvidados` con carpetas permitidas configuradas y copias reales (pendiente: no hay carpetas configuradas).

## 29/11/2026 · Sección 3 (DNIe) en el mismo equipo, con el DNIe en el lector

- [x] `dnie_detectado`: verde; reconoce el DNIe por el ATR y ve los 2 certificados.
- [x] `dnie_certificados`: los 2 certificados (autenticación y firma), con el DNI y los apellidos enmascarados; caducan a los 2 años de su emisión.
- [x] `dnie_estado_ocsp`: los 2 «no revocado» en `ocsp.dnie.es`, con la firma de la respuesta verificada.
- [x] `dnie_caducidad_documento`: sin fecha explica la diferencia; con una fecha posterior dice que basta con renovar los certificados.
- [x] `dnie_guia_renovar_certificados` añade los días que quedan; `dnie_guia_pin` no pide nada.
- [x] Ninguna de estas herramientas abre ventanas ni pide el PIN.

### Firma de prueba (`dnie_probar_firma`), con la persona delante

- [x] Se abre la ventana de AutoFirma para elegir el certificado; la persona escribe el PIN en la ventana, nunca en el chat. Firma hecha en unos 28 segundos.
- [x] La firma CAdES se lee y se comprueba: «firma correcta», emisor «AC DNIE 004».
- [x] La persona eligió el certificado de **autenticación**: AutoFirma lo permite, y la herramienta lo detecta y avisa de que para firmar documentos se usa el de firma.
- [x] No queda ninguna carpeta temporal `dnie-y-certificados-prueba-…`.
- [x] `registro-firmas.jsonl`: una línea con fecha, «prueba», «cades», «firmada», el identificador del certificado, su emisor y su uso; sin nombre ni DNI.
- [ ] Repetir eligiendo el certificado de **firma** (pendiente).
- [ ] Cancelar la ventana y comprobar que dice que no se ha firmado nada (pendiente).

## 29/11/2026 · Avisos de caducidad en el mismo equipo

- [x] `avisos_probar`: aparece la notificación de prueba (como «Windows PowerShell»).
- [x] `avisos comprobar` con plazos de prueba `[500, 30, 7]` en una configuración aparte: avisa de los 2 certificados del DNIe una vez y no lo repite en la segunda revisión; `avisos.json` sin nombre ni DNI.
- [x] `avisos_programar`, primer intento: la persona **no vio** la ventana de confirmación y, a los 5 minutos, contó como «No» (no se creó nada). Causa sin aclarar: en los intentos siguientes Windows la daba por visible, en primer plano y encima de todo.
- [x] `avisos_programar`, segundo intento: la ventana aparece centrada y en primer plano; con «Sí» se crea la tarea (usuario actual, sesión interactiva, sin administrador, «ejecutar en cuanto se pueda»).
- [x] Ejecución manual de la tarea: `conhost --headless` sin ventana, resultado 0 en unos 2 segundos; guarda `avisos.json`.
- [ ] `avisos_quitar` con su ventana (pendiente; la tarea se deja puesta).

## 29/11/2026 · Verificación de firmas (fase 2) en Windows con documentos reales

- [x] PDF de una factura firmado por el representante de una empresa (certificado de representante de la FNMT, sin sello de tiempo): «válida». Firma correcta, sin cambios, certificado vigente al firmar (OCSP de la FNMT) y «AC Representación» en la lista de confianza como cualificada. Avisa de que la fecha es la del equipo del firmante.
- [x] Dos PDF oficiales del BOE (sello electrónico de la Agencia Estatal BOE, «AC Sector Público»): «válida», con el sello de tiempo de la FNMT (TSU 2025) correcto y la fecha garantizada.
- [x] Lista de confianza española (tsl.digital.gob.es): 442 servicios, descarga en menos de medio segundo; los certificados del DNIe salen cualificados («granted»).
- [x] `verificar_lote` con los dos PDF del BOE y una copia con un solo bit cambiado: detecta la copia modificada.
- [x] Los datos de los firmantes salen enmascarados; los documentos solo se leen dentro de la carpeta permitida (variable DNIE_CARPETAS_PERMITIDAS, sin tocar la configuración).
- [ ] `informe_verificacion` con la ventana de confirmación (pendiente; probado solo en las pruebas automáticas).
- [ ] Firmas XAdES, de Office y de LibreOffice reales (pendiente; probadas con firmas sintéticas).

## 29/11/2026 · Firma (fase 3) en Windows con el DNIe

Con un PDF de prueba inventado y una configuración aparte (variable DNIE_CONFIGURACION), sin tocar la de la persona.

- [x] `simular_firma` con un PDF, un XML y un `.txt`: formato y nombre de cada resultado correctos; AutoFirma no se abre.
- [x] `opciones_pdf` guarda la firma visible en la última página con motivo y texto; solo se crea `opciones-firma.json`.
- [x] `firmar` el PDF: ventana de confirmación con «Sí»; AutoFirma pide el certificado y el PIN en su ventana. Firma hecha en unos 29 segundos con el certificado de firma del DNIe.
- [x] Resultado `nombre_firmado.pdf`; el original queda idéntico (misma huella SHA-256) y no queda ningún `~firmando-…`.
- [x] `verificar_firma`: «válida», PAdES estándar (ETSI.CAdES.detached), sin cambios desde la firma, certificado no revocado (OCSP) y «AC DNIE 004» cualificada en la lista de confianza. Datos del firmante enmascarados.
- [x] Firma visible en el PDF: campo de firma con el recuadro (360, 40)–(560, 110), el texto «Firmado por…» y el motivo.
- [x] `registro-firmas.jsonl`: operación, formato, resultado y nombres de archivo; el certificado solo con identificador, emisor y uso, sin nombre ni DNI.
- [x] En un lector de PDF, la firma visible se ve bien en la última página.
- [ ] CAdES, XAdES, cofirma, contrafirma, lote y cancelación con el DNIe (pendiente; probados con AutoFirma simulado).

## 29/11/2026 · Estilo «moderno» de la firma visible, con el DNIe

- [x] AutoFirma (línea de órdenes) respeta los saltos de línea reales del texto de la firma y acepta el fondo PNG por ruta: lo convierte a JPEG y lo dibuja ocupando todo el recuadro.
- [x] Letra Helvética de 9 puntos, una línea para cada dato y una línea vacía arriba para centrar el bloque; firma válida y original intacto; no queda ningún `~firmando-…` ni el fondo.
- [x] El color «darkGray» sale en negro: AutoFirma pasa el nombre del color a minúsculas y no lo encuentra en su tabla. Se deja el negro.
- [x] Estilo «tinta» (por defecto): firma real con el DNIe válida en 24 segundos; AutoFirma convierte el fondo a JPEG y lo dibuja en todo el recuadro con el texto en Helvética encima; original intacto y sin temporales.

## 29/11/2026 · Almacén de claves de Windows

- [x] Una clave de prueba con tildes, eñe, comillas y espacios se guarda en el Administrador de credenciales, se lee idéntica y se borra.
- [ ] Añadir un canal real (`canales anadir ntfy`) y recibir el aviso de prueba en el móvil (pendiente).

## 02/12/2026 · Firma completa (fase 3) en Windows con el DNIe

Mismo equipo, AutoFirma 1.9, servidor compilado de `main` (8a357b3). Documentos inventados en una carpeta con espacios y eñe, y una configuración aparte (variable DNIE_CONFIGURACION). Todas las firmas con el certificado de firma del DNIe; cada resultado comprobado con `verificar_firma` o `firmas_multiples`.

### Firma de prueba (`dnie_probar_firma`)

- [x] Con el certificado de firma: «firma correcta», sin carpeta temporal al terminar. AutoFirma fue directo al PIN del certificado de firma, sin mostrar la lista de certificados.
- [x] Cancelando la ventana del PIN: «No se ha hecho la firma de prueba», sin carpeta temporal; el registro lo anota como `no_completada`.

### Formatos

- [x] CAdES implícita de un `.txt`: `nota.txt.csig`, válida (certificado no revocado y autoridad cualificada en la lista de confianza).
- [x] CAdES explícita: `nota.txt-2.csig` (no pisa la anterior). Sin el original sale 🟡 «no se ha podido comprobar el contenido»; con `documento_original`, 🟢 válida.
- [x] XAdES envuelta de un XML (`datos_firmado.xml`) y envolvente de un `.txt` (`nota.txt.xsig`): válidas.
- [x] Documento de Word (`carta_firmado.docx`, XAdES) y de LibreOffice (`carta_firmado.odt`, XMLDSig «sin fecha»): válidos.
- [x] Factura electrónica: `factura_firmada.xsig`, reconocida como «factura electrónica» y válida.
- [x] PAdES con `politica_firma` activada: la firma es válida, **pero no lleva la política** (ni el identificador `2.16.724.1.3.1.1.2.1.9` ni el atributo de política). Causa, en el código oficial de AutoFirma: `expPolicy=FirmaAGE` solo lo expande `ExtraParamsProcessor`, al que no llama la línea de órdenes (`CommandLineLauncher` pasa las opciones tal cual al firmador). Corregido el 03/12/2026 (ver más abajo).
- [x] Un `.docx` y un `.odt` mínimos fallaron: AutoFirma exige `docProps/app.xml` y `docProps/core.xml` en Office, y `meta.xml` y `settings.xml` en ODF (`OfficeAnalizer`). AutoFirma decía «Los datos introducidos no se corresponden con un documento OOXML», pero la herramienta solo dijo «puede que se cancelara…». Corregido el 03/12/2026: ahora se da el mensaje de AutoFirma.

### Cofirma, contrafirma y lotes

- [x] `cofirmar` una CAdES: `firmas_multiples` muestra la firma y la cofirma al mismo nivel.
- [x] `contrafirmar` con «ultimas»: una contrafirma sobre cada una de las dos firmas. Con «todas», sobre las cuatro (también sobre las contrafirmas).
- [x] `firmar_lote` con tres PDF: una sola ventana de confirmación y el PIN en cada documento; todos válidos.
- [x] Un PDF ya firmado pero sin `_firmado` en el nombre **se vuelve a firmar** (se le añade otra firma): el lote solo salta por el nombre, como dice su documentación. Uno llamado `a_firmado.pdf` sí se salta, y `a.pdf` se guarda como `a_firmado-2.pdf` sin pisar nada.
- [x] Cancelar el PIN del último documento de un lote: «Firmados 2 de 3» y dice cuál no; no queda ningún `~firmando-…`.
- [ ] Que el lote se pare y no siga con los documentos de después del cancelado (pendiente: se canceló el último).

### Cancelar y contestar «No»

- [x] Cancelar el PIN en `firmar`: no firma nada y no queda ningún `~firmando-…`.
- [x] Sin contestar la ventana de confirmación en 5 minutos: no se abre AutoFirma y dice que no se ha pulsado «Sí».
- [ ] Pulsar «No» de forma explícita (pendiente; el camino es el mismo que el de no contestar).

### Otros hallazgos

- Los avisos vigilan los certificados del DNIe vistos el 29/11/2026, no los de la tarjeta usada hoy: la revisión semanal solo añade los que están en el lector cuando se ejecuta.
- La documentación usaba como ejemplo los identificadores reales de los certificados del DNIe del 29/11/2026: cambiados por unos inventados.

## 03/12/2026 · Política de firma de la AGE y mensajes de AutoFirma, con el DNIe

Mismo equipo, AutoFirma 1.9, servidor compilado con el arreglo (sobre `3b21fb4`). Documento inventado y configuración aparte, como el 02/12.

- [x] `simular_firma` con `politica_firma` activada: «Con la política de firma de la Administración General del Estado».
- [x] `firmar` el PDF con la política: firma hecha en unos 25 segundos con el certificado de firma del DNIe, sin aviso de política ausente.
- [x] Dentro de la firma (`/Contents`) están el identificador de la política (`2.16.724.1.3.1.1.2.1.9`, `060A60855401030101020109` en hexadecimal), la huella oficial y la dirección de la política; subfiltro `ETSI.CAdES.detached`.
- [x] `verificar_firma`: «válida», firma correcta, sin cambios, certificado no revocado y emisor cualificado en la lista de confianza.
- [x] Primer intento: AutoFirma terminó a los 19 segundos sin firmar y escribió «Error no reconocido: No se ha seleccionado certificado» (su ventana de certificados se cerró sin elegir ninguno). La herramienta ya dio ese mensaje, pero lo explicaba como un fallo del documento; corregido para decir que no se eligió ningún certificado.
- [ ] Que `verificar_firma` muestre la política de firma en su respuesta (pendiente: la lee, pero no la enseña).
