// SPEC-FDE 010: scheduled watchlist refresh through the real app, database and lookup; only provider HTTP is stubbed.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, loginTestUser, withBearer, prisma, type TestServer } from '../test-helper';
import { calls, responses, json, resetFixtures } from '../http-fixtures';
import { resetHttpState } from '../../src/backend/src/modules/intelligence/http';

const VT = 'www.virustotal.com';
const SECRET = 'test-only-'.repeat(4); // 40 characters, built at runtime: not a credential
const keys = ['ABUSEIPDB_API_KEY', 'VIRUSTOTAL_API_KEY', 'SHODAN_API_KEY', 'GREYNOISE_API_KEY', 'OTX_API_KEY', 'URLSCAN_API_KEY', 'IPINFO_TOKEN'];
const settings = [...keys, 'VIRUSTOTAL_MIN_INTERVAL_MS', 'LOOKUP_DEADLINE_MS', 'WATCHLIST_REFRESH_SECRET', 'WATCHLIST_REFRESH_BATCH_SIZE', 'WATCHLIST_REFRESH_DAILY_LIMIT', 'WATCHLIST_REFRESH_DEADLINE_MS', 'WATCHLIST_REFRESH_INTERVAL_SECONDS'];
const HOUR = 3600000;
const vtResult = (malicious: number) => json({ data: { attributes: { last_analysis_stats: { malicious, harmless: 10 - malicious, suspicious: 0, undetected: 0, timeout: 0 } } } });

