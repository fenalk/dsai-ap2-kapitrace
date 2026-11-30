// SPEC-FDE 009 — TRUST_PROXY (E3), CORS_ORIGINS (E4), the shared entrypoint order (E1) and the backend-only-in-production rule (D2).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
    const missingEnv = join(__dirname, 'no-such-dir', '.env');
    const valid = { JWT_SECRET: 'x'.repeat(48), DATABASE_URL: 'postgresql://test-only@127.0.0.1:5432/kapitrace_test', TRUST_PROXY: undefined, CORS_ORIGINS: undefined };
    let imports = 0;
    const fakeApp = (() => undefined) as unknown as ReturnType<typeof loadApp>;
    const importApp = () => { imports++; return fakeApp; };
    withEnv({ ...valid, JWT_SECRET: undefined }, () => assert.throws(() => loadApp(missingEnv, importApp), /JWT_SECRET/));
    withEnv({ ...valid, TRUST_PROXY: 'yes' }, () => assert.throws(() => loadApp(missingEnv, importApp), /TRUST_PROXY/));
    assert.equal(imports, 0, 'the app must not be imported when configuration is invalid');
    withEnv(valid, () => assert.equal(loadApp(missingEnv, importApp), fakeApp));
    assert.equal(imports, 1, 'the app is imported once, after validation');
  });

  it('the backend stays CommonJS, which the deferred require in load-app.ts relies on', () => {
    const backend = join(__dirname, '..', '..', 'src', 'backend');
    assert.equal(JSON.parse(readFileSync(join(backend, 'package.json'), 'utf8')).type, 'commonjs');
    const tsconfig = JSON.parse(readFileSync(join(backend, 'tsconfig.json'), 'utf8'));
    assert.equal(tsconfig.compilerOptions.module, 'Node16');
  });
});

// SPEC-FDE 009, D2: the backend only builds in production. Vercel skips the build when ignoreCommand exits 0.
describe('Vercel ignoreCommand (SPEC-FDE 009, D2)', () => {
  const vercel = JSON.parse(readFileSync(join(__dirname, '..', '..', 'src', 'backend', 'vercel.json'), 'utf8'));
  const runIgnore = (env: Record<string, string>) => spawnSync('sh', ['-c', vercel.ignoreCommand], { env: { PATH: process.env.PATH ?? '', ...env }, encoding: 'utf8' });
  const cases: Array<{ env: Record<string, string>; build: boolean }> = [
    { env: { VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF: 'main' }, build: true },
    { env: { VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF: 'other' }, build: true },
    { env: { VERCEL_ENV: 'production' }, build: true },
    { env: { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'main' }, build: true },
    { env: { VERCEL_GIT_COMMIT_REF: 'main' }, build: true },
    { env: { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'feat/x' }, build: false },
    { env: { VERCEL_ENV: 'development', VERCEL_GIT_COMMIT_REF: 'docs/y' }, build: false },
    { env: { VERCEL_ENV: '', VERCEL_GIT_COMMIT_REF: '' }, build: false },
    { env: {}, build: false },
  ];

  for (const { env, build } of cases) {
    it(`${JSON.stringify(env)} → ${build ? 'build' : 'skip'}`, () => {
      const result = runIgnore(env);
      assert.equal(result.error, undefined);
      assert.equal(result.status === 0 ? 'skip' : 'build', build ? 'build' : 'skip');
    });
  }

  it('logs only the two variables, with "unset" when missing', () => {
    assert.equal(runIgnore({ VERCEL_ENV: 'preview' }).stdout.trim(), 'VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=unset');
  });
});
