# Índice de SPECs — KapiTrace

Fonte de requisitos do projeto (SDD). Antes de implementar algo, confira aqui qual SPEC está vigente: um arquivo isolado pode ter trechos substituídos por SPECs posteriores.

Mantido conforme a [SPEC-FDE 005](SPEC-FDE/2026-11-19-governanca-specs.md). Ao mesclar uma PR que implementa ou altera uma SPEC, atualize o status **no cabeçalho da SPEC e nesta tabela**.

## Status

| Status | Significado |
| --- | --- |
| `backlog` | Arquivo reservado, sem requisitos. **Não é requisito** e não deve ser citado como SPEC relacionada. |
| `proposta` | Requisitos escritos, aguardando aprovação de quem responde pelo repositório. |
| `aprovada` | Aprovada para implementação; código ainda não mesclado. |
| `implementada` | Código mesclado (citar PR ou commits). Pendências declaradas ficam anotadas. |
| `validada` | Implementada e com critérios de aceite conferidos, inclusive os manuais. |
| `substituída` | Todo o conteúdo foi trocado por outra SPEC. Quando só parte foi trocada, o status continua o de origem com a anotação "substituída parcialmente por". |

## SPECs com requisitos

| ID | Arquivo | Status | Issue | Implementação | Precedência |
| --- | --- | --- | --- | --- | --- |
| SPEC-2026-10-01 | [2026-10-01-threat-analyzer.md](2026-10-01-threat-analyzer.md) | implementada | — | `d046996`, `23be8bc` | Substituída parcialmente pelas três SPECs de 2026-10-06 (ver aviso no arquivo) |
| SPEC-2026-10-06-real-api | [2026-10-06-real-api-integration.md](2026-10-06-real-api-integration.md) | implementada | upstream #3 | `8f7c94c`, `da1a7d7`, `798e1d1` | Complementa a 10-01. Trecho sobre SQLite substituído pela SPEC de Supabase. Regra de `partial` (§7) alterada pela D1 da SPEC-FDE 001 |
| SPEC-2026-10-06-auth | [2026-10-06-auth-and-middleware-reactivation.md](2026-10-06-auth-and-middleware-reactivation.md) | implementada | upstream #4 | `45b94f0`, `c8caef2` | Substitui a 10-01 no acesso ao lookup (passa a exigir JWT) |
| SPEC-2026-10-06-supabase | [2026-10-06-supabase-postgresql-migration.md](2026-10-06-supabase-postgresql-migration.md) | implementada | upstream #2 | `5617970`, `f7b6901`, `ab8e372` (upstream PR #8) | Substitui SQLite em todas as SPECs anteriores |
| SPEC-FDE 001 | [SPEC-FDE/2026-11-18-consulta-indicadores-seguranca.md](SPEC-FDE/2026-11-18-consulta-indicadores-seguranca.md) | validada | #2 | PR #13; D1 (opção B): issue #17; validação manual: issue #18 | D1 resolvida (opção B). Validada com chaves reais em 2026-11-27 |
| SPEC-FDE 002 | [SPEC-FDE/2026-11-18-melhoria-mensagem-erro-login.md](SPEC-FDE/2026-11-18-melhoria-mensagem-erro-login.md) | implementada | #3 | PR #57 | Pendente: CA8 manual (contraste e 360 px) |
| SPEC-FDE 003 | [SPEC-FDE/2026-11-18-melhoria-preenchimento-cadastro.md](SPEC-FDE/2026-11-18-melhoria-preenchimento-cadastro.md) | implementada | #4 | PR #63 | Pendente: validação manual (seção 7, item 4). D1–D4 aprovadas com a recomendação (2026-11-27). Depende da 002. Muda limites de tamanho do `register` (E7). D4 (força da senha) fica para SPEC própria |
| SPEC-FDE 004 | [SPEC-FDE/2026-11-18-ci-code-review-ia-merge.md](SPEC-FDE/2026-11-18-ci-code-review-ia-merge.md) | validada | #8 | PRs #9 (SPEC), #10 e #11 | Validada em 2026-12-01 com ressalva (conferência na #26): E4 confirmada e cenários "PR real" demonstrados nas PRs #11, #68 e #83; o cenário "dois PRs elegíveis ao mesmo tempo" não foi demonstrado |
| SPEC-FDE 005 | [SPEC-FDE/2026-11-19-governanca-specs.md](SPEC-FDE/2026-11-19-governanca-specs.md) | implementada | — | PRs #15 e #16 (E5) | Só governança; nenhum requisito muda |
| SPEC-FDE 006 | [SPEC-FDE/2026-11-24-experiencia-frontend.md](SPEC-FDE/2026-11-24-experiencia-frontend.md) | implementada | #35 (#36–#42) | PR #43 (SPEC); F1: PR #44; F2: PR #45; F3: PR #46; F4: PR #47; F5: PR #48; F6: PR #49 | Pendente: validação manual (seção 8, "Manual"). Substitui o stub `2026-09-30-frontend-architecture.md`. Não altera os textos de login da 002/003 |
| SPEC-FDE 007 | [SPEC-FDE/2026-11-24-limite-tentativas-login.md](SPEC-FDE/2026-11-24-limite-tentativas-login.md) | validada | #19 | PRs #54/#55 (SPEC); código: PR #59 | D1–D3 aprovadas com a recomendação. Validada em 2026-11-30: itens manuais 1 e 2 no deploy (evidência na #20), item 3 local (evidência na #19). Pré-requisito do deploy (#20). Não altera a tela: o texto do 429 é da 002 |
| SPEC-FDE 008 | [SPEC-FDE/2026-11-24-seguranca-segredos-dependencias.md](SPEC-FDE/2026-11-24-seguranca-segredos-dependencias.md) | validada | #56 | PR #65 (SPEC); código: PR #66; CA6: PR de teste #68 | D1 (opção A), D2 e D3 aprovadas com a recomendação em 2026-11-29. Validada em 2026-11-30: CA6, CA8 e CA9 com evidência na #56. O `JWT_SECRET` do deploy fica para o #20. Pré-requisito do deploy (#20). Não reescreve o histórico |
| SPEC-FDE 009 | [SPEC-FDE/2026-11-29-deploy-vercel-supabase.md](SPEC-FDE/2026-11-29-deploy-vercel-supabase.md) | validada | #20 | PR #71 (SPEC); código: PR #72; correções do deploy: PRs #73–#75 | Vercel para backend e frontend. D1–D3 aprovadas com a recomendação (opção A) em 2026-11-29; premissa da D3 corrigida em 2026-11-30 (banco de produção é um Supabase novo, separado do local). Validada em 2026-11-30 (CA1–CA11, evidências na #20). Função em `pdx1` e contas de teste removidas. Substitui o stub `2026-09-30-deployment-strategy.md`. Depende da 007 (validação manual) e da 008 |
| SPEC-FDE 010 | [SPEC-FDE/2026-11-30-reconsulta-agendada-watchlist.md](SPEC-FDE/2026-11-30-reconsulta-agendada-watchlist.md) | implementada | #23 | PR #80 (SPEC); código: PR #82 | Pendente: CA12 (manual, em produção). D1–D3 aprovadas com a recomendação (opção A) em 2026-11-30: gatilho no GitHub Actions a cada 30 min, padrões 24 h / 2 por execução / 100 por dia, resultado na tela. Endpoint interno com segredo próprio, lote pequeno com orçamento diário e lease no PostgreSQL. Base do #24 (alertas) |
| SPEC-FDE 011 | [SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md](SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md) | implementada | #28 | PR #81 (SPEC); código: PR #83 | D1–D4 aprovadas com a recomendação (opção A) em 2026-11-30: alerta por GitHub Actions, limpeza por Vercel Cron, `rate_limited` neutro e indicador fora do log de requisições. `/health` passa a checar banco e provedores; a limpeza preserva o fallback `stale` de 48 h. Depende da 009; D2 coordenada com a 010 |
| SPEC-FDE 012 | [SPEC-FDE/2026-11-30-relatorio-pdf-watchlist.md](SPEC-FDE/2026-11-30-relatorio-pdf-watchlist.md) | validada | #86 | PR #87 (SPEC); código: PR #88 | Validada em 2026-12-01: CA10 conferido em produção (evidências na #86). D1 e D2 aprovadas com a recomendação (opção A) em 2026-11-30: PDF no navegador (`window.print()`, sem dependência nova) e reavaliação usada quando não há cache. Lê só cache e reavaliação, sem chamar provedores. Depende da 010; mexe na tela da watchlist como o #24 |
| SPEC-FDE 013 | [SPEC-FDE/2026-11-30-ativacao-demais-provedores.md](SPEC-FDE/2026-11-30-ativacao-demais-provedores.md) | implementada | #33 | PR #91 (SPEC); código: PR #92 | Pendente: CA5 (plano e limite de cada conta na #33) e conferência do consumo após um dia. D1 e D2 aprovadas com a recomendação (opção A) em 2026-11-30: `not_found` deixa de tornar o resultado parcial e nenhum modificador é ligado. Sete provedores ativos em produção desde 2026-12-01 (`/health` com todos `ok`). Altera a regra de `partial` da 001 só para `not_found` |
| SPEC-FDE 014 | [SPEC-FDE/2026-11-30-historico-consultas-auditlog.md](SPEC-FDE/2026-11-30-historico-consultas-auditlog.md) | validada | #22 | PR #94 (SPEC e código) | Validada em 2026-12-01 em produção (CA7, evidência na #22). Grava cada consulta autenticada em `AuditLog` (tipo, indicador normalizado, resultado, origem, score) e expõe `GET /api/history` do próprio usuário. Sem migration. Tela, retenção e relatório ficam fora. Base do #25 |
| SPEC-FDE 015 | [SPEC-FDE/2026-11-30-relatorio-consultas.md](SPEC-FDE/2026-11-30-relatorio-consultas.md) | aprovada | #25 | — | Escopo mínimo aprovado em 2026-11-30: página `/historico` com as últimas 100 consultas (`GET /api/history`), filtro por tipo e PDF pelo navegador com o layout da 012. Sem mudança no backend. Depende da 014 |

