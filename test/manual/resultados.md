# Resultados de las pruebas manuales

Solo resultados y datos técnicos públicos. **Nunca datos personales** (nombre, DNI, número de serie, ATR completo).

## 28/11/2026 · Windows 11 Pro · Lector integrado HP Skylab · DNIe emitido en 2026

Versión del servidor: 0.1.0 (commit posterior a `4b3e4d3`). Software: Instalable DNIe 15.0.2, AutoFirma 1.9.

### Sin tarjeta

- [x] `estado_lector`: aparece el lector y dice «sin tarjeta» (ámbar).
- [x] `estado_drivers_dnie`: el sistema no ve certificados del DNIe y lo explica como normal.

### Con el DNIe dentro

- [x] `estado_lector`: «hay un DNIe dentro». El ATR encaja con el patrón de OpenSC.
- [x] `estado_drivers_dnie`: el sistema ve 2 certificados del DNIe (propagados al almacén «Personal» del usuario por Windows).
- [x] Clave de ambos en «Microsoft Smart Card Key Storage Provider» (se detecta `en_tarjeta`) sin abrir la clave.
- [x] Emisor de los dos certificados: `CN=AC DNIE 004, OU=DNIE, O=DIRECCION GENERAL DE LA POLICIA, C=ES`.
- [x] Políticas: firma `2.16.724.1.2.2.2.3`, autenticación `2.16.724.1.2.2.2.4`.
- [x] Firma: uso «no repudio», cualificado (QcCompliance) y en dispositivo seguro (QSCD). Autenticación: uso «firma digital», no cualificado.
- [x] Validez de los certificados: 2 años.
- [x] Revocación: OCSP en `http://ocsp.dnie.es`; los certificados **no** traen punto de distribución de CRL. Certificado del emisor en `http://pki.policia.es/dnie/certs/AC004.crt`.
- [x] `diagnostico_completo` con el DNIe dentro: lector, controladores, raíces, navegadores y hora en verde; solo avisa de AutoFirma 1.9.2.
- [x] Ninguna ventana de PIN durante las comprobaciones (confirmado por la persona que hizo la prueba).

### Fallo encontrado y corregido

- En el DNIe, el atributo de apellidos (`2.5.4.4`) **solo trae el primer apellido**; el segundo aparece únicamente en el nombre común (CN). El enmascarado dejaba ver ese segundo apellido. Corregido: si se conoce el nombre de pila, toda otra palabra del CN fuera de paréntesis pasa a inicial. Prueba de regresión en `test/unitarias/certificado.test.ts`.

## 28/11/2026 · Sección 2 (certificados) en el mismo equipo, con el DNIe en el lector

- [x] `listar_certificados`: los 2 certificados del DNIe, enmascarados; 4 certificados técnicos de Windows contados aparte.
- [x] `caducidades`, `detalle_certificado`, `guia_renovacion`, `guia_exportar` y `comprobar_copia_seguridad` (el DNIe «no se puede ni hace falta copiar»).
- [x] `estado_revocacion`: OCSP de `ocsp.dnie.es` responde «vigente» con la firma verificada (unos 100 ms).
- [x] Revocación de un certificado público de la FNMT (el de su sede): OCSP y CRL responden «vigente» con firma verificada.
- [x] Firefox: se lee `cert9.db` del perfil (sin certificados personales en este equipo).
- [x] Archivos .pfx/.p12 generados con OpenSSL 3.5: el que va sin cifrar se lee; el cifrado solo se detecta como protegido.
- [x] `abrir_gestor_certificados`: abre «Certificados - Usuario actual».
- [ ] `eliminar_certificado_caducado` con un certificado caducado de prueba: aparece la ventana, «No» no borra nada y «Sí» lo quita (pendiente: necesita que la persona conteste la ventana).
- [ ] `buscar_pfx_olvidados` con carpetas permitidas configuradas y copias reales (pendiente: no hay carpetas configuradas).
