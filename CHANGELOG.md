# Cambios

## 0.1.0 (en desarrollo)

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
- Avisos de caducidad en Windows: `avisos_estado`, `avisos_programar`, `avisos_quitar` y `avisos_probar`, y las órdenes `avisos comprobar|estado|probar|programar|quitar`. Una tarea programada semanal (sin administrador y sin ventanas) avisa en pantalla con los plazos configurados, una sola vez por plazo, y recuerda los certificados del DNIe aunque no esté en el lector.
