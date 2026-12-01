// Lookup orchestration shared by the HTTP route and the watchlist refresh job (SPEC-FDE 010, E1).
import prisma from '../../shared/prisma';
import { collectIntelligence, IndicatorType, SourceResult } from '../intelligence/intelligence.service';
import { ThreatScoreResult } from '../threat-analyzer/threat-score.service';
import { cacheTtlSeconds, partialCacheTtlSeconds, staleMaxAgeSeconds } from '../../shared/config';
import { errorLabel, logEvent } from '../../shared/event-log';
import { recordProviderHealth } from '../monitoring/provider-health';

const VERSION = 'real-api-v1';
export interface CachedData {
  scoreVersion: string;
  indicator: string;
  type: IndicatorType;
  threatScore: number;
  riskLevel: string;
  analysis: ThreatScoreResult;
  sources: SourceResult[];
  factors: unknown;
  partial: boolean;
  cachedAt: string;
  expiresAt: string;
}
interface CacheRow { data: string; updatedAt: Date }
export interface LookupResponse {
  source: 'api' | 'cache';
  indicator: string;
  type: IndicatorType;
  threatScore: number | null;
  riskLevel: string | null;
  analysis: ThreatScoreResult | null;
  data: unknown;
  sources: SourceResult[];
  cachedAt: string;
  expiresAt: string;
  stale: boolean;
  partial: boolean;
  assessmentStatus: string;
  scoreVersion: string;
}
const pending = new Map<string, Promise<LookupResponse>>();
export class LookupUnavailable extends Error {
  constructor(public sources: SourceResult[]) { super('Threat intelligence currently unavailable'); }
}
async function readCache(type: IndicatorType, indicator: string): Promise<CacheRow | null> {
  if (type === 'ip') return prisma.ipCache.findUnique({ where: { ip: indicator } });
  if (type === 'domain') return prisma.domainCache.findUnique({ where: { domain: indicator } });
  return prisma.hashCache.findUnique({ where: { hash: indicator } });
}
function parseCache(row: CacheRow | null, type: IndicatorType, indicator: string): CachedData | null {
  if (!row) return null;
  try {
    const data = JSON.parse(row.data) as CachedData;
    if (data.scoreVersion !== VERSION || data.type !== type || data.indicator !== indicator || !Number.isFinite(data.threatScore) || data.threatScore < 0 || data.threatScore > 100 || !data.analysis || data.analysis.score !== data.threatScore || !Array.isArray(data.sources)) return null;
    const collected = Date.parse(data.cachedAt);
    const expires = Date.parse(data.expiresAt);
    if (!Number.isFinite(collected) || !Number.isFinite(expires) || collected > Date.now() || expires <= collected || expires - collected > cacheTtlSeconds() * 1000) return null;
    return data;
  } catch { return null; }
}
type CacheKeyRow = CacheRow & { key: string };
async function readCacheBatch(type: IndicatorType, indicators: string[]): Promise<CacheKeyRow[]> {
  if (type === 'ip') return (await prisma.ipCache.findMany({ where: { ip: { in: indicators } } })).map(row => ({ ...row, key: row.ip }));
  if (type === 'domain') return (await prisma.domainCache.findMany({ where: { domain: { in: indicators } } })).map(row => ({ ...row, key: row.domain }));
  return (await prisma.hashCache.findMany({ where: { hash: { in: indicators } } })).map(row => ({ ...row, key: row.hash }));
}
export const CACHE_READ_MAX_INDICATORS = 500;
/**
 * Validated cache entries of many normalized indicators, without any collection (SPEC-FDE 012, E1): one query per
 * type, never one per item, and at most CACHE_READ_MAX_INDICATORS entries (RangeError above that).
 * Freshness (valid, stale within 48 h or too old) is decided by the caller.
 */
