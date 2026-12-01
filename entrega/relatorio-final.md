# Relatório final — KapiTrace (ciclo FDE)

**Origem:** `hug0mgs/dsai-ap1-kapitrace` (cliente) · **Trabalho:** fork `fenalk/dsai-ap2-kapitrace` · **Período:** 2026-11-17 a 2026-11-30 · **Produção:** <https://dsai-ap2-kapitrace.vercel.app/>

## 1. Ponto de partida

O cliente entregou o frontend e a lógica do ThreatScore, mas o sistema não funcionava de ponta a ponta: as 7 chaves de API estavam vazias, não havia deploy, CI, histórico, jobs agendados nem monitoramento (`FDE/investigacao.md`). Das SPECs existentes, só 4 tinham requisitos; 13 eram stubs vazios.

## 2. O que foi entregue

Tudo guiado por SPEC (`SPEC/SPEC-FDE/001`–`015`), com issue, PR e testes. Estado conforme `SPEC/README.md`:

| Fase | Entrega | SPEC | Estado |
| --- | --- | --- | --- |
| 1. Fazer funcionar | Consulta real de IP/domínio/hash com mensagens claras (503, IP privado) | 001 | validada |
| | Limite de tentativas de login e tempo de resposta constante | 007 | validada |
| | Histórico sem segredos (gitleaks), `npm audit` sem alerta alto, Dependabot | 008 | validada |
| | Deploy na Vercel + Supabase de produção | 009 | validada |
| | Sete provedores ativos em produção | 013 | implementada (falta CA5) |
| 2. Experiência básica | Mensagens de erro no login | 002 | implementada (falta CA8 manual) |
| | Preenchimento do cadastro e limites de tamanho | 003 | implementada (falta validação manual) |
| | Nova experiência do frontend (navegação, consulta, watchlist, acessibilidade) | 006 | implementada (falta validação manual) |
| 3. Medir e dar valor | Histórico de consultas em `AuditLog` + `GET /api/history` | 014 | validada |
| | Página `/historico` com relatório em PDF | 015 | implementada no código (commit `60ec1bf`); índice ainda marca `aprovada` |
| | Reconsulta agendada da watchlist (GitHub Actions, lease no banco, orçamento diário) | 010 | implementada (falta CA12) |
| | Relatório em PDF da watchlist | 012 | validada |
| 4. Qualidade contínua | CI com 7 checks obrigatórios + revisão por IA com merge fail-closed | 004 | implementada |
| | Monitor do `/health` (abre/fecha issue) e limpeza diária de cache | 011 | implementada |
| Governança | Índice e ciclo de status das SPECs | 005 | implementada |

**Números:** 183 commits, 63 PRs no fork, 188 arquivos (+17.619 / −2.794), 220 testes unitários + suítes de integração e e2e no CI.

## 3. Qualidade

Ver [`revisao-codigo.md`](revisao-codigo.md). Resumo: sem achados de severidade alta; build, lint e 220 testes unitários passam localmente; CI do `main` verde. Dois riscos de severidade média para o backlog: limites de taxa por instância serverless e `AuditLog` sem retenção.

## 4. Custo

Ver [`custo.md`](custo.md). Medido com `token-cost.mjs`: **US$ 128,98** nas sessões de desenvolvimento (28 transcripts, 1.780 chamadas ao Claude Opus 5.5) + US$ 2,35 na sessão de entrega = **US$ 131,33** em Claude Code, como custo equivalente na API. Teto da revisão por IA no CI: < US$ 1 em 87 revisões. As sessões no DeepSeek e no Copilot não têm contagem de uso.

## 5. Não feito (backlog recomendado, em ordem)

1. Validações manuais pendentes (002, 003, 006, 010, 013) → levar as SPECs a `validada`.
2. Limites de taxa persistentes (achado 1) e retenção do `AuditLog` (achado 2).
3. Sessão persistente com refresh (issue #21), **depende de decisão do cliente**.
4. Alertas da watchlist (#24), já com a base da reconsulta pronta.
5. Dashboard de ameaças, RBAC (o `authorize()` já existe), consulta de e-mail, integração SIEM, docker-compose.
6. Regra de força de senha (divergência com a SPEC de 2026-10-01).

## 6. Lições

- **SPEC antes do código** evitou retrabalho: decisões (D1, D2…) aprovadas pelo cliente ficaram rastreáveis.
- **Fail-closed por padrão** (rotas internas 404 sem segredo, workflows inertes sem variáveis) permite levar o código ao repositório original sem ligar nada por acidente.
- **Medir custo exige guardar o `usage`**: o revisor DeepSeek e os registros de sessão descartaram as contagens. Recomenda-se registrar `usage` nos próximos ciclos.
