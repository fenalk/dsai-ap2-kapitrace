// SPEC-FDE 012 — report assembly (E2) and the `types` parameter (E3). Pure: no database, no provider.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { build_watchlist_report, parse_report_types, report_cache_key, report_cache_requests, type ReportSourceInput } from '../../src/backend/src/modules/watchlist/watchlist-report';
import type { CachedData } from '../../src/backend/src/modules/lookup/lookup.service';

const NOW = Date.parse('2026-11-30T12:00:00Z');
const HOUR = 3600000;
const STALE_MAX = 48 * HOUR;
const ALL = ['ip', 'domain', 'hash'] as const;
const sha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
let next = 0;
function item(itemType: string, itemValue: string, extra: Partial<ReportSourceInput> = {}): ReportSourceInput {
  next++;
  return { id: `id-${next}`, itemType, itemValue, createdAt: new Date(NOW - next * HOUR), lastCheckedAt: null, lastStatus: null, lastThreatScore: null, lastRiskLevel: null, ...extra };
}
function cached(type: 'ip' | 'domain' | 'hash', indicator: string, score: number, riskLevel: string, collectedAgo: number, ttl = 24 * HOUR, partial = false): CachedData {
  const cachedAt = new Date(NOW - collectedAgo).toISOString();
  return {
    scoreVersion: 'real-api-v1', indicator, type, threatScore: score, riskLevel,
    analysis: { score, confidencePercentage: 80 } as CachedData['analysis'],
    sources: [{ name: 'VIRUSTOTAL', status: 'ok', details: { malicious: 3 } }, { name: 'SHODAN', status: 'not_configured' }],
    factors: {}, partial, cachedAt, expiresAt: new Date(Date.parse(cachedAt) + ttl).toISOString()
  };
}
const cacheOf = (...entries: CachedData[]) => new Map(entries.map(entry => [`${entry.type}:${entry.indicator}`, entry]));

describe('parse_report_types (E3)', () => {
  it('absent or "all" means every type', () => {
    assert.deepEqual(parse_report_types(undefined), ['ip', 'domain', 'hash']);
    assert.deepEqual(parse_report_types('all'), ['ip', 'domain', 'hash']);
  });
  it('accepts a comma list in any order and case, returned in canonical order', () => {
    assert.deepEqual(parse_report_types('hash,IP'), ['ip', 'hash']);
    assert.deepEqual(parse_report_types(' domain '), ['domain']);
  });
  it('refuses empty, unknown, repeated or repeated-parameter values', () => {
    for (const raw of ['', ',', 'ip,', 'email', 'url', 'ip,ip', ['ip', 'hash'], 'ip,'.repeat(40)]) assert.equal(parse_report_types(raw), null, JSON.stringify(raw));
  });
});

