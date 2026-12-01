# Preguntas frecuentes

### ¿Es un programa oficial?

No. Es un proyecto libre e independiente. No tiene relación con la Policía Nacional, el Gobierno de España, la FNMT ni Anthropic. Usa los programas oficiales (AutoFirma, el software del DNIe) que ya tienes instalados.

### ¿Claude puede ver o usar mi PIN?

No. El servidor no tiene ninguna herramienta que pida, reciba o guarde el PIN o contraseñas. Cuando haga falta (por ejemplo, para firmar), lo escribirás tú en la ventana de AutoFirma o del sistema, fuera de la conversación.

### ¿Qué datos míos ve Claude?

Lo que devuelve cada herramienta: por ejemplo, qué versión de AutoFirma tienes o si hay un DNIe en el lector. Los datos personales de los certificados (DNI, nombre, número de serie) salen enmascarados salvo que pidas verlos completos. Más detalles en la [política de privacidad](../PRIVACIDAD.md).

### ¿Envía mis documentos o datos a algún sitio?

No. Todo se hace en tu equipo. Solo se conecta a internet para ver si hay una versión nueva de AutoFirma, para comprobar la hora y, cuando lo pides, para preguntar a la autoridad de un certificado si está revocado (le envía su número de serie). Las tres cosas se pueden desactivar en la [configuración](configuracion.md).

### ¿Funciona sin internet?

Sí. Las comprobaciones que usan la red (versión de AutoFirma, hora y revocación) aparecerán como no realizadas y el resto funciona igual.

### ¿Puede estropear algo?

Casi todas las herramientas son de solo lectura. La única que cambia algo, `eliminar_certificado_caducado`, solo quita certificados ya caducados y antes te pide confirmación en una ventana del sistema, con «No» marcado por defecto. El chat no puede contestar esa ventana por ti.

`dnie_probar_firma` firma un texto de ejemplo que se borra al terminar; nunca firma tus documentos.

### Dice que hay una versión nueva de AutoFirma, pero la página de descargas tiene la mía

El servidor mira las versiones publicadas en el repositorio oficial de AutoFirma en GitHub, que a veces se adelanta a la página de descargas. Si la página oficial aún no la ofrece, puedes esperar.

### ¿Por qué dice que falta una raíz si las sedes me funcionan?

En Windows, muchas raíces se descargan automáticamente la primera vez que hacen falta, así que puede no estar guardada en el equipo y funcionar igualmente. Por eso sale en ámbar y no en rojo.

### ¿Funciona en macOS y Linux?

De forma **experimental**. Todas las herramientas están escritas para macOS y Linux con fuentes oficiales (Apple, AutoFirma, el portal del DNIe, OpenSC y systemd), pero solo se han probado en la integración continua, sin DNIe ni lector. Falta quitar certificados caducados en los dos sistemas. La firma en macOS es la parte menos probada: usa el Java que trae AutoFirma, como su propio lanzador. Los detalles están en la instalación para [macOS](instalacion/macos.md) y [Linux](instalacion/linux.md). Si lo pruebas, cuéntanos cómo te ha ido.

### ¿Qué controlador del DNIe es mejor en macOS y Linux?

Para que el servidor lea los certificados del DNIe, se prueba primero el módulo de **OpenSC** y después el oficial del portal del DNIe, porque con OpenSC la lectura de la parte pública no debería pedir PIN. Para firmar en Firefox o con AutoFirma, sigue el manual oficial de tu sistema. No lo hemos comprobado con un DNIe real en estos sistemas.

### ¿Puedo usar el móvil (NFC) como lector del DNIe en el ordenador?

Sí, con **DNIeRemote**, la aplicación oficial de la Policía y la FNMT. Necesitas un DNI con NFC (el DNI 3.0 lo tiene), un móvil Android con NFC y un ordenador con Windows o Linux. Se instala una aplicación en cada uno y se vinculan por wifi o por cable. Está en el [área de descargas del portal del DNIe](https://www.dnielectronico.es/PortalDNIe/PRF1_Cons02.action?pag=REF_1015).

Según su manual, AutoFirma solo funciona con DNIeRemote a través de Firefox. Todavía no lo hemos probado con este servidor; si lo pruebas, cuéntanos cómo te ha ido.

### ¿Qué datos del DNIe puede leer el servidor sin el PIN?

Solo la parte pública de sus dos certificados, que el sistema copia a su almacén al meter el DNIe en el lector: el nombre, el DNI, el emisor y las fechas. Los datos personales que guarda el chip están protegidos por el PIN y el servidor no los lee nunca. Tampoco puede saber la fecha de caducidad del documento: por eso `dnie_caducidad_documento` te la pide.

### ¿Me dice si mi PIN está bloqueado?

No. Para saberlo habría que probar el PIN, y el servidor nunca lo hace. Si crees que está bloqueado, `dnie_guia_pin` te explica cómo cambiarlo en un Punto de Actualización del DNIe, sin cita y con tu huella.

### ¿Me avisa de las caducidades aunque no use Claude?

Sí, si lo programas con `avisos_programar` (o con `dnie-y-certificados avisos programar` desde una terminal). Una tarea programada del sistema revisa tus certificados una vez por semana y te avisa en pantalla 90, 30 y 7 días antes de que caduquen, sin conectarse a internet. Más detalles en [avisos](herramientas/avisos.md).

### ¿Por qué el aviso dice «Windows PowerShell»?

Porque es el programa de Windows que muestra la notificación. Este servidor no instala ningún programa propio en el sistema para no pedir permisos de administrador.

### ¿Mis documentos salen del equipo al verificarlos?

No. Se leen y se comprueban en tu equipo, y solo si están en una [carpeta permitida](configuracion.md). Lo único que se consulta por internet es si el certificado está revocado (se envía su número de serie a su autoridad) y la lista de confianza oficial (una descarga pública). Las dos cosas se pueden desactivar.

### ¿El resultado de la verificación es oficial?

No. Es una comprobación hecha por este programa libre. Para un resultado oficial, contrasta el documento en [VALIDe](https://valide.redsara.es/valide/), el servicio del Gobierno de España (`enlace_valide` te explica cómo).

### ¿Puede Claude firmar algo sin que yo lo sepa?

No. Antes de cada firma aparece una ventana del sistema que explica qué se va a firmar y dónde quedará; el chat no puede contestarla. Después, AutoFirma te pide elegir el certificado y, si es de tarjeta, el PIN, que escribes tú. Y el original nunca se sobrescribe.

### ¿Qué es el registro de firmas?

Un archivo de texto en tu equipo donde se anota cada firma o intento de firma: fecha, resultado y certificado usado. No guarda el contenido de los documentos ni tus datos personales. Sirve para que puedas revisar qué se ha firmado. Más detalles en la [configuración](configuracion.md#registro-de-firmas).

### ¿Por qué no ve qué hay dentro de mis archivos .pfx?

Porque casi todos están protegidos con contraseña, también el certificado. El servidor nunca pide ni prueba contraseñas, así que de esos archivos solo puede decir que existen. Si quieres ver qué contienen, ábrelos tú con doble clic.
