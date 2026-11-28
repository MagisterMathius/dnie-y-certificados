# Seguridad

## Cómo avisar de un problema

Si encuentras un fallo de seguridad (por ejemplo, una forma de que el servidor lea archivos fuera de las carpetas permitidas, de que algo llegue a pedir o registrar un PIN, o de que se envíen datos sin declararlo), **no abras una incidencia pública**. Usa el aviso privado de vulnerabilidades del repositorio en GitHub (pestaña «Security» → «Report a vulnerability»).

Intentaremos responder en un plazo de 7 días.

## Principios de diseño

- El PIN y las contraseñas nunca pasan por el servidor: no hay ninguna herramienta que los pida.
- Solo lectura por defecto. Lo que modifica algo pedirá confirmación en una ventana del sistema, que el modelo no puede rellenar por ti.
- Solo se leen y escriben archivos en las carpetas que configures, comprobando también los enlaces simbólicos.
- Los programas externos se ejecutan sin intérprete de órdenes (sin `shell`) y con tiempo límite.
- El texto leído de certificados o documentos se trata como dato, nunca como instrucción.