describe('build_watchlist_report (E2, CA1–CA3)', () => {
  it('filters by type, leaves email out and counts it', () => {
    const items = [item('ip', '8.8.8.8'), item('email', 'a@example.com'), item('domain', 'example.com'), item('hash', sha256)];
    const report = build_watchlist_report(items, new Map(), ['ip', 'hash'], NOW, STALE_MAX);
    assert.deepEqual(report.items.map(entry => entry.type), ['ip', 'hash']);
    assert.equal(report.excludedEmail, 1);
    assert.equal(report.totalMatching, 2);
    assert.equal(report.truncated, false);
    assert.deepEqual(report.summary.byType, { ip: 1, domain: 0, hash: 1 });
  });

  it('keeps the given order and cuts at the limit', () => {
    const items = Array.from({ length: 5 }, (_, index) => item('domain', `site-${index}.example.com`));
    const report = build_watchlist_report(items, new Map(), ALL, NOW, STALE_MAX, 3);
    assert.deepEqual(report.items.map(entry => entry.indicator), ['site-0.example.com', 'site-1.example.com', 'site-2.example.com']);
    assert.equal(report.totalMatching, 5);
    assert.equal(report.truncated, true);
    assert.equal(report.limit, 3);
    assert.equal(report_cache_requests(items, ALL, 3).length, 3, 'cache is read only for the items in the report');
  });

  it('valid cache is assessed with confidence, sources without details, partial and dates', () => {
    const entry = item('domain', ' Example.COM. ');
    const [result] = build_watchlist_report([entry], cacheOf(cached('domain', 'example.com', 72, 'HIGH', HOUR, 5 * 60000 + HOUR, true)), ALL, NOW, STALE_MAX).items;
    assert.equal(result.reportStatus, 'assessed');
    assert.equal(result.origin, 'cache');
    assert.equal(result.indicator, ' Example.COM. ', 'the value is shown as stored');
    assert.equal(result.threatScore, 72);
    assert.equal(result.riskLevel, 'HIGH');
    assert.equal(result.confidencePercentage, 80);
    assert.deepEqual(result.sources, [{ name: 'VIRUSTOTAL', status: 'ok' }, { name: 'SHODAN', status: 'not_configured' }]);
    assert.equal(result.partial, true);
    assert.equal(result.stale, false);
    assert.equal(result.evaluatedAt, new Date(NOW - HOUR).toISOString());
  });

  it('expired cache within 48 h is stale; older cache is ignored', () => {
    const recent = item('ip', '8.8.8.8');
    const old = item('ip', '1.1.1.1');
    const report = build_watchlist_report([recent, old], cacheOf(cached('ip', '8.8.8.8', 10, 'LOW', 30 * HOUR), cached('ip', '1.1.1.1', 90, 'CRITICAL', 49 * HOUR)), ALL, NOW, STALE_MAX);
    assert.equal(report.items[0].reportStatus, 'stale');
    assert.equal(report.items[0].stale, true);
    assert.equal(report.items[0].threatScore, 10);
    assert.equal(report.items[1].reportStatus, 'no_data');
    assert.equal(report.items[1].threatScore, null);
  });

  it('D2 = A: without cache, the refresh result is shown as stale without confidence or sources', () => {
    const checkedAt = new Date(NOW - 60 * HOUR);
    const entry = item('hash', sha256, { lastCheckedAt: checkedAt, lastStatus: 'unavailable', lastThreatScore: 55, lastRiskLevel: 'SUSPICIOUS' });
    const [result] = build_watchlist_report([entry], new Map(), ALL, NOW, STALE_MAX).items;
    assert.equal(result.origin, 'refresh');
    assert.equal(result.reportStatus, 'stale');
    assert.equal(result.threatScore, 55);
    assert.equal(result.confidencePercentage, null);
    assert.equal(result.sources, null);
    assert.equal(result.evaluatedAt, checkedAt.toISOString());
    assert.deepEqual(result.lastRefresh, { checkedAt: checkedAt.toISOString(), status: 'unavailable' });
  });

  it('CA2: no result is no_data and a private IP is invalid; neither is a score 0 nor low risk', () => {
    const none = item('domain', 'nothing.example.com', { lastStatus: 'insufficient_data', lastCheckedAt: new Date(NOW - HOUR) });
    const privateIp = item('ip', '10.0.0.1');
    const report = build_watchlist_report([none, privateIp], new Map(), ALL, NOW, STALE_MAX);
    assert.deepEqual(report.items.map(entry => [entry.reportStatus, entry.threatScore, entry.riskLevel, entry.confidencePercentage]), [['no_data', null, null, null], ['invalid', null, null, null]]);
    assert.deepEqual(report.summary.byRisk, { LOW: 0, SUSPICIOUS: 0, HIGH: 0, CRITICAL: 0 });
    assert.equal(report.summary.noData, 1);
    assert.equal(report.summary.invalid, 1);
    assert.equal(report_cache_key(privateIp), null);
  });

  it('counts risk levels of assessed and stale items', () => {
    const a = item('ip', '8.8.8.8');
    const b = item('domain', 'example.com');
    const report = build_watchlist_report([a, b], cacheOf(cached('ip', '8.8.8.8', 10, 'LOW', HOUR), cached('domain', 'example.com', 90, 'CRITICAL', 30 * HOUR)), ALL, NOW, STALE_MAX);
    assert.deepEqual(report.summary.byRisk, { LOW: 1, SUSPICIOUS: 0, HIGH: 0, CRITICAL: 1 });
  });
});