"upstream" é o repositório de origem `hug0mgs/dsai-ap1-kapitrace`. Os demais números são issues/PRs deste repositório.

### Divergências conhecidas (sem SPEC que as resolva)

- **Complexidade de senha no cadastro:** a SPEC-2026-10-01 §4.1 pede maiúsculas, minúsculas, números e caracteres especiais. O código (`auth.controller.ts`, `validatePasswordStrength`) exige só 8 caracteres, e nenhuma SPEC posterior revoga a regra. A D4 da SPEC-FDE 003 deixou o tema para uma SPEC própria, que deve escolher entre revogar §4.1, exigir classes de caracteres ou recusar senhas conhecidas.
- **Modificadores do ThreatScore:** a SPEC-2026-10-01 §3.3 define modificadores aditivos, mas a SPEC real-api §11 os deixa inativos sem evidência estruturada. Na prática, nenhum é ativado hoje.

## Ordem de implementação

Recomendação de planejamento ([SPEC-FDE 005](SPEC-FDE/2026-11-19-governanca-specs.md), E5), seguindo a ordem das notas de FDE. Ela **não aprova** SPECs `proposta` nem resolve decisões pendentes. Ao concluir um item, atualize o status na tabela acima e aqui.

Cada fase corresponde a uma milestone no GitHub, e cada item cita a issue que o acompanha.

