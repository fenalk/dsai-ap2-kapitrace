// SPEC-FDE 011: pure monitoring rules (no I/O, no Prisma import), unit-tested directly.
import { providerLabel } from '../../shared/event-log';
import type { SourceStatus } from '../intelligence/http';

const FAILURES: readonly SourceStatus[] = ['timeout', 'unavailable', 'invalid_response'];
const SUCCESSES: readonly SourceStatus[] = ['ok', 'not_found'];

export interface ProviderHealthChange {
  create: { provider: string; lastStatus: SourceStatus; consecutiveFailures: number; lastOkAt?: Date; lastFailureAt?: Date };
  update: { lastStatus: SourceStatus; consecutiveFailures?: 0 | { increment: 1 }; lastOkAt?: Date; lastFailureAt?: Date };
}

/**
 * E1: the write that moves a provider to its next state.
 * ok/not_found reset the failure streak; timeout/unavailable/invalid_response extend it;
 * rate_limited is neutral (D3, option A: it also comes from the local minimum interval);
 * not_configured/not_applicable mean the provider was not consulted, so nothing is written.
 */
export function next_provider_health(name: string, status: SourceStatus, now: Date): ProviderHealthChange | null {
  const provider = providerLabel(name);
  if (SUCCESSES.includes(status)) return { create: { provider, lastStatus: status, consecutiveFailures: 0, lastOkAt: now }, update: { lastStatus: status, consecutiveFailures: 0, lastOkAt: now } };
  if (FAILURES.includes(status)) return { create: { provider, lastStatus: status, consecutiveFailures: 1, lastFailureAt: now }, update: { lastStatus: status, consecutiveFailures: { increment: 1 }, lastFailureAt: now } };
  if (status === 'rate_limited') return { create: { provider, lastStatus: status, consecutiveFailures: 0 }, update: { lastStatus: status } };
  return null;
}

export type ProviderState = 'ok' | 'degraded' | 'unknown';
export interface HealthBody {
  status: 'ok' | 'degraded' | 'unavailable';
  timestamp: string;
  database: 'ok' | 'unavailable';
  providers?: Record<string, ProviderState>;
}

/**
 * E2: the /health answer. `rows` is null when the database failed.
 * Only configured providers are listed; a provider without a row is `unknown` (e.g. right after deploy).
 */
export function build_health(rows: readonly { provider: string; consecutiveFailures: number }[] | null, configured: readonly string[], threshold: number, now: Date): { statusCode: number; body: HealthBody } {
  const timestamp = now.toISOString();
  if (!rows) return { statusCode: 503, body: { status: 'unavailable', timestamp, database: 'unavailable' } };
  const providers: Record<string, ProviderState> = {};
  for (const name of configured.map(providerLabel)) {
    const row = rows.find(item => item.provider === name);
    providers[name] = !row ? 'unknown' : row.consecutiveFailures >= threshold ? 'degraded' : 'ok';
  }
  const degraded = Object.values(providers).includes('degraded');
  return { statusCode: 200, body: { status: degraded ? 'degraded' : 'ok', timestamp, database: 'ok', providers } };
}

/** E4: rows with updatedAt before this instant are deleted. updatedAt >= cachedAt, so this never cuts a servable row. */
export function cleanup_cutoff(now: Date, retentionSeconds: number): Date {
  return new Date(now.getTime() - retentionSeconds * 1000);
}
