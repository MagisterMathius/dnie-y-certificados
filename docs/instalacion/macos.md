# Instalación en macOS

> **Estado:** en macOS solo funcionan, de momento, la localización de AutoFirma, la comprobación de la hora y las guías de reparación. El resto de comprobaciones están en preparación (fase 1, paso 6) y, mientras tanto, aparecen como «no comprobado».

Para macOS con procesador Intel o Apple Silicon.

## 1. Lo que necesitas

| Programa                 | Para qué             | Dónde conseguirlo                                                           |
| ------------------------ | -------------------- | --------------------------------------------------------------------------- |
| Node.js 22.12 o superior | Ejecutar el servidor | [nodejs.org](https://nodejs.org) (versión LTS)                              |
| AutoFirma 1.9 o superior | Firmar               | [Descargas oficiales](https://firmaelectronica.gob.es/ciudadanos/descargas) |
| Software del DNIe        | Usar el DNIe         | [Portal oficial del DNIe](https://www.dnielectronico.es)                    |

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