Legenda: ✅ concluída · 🔶 em andamento ou com pendência · ⏳ SPEC existe, falta implementar · ✏️ SPEC nova a escrever · ❓ decisão pendente

### Fase 1 — Fazer funcionar (o sistema serve ao cliente)

| Ordem | Item | Estado | Depende de | Observação |
| --- | --- | --- | --- | --- |
| 1.1 | #17 **D1 da SPEC-FDE 001**: fonte `not_configured` conta como parcial? | ✅ | — | Decidida a opção B em 2026-11-24: `not_configured` não torna o resultado parcial, e o cache volta a durar 24 h com os dois provedores. |
| 1.2 | #18 **SPEC-FDE 001**: validação manual com chaves reais | ✅ | 1.1 | Validada em 2026-11-27 com chaves reais: CA1–CA11 e CA13 OK, cotas adequadas. |
| 1.3 | #20 **SPEC-FDE 009**: deploy (backend, frontend, Supabase, variáveis, CORS, verificação após subir) | ✅ | 1.2, 1.4, 1.5 | Publicado e validado em 2026-11-30: <https://dsai-ap2-kapitrace.vercel.app/>. Vercel para os dois, banco num Supabase só de produção. D1 e D2 na opção A: estado em memória por instância aceito, backend só em produção. Função em `pdx1`; contas de teste removidas. |
| 1.4 | #19 **SPEC-FDE 007**: limite de tentativas no login e tempo de resposta | ✅ | — | Validada em 2026-11-30: bloqueio e tempo de resposta conferidos no deploy, log sanitizado com o banco fora do ar conferido localmente. Resolveu as pendências de segurança da 002 (força bruta, enumeração por tempo de resposta e log sanitizado) e foi concluída antes do deploy público (1.3). |
| 1.5 | #56 **SPEC-FDE 008**: histórico sem segredos (gitleaks) e dependências sem alerta crítico/alto | ✅ | — | Validada em 2026-11-30: 0 alertas no `npm audit`, job `security` obrigatório no CI, achado do gitleaks registrado sem reescrever o histórico, Dependabot e push protection ativados. Ao configurar o deploy (1.3), gerar um `JWT_SECRET` próprio. |

