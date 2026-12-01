// SPEC-FDE 010 — batch selection (E3) and job settings (E6).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { refresh_indicator, select_refresh_batch, type RefreshCandidate } from '../../src/backend/src/modules/watchlist/watchlist-refresh';
import { watchlistRefreshLimits, watchlistRefreshSecret } from '../../src/backend/src/shared/config';

const NOW = Date.parse('2026-11-30T12:00:00Z');
const HOUR = 3600000;
const DAY = 24 * HOUR;
let next = 0;
function candidate(itemType: string, itemValue: string, checkedAgo: number | null = null, createdAgo = DAY * 10, lastStatus: string | null = checkedAgo === null ? null : 'assessed'): RefreshCandidate {
  return { id: `id-${++next}`, itemType, itemValue, createdAt: new Date(NOW - createdAgo), lastCheckedAt: checkedAgo === null ? null : new Date(NOW - checkedAgo), lastStatus };
}
const limits = { intervalMs: DAY, batchSize: 2, remainingBudget: 100 };

function withEnv(values: Record<string, string | undefined>, run: () => void): void {
  const original = Object.fromEntries(Object.keys(values).map(name => [name, process.env[name]]));
  try {
    for (const [name, value] of Object.entries(values)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    run();
  } finally {
    for (const [name, value] of Object.entries(original)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
}

describe('refresh_indicator (E3)', () => {
  it('normalizes like the lookup, so the batch and the budget share one key', () => {
    assert.equal(refresh_indicator('ip', '2001:4860:4860:0:0:0:0:8888'), '2001:4860:4860::8888');
    assert.equal(refresh_indicator('domain', ' Example.COM. '), 'example.com');
    assert.equal(refresh_indicator('hash', 'E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855'), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
  it('is null for email, unknown types and values the lookup refuses', () => {
    assert.equal(refresh_indicator('email', 'someone@example.com'), null);
    assert.equal(refresh_indicator('url', 'https://example.com'), null);
    assert.equal(refresh_indicator('ip', '10.0.0.1'), null);
    assert.equal(refresh_indicator('domain', 'not a domain'), null);
  });
});

describe('select_refresh_batch (E3, CA2)', () => {
  it('groups the same normalized indicator across users into one lookup', () => {
    const a = candidate('domain', 'Example.com');
    const b = candidate('domain', 'example.com.');
    const c = candidate('ip', '2001:4860:4860:0:0:0:0:8888');
    const d = candidate('ip', '2001:4860:4860::8888');
    const plan = select_refresh_batch([a, b, c, d], NOW, limits);
    assert.equal(plan.batch.length, 2);
    const byIndicator = Object.fromEntries(plan.batch.map(group => [group.indicator, group.itemIds.sort()]));
    assert.deepEqual(byIndicator['example.com'], [a.id, b.id].sort());
    assert.deepEqual(byIndicator['2001:4860:4860::8888'], [c.id, d.id].sort());
  });

  it('orders never refreshed first, then oldest refresh, then oldest inclusion', () => {
    const recentNew = candidate('domain', 'new-recent.example', null, HOUR);
    const oldNew = candidate('domain', 'new-old.example', null, DAY * 30);
    const olderCheck = candidate('domain', 'older.example', DAY * 3);
    const oldCheck = candidate('domain', 'old.example', DAY * 2);
    const fresh = candidate('domain', 'fresh.example', HOUR);
    const plan = select_refresh_batch([fresh, oldCheck, recentNew, olderCheck, oldNew], NOW, { ...limits, batchSize: 10 });
    assert.deepEqual(plan.batch.map(group => group.indicator), ['new-old.example', 'new-recent.example', 'older.example', 'old.example']);
  });

  it('a group is due when any of its items was never refreshed', () => {
    const checked = candidate('hash', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', HOUR);
    const added = candidate('hash', 'E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855');
    assert.deepEqual(select_refresh_batch([checked, added], NOW, limits).batch[0].itemIds, [checked.id, added.id]);
    assert.equal(select_refresh_batch([checked], NOW, limits).batch.length, 0);
  });

  it('respects batch size and the remaining daily budget', () => {
    const items = ['a', 'b', 'c', 'd'].map(name => candidate('domain', `${name}.example`));
    const byBatch = select_refresh_batch(items, NOW, limits);
    assert.equal(byBatch.batch.length, 2);
    assert.equal(byBatch.budgetExhausted, false, 'batch size alone is not the budget');
    const byBudget = select_refresh_batch(items, NOW, { ...limits, remainingBudget: 1 });
    assert.equal(byBudget.batch.length, 1);
    assert.equal(byBudget.budgetExhausted, true);
    const empty = select_refresh_batch(items, NOW, { ...limits, remainingBudget: 0 });
    assert.deepEqual(empty.batch, []);
    assert.equal(empty.budgetExhausted, true);
    assert.equal(select_refresh_batch([], NOW, { ...limits, remainingBudget: 0 }).budgetExhausted, false);
  });

  it('marks email as unsupported and rejected values as invalid, once, outside the batch', () => {
    const email = candidate('email', 'someone@example.com');
    const privateIp = candidate('ip', '10.1.2.3');
    const reserved = candidate('ip', '127.0.0.1');
    const unknownType = candidate('url', 'https://example.com');
    const markedEmail = candidate('email', 'other@example.com', HOUR, DAY, 'unsupported');
    const markedInvalid = candidate('ip', '192.168.0.1', HOUR, DAY, 'invalid');
    const plan = select_refresh_batch([email, privateIp, reserved, unknownType, markedEmail, markedInvalid], NOW, limits);
    assert.deepEqual(plan.unsupported, [email.id]);
    assert.deepEqual(plan.invalid, [privateIp.id, reserved.id, unknownType.id]);
    assert.deepEqual(plan.batch, []);
  });
});

describe('watchlist refresh settings (E6, CA8)', () => {
  it('secret: empty disables the job; shorter than 32 characters fails without the value', () => {
    for (const value of [undefined, '']) withEnv({ WATCHLIST_REFRESH_SECRET: value }, () => assert.equal(watchlistRefreshSecret(), undefined));
    withEnv({ WATCHLIST_REFRESH_SECRET: 'x'.repeat(32) }, () => assert.equal(watchlistRefreshSecret(), 'x'.repeat(32)));
    withEnv({ WATCHLIST_REFRESH_SECRET: 'short-secret-value' }, () => assert.throws(() => watchlistRefreshSecret(), (error: Error) => error.message === 'Invalid configuration: WATCHLIST_REFRESH_SECRET'));
  });
  it('limits: defaults and ranges; invalid values fail without the value', () => {
    const names = ['WATCHLIST_REFRESH_INTERVAL_SECONDS', 'WATCHLIST_REFRESH_BATCH_SIZE', 'WATCHLIST_REFRESH_DAILY_LIMIT', 'WATCHLIST_REFRESH_DEADLINE_MS'];
    withEnv(Object.fromEntries(names.map(name => [name, undefined])), () => {
      assert.deepEqual(watchlistRefreshLimits(), { intervalMs: DAY, batchSize: 2, dailyLimit: 100, deadlineMs: 27000 });
    });
    for (const [name, value] of [['WATCHLIST_REFRESH_INTERVAL_SECONDS', '60'], ['WATCHLIST_REFRESH_BATCH_SIZE', '51'], ['WATCHLIST_REFRESH_DAILY_LIMIT', '0'], ['WATCHLIST_REFRESH_DEADLINE_MS', 'abc'], ['WATCHLIST_REFRESH_DEADLINE_MS', '300000']]) {
      withEnv({ [name]: value }, () => assert.throws(() => watchlistRefreshLimits(), (error: Error) => error.message === `Invalid configuration: ${name}` && !error.message.includes(value)));
    }
  });
});
