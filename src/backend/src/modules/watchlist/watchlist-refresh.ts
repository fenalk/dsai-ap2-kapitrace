// Pure batch selection of the scheduled watchlist refresh (SPEC-FDE 010, E3): no I/O, no clock.
import type { IndicatorType } from '../intelligence/intelligence.service';
import { normalizeIndicator } from '../threat-analyzer/validators';

export type RefreshStatus = 'assessed' | 'stale' | 'insufficient_data' | 'unavailable' | 'unsupported' | 'invalid';
/** Statuses that involved a real lookup and therefore count against the daily budget. */
export const COLLECTED_STATUSES: readonly RefreshStatus[] = ['assessed', 'stale', 'insufficient_data', 'unavailable'];

export interface RefreshCandidate {
  id: string;
  itemType: string;
  itemValue: string;
  createdAt: Date;
  lastCheckedAt: Date | null;
  lastStatus: string | null;
}
/** One distinct indicator and every watchlist item (of any user) that follows it. */
export interface RefreshGroup { type: IndicatorType; indicator: string; itemIds: string[] }
export interface RefreshPlan {
  /** Email items not yet marked `unsupported`. */
  unsupported: string[];
  /** Items whose value normalizeIndicator rejects (e.g. private IP), not yet marked `invalid`. */
  invalid: string[];
  /** Due indicators to look up now, in order. */
  batch: RefreshGroup[];
  /** Due indicators left out only because the daily budget ran out. */
  budgetExhausted: boolean;
}
export interface RefreshLimits { intervalMs: number; batchSize: number; remainingBudget: number }

const lookupTypes = new Set<string>(['ip', 'domain', 'hash']);

/**
 * Normalized indicator of an item, or null when it cannot be looked up (email, private IP, invalid value).
 * The same key groups the batch and counts the daily budget, so different spellings are one indicator in both.
 */
export function refresh_indicator(itemType: string, itemValue: string): string | null {
  if (!lookupTypes.has(itemType)) return null;
  try { return normalizeIndicator(itemType, itemValue); } catch { return null; }
}

export function select_refresh_batch(items: readonly RefreshCandidate[], now: number, limits: RefreshLimits): RefreshPlan {
  const unsupported: string[] = [];
  const invalid: string[] = [];
  const groups = new Map<string, RefreshGroup & { oldestCheck: number; oldestCreated: number }>();
  for (const item of items) {
    if (item.itemType === 'email') { if (item.lastStatus !== 'unsupported') unsupported.push(item.id); continue; }
    const indicator = refresh_indicator(item.itemType, item.itemValue);
    if (indicator === null) {
      if (item.lastStatus !== 'invalid') invalid.push(item.id);
      continue;
    }
    const key = `${item.itemType}:${indicator}`;
    // Never refreshed counts as the oldest possible check.
    const checked = item.lastCheckedAt ? item.lastCheckedAt.getTime() : -Infinity;
    const group = groups.get(key);
    if (group) {
      group.itemIds.push(item.id);
      group.oldestCheck = Math.min(group.oldestCheck, checked);
      group.oldestCreated = Math.min(group.oldestCreated, item.createdAt.getTime());
    } else {
      groups.set(key, { type: item.itemType as IndicatorType, indicator, itemIds: [item.id], oldestCheck: checked, oldestCreated: item.createdAt.getTime() });
    }
  }
  const due = [...groups.values()]
    .filter(group => group.oldestCheck <= now - limits.intervalMs)
    .sort((a, b) => a.oldestCheck - b.oldestCheck || a.oldestCreated - b.oldestCreated || a.indicator.localeCompare(b.indicator));
  const size = Math.max(0, Math.min(limits.batchSize, limits.remainingBudget));
  const batch = due.slice(0, size).map(({ type, indicator, itemIds }) => ({ type, indicator, itemIds }));
  return { unsupported, invalid, batch, budgetExhausted: due.length > batch.length && limits.remainingBudget < limits.batchSize };
}
