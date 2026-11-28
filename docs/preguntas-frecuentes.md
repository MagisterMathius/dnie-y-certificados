# Preguntas frecuentes

### ¿Es un programa oficial?

No. Es un proyecto libre e independiente. No tiene relación con la Policía Nacional, el Gobierno de España, la FNMT ni Anthropic. Usa los programas oficiales (AutoFirma, el software del DNIe) que ya tienes instalados.

### ¿Claude puede ver o usar mi PIN?

No. El servidor no tiene ninguna herramienta que pida, reciba o guarde el PIN o contraseñas. Cuando haga falta (por ejemplo, para firmar), lo escribirás tú en la ventana de AutoFirma o del sistema, fuera de la conversación.

### ¿Qué datos míos ve Claude?

Lo que devuelve cada herramienta: por ejemplo, qué versión de AutoFirma tienes o si hay un DNIe en el lector. Los datos personales de los certificados (DNI, nombre, número de serie) salen enmascarados salvo que pidas verlos completos. Más detalles en la [política de privacidad](../PRIVACIDAD.md).

### ¿Envía mis documentos o datos a algún sitio?

No. Todo se hace en tu equipo. Solo se conecta a internet para ver si hay una versión nueva de AutoFirma y para comprobar la hora, y puedes desactivar ambas cosas en la [configuración](configuracion.md).

### ¿Funciona sin internet?

Sí. Las dos comprobaciones que usan la red aparecerán como no realizadas y el resto funciona igual.

### ¿Puede estropear algo?

Las herramientas actuales son de solo lectura: no cambian nada en tu equipo. Las que en el futuro modifiquen algo (por ejemplo, borrar un certificado caducado) pedirán tu confirmación en una ventana del sistema.

### Dice que hay una versión nueva de AutoFirma, pero la página de descargas tiene la mía

El servidor mira las versiones publicadas en el repositorio oficial de AutoFirma en GitHub, que a veces se adelanta a la página de descargas. Si la página oficial aún no la ofrece, puedes esperar.

### ¿Por qué dice que falta una raíz si las sedes me funcionan?

En Windows, muchas raíces se descargan automáticamente la primera vez que hacen falta, así que puede no estar guardada en el equipo y funcionar igualmente. Por eso sale en ámbar y no en rojo.

### ¿Funciona en macOS y Linux?

Se está preparando. De momento, en esos sistemas funcionan la localización de AutoFirma, la comprobación de la hora y las guías. El resto aparecen como «no comprobado».

### ¿Funciona con el DNIe en el móvil (NFC)?

Todavía no se sabe si se podrá usar desde el ordenador; está pendiente de estudiar.
