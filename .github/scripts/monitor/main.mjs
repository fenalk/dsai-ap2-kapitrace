// Entry point of the Monitor workflow (SPEC-FDE 011, D1). Logic lives in run.mjs and health.mjs (unit-tested).
import { createIssues, runMonitor } from './run.mjs';

const url = process.env.MONITOR_HEALTH_URL?.trim();
if (!url) {
  console.log('::notice::MONITOR_HEALTH_URL não configurada; monitor desligado.');
} else {
  let parsed;
  try { parsed = new URL(url); } catch { parsed = null; }
  if (!parsed || parsed.protocol !== 'https:') { console.error('MONITOR_HEALTH_URL inválida (precisa ser https).'); process.exit(1); }
  const runUrl = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  const issues = createIssues({ token: process.env.GITHUB_TOKEN, repo: process.env.GITHUB_REPOSITORY });
  try { await runMonitor({ url: parsed.toString(), issues, runUrl }); }
  catch (error) { console.error(error instanceof Error && error.message.startsWith('GitHub API') ? error.message : 'Falha no monitor.'); process.exit(1); }
}
