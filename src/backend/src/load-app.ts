import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { resolve } from 'node:path';
import type { Express } from 'express';
import { configuredProviders, validateConfig } from './shared/config';

/**
 * Shared entry for `server.ts` and the Vercel Function (SPEC-FDE 009, E1): loads src/backend/.env
 * when present, validates configuration and only then imports the app, because Prisma initializes on import.
 */
export function loadApp(envPath = resolve(__dirname, '../.env')): Express {
  if (existsSync(envPath)) loadEnvFile(envPath);
  validateConfig();
  const providers = configuredProviders();
  console.log(`Threat intelligence providers configured: ${providers.length ? providers.join(', ') : 'none'}`);
  return (require('./app') as typeof import('./app')).app;
}
