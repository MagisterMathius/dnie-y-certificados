# Configuración

El servidor funciona sin configurar nada. Si quieres cambiar algo, crea un archivo `configuracion.json` en:

| Sistema | Ruta                                                                   |
| ------- | ---------------------------------------------------------------------- |
| Windows | `%APPDATA%\dnie-y-certificados\configuracion.json`                     |
| macOS   | `~/Library/Application Support/dnie-y-certificados/configuracion.json` |
| Linux   | `~/.config/dnie-y-certificados/configuracion.json`                     |

Para ver la ruta exacta en tu equipo:

```powershell
node dist/index.js configuracion
```

**Este archivo solo lo cambias tú.** Ninguna herramienta puede modificarlo, para que una instrucción escondida en un documento no pueda, por ejemplo, darle acceso a más carpetas.

## Ejemplo completo

```json
{
  "carpetas_permitidas": ["C:\\Users\\TU_USUARIO\\Documents\\Certificados"],
  "red": {
    "revocacion": true,
    "version_autofirma": true,
    "hora": true,
    "servidor_hora": "time.windows.com"
  },
  "avisos": {
    "dias_antelacion": [90, 30, 7]
  }
}
```

## Opciones

| Opción                   | Por defecto    | Qué hace                                                                                                                                                     |
| ------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `carpetas_permitidas`    | ninguna        | Carpetas en las que el servidor puede leer y escribir archivos (por ejemplo, para buscar copias de certificados `.pfx`/`.p12`). Fuera de ellas no toca nada. |
| `red.version_autofirma`  | `true`         | Consultar en el repositorio oficial de AutoFirma si hay versión nueva.                                                                                       |
| `red.hora`               | `true`         | Comparar el reloj del equipo con un servidor de hora.                                                                                                        |
| `red.servidor_hora`      | el del sistema | Servidor de hora que se consulta.                                                                                                                            |
| `red.revocacion`         | `true`         | Preguntar a la autoridad de un certificado si está revocado (OCSP o lista de revocados).                                                                     |
| `avisos.dias_antelacion` | `[90, 30, 7]`  | Con cuántos días de antelación avisar de una caducidad (llegará en una próxima versión).                                                                     |

Si el archivo tiene un error, el servidor usa los valores por defecto y lo dice en el diagnóstico.

## Variables de entorno

| Variable                   | Qué hace                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------- |
| `DNIE_CONFIGURACION`       | Ruta de otro archivo de configuración.                                                |
| `DNIE_CARPETAS_PERMITIDAS` | Carpetas permitidas adicionales, separadas por `;` en Windows o `:` en macOS y Linux. |
