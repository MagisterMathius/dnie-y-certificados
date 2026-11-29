# Avisos de caducidad

Los avisos tienen que llegar aunque no hables con Claude. Por eso se apoyan en una **tarea programada del sistema** que, una vez por semana, ejecuta este mismo programa, revisa tus certificados y te avisa **en pantalla** si alguno está a punto de caducar.

- Avisa con **90, 30 y 7 días** de antelación (se cambian en la [configuración](../configuracion.md), opción `avisos.dias_antelacion`) y una última vez cuando ya ha caducado.
- Cada plazo se avisa **una sola vez**, no cada semana.
- Los certificados del **DNIe** solo se ven con la tarjeta en el lector, así que se recuerdan aunque no esté metida. Cuando renuevas los del DNIe, los anteriores se olvidan.
- Si tienes un certificado renovado y el viejo sigue instalado, solo se vigila el nuevo.
- No se conecta a internet ni envía nada: la revisión y el aviso se hacen en tu equipo.

Estas herramientas no estaban en la especificación inicial: las cuatro primeras se acordaron para la fase 1, y `avisos_canales`, `avisos_probar_canales` y `exportar_calendario` se añadieron en la fase 4 para los canales de aviso y el evento en calendario de la sección 7.

| Herramienta             | Tipo                  | Windows | macOS | Linux |
| ----------------------- | --------------------- | ------- | ----- | ----- |
| `avisos_estado`         | Lectura               | ✅      | 🧪    | 🧪    |
| `avisos_programar`      | Configuración         | ✅      | 🧪    | 🧪    |
| `avisos_quitar`         | Modificación          | ✅      | 🧪    | 🧪    |
| `avisos_probar`         | Acción                | ✅      | 🧪    | 🧪    |
| `avisos_canales`        | Lectura               | ✅      | ✅    | ✅    |
| `avisos_probar_canales` | Acción (usa internet) | ✅      | 🧪    | 🧪    |
| `exportar_calendario`   | Modificación          | ✅      | ✅    | ✅    |

## `avisos_estado`

Dice si los avisos están programados, cuándo será la próxima revisión, cómo fue la última y qué certificados se vigilan. También dice de qué avisaría si la revisión fuera ahora, sin mostrar ningún aviso.

Si la tarea apunta a archivos que ya no existen (por ejemplo, después de mover o actualizar el servidor), lo marca en rojo: vuelve a programarla.

**Ejemplo:** «¿Tengo puestos los avisos de caducidad?»

```text
🟢 Los avisos están programados: se revisan cada semana.
- Próxima revisión: 30/11/2026 a las 10:00.
- Aún no se ha ejecutado ninguna vez.
- Plazos de aviso: 90, 30, 7 días antes de caducar (se cambian en la configuración).

Certificados vigilados (2):
- Certificado de firma del DNIe: caduca en 444 días (16/02/2028)
- Certificado de autenticación del DNIe: caduca en 444 días (16/02/2028)

Si la revisión fuera ahora, no avisaría de nada.
```

## `avisos_programar` (configuración)

Crea la tarea programada, o la sustituye si ya existía. Antes aparece una **ventana del sistema** que explica lo que se va a hacer, y solo se crea si pulsas «Sí» (por defecto está marcado «No»). El chat no puede contestar por ti.

| Argumento | Qué es                                                                    |
| --------- | ------------------------------------------------------------------------- |
| `dia`     | Día de la semana, sin tildes (`lunes`, `miercoles`…). Por defecto, lunes. |
| `hora`    | Hora en formato 24 horas, como `10:00`. Por defecto, las 10:00.           |

En Windows:

- Es una tarea del **Programador de tareas** llamada «DNIe y Certificados - avisos de caducidad».
- Funciona con tus permisos, sin administrador, y solo con tu sesión iniciada, porque es la única forma de poder mostrarte avisos.
- Si el equipo está apagado a esa hora, la revisión se hace en cuanto lo enciendas.
- Se lanza sin abrir ninguna ventana.
- Los avisos aparecen como notificaciones de **Windows PowerShell**, que es el programa del sistema que los muestra.

**Ejemplo:** «Avísame cuando mis certificados vayan a caducar.»

## `avisos_quitar` (modificación)

Quita la tarea programada, también con confirmación en una ventana del sistema. No toca tus certificados ni la configuración.

## `avisos_probar` (acción)

