// SPEC/SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md, E5/D1: pure alert rules for the /health monitor.
// Only allowlisted enum values and provider names ever reach an issue: never the raw body, headers or secrets.

export const LABEL = 'monitoramento';
export const ISSUE_TITLE = '[monitoramento] KapiTrace com problema';
const STATUS = ['ok', 'degraded', 'unavailable'];
const DATABASE = ['ok', 'unavailable'];
const PROVIDER = /^[a-z]{2,16}$/;

/**
 * Pure: summary of one /health probe. `probe` is { httpStatus, body } or { error: 'timeout' | 'network' }.
 * Healthy only for HTTP 200 with status "ok".
 */
export function classify_health(probe) {
  if (!probe || probe.error) return { healthy: false, status: probe?.error === 'timeout' ? 'timeout' : 'unreachable', database: 'unknown', degraded: [] };
  const body = typeof probe.body === 'object' && probe.body !== null ? probe.body : {};
  const status = STATUS.includes(body.status) ? body.status : 'invalid';
  const database = DATABASE.includes(body.database) ? body.database : 'unknown';
  const providers = typeof body.providers === 'object' && body.providers !== null ? body.providers : {};
  const degraded = Object.entries(providers).filter(([name, state]) => PROVIDER.test(name) && state === 'degraded').map(([name]) => name).sort();
  const httpStatus = Number.isInteger(probe.httpStatus) ? probe.httpStatus : 0;
  return { healthy: httpStatus === 200 && status === 'ok', status, database, degraded, httpStatus };
}

/**
 * Pure: what to do after two probes one minute apart (E5: one isolated failure does not alert).
 * Returns 'open' (problem confirmed, no open issue), 'close' (recovered, issue open) or 'none'.
 */
export function decide_alert(first, second, hasOpenIssue) {
  const confirmedProblem = !first.healthy && second !== undefined && !second.healthy;
  const recovered = first.healthy || (second !== undefined && second.healthy);
  if (confirmedProblem && !hasOpenIssue) return 'open';
  if (recovered && hasOpenIssue) return 'close';
  return 'none';
}

/** Pure: the second probe is needed only when the first one failed. */
export const needs_confirmation = first => !first.healthy;

function describe(summary) {
  const lines = [`- Status: \`${summary.status}\``, `- Banco: \`${summary.database}\``];
  if (summary.httpStatus) lines.push(`- HTTP: \`${summary.httpStatus}\``);
  if (summary.degraded.length) lines.push(`- Provedores com falhas seguidas: ${summary.degraded.map(name => `\`${name}\``).join(', ')}`);
  return lines.join('\n');
}

export function render_open(summary, runUrl, now) {
  return [
    `O monitor encontrou problema no \`/health\` do backend em duas verificações seguidas (${now.toISOString()}).`,
    '',
    describe(summary),
    '',
    'O que fazer: conferir os logs da função na Vercel (eventos `health` e `lookup`) e o painel do Supabase. Esta issue é fechada sozinha quando o `/health` voltar a responder `ok`.',
    '',
    `Execução: ${runUrl}`,
    '',
    '_SPEC-FDE 011 (E5). Aberta automaticamente pelo workflow Monitor._',
  ].join('\n');
}

export function render_close(summary, runUrl, now) {
  return [`O \`/health\` voltou a responder \`ok\` (${now.toISOString()}).`, '', describe(summary), '', `Execução: ${runUrl}`].join('\n');
}