### Fase 2 — Experiência básica

| Ordem | Item | Estado | Depende de | Observação |
| --- | --- | --- | --- | --- |
| 2.1 | #3 **SPEC-FDE 002**: mensagens de erro no login | 🔶 | — | `ApiError` de `lib/api.ts` já existe (001). Cria as classes de erro reutilizadas pela 003. |
| 2.2 | #4 **SPEC-FDE 003**: preenchimento do cadastro | 🔶 | 2.1 | Mesmo componente da 002 (`login/page.tsx`): implementar depois dela para evitar conflito. Inclui os limites de tamanho no `register` (E7). A regra de força da senha (D4) saiu da 003. Implementada na PR #63; falta a validação manual. |
| 2.3 | #21 **Sessão persistente** (usar `/api/auth/refresh`) | ✏️ ❓ | confirmação do cliente | Hoje recarregar a página faz logout. A sessão só em memória foi uma regra de segurança do cliente: confirmar com ele antes de especificar. |
| 2.4 | #35 **SPEC-FDE 006**: experiência do frontend (fundação visual, navegação, login visual, consulta, watchlist, acessibilidade) | 🔶 | — | Seis PRs, uma por sub-issue (#37–#42): PRs #44 a #49. Falta a validação manual da seção 8 para `validada`. Login: só a parte visual, sem conflitar com 2.1/2.2. Não inclui a sessão persistente (2.3). |

### Fase 3 — Medir e dar valor

| Ordem | Item | Estado | Depende de | Observação |
| --- | --- | --- | --- | --- |
| 3.1 | #22 **SPEC-FDE 014**: histórico de consultas (gravar em `AuditLog`) | ✅ | Fase 1 | Validada em 2026-12-01 em produção (PR #94): cada consulta é gravada e `GET /api/history` devolve o histórico do usuário. Tela e retenção ficam para depois. Base para relatórios (3.4). |
| 3.2 | #23 **SPEC-FDE 010**: reconsulta agendada da watchlist | 🔶 | 1.3 (onde o job roda) | Implementada na PR #82 (D1–D3 na opção A). Falta ligar em produção e conferir o CA12 (migration, segredo na Vercel e no GitHub, `KAPITRACE_API_URL`). Sem job agendado não há alertas. Respeita as cotas dos provedores com lote pequeno e orçamento diário. |
| 3.3 | #24 **Alertas da watchlist** | ✏️ | 3.2 | Substitui o stub `2026-09-30-watchlist-alerts.md`. |
| 3.4 | #25 **SPEC-FDE 015**: relatório das consultas | ⏳ | 3.1 | SPEC aprovada com escopo mínimo: página `/historico` com filtro por tipo e PDF pelo navegador, reaproveitando o relatório da watchlist (3.5). |
| 3.5 | #86 **SPEC-FDE 012**: relatório em PDF da watchlist (filtro por tipo: IP, domínio, hash) | ✅ | 3.2 | Validada em 2026-12-01 em produção: relatório gerado e PDF salvo pela janela de impressão (CA10). Implementada na PR #88 (D1 e D2 na opção A), sem dependência nova. Usa cache e resultado da reconsulta, sem chamar provedores. Relacionada a 3.4. |

### Fase 4 — Qualidade contínua

| Ordem | Item | Estado | Depende de | Observação |
| --- | --- | --- | --- | --- |
| 4.1 | #26 **SPEC-FDE 004**: CI, revisão por IA e merge automatizado | ✅ | — | Validada em 2026-12-01 com ressalva: Definition of Done conferido na #26 (E4 e cenários "PR real" nas PRs #11, #68 e #83); falta só demonstrar "dois PRs elegíveis ao mesmo tempo". |
| 4.2 | #27 **docker-compose** (banco, backend e frontend com um comando) | ✏️ | — | Não pode alterar as garantias de `scripts/run-tests.mjs`. |
| 4.3 | #28 **SPEC-FDE 011**: monitoramento e limpeza de cache vencido | 🔶 | 1.3 | Implementada em 2026-11-30 (D1–D4 na opção A): `/health` com banco e provedores, logs sem indicador, limpeza diária por Vercel Cron e alerta por GitHub Actions. Falta aplicar a migration em produção e a validação manual (CA13). |

### Fase 5 — Expansão

Cada item é uma SPEC nova a escrever (✏️), sem ordem obrigatória entre eles:

