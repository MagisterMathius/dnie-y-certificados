# Cambios

## Sin publicar

- `renombrar_justificantes`: da a los justificantes en PDF de una carpeta un nombre claro (`{fecha} - {organismo} - {numero}` por defecto, o el patrón que se pida), después de enseñar la lista de cambios en una ventana. Solo toca los que tienen todos los datos, limpia los nombres para cualquier sistema y nunca pisa otro archivo (enlace y borrado, o comprobación previa en discos sin enlaces).
- `archivar_en_paperless`: envía justificantes y documentos firmados a tu Paperless-ngx con título, fecha y etiquetas (organismo, año, «Justificante», trámite y las que se pidan), con confirmación en una ventana. Conexión nueva, declarada en PRIVACIDAD y desactivable con `red.paperless`. La dirección y el token se configuran en la terminal (`paperless configurar|estado|probar|quitar`); el token va al almacén de claves del sistema y nunca pasa por Claude. Exige HTTPS salvo en la red local. API tomada de la documentación y el código oficiales de Paperless-ngx.
- Las utilidades de documentos pasan a 🧪 en macOS y Linux: solo se han probado en la integración continua, como el resto de herramientas de esos sistemas.

- `identificar_justificante`: lee de un justificante de registro en PDF el organismo, el número de registro, la fecha y el código seguro de verificación (CSV), y si está firmado y sin cambios. El CSV sale enmascarado y el asunto oculto salvo que se pidan los datos completos. Probado con justificantes reales de una agencia tributaria municipal y de la Comunidad de Madrid. Nueva dependencia: unpdf (MIT, 3 MB, sin dependencias), que trae el lector de PDF de Mozilla (pdf.js, Apache-2.0) para leer el texto en el equipo, sin red.

- `extraer_documento`: saca el documento original de una firma CAdES implícita o XAdES (envolvente, separada en el mismo archivo o envuelta) y lo guarda como un archivo nuevo junto a la firma, con confirmación en una ventana. Dice si el documento sigue igual que al firmar y da su huella SHA-256. Sigue la lógica de AutoFirma, tomada de su código oficial. Sin conexiones nuevas.
- Corregido: `verificar_firma` y las demás herramientas de verificación tomaban una firma CAdES implícita de un PDF por un PDF sin firmas, porque el PDF va al principio de la firma.
- Firma en macOS (experimental, sin probar en un Mac real): `firmar`, `firmar_lote`, `cofirmar`, `contrafirmar` y `dnie_probar_firma` arrancan el Java que trae `Autofirma.app` con su `autofirma.jar` y las mismas opciones que su lanzador oficial, y AutoFirma elige el certificado en el Llavero. `estado_autofirma` ya comprueba en macOS que su línea de órdenes responde. Datos tomados del código oficial de AutoFirma. Sin conexiones nuevas.
- Firma probada con el DNIe en Windows: PAdES, CAdES implícita y explícita, XAdES envuelta y envolvente, Word, LibreOffice, factura electrónica, cofirma, contrafirma y lotes. `firmar_lote`, `cofirmar` y `contrafirmar` pasan a ✅ en Windows.
- Corregido: con `politica_firma` activada, la firma salía sin la política de la AGE, porque la línea de órdenes de AutoFirma no convierte `expPolicy=FirmaAGE` en sus datos. Ahora se le pasan directamente los oficiales de la política 1.9 (identificador, huella, algoritmo y dirección, tomados de `policy.properties` de AutoFirma), y al firmar se comprueba que la firma la lleva. Probado con el DNIe en una firma PAdES: `politica_firma` vuelve a ✅ en Windows.
- Cuando AutoFirma no firma, `firmar`, `firmar_lote`, `cofirmar`, `contrafirmar` y `dnie_probar_firma` dan su mensaje como dato (en una línea, recortado y con los DNI/NIE enmascarados), en lugar de «puede que se cancelara». Si no se eligió certificado, lo dicen así.
- Documentación: los ejemplos usaban los identificadores y la fecha de caducidad de unos certificados reales del DNIe; ahora son inventados.
- Corregido: la descripción del argumento `archivo` de `firmar` y `simular_firma` decía «documento firmado».
- Corregido: las firmas CAdES guardadas en BER (longitudes indefinidas y documento partido en trozos, como las que hace OpenSSL con `cms -stream`) daban «no es una firma CAdES/CMS». Ahora se pasan a DER antes de leerlas, sin tocar las partes firmadas, y se pueden verificar y extraer.

## 0.9.0 (29/11/2026) · versión previa, publicada en npm

Primera publicación, con las fases 1 a 4 (falta `extraer_documento`, `identificar_justificante`, `renombrar_justificantes` y `archivar_en_paperless`, que llegarán en la 1.0.0).

