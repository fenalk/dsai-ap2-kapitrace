#!/usr/bin/env node
// Mede tokens e custo de sessões do Claude Code a partir dos transcripts JSONL (~/.claude/projects/<projeto>/*.jsonl).
// Uso: node entrega/token-cost.mjs <arquivo.jsonl | diretório> [...]
// Cada resposta aparece em várias linhas (uma por bloco); conta-se uma vez por message.id.
// Só lê contagens de uso: nenhum conteúdo do diálogo é impresso.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// US$ por 1M tokens (tabela oficial em 2026-11). Cache write: 1,25x (5 min) e 2x (1 h) da entrada.
// ponytail: tabela fixa; atualize aqui se o preço mudar ou entrar outro modelo.
const PRICES = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

export function cost(model, u) {
  const p = PRICES[model];
  if (!p) return null;
  const w5 = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? (u.cache_creation_input_tokens ?? 0) - w5;
  return ((u.input_tokens ?? 0) * p.input + w5 * p.input * 1.25 + w1h * p.input * 2
    + (u.cache_read_input_tokens ?? 0) * p.cacheRead + (u.output_tokens ?? 0) * p.output) / 1e6;
}

export function summarize(lines) {
  const seen = new Set();
  const byModel = {};
  for (const line of lines) {
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    const m = d?.message;
    if (!m?.usage || !m.id || seen.has(m.id) || m.model === '<synthetic>') continue;
    seen.add(m.id);
    const t = byModel[m.model] ??= { calls: 0, input: 0, cacheWrite: 0, cacheRead: 0, output: 0, usd: 0, unpriced: 0 };
    t.calls++;
    t.input += m.usage.input_tokens ?? 0;
    t.cacheWrite += m.usage.cache_creation_input_tokens ?? 0;
    t.cacheRead += m.usage.cache_read_input_tokens ?? 0;
    t.output += m.usage.output_tokens ?? 0;
    const c = cost(m.model, m.usage);
    if (c === null) t.unpriced++; else t.usd += c;
  }
  return byModel;
}

const files = process.argv.slice(2).flatMap(arg =>
  statSync(arg).isDirectory() ? readdirSync(arg).filter(f => f.endsWith('.jsonl')).map(f => join(arg, f)) : [arg]);

if (files.length === 0) {
  // Autoteste sem argumentos: duplicata ignorada e preço do Opus 5.5 conferido.
  const u = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1e6 } };
  const line = JSON.stringify({ message: { id: 'a', model: 'claude-opus-5-5', usage: u } });
  const r = summarize([line, line])['claude-opus-5-5'];
  if (r.calls !== 1 || Math.abs(r.usd - (4 + 20 + 0.2 + 8)) > 1e-9) throw new Error('autoteste falhou');
  console.log('autoteste ok. Uso: node entrega/token-cost.mjs <transcript.jsonl|diretório>');
  process.exit(0);
}

const total = summarize(files.flatMap(f => readFileSync(f, 'utf8').split('\n')));
console.log('| Modelo | Chamadas | Entrada | Cache write | Cache read | Saída | Custo (US$) |\n| --- | --: | --: | --: | --: | --: | --: |');
let usd = 0;
for (const [model, t] of Object.entries(total)) {
  usd += t.usd;
  console.log(`| ${model} | ${t.calls} | ${t.input} | ${t.cacheWrite} | ${t.cacheRead} | ${t.output} | ${t.usd.toFixed(2)}${t.unpriced ? ` (+${t.unpriced} sem preço)` : ''} |`);
}
console.log(`\nTotal: US$ ${usd.toFixed(2)} em ${files.length} transcript(s).`);
