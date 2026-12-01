// SPEC-FDE 015 — pure rules of the lookup history page (CA1).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterHistory, historyDocumentTitle, historyFilterLabel, historyLimitNotice, historyResultLabel, historySourceLabel, historyTypeLabel, type HistoryItem } from '../../src/frontend/src/lib/history-report';

const item = (id: string, type: HistoryItem['type'], extra: Partial<HistoryItem> = {}): HistoryItem => ({ id, createdAt: '2026-11-30T12:00:00Z', type, indicator: id, result: 'assessed', source: 'api', threatScore: 10, riskLevel: 'LOW', ...extra });

describe('history page rules (CA1)', () => {
  it('filters by type keeping the API order', () => {
    const items = [item('a', 'ip'), item('b', 'hash'), item('c', 'ip')];
    assert.deepEqual(filterHistory(items, 'all').map(entry => entry.id), ['a', 'b', 'c']);
    assert.deepEqual(filterHistory(items, 'ip').map(entry => entry.id), ['a', 'c']);
    assert.deepEqual(filterHistory(items, 'domain'), []);
  });
  it('labels results without ever showing 0 for a missing metric', () => {
    assert.deepEqual(historyResultLabel({ result: 'assessed', threatScore: 84.6, riskLevel: 'HIGH' }), { text: 'Alto · 85', tone: 'risk-high' });
    // A real 0 computed from evidence is a valid score, not missing data.
    assert.deepEqual(historyResultLabel({ result: 'stale', threatScore: 0, riskLevel: 'LOW' }), { text: 'Baixo · 0', tone: 'risk-low' });
    assert.deepEqual(historyResultLabel({ result: 'insufficient_data', threatScore: null, riskLevel: null }), { text: 'Sem dados', tone: 'neutral' });
    // Even a malformed row with a score never shows one for insufficient_data.
    assert.deepEqual(historyResultLabel({ result: 'insufficient_data', threatScore: 0, riskLevel: 'LOW' }), { text: 'Sem dados', tone: 'neutral' });
    assert.deepEqual(historyResultLabel({ result: 'unavailable', threatScore: null, riskLevel: null }), { text: 'Fontes indisponíveis', tone: 'warning' });
  });
  it('labels origin, type and filter', () => {
    assert.equal(historySourceLabel('api'), 'Consulta nova');
    assert.equal(historySourceLabel('cache'), 'Do cache');
    assert.equal(historySourceLabel(null), '—');
    assert.equal(historyTypeLabel('domain'), 'Domínio');
    assert.equal(historyFilterLabel('all'), 'Todos (IP, Domínio, Hash)');
    assert.equal(historyFilterLabel('hash'), 'Hash');
  });
  it('warns only when the API limit was reached and names the PDF by local date', () => {
    assert.equal(historyLimitNotice(99), null);
    assert.equal(historyLimitNotice(100), 'Mostrando só as 100 consultas mais recentes.');
    assert.equal(historyDocumentTitle(new Date(2026, 10, 30, 23, 0)), 'KapiTrace - histórico de consultas - 2026-11-30');
  });
});
