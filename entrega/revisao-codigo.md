# Relatório de revisão do código gerado

**Escopo:** diff `hug0mgs/dsai-ap1-kapitrace@main` (`2f8be88`) → `fenalk/dsai-ap2-kapitrace@main` (`12d5ec3`): 183 commits, 188 arquivos, +17.619 / −2.794 linhas. Código de aplicação: 52 arquivos de backend/CI (+2.699) e ~50 de frontend (+3.858). O restante é SPEC, testes e registros de sessão.
**Data:** 2026-11-30 · **Revisor:** Claude Code (Opus 5.5), revisão de leitura + execução local.

## 1. Verificação executada

| Verificação | Resultado |
| --- | --- |
| `npm run test:unit` | **220/220 passam** (60 suítes, 3,2 s) |
| `npm run check:secrets` | passa (263 arquivos rastreados) |
| `npm --prefix src/backend run build` (`tsc`) | passa |
| `npm --prefix src/frontend run lint` / `build` | passam |
| `test:integration` | **109/109 passam** (15 suítes, 28,7 s; PostgreSQL 16 descartável), rodado depois da PR #10 na máquina de desenvolvimento |
| `test:e2e` | não concluído localmente: o `next dev` da própria máquina já ocupava a pasta do frontend e o Next.js 16 recusa um segundo servidor (falha de ambiente, não do código). Coberto pelo CI: o último `main` do fork (`Merge PR #96`) passou nos 7 checks obrigatórios, inclusive `e2e` |

## 2. O que foi revisado

Leitura completa de: `app.ts`, `auth.controller.ts` (diff), `middleware/login-limit.ts`, `lookup.controller.ts`, `lookup.service.ts`, `intelligence.service.ts` (diff), `history/*`, `watchlist-refresh.*`, `monitoring/cache-cleanup.ts`, `vercel.json`, as duas migrations novas e os workflows `watchlist-refresh.yml`, `monitor.yml` e `ai-review.yml`. Frontend revisado por amostragem (estrutura, `lib/api.ts`, `lib/session.ts`) e coberto pelo lint/build.

## 3. Pontos fortes

- **Segurança bem tratada no que é novo:** comparação de segredos em tempo constante sobre hashes (`timingSafeEqual(sha256, sha256)`); login com hash fictício para igualar o tempo de resposta quando o e-mail não existe (anti-enumeração); logs só com categoria do erro, nunca indicador, URL ou erro bruto do Prisma.
- **Rotas internas desligadas por padrão:** sem `CRON_SECRET` / `WATCHLIST_REFRESH_SECRET`, as rotas respondem 404; os workflows agendados só avisam e saem sem as variáveis.
- **Revisão por IA fail-closed:** `workflow_run` executa o revisor da branch padrão, o PR é lido como texto, e o job com a chave não tem permissão de escrita.
- **Princípio "não fabricar reputação" preservado:** `threatScore` nulo nunca é gravado em cache; histórico grava `null` para `unavailable`.
- **Migrations aditivas** com RLS e `REVOKE` para `anon`/`authenticated`, no mesmo padrão das anteriores.
- **Rastreabilidade:** cada mudança tem SPEC, issue e PR; commits com trailers `Agent:`/`Spec:`.

## 4. Achados

Severidade: **Alta** = risco real em produção · **Média** = deve entrar no backlog · **Baixa** = melhoria/nit.

| # | Sev. | Local | Achado | Recomendação |
| --- | --- | --- | --- | --- |
| 1 | Média | `middleware/login-limit.ts`, `middleware/lookup-limit.ts`, `lookup.service.ts` (`pending`) | Limite de tentativas de login, limite de lookup e single-flight vivem **na memória de cada instância**. Na Vercel (serverless), cada instância tem seus contadores: o limite efetivo de 5 falhas por conta multiplica-se pelo número de instâncias quentes. Foi aceito na D1 da SPEC-FDE 009, mas segue sendo o principal risco de força bruta. | Mover os contadores para o PostgreSQL (mesmo padrão do `JobLease`, `INSERT … ON CONFLICT`) ou um KV, quando houver tráfego real. |
| 2 | Média | `history.service.ts`, `cache-cleanup.ts` | `AuditLog` cresce sem limite: toda consulta autenticada grava uma linha (inclusive hit de cache) e a limpeza diária só cobre `IpCache`/`DomainCache`/`HashCache`. A SPEC-FDE 014 deixou a retenção fora do escopo. | SPEC de retenção (ex.: 90 dias) estendendo o cron de limpeza. |
| 3 | Média | `lookup.controller.ts` | A gravação do histórico é `await` dentro da requisição: cada lookup ganha uma escrita síncrona no banco no caminho crítico. É intencional (a Vercel pode parar o trabalho após a resposta) e a falha é engolida, mas a latência soma. | Aceitável hoje; se a latência importar, usar `waitUntil` da Vercel. |
| 4 | Baixa | `prisma/migrations/20261130000100_*` | Duas migrations com **o mesmo timestamp** (`provider_health` e `watchlist_refresh`). A ordem depende do sufixo alfabético. Funciona, mas é frágil. Já aplicadas: não renomear. | Nas próximas, usar timestamps distintos. |
| 5 | Baixa | `watchlist-refresh.route.ts` × `cache-cleanup.ts` | Verificação de segredo Bearer **duplicada** com pequenas diferenças (`'Not found'` × `'Not Found'`; só uma trata exceção do config). | Reusar um único middleware `requireSecret(getter)`. |
| 6 | Baixa | `watchlist-refresh.service.ts` (`usedBudget`) | Item reavaliado a partir do **cache** (sem chamar provedor) também consome o orçamento diário. É conservador (nunca estoura a cota), mas reduz o número de reavaliações reais. | Contar só `source: 'api'`, se o orçamento ficar apertado. |
| 7 | Baixa | `watchlist-refresh.service.ts` | `findMany` sem filtro lê **toda** a watchlist a cada 30 min para escolher o lote. O(n) em memória. | Irrelevante na escala atual; filtrar por `lastCheckedAt` no SQL se passar de milhares de itens. |
| 8 | Baixa | `app.ts` | Sem `CORS_ORIGINS`, o CORS é `*`. Não há credenciais por cookie (token vai no header), então o impacto é baixo, mas a produção deve definir a variável. | Garantir `CORS_ORIGINS` no deploy (está no checklist de passagem). |

**Sem achados de severidade alta.** Não foi encontrado vazamento de segredo, injeção SQL (as queries brutas usam template tags do Prisma, parametrizadas) nem quebra das regras do ThreatScore.

## 5. Pendências herdadas (já documentadas no repositório)

- Senha exige só 8 caracteres, contra a §4.1 da SPEC de 2026-10-01 (divergência registrada em `SPEC/README.md`).
- Sem revogação de token: JWT vale até 24 h após exclusão do usuário.
- Sessão só em memória: recarregar a página desloga (decisão do cliente, issue #21).
- `authorize()` (RBAC) existe mas nenhuma rota usa.
- Validações manuais pendentes: SPEC-FDE 002 (CA8), 003, 006 (seção 8), 010 (CA12), 013 (CA5).

## 6. Conclusão

Código **apto para merge** no repositório original. Os achados 1 e 2 devem virar issues antes de tráfego real; os demais são melhorias. Nenhum bloqueia a entrega.
