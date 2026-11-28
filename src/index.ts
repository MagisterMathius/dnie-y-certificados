#!/usr/bin/env node
// @peculiar/x509 necesita este complemento cargado antes que ella.
import 'reflect-metadata';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ejecutarCli } from './cli.js';
import { crearServidor } from './servidor.js';

/**
 * Sin argumentos: servidor MCP por la entrada y salida estándar.
 * Con argumentos: órdenes para usar sin Claude (ver `--ayuda`).
 */
async function principal(): Promise<void> {
  const argumentos = process.argv.slice(2);
  if (argumentos.length > 0) {
    process.exitCode = await ejecutarCli(argumentos);
    return;
  }
  const servidor = crearServidor();
  await servidor.connect(new StdioServerTransport());
  console.error('DNIe y Certificados: servidor MCP en marcha.');
}

principal().catch((error: unknown) => {
  console.error('DNIe y Certificados: no se ha podido arrancar.', error);
  process.exitCode = 1;
});
