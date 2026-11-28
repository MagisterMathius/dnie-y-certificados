# Cómo contribuir

¡Gracias por ayudar! Antes de empezar, lee las normas del proyecto en [CLAUDE.md](CLAUDE.md) (valen igual para personas) y la [especificación](ESPECIFICACION.md).

## Preparar el entorno

```powershell
npm ci
npm run compilar
```

## Antes de enviar un cambio

```powershell
npm run revisar
npm run comprobar-tipos
npm run probar
```

## Normas básicas

- Todo en español: código, mensajes, documentación y commits.
- Nunca subas certificados, DNI, nombres ni documentos reales, tampoco en las pruebas: usa los generadores de `test/ayudantes/`.
- Los datos de terceros (huellas, OID, URL) siempre con su fuente oficial en un comentario.
- Si cambias una herramienta, actualiza su documentación y, si cambia lo que se lee o se envía, `PRIVACIDAD.md`.

## Probar con un DNIe real

Las comprobaciones que necesitan DNIe y lector están en [test/manual](test/manual/). Si las haces en tu equipo, cuéntanos el resultado (sin datos personales) en una incidencia.
