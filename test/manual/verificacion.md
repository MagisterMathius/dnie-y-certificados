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

## Informe y lote

- [ ] `informe_verificacion` pide confirmación en una ventana; con «Sí» crea `nombre.verificacion.pdf` y se abre bien en un lector de PDF.
- [ ] Repetirlo crea `nombre.verificacion-2.pdf` sin tocar el primero.
- [ ] `verificar_lote` resume una carpeta con varios justificantes.
