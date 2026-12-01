# Instalación en macOS

> **Estado: experimental.** Todo lo de macOS está escrito con fuentes oficiales (Apple, AutoFirma, el portal del DNIe y OpenSC), pero solo se ha probado en la integración continua, en un Mac sin DNIe ni lector. Si lo pruebas, cuéntanos cómo te ha ido abriendo una incidencia en GitHub.

Para macOS con procesador Intel o Apple Silicon.

## 1. Lo que necesitas

| Programa                 | Para qué                                                        | Dónde conseguirlo                                                                                                    |
| ------------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Node.js 22.12 o superior | Ejecutar el servidor                                            | [nodejs.org](https://nodejs.org) (versión LTS)                                                                       |
| AutoFirma 1.9 o superior | Firmar                                                          | [Descargas oficiales](https://firmaelectronica.gob.es/ciudadanos/descargas)                                          |
| Módulo PKCS#11 del DNIe  | Usar el DNIe en Firefox y que el servidor vea sus certificados  | [Portal oficial del DNIe](https://www.dnielectronico.es/PortalDNIe/PRF1_Cons02.action?pag=REF_1113) (Intel o chip M) |
| OpenSC (opcional)        | Ver los lectores y leer los certificados del DNIe sin pedir PIN | [OpenSC](https://github.com/OpenSC/OpenSC/releases) o Homebrew (`brew install opensc`)                               |

## Lo más sencillo: el paquete ya compilado

No hace falta descargar ni compilar nada. En Claude Code, instálalo como plugin:

```bash
claude plugin marketplace add MagisterMathius/dnie-y-certificados
claude plugin install dnie-y-certificados@dnie-y-certificados
```

En Claude Desktop, añade `"dnie-y-certificados": { "command": "npx", "args": ["-y", "dnie-y-certificados@0.9.0"] }` dentro de `mcpServers`. Para probarlo sin Claude: `npx -y dnie-y-certificados@0.9.0 diagnostico`.

Los pasos siguientes son para instalarlo desde el código.

## 2. Descargar y preparar el servidor

En la aplicación Terminal:

```bash
git clone https://github.com/MagisterMathius/dnie-y-certificados.git ~/dnie-y-certificados
cd ~/dnie-y-certificados
npm ci
npm run compilar
node dist/index.js diagnostico
```

## 3. Añadirlo a Claude

### Claude Desktop

Edita `~/Library/Application Support/Claude/claude_desktop_config.json` y añade dentro de `mcpServers` (cambia la ruta por la tuya):

```json
{
  "mcpServers": {
    "dnie-y-certificados": {
      "command": "node",
      "args": ["/Users/TU_USUARIO/dnie-y-certificados/dist/index.js"]
    }
  }
}
```

Cierra Claude Desktop del todo y vuelve a abrirlo.

### Claude Code

```bash
claude mcp add dnie-y-certificados -- node ~/dnie-y-certificados/dist/index.js
```

## 4. Qué usa en macOS

| Para                     | Qué usa                                                                             |
| ------------------------ | ----------------------------------------------------------------------------------- |
| Tus certificados         | El Llavero, con la orden `security` de macOS (solo la parte pública)                |
| Certificados del DNIe    | `pkcs11-tool` de OpenSC con el módulo del DNIe, **sin iniciar sesión**: no pide PIN |
| Lectores de tarjetas     | `opensc-tool` de OpenSC; sin OpenSC, el servidor te lo explica                      |
| AutoFirma                | `/Applications/Autofirma.app`, su propio Java y su archivo `autofirma.jar`          |
| Ventanas de confirmación | Un cuadro de diálogo de AppleScript, con «No» por defecto                           |
| Avisos de caducidad      | Un agente de `launchd` en `~/Library/LaunchAgents` y notificaciones del sistema     |

### Cómo firma en macOS

`firmar`, `firmar_lote`, `cofirmar`, `contrafirmar` y `dnie_probar_firma` son **experimentales** en macOS: están escritas con el código oficial de AutoFirma, pero nadie las ha probado todavía en un Mac real.

En macOS, AutoFirma es una aplicación que arranca Java. El servidor hace lo mismo que su lanzador oficial: ejecuta `Autofirma.app/Contents/Resources/Home/bin/java` con las mismas opciones y `-jar Contents/Resources/JAR/autofirma.jar`, seguido de la orden de firma. Como esa orden no empieza por `afirma://`, AutoFirma entra en su modo de línea de órdenes antes de hacer nada propio del Mac. Elige el certificado en el **Llavero** (con `-store auto`, igual que con `-store mac`), y el PIN, si hace falta, lo pide AutoFirma o el sistema en su propia ventana.

Fuentes, en el repositorio oficial [ctt-gob-es/clienteafirma](https://github.com/ctt-gob-es/clienteafirma):

- El lanzador de la aplicación, `afirma-simple-installer/macos/Lanzador/Autofirma para macOS/AppDelegate.m`, y el script `postinstall` del instalador: el Java y los archivos JAR dentro de la aplicación.
- `SimpleAfirma.java` y `CommandLineLauncher.java`, en `afirma-simple`: cuándo entra en la línea de órdenes y qué almacén usa en macOS.
- El manual del instalador de macOS (repositorio `clienteafirma-docs`) llamaba al archivo `AutoFirma.jar`; por eso se busca sin distinguir mayúsculas.

Lo que falta por comprobar en un Mac:

- Que la ventana de AutoFirma para elegir certificado aparece y que la firma sale bien. Pasos en [test/manual/macos-linux.md](../../test/manual/macos-linux.md).
- Si el DNIe aparece en esa ventana. Depende del controlador del DNIe que tengas instalado, y todavía no sabemos cuál funciona mejor.
- La ayuda de AutoFirma para macOS menciona un script `Contents/MacOS/AutofirmaCommandLine`, pero su contenido no está publicado en el repositorio oficial y no se puede saber cómo trata las rutas con espacios. Por eso el servidor no lo usa.
- Las versiones muy antiguas de AutoFirma para macOS no traen `Home/bin/java`. Con ellas el servidor dice que no puede firmar y que instales la versión más reciente.

## 5. Lo que todavía no funciona en macOS

- **Quitar certificados caducados:** hazlo tú desde Acceso a Llaveros.
- **Hora del sistema:** macOS no deja consultar sin permisos de administrador si se pone en hora solo. Sí se compara el reloj con un servidor de hora.
- La carpeta del módulo del DNIe aparece en el manual oficial con dos nombres (`Libpkcs11-dnie` y `Libpkcs11-fnmtdnie`); el servidor busca en las dos.
