# DNIe

El DNIe lleva dos certificados, uno de **autenticación** (para identificarte en las sedes electrónicas) y otro de **firma**. Duran 2 años y caducan antes que el propio documento, y eso pilla a mucha gente en mitad de un trámite. Estas herramientas te dicen si el equipo ve tu DNIe, cuándo caducan sus certificados y qué hacer en cada caso.

Ninguna pide, guarda ni comprueba tu **PIN**. Las de lectura solo usan la parte pública de los certificados, que el sistema copia a su almacén al meter el DNIe en el lector. La firma de prueba es la única que usa las claves del DNIe, y entonces el PIN lo escribes tú en la ventana de AutoFirma o del sistema.

Los datos oficiales (validez, renovación, PIN) se han tomado del [portal oficial del DNIe](https://www.dnielectronico.es) el 29/11/2026, y cada guía enlaza a su página de origen.

| Herramienta                      | Tipo    | Internet | Windows | macOS | Linux |
| -------------------------------- | ------- | -------- | ------- | ----- | ----- |
| `dnie_detectado`                 | Lectura | No       | ✅      | 🧪    | 🧪    |
| `dnie_certificados`              | Lectura | No       | ✅      | 🧪    | 🧪    |
| `dnie_estado_ocsp`               | Lectura | Sí       | ✅      | 🧪    | 🧪    |
| `dnie_caducidad_documento`       | Lectura | No       | ✅      | 🧪    | 🧪    |
| `dnie_guia_renovar_certificados` | Lectura | No       | ✅      | ✅    | ✅    |
| `dnie_guia_pin`                  | Lectura | No       | ✅      | ✅    | ✅    |
| `dnie_guia_movil`                | Lectura | No       | ✅      | ✅    | ✅    |
| `dnie_probar_firma`              | Acción  | No       | ✅      | 🧪    | 🧪    |

## `dnie_detectado`

Dice si hay un DNIe en algún lector y si el sistema ve sus certificados. Reconoce el DNIe por la respuesta que da la tarjeta al encenderse (su ATR), sin leer sus datos ni pedir PIN. También avisa si la tarjeta indica que está inutilizada.

**Ejemplo:** «¿Mi ordenador detecta el DNIe?»

```text
🟢 Hay un DNIe en el lector y el sistema ve sus certificados.
- Lector «Lector de tarjetas integrado»: DNIe.
- Certificados del DNIe que ve el sistema: autenticación [8796A5B4C3D2E1F0], firma [0F1E2D3C4B5A6978].
```

Si no hay lector y tienes instalado [DNIeRemote](#y-si-no-tengo-lector), lo menciona.

## `dnie_certificados`

Los certificados del DNIe con su caducidad y un color según los plazos de aviso de la [configuración](../configuracion.md). Si falta el de firma, lo explica: puede que se revocara a petición tuya (al de autenticación no se puede renunciar). Se vuelve a emitir al renovar los certificados.

| Argumento                 | Qué es                                             |
| ------------------------- | -------------------------------------------------- |
| `mostrar_datos_completos` | `true` para ver el DNI y el nombre sin enmascarar. |

**Ejemplo:** «¿Cuándo caducan los certificados de mi DNIe?»

```text
Certificados del DNIe (2):

🟢 [8796A5B4C3D2E1F0] autenticación · E. P., JUAN (AUTENTICACIÓN) · ***4567** · caduca en 520 días (10/05/2028) · Windows · Personal (usuario)
🟢 [0F1E2D3C4B5A6978] firma · E. P., JUAN (FIRMA) · ***4567** · caduca en 520 días (10/05/2028) · Windows · Personal (usuario)
```

## `dnie_estado_ocsp`

Pregunta al servicio de validación de la Policía (el que indica cada certificado, `ocsp.dnie.es`) si los certificados siguen activos o han sido revocados. Si no responde, usa la lista de revocados. Comprueba la firma de la respuesta: si no se puede verificar, el resultado es «desconocido».

**Red:** envía el número de serie de cada certificado y la huella de su emisor. Se desactiva con `"red": { "revocacion": false }`.

**Ejemplo:** «¿Siguen activos los certificados de mi DNIe?»

## `dnie_caducidad_documento`

Compara la caducidad del **DNI físico** con la de **sus certificados** y te dice qué caduca antes y qué hacer:

- Si los certificados caducan antes, basta con renovarlos, en persona, gratis y sin cita.
- Si el documento caduca antes, sus certificados dejarán de valer con él y hay que renovar el DNI, con cita previa.

La fecha del documento no se puede leer del chip sin PIN, así que la das tú (la que está impresa en la tarjeta). No se guarda en ningún sitio.

| Argumento                   | Qué es                                             |
| --------------------------- | -------------------------------------------------- |
| `fecha_caducidad_documento` | Opcional. Por ejemplo `28/11/2031` o `2031-11-28`. |

**Ejemplo:** «Mi DNI caduca el 28/11/2031, ¿tengo que hacer algo antes?»

```text
Tus certificados caducan el 10/05/2028 (faltan 520 días), antes que el DNI (28/11/2031).
No hace falta renovar el DNI: basta con renovar los certificados, en persona, gratis y sin cita, en un Punto de Actualización del DNIe.
```

## `dnie_guia_renovar_certificados`

Cómo renovar los certificados en un **Punto de Actualización del DNIe** (las máquinas de las oficinas de expedición):

- Es gratis, voluntario y solo en persona. No hace falta cita previa.
- Llevas tu DNIe. La máquina te pide el PIN; si no lo recuerdas, puedes cambiarlo allí mismo con tu huella.
- No hace falta esperar a que caduquen.
- Un mes antes de que caduquen, la Policía avisa al correo que diste al expedir el DNI.

Si el DNIe está en el lector, añade los días que les quedan.

## `dnie_guia_pin`

Qué hacer con el PIN, según el caso:

| `situacion` | Cuándo                                         |
| ----------- | ---------------------------------------------- |
| `general`   | Qué es el PIN y dónde se escribe (por defecto) |
| `olvidado`  | No lo recuerdas                                |
| `bloqueado` | Se ha bloqueado tras varios intentos fallidos  |
| `cambiar`   | Lo sabes y quieres otro                        |
| `perdido`   | Has perdido el DNIe o te lo han robado         |

El PIN no se puede recuperar, desbloquear ni cambiar por internet. Se cambia en un Punto de Actualización del DNIe, sin cita: si no lo recuerdas, con tu huella. El nuevo debe tener entre 12 y 16 caracteres.

El servidor **no puede saber si tu PIN está bloqueado**: para saberlo habría que probarlo, y nunca lo hace.

## `dnie_probar_firma` (acción)

Hace una firma de prueba para comprobar que todo funciona antes de un trámite:

1. Crea en una carpeta temporal un texto de ejemplo sin ningún dato tuyo.
2. Abre **en tu pantalla** la ventana de AutoFirma para elegir el certificado. Elige el de **firma** del DNIe.
3. Escribe el PIN en la ventana que lo pida, **nunca en el chat**.
4. Comprueba la firma: con qué certificado se ha hecho y si es correcta.
5. Borra el texto y la firma, y anota el intento en el [registro local de firmas](../../PRIVACIDAD.md#qué-escribe-en-tu-equipo).

Si cancelas la ventana o pasan 5 minutos sin terminar, no se firma nada.

**Ejemplo:** «Haz una firma de prueba con mi DNIe.»

```text
🟢 Firma de prueba hecha con E. P., JUAN (FIRMA) · DNIe firma.
- La firma es correcta: cuadra con el texto y con el certificado.
- Certificado: [0F1E2D3C4B5A6978] Persona física (ciudadano), emitido por AC DNIE 004.
- El texto de prueba y su firma ya se han borrado.
```

## ¿Y si no tengo lector?

El DNI 3.0 lleva una antena **NFC**. Con un móvil Android con NFC puedes usarlo en el ordenador mediante **DNIeRemote**, la aplicación oficial de la Policía y la FNMT, que convierte el móvil en un lector:

- En el ordenador (Windows o Linux), instala DNIeRemote desde el [área de descargas del portal del DNIe](https://www.dnielectronico.es/PortalDNIe/PRF1_Cons02.action?pag=REF_1015).
- En el móvil, instala su aplicación desde Google Play (desarrollador CNP-FNMT).
- Vincúlalos por wifi (en la misma red) o por cable USB y acerca el DNIe a la antena del móvil.

Según su manual oficial, AutoFirma solo es compatible con DNIeRemote **a través de Firefox**, porque los dos comparten su almacén de certificados. Esto todavía **no se ha probado** con este servidor.

## `dnie_guia_movil`

Explica el DNIe con el móvil en tres situaciones (`situacion`): como lector del ordenador (DNIeRemote, y si está instalado en el equipo), para firmar desde el propio móvil (Cliente móvil @firma en Android y Autofirma en iOS) o para recibir los avisos de caducidad. En iPhone no hay DNIeRemote oficial: la app «DNI Remoto» de la App Store funciona solo con un Mac con chip M1 o posterior y no consta quién la publica, así que se menciona como no oficial.

El CAN y el PIN los escribe siempre la persona en la app o en la ventana que los pide; este servidor nunca los ve.

**Ejemplo:** «No tengo lector de tarjetas, ¿puedo usar el móvil?»
