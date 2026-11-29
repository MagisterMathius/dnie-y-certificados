# Solución de problemas

## Problemas del equipo

El diagnóstico (`diagnostico_completo`) detecta los problemas más habituales y da los pasos para arreglar cada uno. También puedes pedir la guía de un problema concreto con `guia_reparacion`. Estos son los que conoce:

| Código                        | Problema                                                        |
| ----------------------------- | --------------------------------------------------------------- |
| `autofirma_no_instalada`      | AutoFirma no está instalada                                     |
| `autofirma_desactualizada`    | Hay una versión más nueva de AutoFirma                          |
| `autofirma_linea_comandos`    | AutoFirma no responde                                           |
| `java_no_encontrado`          | No se encuentra el Java que usa AutoFirma                       |
| `servicio_tarjetas_parado`    | El servicio de tarjetas inteligentes está parado                |
| `sin_lectores`                | No hay ningún lector de tarjetas                                |
| `lector_sin_tarjeta`          | El lector no tiene ninguna tarjeta dentro                       |
| `tarjeta_no_responde`         | La tarjeta no responde                                          |
| `drivers_dnie_no_instalados`  | Los controladores del DNIe no están instalados                  |
| `drivers_dnie_incompletos`    | La instalación del controlador del DNIe está incompleta         |
| `propagacion_parada`          | El servicio «Propagación de certificados» está parado (Windows) |
| `raiz_no_instalada`           | Falta un certificado raíz de una autoridad española             |
| `protocolo_afirma`            | El navegador no puede abrir AutoFirma                           |
| `raiz_autofirma_no_instalada` | Falta el certificado propio de AutoFirma                        |
| `firefox_sin_dnie`            | Firefox no tiene cargado el módulo del DNIe                     |
| `hora_desajustada`            | El reloj del equipo no está en hora                             |
| `hora_sin_sincronizacion`     | El equipo no se pone en hora automáticamente                    |

## Problemas del propio servidor

### Claude no muestra las herramientas

1. Comprueba que Node.js es la versión 22.12 o superior: `node --version`.
2. Comprueba que el servidor arranca: `node dist/index.js --version`.
3. Revisa que la ruta del archivo de configuración de Claude es correcta y usa barras dobles (`\\`) en Windows.
4. Cierra Claude del todo y vuelve a abrirlo.

### Una comprobación sale como «no comprobado»

Suele significar que esa comprobación aún no está disponible en tu sistema (en macOS y Linux algunas comprobaciones son experimentales) o que el sistema no ha respondido a tiempo. El detalle de la comprobación dice el motivo.

### En Windows, la comprobación del lector falla

Esa comprobación compila un pequeño componente con PowerShell para hablar con los lectores. Si tu organización restringe PowerShell (modo de lenguaje restringido o AppLocker), no funcionará. El resto de comprobaciones no se ven afectadas.

### «No se ha podido conectar…» o «El servidor de hora no ha respondido»

La red o un cortafuegos bloquea la consulta. No afecta al resto del diagnóstico. Si prefieres que no se haga, desactívala en la [configuración](configuracion.md).

### El archivo de configuración no se aplica

Si tiene un error, el servidor usa los valores por defecto y lo indica al final del diagnóstico. Comprueba que es JSON válido (comillas dobles, sin comas al final).
