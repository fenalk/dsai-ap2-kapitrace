# SPEC-FDE 015 — Relatório das consultas

- **ID:** SPEC-FDE 015
- **Prioridade:** P2
- **Data:** 2026-11-30
- **Status:** aprovada em 2026-11-30 pela responsável pelo repositório, com o escopo mínimo combinado (página de histórico com filtro por tipo e PDF pelo navegador, reaproveitando o relatório da watchlist)
- **Agente:** Claude Code (Claude Opus 5.5)
- **Origem:** issue #25 (item 3.4 da ordem de implementação), derivada do diagnóstico em #1
- **SPECs relacionadas:** [SPEC-FDE 014](2026-11-30-historico-consultas-auditlog.md) (histórico em `AuditLog` e `GET /api/history`), [SPEC-FDE 012](2026-11-30-relatorio-pdf-watchlist.md) (layout e CSS de impressão, D1 = A: PDF no navegador), [SPEC-FDE 006](2026-11-24-experiencia-frontend.md) (shell, navegação e componentes)
- **Substitui:** nada

## Contexto

Desde a SPEC-FDE 014, cada consulta autenticada com resultado é gravada em `AuditLog`, e `GET /api/history` devolve as últimas consultas do próprio usuário (até 100). O relatório em PDF da watchlist (SPEC-FDE 012) já tem página de pré-visualização e CSS de impressão A4 sem dependência nova.

## 1. Problema

O histórico existe só pela API: o usuário não vê nem exporta o que consultou.

## 2. Resultado esperado

Uma página "Histórico" mostra as últimas consultas do usuário, filtra por tipo e salva em PDF pela janela de impressão do navegador, com o mesmo layout do relatório da watchlist.

## 3. Escopo

### E1 — Página `/historico` (frontend)

- Item **Histórico** no menu lateral (seção Principal), página protegida por `RequireSession`.
- Carrega `GET /api/history?limit=100` (o máximo da API). Lista, da mais recente para a mais antiga: data e hora, tipo, indicador, resultado e origem.
- **Resultado:** "Baixo · 12" (nível e score) quando há score. "Sem dados" quando não há métrica (`insufficient_data`), nunca `0`. "Fontes indisponíveis" para `unavailable`. Marcação "Desatualizado" para `stale`. **Origem:** "Consulta nova" ou "Do cache".
- **Filtro por tipo:** Todos, IP, Domínio, Hash. Ele filtra a lista carregada, sem nova chamada à API.
- **Cabeçalho:** e-mail da sessão (só para exibição, como no menu do usuário), data e hora de geração, filtro aplicado e quantidade de itens. Quando a API devolver 100 itens, um aviso diz que o relatório mostra só as 100 consultas mais recentes.
- **"Salvar em PDF"** chama a impressão do navegador pela mesma função do relatório da watchlist (`openPrintDialog`), com o mesmo CSS de impressão: os controles ficam ocultos e o título do documento serve de nome do arquivo.
- Estados: carregando, erro com "Tentar novamente", e lista vazia com atalho para consultar.
- Textos e regras em funções puras (`lib/history-report.ts`), com teste unitário.

### E2 — Backend

Nenhuma mudança: usa `GET /api/history` da SPEC-FDE 014. O frontend passa a tratar `/api/history` como rota autenticada (envia o token e encerra a sessão em 401).

### E3 — Documentação

- README: a página nova na tabela de telas.
- `SPEC/README.md`: linha desta SPEC, item 3.4 da ordem de implementação e próximo ID livre.

## 4. Fora do escopo

- Filtro por período, busca por texto e paginação além de 100 itens.
- Fontes consultadas por item: o histórico não as grava (SPEC-FDE 014, E1).
- CSV ou outros formatos; PDF gerado no backend.
- Relatório de outros usuários (depende de RBAC, #30).
- Retenção do histórico.

## 5. Critérios de aceite

| # | Critério | Como conferir |
| --- | --- | --- |
| CA1 | Rótulos de resultado e origem, filtro por tipo e aviso de limite seguem E1, sem score `0` para "Sem dados" | testes unitários de `lib/history-report.ts` |
| CA2 | O frontend envia o token em `/api/history` e trata 401 como sessão expirada | teste unitário existente de `api()`/sessão ou revisão do código |
| CA3 | A página lista as consultas da sessão, filtra por tipo e o botão chama a impressão | e2e |
| CA4 | Lint, builds e os sete checks do CI passam, sem dependência nova nem migration | PR |
| CA5 | Em produção, a página mostra as consultas do usuário e o PDF é salvo | manual, evidência na issue #25 |
