# Instalación en Linux

> **Estado: experimental.** Todo lo de Linux está escrito con fuentes oficiales (AutoFirma, el portal del DNIe, OpenSC y systemd), pero solo se ha probado en la integración continua, en un Ubuntu sin DNIe ni lector. Si lo pruebas, cuéntanos cómo te ha ido abriendo una incidencia en GitHub.

## 1. Lo que necesitas

| Programa                         | Para qué                                                        | Dónde conseguirlo                                                                                                      |
| -------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Node.js 22.12 o superior         | Ejecutar el servidor                                            | [nodejs.org](https://nodejs.org) o el gestor de paquetes de tu distribución                                            |
| AutoFirma 1.9 o superior         | Firmar                                                          | [Descargas oficiales](https://firmaelectronica.gob.es/ciudadanos/descargas)                                            |
| Módulo PKCS#11 del DNIe u OpenSC | Usar el DNIe                                                    | [Portal oficial del DNIe](https://www.dnielectronico.es/PortalDNIe/PRF1_Cons02.action?pag=REF_1112) o paquete `opensc` |
| Servicio `pcscd`                 | Usar lectores de tarjetas                                       | Repositorios de tu distribución                                                                                        |
| OpenSC (recomendado)             | Ver los lectores y leer los certificados del DNIe sin pedir PIN | Paquete `opensc` de tu distribución                                                                                    |
| `zenity`                         | Ventanas de confirmación (avisos)                               | Repositorios de tu distribución (viene con GNOME)                                                                      |
| `notify-send`                    | Avisos en pantalla                                              | Paquete `libnotify-bin` (Debian, Ubuntu) o el de libnotify de tu distribución                                          |

Según el manual oficial del DNIe, en Debian y Ubuntu el módulo necesita antes `pinentry-gtk2`, `pcscd` y `libassuan0`.

## Lo más sencillo: el paquete ya compilado

No hace falta descargar ni compilar nada. En Claude Code, instálalo como plugin:

```bash
claude plugin marketplace add MagisterMathius/dnie-y-certificados
claude plugin install dnie-y-certificados@dnie-y-certificados
```

En Claude Desktop, añade `"dnie-y-certificados": { "command": "npx", "args": ["-y", "dnie-y-certificados@0.9.0"] }` dentro de `mcpServers`. Para probarlo sin Claude: `npx -y dnie-y-certificados@0.9.0 diagnostico`.

Los pasos siguientes son para instalarlo desde el código.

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

## 4. Qué usa en Linux

| Para                     | Qué usa                                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Tus certificados         | La base de certificados NSS del usuario (`~/.pki/nssdb`, la que usan Chrome y Edge) y Firefox                      |
| Certificados del DNIe    | `pkcs11-tool` con el módulo de OpenSC o el oficial, **sin iniciar sesión**: no pide PIN. Se prueba primero OpenSC. |
| Lectores de tarjetas     | `opensc-tool` y el estado del servicio `pcscd`                                                                     |
| AutoFirma                | `/usr/bin/autofirma` y `/usr/lib/Autofirma`, con el Java del sistema                                               |
| Programas instalados     | `dpkg-query` o `rpm`, filtrando solo AutoFirma, DNIe, OpenSC y pcsc                                                |
| Certificados raíz        | El paquete de raíces del sistema (`/etc/ssl/certs/ca-certificates.crt` o equivalente)                              |
| Hora                     | `timedatectl`                                                                                                      |
| Ventanas de confirmación | `zenity`, con «No» por defecto. Sin `zenity`, las acciones que piden confirmación no se hacen                      |
| Avisos de caducidad      | Un temporizador de usuario de systemd en `~/.config/systemd/user` y `notify-send`                                  |

Sin systemd de usuario, `avisos_programar` te da la línea para programarlo tú con `crontab -e`.

## 5. Lo que todavía no funciona en Linux

- **Quitar certificados caducados:** hazlo tú desde los ajustes de tu navegador.
- **Abrir el gestor de certificados del sistema:** Linux no tiene uno común; se abren los ajustes de Firefox.
- **Firma de prueba:** usa `/usr/bin/autofirma` con las mismas órdenes que en Windows; el diagnóstico comprueba antes que responde.
