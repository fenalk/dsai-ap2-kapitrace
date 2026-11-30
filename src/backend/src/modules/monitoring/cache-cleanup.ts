// SPEC-FDE 011, E4: deletes cache rows that can no longer be served, not even as stale.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import prisma from '../../shared/prisma';
import { cacheRetentionSeconds, cronSecret } from '../../shared/config';
import { errorLabel, logEvent } from '../../shared/event-log';
import { cleanup_cutoff } from './rules';

/** Only IpCache, DomainCache and HashCache. EmailCache, users, watchlist, audit and provider health are untouched. */
export async function cleanup_expired_cache(now = new Date(), retentionSeconds = cacheRetentionSeconds()) {
  const where = { updatedAt: { lt: cleanup_cutoff(now, retentionSeconds) } };
  const [ip, domain, hash] = await Promise.all([
    prisma.ipCache.deleteMany({ where }),
    prisma.domainCache.deleteMany({ where }),
    prisma.hashCache.deleteMany({ where }),
  ]);
  return { ip: ip.count, domain: domain.count, hash: hash.count };
}

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` (D2, option A).
 * Without CRON_SECRET the route does not exist (404); a wrong secret is 401. Constant-time comparison over hashes.
 */
export function requireCronSecret(req: Request, res: Response, next: NextFunction): void {
  let secret: string | undefined;
  // validateConfig() already refuses a short secret at startup; if the environment changes anyway,
  // the route stays disabled instead of answering 500.
  try { secret = cronSecret(); } catch { secret = undefined; }
  if (!secret) { res.status(404).json({ error: 'Not Found' }); return; }
  const header = req.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token || !timingSafeEqual(digest(token), digest(secret))) { res.status(401).json({ error: 'Unauthorized' }); return; }
  next();
}

export async function runCacheCleanup(req: Request, res: Response): Promise<void> {
  const started = Date.now();
  let retentionSeconds: number | undefined;
  try {
    retentionSeconds = cacheRetentionSeconds();
    const deleted = await cleanup_expired_cache(new Date(), retentionSeconds);
    logEvent('cache_cleanup', { result: 'ok', ...deleted, retentionSeconds, durationMs: Date.now() - started });
    res.json({ deleted });
  } catch (error) {
    logEvent('cache_cleanup', { result: 'error', error: errorLabel(error), retentionSeconds, durationMs: Date.now() - started }, 'error');
    res.status(500).json({ error: 'Cache cleanup failed' });
  }
}
