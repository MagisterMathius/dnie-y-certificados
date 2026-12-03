# Firma

Todo lo que permite la línea de órdenes de AutoFirma, con el PIN siempre en tus manos:

- **Antes de firmar** aparece una **ventana del sistema** que explica qué se va a firmar, con qué opciones y dónde quedará el resultado. Solo sigue si pulsas «Sí». El chat no puede contestar por ti.
- Después, **AutoFirma** te pide elegir el certificado y, si es de tarjeta (DNIe), el **PIN** en su propia ventana. El PIN nunca pasa por este servidor.
- **Nunca se sobrescribe el original**: el resultado es un archivo nuevo en la misma carpeta, y si ya existe uno con ese nombre se añade un número (`contrato_firmado-2.pdf`).
- Al terminar, el servidor **comprueba la firma resultante** con el motor de [verificación](verificacion.md) y la anota en el [registro local de firmas](../configuracion.md#registro-de-firmas).
- Los documentos tienen que estar en una [carpeta permitida](../configuracion.md).

| Herramienta             | Tipo          | Windows | macOS | Linux |
| ----------------------- | ------------- | ------- | ----- | ----- |
| `firmar`                | Modificación  | ✅      | 🧪    | 🧪    |
| `firmar_lote`           | Modificación  | ✅      | 🧪    | 🧪    |
| `cofirmar`              | Modificación  | ✅      | 🧪    | 🧪    |
| `contrafirmar`          | Modificación  | ✅      | 🧪    | 🧪    |
| `opciones_pdf`          | Configuración | ✅      | ✅    | ✅    |
| `opciones_cades_xades`  | Configuración | ✅      | ✅    | ✅    |
| `opciones_sello_tiempo` | Configuración | ✅      | ✅    | ✅    |
| `politica_firma`        | Configuración | ✅      | 🧪    | 🧪    |
| `perfiles`              | Configuración | ✅      | ✅    | ✅    |
| `simular_firma`         | Lectura       | ✅      | ✅    | ✅    |

En **Windows**, todo está probado con el DNIe: PAdES, CAdES implícita y explícita, XAdES envuelta y envolvente, Word, LibreOffice, factura electrónica, cofirma, contrafirma, lotes y cancelaciones (02/12/2026), y la política de firma de la Administración (03/12/2026). Falta el sello de tiempo.

Si AutoFirma no firma, la herramienta te da **su mensaje** tal cual, como dato (por ejemplo, que el documento de Word no es válido o que no se eligió ningún certificado), con los DNI/NIE enmascarados.

En **macOS** la firma es **experimental**: todavía no se ha probado en un Mac real. AutoFirma no trae allí un programa de línea de órdenes aparte, así que el servidor arranca el Java que viene dentro de `Autofirma.app` con su archivo `autofirma.jar`, igual que hace el propio lanzador de AutoFirma según su código oficial. AutoFirma usa entonces el **Llavero** de macOS. Hace falta AutoFirma 1.9 o posterior en `/Applications`. Los detalles y lo que falta por comprobar están en la [instalación en macOS](../instalacion/macos.md#cómo-firma-en-macos).

`opciones_sello_tiempo` se llama así (y no `sello_tiempo`, como en la especificación) para no repetir el nombre de la herramienta de verificación.

## `firmar`

Firma un documento. El formato se elige solo según el archivo, o lo indicas tú:

| Archivo                   | Formato automático  | Resultado              |
| ------------------------- | ------------------- | ---------------------- |
| PDF                       | PAdES               | `nombre_firmado.pdf`   |
| XML                       | XAdES envuelta      | `nombre_firmado.xml`   |
| Factura electrónica (XML) | Factura electrónica | `nombre_firmada.xsig`  |
| Word, Excel, PowerPoint   | Office              | `nombre_firmado.docx`… |
| LibreOffice               | ODF                 | `nombre_firmado.odt`…  |
| Cualquier otro            | CAdES implícita     | `nombre.ext.csig`      |

| Argumento | Qué es                                                                      |
| --------- | --------------------------------------------------------------------------- |
| `archivo` | Documento que se firma                                                      |
| `formato` | `auto` (por defecto), `pades`, `cades`, `xades`, `facturae`, `ooxml`, `odf` |
| `perfil`  | Un perfil guardado con `perfiles`; si no, las opciones actuales             |

**Ejemplo:** «Firma el contrato.pdf de mi carpeta de Documentos con el perfil contrato.»

## `firmar_lote`

Firma todos los documentos de una carpeta (sin subcarpetas, hasta 50) con las mismas opciones. Muestra la lista en una sola ventana de confirmación. No vuelve a firmar los que ya son resultado de una firma por su **nombre** (`_firmado`, `.csig`, `.xsig`…): un PDF que ya trae firmas pero con otro nombre se firma otra vez y queda con una firma más.

AutoFirma te pedirá el certificado (y el PIN, si es de tarjeta) **en cada documento**, porque su firma por lotes necesita servidores externos. Si cancelas uno, o AutoFirma no puede firmarlo, el lote se para.

## `cofirmar` y `contrafirmar`

- **Cofirmar**: otra persona firma lo mismo, al mismo nivel. Resultado: `nombre_cofirmado`.
- **Contrafirmar**: se firma sobre una firma existente, como un visto bueno; sobre las últimas firmas o sobre todas (`alcance`). Resultado: `nombre_contrafirmado`.

## `opciones_pdf`

Firma visible o invisible, página (`-1` es la última), recuadro en puntos desde la esquina inferior izquierda (un A4 mide 595 × 842), estilo, texto, imagen JPEG de la rúbrica, motivo, lugar y contacto. Un texto vacío quita el valor guardado.

**Estilo** de la firma visible:

| Estilo            | Aspecto                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tinta` (defecto) | Una pluma estilográfica en naranja y mostaza con cuerpo verde, una mancha de tinta que se difumina y un trazo caligráfico que se desvanece bajo el texto, sobre un velo cálido sin recuadro |
| `moderno`         | Letra Helvética sobre un panel claro con borde fino, esquinas redondeadas y una plumilla tenue                                                                                              |
| `sencillo`        | La misma letra y el mismo texto, sin fondo                                                                                                                                                  |

Sin texto propio, la firma dice «Firmado digitalmente por», el nombre del certificado, la fecha y la hora y, si los has puesto, el motivo y el lugar, cada cosa en su línea. El tamaño de la letra se ajusta al recuadro. Un texto propio puede llevar saltos de línea y admite `$$SUBJECTCN$$` (nombre), `$$SIGNDATE=dd/MM/yyyy HH:mm$$` (fecha), `$$REASON$$` (motivo) y `$$LOCATION$$` (lugar).

Con imagen de rúbrica, la rúbrica sustituye al fondo; si además pones un texto propio, se escribe encima de la rúbrica.

AutoFirma dibuja todo el texto con una sola letra y un solo tamaño, así que no puede poner el nombre más grande que el resto, como hace Acrobat. El fondo de los estilos tinta y moderno es una imagen que el servidor genera al firmar, junto al documento (`~firmando-…-fondo.png`), y que borra al terminar.

Si el recuadro no cabe en el PDF, **AutoFirma firma sin firma visible y no avisa**: revisa el resultado.

## `opciones_cades_xades`

- **CAdES**: implícita (el documento va dentro de la firma, por defecto) o explícita (aparte: guarda los dos archivos).
- **XAdES**: envuelta (dentro del XML), envolvente (el documento dentro de la firma) o separada.
- **Algoritmo**: SHA-256 (por defecto), SHA-384 o SHA-512.

## `opciones_sello_tiempo`

Añade un sello de tiempo de la autoridad que configures (dirección y política, que da la propia autoridad) a las firmas **PAdES y CAdES**. AutoFirma no lo admite en XAdES desde la línea de órdenes. Al firmar, **AutoFirma envía a esa autoridad la huella de la firma**, no el documento. Este servidor no guarda usuarios ni contraseñas de sellado.

## `politica_firma`

Aplica la política de firma de la Administración General del Estado (`FirmaAGE` en AutoFirma, versión 1.9), que piden algunos trámites. Vale para PAdES, CAdES y XAdES; en PAdES se usa el formato estándar (`ETSI.CAdES.detached`) y en XAdES, la firma separada o envuelta.

La línea de órdenes de AutoFirma no convierte `FirmaAGE` en los datos de la política (solo lo hacen sus ventanas), así que el servidor le pasa directamente los oficiales, tomados del código de AutoFirma: el identificador `2.16.724.1.3.1.1.2.1.9`, la huella del documento de la política y su dirección en la sede de la Administración. Al terminar, **comprueba que la firma lleva la política** y avisa si no.

## `perfiles`

Guarda las opciones actuales con un nombre («factura», «contrato», «trámite AEAT») para usarlas después con el argumento `perfil`. También las lista, las recupera o las borra.

Las opciones y los perfiles se guardan en `opciones-firma.json`, junto a la configuración; tu archivo de configuración no se toca.

## `simular_firma`

Muestra qué pasaría al firmar, cofirmar o contrafirmar un documento o una carpeta: formato, opciones, avisos y nombre de cada resultado. No firma nada ni abre AutoFirma.
