# SPEC-FDE 010 — Reconsulta agendada dos itens da watchlist

- **ID:** SPEC-FDE 010
- **Prioridade:** P1
- **Data:** 2026-11-30
- **Status:** implementada em 2026-11-30 (SPEC: PR #80; código: PR #82, com a correção do orçamento apontada pela revisão automatizada no commit `d28dcfc`). Aprovada em 2026-11-30 pela responsável pelo repositório, com as recomendações de D1–D3 (opção A nas três). Pendente para `validada`: CA12 (manual, em produção: migration no Supabase, `WATCHLIST_REFRESH_SECRET` na Vercel e no GitHub, variável `KAPITRACE_API_URL`, duas execuções do workflow com evidência na issue #23)
- **Agente:** Claude Code (Claude Opus 5.5)
- **Origem:** issue #23 (item 3.2 da ordem de implementação), derivada do diagnóstico em #1
- **SPECs relacionadas:** [SPEC-FDE 001](2026-11-18-consulta-indicadores-seguranca.md) (cache, stale, `partial`, prazos do lookup), [SPEC-2026-10-06-real-api](../2026-10-06-real-api-integration.md) (provedores, intervalos e cooldown), [SPEC-FDE 006](2026-11-24-experiencia-frontend.md) (tela da watchlist, F5), [SPEC-FDE 009](2026-11-29-deploy-vercel-supabase.md) (Vercel, estado por instância na D1, variáveis só em Production na D2)
- **Substitui:** nada. O stub `2026-09-30-watchlist-alerts.md` fica para o #24 (alertas), que depende desta SPEC

## Contexto

- A watchlist (`modules/watchlist/`) é um CRUD por usuário: `Watchlist { id, userId, itemValue, itemType, createdAt }`. Nada reavalia os itens depois de cadastrados; o usuário precisa abrir cada um em `/lookup` (botão "Consultar" da SPEC-FDE 006, F5.3).
- `POST /api/watchlist` valida o formato do valor, mas **não** normaliza (caixa, IPv6 comprimido) nem recusa IP privado/reservado, ao contrário do lookup (`normalizeIndicator`). Itens `email` são aceitos, mas a integração de email não existe (#29).
- O lookup (`lookup.controller.ts`, `performLookup`) já resolve o que uma reavaliação precisa: lê o cache (24 h completo, 5 min parcial), coleta nos provedores se o cache venceu, cai no cache `stale` de até 48 h se a coleta falhar e grava o cache só quando há score. Essa lógica está dentro do controller e não é exportada.
- Cotas (`intelligence/http.ts`): o intervalo mínimo por provedor (`*_MIN_INTERVAL_MS`, VirusTotal 15 s por padrão) **não espera**: se a próxima chamada ainda não pode sair, a fonte volta `rate_limited` e o resultado fica `partial`. Duas consultas seguidas com menos de 15 s geram, na segunda, um resultado parcial com cache de 5 min. Referência do README: VirusTotal Public ≈ 4 req/min e 500 req/dia; AbuseIPDB gratuito ≈ 1.000 checks/dia. As consultas dos usuários dividem a mesma cota.
- Deploy (SPEC-FDE 009): backend como uma única função da Vercel (`api/index.ts`, `maxDuration` 30 s em `vercel.json`), em `pdx1`, com segredos só em Production. Limites, single-flight e intervalos por provedor ficam em memória **por instância** (D1 da 009, opção A).
- O repositório é **público**: logs de GitHub Actions podem ser lidos por qualquer pessoa.

## 1. Problema

1. Os itens da watchlist nunca são reavaliados. Sem reavaliação não existe base para alertas (#24) nem para mostrar ao usuário se um item mudou de risco.
2. Não existe lugar para rodar um job: a função da Vercel só executa quando recebe uma requisição, e o backend não tem processo permanente em produção.
3. Uma reavaliação ingênua (todos os itens de uma vez, ou um por usuário) gastaria a cota diária do VirusTotal em minutos, geraria resultados parciais pelo intervalo mínimo e repetiria a mesma consulta para indicadores presentes na lista de vários usuários.
4. Com várias instâncias, duas execuções simultâneas do job dobrariam o consumo, porque o intervalo por provedor é local a cada instância.

## 2. Resultado esperado

- Um gatilho externo agendado (D1) chama um endpoint interno do backend, protegido por segredo próprio, que reavalia um **lote pequeno** de indicadores por execução.
- Cada indicador distinto (tipo + valor normalizado) é consultado uma única vez por janela, mesmo que esteja na lista de vários usuários, reaproveitando o cache e as regras de stale/partial do lookup.
- O job nunca ultrapassa um orçamento diário de coletas, espaça as consultas pelo maior intervalo mínimo dos provedores e para antes do limite de duração da função.
- Só uma execução roda por vez, mesmo com várias instâncias, por um lease no PostgreSQL.
- Cada item guarda quando foi reavaliado e o resultado (score, nível de risco, estado), que a API da watchlist devolve e a tela mostra (D3). Sem métrica válida o score continua `null`.
- Itens `email`, IP privado/reservado ou valor inválido não chamam provedor: recebem um estado explícito.

## 3. Escopo

### E1 — Serviço de lookup reutilizável (`modules/lookup/`)

- Extrair `performLookup`, a leitura/validação de cache e o single-flight (`pending`) para `lookup.service.ts`. O controller passa a só validar a entrada e traduzir o resultado em HTTP. Respostas, códigos e cabeçalhos do `GET /api/lookup/...` não mudam (testes atuais continuam passando sem ajuste de expectativa).
- O job usa o mesmo serviço: um lookup do usuário e uma reavaliação do mesmo indicador na mesma instância compartilham a coleta.
- `calculate_threat_score` continua puro; nada muda no score.

### E2 — Estado da reavaliação (migration nova)

Migration nova em `src/backend/prisma/migrations/` (as existentes não mudam), refletida em `schema.prisma` e em `scripts/database-schema.mjs`:

- `Watchlist` ganha colunas anuláveis: `lastCheckedAt` (timestamp), `lastStatus` (texto), `lastThreatScore` (double, `null` sem métrica), `lastRiskLevel` (texto) e índice em `lastCheckedAt`.
- Tabela `JobLease { name text PK, ownerId text, leaseUntil timestamptz }`, com RLS habilitada e `PUBLIC`/`anon`/`authenticated` revogados, como as demais (SPEC-2026-10-06-supabase).
- `lastStatus` usa os valores: `assessed`, `stale`, `insufficient_data`, `unavailable`, `unsupported` (email) e `invalid` (valor que `normalizeIndicator` recusa, como IP privado). Sem reavaliação ainda: colunas `null`.

### E3 — Seleção e orçamento (função pura)

Função pura (sem I/O, testável em unidade) que recebe os itens candidatos, o relógio e os limites e devolve o lote:

1. Normaliza cada item com `normalizeIndicator`; `email` → `unsupported`, recusado → `invalid`. Esses estados são gravados sem chamar provedor, só quando o item ainda não os tem, e não contam no lote nem no orçamento.
2. Agrupa os demais por `tipo:valor normalizado`. O grupo vence quando o item mais antigo dele tem `lastCheckedAt` nulo ou anterior a `agora − WATCHLIST_REFRESH_INTERVAL_SECONDS`.
3. Ordena: nunca reavaliados primeiro, depois do mais antigo para o mais novo; empate por `createdAt`.
4. Corta em `WATCHLIST_REFRESH_BATCH_SIZE` indicadores e no que resta do orçamento diário.

Orçamento diário: o job conta, no banco, quantos indicadores distintos receberam `lastCheckedAt` nas últimas 24 h com coleta real (estados `assessed`, `stale`, `insufficient_data`, `unavailable`) e não passa de `WATCHLIST_REFRESH_DAILY_LIMIT`. A contagem fica no banco para valer entre instâncias. Uma reavaliação respondida pelo cache conta, por simplicidade e para errar para o lado da cota.

### E4 — Execução do lote (`modules/watchlist/watchlist-refresh.service.ts`)

1. Adquire o lease `watchlist-refresh` com um único comando atômico (`INSERT … ON CONFLICT (name) DO UPDATE … WHERE "leaseUntil" < now() RETURNING`), compatível com o pooler de transação (sem advisory lock de sessão). Lease ocupado → termina sem consultar nada (`skipped: "running"`). O lease dura o prazo do job mais uma folga e é liberado no fim, só pelo próprio `ownerId`.
2. Monta o lote (E3) e processa **um indicador por vez**. Entre dois indicadores, espera o maior `*_MIN_INTERVAL_MS` entre os provedores aplicáveis e configurados, para não gerar `rate_limited` pelo próprio job.
3. Antes de cada indicador, confere o prazo: se `WATCHLIST_REFRESH_DEADLINE_MS` não comporta o intervalo mais o prazo do lookup (`LOOKUP_DEADLINE_MS`), para e deixa o resto para a próxima execução.
4. Se um provedor ativo voltar `rate_limited` com `Retry-After`, o job para o lote (não insiste até o fim da janela).
5. Grava o resultado em **todos** os itens do grupo (todos os usuários que acompanham aquele indicador): `lastCheckedAt`, `lastStatus` (`assessed`, `stale` ou `insufficient_data` conforme `assessmentStatus`; `unavailable` quando o lookup lançaria 503), `lastThreatScore` e `lastRiskLevel`. Em `unavailable`, os campos de score anteriores ficam como estavam e só `lastCheckedAt`/`lastStatus` mudam, para não apagar a última evidência válida.
6. Erro de banco ou inesperado num indicador: registra só a categoria do erro (sem indicador, URL ou objeto bruto, como na SPEC-FDE 007) e segue para o próximo.

### E5 — Endpoint interno e gatilho

- `POST /api/internal/watchlist/refresh`, fora do `authenticate` de usuário e fora do `limitLookup`.
- Autenticação: `Authorization: Bearer <WATCHLIST_REFRESH_SECRET>`, comparado em tempo constante (`crypto.timingSafeEqual` sobre hashes de mesmo tamanho). Variável ausente → a rota responde 404 (job desligado: desenvolvimento local e testes não expõem nada). Segredo errado → 401 `{ "error": "Unauthorized" }`.
- Resposta 200 só com **contagens**: `{ checked, unsupported, invalid, skipped, remainingBudget, stoppedBy }`, em que `stoppedBy` é `done`, `deadline`, `budget`, `rate_limited` ou `running`. Nunca devolve indicadores, ids, usuários ou detalhes de provedor: o gatilho pode registrar a resposta em log público.
- O gatilho é o da D1. Qualquer que seja, chama o endpoint em produção com o segredo guardado no próprio serviço de agendamento, sem imprimi-lo.

### E6 — Variáveis (`shared/config.ts`, `.env.example`, README)

| Variável | Padrão | Faixa | Uso |
| --- | --- | --- | --- |
| `WATCHLIST_REFRESH_SECRET` | vazio (job desligado) | ≥ 32 caracteres quando definida | autenticação do gatilho |
| `WATCHLIST_REFRESH_INTERVAL_SECONDS` | 86400 | 3600–604800 | idade mínima para reavaliar um indicador |
| `WATCHLIST_REFRESH_BATCH_SIZE` | 2 | 1–50 | indicadores por execução |
| `WATCHLIST_REFRESH_DAILY_LIMIT` | 100 | 1–5000 | indicadores com coleta nas últimas 24 h |
| `WATCHLIST_REFRESH_DEADLINE_MS` | 27000 | 1000–290000 | prazo de uma execução; abaixo do `maxDuration` da função |

- Valor inválido falha em `validateConfig()` sem imprimir o valor (padrão atual).
- O padrão de `WATCHLIST_REFRESH_INTERVAL_SECONDS` coincide com o TTL do cache completo: uma reavaliação nunca é respondida por cache completo ainda válido.
- Com os padrões e VirusTotal a 15 s: no máximo 2 indicadores por execução. O segundo só começa depois dos 15 s do intervalo e precisa caber com o prazo do lookup (10 s), ou seja, até ~25 s mais o tempo de leitura do cache; por isso o prazo padrão é 27 s, deixando ~3 s para gravar os resultados e liberar o lease antes dos 30 s da função. O teto diário de 100 deixa cerca de 400 chamadas/dia do VirusTotal para os usuários.
- Correção de 2026-11-30, antes do código: o padrão proposto era 25 s, que nunca comportaria o segundo indicador (15 s + 10 s passam de 25 s por alguns milissegundos). A conta da D2 (2 por execução) não muda.

### E7 — API e tela da watchlist

- `GET /api/watchlist` passa a devolver os quatro campos novos de cada item. `POST`/`DELETE` não mudam.
- Opcional conforme D3: a tela da watchlist (`(app)/dashboard`, F5 da SPEC-FDE 006) mostra, por item, "Reavaliado em <data>" com o nível de risco e o score, ou "Ainda não reavaliado", "Email: integração ainda indisponível", "Indicador não pode ser consultado" (`invalid`) e "Fontes indisponíveis na última reavaliação" (`unavailable`). Sem score, mostra "dados insuficientes", nunca `0`. Textos novos ficam em funções puras em `lib/watchlist.ts`, com teste unitário, e seguem `src/frontend/AGENTS.md`.

### E8 — Documentação

- README: seção do job (o que faz, gatilho, variáveis, orçamento, limites conhecidos) e as variáveis no `.env.example`.
- `SPEC/README.md`: linha desta SPEC, item 3.2 da ordem de implementação e próximo ID livre.

## 4. Fora do escopo

- Alertas, notificação ou comparação entre a reavaliação atual e a anterior (#24). Esta SPEC só guarda o último resultado; o histórico, se o #24 precisar, fica com ele ou com o #22.
- Gravar a reavaliação em `AuditLog` (#22).
- Consulta de email (#29): itens `email` continuam `unsupported`.
- Mudar a validação do `POST /api/watchlist` (normalizar, recusar IP privado, impedir duplicata). O job só marca `invalid`; corrigir o cadastro exige SPEC própria.
- Coordenar entre instâncias o limite do lookup, o single-flight ou o intervalo por provedor (D1 da SPEC-FDE 009 continua valendo). O lease desta SPEC cobre só o job.
- Limpeza de cache vencido e monitoramento (#28).
- Reavaliação disparada pelo usuário ("reavaliar agora"): o botão "Consultar" da F5.3 já faz isso pelo lookup.

## 5. Decisões

### D1 — Onde roda o gatilho

**Decidida em 2026-11-30: opção A.**

A função da Vercel só roda quando chamada; alguém precisa chamar o endpoint em horário fixo.

- **A (recomendada): workflow agendado no GitHub Actions** (`.github/workflows/watchlist-refresh.yml`, `schedule` a cada 30 min, mais `workflow_dispatch`) que faz `curl` no endpoint com o secret `WATCHLIST_REFRESH_SECRET` do repositório. Versionado e revisável; frequência suficiente para o orçamento (até 2 × 48 = 96 indicadores/dia). Limites: o GitHub pode atrasar ou pular execuções em horário de pico, e desativa workflows agendados de repositório público sem atividade por 60 dias. O log é público, por isso a resposta só tem contagens (E5) e o `curl` não usa `-v`. Mudança em `.github/**` não tem merge automático (SPEC-FDE 004).
- **B: Vercel Cron** em `vercel.json`. Nativo e sem segredo fora da Vercel (a Vercel manda `CRON_SECRET` no `Authorization`), mas, segundo a documentação da Vercel para o plano Hobby, roda no máximo uma vez por dia e sem horário preciso: com lote de 2, só 2 indicadores/dia. Exigiria aceitar `GET` e conferir o plano no painel.
- **C: `pg_cron` + `pg_net` no Supabase de produção.** Frequência livre, mas a configuração e o segredo ficam no banco, fora do repositório, e as extensões precisam ser habilitadas manualmente.

### D2 — Frequência e orçamento padrão

**Decidida em 2026-11-30: opção A.**

- **A (recomendada):** os padrões de E6 — reavaliar cada indicador uma vez a cada 24 h, 2 por execução, no máximo 100 por dia.
- **B:** valores mais conservadores (por exemplo, 48 h e 50 por dia), se as cotas reais das contas forem menores ou se o uso pelos usuários crescer. Os valores são variáveis de ambiente: mudar depois não exige código.

### D3 — Mostrar o resultado na tela agora

**Decidida em 2026-11-30: opção A.**

- **A (recomendada):** incluir E7 completo (API e tela). Sem a tela, a reavaliação não aparece para o usuário até o #24.
- **B:** só a API devolve os campos; a tela fica para o #24.

## 6. Critérios de aceite

| # | Critério | Como conferir |
| --- | --- | --- |
| CA1 | `GET /api/lookup/...` mantém respostas, códigos e `Retry-After` depois da extração do serviço | testes de integração atuais sem mudar expectativas |
| CA2 | A seleção agrupa itens iguais de usuários diferentes, ordena nunca reavaliados e mais antigos primeiro, respeita lote, intervalo e orçamento, e marca `email` como `unsupported` e IP privado como `invalid` sem chamar provedor | testes unitários da função pura |
| CA3 | Sem `WATCHLIST_REFRESH_SECRET`: rota 404. Com ela: sem `Authorization` ou com segredo errado, 401; com o segredo, 200 só com contagens | testes de integração |
| CA4 | Uma execução com dois indicadores vencidos chama os provedores uma vez por indicador (fixtures), espera o intervalo entre eles e grava `lastCheckedAt`, `lastStatus`, `lastThreatScore` e `lastRiskLevel` em todos os itens de cada grupo | teste de integração com `tests/http-fixtures.ts` |
| CA5 | Falha total das fontes com cache de até 48 h grava `stale` com o score do cache; sem cache grava `unavailable` e preserva o score anterior; sem métrica grava `insufficient_data` com score `null` | testes de integração |
| CA6 | Duas execuções simultâneas: uma processa e a outra responde `stoppedBy: "running"` sem chamar provedor; lease vencido é retomado | teste de integração no PostgreSQL de teste |
| CA7 | Orçamento diário esgotado: `stoppedBy: "budget"`, sem chamada a provedor. Prazo curto: `stoppedBy: "deadline"`. `rate_limited` com `Retry-After`: `stoppedBy: "rate_limited"` | testes de integração |
| CA8 | Config inválida das variáveis de E6 falha sem imprimir o valor | testes unitários de `shared/config.ts` |
| CA9 | `db:check` reconhece as colunas e a tabela novas, com RLS e revogação | `scripts/database-schema.mjs`; teste de integração das migrations |
| CA10 | Nenhum teste faz chamada externa real; os sete checks do CI passam, sem dependência nova | PR |
| CA11 | (D3 = A) A tela mostra os estados de E7, sem score `0` quando não há métrica | testes unitários de `lib/watchlist.ts`; e2e se a tela mudar o fluxo |
| CA12 | Em produção, o gatilho roda pelo menos duas vezes seguidas, a resposta registrada tem só contagens e um item da watchlist mostra a data da reavaliação | manual, evidência na issue #23 sem valores secretos |

## 7. Dependências

- SPEC-FDE 009 validada (#20): concluída. O endpoint roda na função existente; o `maxDuration` de 30 s limita `WATCHLIST_REFRESH_DEADLINE_MS`.
- Configuração manual fora do repositório: `WATCHLIST_REFRESH_SECRET` no projeto backend da Vercel (Production) e no serviço de agendamento escolhido na D1; `db:deploy` da migration nova no Supabase de produção, como no procedimento da SPEC-FDE 009 (E6, passo 3).
- #24 (alertas) depende desta SPEC.

## 8. Como validar

**Automático (CI):** testes unitários da seleção (E3) e das variáveis (E6); testes de integração do endpoint, do lease, do orçamento, dos estados e da extração do serviço de lookup, todos com fixtures HTTP; `db:check` nas migrations de teste; builds do backend e do frontend; `npm run check:secrets`.

**Manual (registrar na issue #23, sem valores secretos):**

1. Aplicar a migration no Supabase de produção (`db:validate`, `db:deploy`, `db:check`).
2. Cadastrar `WATCHLIST_REFRESH_SECRET` na Vercel e no gatilho da D1; publicar o backend.
3. `curl -X POST` no endpoint sem segredo (401) e com o segredo (200 com contagens).
4. Com dois indicadores na watchlist, conferir após duas execuções agendadas que os itens têm `lastCheckedAt` e o resultado esperado, e que o log do gatilho não mostra indicador nem segredo (CA12).
5. Conferir no painel do VirusTotal e do AbuseIPDB que o consumo diário ficou dentro do orçamento.
