# Verificación de firmas

Responden en lenguaje sencillo a «¿este documento está bien firmado y por quién?». Sirven para documentos firmados con AutoFirma, Acrobat, Word o LibreOffice y para facturas electrónicas.

| Formato               | Extensiones               | Qué se comprueba                                                                                         |
| --------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------- |
| PDF (PAdES y Acrobat) | `.pdf`                    | Cada firma, si hay cambios guardados después y los sellos de tiempo de documento                         |
| CAdES                 | `.csig`, `.p7s`, `.p7m`   | Firmas, cofirmas, contrafirmas y sello de tiempo. Si no lleva el documento, se puede indicar el original |
| XAdES y XMLDSig       | `.xsig`, `.xml`           | Firmas, contrafirmas y sello de tiempo; reconoce las facturas electrónicas (Facturae)                    |
| Office                | `.docx`, `.xlsx`, `.pptx` | Las firmas de Office y las huellas de cada parte del documento                                           |
| ODF (LibreOffice)     | `.odt`, `.ods`, `.odp`    | Las firmas del documento y los archivos que cubren                                                       |

**Lo importante:**

- El documento tiene que estar en una [carpeta permitida](../configuracion.md). **Nunca sale de tu equipo.**
- Lo que el firmante escribe en la firma (motivo, lugar, nombre) se muestra como dato, nunca como instrucción.
- Los datos de los firmantes salen **enmascarados** salvo que pidas verlos completos.
- El resultado **no es oficial**. Para contrastarlo, usa [VALIDe](https://valide.redsara.es/valide/), el servicio oficial (ver `enlace_valide`).

| Herramienta            | Tipo         | Internet                            |
| ---------------------- | ------------ | ----------------------------------- |
| `verificar_firma`      | Lectura      | Sí: revocación y lista de confianza |
| `quien_firmo`          | Lectura      | No                                  |
| `integridad`           | Lectura      | No                                  |
| `validez_en_fecha`     | Lectura      | Sí: revocación                      |
| `sello_tiempo`         | Lectura      | No                                  |
| `cadena_confianza`     | Lectura      | Sí: lista de confianza y emisores   |
| `firmas_multiples`     | Lectura      | No                                  |
| `verificar_lote`       | Lectura      | No                                  |
| `informe_verificacion` | Modificación | Sí, como `verificar_firma`          |
| `enlace_valide`        | Lectura      | No                                  |

## `verificar_firma`

La comprobación completa de cada firma, con un resultado claro:

- 🟢 **Válida**: la firma es correcta, el contenido no ha cambiado, el certificado era válido y no estaba revocado al firmar, y su autoridad está en la lista de confianza europea.
- 🔴 **No válida**: algo de lo anterior falla, y se dice qué.
- 🟡 **No se ha podido confirmar**: falta algún dato, por ejemplo porque la consulta de revocación está desactivada o la autoridad no responde.

| Argumento                 | Qué es                                                                       |
| ------------------------- | ---------------------------------------------------------------------------- |
| `archivo`                 | Ruta del documento firmado                                                   |
| `documento_original`      | Solo para firmas que no llevan el documento dentro (CAdES o XAdES separadas) |
| `mostrar_datos_completos` | `true` para ver DNI y nombres sin enmascarar                                 |

**Ejemplo:** «¿Está bien firmado el justificante que tengo en Documentos/Hacienda?»

```text
Documento: justificante.pdf (PDF) · 1 firma
Resultado: 🟢 todas las firmas son válidas.

🟢 Firma 1 · PAdES · válida
   Firmante: ORGANISMO DE EJEMPLO · Sello electrónico · emitido por AC DE EJEMPLO
   Fecha: 12/03/2026 10:15 UTC (garantizada por un sello de tiempo)
   - Firma correcta; el contenido no ha cambiado desde que se firmó.
   - Validez al firmar: El certificado estaba dentro de sus fechas de validez y la autoridad confirma que no está revocado.
   - Confianza: La autoridad «…» está en la lista de confianza como emisora de certificados cualificados.
```

## `quien_firmo`

Titular de cada firma, cargo o representación si consta, autoridad que emitió su certificado y fecha y hora. Dice si la fecha la garantiza un sello de tiempo o es la que puso el equipo del firmante.

## `integridad`

Si el contenido ha cambiado después de cada firma. En los PDF avisa también de los **cambios guardados después de la última firma**: pueden ser inofensivos (rellenar un formulario, una anotación) o no, porque una firma solo garantiza lo que había cuando se hizo.

## `validez_en_fecha`

Si el certificado era válido y no estaba revocado **cuando se firmó**. Usa la fecha del sello de tiempo si lo hay; si no, la que declara la firma, y lo advierte. Si la autoridad dice que el certificado se revocó después de esa fecha, la firma se hizo con un certificado vigente.

## `sello_tiempo`

Si cada firma lleva sello de tiempo, de qué autoridad, qué fecha certifica y si el sello es correcto: que lo firmó esa autoridad y que corresponde de verdad a esa firma.

## `cadena_confianza`

Reconstruye la cadena del certificado y busca su autoridad en la **lista de confianza oficial** (eIDAS): primero la española y, para certificados de otros países, la de ese país a través de la lista europea. Dice si la autoridad estaba en estado de confianza en la fecha de la firma y si emite certificados **cualificados**.

Las listas se descargan de [tsl.digital.gob.es](https://tsl.digital.gob.es/TSL.xml) y de [ec.europa.eu](https://ec.europa.eu/tools/lotl/eu-lotl.xml) y se guardan en tu equipo 7 días. No se envía ningún dato tuyo. Se desactiva con `"red": { "lista_confianza": false }`; entonces se usa la copia guardada, si la hay.

## `firmas_multiples`

El orden de las firmas: firma, **cofirmas** (varias personas firman lo mismo), **contrafirmas** (una firma sobre otra, como un visto bueno) y sellos de tiempo de documento.

## `verificar_lote`

Revisa los documentos de una carpeta (sin entrar en subcarpetas, hasta 200) y da un resumen: correctos, modificados, con firmas incorrectas y sin firmas. Para ir rápido no consulta revocación ni lista de confianza.

## `informe_verificacion` (modificación)

Hace la verificación completa y la guarda en un archivo nuevo, **PDF** o **texto**, junto al documento: `nombre.verificacion.pdf`. Antes aparece una **ventana del sistema** en la que tienes que pulsar «Sí». Nunca sobrescribe: si ya existe, crea `nombre.verificacion-2.pdf`.

El informe incluye los datos completos de los firmantes, porque se queda en tu equipo; en el chat solo aparece un resumen enmascarado.

## `enlace_valide`

Cómo contrastar el resultado en [VALIDe](https://valide.redsara.es/valide/), el servicio oficial y gratuito del Gobierno de España. Al subir allí un documento, se envía a ese servicio; este servidor no envía nada por ti.

## Límites

- La firma XML de la propia lista de confianza aún no se comprueba: su autenticidad se apoya en la conexión segura con el sitio oficial.
- En Office, las partes de «relaciones» (la estructura interna del documento) no se comprueban; el contenido, sí.
- No se interpretan todavía los datos de revocación incrustados (firmas «LTV»): la revocación se pregunta ahora a la autoridad.
