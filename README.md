# DNIe y Certificados

Servidor MCP **local, libre y gratuito** para que Claude te ayude con la firma electrónica en España: diagnosticar por qué «no funciona la firma», vigilar la caducidad de tus certificados, entender tu DNIe y, más adelante, verificar y firmar documentos con AutoFirma.

**El PIN y las contraseñas nunca pasan por la IA.** Los escribes tú, siempre, en la ventana de AutoFirma o del sistema.

> Proyecto no oficial. No tiene relación con la Policía Nacional, el Gobierno de España, la FNMT ni Anthropic.

## Estado

En desarrollo: **fase 1** (diagnóstico y certificados). Hoy funciona el **diagnóstico del equipo en Windows**. macOS y Linux, los certificados, el DNIe y los avisos de caducidad llegan en los próximos pasos de la fase 1. El plan completo está en [ESPECIFICACION.md](ESPECIFICACION.md).

| Herramienta            | Qué hace                                                                  | Windows | macOS     | Linux     |
| ---------------------- | ------------------------------------------------------------------------- | ------- | --------- | --------- |
| `diagnostico_completo` | Revisa todo y da un informe con semáforo y pasos para arreglar cada fallo | ✅      | parcial   | parcial   |
| `estado_autofirma`     | Instalación, versión, si hay una más nueva y si responde                  | ✅      | parcial   | parcial   |
| `estado_java`          | Java que usa AutoFirma                                                    | ✅      | pendiente | pendiente |
| `estado_lector`        | Lectores de tarjetas y si hay un DNIe dentro                              | ✅      | pendiente | pendiente |
| `estado_drivers_dnie`  | Controladores del DNIe y si el sistema ve sus certificados                | ✅      | pendiente | pendiente |
| `estado_raices`        | Certificados raíz de la FNMT y del DNIe                                   | ✅      | pendiente | pendiente |
| `estado_navegadores`   | Chrome, Edge y Firefox preparados para AutoFirma                          | ✅      | pendiente | pendiente |
| `estado_hora`          | Si el reloj está en hora                                                  | ✅      | parcial   | parcial   |
| `guia_reparacion`      | Pasos sencillos para cada problema                                        | ✅      | ✅        | ✅        |

Todas son de **solo lectura**: no cambian nada en tu equipo.

## Qué hace y qué no hace con tus datos

- **Todo se hace en tu equipo.** El servidor solo se conecta a internet para dos consultas, y puedes desactivarlas: la API pública de GitHub, para ver si hay una versión nueva de AutoFirma en su repositorio oficial, y un servidor de hora, para comprobar el reloj.
- **Lo que devuelve cada herramienta llega a Claude**, como cualquier otra parte de la conversación. Por eso tu DNI, tu nombre y los números de serie salen **enmascarados** por defecto (`***4567**`).
- **No guarda nada** y no envía estadísticas de uso.
- De Firefox solo lee la lista de perfiles, sus módulos de seguridad y dos preferencias. Nunca el historial ni las contraseñas.

Los detalles están en la [política de privacidad](PRIVACIDAD.md).

## Instalación

Necesitas [Node.js](https://nodejs.org) 22.12 o superior y, para firmar, [AutoFirma](https://firmaelectronica.gob.es/ciudadanos/descargas) 1.9 o superior.

Mientras no esté publicado, se instala desde el código:

```powershell
git clone https://github.com/MagisterMathius/dnie-y-certificados.git dnie-y-certificados
cd dnie-y-certificados
npm ci
npm run compilar
```

Después, añádelo a tu cliente de Claude. Los pasos para cada sistema están en:

- [Windows](docs/instalacion/windows.md)
- [macOS](docs/instalacion/macos.md)
- [Linux](docs/instalacion/linux.md)

## Uso

Pregúntale a Claude con tus palabras, por ejemplo:

- «¿Por qué no me funciona la firma con AutoFirma?»
- «Revisa si mi equipo está listo para firmar con el DNIe.»
- «¿Está bien la hora de mi ordenador?»

La guía de cada herramienta, con ejemplos, está en [docs/herramientas](docs/herramientas/diagnostico.md).

## Documentación

- [Configuración](docs/configuracion.md)
- [Solución de problemas](docs/solucion-problemas.md)
- [Preguntas frecuentes](docs/preguntas-frecuentes.md)
- [Política de privacidad](PRIVACIDAD.md)
- [Seguridad](SEGURIDAD.md)
- [Cómo contribuir](CONTRIBUIR.md)

## Licencia

[MIT](LICENSE). Libre y gratuito.
