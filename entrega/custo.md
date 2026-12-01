# Custo de uso medido

Data da medição: 2026-11-30. Moeda: US$. Preços: tabela pública da Anthropic em 2026-11 (Claude Opus 5.5: US$ 4 por 1M tokens de entrada, US$ 20 de saída, US$ 0,20 de leitura de cache; escrita de cache a 1,25× a entrada com TTL de 5 min ou 2× com TTL de 1 h).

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

## 4. Não medido: sessões de desenvolvimento do FDE

As 11 sessões do Claude Code registradas em `prompts/sessoes/*-claude*.md` (2026-11-17 a 2026-11-30, 271 KB de diálogo exportado) foram executadas em outra máquina. Os transcripts JSONL com o campo `usage` ficam no `~/.claude/projects/` dessa máquina e não estão no repositório. Os `.md` exportados não trazem contagem de tokens. Por isso **não há número medido** para elas aqui, e não foi feita estimativa a partir do tamanho do texto: o contexto reenviado a cada chamada domina o custo e não aparece no diálogo exportado.

**Para fechar o número**, quem executou as sessões roda na própria máquina:

```bash
node entrega/token-cost.mjs ~/.claude/projects/<pasta-do-projeto-kapitrace>/
```

e acrescenta a tabela nesta seção. Se a assinatura for um plano (Pro/Max), o valor em dólar é o **custo equivalente na API**, não a cobrança real.

## 5. Custo de operação em produção

Não medido: os planos das contas não estão registrados no repositório (CA5 da SPEC-FDE 013 segue pendente na issue #33). O que o código consome:

| Serviço | Consumo gerado pelo sistema |
| --- | --- |
| 7 provedores de threat intelligence | 1 chamada por provedor aplicável a cada lookup sem cache (cache de 24 h); reconsulta da watchlist limitada a 100 indicadores/dia |
| Vercel | backend como função (até 30 s), frontend estático, 1 cron diário de limpeza |
| Supabase (PostgreSQL) | cache, usuários, watchlist e `AuditLog` (cresce sem retenção, ver achado 2 da revisão) |
| GitHub Actions | CI por PR, revisão por IA, monitor a cada 15 min, reconsulta a cada 30 min (repositório público) |
| DeepSeek | 1 chamada por PR elegível (seção 3) |
