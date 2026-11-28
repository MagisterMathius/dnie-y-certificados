# Instalación en Windows

Para Windows 10 y 11.

## 1. Lo que necesitas

| Programa                 | Para qué             | Dónde conseguirlo                                                           |
| ------------------------ | -------------------- | --------------------------------------------------------------------------- |
| Node.js 22.12 o superior | Ejecutar el servidor | [nodejs.org](https://nodejs.org) (versión LTS)                              |
| AutoFirma 1.9 o superior | Firmar               | [Descargas oficiales](https://firmaelectronica.gob.es/ciudadanos/descargas) |
| Software del DNIe        | Usar el DNIe         | [Portal oficial del DNIe](https://www.dnielectronico.es)                    |
| Un lector de tarjetas    | Usar el DNIe         | Cualquier lector USB o integrado                                            |

AutoFirma y el DNIe no son obligatorios para instalar el servidor: el diagnóstico te dirá qué falta.

Para comprobar Node.js, abre PowerShell y escribe:

```powershell
node --version
```

## 2. Descargar y preparar el servidor

Mientras no esté publicado, se instala desde el código:

```powershell
git clone https://github.com/MagisterMathius/dnie-y-certificados.git C:\Programas\dnie-y-certificados
cd C:\Programas\dnie-y-certificados
npm ci
npm run compilar
```

Comprueba que funciona sin Claude:

```powershell
node C:\Programas\dnie-y-certificados\dist\index.js diagnostico
```

## 3. Añadirlo a Claude

### Claude Desktop

1. Abre el archivo `%APPDATA%\Claude\claude_desktop_config.json` (si no existe, créalo).
2. Añade el servidor dentro de `mcpServers`:

```json
{
  "mcpServers": {
    "dnie-y-certificados": {
      "command": "node",
      "args": ["C:\\Programas\\dnie-y-certificados\\dist\\index.js"]
    }
  }
}
```

3. Cierra Claude Desktop del todo (también desde el icono junto al reloj) y vuelve a abrirlo.

### Claude Code

```powershell
claude mcp add dnie-y-certificados -- node C:\Programas\dnie-y-certificados\dist\index.js
```

## 4. Probarlo

Pregunta a Claude: «Haz un diagnóstico completo de mi equipo para firmar».

## Notas de Windows

- El servidor consulta el sistema con Windows PowerShell 5.1, que viene con Windows. No necesita permisos de administrador.
- Si tu empresa limita PowerShell (modo de lenguaje restringido o AppLocker), algunas comprobaciones, como la de los lectores, pueden aparecer como «no comprobado».
