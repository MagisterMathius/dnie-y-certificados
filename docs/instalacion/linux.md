# Instalación en Linux

> **Estado:** en Linux solo funcionan, de momento, la localización de AutoFirma, la comprobación de la hora y las guías de reparación. El resto de comprobaciones están en preparación (fase 1, paso 6) y, mientras tanto, aparecen como «no comprobado».

## 1. Lo que necesitas

| Programa                   | Para qué                  | Dónde conseguirlo                                                                              |
| -------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------- |
| Node.js 22.12 o superior   | Ejecutar el servidor      | [nodejs.org](https://nodejs.org) o el gestor de paquetes de tu distribución                    |
| AutoFirma 1.9 o superior   | Firmar                    | [Descargas oficiales](https://firmaelectronica.gob.es/ciudadanos/descargas)                    |
| Software del DNIe u OpenSC | Usar el DNIe              | [Portal oficial del DNIe](https://www.dnielectronico.es) o los repositorios de tu distribución |
| Servicio `pcscd`           | Usar lectores de tarjetas | Repositorios de tu distribución                                                                |

## 2. Descargar y preparar el servidor

```bash
git clone https://github.com/MagisterMathius/dnie-y-certificados.git ~/dnie-y-certificados
cd ~/dnie-y-certificados
npm ci
npm run compilar
node dist/index.js diagnostico
```

## 3. Añadirlo a Claude Code

```bash
claude mcp add dnie-y-certificados -- node ~/dnie-y-certificados/dist/index.js
```