export async function readCachedAssessments(indicators: readonly { type: IndicatorType; indicator: string }[]): Promise<Map<string, CachedData>> {
  // Defensive contract: callers cut their lists first (the report stops at 200); a larger list never reaches the database.
  if (indicators.length > CACHE_READ_MAX_INDICATORS) throw new RangeError('Too many indicators for one cache read');
  const result = new Map<string, CachedData>();
  for (const type of ['ip', 'domain', 'hash'] as const) {
    const values = [...new Set(indicators.filter(entry => entry.type === type).map(entry => entry.indicator))];
    if (values.length === 0) continue;
    for (const row of await readCacheBatch(type, values)) {
      const data = parseCache(row, type, row.key);
      if (data) result.set(`${type}:${row.key}`, data);
    }
  }
  return result;
}
function cachedResponse(data: CachedData, stale = false, failureSources?: SourceResult[]): LookupResponse {
  return { source: 'cache', indicator: data.indicator, type: data.type, threatScore: data.threatScore, riskLevel: data.riskLevel, analysis: data.analysis, data, sources: failureSources ?? data.sources, cachedAt: data.cachedAt, expiresAt: data.expiresAt, stale, partial: stale || data.partial, assessmentStatus: stale ? 'stale' : 'assessed', scoreVersion: VERSION };
}
async function performLookup(type: IndicatorType, indicator: string): Promise<LookupResponse> {
  const cached = parseCache(await readCache(type, indicator), type, indicator);
  if (cached && Date.parse(cached.expiresAt) > Date.now()) return cachedResponse(cached);
  const intelligence = await collectIntelligence(type, indicator);
  // Every real collection (route or watchlist job) updates provider health; a failed write never changes the answer (SPEC-FDE 011, E1).
  try { await recordProviderHealth(intelligence.sources); }
  catch (error) { logEvent('provider_health', { result: 'error', error: errorLabel(error) }, 'error'); }
  if (!intelligence.analysis) {
    if (cached && Date.now() - Date.parse(cached.cachedAt) <= staleMaxAgeSeconds() * 1000) return cachedResponse(cached, true, intelligence.sources);
    if (!intelligence.successful) throw new LookupUnavailable(intelligence.sources);
  }
  const now = new Date().toISOString();
  const ttl = intelligence.partial ? partialCacheTtlSeconds() : cacheTtlSeconds();
  const data = { scoreVersion: VERSION, indicator, type, threatScore: intelligence.analysis?.score ?? null, riskLevel: intelligence.analysis?.riskLevel ?? null, analysis: intelligence.analysis, sources: intelligence.sources, factors: intelligence.factors, partial: intelligence.partial, cachedAt: now, expiresAt: new Date(Date.parse(now) + ttl * 1000).toISOString() };
  // Unknown reputation is never persisted as a numeric clean score.
  if (data.threatScore !== null) {
    const value = { threatScore: data.threatScore, data: JSON.stringify(data) };
    if (type === 'ip') await prisma.ipCache.upsert({ where: { ip: indicator }, update: value, create: { ip: indicator, ...value } });
    else if (type === 'domain') await prisma.domainCache.upsert({ where: { domain: indicator }, update: value, create: { domain: indicator, ...value } });
    else await prisma.hashCache.upsert({ where: { hash: indicator }, update: value, create: { hash: indicator, ...value } });
  }
  return { source: 'api', ...data, data, stale: false, assessmentStatus: intelligence.analysis ? 'assessed' : 'insufficient_data' };
}
export class LookupCapacityExceeded extends Error {
  constructor() { super('Lookup capacity exceeded'); }
}
/**
 * Cache, collection and stale fallback behind a per-process single-flight: concurrent lookups of the same
 * normalized indicator share one collection. Throws LookupUnavailable (no evidence, no cache) or LookupCapacityExceeded.
 */
export function lookup(type: IndicatorType, indicator: string): Promise<LookupResponse> {
  const key = `${type}:${indicator}`;
  let request = pending.get(key);
  if (!request) {
    if (pending.size >= 128) return Promise.reject(new LookupCapacityExceeded());
    request = performLookup(type, indicator).finally(() => pending.delete(key));
    pending.set(key, request);
  }
  return request;
}
