# Pruebas manuales con DNIe en Windows

Comprobaciones que necesitan un DNIe y un lector reales. Anota solo el resultado (sí/no y versión), **nunca datos personales**.

Equipo: Windows ___ · Lector: ___ · DNIe versión (3.0 / 4.0): ___ · Fecha: ___

## Sin tarjeta

- [ ] `estado_lector`: aparece el lector y dice «sin tarjeta».
- [ ] `estado_drivers_dnie`: dice que el sistema no ve certificados del DNIe y que es normal.

## Con el DNIe dentro

- [ ] `estado_lector`: dice «hay un DNIe dentro» (`es_dnie: true`). Si no lo reconoce, anota aquí el ATR (no es un dato personal): \_\_\_
- [ ] No aparece ninguna ventana de PIN durante ninguna comprobación.
- [ ] `estado_drivers_dnie`: el sistema ve 2 certificados del DNIe.
- [ ] Los certificados del DNIe se clasifican con origen `dnie` y uso `autenticacion` / `firma` correctos.
- [ ] `dnie_detectado`: verde, con los dos certificados.
- [ ] `dnie_certificados`: los dos certificados, con el DNI y los apellidos enmascarados.
- [ ] `dnie_estado_ocsp`: los dos «no revocado», consultados en `ocsp.dnie.es`.
- [ ] `dnie_caducidad_documento` con la fecha del DNI: dice qué caduca antes.

## Firma de prueba (con la persona delante)

- [ ] `dnie_probar_firma` abre la ventana de AutoFirma para elegir el certificado, en primer plano.
- [ ] Al elegir el certificado de firma del DNIe, el PIN se pide en una ventana del sistema o de AutoFirma, nunca en el chat.
- [ ] El resultado dice «firma correcta» y el certificado de firma del DNIe.
- [ ] Cancelando la ventana, dice que no se ha firmado nada.
- [ ] La carpeta temporal `dnie-y-certificados-prueba-…` ya no existe al terminar.
- [ ] `registro-firmas.jsonl` tiene una línea por intento, sin nombre ni DNI.
- [ ] El emisor de los certificados se llama «AC DNIE 00x»: anota el nombre exacto del emisor: \_\_\_

## Tarjeta mal metida o sucia

- [ ] `estado_lector`: dice que la tarjeta no responde (rojo) o que está vacío.

## Servicios

- [ ] Con el servicio «Propagación de certificados» parado, `estado_drivers_dnie` avisa en ámbar.

## Avisos de caducidad

- [ ] `avisos_probar`: aparece una notificación de «Windows PowerShell» con el texto de prueba.
- [ ] `avisos_programar`: aparece la ventana de confirmación en primer plano, con «No» marcado; con «No» no se crea nada.
- [ ] Con «Sí», el Programador de tareas tiene «DNIe y Certificados - avisos de caducidad» con la próxima ejecución correcta.
- [ ] Ejecutar la tarea a mano desde el Programador de tareas: no se abre ninguna ventana y termina con resultado 0.
- [ ] Con plazos de aviso más largos que la caducidad (por ejemplo `[500]` en una configuración de prueba), `avisos comprobar` muestra el aviso una vez y no lo repite.
- [ ] `avisos_quitar`: pide confirmación y la tarea desaparece.
