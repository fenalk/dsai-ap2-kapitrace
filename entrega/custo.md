# Custo de uso medido

Data da medição: 2026-11-30 (seção 4 medida depois da PR #10, na máquina onde as sessões de desenvolvimento rodaram). Moeda: US$. Preços: tabela pública da Anthropic em 2026-11 (Claude Opus 5.5: US$ 4 por 1M tokens de entrada, US$ 20 de saída, US$ 0,20 de leitura de cache; escrita de cache a 1,25× a entrada com TTL de 5 min ou 2× com TTL de 1 h).

## 1. Como medir

```bash
node entrega/token-cost.mjs                                  # autoteste
node entrega/token-cost.mjs ~/.claude/projects/<projeto>/    # todos os transcripts do projeto
node entrega/token-cost.mjs ~/.claude/projects/<projeto>/<sessao>.jsonl
```

O script lê o campo `usage` que o Claude Code grava em cada resposta do transcript JSONL, conta cada `message.id` uma só vez (a mesma resposta aparece em várias linhas) e aplica a tabela de preços. Ele não imprime nenhum conteúdo do diálogo.

## 2. Medido: sessão de entrega (esta sessão)

Revisão do código, medição de custo, relatórios e PR de passagem. Transcript `297facef-….jsonl`, medido logo antes do commit:

| Modelo | Chamadas | Entrada | Cache write | Cache read | Saída | Custo (US$) |
| --- | --: | --: | --: | --: | --: | --: |
| claude-opus-5-5 | 30 | 60 | 157325 | 3118478 | 23423 | 2.35 |

Total: US$ 2.35 em 1 transcript(s).

Medição tirada antes do commit e da abertura da PR; as poucas chamadas seguintes ficam fora.

Quase todo o volume é **leitura de cache** (o contexto é reenviado a cada chamada e cobrado a 5% do preço de entrada). O custo, porém, vem principalmente da **escrita de cache** e da **saída**.

## 3. Revisão automática por IA no CI (DeepSeek)

| Item | Valor |
| --- | --- |
| Execuções do workflow `AI Review` no fork | 151 (87 `success`, 64 `skipped` sem chamada ao modelo) |
| Chamadas ao modelo `deepseek-chat` | ≤ 87 (até 2 tentativas cada, só em erro) |
| Entrada por chamada (teto) | diff ≤ 120 KB (`LIMITS.maxDiffBytes`) ≈ 30 mil tokens + ~1 mil de instruções |
| Saída por chamada (teto) | `max_tokens: 4096` |
| **Teto de tokens** | ≈ 2,7 M de entrada + 0,36 M de saída |
| **Teto de custo** | **< US$ 1** (preços de lista do `deepseek-chat` em 2026; conferir na fatura da DeepSeek) |

É um teto, não a medição: `deepseek.mjs` descarta o campo `usage` da resposta. Para medir de fato, basta registrar `payload.usage` no log do job (só contagens, sem conteúdo).

## 4. Medido: sessões de desenvolvimento do FDE

Medido na máquina onde as sessões rodaram, com o mesmo script, sobre todos os transcripts JSONL da pasta do projeto em `~/.claude/projects/` (excluída a sessão que fez esta medição, US$ 0,51). Não há transcripts de subagentes; todas as chamadas foram ao Claude Opus 5.5.

```bash
node entrega/token-cost.mjs ~/.claude/projects/<pasta-do-projeto-kapitrace>/*.jsonl
```

| Modelo | Chamadas | Entrada | Cache write | Cache read | Saída | Custo (US$) |
| --- | --: | --: | --: | --: | --: | --: |
| claude-opus-5-5 | 1780 | 4272 | 4491423 | 298149701 | 1669972 | 128.98 |

Total: US$ 128.98 em 28 transcript(s).

Por dia (data do início de cada transcript, horário de Brasília):

| Dia | Transcripts | Chamadas | Custo (US$) |
| --- | --: | --: | --: |
| 2026-11-17 | 7 | 145 | 8,61 |
| 2026-11-18 | 6 | 249 | 18,62 |
| 2026-11-19 | 2 | 52 | 3,98 |
| 2026-11-24 | 3 | 345 | 24,81 |
| 2026-11-27 | 1 | 91 | 6,17 |
| 2026-11-29 | 3 | 326 | 19,23 |
| 2026-11-30 | 6 | 572 | 47,57 |

São 28 transcripts para 11 registros em `prompts/sessoes/*-claude*.md`: nem toda sessão foi exportada (sessões curtas, retomadas ou de verificação ficam só no transcript). O número acima cobre todas.

A **leitura de cache** é 98% dos tokens e, nas sessões longas, também a maior parcela do custo: US$ 59,63 em leitura de cache, US$ 35,93 em escrita de cache (TTL de 1 h, 2× a entrada) e US$ 33,40 em saída. Se a assinatura for um plano (Pro/Max), o valor em dólar é o **custo equivalente na API**, não a cobrança real.

**Não medido:** as sessões fora do Claude Code (DeepSeek em 2026-11-03 e Copilot em 2026-11-17, ver `prompts/sessoes/`) não deixaram contagem de uso.

### Total medido

| Item | US$ |
| --- | --: |
| Sessões de desenvolvimento (seção 4) | 128,98 |
| Sessão de entrega (seção 2) | 2,35 |
| **Total Claude Code** | **131,33** |
| Revisão por IA no CI (seção 3, teto) | < 1,00 |

## 5. Custo de operação em produção

Não medido: os planos das contas não estão registrados no repositório (CA5 da SPEC-FDE 013 segue pendente na issue #33). O que o código consome:

| Serviço | Consumo gerado pelo sistema |
| --- | --- |
| 7 provedores de threat intelligence | 1 chamada por provedor aplicável a cada lookup sem cache (cache de 24 h); reconsulta da watchlist limitada a 100 indicadores/dia |
| Vercel | backend como função (até 30 s), frontend estático, 1 cron diário de limpeza |
| Supabase (PostgreSQL) | cache, usuários, watchlist e `AuditLog` (cresce sem retenção, ver achado 2 da revisão) |
| GitHub Actions | CI por PR, revisão por IA, monitor a cada 15 min, reconsulta a cada 30 min (repositório público) |
| DeepSeek | 1 chamada por PR elegível (seção 3) |
