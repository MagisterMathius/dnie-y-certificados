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

## 2. Comprobar que funciona

El paquete de npm ya va compilado: no hace falta descargar ni compilar nada. Comprueba que funciona sin Claude:

```powershell
npx -y dnie-y-certificados@0.9.0 diagnostico
```

## 3. Añadirlo a Claude

### Claude Code, como plugin

```powershell
claude plugin marketplace add MagisterMathius/dnie-y-certificados
```

```powershell
claude plugin install dnie-y-certificados@dnie-y-certificados
```

### Claude Desktop

1. Abre el archivo `%APPDATA%Claudeclaude_desktop_config.json` (si no existe, créalo).
2. Añade el servidor dentro de `mcpServers`. En Windows, `npx` se lanza a través de `cmd /c`, porque es un archivo `.cmd`, y Node.js no ejecuta esos archivos sin intérprete de órdenes:

```json
{
  "mcpServers": {
    "dnie-y-certificados": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "dnie-y-certificados@0.9.0"]
    }
  }
}
```

3. Cierra Claude Desktop del todo (también desde el icono junto al reloj) y vuelve a abrirlo.

### Claude Code, sin plugin

```powershell
claude mcp add dnie-y-certificados -- cmd /c npx -y dnie-y-certificados@0.9.0
```

### Desde el código

Si quieres modificarlo: clona el repositorio, ejecuta `npm ci` y `npm run compilar`, y usa `node C:
utadnie-y-certificadosdistindex.js` como orden.

## 4. Probarlo

Pregunta a Claude: «Haz un diagnóstico completo de mi equipo para firmar».

## Notas de Windows

- El servidor consulta el sistema con Windows PowerShell 5.1, que viene con Windows. No necesita permisos de administrador.
- Si tu empresa limita PowerShell (modo de lenguaje restringido o AppLocker), algunas comprobaciones, como la de los lectores, pueden aparecer como «no comprobado».
