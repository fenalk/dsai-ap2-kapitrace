// SPEC-FDE 011, E2: public /health with database and provider state, never error details.
import type { Request, Response } from 'express';
import prisma from '../../shared/prisma';
import { configuredProviders, healthDbTimeoutMs, providerDegradedAfterFailures } from '../../shared/config';
import { logEvent } from '../../shared/event-log';
import { build_health } from './rules';

/** SELECT 1 plus the provider rows, bounded by HEALTH_DB_TIMEOUT_MS; any failure is just `null`. */
async function readDatabase(timeoutMs: number): Promise<{ provider: string; consecutiveFailures: number }[] | null> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); });
  const query = (async () => {
    await prisma.$queryRaw`SELECT 1`;
    return prisma.providerHealth.findMany({ select: { provider: true, consecutiveFailures: true } });
  })().catch(() => null);
  try { return await Promise.race([query, deadline]); }
  finally { clearTimeout(timer); }
}

export async function health(req: Request, res: Response): Promise<void> {
  // Settings were validated at startup; reading them here keeps tests able to change them.
  const rows = await readDatabase(healthDbTimeoutMs());
  const { statusCode, body } = build_health(rows, configuredProviders(), providerDegradedAfterFailures(), new Date());
  if (body.status !== 'ok') logEvent('health', { status: body.status, database: body.database, providers: body.providers }, body.status === 'unavailable' ? 'error' : 'info');
  res.status(statusCode).json(body);
}
