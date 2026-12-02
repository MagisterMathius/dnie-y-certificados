# Pruebas manuales de firma

Con el DNIe (o un certificado instalado) y documentos de prueba **inventados** en una carpeta permitida. El PIN lo escribe la persona en la ventana de AutoFirma, nunca en el chat. Anota solo el resultado, **nunca datos personales**.

Sistema: ___ · Versión de AutoFirma: ___ · Fecha: ___

## Antes de firmar

- [ ] `simular_firma` con un PDF, un XML, un `.txt` y una carpeta: formato, opciones y nombre del resultado correctos; AutoFirma no se abre.
- [ ] `opciones_pdf`, `opciones_cades_xades`, `opciones_sello_tiempo` y `politica_firma` sin argumentos muestran los valores actuales; con argumentos los cambian y solo se crea `opciones-firma.json`.
- [ ] `perfiles`: guardar, listar, usar y borrar un perfil.

## Firma

- [ ] `firmar` un PDF: aparece la ventana de confirmación con el documento, el formato y el destino; con «No» no se abre AutoFirma.
- [ ] Con «Sí», AutoFirma pide el certificado y el PIN; se crea `nombre_firmado.pdf`, el original no cambia y `verificar_firma` lo da por válido.
- [ ] Firma visible en la última página con texto `$$SUBJECTCN$$` y fecha: se ve en un lector de PDF.
- [ ] Estilo `moderno`: letra Helvética, texto en líneas, fondo claro con borde y plumilla; no queda ningún `~firmando-…-fondo.png`.
- [ ] Estilo `sencillo`: la misma letra, sin fondo. Con rúbrica: solo la rúbrica; con rúbrica y texto propio, el texto encima.
- [ ] Recuadro fuera de la página: AutoFirma firma sin firma visible (lo avisa la documentación).
- [ ] Repetir la misma firma: crea `nombre_firmado-2.pdf` sin tocar el primero.
- [ ] Cancelar la ventana de AutoFirma: dice que no se ha firmado nada y no queda ningún `~firmando-…`.
- [ ] CAdES implícita y explícita de un `.txt`; XAdES de un XML (envuelta) y de un `.txt` (envolvente).
- [ ] Documento de Word y de LibreOffice.
- [ ] Factura electrónica: `nombre_firmada.xsig`.
- [ ] Política de la AGE: `verificar_firma` muestra la política en la firma.
- [ ] Sello de tiempo de una autoridad de prueba: `sello_tiempo` lo encuentra en la firma PAdES y CAdES.

## Cofirma, contrafirma y lote

- [ ] `cofirmar` una firma CAdES: `firmas_multiples` muestra dos firmas al mismo nivel.
- [ ] `contrafirmar` con `alcance` «ultimas» y «todas».
- [ ] `firmar_lote` con tres documentos y uno llamado `…_firmado.pdf`: una sola ventana de confirmación, se salta el `_firmado` y AutoFirma pide el certificado en cada uno. (Un PDF con firmas pero con otro nombre se firma otra vez: el lote salta por el nombre.)
- [ ] Cancelar a mitad de lote: se para y dice cuáles quedaron firmados.

## Registro

- [ ] `registro-firmas.jsonl` tiene una línea por firma con el tipo, el formato, el resultado y los nombres de archivo; sin nombre del titular ni DNI.
