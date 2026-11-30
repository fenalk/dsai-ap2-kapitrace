// SPEC-FDE 009 — TRUST_PROXY (E3), CORS_ORIGINS (E4) and the shared entrypoint order (E1).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { corsOrigins, trustProxy } from '../../src/backend/src/shared/config';
import { loadApp } from '../../src/backend/src/load-app';

function withEnv(values: Record<string, string | undefined>, run: () => void): void {
  const original = Object.fromEntries(Object.keys(values).map(name => [name, process.env[name]]));
  try {
    for (const [name, value] of Object.entries(values)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    run();
  } finally {
    for (const [name, value] of Object.entries(original)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
}

describe('Deploy configuration (SPEC-FDE 009)', () => {
  it('TRUST_PROXY: empty means off, 1-3 are hops, anything else fails without the value (CA2)', () => {
    for (const value of [undefined, '', '  ']) withEnv({ TRUST_PROXY: value }, () => assert.equal(trustProxy(), false));
    for (const value of ['1', '2', '3']) withEnv({ TRUST_PROXY: value }, () => assert.equal(trustProxy(), Number(value)));
    for (const value of ['0', '4', 'true', 'loopback', '1.5', '-1', '10.0.0.0/8']) {
      withEnv({ TRUST_PROXY: value }, () => assert.throws(trustProxy, (error: unknown) => error instanceof Error && error.message === 'Invalid configuration: TRUST_PROXY'));
    }
  });

  it('CORS_ORIGINS: empty means any origin, exact http(s) origins only, errors hide the value (CA3)', () => {
    for (const value of [undefined, '', ' ']) withEnv({ CORS_ORIGINS: value }, () => assert.equal(corsOrigins(), undefined));
    withEnv({ CORS_ORIGINS: 'https://kapitrace-front.vercel.app' }, () => assert.deepEqual(corsOrigins(), ['https://kapitrace-front.vercel.app']));
    withEnv({ CORS_ORIGINS: 'https://a.example, http://localhost:3000' }, () => assert.deepEqual(corsOrigins(), ['https://a.example', 'http://localhost:3000']));
    const invalid = ['https://a.example/', 'https://a.example/path', 'https://a.example?x=1', 'https://user:secret-pass@a.example', 'ftp://a.example', '*', 'a.example', 'https://a.example,', 'HTTPS://A.EXAMPLE'];
    for (const value of invalid) {
      withEnv({ CORS_ORIGINS: value }, () => assert.throws(corsOrigins, (error: unknown) => error instanceof Error && error.message === 'Invalid configuration: CORS_ORIGINS'));
    }
  });

  it('loadApp validates configuration before importing the app (CA1)', () => {
    const appModule = join('src', 'backend', 'src', 'app.ts');
    const missingEnv = join(__dirname, 'no-such-dir', '.env');
    withEnv({ JWT_SECRET: undefined }, () => assert.throws(() => loadApp(missingEnv), /JWT_SECRET/));
    withEnv({ JWT_SECRET: 'x'.repeat(48), DATABASE_URL: 'postgresql://test-only@127.0.0.1:5432/kapitrace_test', TRUST_PROXY: 'yes' }, () => {
      assert.throws(() => loadApp(missingEnv), /TRUST_PROXY/);
    });
    assert.ok(!Object.keys(require.cache).some(path => path.endsWith(appModule)), 'app.ts must not be imported when configuration is invalid');
  });
});
