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
- [ ] Los certificados del DNIe se clasifican con origen `dnie` y uso `autenticacion` / `firma` correctos (cuando exista `dnie_certificados`).
- [ ] El emisor de los certificados se llama «AC DNIE 00x»: anota el nombre exacto del emisor: \_\_\_

## Tarjeta mal metida o sucia

- [ ] `estado_lector`: dice que la tarjeta no responde (rojo) o que está vacío.

## Servicios

- [ ] Con el servicio «Propagación de certificados» parado, `estado_drivers_dnie` avisa en ámbar.
