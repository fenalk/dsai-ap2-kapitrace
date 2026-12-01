// SPEC/SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md — /health, provider health, logs and cache cleanup.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, loginTestUser, withBearer, prisma, type TestServer } from '../test-helper';
import { responses, json, resetFixtures } from '../http-fixtures';
import { resetHttpState } from '../../src/backend/src/modules/intelligence/http';

const keys = ['ABUSEIPDB_API_KEY', 'VIRUSTOTAL_API_KEY', 'SHODAN_API_KEY', 'GREYNOISE_API_KEY', 'OTX_API_KEY', 'URLSCAN_API_KEY', 'IPINFO_TOKEN'];
const SECRET = 'cron-test-only-secret-0123456789abcdef';
let sequence = 0;
const domain = () => `monitoring-${++sequence}.example.com`;
const failing = () => json({ error: 'internal' }, 500);

/** Collects console output while `run` executes. */
async function captureLogs<T>(run: () => Promise<T>): Promise<{ result: T; lines: string[] }> {
  const lines: string[] = [];
  const { log, error } = console;
  console.log = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  console.error = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  try { return { result: await run(), lines }; }
  finally { console.log = log; console.error = error; }
}

describe('Monitoring and cache cleanup (SPEC-FDE 011)', () => {
  let server: TestServer;
  let lookup: TestServer['fetch'];
  let token: string;
  const settings = [...keys, 'CRON_SECRET', 'ABUSEIPDB_MIN_INTERVAL_MS', 'VIRUSTOTAL_MIN_INTERVAL_MS'];
  const original = Object.fromEntries(settings.map(name => [name, process.env[name]]));
  before(async () => {
    server = await startTestServer();
    token = await loginTestUser(server);
    lookup = withBearer(server, token);
  });
  after(async () => {
    for (const [name, value] of Object.entries(original)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    await server.close();
  });
  beforeEach(async () => {
    resetFixtures(); resetHttpState();
    for (const key of keys) delete process.env[key];
    process.env.ABUSEIPDB_API_KEY = 'test-only-key';
    process.env.VIRUSTOTAL_API_KEY = 'test-only-key';
    process.env.ABUSEIPDB_MIN_INTERVAL_MS = '0';
    process.env.VIRUSTOTAL_MIN_INTERVAL_MS = '0';
    delete process.env.CRON_SECRET;
    await prisma.providerHealth.deleteMany();
  });

  it('CA1: /health checks the database and lists configured providers', async () => {
    const first = await server.fetch('/health');
    assert.equal(first.status, 200);
    const body = await first.json();
    assert.equal(body.status, 'ok'); assert.equal(body.database, 'ok');
    assert.deepEqual(body.providers, { abuseipdb: 'unknown', virustotal: 'unknown' });
    assert.ok(Number.isFinite(Date.parse(body.timestamp)));
    assert.equal((await lookup('/api/lookup/ip/8.8.8.8')).status, 200);
    assert.deepEqual((await (await server.fetch('/health')).json()).providers, { abuseipdb: 'ok', virustotal: 'ok' });
  });

  it('CA3: consecutive failures mark a provider degraded and one success recovers it; cache hits do not count', async () => {
    responses.set('www.virustotal.com', failing);
    for (let attempt = 0; attempt < 3; attempt++) assert.equal((await lookup(`/api/lookup/domain/${domain()}`)).status, 503);
    const row = await prisma.providerHealth.findUniqueOrThrow({ where: { provider: 'virustotal' } });
    assert.equal(row.consecutiveFailures, 3); assert.equal(row.lastStatus, 'unavailable'); assert.ok(row.lastFailureAt);
    assert.equal(await prisma.providerHealth.count({ where: { provider: 'abuseipdb' } }), 0);
    const degraded = await server.fetch('/health');
    assert.equal(degraded.status, 200);
    assert.deepEqual(await degraded.json().then(body => [body.status, body.providers]), ['degraded', { abuseipdb: 'unknown', virustotal: 'degraded' }]);
    responses.delete('www.virustotal.com');
    const indicator = domain();
    assert.equal((await lookup(`/api/lookup/domain/${indicator}`)).status, 200);
    assert.equal((await (await server.fetch('/health')).json()).status, 'ok');
    // Cache HIT: no collection, no write.
    const before = await prisma.providerHealth.findUniqueOrThrow({ where: { provider: 'virustotal' } });
    assert.equal((await (await lookup(`/api/lookup/domain/${indicator}`)).json()).source, 'cache');
    assert.deepEqual(await prisma.providerHealth.findUniqueOrThrow({ where: { provider: 'virustotal' } }), before);
  });

  it('D3: rate_limited is neutral for the failure streak', async () => {
    await prisma.providerHealth.create({ data: { provider: 'virustotal', lastStatus: 'timeout', consecutiveFailures: 2 } });
    responses.set('www.virustotal.com', () => json({}, 429, { 'Retry-After': '1' }));
    assert.equal((await lookup(`/api/lookup/domain/${domain()}`)).status, 503);
    const row = await prisma.providerHealth.findUniqueOrThrow({ where: { provider: 'virustotal' } });
    assert.equal(row.consecutiveFailures, 2); assert.equal(row.lastStatus, 'rate_limited');
  });

  it('CA2 and CA5: a database failure is 503 without details, and a failed health write keeps the lookup answer', async () => {
    await prisma.$executeRawUnsafe('ALTER TABLE "ProviderHealth" RENAME TO "ProviderHealthMoved"');
    try {
      const { result: res, lines } = await captureLogs(() => server.fetch('/health'));
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.deepEqual(Object.keys(body).sort(), ['database', 'status', 'timestamp']);
      assert.equal(body.status, 'unavailable'); assert.equal(body.database, 'unavailable');
      assert.deepEqual(lines.map(line => JSON.parse(line)), [{ event: 'health', status: 'unavailable', database: 'unavailable' }]);
      const { result: answer, lines: lookupLines } = await captureLogs(() => lookup('/api/lookup/ip/1.1.1.1').then(async response => ({ status: response.status, body: await response.json() })));
      assert.equal(answer.status, 200); assert.equal(answer.body.source, 'api'); assert.equal(answer.body.threatScore >= 0, true);
      assert.ok(lookupLines.some(line => JSON.parse(line).event === 'provider_health' && JSON.parse(line).result === 'error'));
      assert.ok(lookupLines.every(line => !/ProviderHealth|relation|does not exist|1\.1\.1\.1/.test(line)));
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE "ProviderHealthMoved" RENAME TO "ProviderHealth"');
    }
  });

  it('CA8: the cleanup route is 404 without CRON_SECRET and 401 without the right bearer', async () => {
    assert.equal((await server.fetch('/api/internal/cache-cleanup')).status, 404);
    // A short secret slipping past startup validation keeps the route disabled, never 500.
    process.env.CRON_SECRET = 'short';
    assert.equal((await server.fetch('/api/internal/cache-cleanup', { headers: { Authorization: 'Bearer short' } })).status, 404);
    process.env.CRON_SECRET = SECRET;
    // Invalid retention at runtime: sanitized 500 and a structured event, never a raw error.
    const retention = process.env.LOOKUP_CACHE_RETENTION_SECONDS;
    process.env.LOOKUP_CACHE_RETENTION_SECONDS = '60';
    try {
      const { result: broken, lines } = await captureLogs(() => server.fetch('/api/internal/cache-cleanup', { headers: { Authorization: `Bearer ${SECRET}` } }));
      assert.equal(broken.status, 500); assert.deepEqual(await broken.json(), { error: 'Cache cleanup failed' });
      assert.deepEqual(lines.map(line => { const event = JSON.parse(line); delete event.durationMs; return event; }), [{ event: 'cache_cleanup', result: 'error', error: 'Error' }]);
    } finally { if (retention === undefined) delete process.env.LOOKUP_CACHE_RETENTION_SECONDS; else process.env.LOOKUP_CACHE_RETENTION_SECONDS = retention; }
    const missing = await server.fetch('/api/internal/cache-cleanup');
    assert.equal(missing.status, 401); assert.deepEqual(await missing.json(), { error: 'Unauthorized' });
    assert.equal((await server.fetch('/api/internal/cache-cleanup', { headers: { Authorization: `Bearer ${SECRET}x` } })).status, 401);
    assert.equal((await server.fetch('/api/internal/cache-cleanup', { headers: { Authorization: `Bearer ${token}` } })).status, 401);
    assert.equal((await server.fetch('/api/internal/cache-cleanup', { headers: { Authorization: SECRET } })).status, 401);
    const ok = await server.fetch('/api/internal/cache-cleanup', { headers: { Authorization: `Bearer ${SECRET}` } });
    assert.equal(ok.status, 200);
    assert.deepEqual(Object.keys((await ok.json()).deleted).sort(), ['domain', 'hash', 'ip']);
  });

  it('CA6: cleanup deletes only rows past retention, keeps the 48h stale fallback and is idempotent', async () => {
    process.env.CRON_SECRET = SECRET;
    const kept = domain(), expired = domain();
    assert.equal((await lookup(`/api/lookup/domain/${kept}`)).status, 200);
    assert.equal((await lookup(`/api/lookup/domain/${expired}`)).status, 200);
    // `kept` was collected 30h ago: expired for the 24h TTL but still servable as stale (48h).
    const row = await prisma.domainCache.findUniqueOrThrow({ where: { domain: kept } });
    const data = JSON.parse(row.data);
    data.cachedAt = new Date(Date.now() - 30 * 3600000).toISOString(); data.expiresAt = new Date(Date.now() - 6 * 3600000).toISOString();
    await prisma.domainCache.update({ where: { domain: kept }, data: { data: JSON.stringify(data) } });
    await prisma.$executeRaw`UPDATE "DomainCache" SET "updatedAt" = now() - interval '30 hours' WHERE "domain" = ${kept}`;
    await prisma.$executeRaw`UPDATE "DomainCache" SET "updatedAt" = now() - interval '100 hours' WHERE "domain" = ${expired}`;
    await prisma.ipCache.create({ data: { ip: '203.0.113.77', threatScore: 10, data: '{}' } });
    await prisma.$executeRaw`UPDATE "IpCache" SET "updatedAt" = now() - interval '73 hours' WHERE "ip" = '203.0.113.77'`;
    await prisma.emailCache.create({ data: { email: 'old-cache@example.com', threatScore: 0, data: '{}' } });
    await prisma.$executeRaw`UPDATE "EmailCache" SET "updatedAt" = now() - interval '400 hours' WHERE "email" = 'old-cache@example.com'`;
    await prisma.providerHealth.create({ data: { provider: 'otx', lastStatus: 'ok', consecutiveFailures: 0 } });
    await prisma.$executeRaw`UPDATE "ProviderHealth" SET "updatedAt" = now() - interval '400 hours'`;

    const run = () => server.fetch('/api/internal/cache-cleanup', { headers: { Authorization: `Bearer ${SECRET}` } });
    const { result: first, lines } = await captureLogs(run);
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { deleted: { ip: 1, domain: 1, hash: 0 } });
    const event = lines.map(line => JSON.parse(line)).find(line => line.event === 'cache_cleanup');
    assert.equal(event.result, 'ok'); assert.equal(event.ip, 1); assert.equal(event.domain, 1); assert.equal(event.retentionSeconds, 259200);
    assert.equal(await prisma.domainCache.count({ where: { domain: expired } }), 0);
    assert.equal(await prisma.domainCache.count({ where: { domain: kept } }), 1);
    assert.equal(await prisma.emailCache.count({ where: { email: 'old-cache@example.com' } }), 1);
    assert.equal(await prisma.providerHealth.count({ where: { provider: 'otx' } }), 1);
    assert.deepEqual(await (await run()).json(), { deleted: { ip: 0, domain: 0, hash: 0 } });

    responses.set('www.virustotal.com', failing);
    const stale = await (await lookup(`/api/lookup/domain/${kept}`)).json();
    assert.equal(stale.stale, true); assert.equal(stale.source, 'cache'); assert.equal(stale.cachedAt, data.cachedAt);
    await prisma.emailCache.delete({ where: { email: 'old-cache@example.com' } });
  });

  it('CA9: lookup and health logs never carry the indicator, keys, provider URLs or the token', async () => {
    const indicator = domain();
    const { lines } = await captureLogs(async () => {
      await lookup('/api/lookup/ip/9.9.9.9');
      await lookup(`/api/lookup/domain/${indicator}`);
      await lookup(`/api/lookup/domain/${indicator}`);
      responses.set('www.virustotal.com', failing);
      await lookup(`/api/lookup/domain/${domain()}`);
      await server.fetch('/health');
    });
    const events = lines.map(line => JSON.parse(line));
    assert.deepEqual(events.filter(event => event.event === 'lookup').map(event => event.result), ['api', 'api', 'cache', 'unavailable']);
    assert.equal(events[0].type, 'ip'); assert.equal(events[0].providers.abuseipdb, 'ok'); assert.equal(events[0].providers.virustotal, 'ok'); assert.equal(events[0].providers.shodan, 'not_configured');
    assert.equal(events[2].providers, undefined);
    for (const line of lines) {
      for (const forbidden of ['9.9.9.9', indicator, 'test-only-key', 'abuseipdb.com', 'virustotal.com', 'https://', token, 'postgres']) assert.ok(!line.includes(forbidden), `log line leaked ${forbidden}`);
    }
  });
});
