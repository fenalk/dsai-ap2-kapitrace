// Pure rules of the lookup history (SPEC-FDE 014): what goes into AuditLog.details and how it is read back. No I/O.
import type { IndicatorType } from '../intelligence/intelligence.service';

export const HISTORY_ACTION = 'lookup';
export const HISTORY_DEFAULT_LIMIT = 50;
export const HISTORY_MAX_LIMIT = 100;

export type HistoryResult = 'assessed' | 'stale' | 'insufficient_data' | 'unavailable';
export interface HistoryDetails {
  type: IndicatorType;
  indicator: string;
  result: HistoryResult;
  source: 'api' | 'cache' | null;
  threatScore: number | null;
  riskLevel: string | null;
}

const TYPES = ['ip', 'domain', 'hash'];
const RESULTS = ['assessed', 'stale', 'insufficient_data', 'unavailable'];
const score = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;

/** Details of a lookup that reached a result; only the fields of SPEC-FDE 014 E1 (no sources, client IP or errors). */
export function build_history_details(input: { type: IndicatorType; indicator: string; result: HistoryResult; source?: 'api' | 'cache' | null; threatScore?: number | null; riskLevel?: string | null }): HistoryDetails {
  const threatScore = input.result === 'unavailable' ? null : score(input.threatScore);
  return {
    type: input.type,
    indicator: input.indicator,
    result: input.result,
    source: input.result === 'unavailable' ? null : input.source ?? null,
    threatScore,
    riskLevel: threatScore === null ? null : typeof input.riskLevel === 'string' ? input.riskLevel : null,
  };
}

/** Reads a stored details string back; null for anything that is not a valid history entry (the row is skipped). */
export function parse_history_details(raw: string | null): HistoryDetails | null {
  if (!raw) return null;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const value = data as Record<string, unknown>;
  if (!TYPES.includes(String(value.type)) || typeof value.indicator !== 'string' || !value.indicator || !RESULTS.includes(String(value.result))) return null;
  const source = value.source === 'api' || value.source === 'cache' ? value.source : null;
  const threatScore = score(value.threatScore);
  return { type: value.type as IndicatorType, indicator: value.indicator, result: value.result as HistoryResult, source, threatScore, riskLevel: threatScore === null ? null : typeof value.riskLevel === 'string' ? value.riskLevel : null };
}

/** `?limit=`: absent = default; otherwise an integer from 1 to HISTORY_MAX_LIMIT. Null when invalid. */
export function parse_history_limit(raw: unknown): number | null {
  if (raw === undefined) return HISTORY_DEFAULT_LIMIT;
  if (typeof raw !== 'string' || !/^\d{1,3}$/.test(raw)) return null;
  const value = Number(raw);
  return value >= 1 && value <= HISTORY_MAX_LIMIT ? value : null;
}
