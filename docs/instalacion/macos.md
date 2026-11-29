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
| AutoFirma                | `/Applications/Autofirma.app` y su propio Java                                      |
| Ventanas de confirmación | Un cuadro de diálogo de AppleScript, con «No» por defecto                           |
| Avisos de caducidad      | Un agente de `launchd` en `~/Library/LaunchAgents` y notificaciones del sistema     |

## 5. Lo que todavía no funciona en macOS

- **Firma de prueba (`dnie_probar_firma`):** el repositorio oficial de AutoFirma no documenta su modo de línea de órdenes en macOS.
- **Quitar certificados caducados:** hazlo tú desde Acceso a Llaveros.
- **Hora del sistema:** macOS no deja consultar sin permisos de administrador si se pone en hora solo. Sí se compara el reloj con un servidor de hora.
- La carpeta del módulo del DNIe aparece en el manual oficial con dos nombres (`Libpkcs11-dnie` y `Libpkcs11-fnmtdnie`); el servidor busca en las dos.
