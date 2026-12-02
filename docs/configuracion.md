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
| `red.lista_confianza`    | `true`         | Descargar la lista de confianza oficial (España y, si hace falta, la europea) para verificar firmas. Desactivada, se usa la copia guardada si la hay.        |
| `red.canales_aviso`      | `true`         | Enviar los avisos de caducidad por los canales que hayas añadido (ntfy, Telegram, correo…). Desactivada, los avisos solo salen en pantalla.                  |
| `red.paperless`          | `true`         | Enviar a tu Paperless-ngx los documentos que pidas archivar. Solo funciona si lo has configurado con `paperless configurar`.                                 |
| `avisos.dias_antelacion` | `[90, 30, 7]`  | Con cuántos días de antelación avisar de una caducidad: colores de las herramientas y [avisos en pantalla](herramientas/avisos.md).                          |

Si el archivo tiene un error, el servidor usa los valores por defecto y lo dice en el diagnóstico.

## Registro de firmas

En la misma carpeta, el servidor escribe `registro-firmas.jsonl`: una línea por cada firma o intento de firma (`firmar`, `firmar_lote`, `cofirmar`, `contrafirmar` y la firma de prueba de `dnie_probar_firma`). Guarda la fecha, la operación, el formato, el resultado y el identificador del certificado usado, con su emisor. Nunca guarda el contenido de los documentos, el PIN, tu nombre ni tu DNI. Es un archivo de texto: puedes leerlo o borrarlo cuando quieras.

## Opciones de firma

`opciones-firma.json`, en esa carpeta, guarda las opciones de firma y los perfiles que configuras con `opciones_pdf`, `opciones_cades_xades`, `opciones_sello_tiempo`, `politica_firma` y `perfiles`. No guarda contraseñas. Si lo borras, se vuelve a los valores por defecto.

## Canales de aviso

`canales.json`, en esa carpeta, guarda los canales de aviso que añades con `npx dnie-y-certificados canales anadir`: tipo, nombre y los datos que no son secretos. Las claves van al almacén de claves del sistema, nunca a este archivo. Más detalles en [avisos](herramientas/avisos.md#canales-de-aviso).

## Listas de confianza

En esa misma carpeta, `listas-confianza/` guarda una copia de las listas de confianza públicas que se han descargado para verificar firmas. Se renuevan cada 7 días. Puedes borrarla cuando quieras.

## Certificados vigilados

También en esa carpeta, `avisos.json` guarda los certificados que vigilan los [avisos de caducidad](herramientas/avisos.md) y el último aviso de cada uno, para no repetirlos. Si lo borras, el servidor empieza de cero y, como mucho, repite un aviso.

## Variables de entorno

| Variable                   | Qué hace                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------- |
| `DNIE_CONFIGURACION`       | Ruta de otro archivo de configuración.                                                |
| `DNIE_CARPETAS_PERMITIDAS` | Carpetas permitidas adicionales, separadas por `;` en Windows o `:` en macOS y Linux. |
