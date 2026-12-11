#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ApiClient } from './api/client.js';
import { ConfigError, loadConfig } from './config.js';
import { logError, logInfo } from './log.js';
import { RefResolver } from './refs.js';
import { createServer } from './server.js';

// The other file that imports the MCP SDK. stdout carries only the protocol; everything else goes to stderr.

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig(process.env);
  } catch (e) {
    if (e instanceof ConfigError) {
      logError(e.message);
      process.exit(1);
    }
    throw e;
  }

  process.on('unhandledRejection', (reason) => {
    logError('unhandled rejection', { message: reason instanceof Error ? reason.message.slice(0, 200) : 'unknown' });
  });
  process.on('uncaughtException', (err) => {
    logError('uncaught exception', { message: err.message.slice(0, 200) });
  });

  const api = new ApiClient({ apiUrl: config.apiUrl });
  const server = createServer({ api, refs: new RefResolver(api), apiUrl: config.apiUrl, runTimeoutMs: config.runTimeoutMs });

  let closing = false;
  const shutdown = async (): Promise<void> => {
    if (closing) return;
    closing = true;
    try {
      await server.close(); // a running review is not cancelled
    } catch (e) {
      logError('close failed', { message: e instanceof Error ? e.message.slice(0, 100) : 'unknown' });
    }
    process.exit(0);
  };
  process.stdin.on('end', () => void shutdown());
  process.stdin.on('close', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await server.connect(new StdioServerTransport());
  logInfo('devdigest MCP server ready', { api: config.apiUrl });
}

main().catch((e: unknown) => {
  logError('fatal', { message: e instanceof Error ? e.message.slice(0, 200) : 'unknown' });
  process.exit(1);
});
