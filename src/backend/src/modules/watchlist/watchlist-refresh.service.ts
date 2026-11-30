// Scheduled watchlist refresh (SPEC-FDE 010, E4): one small batch per call, under a database lease.
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import prisma from '../../shared/prisma';
import { setting, watchlistRefreshLimits } from '../../shared/config';
import { providerWaitMs, SourceResult } from '../intelligence/intelligence.service';
import { lookup, LookupUnavailable } from '../lookup/lookup.service';
import { COLLECTED_STATUSES, RefreshStatus, refresh_indicator, select_refresh_batch } from './watchlist-refresh';

const LEASE = 'watchlist-refresh';
const DAY_MS = 86400000;
export type StoppedBy = 'done' | 'deadline' | 'budget' | 'rate_limited' | 'running';
/** Counts only: the trigger may print this in a public log (E5). */
export interface RefreshSummary {
  checked: number;
  unsupported: number;
  invalid: number;
  skipped: number;
  remainingBudget: number;
  stoppedBy: StoppedBy;
}

/** Atomic in one statement, so it works behind the transaction pooler (no session advisory lock). */
async function acquireLease(owner: string, ms: number): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ ownerId: string }[]>`
    INSERT INTO "JobLease" ("name", "ownerId", "leaseUntil")
    VALUES (${LEASE}, ${owner}, now() + ${ms}::int * interval '1 millisecond')
    ON CONFLICT ("name") DO UPDATE SET "ownerId" = EXCLUDED."ownerId", "leaseUntil" = EXCLUDED."leaseUntil"
    WHERE "JobLease"."leaseUntil" < now()
    RETURNING "ownerId"`;
  return rows.length === 1 && rows[0].ownerId === owner;
}
async function releaseLease(owner: string): Promise<void> {
  await prisma.$executeRaw`UPDATE "JobLease" SET "leaseUntil" = now() WHERE "name" = ${LEASE} AND "ownerId" = ${owner}`;
}

/**
 * Distinct indicators with a real lookup in the last 24 h, read from the database so it holds across instances.
 * Keyed like the batch (refresh_indicator): two spellings of one indicator were one lookup and count once.
 */
async function usedBudget(now: number): Promise<number> {
  const rows = await prisma.watchlist.findMany({
    where: { lastCheckedAt: { gt: new Date(now - DAY_MS) }, lastStatus: { in: [...COLLECTED_STATUSES] } },
    select: { itemType: true, itemValue: true },
  });
  const keys = new Set<string>();
  for (const row of rows) {
    const indicator = refresh_indicator(row.itemType, row.itemValue);
    if (indicator !== null) keys.add(`${row.itemType}:${indicator}`);
  }
  return keys.size;
}

const rateLimited = (sources: SourceResult[]): boolean => sources.some(source => source.status === 'rate_limited');

export async function refreshWatchlist(): Promise<RefreshSummary> {
  const limits = watchlistRefreshLimits();
  const lookupDeadline = setting('LOOKUP_DEADLINE_MS', 10000, 1, 120000);
  const started = Date.now();
  const owner = randomUUID();
  const summary: RefreshSummary = { checked: 0, unsupported: 0, invalid: 0, skipped: 0, remainingBudget: 0, stoppedBy: 'done' };
  if (!await acquireLease(owner, limits.deadlineMs + 10000)) return { ...summary, stoppedBy: 'running' };
  try {
    let remaining = Math.max(0, limits.dailyLimit - await usedBudget(started));
    const candidates = await prisma.watchlist.findMany({
      select: { id: true, itemType: true, itemValue: true, createdAt: true, lastCheckedAt: true, lastStatus: true },
    });
    const plan = select_refresh_batch(candidates, started, { intervalMs: limits.intervalMs, batchSize: limits.batchSize, remainingBudget: remaining });
    // Email and rejected values never reach a provider and do not use the budget.
    const markedAt = new Date();
    if (plan.unsupported.length) await prisma.watchlist.updateMany({ where: { id: { in: plan.unsupported } }, data: { lastCheckedAt: markedAt, lastStatus: 'unsupported', lastThreatScore: null, lastRiskLevel: null } });
    if (plan.invalid.length) await prisma.watchlist.updateMany({ where: { id: { in: plan.invalid } }, data: { lastCheckedAt: markedAt, lastStatus: 'invalid', lastThreatScore: null, lastRiskLevel: null } });
    summary.unsupported = plan.unsupported.length;
    summary.invalid = plan.invalid.length;
    if (plan.budgetExhausted) summary.stoppedBy = 'budget';

    for (const group of plan.batch) {
      // Wait for the provider interval so the job never makes its own lookup partial.
      const wait = providerWaitMs(group.type, group.indicator);
      if (Date.now() - started + wait + lookupDeadline > limits.deadlineMs) { summary.stoppedBy = 'deadline'; break; }
      if (wait > 0) await delay(wait);
      let sources: SourceResult[] = [];
      let stage: 'lookup' | 'storage' = 'lookup';
      try {
        let status: RefreshStatus;
        let score: { lastThreatScore: number | null; lastRiskLevel: string | null } | undefined;
        try {
          const result = await lookup(group.type, group.indicator);
          sources = result.sources;
          status = result.assessmentStatus === 'stale' ? 'stale' : result.analysis ? 'assessed' : 'insufficient_data';
          score = { lastThreatScore: result.threatScore, lastRiskLevel: result.riskLevel };
        } catch (error) {
          if (!(error instanceof LookupUnavailable)) throw error;
          // Keep the last valid evidence; only the check time and status change.
          sources = error.sources;
          status = 'unavailable';
        }
        stage = 'storage';
        await prisma.watchlist.updateMany({ where: { id: { in: group.itemIds } }, data: { lastCheckedAt: new Date(), lastStatus: status, ...score } });
        summary.checked++;
        remaining = Math.max(0, remaining - 1);
      } catch (error) {
        // Category only: never the indicator, a URL or the raw error (SPEC-FDE 007 pattern).
        console.error(`watchlist.refresh ${stage} failed: ${error instanceof Error ? error.name : 'unknown'}`);
        summary.skipped++;
      }
      if (rateLimited(sources)) { summary.stoppedBy = 'rate_limited'; break; }
    }
    summary.remainingBudget = remaining;
    return summary;
  } finally {
    await releaseLease(owner).catch(() => console.error('watchlist.refresh lease release failed'));
  }
}
