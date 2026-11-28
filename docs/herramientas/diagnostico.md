# Diagnóstico del equipo

Herramientas para saber por qué «no funciona la firma» y cómo arreglarlo, antes de empezar un trámite. Todas son de **solo lectura**: no cambian nada y no piden PIN.

Cada comprobación da un semáforo:

| Color    | Significa                                                                            |
| -------- | ------------------------------------------------------------------------------------ |
| 🟢 verde | Bien                                                                                 |
| 🟡 ámbar | Funciona, pero conviene revisarlo                                                    |
| 🔴 rojo  | Puede impedir firmar                                                                 |
| ⚪ gris  | No se ha podido comprobar (por ejemplo, porque aún no está disponible en tu sistema) |

## `diagnostico_completo`

Hace todas las comprobaciones de abajo a la vez y termina con los pasos para arreglar cada problema.

**Ejemplo:** «Haz un diagnóstico de mi equipo para firmar con el DNIe.»

```text
# Diagnóstico del equipo (Windows)

🟡 Funciona, pero hay puntos que conviene revisar.

🟡 AutoFirma (atención): Instalada (versión 1.9), con avisos.
   - Hay una versión más nueva publicada en el repositorio oficial: 1.9.2.
🟢 Java de AutoFirma (bien): Java 21.0.6 de Temurin-21.0.6+7.
🟡 Lector de tarjetas (atención): 1 lector conectado, sin tarjeta.
🟢 Controladores del DNIe (bien): Instalados y registrados.
🟢 Certificados raíz españoles (bien): Están instaladas las raíces de la FNMT y del DNIe.
🟢 Navegadores (bien): Google Chrome, Microsoft Edge, Mozilla Firefox.
🟢 Hora del sistema (bien): El reloj va en hora (menos de un segundo de diferencia).

# Cómo arreglarlo
…
```

**Red:** si están activadas, hace las consultas de `estado_autofirma` y `estado_hora`.

También se puede usar sin Claude: `node dist/index.js diagnostico`.

## `estado_autofirma`

Si AutoFirma está instalada, dónde, qué versión tiene y si su programa de línea de órdenes responde. Para esto último solo le pide su ayuda: no abre certificados ni pide PIN.

**Red:** consulta la lista de versiones del [repositorio oficial de AutoFirma](https://github.com/ctt-gob-es/clienteafirma) en GitHub, para avisar si hay una más nueva. Se desactiva con `"red": { "version_autofirma": false }`.

**Ejemplo:** «¿Tengo AutoFirma actualizada?»

## `estado_java`

Qué Java usa AutoFirma: el que trae incluido (así es en Windows) o, si no trae ninguno, el del sistema.

## `estado_lector`

Lectores de tarjetas conectados, si tienen una tarjeta dentro y si esa tarjeta es un DNIe. Reconoce el DNIe por su ATR (la respuesta que la tarjeta da al lector al encenderse), sin leer sus datos ni pedir PIN.

**Ejemplo:** «¿Detecta el ordenador mi DNIe?»

## `estado_drivers_dnie`

Si están instalados los controladores del DNIe, si el sistema los tiene bien registrados (y no falta ningún archivo) y cuántos certificados del DNIe ve. En Windows comprueba también el servicio «Propagación de certificados», que copia los certificados del DNIe al sistema al meter la tarjeta.

## `estado_raices`

Si están instalados los certificados raíz de la FNMT y del DNIe, identificados por su huella oficial. En Windows, que falte una raíz no siempre es un problema, porque Windows descarga muchas cuando hacen falta.

## `estado_navegadores`

Si Chrome, Edge y Firefox están preparados para AutoFirma:

- Si los enlaces de las sedes (`afirma://`) abren AutoFirma.
- Si el certificado que crea AutoFirma al instalarse está entre los de confianza.
- Si Firefox tiene cargado el módulo del DNIe.

De Firefox solo lee la lista de perfiles, sus módulos de seguridad y dos preferencias.

## `estado_hora`

Si el reloj está en hora. Un reloj desajustado hace que los certificados parezcan caducados y que fallen las conexiones seguras.

**Red:** compara el reloj con el servidor de hora que usa tu sistema (NTP). Avisa a partir de 1 minuto de diferencia y lo marca como problema a partir de 5. Se desactiva con `"red": { "hora": false }`.

## `guia_reparacion`

Pasos sencillos para arreglar un problema concreto. Sin argumentos, lista todos los problemas que tienen guía.

| Argumento  | Qué es                                                                            |
| ---------- | --------------------------------------------------------------------------------- |
| `problema` | Código del problema, como lo da el diagnóstico (por ejemplo, `hora_desajustada`). |
| `sistema`  | `windows`, `macos` o `linux`. Por defecto, el de tu equipo.                       |

**Ejemplo:** «¿Cómo pongo en hora el reloj en Linux?»
