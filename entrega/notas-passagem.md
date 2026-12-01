# Notas de passagem para o cliente

Traz de volta ao repositório original todo o ciclo FDE feito no fork `fenalk/dsai-ap2-kapitrace` (183 commits, SPEC-FDE 001–015) e a documentação de entrega em `entrega/`.

## O que mudou

**Backend**
- Consulta real aos 7 provedores, com `not_configured`/`not_found` sem tornar o resultado parcial (SPEC-FDE 001, 013).
- Login: limite de falhas por conta e por IP (429 + `Retry-After`) e tempo de resposta igual para e-mail inexistente (007). Cadastro com limites de tamanho (003).
- Histórico: cada consulta autenticada é gravada em `AuditLog`; `GET /api/history` (014).
- Watchlist: reconsulta agendada (`POST /api/internal/watchlist/refresh`, protegido por segredo, lease no banco, orçamento diário) e relatório em PDF (010, 012).
- Monitoramento: `/health` verifica banco e provedores; limpeza diária de cache vencido (`GET /api/internal/cache-cleanup`, Vercel Cron) (011).
- Deploy na Vercel (`src/backend/vercel.json`, `api/index.ts`); CORS e `trust proxy` configuráveis (009).

**Frontend**
- Nova fundação visual e navegação (`(app)/`: consulta, watchlist, relatório, histórico), mensagens de erro de login/cadastro, acessibilidade (002, 003, 006, 015).

**Banco** (2 migrations novas, só aditivas)
- `20261130000100_provider_health`: tabela `ProviderHealth`.
- `20261130000100_watchlist_refresh`: 4 colunas novas em `Watchlist` + tabela `JobLease`.

**CI/automação** (`.github/`)
- `ci.yml`: 7 checks (secrets, unit, integration, build-backend, frontend, e2e, security).
- `ai-review.yml`: revisão por IA (DeepSeek) e merge automático fail-closed.
- `monitor.yml` (15 min) e `watchlist-refresh.yml` (30 min).

**Documentação**: `SPEC/` (índice + SPEC-FDE 001–015), `AGENTS.md`, `FDE/investigacao.md`, `prompts/sessoes/`, `entrega/`.

## Para ligar no repositório original

Nada é ativado sozinho: sem as variáveis abaixo, as rotas internas respondem 404 e os workflows agendados só avisam e saem.

| Onde | Nome | Para quê |
| --- | --- | --- |
| Backend (`.env`/Vercel) | `JWT_SECRET` (≥ 32), `DATABASE_URL`, `DIRECT_URL` | obrigatórios |
| Backend | chaves dos 7 provedores (ver `.env.example`) | consultas reais |
| Backend | `CORS_ORIGINS`, `TRUST_PROXY=1` (Vercel) | produção |
| Backend | `CRON_SECRET`, `WATCHLIST_REFRESH_SECRET` | rotas internas |
| GitHub (variables) | `KAPITRACE_API_URL`, `MONITOR_HEALTH_URL` | jobs agendados |
| GitHub (secrets) | `WATCHLIST_REFRESH_SECRET`, `DEEPSEEK_API_KEY` | reconsulta e revisão por IA |

Depois do merge: `cd src/backend && npm install && npm run db:deploy && npm run db:check`.

## Rollback

1. **Código:** a PR entra como merge commit. O merge da PR #10 é o `44b7d61`: desfazer com `git revert -m 1 44b7d61` e push no `main` (ou o botão "Revert" da PR no GitHub).
2. **Banco:** não precisa desfazer. As migrations só criam tabelas/colunas; o código antigo as ignora. Se quiser remover mesmo assim, rodar **depois** do revert do código:
   ```sql
   DROP TABLE "JobLease"; DROP TABLE "ProviderHealth";
   ALTER TABLE "Watchlist" DROP COLUMN "lastCheckedAt", DROP COLUMN "lastStatus", DROP COLUMN "lastThreatScore", DROP COLUMN "lastRiskLevel";
   DELETE FROM "_prisma_migrations" WHERE migration_name LIKE '20261130000100_%';
   ```
   As linhas gravadas em `AuditLog` (`action = 'lookup'`) podem ficar; o código antigo não as lê.
3. **Automação:** desativar `Monitor`, `Reconsulta da watchlist` e `AI Review` em *Actions → workflow → Disable*, ou apagar as variáveis/secrets acima.
4. **Deploy:** na Vercel, *Deployments → deployment anterior → Promote to Production*.

## Custo em tokens

Detalhes e script de medição em `entrega/custo.md`.

| Item | Tokens | US$ |
| --- | --- | --- |
| Sessão de entrega (revisão, custo, relatórios, PR): Claude Opus 5.5, medido | 3.299.286 (60 entrada, 157.325 escrita de cache, 3.118.478 leitura de cache, 23.423 saída) | 2,35 |
| Revisão por IA no CI (DeepSeek, 87 revisões, teto) | ≤ 2,7 M entrada + 0,36 M saída | < 1,00 |
| Sessões de desenvolvimento FDE (28 transcripts do Claude Code, 2026-11-17 a 2026-11-30): Claude Opus 5.5, medido | 304.315.368 (4.272 entrada, 4.491.423 escrita de cache, 298.149.701 leitura de cache, 1.669.972 saída) | 128,98 |
| **Total Claude Code (desenvolvimento + entrega)** | **≈ 307,6 M** | **131,33** |
| Sessões fora do Claude Code (DeepSeek em 2026-11-03, Copilot em 2026-11-17) | não medido: as ferramentas não deixaram contagem de uso | — |

## Pendências conhecidas

Validações manuais das SPECs 002, 003, 006, 010 e 013; limites de taxa por instância serverless e `AuditLog` sem retenção (achados 1 e 2 de `entrega/revisao-codigo.md`); sessão persistente aguarda decisão do cliente (issue #21 do fork).
