# Pruebas manuales en macOS y Linux

macOS y Linux solo se han probado en la integración continua, sin DNIe ni lector. Si tienes uno de estos sistemas, esta lista ayuda mucho. Anota solo el resultado (sí/no, versiones y mensajes de error), **nunca datos personales**.

Sistema y versión: ___ · Lector: ___ · Módulo del DNIe (oficial / OpenSC): ___ · Fecha: ___

## Sin DNIe

- [ ] `node dist/index.js diagnostico` termina sin errores inesperados.
- [ ] `estado_autofirma` encuentra AutoFirma (macOS: `/Applications/Autofirma.app`; Linux: `/usr/bin/autofirma`).
- [ ] `estado_java` da la versión de Java que usa AutoFirma.
- [ ] `estado_raices` encuentra los certificados raíz del sistema.
- [ ] `estado_navegadores` encuentra tus navegadores.
- [ ] `listar_certificados` muestra tus certificados con clave (Llavero en macOS; `~/.pki/nssdb` y Firefox en Linux).

## Con el DNIe en el lector

- [ ] `estado_lector` ve el lector y dice que hay un DNIe (necesita `opensc-tool`).
- [ ] `estado_drivers_dnie` encuentra el módulo del DNIe y dice cuántos certificados ve.
- [ ] `dnie_certificados` muestra los dos certificados **sin que aparezca ninguna ventana de PIN**. Anota qué módulo se usó: \_\_\_
- [ ] `dnie_estado_ocsp` responde «no revocado».
- [ ] `dnie_probar_firma` abre AutoFirma, el PIN se escribe en su ventana y la firma sale correcta.
- [ ] macOS: el DNIe aparece en la lista de certificados de AutoFirma (Llavero). Anota el controlador del DNIe instalado: \_\_\_

## Firma en macOS (experimental)

Usa siempre documentos de prueba sin datos personales, dentro de una carpeta permitida.

- [ ] En la terminal, `ls /Applications/Autofirma.app/Contents/Resources/JAR` muestra el archivo `autofirma.jar`. Anota el nombre exacto y la versión de AutoFirma: \_\_\_
- [ ] En la terminal, `/Applications/Autofirma.app/Contents/Resources/Home/bin/java -jar /Applications/Autofirma.app/Contents/Resources/JAR/autofirma.jar listaliases -help` muestra la ayuda («Sintaxis…») sin pedir PIN.
- [ ] `estado_autofirma` dice que su línea de órdenes responde. Anota si aparece un momento el icono de AutoFirma en el Dock: \_\_\_
- [ ] `firmar` un PDF: sale la ventana de confirmación con «No» por defecto; con «No» no se hace nada.
- [ ] Con «Sí», aparece la ventana de AutoFirma para elegir certificado (no la aplicación completa). Anota si sale delante o hubo que buscarla en el Dock: \_\_\_
- [ ] Al elegir un certificado se crea `nombre_firmado.pdf` y la respuesta dice que la firma es correcta.
- [ ] Un documento con espacios y tildes en la ruta (`Mis documentos/Prueba ñ.pdf`) se firma bien.
- [ ] Firma visible con `opciones_pdf`, con un texto de varias líneas: sale bien colocada.
- [ ] `firmar_lote`, `cofirmar` y `contrafirmar` funcionan con documentos de prueba.
- [ ] Si se cancela la ventana de AutoFirma, la respuesta lo dice y no queda ningún archivo `~firmando-…` en la carpeta.

## Ventanas y avisos

- [ ] `avisos_probar`: aparece la notificación.
- [ ] `avisos_programar`: aparece la ventana de confirmación con «No» por defecto; con «No» no se crea nada.
- [ ] Con «Sí» se crea el agente de launchd (macOS) o el temporizador de systemd (Linux) y `avisos_estado` da la próxima revisión.
- [ ] `node dist/index.js avisos comprobar` funciona desde la tarea (macOS: `launchctl start dnie-y-certificados.avisos`; Linux: `systemctl --user start dnie-y-certificados-avisos.service`).
- [ ] `avisos_quitar` pide confirmación y quita la tarea.
