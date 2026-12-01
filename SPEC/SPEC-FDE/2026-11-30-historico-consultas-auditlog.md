# SPEC-FDE 014 — Histórico de consultas gravado em AuditLog

- **ID:** SPEC-FDE 014
- **Prioridade:** P1
- **Data:** 2026-11-30
- **Status:** validada em 2026-12-01: CA7 conferido em produção (consulta gravada no `AuditLog` e `/api/history` no ar; evidência na issue #22). Implementada na PR #94 (merge `ee5a0bb`, SPEC em `db472f3`, na mesma PR por causa do prazo). Aprovada em 2026-11-30 pela responsável pelo repositório, com o escopo mínimo combinado (gravar as consultas e expor `GET /api/history`; tela, retenção e relatório ficam fora)
- **Agente:** Claude Code (Claude Opus 5.5)
- **Origem:** issue #22 (item 3.1 da ordem de implementação), derivada do diagnóstico em #1
- **SPECs relacionadas:** [SPEC-FDE 001](2026-11-18-consulta-indicadores-seguranca.md) (resultados do lookup: `assessed`, `stale`, `insufficient_data`, 503), [SPEC-FDE 011](2026-11-30-monitoramento-limpeza-cache.md) (log de requisições sem indicador), [SPEC-2026-10-06-supabase](../2026-10-06-supabase-postgresql-migration.md) (tabelas com RLS e acesso só pelo backend)
- **Substitui:** nada

## Contexto

A tabela `AuditLog` (`id`, `userId`, `action`, `details`, `createdAt`, índice por usuário e data) existe desde as migrations de outubro, com RLS e acesso só pelo backend, mas nenhum código grava nela. O histórico de consultas é a base do relatório das consultas (#25) e do dashboard (#32).

## 1. Problema

1. O usuário não tem como saber o que já consultou: as "consultas recentes" da tela vivem só na memória da sessão (SPEC-FDE 006).
2. Sem histórico gravado, o relatório das consultas (#25) não tem dados.

## 2. Resultado esperado

- Cada consulta autenticada que chega a um resultado (avaliado, desatualizado, sem dados suficientes ou fontes indisponíveis) grava uma linha em `AuditLog` do próprio usuário.
- O usuário lê o próprio histórico por `GET /api/history`.
- Falhar ao gravar o histórico nunca muda a resposta da consulta.

## 3. Escopo

### E1 — Gravação (`modules/history/`)

- `action`: `lookup`. `details`: JSON com só estes campos:

  | Campo | Valor |
  | --- | --- |
  | `type` | `ip`, `domain` ou `hash` |
  | `indicator` | valor normalizado, o mesmo da chave do cache |
  | `result` | `assessed`, `stale`, `insufficient_data` ou `unavailable` (503 sem fontes e sem cache) |
  | `source` | `api` ou `cache`; `null` em `unavailable` |
  | `threatScore` | número ou `null` (nunca `0` sem métrica) |
  | `riskLevel` | nível do score ou `null` |

- Não grava: fontes, detalhes dos provedores, IP do cliente, token ou mensagens de erro.
- Não grava: entrada recusada pela validação (400), limite de requisições (429), capacidade esgotada (503 de capacidade) nem erro interno (500).
- A gravação é aguardada antes da resposta (na Vercel, trabalho depois da resposta pode ser interrompido), mas qualquer erro dela é capturado: a consulta responde normalmente e o log registra só a categoria (`history`, `result: error`, nome do erro), sem usuário nem indicador.
- Os dados de `details` são montados por uma função pura, com teste unitário.

### E2 — Leitura (`GET /api/history`)

- Atrás do `authenticate`; só linhas do `req.user.id` com `action = 'lookup'`, mais recentes primeiro.
- `?limit=` de 1 a 100, padrão 50. Valor inválido → 400 `{ "error": "Validation Error", "message": "..." }`.
- Resposta 200: `{ "items": [{ "id", "createdAt", "type", "indicator", "result", "source", "threatScore", "riskLevel" }] }`. Uma linha com `details` ilegível é omitida, nunca derruba a resposta.
- `Cache-Control: no-store`. Erro de banco → 500 `{ "error": "Failed to fetch history" }`.

### E3 — Documentação

- README: o que é gravado, o endpoint e os limites conhecidos (abaixo).
- `SPEC/README.md`: linha desta SPEC, item 3.1 da ordem de implementação e próximo ID livre.

Sem mudança de schema: a tabela, o índice, a RLS e a checagem em `scripts/database-schema.mjs` já existem.

## 4. Fora do escopo

- Tela de histórico no frontend.
- Retenção ou limpeza automática do histórico (cresce sem limite até uma SPEC própria).
- Gravar outros eventos (login, watchlist, reavaliação agendada).
- Relatório das consultas (#25) e dashboard (#32).
- Exclusão de conta (#31).

## 5. Limites conhecidos

- **Exclusão de usuário:** a FK `AuditLog.userId` é `ON DELETE RESTRICT`. Apagar um usuário que tem histórico exige apagar antes as linhas dele em `AuditLog`.
- **Dado associado ao usuário:** o histórico liga o usuário aos indicadores consultados. Só o próprio usuário o lê pela API; a retenção fica para uma SPEC própria.

## 6. Critérios de aceite

| # | Critério | Como conferir |
| --- | --- | --- |
| CA1 | Consulta nova, consulta pelo cache e 503 sem fontes gravam uma linha cada, com os campos de E1 e score `null` quando não há métrica | testes de integração |
| CA2 | 400 de validação não grava nada | teste de integração |
| CA3 | Falha ao gravar não muda a resposta da consulta | teste de integração (gravação forçada a falhar) |
| CA4 | `GET /api/history`: 401 sem token; só itens do próprio usuário, mais recentes primeiro; `limit` respeitado; `limit` inválido → 400 | testes de integração |
| CA5 | `details` só tem os campos de E1 | testes unitários da função pura |
| CA6 | Os sete checks do CI passam, sem dependência nova nem migration | PR |
| CA7 | Em produção, uma consulta aparece em `GET /api/history` do usuário | manual, evidência na issue #22 |

## 7. Como validar

**Automático (CI):** testes unitários e de integração de E1 e E2; builds; `check:secrets`.

**Manual:** em produção, consultar um indicador e chamar `GET /api/history` com o token da sessão (ou conferir no banco) que a linha apareceu, sem registrar o token na evidência.
