// SPEC-FDE 012 — pure rules of the report page (E4) and of the watchlist button (E5).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRINT_UNAVAILABLE, confidenceLabel, emailNotice, openPrintDialog, filtersLabel, itemMarks, originNote, reportDocumentTitle, reportHref, reportUnavailableReason,
  resultLabel, selectionError, sourceLabels, summaryLines, toggleAll, toggleType, truncationNotice, typesFromParam, typesQuery
} from '../../src/frontend/src/lib/watchlist-report';

describe('type filter (E4)', () => {
  it('preselects from ?types= and falls back to all', () => {
    assert.deepEqual(typesFromParam('hash'), ['hash']);
    assert.deepEqual(typesFromParam('hash,IP'), ['ip', 'hash']);
    for (const raw of [null, '', 'all', 'email', 'x,y']) assert.deepEqual(typesFromParam(raw), ['ip', 'domain', 'hash'], String(raw));
  });
  it('sends "all" for the three types and a canonical list otherwise', () => {
    assert.equal(typesQuery(['hash', 'domain', 'ip']), 'all');
    assert.equal(typesQuery(['hash', 'ip']), 'ip,hash');
  });
  it('"Todos" checks all or clears all; one type toggles alone', () => {
    assert.deepEqual(toggleAll(['ip']), ['ip', 'domain', 'hash']);
    assert.deepEqual(toggleAll(['ip', 'domain', 'hash']), []);
    assert.deepEqual(toggleType(['ip', 'hash'], 'domain'), ['ip', 'domain', 'hash']);
    assert.deepEqual(toggleType(['ip', 'hash'], 'ip'), ['hash']);
  });
  it('requires at least one type before calling the API', () => {
    assert.equal(selectionError([]), 'Selecione pelo menos um tipo.');
    assert.equal(selectionError(['ip']), null);
  });
  it('describes the filters in the header', () => {
    assert.equal(filtersLabel(['ip', 'domain', 'hash']), 'Todos (IP, Domínio, Hash)');
    assert.equal(filtersLabel(['hash', 'ip']), 'IP, Hash');
  });
});

describe('item texts (E4, CA8)', () => {
  it('shows band and score, and never 0 for missing data', () => {
    assert.deepEqual(resultLabel({ reportStatus: 'assessed', threatScore: 84.6, riskLevel: 'HIGH' }), { text: 'Alto · 85', tone: 'risk-high' });
    assert.deepEqual(resultLabel({ reportStatus: 'stale', threatScore: 0, riskLevel: 'LOW' }), { text: 'Baixo · 0', tone: 'risk-low' });
    assert.deepEqual(resultLabel({ reportStatus: 'no_data', threatScore: null, riskLevel: null }), { text: 'Sem dados', tone: 'neutral' });
    assert.deepEqual(resultLabel({ reportStatus: 'assessed', threatScore: null, riskLevel: 'HIGH' }), { text: 'Sem dados', tone: 'neutral' });
    assert.equal(resultLabel({ reportStatus: 'invalid', threatScore: null, riskLevel: null }).text, 'Indicador não pode ser consultado');
  });
  it('confidence and sources fall back to "—"/null, never 0%', () => {
    assert.equal(confidenceLabel(79.6), '80%');
    assert.equal(confidenceLabel(null), '—');
    assert.deepEqual(
      sourceLabels([{ name: 'ABUSEIPDB', status: 'ok' }, { name: 'SHODAN', status: 'not_configured' }, { name: 'VIRUSTOTAL', status: 'ok' }, { name: 'GREYNOISE', status: 'not_configured' }, { name: 'NEW', status: 'weird' }]),
      ['Consultada: AbuseIPDB, VirusTotal', 'Não configurada: Shodan, GreyNoise', 'weird: NEW']
    );
    assert.equal(sourceLabels(null), null);
  });
  it('marks stale and partial results and explains the refresh origin', () => {
    assert.deepEqual(itemMarks({ stale: true, partial: true, reportStatus: 'stale' }), ['Desatualizado', 'Parcial']);
    assert.deepEqual(itemMarks({ stale: false, partial: false, reportStatus: 'assessed' }), []);
    assert.match(originNote({ origin: 'refresh' })!, /reavaliação agendada/);
    assert.equal(originNote({ origin: 'cache' }), null);
  });
});

describe('header and notices (E4)', () => {
  it('announces truncation and email items left out', () => {
    assert.equal(truncationNotice({ truncated: true, limit: 200, totalMatching: 340 }), '200 de 340 itens; refine o filtro.');
    assert.equal(truncationNotice({ truncated: false, limit: 200, totalMatching: 3 }), null);
    assert.match(emailNotice(1)!, /^1 item de email ficou fora/);
    assert.match(emailNotice(2)!, /^2 itens de email ficaram fora/);
    assert.equal(emailNotice(0), null);
  });
  it('lists totals with "Sem dados" apart from low risk', () => {
    const lines = summaryLines({ byType: { ip: 1, domain: 0, hash: 0 }, byRisk: { LOW: 2, SUSPICIOUS: 0, HIGH: 1, CRITICAL: 0 }, noData: 3, invalid: 1 });
    assert.deepEqual(lines, [{ label: 'Baixo', value: 2 }, { label: 'Suspeito', value: 0 }, { label: 'Alto', value: 1 }, { label: 'Crítico', value: 0 }, { label: 'Sem dados', value: 3 }, { label: 'Não consultáveis', value: 1 }]);
  });
  it('uses the local date in the document title (PDF file name)', () => {
    assert.equal(reportDocumentTitle(new Date(2026, 10, 30, 23, 59)), 'KapiTrace - relatório da watchlist - 2026-11-30');
  });
});

describe('watchlist button (E5)', () => {
  it('links with the screen filter', () => {
    assert.equal(reportHref('hash'), '/dashboard/relatorio?types=hash');
    assert.equal(reportHref('all'), '/dashboard/relatorio');
  });
  it('is disabled for an empty list or only email items', () => {
    assert.equal(reportUnavailableReason([]), 'A watchlist está vazia.');
    assert.match(reportUnavailableReason([{ itemType: 'email' }])!, /email/);
    assert.equal(reportUnavailableReason([{ itemType: 'email' }, { itemType: 'ip' }]), null);
  });
});

describe('openPrintDialog (E4)', () => {
  it('calls print on the target and reports when it is missing or blocked', () => {
    let calls = 0;
    const target = { print() { calls++; } };
    assert.equal(openPrintDialog(target), null);
    assert.equal(calls, 1);
    assert.equal(openPrintDialog({}), PRINT_UNAVAILABLE);
    assert.equal(openPrintDialog({ print: () => { throw new Error('blocked'); } }), PRINT_UNAVAILABLE);
  });
});
