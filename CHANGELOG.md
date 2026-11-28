# Cambios

## 0.1.0 (en desarrollo)

- Esqueleto del servidor MCP con TypeScript, pruebas y revisión automática.
- Diagnóstico del equipo en Windows: `diagnostico_completo`, `estado_autofirma`, `estado_java`, `estado_lector`, `estado_drivers_dnie`, `estado_raices`, `estado_navegadores`, `estado_hora` y `guia_reparacion`.
- Lectura de certificados X.509 con clasificación (ciudadano, representante, empleado público, sello) y enmascarado de datos personales.
- Control de carpetas permitidas y archivo de configuración.
- Probado con un DNIe real en Windows: se reconoce en el lector y sus certificados se clasifican por sus políticas oficiales.
- Corregido: el enmascarado dejaba ver el segundo apellido en los certificados del DNIe.
