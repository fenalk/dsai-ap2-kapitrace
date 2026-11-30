// SPEC-FDE 012: watchlist report through the real app and database; any provider call would be recorded by the fixtures.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, loginTestUser, withBearer, prisma, type TestServer } from '../test-helper';
import { calls, resetFixtures } from '../http-fixtures';
import { CACHE_READ_MAX_INDICATORS, readCachedAssessments } from '../../src/backend/src/modules/lookup/lookup.service';

const HOUR = 3600000;
const sha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const keys = ['ABUSEIPDB_API_KEY', 'VIRUSTOTAL_API_KEY'];

function cacheJson(type: string, indicator: string, score: number, riskLevel: string, collectedAgo: number, ttl = 24 * HOUR, version = 'real-api-v1'): string {
  const cachedAt = new Date(Date.now() - collectedAgo).toISOString();
  return JSON.stringify({
    scoreVersion: version, indicator, type, threatScore: score, riskLevel,
    analysis: { score, riskLevel, confidencePercentage: 100 },
    sources: [{ name: 'VIRUSTOTAL', status: 'ok', details: { malicious: 1 } }],
    factors: {}, partial: false, cachedAt, expiresAt: new Date(Date.parse(cachedAt) + ttl).toISOString()
  });
}

describe('Watchlist report (SPEC-FDE 012)', () => {
  let server: TestServer;
  let tokenA = '';
  let tokenB = '';
  let report: (query?: string, token?: string) => Promise<Response>;
  const original = Object.fromEntries(keys.map(name => [name, process.env[name]]));
  const add = (token: string, itemType: string, itemValue: string) => withBearer(server, token)('/api/watchlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemType, itemValue }) });

  before(async () => {
    server = await startTestServer();
    tokenA = await loginTestUser(server);
    tokenB = await loginTestUser(server);
    report = (query = '', token = tokenA) => withBearer(server, token)(`/api/watchlist/report${query}`);
  });
  after(async () => {
    for (const [name, value] of Object.entries(original)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    await server.close();
  });
  beforeEach(async () => {
    resetFixtures();
    await prisma.watchlist.deleteMany();
    await prisma.ipCache.deleteMany();
    await prisma.domainCache.deleteMany();
    await prisma.hashCache.deleteMany();
    // Keys configured: a lookup would call providers, so zero calls proves the report never collects.
    for (const key of keys) process.env[key] = 'test-only-key';
  });

  it('CA5: requires a token and validates types before reading anything', async () => {
    const anonymous = await server.fetch('/api/watchlist/report');
    assert.equal(anonymous.status, 401);
    for (const query of ['?types=', '?types=email', '?types=ip,ip', '?types=ip&types=hash']) {
      const res = await report(query);
      assert.equal(res.status, 400, query);
      assert.equal((await res.json()).error, 'Validation Error');
    }
  });

  it('CA2/CA4/CA6: cache, stale, refresh fallback, no data, invalid; header from the database; no provider call', async () => {
    await add(tokenA, 'ip', '8.8.8.8');
    await add(tokenA, 'domain', 'Example.COM');
    await add(tokenA, 'domain', 'old.example.com');
    await add(tokenA, 'hash', sha256);
    await add(tokenA, 'ip', '10.0.0.1');
    await add(tokenA, 'email', 'someone@example.com');
    await add(tokenB, 'ip', '1.1.1.1');
    await prisma.ipCache.create({ data: { ip: '8.8.8.8', threatScore: 12, data: cacheJson('ip', '8.8.8.8', 12, 'LOW', HOUR) } });
    await prisma.domainCache.create({ data: { domain: 'example.com', threatScore: 70, data: cacheJson('domain', 'example.com', 70, 'HIGH', 30 * HOUR) } });
    // Too old for the 48 h window and from an old score version: both ignored.
    await prisma.domainCache.create({ data: { domain: 'old.example.com', threatScore: 90, data: cacheJson('domain', 'old.example.com', 90, 'CRITICAL', 50 * HOUR) } });
    await prisma.hashCache.create({ data: { hash: sha256, threatScore: 99, data: cacheJson('hash', sha256, 99, 'CRITICAL', HOUR, 24 * HOUR, 'old-version') } });
    await prisma.watchlist.updateMany({ where: { itemValue: 'old.example.com' }, data: { lastCheckedAt: new Date(Date.now() - 50 * HOUR), lastStatus: 'unavailable', lastThreatScore: 40, lastRiskLevel: 'SUSPICIOUS' } });
    const before = JSON.stringify(await prisma.watchlist.findMany({ orderBy: { id: 'asc' } })) + JSON.stringify(await prisma.domainCache.findMany({ orderBy: { domain: 'asc' } }));

    const res = await report();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    const email = JSON.parse(Buffer.from(tokenA.split('.')[1], 'base64url').toString()).email;
    assert.equal(body.user.email, email);
    assert.ok(Math.abs(Date.parse(body.generatedAt) - Date.now()) < 60000);
    assert.deepEqual(body.filters, { types: ['ip', 'domain', 'hash'] });
    assert.equal(body.limit, 200);
    assert.equal(body.excludedEmail, 1);
    assert.equal(body.totalMatching, 5);
    assert.equal(body.truncated, false);
    const byValue = Object.fromEntries(body.items.map((entry: { indicator: string }) => [entry.indicator, entry]));
    assert.equal(byValue['1.1.1.1'], undefined, 'never another user\'s item');
    assert.equal(byValue['8.8.8.8'].reportStatus, 'assessed');
    assert.deepEqual(byValue['8.8.8.8'].sources, [{ name: 'VIRUSTOTAL', status: 'ok' }]);
    assert.equal(byValue['Example.COM'].reportStatus, 'stale');
    assert.equal(byValue['Example.COM'].threatScore, 70);
    assert.equal(byValue['old.example.com'].origin, 'refresh');
    assert.equal(byValue['old.example.com'].threatScore, 40);
    assert.equal(byValue[sha256].reportStatus, 'no_data');
    assert.equal(byValue[sha256].threatScore, null);
    assert.equal(byValue['10.0.0.1'].reportStatus, 'invalid');
    assert.deepEqual(body.summary, { byType: { ip: 2, domain: 2, hash: 1 }, byRisk: { LOW: 1, SUSPICIOUS: 1, HIGH: 1, CRITICAL: 0 }, noData: 1, invalid: 1 });

    assert.equal(calls.length, 0, 'the report never calls a provider');
    const after = JSON.stringify(await prisma.watchlist.findMany({ orderBy: { id: 'asc' } })) + JSON.stringify(await prisma.domainCache.findMany({ orderBy: { domain: 'asc' } }));
    assert.equal(after, before, 'the report changes neither the cache nor the watchlist');
  });

  it('filters by type and reports an empty list without failing', async () => {
    await add(tokenA, 'ip', '8.8.8.8');
    await add(tokenA, 'hash', sha256);
    const body = await (await report('?types=hash')).json();
    assert.deepEqual(body.filters, { types: ['hash'] });
    assert.deepEqual(body.items.map((entry: { type: string }) => entry.type), ['hash']);
    const empty = await (await report('', tokenB)).json();
    assert.deepEqual(empty.items, []);
    assert.equal(empty.totalMatching, 0);
  });

  it('E1: the batch cache read refuses an oversized list before querying and accepts a report-sized one', async () => {
    const many = (count: number) => Array.from({ length: count }, (_, index) => ({ type: 'domain' as const, indicator: `item-${index}.example.com` }));
    await assert.rejects(readCachedAssessments(many(CACHE_READ_MAX_INDICATORS + 1)), RangeError);
    await prisma.domainCache.create({ data: { domain: 'item-7.example.com', threatScore: 10, data: cacheJson('domain', 'item-7.example.com', 10, 'LOW', HOUR) } });
    const found = await readCachedAssessments(many(200));
    assert.deepEqual([...found.keys()], ['domain:item-7.example.com']);
  });
});
