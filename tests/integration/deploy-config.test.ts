// SPEC-FDE 009 — client IP behind the proxy (E3), restricted CORS (E4) and the Vercel entrypoint (E1).
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { startTestServer, type TestServer } from '../test-helper';
import { app as defaultApp, createApp } from '../../src/backend/src/app';
import { loadApp } from '../../src/backend/src/load-app';
import { resetLoginLimits } from '../../src/backend/src/middleware/login-limit';

const settings = ['TRUST_PROXY', 'CORS_ORIGINS', 'LOGIN_MAX_FAILURES_PER_ACCOUNT', 'LOGIN_MAX_FAILURES_PER_IP'];
const password = 'CorrectHorseBattery9';
const frontend = 'https://kapitrace-front.example';
let sequence = 0;

interface Listening { url: string; close: () => Promise<void> }
function listen(app: ReturnType<typeof createApp>): Promise<Listening> {
  return new Promise(resolve => {
    const server: Server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ url: `http://127.0.0.1:${port}`, close: () => new Promise<void>(done => { server.closeAllConnections?.(); server.close(() => done()); }) });
    });
  });
}
/** Builds an app with the given settings, restoring the environment right after creation. */
function appWith(values: Record<string, string>): ReturnType<typeof createApp> {
  const original = Object.fromEntries(Object.keys(values).map(name => [name, process.env[name]]));
  Object.assign(process.env, values);
  try { return createApp(); } finally {
    for (const [name, value] of Object.entries(original)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
}

describe('Deploy configuration (SPEC-FDE 009)', () => {
  let server: TestServer;
  let proxied: Listening;
  let restricted: Listening;
  const original = Object.fromEntries(settings.map(name => [name, process.env[name]]));
  const post = (base: string, path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Connection: 'close', ...headers }, body: JSON.stringify(body)
  });
  const register = async () => {
    const email = `deploy_${Date.now()}_${++sequence}@kapitrace.sec`;
    assert.equal((await post(server.url, '/api/auth/register', { email, password })).status, 201);
    return email;
  };

  before(async () => {
    server = await startTestServer();
    proxied = await listen(appWith({ TRUST_PROXY: '1' }));
    restricted = await listen(appWith({ CORS_ORIGINS: `${frontend},http://localhost:3000` }));
    process.env.LOGIN_MAX_FAILURES_PER_ACCOUNT = '3';
    process.env.LOGIN_MAX_FAILURES_PER_IP = '100';
  });
  after(async () => {
    for (const [name, value] of Object.entries(original)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    await proxied.close();
    await restricted.close();
    await server.close();
  });
  beforeEach(() => resetLoginLimits());

  it('without TRUST_PROXY, X-Forwarded-For does not change the limit key (CA2)', async () => {
    const email = await register();
    for (let i = 0; i < 3; i++) {
      assert.equal((await post(server.url, '/api/auth/login', { email, password: 'wrong-password' }, { 'X-Forwarded-For': `203.0.113.${i + 1}` })).status, 401);
    }
    assert.equal((await post(server.url, '/api/auth/login', { email, password }, { 'X-Forwarded-For': '203.0.113.50' })).status, 429);
  });

  it('with TRUST_PROXY=1, each client IP has its own counter and a forged first hop is ignored (CA2, CA5)', async () => {
    const email = await register();
    const client = { 'X-Forwarded-For': '203.0.113.10' };
    for (let i = 0; i < 3; i++) assert.equal((await post(proxied.url, '/api/auth/login', { email, password: 'wrong-password' }, client)).status, 401);
    assert.equal((await post(proxied.url, '/api/auth/login', { email, password }, client)).status, 429);
    // The proxy appends the real client address; a value sent by the client stays to its left.
    assert.equal((await post(proxied.url, '/api/auth/login', { email, password }, { 'X-Forwarded-For': '198.51.100.7, 203.0.113.10' })).status, 429);
    assert.equal((await post(proxied.url, '/api/auth/login', { email, password }, { 'X-Forwarded-For': '203.0.113.20' })).status, 200);
  });

  it('an invalid TRUST_PROXY or CORS_ORIGINS stops app creation without echoing the value', () => {
    assert.throws(() => appWith({ TRUST_PROXY: 'secret-proxy-value' }), (error: unknown) => error instanceof Error && !error.message.includes('secret-proxy-value'));
    assert.throws(() => appWith({ CORS_ORIGINS: 'https://user:secret-pass@a.example' }), (error: unknown) => error instanceof Error && !error.message.includes('secret-pass'));
  });

  it('without CORS_ORIGINS, any origin is allowed as before (CA3)', async () => {
    const res = await fetch(`${server.url}/health`, { headers: { Origin: 'https://anywhere.example', Connection: 'close' } });
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(res.headers.get('access-control-expose-headers'), 'Retry-After');
  });

  it('with CORS_ORIGINS, only listed origins get CORS headers; requests without Origin still work (CA3)', async () => {
    const allowed = await fetch(`${restricted.url}/health`, { headers: { Origin: frontend, Connection: 'close' } });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), frontend);
    assert.equal(allowed.headers.get('access-control-expose-headers'), 'Retry-After');
    assert.match(allowed.headers.get('vary') ?? '', /Origin/);

    const denied = await fetch(`${restricted.url}/health`, { headers: { Origin: 'https://evil.example', Connection: 'close' } });
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
    assert.equal(denied.headers.get('access-control-expose-headers'), null);

    const preflight = (origin: string) => fetch(`${restricted.url}/api/lookup/8.8.8.8`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization', Connection: 'close' }
    });
    assert.equal((await preflight(frontend)).headers.get('access-control-allow-origin'), frontend);
    const deniedPreflight = await preflight('https://evil.example');
    assert.equal(deniedPreflight.headers.get('access-control-allow-origin'), null);
    assert.ok(!(await deniedPreflight.text()).includes(frontend), 'the allowed list is not revealed');

    const noOrigin = await fetch(`${restricted.url}/health`, { headers: { Connection: 'close' } });
    assert.equal(noOrigin.status, 200);
    assert.equal(noOrigin.headers.get('access-control-allow-origin'), null);
  });

  it('the shared entrypoint returns the same app after validating configuration (CA1)', () => {
    assert.equal(loadApp(join(__dirname, 'no-such-dir', '.env')), defaultApp);
  });
});
