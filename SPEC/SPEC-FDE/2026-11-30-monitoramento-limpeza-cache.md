# SPEC-FDE 011 — Monitoramento do banco e dos provedores e limpeza do cache vencido

- **ID:** SPEC-FDE 011
- **Prioridade:** P2
- **Data:** 2026-11-30
- **Status:** implementada (SPEC: PR #81; código: PR do branch `feat/28-monitoramento-cache`). Aprovada em 2026-11-30 pela responsável pelo repositório, com as recomendações de D1–D4 (opção A nas quatro). Pendente: CA11 em produção e CA13 (validação manual)
- **Agente:** Claude Code (Claude Opus 5.5)
- **Origem:** issue #28 (item 4.3 da ordem de implementação), derivada do diagnóstico em #1
- **SPECs relacionadas:** [SPEC-FDE 001](2026-11-18-consulta-indicadores-seguranca.md) (TTL de 24 h/5 min, cache `stale` de até 48 h, status das fontes), [SPEC-FDE 007](2026-11-24-limite-tentativas-login.md) (log sanitizado), [SPEC-FDE 009](2026-11-29-deploy-vercel-supabase.md) (Vercel, `vercel.json`, `/health` checando o banco deixado para este item), [SPEC-2026-10-06-supabase](../2026-10-06-supabase-postgresql-migration.md) (migrations e RLS), [SPEC-FDE 010](2026-11-30-reconsulta-agendada-watchlist.md) (proposta em paralelo: endpoint interno com segredo e gatilho agendado, padrão seguido aqui na D2)
- **Substitui:** nada

## Contexto

- `GET /health` é público e responde sempre `{ status: 'ok', timestamp }`, sem tocar no banco nem nos provedores (`app.ts`). A SPEC-FDE 009 deixou "`/health` checando o banco" para este item.
- Não há alerta quando o banco ou um provedor cai. Quem percebe é o usuário, ao receber 500 (banco) ou 503 (nenhuma fonte e nenhum cache).
- O lookup (`lookup.controller.ts`) grava uma linha por indicador em `IpCache`, `DomainCache` ou `HashCache` (upsert). A validade é decidida **na leitura**, pelos campos `cachedAt`/`expiresAt` do JSON em `data`:
  - completo: `LOOKUP_CACHE_TTL_SECONDS` (padrão 86400, 24 h);
  - parcial: `LOOKUP_PARTIAL_CACHE_TTL_SECONDS` (padrão 300, 5 min);
  - fallback `stale`: quando a coleta falha, o último cache real é aceito até `LOOKUP_STALE_MAX_AGE_SECONDS` (padrão 172800, 48 h) depois de `cachedAt`.
  As três variáveis aceitam de 1 s a 604800 s (7 dias).
- Nenhuma linha de cache é apagada: um indicador consultado uma vez fica no banco para sempre. Linhas com `scoreVersion` antigo também ficam (são ignoradas na leitura).
- `updatedAt` (`@updatedAt` do Prisma) é gravado no mesmo upsert que define `cachedAt`, alguns milissegundos depois. Por isso `updatedAt >= cachedAt`, e apagar por `updatedAt` nunca remove uma linha antes do que a leitura por `cachedAt` permitiria.
- `EmailCache` existe no schema, mas nenhum código lê ou grava nele.
- Logs atuais: `morgan('dev')` registra o caminho de cada requisição, o que inclui o indicador consultado (`/api/lookup/ip/<IP>`). Os erros de rota já são sanitizados (`shared/error-log.ts`, SPEC-FDE 007). Nenhum log cita URL de provedor ou chave.
- O backend roda como função na Vercel (SPEC-FDE 009), com várias instâncias possíveis: estado em memória não é confiável para monitoramento. O `ignoreCommand` do `vercel.json` só publica o backend a partir do `main`.

## 1. Problema

1. Banco fora do ar não é detectado: `/health` continua respondendo 200.
2. Provedor fora do ar ou sem cota (ex.: VirusTotal com a cota diária esgotada) não é detectado. O lookup segue com a outra fonte ou com o cache `stale`, e ninguém fica sabendo.
3. As tabelas de cache crescem sem limite com linhas que nunca mais serão servidas, nem como `stale`.
4. O log de requisições grava os indicadores que os usuários investigam.

## 2. Resultado esperado

- `/health` informa se o banco responde e se cada provedor configurado está saudável, sem expor URLs, chaves, mensagens de erro ou contagens.
- Uma verificação periódica avisa a responsável quando o banco ou um provedor falha, e avisa de novo quando volta.
- Linhas de cache mais velhas que a janela de retenção são apagadas periodicamente. O fallback `stale` de 48 h continua funcionando exatamente como hoje.
- Os logs registram o resultado de cada lookup e de cada limpeza em linhas estruturadas, sem indicador, URL, chave, email ou token.

## 3. Escopo

### E1 — Estado dos provedores persistido (`ProviderHealth`)

- Nova tabela `ProviderHealth`, com migration nova (sem alterar as aplicadas), RLS habilitado e permissões revogadas de `PUBLIC`/`anon`/`authenticated`, como as demais. `scripts/database-schema.mjs` passa a esperá-la.
  - `provider` (texto, chave primária: `abuseipdb`, `virustotal`, …)
  - `lastStatus` (texto, um `SourceStatus`)
  - `consecutiveFailures` (inteiro ≥ 0)
  - `lastOkAt`, `lastFailureAt` (data, opcionais)
  - `updatedAt`
- Depois de cada coleta real (`collectIntelligence` chamado pelo lookup; cache HIT não conta), o lookup grava o resultado de cada fonte **consultada**:

  | Status da fonte | Efeito |
  | --- | --- |
  | `ok`, `not_found` | zera `consecutiveFailures`, atualiza `lastOkAt` |
  | `timeout`, `unavailable`, `invalid_response` | soma 1 em `consecutiveFailures`, atualiza `lastFailureAt` |
  | `rate_limited` | ver D3 |
  | `not_configured`, `not_applicable` | não grava |

- A gravação é uma função pura que calcula o novo estado (`next_provider_health`) mais um upsert por fonte. Falha ao gravar gera log sanitizado e **não** muda a resposta do lookup.
- Provedor `degraded`: `consecutiveFailures >= PROVIDER_DEGRADED_AFTER_FAILURES` (padrão 3, de 1 a 100, validada por `validateConfig()`).

### E2 — `/health` com banco e provedores (`app.ts` ou módulo `health/`)

- Continua público, sem autenticação, e responde em até `HEALTH_DB_TIMEOUT_MS` (padrão 2000, de 100 a 10000) mais margem.
- Banco: `SELECT 1` com esse prazo e uma leitura de `ProviderHealth`.
- Resposta:

  ```json
  { "status": "ok", "timestamp": "…", "database": "ok", "providers": { "abuseipdb": "ok", "virustotal": "degraded" } }
  ```

  - `status`: `ok` (banco ok e nenhum provedor `degraded`), `degraded` (banco ok, algum provedor `degraded`) ou `unavailable` (banco falhou).
  - HTTP 200 para `ok` e `degraded`; 503 para `unavailable`, com `providers` omitido.
  - `providers` lista só os provedores com chave configurada (`configuredProviders()`), cada um `ok`, `degraded` ou `unknown` (sem linha em `ProviderHealth`, ex.: logo depois do deploy).
- Nunca inclui mensagem de erro, código do Prisma, URL de conexão, contagens, datas de falha ou nomes de provedores não configurados.

### E3 — Logs estruturados e sem dados sensíveis (`shared/`)

- Função pura `format_event(event, fields)` que gera uma linha JSON com `event` e só campos de uma lista permitida. Valores fora da lista ou que não sejam enum/número são descartados. Usada por:
  - `lookup`: `type`, `result` (`api`, `cache`, `stale`, `insufficient_data`, `unavailable`, `error`), `providers` (`nome: status`), `durationMs`;
  - `health`: `status`, `database` e `providers` só quando `status` não é `ok`;
  - `cache_cleanup`: `ip`, `domain`, `hash` (linhas apagadas), `retentionSeconds`, `durationMs`, ou `result: 'error'` com o nome do erro sanitizado (mesma regra de `format_route_error`).
- Proibido em qualquer linha: indicador, email, id de usuário, token, chave, URL de provedor, `DATABASE_URL`/`DIRECT_URL`, mensagem ou stack de erro.
- Log de requisições: ver D4.

### E4 — Limpeza do cache vencido

- Nova variável `LOOKUP_CACHE_RETENTION_SECONDS` (padrão 259200, 72 h; de 1 a 1209600, 14 dias). `validateConfig()` falha com `Invalid configuration: LOOKUP_CACHE_RETENTION_SECONDS` se ela for menor que `LOOKUP_STALE_MAX_AGE_SECONDS` ou que `LOOKUP_CACHE_TTL_SECONDS` efetivos. O padrão deixa 24 h de margem sobre o `stale` de 48 h.
- Função `cleanup_expired_cache(now)` apaga de `IpCache`, `DomainCache` e `HashCache` as linhas com `updatedAt < now − LOOKUP_CACHE_RETENTION_SECONDS` e devolve as contagens. Não toca em `EmailCache`, `User`, `Watchlist`, `AuditLog` nem `ProviderHealth`.
- O corte é calculado só a partir da variável validada: nenhuma linha que ainda poderia ser servida (válida ou `stale`) é apagada. Linhas com `scoreVersion` antigo saem pelo mesmo critério de idade.
- Gatilho: ver D2. Qualquer que seja, é idempotente (rodar duas vezes seguidas apaga zero na segunda) e não compete com o lookup: usa `deleteMany` comum, sem lock de tabela.

### E5 — Alerta

- Uma verificação periódica chama `GET /health` do backend publicado e alerta quando a resposta não é 200 com `status: "ok"` (inclui timeout e erro de rede), e alerta de novo quando volta ao normal. Onde roda e como notifica: ver D1.
- O alerta cita só o `status`, o `database` e os nomes dos provedores `degraded`. Nunca o corpo bruto, cabeçalhos ou segredos.
- Uma falha isolada não alerta: são necessárias 2 verificações seguidas com problema (ou 2 tentativas na mesma execução, com 1 min de intervalo).

### E6 — Documentação

- `src/backend/.env.example`: `LOOKUP_CACHE_RETENTION_SECONDS`, `PROVIDER_DEGRADED_AFTER_FAILURES`, `HEALTH_DB_TIMEOUT_MS` e, se D2 = A, `CRON_SECRET=` vazio (ou `CACHE_CLEANUP_SECRET=`, se D2 = B), com comentários.
- README: formato novo do `/health`, política de retenção, onde chega o alerta e o que fazer ao recebê-lo, e as variáveis novas na seção "Deploy".
- `SPEC/README.md`: linha da SPEC-FDE 010 e item 4.3.

## 4. Fora do escopo

- Painel de métricas, Prometheus/OpenTelemetry, APM ou serviço pago de logs.
- Testar provedores ativamente (sondas que gastam cota). O estado vem só de consultas reais.
- Limpar `AuditLog` (nada grava nele ainda; o #22 define a retenção), `Watchlist` ou contas.
- Mudar TTLs, o `stale` de 48 h, o ThreatScore ou o contrato de `/api/lookup`.
- Índice em `updatedAt`: as tabelas são pequenas neste deploy. Se a limpeza ficar lenta, SPEC própria.
- Reconsulta agendada da watchlist (#23, SPEC-FDE 010). As duas SPECs precisam de um gatilho agendado; a D2 abaixo diz como ficam juntas.

## 5. Decisões

### D1 — Onde roda a verificação e como o alerta chega

**Decidida em 2026-11-30: opção A.**

- **A (recomendada):** workflow agendado no GitHub Actions (`.github/workflows/monitor.yml`, a cada 15 min, mais `workflow_dispatch`). A URL vem da variável de repositório `MONITOR_HEALTH_URL` (não é segredo: já está no README); sem ela, o job termina sem erro e com um aviso. Em falha, abre uma issue com a label `monitoramento` (se ainda não houver uma aberta); na recuperação, comenta e fecha a issue. Quem acompanha o repositório recebe o email do GitHub. A regra de decisão fica num script puro em `.github/scripts/monitor/`, testado por `node:test`. Versionado e sem conta nova. Limites: o GitHub pode atrasar execuções agendadas e as desativa após 60 dias sem atividade no repositório; mudanças em `.github/**` exigem merge humano (SPEC-FDE 004).
- **B:** monitor externo gratuito (ex.: UptimeRobot) com verificação por palavra-chave (`"status":"ok"`) no `/health`, configurado no painel e registrado na issue. Não exige código, mas a configuração fica fora do repositório e depende de uma conta nova.
- **C:** alertas de log da Vercel. Exige plano pago: rejeitada na recomendação.

### D2 — Gatilho da limpeza

**Decidida em 2026-11-30: opção A.**

A rota segue o padrão do endpoint interno da SPEC-FDE 010 (E5): fora do `authenticate` e do `limitLookup`; `Authorization: Bearer <segredo>` comparado em tempo constante (`crypto.timingSafeEqual` sobre hashes); variável ausente → 404 (local e testes não expõem nada); segredo errado → 401 `{ "error": "Unauthorized" }`; segredo com menos de 32 caracteres falha em `validateConfig()`. Resposta só com contagens: `{ "deleted": { "ip": n, "domain": n, "hash": n } }`.

- **A (recomendada):** Vercel Cron Job em `src/backend/vercel.json`, uma vez por dia (`0 9 * * *`, 06h de Brasília), chamando `GET /api/internal/cache-cleanup` com `CRON_SECRET`, que a Vercel envia sozinha no `Authorization` quando a variável existe no projeto. O limite do plano Hobby (uma vez por dia, sem horário preciso), que pesa contra o Vercel Cron na SPEC-FDE 010, não atrapalha aqui: a retenção tem 24 h de margem. O cron só roda no deploy de produção, e o segredo não sai da Vercel.
- **B:** mesmo agendador escolhido na D1 da SPEC-FDE 010 (recomendado lá: GitHub Actions), com `POST /api/internal/cache-cleanup` e segredo próprio `CACHE_CLEANUP_SECRET` guardado no GitHub e na Vercel. Um único tipo de agendador para os dois jobs, mas mais um segredo do backend fora da Vercel.
- **C:** limpeza oportunista no lookup (ex.: em 1 de cada 100 gravações). Sem agendador, mas acrescenta latência e escrita à requisição do usuário e não roda se ninguém consultar.
- **D:** só um script `npm run cache:cleanup`, rodado manualmente como o `db:deploy`. Simples, mas depende de lembrar de rodar.

### D3 — `rate_limited` conta como falha do provedor?

**Decidida em 2026-11-30: opção A.**

`rate_limited` vem tanto de um 429 do provedor (cota esgotada) quanto do intervalo mínimo local (`*_MIN_INTERVAL_MS`), e o `SourceResult` não distingue os dois.

- **A (recomendada):** neutro: não soma nem zera `consecutiveFailures`, mas fica em `lastStatus`. Evita alerta falso por rajada local. Cota esgotada só aparece no `/health` quando vier acompanhada de outra falha.
- **B:** separar os dois casos em `http.ts` (ex.: status interno `quota_exceeded` só para 429 do provedor), contar o 429 como falha e manter o intervalo local neutro. Mais preciso, mas muda o enum de status de fonte, que aparece na resposta do lookup e no frontend: exige atualizar a SPEC-FDE 001 e os textos da 006.

### D4 — Indicador no log de requisições

**Decidida em 2026-11-30: opção A.**

- **A (recomendada):** trocar `morgan('dev')` por um formato que registra método, rota sem o indicador (`/api/lookup/ip/:indicator`), status e tempo, em todos os ambientes. O resultado de cada lookup aparece no evento `lookup` de E3.
- **B:** manter o log atual. Os indicadores consultados continuam nos logs da Vercel.

## 6. Critérios de aceite

| # | Critério | Como conferir |
| --- | --- | --- |
| CA1 | `/health` com banco ok e sem falhas: 200, `status: ok`, `database: ok`, provedores configurados `ok` ou `unknown` | teste de integração |
| CA2 | Banco inacessível ou mais lento que `HEALTH_DB_TIMEOUT_MS`: 503, `status: unavailable`, sem `providers`, sem mensagem ou código de erro no corpo e no log | teste de integração (banco derrubado ou prazo mínimo) |
| CA3 | Após `PROVIDER_DEGRADED_AFTER_FAILURES` coletas seguidas com `timeout`/`unavailable` de um provedor: `/health` 200 com `status: degraded` e esse provedor `degraded`; uma coleta `ok` volta para `ok` | teste de integração com `tests/http-fixtures.ts` |
| CA4 | Transições de `next_provider_health` para cada status de fonte, inclusive `rate_limited` conforme D3 e `not_configured` sem gravação | teste unitário |
| CA5 | Falha ao gravar `ProviderHealth` não muda a resposta do lookup | teste de integração |
| CA6 | `cleanup_expired_cache` apaga só linhas com `updatedAt` anterior ao corte; uma linha dentro da janela `stale` continua sendo servida como `stale: true` depois da limpeza; segunda execução apaga zero; `EmailCache` e demais tabelas intactos | teste de integração |
| CA7 | `LOOKUP_CACHE_RETENTION_SECONDS` menor que o `stale` ou o TTL efetivos, ou fora da faixa, falha sem imprimir o valor; idem para as outras variáveis novas | teste unitário de `config.ts` |
| CA8 | Gatilho da limpeza conforme D2 (A ou B: sem `Authorization` ou com segredo errado, 401; sem a variável do segredo, 404; com o segredo, 200 só com contagens) | teste de integração |
| CA9 | Nenhuma linha de log de lookup, health ou limpeza contém o indicador, email, token, chave de fixture, URL de provedor ou URL de conexão (inclusive com D4) | teste que captura `console` durante lookups com fixtures |
| CA10 | Regra do alerta (D1): 200 `ok` não alerta; 503, `degraded`, timeout e erro de rede alertam após a confirmação de E5; recuperação gera aviso único | teste unitário do script de decisão (se D1 = A) |
| CA11 | Migration nova aplicada pelo `db:deploy` com RLS e revogações; `db:check` reconhece `ProviderHealth` | suíte de integração (`database-schema`) e manual em produção |
| CA12 | Os sete checks do CI passam, sem dependência nova | PR |
| CA13 | Em produção: `/health` mostra o formato novo; o gatilho da limpeza rodou e deixou um evento `cache_cleanup` no log; um alerta de teste chegou e foi encerrado | manual, registrado na issue #28 |

## 7. Dependências

- #20 (SPEC-FDE 009, deploy): concluída. A limpeza e o alerta usam o backend publicado.
- Configuração manual fora do repositório: `CRON_SECRET` no projeto backend da Vercel (D2 = A) ou `CACHE_CLEANUP_SECRET` na Vercel e no GitHub (D2 = B); variável `MONITOR_HEALTH_URL` e label `monitoramento` no GitHub (D1 = A); `db:deploy` da migration nova no Supabase de produção.

## 8. Como validar

**Automático (CI):** testes unitários de `next_provider_health`, `format_event`, das variáveis novas em `config.ts` e do script de decisão do alerta; testes de integração de `/health` (banco ok, banco fora, provedor `degraded`), da limpeza (corte, `stale` preservado, idempotência) e da rota do cron; captura de logs sem dados sensíveis; `npm run check:secrets`; builds.

**Manual (registrar na issue #28, sem valores secretos):**

1. `db:validate`, `db:deploy` e `db:check` no Supabase de produção (CA11).
2. Cadastrar as variáveis novas na Vercel e publicar o backend; `curl -i <backend>/health` (CA13).
3. Disparar o gatilho da limpeza uma vez (no painel da Vercel ou com `curl` e o segredo fora do histórico do shell) e conferir o evento `cache_cleanup` no log (CA13).
4. Simular falha (ex.: rodar o workflow com `MONITOR_HEALTH_URL` apontando para uma rota inexistente), conferir a issue aberta, restaurar e conferir o fechamento (CA13).
5. Conferir nos logs da Vercel que nenhuma linha traz indicador consultado (D4 = A).
