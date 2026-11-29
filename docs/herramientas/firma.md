# Firma

Todo lo que permite la línea de órdenes de AutoFirma, con el PIN siempre en tus manos:

- **Antes de firmar** aparece una **ventana del sistema** que explica qué se va a firmar, con qué opciones y dónde quedará el resultado. Solo sigue si pulsas «Sí». El chat no puede contestar por ti.
- Después, **AutoFirma** te pide elegir el certificado y, si es de tarjeta (DNIe), el **PIN** en su propia ventana. El PIN nunca pasa por este servidor.
- **Nunca se sobrescribe el original**: el resultado es un archivo nuevo en la misma carpeta, y si ya existe uno con ese nombre se añade un número (`contrato_firmado-2.pdf`).
- Al terminar, el servidor **comprueba la firma resultante** con el motor de [verificación](verificacion.md) y la anota en el [registro local de firmas](../configuracion.md#registro-de-firmas).
- Los documentos tienen que estar en una [carpeta permitida](../configuracion.md).

| Herramienta             | Tipo          | Windows | macOS | Linux |
| ----------------------- | ------------- | ------- | ----- | ----- |
| `firmar`                | Modificación  | 🧪      | ❌    | 🧪    |
| `firmar_lote`           | Modificación  | 🧪      | ❌    | 🧪    |
| `cofirmar`              | Modificación  | 🧪      | ❌    | 🧪    |
| `contrafirmar`          | Modificación  | 🧪      | ❌    | 🧪    |
| `opciones_pdf`          | Configuración | ✅      | ✅    | ✅    |
| `opciones_cades_xades`  | Configuración | ✅      | ✅    | ✅    |
| `opciones_sello_tiempo` | Configuración | ✅      | ✅    | ✅    |
| `politica_firma`        | Configuración | ✅      | ✅    | ✅    |
| `perfiles`              | Configuración | ✅      | ✅    | ✅    |
| `simular_firma`         | Lectura       | ✅      | ✅    | ✅    |

En macOS, el repositorio oficial de AutoFirma no documenta su modo de línea de órdenes: firma desde la propia AutoFirma y después usa `verificar_firma`.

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

Firma todos los documentos de una carpeta (sin subcarpetas, hasta 50) con las mismas opciones. Muestra la lista en una sola ventana de confirmación. No vuelve a firmar los que ya son resultado de una firma (`_firmado`, `.csig`, `.xsig`…).

AutoFirma te pedirá el certificado (y el PIN, si es de tarjeta) **en cada documento**, porque su firma por lotes necesita servidores externos. Si cancelas uno, el lote se para.

## `cofirmar` y `contrafirmar`

- **Cofirmar**: otra persona firma lo mismo, al mismo nivel. Resultado: `nombre_cofirmado`.
- **Contrafirmar**: se firma sobre una firma existente, como un visto bueno; sobre las últimas firmas o sobre todas (`alcance`). Resultado: `nombre_contrafirmado`.

## `opciones_pdf`

Firma visible o invisible, página (`-1` es la última), recuadro en puntos desde la esquina inferior izquierda (un A4 mide 595 × 842), texto (admite `$$SUBJECTCN$$`, `$$SIGNDATE=dd/MM/yyyy$$`, `$$REASON$$`, `$$LOCATION$$`), imagen JPEG de la rúbrica, motivo, lugar y contacto.

Si el recuadro no cabe en el PDF, **AutoFirma firma sin firma visible y no avisa**: revisa el resultado.

## `opciones_cades_xades`

- **CAdES**: implícita (el documento va dentro de la firma, por defecto) o explícita (aparte: guarda los dos archivos).
- **XAdES**: envuelta (dentro del XML), envolvente (el documento dentro de la firma) o separada.
- **Algoritmo**: SHA-256 (por defecto), SHA-384 o SHA-512.

## `opciones_sello_tiempo`

Añade un sello de tiempo de la autoridad que configures (dirección y política, que da la propia autoridad) a las firmas **PAdES y CAdES**. AutoFirma no lo admite en XAdES desde la línea de órdenes. Al firmar, **AutoFirma envía a esa autoridad la huella de la firma**, no el documento. Este servidor no guarda usuarios ni contraseñas de sellado.

## `politica_firma`

Aplica la política de firma de la Administración General del Estado (`FirmaAGE` en AutoFirma), que piden algunos trámites. Vale para PAdES, CAdES y XAdES; en XAdES, AutoFirma usa entonces la firma separada o envuelta.

## `perfiles`

Guarda las opciones actuales con un nombre («factura», «contrato», «trámite AEAT») para usarlas después con el argumento `perfil`. También las lista, las recupera o las borra.

Las opciones y los perfiles se guardan en `opciones-firma.json`, junto a la configuración; tu archivo de configuración no se toca.

## `simular_firma`

Muestra qué pasaría al firmar, cofirmar o contrafirmar un documento o una carpeta: formato, opciones, avisos y nombre de cada resultado. No firma nada ni abre AutoFirma.
