// SPEC-FDE 014: lookup history through the real app and database; only provider HTTP is stubbed.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, loginTestUser, withBearer, prisma, type TestServer } from '../test-helper';
import { json, responses, resetFixtures } from '../http-fixtures';
import { resetHttpState } from '../../src/backend/src/modules/intelligence/http';

const keys = ['ABUSEIPDB_API_KEY', 'VIRUSTOTAL_API_KEY', 'SHODAN_API_KEY', 'GREYNOISE_API_KEY', 'OTX_API_KEY', 'URLSCAN_API_KEY', 'IPINFO_TOKEN'];
let sequence = 0;
const domain = () => `history-${++sequence}.example.com`;

describe('Lookup history (SPEC-FDE 014)', () => {
  let server: TestServer;
  let tokenA = '';
  let tokenB = '';
  const original = Object.fromEntries(keys.map(name => [name, process.env[name]]));
  const lookupAs = (token: string, path: string) => withBearer(server, token)(path);
  const history = (token: string, query = '') => withBearer(server, token)(`/api/history${query}`);
  const userId = async (token: string) => (await prisma.user.findUniqueOrThrow({ where: { email: JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).email } })).id;

  before(async () => {
    server = await startTestServer();
    tokenA = await loginTestUser(server);
    tokenB = await loginTestUser(server);
  });
  after(async () => {
    for (const [name, value] of Object.entries(original)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    await server.close();
  });
  beforeEach(async () => {
    resetFixtures(); resetHttpState();
    await prisma.auditLog.deleteMany();
    for (const key of keys) delete process.env[key];
    process.env.VIRUSTOTAL_API_KEY = 'test-only-key';
  });

  it('CA1: new lookup, cache hit and 503 each record one entry with only the allowed fields', async () => {
    const name = domain();
    assert.equal((await lookupAs(tokenA, `/api/lookup/domain/${name.toUpperCase()}`)).status, 200);
    assert.equal((await lookupAs(tokenA, `/api/lookup/domain/${name}`)).status, 200);
    responses.set('www.virustotal.com', () => json({}, 500));
    const down = domain();
    assert.equal((await lookupAs(tokenA, `/api/lookup/domain/${down}`)).status, 503);
    const rows = await prisma.auditLog.findMany({ where: { userId: await userId(tokenA) }, orderBy: { createdAt: 'asc' } });
    assert.equal(rows.length, 3);
    assert.ok(rows.every(row => row.action === 'lookup'));
    const details = rows.map(row => JSON.parse(row.details!));
    assert.deepEqual(details[0], { type: 'domain', indicator: name, result: 'assessed', source: 'api', threatScore: 80, riskLevel: details[0].riskLevel });
    assert.equal(typeof details[0].riskLevel, 'string');
    assert.equal(details[1].source, 'cache');
    assert.deepEqual(details[2], { type: 'domain', indicator: down, result: 'unavailable', source: null, threatScore: null, riskLevel: null });
  });

  it('CA2: a refused indicator records nothing', async () => {
    assert.equal((await lookupAs(tokenA, '/api/lookup/ip/10.0.0.1')).status, 400);
    assert.equal(await prisma.auditLog.count(), 0);
  });

  it('CA3: a failed history write does not change the lookup answer', async () => {
    const auditLog = prisma.auditLog as unknown as { create: (...args: unknown[]) => Promise<unknown> };
    const create = auditLog.create;
    auditLog.create = async () => { throw new Error('forced'); };
    try {
      const res = await lookupAs(tokenA, `/api/lookup/domain/${domain()}`);
      assert.equal(res.status, 200);
      assert.equal((await res.json()).threatScore, 80);
    } finally { auditLog.create = create; }
    assert.equal(await prisma.auditLog.count(), 0);
  });

  it('CA4: GET /api/history is authenticated, per user, newest first and limited', async () => {
    assert.equal((await server.fetch('/api/history')).status, 401);
    const first = domain(); const second = domain();
    await lookupAs(tokenA, `/api/lookup/domain/${first}`);
    await lookupAs(tokenA, `/api/lookup/domain/${second}`);
    await lookupAs(tokenB, `/api/lookup/domain/${domain()}`);
    const res = await history(tokenA);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.deepEqual(body.items.map((item: { indicator: string }) => item.indicator), [second, first]);
    assert.deepEqual(Object.keys(body.items[0]).sort(), ['createdAt', 'id', 'indicator', 'result', 'riskLevel', 'source', 'threatScore', 'type']);
    assert.deepEqual((await (await history(tokenA, '?limit=1')).json()).items.map((item: { indicator: string }) => item.indicator), [second]);
    for (const query of ['?limit=0', '?limit=101', '?limit=abc']) {
      const bad = await history(tokenA, query);
      assert.equal(bad.status, 400, query);
      assert.equal((await bad.json()).error, 'Validation Error');
    }
    // A row with unreadable details is skipped, never breaks the answer.
    await prisma.auditLog.create({ data: { userId: await userId(tokenA), action: 'lookup', details: '{broken' } });
    assert.equal((await (await history(tokenA)).json()).items.length, 2);
  });
});
