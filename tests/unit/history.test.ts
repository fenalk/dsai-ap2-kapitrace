// SPEC-FDE 014 — lookup history details and the limit parameter (CA5). Pure: no database.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { build_history_details, parse_history_details, parse_history_limit } from '../../src/backend/src/modules/history/history';

describe('build_history_details (E1)', () => {
  it('keeps only the allowed fields', () => {
    const details = build_history_details({ type: 'ip', indicator: '8.8.8.8', result: 'assessed', source: 'api', threatScore: 12, riskLevel: 'LOW', sources: [{ name: 'X' }], clientIp: '1.2.3.4' } as never);
    assert.deepEqual(Object.keys(details).sort(), ['indicator', 'result', 'riskLevel', 'source', 'threatScore', 'type']);
    assert.deepEqual(details, { type: 'ip', indicator: '8.8.8.8', result: 'assessed', source: 'api', threatScore: 12, riskLevel: 'LOW' });
  });
  it('never invents a score: missing metric and unavailable keep null', () => {
    assert.deepEqual(build_history_details({ type: 'hash', indicator: 'abc', result: 'insufficient_data', source: 'api', threatScore: null, riskLevel: null }), { type: 'hash', indicator: 'abc', result: 'insufficient_data', source: 'api', threatScore: null, riskLevel: null });
    assert.deepEqual(build_history_details({ type: 'domain', indicator: 'example.com', result: 'unavailable', source: 'cache', threatScore: 50, riskLevel: 'HIGH' }), { type: 'domain', indicator: 'example.com', result: 'unavailable', source: null, threatScore: null, riskLevel: null });
    assert.equal(build_history_details({ type: 'ip', indicator: '8.8.8.8', result: 'assessed', threatScore: 150, riskLevel: 'LOW' }).threatScore, null);
  });
});

describe('parse_history_details (E2)', () => {
  it('reads a valid entry back and drops unknown fields', () => {
    const raw = JSON.stringify({ type: 'ip', indicator: '8.8.8.8', result: 'stale', source: 'cache', threatScore: 30, riskLevel: 'LOW', extra: 'x' });
    assert.deepEqual(parse_history_details(raw), { type: 'ip', indicator: '8.8.8.8', result: 'stale', source: 'cache', threatScore: 30, riskLevel: 'LOW' });
  });
  it('returns null for anything that is not a history entry', () => {
    for (const raw of [null, '', '{broken', '[]', '"x"', JSON.stringify({ type: 'email', indicator: 'a', result: 'assessed' }), JSON.stringify({ type: 'ip', indicator: '', result: 'assessed' }), JSON.stringify({ type: 'ip', indicator: '1.1.1.1', result: 'weird' })]) {
      assert.equal(parse_history_details(raw), null, String(raw));
    }
  });
});

describe('parse_history_limit (E2)', () => {
  it('defaults to 50 and accepts 1 to 100', () => {
    assert.equal(parse_history_limit(undefined), 50);
    assert.equal(parse_history_limit('1'), 1);
    assert.equal(parse_history_limit('100'), 100);
  });
  it('refuses anything else', () => {
    for (const raw of ['0', '101', '-1', '1.5', 'abc', '', ['10', '20']]) assert.equal(parse_history_limit(raw), null, JSON.stringify(raw));
  });
});
