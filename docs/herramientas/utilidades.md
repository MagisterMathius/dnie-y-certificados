# Utilidades y registro de firmas

Herramientas pequeñas que acompañan a la firma. Ninguna se conecta a internet, y los archivos tienen que estar en una [carpeta permitida](../configuracion.md).

| Herramienta         | Tipo         | Windows | macOS | Linux |
| ------------------- | ------------ | ------- | ----- | ----- |
| `huella_documento`  | Lectura      | ✅      | ✅    | ✅    |
| `comparar_huella`   | Lectura      | ✅      | ✅    | ✅    |
| `preparar_pdf`      | Lectura      | ✅      | ✅    | ✅    |
| `registro_firmas`   | Lectura      | ✅      | ✅    | ✅    |
| `exportar_registro` | Modificación | ✅      | ✅    | ✅    |

## `huella_documento`

Calcula la huella (hash) de un archivo: SHA-256 por defecto, o SHA-384, SHA-512, SHA-1 o MD5. La devuelve en hexadecimal y en Base64, las dos formas en que suele aparecer en los justificantes. SHA-1 y MD5 ya no se consideran seguros: solo sirven para comparar con justificantes antiguos.

**Ejemplo:** «¿Cuál es la huella SHA-256 de la solicitud.pdf?»

## `comparar_huella`

Comprueba si un archivo es exactamente el que indica una huella, por ejemplo la de un justificante de registro. Acepta la huella en hexadecimal (con o sin espacios, dos puntos o guiones) o en Base64, y reconoce el algoritmo por su longitud.

**Ejemplo:** «¿Este PDF es el que presenté? El justificante dice que su huella es 3f7a…»

## `preparar_pdf`

Comprueba si un PDF se puede firmar con AutoFirma antes de intentarlo:

- que sea un PDF y no esté dañado o a medio descargar;
- que no esté protegido con contraseña (este servidor nunca maneja contraseñas: hay que quitar la protección antes, desde el programa que lo creó);
- que no tenga una firma de certificación que prohíba cualquier cambio;
- si ya tiene firmas o declara ser PDF/A (formato de archivo a largo plazo). No comprueba si cumple esa norma.

Solo lee la estructura del PDF: no lo abre con contraseña ni lo cambia.

## `registro_firmas`

Muestra el historial local de firmas hechas con este servidor: fecha, operación, formato, resultado, documento, archivo resultante y certificado usado (identificador corto y emisor). Se puede limitar el número de anotaciones o pedir solo las de una fecha en adelante (`desde`, en formato AAAA-MM-DD).

El historial no guarda contenidos, nombres del titular ni DNI. Está en `registro-firmas.jsonl`, junto a la configuración.

## `exportar_registro`

Guarda el historial en un archivo CSV nuevo (`registro-firmas-AAAA-MM-DD.csv`) en la carpeta permitida que indiques, listo para Excel o LibreOffice: separador `;` y codificación UTF-8. Antes aparece una ventana del sistema para confirmar. Nunca sobrescribe: si el archivo ya existe, añade un número.

Los nombres de archivo que empiezan por `=`, `+`, `-` o `@` se escriben precedidos de `'`, para que la hoja de cálculo no los tome por fórmulas.
