// Scheduled /health monitor (SPEC/SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md, D1 option A).
// Opens an issue labelled `monitoramento` after a confirmed problem and closes it on recovery.
// Logs and issues carry only the summary from health.mjs: never the response body, headers or the token.
import { setTimeout as delay } from 'node:timers/promises';
import { ISSUE_TITLE, LABEL, classify_health, decide_alert, needs_confirmation, render_close, render_open } from './health.mjs';

const PROBE_TIMEOUT_MS = 20_000;
const API = 'https://api.github.com';

export async function probe(url, fetchImpl = globalThis.fetch) {
  try {
    const response = await fetchImpl(url, { headers: { accept: 'application/json', 'user-agent': 'kapitrace-monitor' }, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS), redirect: 'error' });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    return { httpStatus: response.status, body };
  } catch (error) {
    return { error: error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network' };
  }
}

export function createIssues({ token, repo, fetchImpl = globalThis.fetch }) {
  if (!token) throw new Error('GITHUB_TOKEN ausente');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) throw new Error('GITHUB_REPOSITORY inválido');
  async function call(method, route, body) {
    const response = await fetchImpl(`${API}/repos/${repo}${route}`, {
      method,
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'x-github-api-version': '2022-11-28', 'user-agent': 'kapitrace-monitor', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    // Only method, route and status: never headers or bodies.
    if (!response.ok && !(method === 'POST' && route === '/labels' && response.status === 422)) throw new Error(`GitHub API ${method} ${route} -> HTTP ${response.status}`);
    return response.status === 204 ? null : response.json();
  }
  return {
    async findOpen() {
      const issues = await call('GET', `/issues?state=open&labels=${encodeURIComponent(LABEL)}&per_page=10`);
      return issues.find(issue => !issue.pull_request && issue.title === ISSUE_TITLE) ?? null;
    },
    // 422 = label already exists.
    ensureLabel: () => call('POST', '/labels', { name: LABEL, color: 'B60205', description: 'Alerta do monitor do /health (SPEC-FDE 011)' }),
    open: body => call('POST', '/issues', { title: ISSUE_TITLE, body, labels: [LABEL] }),
    async close(number, body) {
      // Close first: if the comment fails, the issue is still closed and the next run does nothing.
      await call('PATCH', `/issues/${number}`, { state: 'closed', state_reason: 'completed' });
      await call('POST', `/issues/${number}/comments`, { body });
    },
  };
}

export async function runMonitor({ url, issues, runUrl, fetchImpl = globalThis.fetch, wait = () => delay(60_000), now = () => new Date(), log = console.log }) {
  const first = classify_health(await probe(url, fetchImpl));
  log(`Primeira verificação: healthy=${first.healthy} status=${first.status}`);
  let second;
  if (needs_confirmation(first)) {
    await wait();
    second = classify_health(await probe(url, fetchImpl));
    log(`Confirmação: healthy=${second.healthy} status=${second.status}`);
  }
  const current = second ?? first;
  const open = await issues.findOpen();
  const action = decide_alert(first, second, Boolean(open));
  if (action === 'open') { await issues.ensureLabel(); await issues.open(render_open(current, runUrl, now())); }
  if (action === 'close') await issues.close(open.number, render_close(current, runUrl, now()));
  log(`Ação: ${action}`);
  return action;
}