- #29 **Consulta de email:** substitui `2026-09-30-email-reputation.md`. Precisa de um provedor definido; `EmailCache` já existe.
- #30 **Perfis de acesso (RBAC):** substitui `2026-09-30-auth-rbac.md`. `authorize()` existe, mas nenhuma rota o usa.
- #31 **Gestão de conta:** troca e recuperação de senha, exclusão de conta, revogação de token.
- #32 **Dashboard de ameaças:** substitui `2026-09-30-threat-dashboard.md`. Depende de 3.1.
- #33 **SPEC-FDE 013** 🔶: demais provedores (Shodan, GreyNoise, URLScan, OTX, IPInfo) e modificadores do ThreatScore. Implementada (PR #92) e ativa em produção desde 2026-12-01; falta registrar plano e limite de cada conta (CA5). Nenhum modificador ligado (D2 = A).
- #34 **Integração com SIEM.**

Os stubs que sobram (`backend-api-design`, `database-schema`, `domain-reputation`, `external-apis-integration`, `hash-reputation`, `ip-reputation`, `visao-geral`) já estão cobertos pelas SPECs de 2026-10-01/2026-10-06 e pela 001. Não há trabalho previsto para eles; podem ser marcados como `substituída` numa revisão futura.

## Backlog (stubs sem requisitos)

Arquivos criados no scaffolding de 2026-09-30, com status `backlog`: `auth-rbac`, `backend-api-design`, `database-schema`, `domain-reputation`, `email-reputation`, `external-apis-integration`, `hash-reputation`, `ip-reputation`, `threat-dashboard`, `visao-geral`, `watchlist-alerts` (todos `2026-09-30-<nome>.md`).

Já substituídos por SPEC nova: `frontend-architecture` → [SPEC-FDE 006](SPEC-FDE/2026-11-24-experiencia-frontend.md); `deployment-strategy` → [SPEC-FDE 009](SPEC-FDE/2026-11-29-deploy-vercel-supabase.md).

Para trabalhar num desses temas, escreva uma SPEC nova em `SPEC/SPEC-FDE/` (seção abaixo) e marque o stub como `substituída` apontando para ela. Não preencha o stub de 2026-09-30, porque a data do nome não corresponderia à da especificação.

## Como criar uma SPEC nova

- **Local e nome:** `SPEC/SPEC-FDE/AAAA-MM-DD-<slug-em-kebab-case>.md`, com a data de criação da SPEC (a mesma do campo **Data** do cabeçalho). O ID sequencial `SPEC-FDE NNN` fica só no cabeçalho e no índice (próximo: `016`).
- **Ordem:** a SPEC é commitada (e, se possível, mesclada numa PR própria) antes do código que a implementa.
- **Não renomeie SPECs existentes:** trailers `Spec:` já gravados no histórico apontam para os caminhos atuais. Exceção: em 2026-11-24, a pedido da responsável pelo repositório, as SPECs-FDE 001, 002, 003, 005 e 006 trocaram o prefixo `NNN-` pela data de criação. Trailers anteriores citam os nomes antigos (`SPEC/SPEC-FDE/001-…`, etc.); para seguir o histórico, use `git log --follow -- <caminho novo>`.

Cabeçalho:

```markdown
# SPEC-FDE NNN — <título>

- **ID:** SPEC-FDE NNN
- **Prioridade:** P0 | P1 | P2
- **Data:** AAAA-MM-DD
- **Status:** proposta
- **Agente:** <ferramenta> (<modelo>)
- **Origem:** <issue, diagnóstico ou pedido>
- **SPECs relacionadas:** <só SPECs com requisitos; nunca stubs de backlog>
- **Substitui:** <SPEC e seções, se houver>
```

Seções esperadas: Contexto, Problema, Resultado esperado, Escopo, Fora do escopo, Decisões pendentes, Critérios de aceite, Dependências, Como validar.

## Trailers dos commits

`Agent:`, `Spec:` e `Co-Authored-By:` ficam **no mesmo parágrafo final**, sem linha em branco entre eles. Se houver linha em branco, o Git não os reconhece como trailers (`git log --format='%(trailers)'` sai vazio).

```text
docs(spec): <resumo>

<corpo>

Agent: Claude-Code-Opus-5.5
Spec: SPEC/SPEC-FDE/AAAA-MM-DD-<slug>.md
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

O valor de `Agent:` segue `<Ferramenta>-<Modelo>` sem espaços (ex.: `Claude-Code-Opus-5.5`, `Codex-GPT-6`). Commits só de documentação sem SPEC usam `Spec: none (<motivo>)`.
