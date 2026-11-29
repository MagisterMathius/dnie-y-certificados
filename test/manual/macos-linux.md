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
- [ ] Linux: `dnie_probar_firma` abre AutoFirma, el PIN se escribe en su ventana y la firma sale correcta.

## Ventanas y avisos

- [ ] `avisos_probar`: aparece la notificación.
- [ ] `avisos_programar`: aparece la ventana de confirmación con «No» por defecto; con «No» no se crea nada.
- [ ] Con «Sí» se crea el agente de launchd (macOS) o el temporizador de systemd (Linux) y `avisos_estado` da la próxima revisión.
- [ ] `node dist/index.js avisos comprobar` funciona desde la tarea (macOS: `launchctl start dnie-y-certificados.avisos`; Linux: `systemctl --user start dnie-y-certificados-avisos.service`).
- [ ] `avisos_quitar` pide confirmación y quita la tarea.
