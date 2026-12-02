# Certificados

Herramientas para saber qué certificados tienes, cuándo caducan, si siguen vigentes y si tienes copia. Todas leen solo la **parte pública** de los certificados: nunca piden PIN ni contraseñas.

## De dónde salen los certificados

| Fuente                                                                     | Windows | macOS      | Linux              |
| -------------------------------------------------------------------------- | ------- | ---------- | ------------------ |
| Almacén del sistema (incluidos los del DNIe cuando está en el lector)      | ✅      | 🧪 Llavero | 🧪 NSS del usuario |
| Firefox (su propio almacén)                                                | ✅      | ✅         | ✅                 |
| Archivos `.pfx` / `.p12` de las [carpetas permitidas](../configuracion.md) | ✅      | ✅         | ✅                 |

Los archivos `.pfx`/`.p12` suelen estar cifrados con contraseña, también el certificado. Como el servidor nunca pide ni prueba contraseñas, de esos archivos solo puede decir que existen.

Cada certificado tiene un **identificador** de 16 caracteres (por ejemplo `0F1E2D3C4B5A6978`) que sirve para pedir su detalle o comprobar su revocación.

Los datos personales salen **enmascarados**: del DNI solo se ven las cifras 4.ª a 7.ª (`***4567**`) y de los apellidos, la inicial. Para verlos completos hay que pedirlo expresamente (`mostrar_datos_completos`).

## `listar_certificados`

Todos tus certificados con clave privada, del que caduca antes al que caduca después. Los certificados técnicos de aplicaciones o de Windows (que no sirven para trámites) se cuentan pero no se listan, salvo que se pida con `incluir_otros`.

**Ejemplo:** «¿Qué certificados tengo instalados?»

```text
Certificados encontrados (2):

- [0F1E2D3C4B5A6978] E. P., JUAN (FIRMA) · DNIe firma — Persona física (ciudadano) · caduca en 520 días (10/05/2028) · Windows · Personal (usuario)
- [8796A5B4C3D2E1F0] E. P., JUAN (AUTENTICACIÓN) · DNIe autenticación — Persona física (ciudadano) · caduca en 520 días (10/05/2028) · Windows · Personal (usuario)

Además hay 4 certificados técnicos de aplicaciones o del sistema que no sirven para trámites.
```

## `detalle_certificado`

Titular, emisor, tipo (ciudadano, representante, empleado público, sello), para qué sirve, si es cualificado, fechas y dónde está guardado.

| Argumento                 | Qué es                                                        |
| ------------------------- | ------------------------------------------------------------- |
| `certificado`             | Identificador de la lista.                                    |
| `mostrar_datos_completos` | `true` para ver DNI, nombre y número de serie sin enmascarar. |

El tipo se decide por las políticas oficiales que trae el certificado (ETSI, Administración General del Estado, DNIe). Cuando no trae ninguna conocida, se deduce del nombre y la respuesta lo indica.

## `caducidades`

Los certificados ordenados del más urgente al menos, con color según los plazos de aviso de la configuración (por defecto 90, 30 y 7 días): 🔴 caducado o dentro del plazo más corto, 🟡 dentro de otro plazo, 🟢 fuera de todos.

**Ejemplo:** «¿Se me caduca algún certificado pronto?»

## `estado_revocacion`

Pregunta a la autoridad que emitió el certificado si sigue vigente o ha sido revocado. Usa OCSP y, si no está disponible, la lista de revocados (CRL). **Comprueba la firma de la respuesta**: si no se puede verificar, el resultado es «desconocido».

**Red:** envía a esa autoridad el número de serie del certificado y la huella de su emisor (es lo que el protocolo necesita). Se desactiva con `"red": { "revocacion": false }`.

**Ejemplo:** «¿Mi DNIe sigue activo?»

## `buscar_pfx_olvidados`

Busca copias de certificados (`.pfx`, `.p12`) en las carpetas permitidas, hasta 8 niveles de profundidad y sin seguir enlaces. Avisa de las que contienen certificados caducados y de los archivos idénticos. Sin carpetas permitidas configuradas, explica cómo añadirlas.

## `comprobar_copia_seguridad`

Para cada certificado, si tiene copia en algún `.pfx`/`.p12` de las carpetas permitidas. Los de tarjeta (como el DNIe) no se pueden ni necesitan copiar.

## `guia_renovacion`

Cuándo y cómo renovar un certificado según quién lo emitió:

- **FNMT, persona física:** por internet durante los 60 días previos a la caducidad, si no está revocado. Si la vez anterior ya se renovó por internet, la FNMT pide volver a acreditar la identidad.
- **DNIe:** en los puntos de actualización de las oficinas de expedición.
- **Otras autoridades:** con la autoridad que lo emitió.

## `guia_exportar`

Pasos para hacer una copia de seguridad en tu sistema. La contraseña de la copia la eliges tú en la ventana del sistema.

## `abrir_gestor_certificados` (acción)

Abre en tu pantalla el gestor de certificados del sistema (en Windows, «Certificados - Usuario actual») o los ajustes de Firefox, para que los revises tú. No cambia nada por sí solo.

## `eliminar_certificado_caducado` (modificación)

Quita del almacén personal un certificado **ya caducado**. Antes aparece una **ventana del sistema** en la que tienes que pulsar «Sí» (por defecto está marcado «No»). El chat no puede confirmar por ti.

No quita certificados vigentes, de tarjeta (DNIe) ni del almacén del equipo, y no borra copias en archivos.