- Esqueleto del servidor MCP con TypeScript, pruebas y revisión automática.
- Diagnóstico del equipo en Windows: `diagnostico_completo`, `estado_autofirma`, `estado_java`, `estado_lector`, `estado_drivers_dnie`, `estado_raices`, `estado_navegadores`, `estado_hora` y `guia_reparacion`.
- Lectura de certificados X.509 con clasificación (ciudadano, representante, empleado público, sello) y enmascarado de datos personales.
- Control de carpetas permitidas y archivo de configuración.
- Probado con un DNIe real en Windows: se reconoce en el lector y sus certificados se clasifican por sus políticas oficiales.
- Corregido: el enmascarado dejaba ver el segundo apellido en los certificados del DNIe.
- Sección 2, certificados: `listar_certificados`, `detalle_certificado`, `caducidades`, `estado_revocacion`, `buscar_pfx_olvidados`, `comprobar_copia_seguridad`, `guia_renovacion`, `guia_exportar`, `abrir_gestor_certificados` y `eliminar_certificado_caducado`.
- Lectura del almacén de Firefox y de archivos .pfx/.p12 sin contraseña.
- Revocación por OCSP y CRL con verificación de la firma de la respuesta.
- Sección 3, DNIe: `dnie_detectado`, `dnie_certificados`, `dnie_estado_ocsp`, `dnie_caducidad_documento`, `dnie_guia_renovar_certificados`, `dnie_guia_pin` y `dnie_probar_firma`, con los datos oficiales del portal del DNIe.
- Lectura y comprobación de firmas CAdES (quién firmó y si la firma cuadra), base de la futura verificación.
- Registro local de firmas (`registro-firmas.jsonl`), sin contenido ni datos personales.
- `guia_renovacion` usa la nueva guía oficial del DNIe.
- `exportar_calendario`: caducidades en un archivo iCalendar (.ics) con alarmas, sin red ni datos personales. `dnie_guia_movil`: el DNIe con el móvil por NFC (DNIeRemote, apps oficiales para firmar, avisos en el móvil).
- Canales de aviso: ntfy, Telegram, Pushover, Gotify, correo (nodemailer), webhook genérico, Discord, Slack, Teams, Google Chat, Matrix, Apprise API y comando propio. Se añaden en la terminal (`canales anadir`); las claves van al almacén de claves del sistema y nunca pasan por Claude. Mensajes sin datos personales. Herramientas `avisos_canales` y `avisos_probar_canales`. Nueva dependencia: nodemailer (MIT-0).
- Estilo «tinta» de la firma visible, ahora el de por defecto: pluma estilográfica, mancha de tinta y trazo caligráfico en naranja, mostaza y verde, sin recuadro. Dibujo propio generado al firmar.
- Fase 4 (en curso), utilidades y registro: `huella_documento`, `comparar_huella`, `preparar_pdf`, `registro_firmas` y `exportar_registro` (CSV con confirmación, protegido contra fórmulas). Sin conexiones nuevas.
- Firma visible con estilo «moderno» por defecto: letra Helvética, texto ordenado y centrado en líneas con tamaño ajustado al recuadro y un fondo claro con borde y una plumilla tenue, generado al firmar. También estilo «sencillo» (sin fondo) y textos propios con saltos de línea.
- Fase 3, firma con AutoFirma: `firmar`, `firmar_lote`, `cofirmar`, `contrafirmar`, `opciones_pdf`, `opciones_cades_xades`, `opciones_sello_tiempo` (nombre acordado para no repetir `sello_tiempo`), `politica_firma`, `perfiles` y `simular_firma`. Ventana de confirmación antes de firmar, PIN solo en AutoFirma, nunca se sobrescribe el original, comprobación del resultado y registro local. Opciones de AutoFirma tomadas de su código oficial, con una lista blanca que nunca incluye contraseñas.
- Fase 2, verificación de firmas: `verificar_firma`, `quien_firmo`, `integridad`, `validez_en_fecha`, `sello_tiempo`, `cadena_confianza`, `firmas_multiples`, `verificar_lote`, `informe_verificacion` y `enlace_valide`, para PDF (PAdES), CAdES, XAdES, facturas electrónicas, Office y ODF, con sellos de tiempo, contrafirmas, lista de confianza oficial de la UE (consulta nueva, desactivable con `red.lista_confianza`) e informe en PDF o texto.
- macOS y Linux (experimental, probado solo en la integración continua): Llavero y `security` en macOS; NSS del usuario, paquetes y systemd en Linux; lectores con `opensc-tool`; certificados del DNIe con `pkcs11-tool` sin iniciar sesión; ventanas con AppleScript o zenity; avisos con launchd o systemd y notificaciones del sistema. Rutas de AutoFirma y del módulo del DNIe tomadas del repositorio oficial y del manual del portal del DNIe.
- Avisos de caducidad en Windows: `avisos_estado`, `avisos_programar`, `avisos_quitar` y `avisos_probar`, y las órdenes `avisos comprobar|estado|probar|programar|quitar`. Una tarea programada semanal (sin administrador y sin ventanas) avisa en pantalla con los plazos configurados, una sola vez por plazo, y recuerda los certificados del DNIe aunque no esté en el lector.