Muestra ahora un aviso de prueba para que veas cómo llegan. Si no aparece, revisa que las notificaciones estén activadas (en Windows, Configuración > Sistema > Notificaciones) y que no esté puesto el modo «No molestar».

## Canales de aviso

Además del aviso en pantalla, los avisos pueden llegar al móvil, al correo o a tus automatizaciones. Si configuras algún canal, el aviso sale por los canales activos; si no hay ninguno, o si fallan todos, sale en la pantalla.

| Tipo                                       | Llega a                                                                                                          |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `ntfy`                                     | Android, iOS y navegador (ntfy.sh o servidor propio)                                                             |
| `telegram`                                 | Un bot de Telegram propio                                                                                        |
| `pushover`                                 | Android, iOS y escritorio                                                                                        |
| `gotify`                                   | Android, con un servidor Gotify propio                                                                           |
| `correo`                                   | Correo por SMTP (con una contraseña de aplicación)                                                               |
| `webhook`                                  | n8n, Make, Zapier, IFTTT, Node-RED, Home Assistant (JSON)                                                        |
| `discord`, `slack`, `teams`, `google_chat` | Un canal de esos servicios, por webhook (Slack también vale para Mattermost y Rocket.Chat; Teams, con Workflows) |
| `matrix`                                   | Una sala de Matrix                                                                                               |
| `apprise`                                  | Un servidor Apprise API propio, que reenvía a más de 100 servicios                                               |
| `comando`                                  | Un programa tuyo, que recibe el aviso por la entrada estándar                                                    |

**El mensaje no lleva datos personales**: «El certificado de firma del DNIe caduca en 30 días (12/03/2027)», sin nombre ni DNI.

**Las claves no pasan por Claude.** Los canales se añaden en una terminal, donde escribes el token o la contraseña de aplicación sin que se vea en pantalla. Se guardan en el almacén de claves del sistema: el Administrador de credenciales de Windows, el Llavero de macOS o libsecret en Linux. En un Linux sin almacén, se usa un archivo `secretos.json` que solo puede leer tu usuario.

```
npx dnie-y-certificados canales tipos
npx dnie-y-certificados canales anadir ntfy
npx dnie-y-certificados canales probar
npx dnie-y-certificados canales listar
npx dnie-y-certificados canales desactivar ntfy
npx dnie-y-certificados canales quitar ntfy
```

Desde Claude, `avisos_canales` lista los canales (sin claves ni direcciones) y `avisos_probar_canales` envía un mensaje de prueba. Para no enviar nada por ningún canal, pon `"red": { "canales_aviso": false }` en la configuración.

## `exportar_calendario` (modificación)

Crea un archivo `caducidad-certificados.ics` en la carpeta permitida que indiques, con un evento el día que caduca cada certificado (los del equipo y los del DNIe ya vistos) y alarmas con los mismos plazos que los avisos (90, 30 y 7 días, o los que configures). Se importa en Google Calendar, Outlook o Apple Calendar; si lo vuelves a importar, los eventos se actualizan en vez de duplicarse. Los eventos no llevan nombres ni DNI. Antes aparece una ventana del sistema para confirmar; no usa internet ni necesita claves.

## Sin Claude, desde una terminal

La tarea programada ejecuta `dnie-y-certificados avisos comprobar`. Puedes usar estas órdenes tú mismo:

| Orden                                  | Qué hace                                      |
| -------------------------------------- | --------------------------------------------- |
| `dnie-y-certificados avisos estado`    | Lo mismo que `avisos_estado`                  |
| `dnie-y-certificados avisos comprobar` | Hace la revisión ahora y avisa si toca        |
| `dnie-y-certificados avisos probar`    | Muestra un aviso de prueba                    |
| `dnie-y-certificados avisos programar` | Programa la revisión de los lunes a las 10:00 |
| `dnie-y-certificados avisos quitar`    | Quita la revisión semanal                     |

Desde la terminal, `programar` y `quitar` no piden confirmación, porque ya la das al escribir la orden.

## Qué se guarda

La lista de certificados vigilados y el último aviso de cada uno se guardan en `avisos.json`, junto al archivo de configuración. Del DNIe solo guarda «certificado de firma» o «de autenticación» y la fecha; de los demás, el nombre **enmascarado** y el emisor. Más detalles en la [política de privacidad](../../PRIVACIDAD.md#qué-escribe-en-tu-equipo).
