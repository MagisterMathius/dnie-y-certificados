# Pruebas manuales de verificación de firmas

Con documentos firmados reales en una carpeta permitida. Anota solo el resultado, **nunca datos personales**.

Sistema: ___ · Fecha: ___

## Formatos

- [ ] PDF firmado por una sede (justificante): `verificar_firma` dice «válida» y el firmante es el organismo.
- [ ] PDF firmado con AutoFirma y el DNIe: válida, con el nombre enmascarado.
- [ ] PDF firmado dos veces: `firmas_multiples` muestra las dos en orden.
- [ ] PDF modificado después de firmar (por ejemplo, rellenando un formulario): `integridad` avisa de cambios guardados después.
- [ ] Firma CAdES de AutoFirma (`.csig`) implícita y explícita (con `documento_original`).
- [ ] Firma XAdES de AutoFirma (`.xsig`) y una factura electrónica.
- [ ] Documento de Word firmado y documento de LibreOffice firmado.

## Red y confianza

- [ ] `cadena_confianza` encuentra la autoridad en la lista de confianza (FNMT, DNIe, sello de un organismo).
- [ ] Con `"red": { "lista_confianza": false }` y sin copia guardada, lo explica.
- [ ] `validez_en_fecha` usa la fecha del sello cuando lo hay.
- [ ] `sello_tiempo` muestra la autoridad de sellado y la fecha.

## Leer un justificante (`identificar_justificante`)

- [ ] Justificante del Registro Electrónico General (REGAGE) con sello: número de registro, fecha, organismo y CSV enmascarado; firma «intacto».
- [ ] Justificantes de la Agencia Tributaria, la Seguridad Social y un ayuntamiento: anota qué datos encuentra y cuáles no.
- [ ] Justificante de un registro autonómico sin firma electrónica: datos del texto y «sin firma».
- [ ] Con «mostrar_datos_completos»: aparecen el CSV completo y el asunto.
- [ ] Un PDF escaneado (sin texto): lo explica.
- [ ] Un recibo bancario: dice que no parece un justificante de registro.

## Renombrar justificantes (`renombrar_justificantes`)

- [ ] Carpeta con justificantes reales y otros PDF: la ventana enseña solo los cambios de los justificantes; con «No» no cambia nada.
- [ ] Con «Sí» quedan con el nombre nuevo, se abren bien y los otros PDF siguen igual.
- [ ] En una memoria USB (FAT o exFAT, sin enlaces): también renombra sin pisar nada.

## Archivar en Paperless (`archivar_en_paperless`)

- [ ] `npx dnie-y-certificados paperless configurar` con un Paperless real: rechaza un token incorrecto y guarda uno correcto.
- [ ] `archivar_en_paperless` con un justificante: la ventana enseña el servidor y las etiquetas; con «Sí» aparece en Paperless con título, fecha y etiquetas.
- [ ] Enviar el mismo justificante otra vez: dice que ya estaba.
- [ ] Con `"red": { "paperless": false }` no se conecta.

## Sacar el documento de una firma (`extraer_documento`)

- [ ] Firma CAdES implícita de AutoFirma (`.csig` de un PDF): `verificar_firma` la reconoce como «firma CAdES», no como PDF.
- [ ] `extraer_documento` con esa firma: pide confirmación; con «Sí» crea `nombre_extraido.pdf`, que se abre bien y tiene la misma huella que el original (`comparar_huella`).
- [ ] Firmas XAdES de AutoFirma «Detached» y «Enveloping» de un PDF (`.xsig`): igual que la anterior.
- [ ] XAdES envuelta de un XML y factura electrónica firmada: sale el XML sin la firma.
- [ ] Firma CAdES explícita: explica que el documento va aparte y no crea nada.
- [ ] «No» en la ventana: no se crea nada.

## Informe y lote

- [ ] `informe_verificacion` pide confirmación en una ventana; con «Sí» crea `nombre.verificacion.pdf` y se abre bien en un lector de PDF.
- [ ] Repetirlo crea `nombre.verificacion-2.pdf` sin tocar el primero.
- [ ] `verificar_lote` resume una carpeta con varios justificantes.
