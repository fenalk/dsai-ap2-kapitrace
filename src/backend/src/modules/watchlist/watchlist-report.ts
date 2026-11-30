// Pure assembly of the watchlist report (SPEC-FDE 012, E2): no I/O, no clock, no provider call.
import type { IndicatorType } from '../intelligence/intelligence.service';
import type { CachedData } from '../lookup/lookup.service';
import { refresh_indicator } from './watchlist-refresh';

export const WATCHLIST_REPORT_MAX_ITEMS = 200;
export const REPORT_TYPES: readonly IndicatorType[] = ['ip', 'domain', 'hash'];
export const RISK_LEVELS = ['LOW', 'SUSPICIOUS', 'HIGH', 'CRITICAL'] as const;
type RiskLevel = typeof RISK_LEVELS[number];

export type ReportStatus = 'assessed' | 'stale' | 'no_data' | 'invalid';
export interface ReportSourceInput {
  id: string;
  itemType: string;
  itemValue: string;
  createdAt: Date;
  lastCheckedAt: Date | null;
  lastStatus: string | null;
  lastThreatScore: number | null;
  lastRiskLevel: string | null;
}
export interface ReportItem {
  id: string;
  indicator: string;
  type: IndicatorType;
  addedAt: string;
  reportStatus: ReportStatus;
  origin: 'cache' | 'refresh' | null;
  threatScore: number | null;
  riskLevel: string | null;
  confidencePercentage: number | null;
  sources: { name: string; status: string }[] | null;
  partial: boolean;
  stale: boolean;
  evaluatedAt: string | null;
  expiresAt: string | null;
  lastRefresh: { checkedAt: string | null; status: string | null };
}
export interface ReportBody {
  limit: number;
  totalMatching: number;
  truncated: boolean;
  excludedEmail: number;
  summary: { byType: Record<IndicatorType, number>; byRisk: Record<RiskLevel, number>; noData: number; invalid: number };
  items: ReportItem[];
}

/**
 * Parses the `types` query parameter: absent or "all" = every type; otherwise a comma list of distinct known types.
 * Returns null for anything else (empty, unknown, repeated, or the parameter given more than once).
 */
export function parse_report_types(raw: unknown): IndicatorType[] | null {
  if (raw === undefined || raw === 'all') return [...REPORT_TYPES];
  if (typeof raw !== 'string' || raw.length > 64) return null;
  const parts = raw.split(',').map(part => part.trim().toLowerCase());
  if (parts.some(part => !(REPORT_TYPES as readonly string[]).includes(part)) || new Set(parts).size !== parts.length) return null;
  return REPORT_TYPES.filter(type => parts.includes(type));
}

/** Cache key of an item (same normalization as the lookup), or null when the value cannot be looked up. */
export function report_cache_key(item: Pick<ReportSourceInput, 'itemType' | 'itemValue'>): string | null {
  const indicator = refresh_indicator(item.itemType, item.itemValue);
  return indicator === null ? null : `${item.itemType}:${indicator}`;
}

const finiteScore = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;

function reportItem(item: ReportSourceInput & { itemType: IndicatorType }, cache: ReadonlyMap<string, CachedData>, now: number, staleMaxAgeMs: number): ReportItem {
  const base = {
    id: item.id, indicator: item.itemValue, type: item.itemType, addedAt: item.createdAt.toISOString(),
    lastRefresh: { checkedAt: item.lastCheckedAt ? item.lastCheckedAt.toISOString() : null, status: item.lastStatus }
  };
  const empty = { origin: null, threatScore: null, riskLevel: null, confidencePercentage: null, sources: null, partial: false, stale: false, evaluatedAt: null, expiresAt: null };
  const key = report_cache_key(item);
  if (key === null) return { ...base, ...empty, reportStatus: 'invalid' };
  const cached = cache.get(key);
  const collectedAt = cached ? Date.parse(cached.cachedAt) : NaN;
  if (cached && now - collectedAt <= staleMaxAgeMs) {
    const stale = Date.parse(cached.expiresAt) <= now;
    return {
      ...base, origin: 'cache', reportStatus: stale ? 'stale' : 'assessed',
      threatScore: cached.threatScore, riskLevel: cached.riskLevel,
      confidencePercentage: finiteScore(cached.analysis.confidencePercentage) ? cached.analysis.confidencePercentage : null,
      sources: cached.sources.map(source => ({ name: source.name, status: source.status })),
      partial: Boolean(cached.partial), stale, evaluatedAt: cached.cachedAt, expiresAt: cached.expiresAt
    };
  }
  // D2 = A: without an accepted cache, the scheduled refresh result is shown as out of date.
  if (finiteScore(item.lastThreatScore) && item.lastRiskLevel && item.lastCheckedAt) {
    return {
      ...base, ...empty, origin: 'refresh', reportStatus: 'stale', stale: true,
      threatScore: item.lastThreatScore, riskLevel: item.lastRiskLevel, evaluatedAt: item.lastCheckedAt.toISOString()
    };
  }
  return { ...base, ...empty, reportStatus: 'no_data' };
}

const isReportType = (type: string): type is IndicatorType => (REPORT_TYPES as readonly string[]).includes(type);

/**
 * Builds the report of one user's items. `items` must already be ordered as the screen (newest first);
 * `cache` maps report_cache_key → validated cache entry. Email items are left out and only counted.
 */
export function build_watchlist_report(items: readonly ReportSourceInput[], cache: ReadonlyMap<string, CachedData>, types: readonly IndicatorType[], now: number, staleMaxAgeMs: number, limit = WATCHLIST_REPORT_MAX_ITEMS): ReportBody {
  const excludedEmail = items.filter(item => item.itemType === 'email').length;
  const matching = items.filter((item): item is ReportSourceInput & { itemType: IndicatorType } => isReportType(item.itemType) && types.includes(item.itemType));
  const reportItems = matching.slice(0, limit).map(item => reportItem(item, cache, now, staleMaxAgeMs));
  const summary: ReportBody['summary'] = { byType: { ip: 0, domain: 0, hash: 0 }, byRisk: { LOW: 0, SUSPICIOUS: 0, HIGH: 0, CRITICAL: 0 }, noData: 0, invalid: 0 };
  for (const item of reportItems) {
    summary.byType[item.type]++;
    if (item.reportStatus === 'invalid') summary.invalid++;
    else if (item.reportStatus === 'no_data') summary.noData++;
    else if ((RISK_LEVELS as readonly string[]).includes(item.riskLevel ?? '')) summary.byRisk[item.riskLevel as RiskLevel]++;
  }
  return { limit, totalMatching: matching.length, truncated: matching.length > limit, excludedEmail, summary, items: reportItems };
}

/** Item ids and normalized indicators whose cache must be read for a report. */
export function report_cache_requests(items: readonly ReportSourceInput[], types: readonly IndicatorType[], limit = WATCHLIST_REPORT_MAX_ITEMS): { type: IndicatorType; indicator: string }[] {
  const requests: { type: IndicatorType; indicator: string }[] = [];
  for (const item of items.filter(entry => isReportType(entry.itemType) && types.includes(entry.itemType)).slice(0, limit)) {
    const indicator = refresh_indicator(item.itemType, item.itemValue);
    if (indicator !== null) requests.push({ type: item.itemType as IndicatorType, indicator });
  }
  return requests;
}