describe('Scheduled watchlist refresh (SPEC-FDE 010)', () => {
  let server: TestServer;
  let userA = '';
  let userB = '';
  let sequence = 0;
  const domain = () => `refresh-${++sequence}.example.com`;
  const original = Object.fromEntries(settings.map(name => [name, process.env[name]]));
  const trigger = (secret: string | null = SECRET) => server.fetch('/api/internal/watchlist/refresh', { method: 'POST', headers: secret === null ? {} : { Authorization: `Bearer ${secret}` } });
  const run = async () => { const res = await trigger(); assert.equal(res.status, 200); return res.json(); };
  const add = (userId: string, itemType: string, itemValue: string, extra: Record<string, unknown> = {}) => prisma.watchlist.create({ data: { userId, itemType, itemValue, ...extra } });
  const item = (id: string) => prisma.watchlist.findUniqueOrThrow({ where: { id } });

  before(async () => {
    server = await startTestServer();
    const a = await prisma.user.create({ data: { email: `refresh-a-${Date.now()}@example.com`, password: 'test-only-placeholder-hash' } });
    const b = await prisma.user.create({ data: { email: `refresh-b-${Date.now()}@example.com`, password: 'test-only-placeholder-hash' } });
    userA = a.id; userB = b.id;
  });
  after(async () => {
    for (const [name, value] of Object.entries(original)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    await server.close();
  });
  beforeEach(async () => {
    resetFixtures(); resetHttpState();
    await prisma.watchlist.deleteMany();
    await prisma.domainCache.deleteMany();
    await prisma.jobLease.deleteMany();
    for (const key of keys) delete process.env[key];
    process.env.VIRUSTOTAL_API_KEY = 'test-only-key';
    process.env.VIRUSTOTAL_MIN_INTERVAL_MS = '0';
    process.env.LOOKUP_DEADLINE_MS = '10000';
    process.env.WATCHLIST_REFRESH_SECRET = SECRET;
    process.env.WATCHLIST_REFRESH_BATCH_SIZE = '2';
    process.env.WATCHLIST_REFRESH_DAILY_LIMIT = '100';
    process.env.WATCHLIST_REFRESH_DEADLINE_MS = '27000';
    delete process.env.WATCHLIST_REFRESH_INTERVAL_SECONDS;
  });

  it('CA3: route is absent without the secret and rejects a missing or wrong token', async () => {
    delete process.env.WATCHLIST_REFRESH_SECRET;
    assert.equal((await trigger()).status, 404);
    process.env.WATCHLIST_REFRESH_SECRET = SECRET;
    const anonymous = await trigger(null);
    assert.equal(anonymous.status, 401);
    assert.deepEqual(await anonymous.json(), { error: 'Unauthorized' });
    assert.equal((await trigger(`${SECRET}x`)).status, 401);
    assert.equal((await server.fetch('/api/internal/watchlist/refresh', { method: 'POST', headers: { Authorization: SECRET } })).status, 401);
    assert.equal(calls.length, 0);
  });

  it('CA3/CA4: one lookup per distinct indicator for every user, spaced by the provider interval, counts only', async () => {
    process.env.VIRUSTOTAL_MIN_INTERVAL_MS = '400';
    const first = domain(); const second = domain();
    const sent: number[] = [];
    responses.set(VT, () => { sent.push(Date.now()); return vtResult(8); });
    const a1 = await add(userA, 'domain', first);
    const b1 = await add(userB, 'domain', first.toUpperCase());
    const a2 = await add(userA, 'domain', second);
    const summary = await run();
    assert.deepEqual(summary, { checked: 2, unsupported: 0, invalid: 0, skipped: 0, remainingBudget: 98, stoppedBy: 'done' });
    assert.equal(calls.length, 2, 'one provider call per distinct indicator');
    assert.ok(sent[1] - sent[0] >= 390, 'second lookup waits for VIRUSTOTAL_MIN_INTERVAL_MS');
    for (const id of [a1.id, b1.id, a2.id]) {
      const row = await item(id);
      assert.equal(row.lastStatus, 'assessed');
      assert.equal(typeof row.lastThreatScore, 'number');
      assert.equal(typeof row.lastRiskLevel, 'string');
      assert.ok(row.lastCheckedAt);
    }
    // Nothing is due again until the interval passes.
    assert.deepEqual(await run(), { checked: 0, unsupported: 0, invalid: 0, skipped: 0, remainingBudget: 98, stoppedBy: 'done' });
    assert.equal(calls.length, 2);
  });

  it('CA7: the daily budget counts two spellings of one indicator once', async () => {
    await add(userA, 'ip', '2001:4860:4860:0:0:0:0:8888');
    await add(userB, 'ip', '2001:4860:4860::8888');
    const name = domain();
    await add(userA, 'domain', name);
    await add(userB, 'domain', `${name}.`);
    assert.deepEqual(await run(), { checked: 2, unsupported: 0, invalid: 0, skipped: 0, remainingBudget: 98, stoppedBy: 'done' });
    assert.equal(calls.length, 2);
    // Recomputed from the database: still two indicators, not four rows.
    assert.equal((await run()).remainingBudget, 98);
  });

  it('CA2: email and private IP are marked without a provider call or budget', async () => {
    const email = await add(userA, 'email', 'someone@example.com');
    const privateIp = await add(userA, 'ip', '10.0.0.1');
    const summary = await run();
    assert.deepEqual(summary, { checked: 0, unsupported: 1, invalid: 1, skipped: 0, remainingBudget: 100, stoppedBy: 'done' });
    assert.equal(calls.length, 0);
    assert.equal((await item(email.id)).lastStatus, 'unsupported');
    assert.equal((await item(privateIp.id)).lastStatus, 'invalid');
    assert.equal((await item(privateIp.id)).lastThreatScore, null);
    // Already marked: not rewritten.
    assert.equal((await run()).unsupported, 0);
  });

  it('CA5: stale cache, unavailable sources and insufficient data', async () => {
    const staleDomain = domain();
    const staleItem = await add(userA, 'domain', staleDomain);
    await run();
    const assessed = await item(staleItem.id);
    // Age the cache past its TTL (inside the 48 h stale window) and the item past the refresh interval.
    const row = await prisma.domainCache.findUniqueOrThrow({ where: { domain: staleDomain } });
    const data = JSON.parse(row.data);
    data.cachedAt = new Date(Date.now() - 25 * HOUR).toISOString();
    data.expiresAt = new Date(Date.now() - HOUR).toISOString();
    await prisma.domainCache.update({ where: { domain: staleDomain }, data: { data: JSON.stringify(data) } });
    await prisma.watchlist.update({ where: { id: staleItem.id }, data: { lastCheckedAt: new Date(Date.now() - 25 * HOUR) } });
    responses.set(VT, () => json({ error: 'down' }, 500));
    assert.equal((await run()).checked, 1);
    const stale = await item(staleItem.id);
    assert.equal(stale.lastStatus, 'stale');
    assert.equal(stale.lastThreatScore, assessed.lastThreatScore);

    const unavailable = await add(userA, 'domain', domain(), { lastCheckedAt: new Date(Date.now() - 25 * HOUR), lastStatus: 'assessed', lastThreatScore: 42, lastRiskLevel: 'SUSPICIOUS' });
    assert.equal((await run()).checked, 1);
    const kept = await item(unavailable.id);
    assert.equal(kept.lastStatus, 'unavailable');
    assert.equal(kept.lastThreatScore, 42, 'last valid evidence is preserved');
    assert.equal(kept.lastRiskLevel, 'SUSPICIOUS');
    assert.ok(kept.lastCheckedAt!.getTime() > Date.now() - HOUR);

    responses.set(VT, () => json({ error: 'not found' }, 404));
    const unknown = await add(userA, 'domain', domain());
    assert.equal((await run()).checked, 1);
    const insufficient = await item(unknown.id);
    assert.equal(insufficient.lastStatus, 'insufficient_data');
    assert.equal(insufficient.lastThreatScore, null, 'no metric is never stored as 0');
  });

  it('CA6: a held lease skips the run; an expired lease is taken over', async () => {
    const pending = await add(userA, 'domain', domain());
    responses.set(VT, async () => { await new Promise(resolve => setTimeout(resolve, 300)); return vtResult(1); });
    const [one, two] = await Promise.all([run(), run()]);
    const results = [one.stoppedBy, two.stoppedBy].sort();
    assert.deepEqual(results, ['done', 'running']);
    assert.equal(calls.length, 1);
    assert.equal((await item(pending.id)).lastStatus, 'assessed');

    const other = await add(userA, 'domain', domain());
    await prisma.jobLease.update({ where: { name: 'watchlist-refresh' }, data: { ownerId: 'other-instance', leaseUntil: new Date(Date.now() + 60000) } });
    assert.equal((await run()).stoppedBy, 'running');
    assert.equal((await item(other.id)).lastStatus, null);
    await prisma.jobLease.update({ where: { name: 'watchlist-refresh' }, data: { leaseUntil: new Date(Date.now() - 1000) } });
    assert.equal((await run()).checked, 1);
    assert.equal((await item(other.id)).lastStatus, 'assessed');
  });

  it('CA7: daily budget, deadline and provider rate limit stop the batch', async () => {
    process.env.WATCHLIST_REFRESH_DAILY_LIMIT = '1';
    await add(userA, 'domain', domain());
    await add(userA, 'domain', domain());
    assert.deepEqual(await run(), { checked: 1, unsupported: 0, invalid: 0, skipped: 0, remainingBudget: 0, stoppedBy: 'budget' });
    assert.deepEqual(await run(), { checked: 0, unsupported: 0, invalid: 0, skipped: 0, remainingBudget: 0, stoppedBy: 'budget' });
    assert.equal(calls.length, 1);

    process.env.WATCHLIST_REFRESH_DAILY_LIMIT = '100';
    process.env.WATCHLIST_REFRESH_DEADLINE_MS = '5000'; // below LOOKUP_DEADLINE_MS: no lookup fits
    assert.equal((await run()).stoppedBy, 'deadline');
    assert.equal(calls.length, 1);

    process.env.WATCHLIST_REFRESH_DEADLINE_MS = '27000';
    await add(userA, 'domain', domain());
    responses.set(VT, () => json({ error: 'quota' }, 429, { 'Retry-After': '30' }));
    const limited = await run();
    assert.equal(limited.stoppedBy, 'rate_limited');
    assert.equal(limited.checked, 1);
    assert.equal(calls.length, 2, 'stops after the first rate-limited indicator');
  });

  it('E7: GET /api/watchlist returns the refresh fields', async () => {
    const token = await loginTestUser(server);
    const fetchAs = withBearer(server, token);
    const created = await (await fetchAs('/api/watchlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemType: 'domain', itemValue: domain() }) })).json();
    let [listed] = await (await fetchAs('/api/watchlist')).json();
    assert.equal(listed.id, created.id);
    assert.equal(listed.lastCheckedAt, null);
    assert.equal(listed.lastStatus, null);
    await run();
    [listed] = await (await fetchAs('/api/watchlist')).json();
    assert.equal(listed.lastStatus, 'assessed');
    assert.equal(typeof listed.lastThreatScore, 'number');
    assert.ok(Date.parse(listed.lastCheckedAt) > 0);
  });
});
