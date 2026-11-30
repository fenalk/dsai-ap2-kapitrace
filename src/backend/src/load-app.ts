import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { resolve } from 'node:path';
import type { Express } from 'express';
import { configuredProviders, validateConfig } from './shared/config';

/**
 * Deferred import of the app. The backend is CommonJS by design ("type": "commonjs" with
 * "module": "Node16"; tests/unit/deploy-config.test.ts guards both), so require() exists locally
 * and in the Vercel Function. A synchronous require keeps the entrypoint synchronous.
 */
function requireApp(): Express {
  if (typeof require !== 'function') throw new Error('The backend entrypoint must run as CommonJS');
  return (require('./app') as typeof import('./app')).app;
}

/**
 * Shared entry for `server.ts` and the Vercel Function (SPEC-FDE 009, E1): loads src/backend/.env
 * when present, validates configuration and only then imports the app, because Prisma initializes on import.
 * `importApp` exists so tests can prove the order without inspecting the module cache.
 */
export function loadApp(envPath = resolve(__dirname, '../.env'), importApp: () => Express = requireApp): Express {
  if (existsSync(envPath)) loadEnvFile(envPath);
  validateConfig();
  const providers = configuredProviders();
  console.log(`Threat intelligence providers configured: ${providers.length ? providers.join(', ') : 'none'}`);
  return importApp();
}
