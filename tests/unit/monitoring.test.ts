// SPEC/SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md — pure rules of monitoring, logs, cleanup and the alert.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cacheRetentionSeconds, cronSecret, healthDbTimeoutMs, providerDegradedAfterFailures } from '../../src/backend/src/shared/config';
import { format_event } from '../../src/backend/src/shared/event-log';
import { build_health, cleanup_cutoff, next_provider_health } from '../../src/backend/src/modules/monitoring/rules';
import { mask_request_path } from '../../src/backend/src/modules/monitoring/request-log';
import { classify_health, decide_alert, needs_confirmation, render_close, render_open } from '../../.github/scripts/monitor/health.mjs';
import { runMonitor } from '../../.github/scripts/monitor/run.mjs';

function withEnv(values: Record<string, string | undefined>, run: () => void): void {
  const original = Object.fromEntries(Object.keys(values).map(name => [name, process.env[name]]));
  try {
    for (const [name, value] of Object.entries(values)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    run();
  } finally {
    for (const [name, value] of Object.entries(original)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
}
const invalid = (name: string) => (error: unknown) => error instanceof Error && error.message === `Invalid configuration: ${name}`;
const NOW = new Date('2026-11-30T12:00:00.000Z');

describe('Monitoring configuration (SPEC-FDE 011, CA7)', () => {
  const windows = { LOOKUP_CACHE_TTL_SECONDS: undefined, LOOKUP_PARTIAL_CACHE_TTL_SECONDS: undefined, LOOKUP_STALE_MAX_AGE_SECONDS: undefined };
  it('retention defaults to 72h and can never be shorter than the stale or TTL windows', () => {
    withEnv({ ...windows, LOOKUP_CACHE_RETENTION_SECONDS: undefined }, () => assert.equal(cacheRetentionSeconds(), 259200));
    withEnv({ ...windows, LOOKUP_CACHE_RETENTION_SECONDS: '172800' }, () => assert.equal(cacheRetentionSeconds(), 172800));
    withEnv({ ...windows, LOOKUP_CACHE_RETENTION_SECONDS: '172799' }, () => assert.throws(cacheRetentionSeconds, invalid('LOOKUP_CACHE_RETENTION_SECONDS')));
    withEnv({ ...windows, LOOKUP_STALE_MAX_AGE_SECONDS: '600000', LOOKUP_CACHE_RETENTION_SECONDS: undefined }, () => assert.throws(cacheRetentionSeconds, invalid('LOOKUP_CACHE_RETENTION_SECONDS')));
    withEnv({ ...windows, LOOKUP_CACHE_TTL_SECONDS: '300000', LOOKUP_CACHE_RETENTION_SECONDS: '299999' }, () => assert.throws(cacheRetentionSeconds, invalid('LOOKUP_CACHE_RETENTION_SECONDS')));
    for (const value of ['0', '1209601', 'abc', '3.5']) withEnv({ ...windows, LOOKUP_CACHE_RETENTION_SECONDS: value }, () => assert.throws(cacheRetentionSeconds, invalid('LOOKUP_CACHE_RETENTION_SECONDS')));
  });
  it('degraded threshold, health timeout and CRON_SECRET validate without printing values', () => {
    withEnv({ PROVIDER_DEGRADED_AFTER_FAILURES: undefined, HEALTH_DB_TIMEOUT_MS: undefined }, () => { assert.equal(providerDegradedAfterFailures(), 3); assert.equal(healthDbTimeoutMs(), 2000); });
    for (const value of ['0', '101', 'x']) withEnv({ PROVIDER_DEGRADED_AFTER_FAILURES: value }, () => assert.throws(providerDegradedAfterFailures, invalid('PROVIDER_DEGRADED_AFTER_FAILURES')));
    for (const value of ['99', '10001']) withEnv({ HEALTH_DB_TIMEOUT_MS: value }, () => assert.throws(healthDbTimeoutMs, invalid('HEALTH_DB_TIMEOUT_MS')));
    withEnv({ CRON_SECRET: undefined }, () => assert.equal(cronSecret(), undefined));
    withEnv({ CRON_SECRET: '' }, () => assert.equal(cronSecret(), undefined));
    withEnv({ CRON_SECRET: 'short-secret-value' }, () => assert.throws(cronSecret, invalid('CRON_SECRET')));
    withEnv({ CRON_SECRET: 'x'.repeat(32) }, () => assert.equal(cronSecret(), 'x'.repeat(32)));
  });
});

describe('Provider health transitions (SPEC-FDE 011, E1, CA4)', () => {
  it('ok and not_found reset the streak; timeout, unavailable and invalid_response extend it', () => {
    for (const status of ['ok', 'not_found'] as const) {
      const change = next_provider_health('ABUSEIPDB', status, NOW)!;
      assert.deepEqual(change.create, { provider: 'abuseipdb', lastStatus: status, consecutiveFailures: 0, lastOkAt: NOW });
      assert.deepEqual(change.update, { lastStatus: status, consecutiveFailures: 0, lastOkAt: NOW });
    }
    for (const status of ['timeout', 'unavailable', 'invalid_response'] as const) {
      const change = next_provider_health('VIRUSTOTAL', status, NOW)!;
      assert.deepEqual(change.create, { provider: 'virustotal', lastStatus: status, consecutiveFailures: 1, lastFailureAt: NOW });
      assert.deepEqual(change.update, { lastStatus: status, consecutiveFailures: { increment: 1 }, lastFailureAt: NOW });
    }
  });
  it('rate_limited is neutral (D3, option A); unconsulted providers are not written', () => {
    const change = next_provider_health('VIRUSTOTAL', 'rate_limited', NOW)!;
    assert.deepEqual(change.update, { lastStatus: 'rate_limited' });
    assert.equal(change.create.consecutiveFailures, 0);
    assert.equal(next_provider_health('SHODAN', 'not_configured', NOW), null);
    assert.equal(next_provider_health('URLSCAN', 'not_applicable', NOW), null);
  });
});

describe('/health body (SPEC-FDE 011, E2)', () => {
  it('lists only configured providers as ok, degraded or unknown', () => {
    const rows = [{ provider: 'abuseipdb', consecutiveFailures: 2 }, { provider: 'virustotal', consecutiveFailures: 3 }, { provider: 'shodan', consecutiveFailures: 9 }];
    assert.deepEqual(build_health(rows, ['ABUSEIPDB', 'VIRUSTOTAL', 'OTX'], 3, NOW), {
      statusCode: 200,
      body: { status: 'degraded', timestamp: NOW.toISOString(), database: 'ok', providers: { abuseipdb: 'ok', virustotal: 'degraded', otx: 'unknown' } },
    });
    assert.equal(build_health([], ['ABUSEIPDB'], 3, NOW).body.status, 'ok');
  });
  it('database failure is 503 without providers or details', () => {
    assert.deepEqual(build_health(null, ['ABUSEIPDB'], 3, NOW), { statusCode: 503, body: { status: 'unavailable', timestamp: NOW.toISOString(), database: 'unavailable' } });
  });
});

describe('Structured logs (SPEC-FDE 011, E3, CA9)', () => {
  it('keeps only allowlisted fields and values', () => {
    const line = format_event('lookup', { type: 'ip', result: 'api', providers: { abuseipdb: 'ok', virustotal: 'timeout' }, durationMs: 42, indicator: '8.8.8.8', email: 'a@b.example', token: 'eyJ' });
    assert.deepEqual(JSON.parse(line), { event: 'lookup', type: 'ip', result: 'api', providers: { abuseipdb: 'ok', virustotal: 'timeout' }, durationMs: 42 });
  });
  it('drops values that could carry an indicator, URL or message', () => {
    const line = format_event('lookup', { type: '8.8.8.8', result: 'https://api.shodan.io/?key=test-only-key', providers: { 'api.abuseipdb.com': 'ok', virustotal: 'Request failed for 8.8.8.8' }, durationMs: -1 });
    assert.deepEqual(JSON.parse(line), { event: 'lookup' });
    const cleanup = format_event('cache_cleanup', { result: 'error', error: 'connect ECONNREFUSED postgresql://user:pass@db', ip: 3 });
    assert.deepEqual(JSON.parse(cleanup), { event: 'cache_cleanup', result: 'error', ip: 3 });
    assert.deepEqual(JSON.parse(format_event('cache_cleanup', { result: 'error', error: 'PrismaClientInitializationError' })).error, 'PrismaClientInitializationError');
  });
});

describe('Request log without indicators (SPEC-FDE 011, D4)', () => {
  it('masks lookups, watchlist ids, query strings and unusual paths', () => {
    assert.equal(mask_request_path('/api/lookup/ip/8.8.8.8'), '/api/lookup/ip/:indicator');
    assert.equal(mask_request_path('/api/lookup/DOMAIN/example.com?x=1'), '/api/lookup/domain/:indicator');
    assert.equal(mask_request_path('/api/lookup/hash/44d88612fea8a8f36de82e1278abb02f'), '/api/lookup/hash/:indicator');
    assert.equal(mask_request_path('/api/lookup/email/a%40b.example'), '/api/lookup/:type/:indicator');
    assert.equal(mask_request_path('/api/watchlist/7f1c2c1e-0000-4000-8000-000000000000'), '/api/watchlist/:id');
    assert.equal(mask_request_path('/api/watchlist?token=abc'), '/api/watchlist');
    assert.equal(mask_request_path('/health'), '/health');
    assert.equal(mask_request_path('/probe/8.8.8.8'), '/:other');
    assert.equal(mask_request_path('/api/future/7f1c2c1e'), '/:other');
    assert.equal(mask_request_path('/api/auth/login/'), '/api/auth/login');
    assert.equal(mask_request_path('/api/internal/cache-cleanup'), '/api/internal/cache-cleanup');
  });
});

describe('Cache cleanup cutoff (SPEC-FDE 011, E4)', () => {
  it('subtracts the retention from now', () => {
    assert.equal(cleanup_cutoff(NOW, 259200).toISOString(), '2026-11-27T12:00:00.000Z');
  });
});

describe('Health monitor alert rules (SPEC-FDE 011, E5/D1, CA10)', () => {
  const ok = { httpStatus: 200, body: { status: 'ok', database: 'ok', providers: { abuseipdb: 'ok' } } };
  const degraded = { httpStatus: 200, body: { status: 'degraded', database: 'ok', providers: { abuseipdb: 'ok', virustotal: 'degraded' } } };
  const down = { httpStatus: 503, body: { status: 'unavailable', database: 'unavailable' } };
  it('classifies probes with allowlisted values only', () => {
    assert.equal(classify_health(ok).healthy, true);
    assert.deepEqual(classify_health(degraded), { healthy: false, status: 'degraded', database: 'ok', degraded: ['virustotal'], httpStatus: 200 });
    assert.equal(classify_health(down).healthy, false);
    assert.deepEqual(classify_health({ error: 'timeout' }), { healthy: false, status: 'timeout', database: 'unknown', degraded: [] });
    assert.equal(classify_health({ error: 'network' }).status, 'unreachable');
    const hostile = classify_health({ httpStatus: 200, body: { status: 'secret-value', database: 'postgresql://u:p@h', providers: { 'evil url': 'degraded', otx: 'degraded' } } });
    assert.deepEqual(hostile, { healthy: false, status: 'invalid', database: 'unknown', degraded: ['otx'], httpStatus: 200 });
    assert.equal(classify_health({ httpStatus: 500, body: { status: 'ok' } }).healthy, false);
  });
  it('alerts only after a confirmed problem and once on recovery', () => {
    const healthy = classify_health(ok), sick = classify_health(down);
    assert.equal(needs_confirmation(healthy), false); assert.equal(needs_confirmation(sick), true);
    assert.equal(decide_alert(healthy, undefined, false), 'none');
    assert.equal(decide_alert(sick, healthy, false), 'none');
    assert.equal(decide_alert(sick, sick, false), 'open');
    assert.equal(decide_alert(sick, sick, true), 'none');
    assert.equal(decide_alert(healthy, undefined, true), 'close');
    assert.equal(decide_alert(sick, healthy, true), 'close');
  });
  it('issue text carries only the summary', () => {
    const summary = classify_health(degraded);
    const body = render_open(summary, 'https://github.com/o/r/actions/runs/1', NOW);
    assert.match(body, /`degraded`/); assert.match(body, /`virustotal`/);
    assert.match(render_close(classify_health(ok), 'https://github.com/o/r/actions/runs/2', NOW), /voltou a responder `ok`/);
  });
  it('runMonitor opens once after two failed probes and closes on recovery', async () => {
    const created: string[] = [], closed: number[] = [];
    let open: { number: number } | null = null;
    const issues = {
      findOpen: async () => open,
      ensureLabel: async () => null,
      open: async (body: string) => { created.push(body); open = { number: 7 }; },
      close: async (number: number) => { closed.push(number); open = null; },
    };
    const reply = (probe: typeof ok) => async () => new Response(JSON.stringify(probe.body), { status: probe.httpStatus });
    const silent = () => {};
    let waits = 0;
    const wait = async () => { waits++; };
    assert.equal(await runMonitor({ url: 'https://backend.example/health', issues, runUrl: 'r', fetchImpl: reply(down), wait, log: silent }), 'open');
    assert.equal(waits, 1); assert.equal(created.length, 1);
    assert.equal(await runMonitor({ url: 'https://backend.example/health', issues, runUrl: 'r', fetchImpl: reply(down), wait, log: silent }), 'none');
    assert.equal(created.length, 1);
    assert.equal(await runMonitor({ url: 'https://backend.example/health', issues, runUrl: 'r', fetchImpl: reply(ok), wait, log: silent }), 'close');
    assert.deepEqual(closed, [7]); assert.equal(waits, 2);
    const failing = async () => { throw new TypeError('fetch failed'); };
    assert.equal(await runMonitor({ url: 'https://backend.example/health', issues, runUrl: 'r', fetchImpl: failing, wait, log: silent }), 'open');
    assert.match(created[1], /`unreachable`/);
  });
});
