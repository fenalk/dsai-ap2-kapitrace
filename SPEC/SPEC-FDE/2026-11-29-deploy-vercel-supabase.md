# SPEC-FDE 009 — Deploy do backend e do frontend na Vercel com o banco no Supabase atual

- **ID:** SPEC-FDE 009
- **Prioridade:** P0
- **Data:** 2026-11-29
- **Status:** validada em 2026-11-30 (SPEC: PR #71; código: PR #72; correções do deploy: PRs #73, #74 e #75). Aprovada em 2026-11-29 pela responsável pelo repositório, com as recomendações de D1–D3 (opção A nas três). Evidências na issue #20. Pendente, fora dos critérios de aceite: mover a função para a região `pdx1` (E2; hoje roda em `iad1`) e remover as contas de teste antes de divulgar o link
- **Agente:** Claude Code (Claude Opus 5.5)
- **Origem:** issue #20 (item 1.3 da ordem de implementação). Decisão de hospedagem tomada pela responsável em 2026-11-29: Vercel para o backend e para o frontend, banco no projeto Supabase atual
- **SPECs relacionadas:** [SPEC-2026-10-06-supabase](../2026-10-06-supabase-postgresql-migration.md) (conexões, RLS, `db:deploy`), [SPEC-2026-10-06-auth](../2026-10-06-auth-and-middleware-reactivation.md) (JWT), [SPEC-FDE 001](2026-11-18-consulta-indicadores-seguranca.md) (prazos do lookup), [SPEC-FDE 007](2026-11-24-limite-tentativas-login.md) (limite de login por IP), [SPEC-FDE 008](2026-11-24-seguranca-segredos-dependencias.md) (`JWT_SECRET` do deploy)
- **Substitui:** o stub `SPEC/2026-09-30-deployment-strategy.md` (status `backlog`, sem requisitos)

## Contexto

- O sistema só roda localmente. O link do README (`https://dsai-ap1-kapitrace.vercel.app/`) é do projeto original (AP1).
- O repositório não tem `vercel.json` nem workflow de deploy. O README já diz que as URLs do banco, o `JWT_SECRET` e as chaves dos provedores ficam só no projeto **backend** da Vercel, e que o frontend precisa só de `NEXT_PUBLIC_API_BASE_URL`.
- O backend é Express 5 com entrada em `src/backend/src/server.ts`. Esse arquivo carrega `.env` se existir, roda `validateConfig()`, só depois importa `app.ts` (o Prisma inicializa no import) e chama `app.listen`.
- `app.ts` usa `cors({ exposedHeaders: ['Retry-After'] })` **sem restrição de origem**.
- `login-limit.ts` e `lookup-limit.ts` usam `req.ip`, e o Express não confia em cabeçalhos de proxy (`trust proxy` desligado). A SPEC-FDE 007 e o README avisam que, atrás de proxy, sem essa configuração todos os usuários dividem o mesmo IP.
- Estado mantido em memória por processo: contadores de login (007), limite do lookup (30 req/min), single-flight do lookup e cooldown/intervalo mínimo por provedor (`intelligence/http.ts`). Na Vercel o backend roda como função, e várias instâncias podem existir ao mesmo tempo.
- O `DATABASE_URL` no pooler 6543 já é validado com `pgbouncer=true` e `sslmode=require`. As migrations habilitam RLS e revogam `PUBLIC`/`anon`/`authenticated`.
- A SPEC-FDE 008 deixou para este item a geração do `JWT_SECRET` de produção.
- A SPEC-FDE 007 está `implementada`, com a validação manual pendente. O item 1.4 da ordem de implementação é pré-requisito do deploy.

## 1. Problema

1. Não existe URL pública: o cliente não consegue usar o sistema.
2. Atrás do proxy da Vercel, sem `trust proxy`, o limite de login e o do lookup contam todos os usuários como um único IP. Um atacante bloquearia o login de todos, e o limite por conta deixaria de ser por cliente.
3. A API aceita qualquer origem via CORS. Não há cookie de sessão (o token vai no `Authorization`), mas o deploy público deve aceitar só o frontend oficial.
4. Não há procedimento escrito para subir, migrar o banco e conferir o resultado. Um deploy feito de memória pode expor segredos no frontend ou rodar migration pelo build.

## 2. Resultado esperado

- Dois projetos na Vercel, um por pasta (`src/backend`, `src/frontend`), publicados a partir do `main`, com URLs `*.vercel.app`.
- O backend usa o Supabase atual pelo pooler de transação. As migrations são aplicadas por `db:deploy` e conferidas por `db:check`, fora do build.
- O login e o lookup identificam o IP real do cliente na Vercel sem aceitar um `X-Forwarded-For` forjado.
- A API aceita, via CORS, só as origens configuradas.
- Nenhum segredo aparece no bundle do frontend, nos logs ou no repositório.
- Com a URL pública: `/health` responde, e cadastro, login e consulta de um IP público funcionam. O README aponta para o link novo.

## 3. Escopo

### E1 — Entrada do backend na Vercel

- Criar a entrada que a Vercel executa como função. Ela deve manter a ordem de hoje: carregar `.env` se existir, rodar `validateConfig()` e só depois importar `app.ts`. A entrada exporta o `app` do Express e não chama `listen`.
- `npm run dev` e `npm start` continuam funcionando como hoje, com `server.ts`.
- A forma exata (suporte nativo da Vercel a Express ou um handler em `api/`) fica a critério da implementação, que deve documentá-la no README. Sem dependência nova (`AGENTS.md`, seção 8).
- Config inválida continua falhando rápido e sem imprimir valores. Na Vercel isso aparece como erro da função, não como resposta com detalhes.
- `src/backend/package.json` declara `engines.node` `22.x`, a mesma major do CI (`NODE_VERSION: '22'`). Com `>=22`, a Vercel escolhia a major mais nova (26.x), que o CI não testa (ajuste de 2026-11-30, PR de correção do deploy).
- O `prisma generate` do `postinstall` roda no build da Vercel. O build **não** roda `db:deploy` nem acessa o banco.

### E2 — Configuração versionada (`src/backend/vercel.json`, se a forma escolhida em E1 exigir)

- Duração máxima da função maior que `LOOKUP_DEADLINE_MS` mais margem (padrão 10 s; usar pelo menos 30 s).
- Região da função igual ou próxima à do projeto Supabase, conferida no painel.
- Nenhum valor de ambiente nem segredo neste arquivo.

### E3 — IP real do cliente atrás do proxy (`shared/config.ts`, `app.ts`)

- Nova variável `TRUST_PROXY`, validada por `validateConfig()`: vazia ou ausente = desligada (comportamento atual, inclusive nos testes); um inteiro de 1 a 3 = número de saltos de proxy confiáveis, aplicado com `app.set('trust proxy', n)`. Qualquer outro valor falha com `Invalid configuration: TRUST_PROXY`.
- Na Vercel: `TRUST_PROXY=1`. A validação (CA5) confirma que o `req.ip` é o do cliente e que um `X-Forwarded-For` enviado pelo cliente não troca a chave do limite.
- `login-limit.ts` e `lookup-limit.ts` continuam usando `req.ip`. Atualizar o comentário de `login-limit.ts` para citar `TRUST_PROXY`.

### E4 — CORS restrito (`shared/config.ts`, `app.ts`)

- Nova variável `CORS_ORIGINS`: lista separada por vírgula de origens exatas (`https://<frontend>.vercel.app`). Cada item precisa ser uma origem `http(s)` válida, sem caminho, query ou barra final; senão, `Invalid configuration: CORS_ORIGINS`.
- Definida: só essas origens recebem `Access-Control-Allow-Origin`, e `Retry-After` continua exposto. Origem fora da lista não recebe os cabeçalhos CORS, e a resposta não revela a lista.
- Vazia ou ausente: comportamento atual (qualquer origem), para desenvolvimento local e testes. Na Vercel ela é obrigatória pelo procedimento (E6).
- Requisições sem `Origin` (curl, `/health`) continuam atendidas.

### E5 — Variáveis de ambiente

Backend (projeto Vercel do backend, escopo **Production**):

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | pooler de transação (6543) com `pgbouncer=true&sslmode=require`; recomendado `connection_limit=1` para funções |
| `DIRECT_URL` | conexão direta ou pooler de sessão (5432) com `sslmode=require` |
| `JWT_SECRET` | novo, aleatório, com 32 caracteres ou mais, diferente do local e dos valores antigos citados na SPEC-FDE 008 |
| `ABUSEIPDB_API_KEY`, `VIRUSTOTAL_API_KEY` | chaves reais (as demais ficam vazias = `not_configured`, como hoje) |
| `TRUST_PROXY` | `1` |
| `CORS_ORIGINS` | URL de produção do frontend |
| demais (`LOOKUP_*`, `LOGIN_*`, `*_MIN_INTERVAL_MS`) | padrões do `.env.example`, salvo motivo registrado |

Frontend (projeto Vercel do frontend): só `NEXT_PUBLIC_API_BASE_URL` com a URL de produção do backend. Ela é embutida no build: trocar o valor exige novo deploy do frontend.

- `src/backend/.env.example` ganha `TRUST_PROXY=` e `CORS_ORIGINS=` vazios, com comentário de uso.
- Nenhum valor real vai para o repositório, para a issue ou para registros de sessão.

### E6 — Procedimento de deploy (README, seção nova "Deploy")

1. Criar os dois projetos na Vercel ligados a `fenalk/dsai-ap2-kapitrace`, com Root Directory `src/backend` e `src/frontend`, e branch de produção `main`.
2. Cadastrar as variáveis de E5 (D2 define o escopo das previews).
3. Na máquina da responsável, com o `.env` apontando para o Supabase atual: `npm run db:validate`, `npm run db:deploy`, `npm run db:check`. Sem `db push` ou reset.
4. Publicar o backend, anotar a URL e conferir `/health`.
5. Publicar o frontend com `NEXT_PUBLIC_API_BASE_URL` apontando para o backend; depois, preencher `CORS_ORIGINS` no backend com a URL do frontend e publicar o backend de novo.
6. Rodar a verificação pós-deploy ("Como validar").
7. Atualizar o link do README.

O README também registra os limites conhecidos do deploy (D1, D3) e que migrations nunca rodam no build.

### E7 — Documentação de SPECs

- Marcar o stub `SPEC/2026-09-30-deployment-strategy.md` como `substituída` por esta SPEC.
- Atualizar `SPEC/README.md`: linha da SPEC-FDE 009, item 1.3 da ordem de implementação e o próximo ID livre.

## 4. Fora do escopo

- Domínio próprio. A URL é a `*.vercel.app` gerada pela Vercel.
- Novo projeto Supabase ou banco separado de produção.
- Mover os limites e o single-flight para estado compartilhado (ver D1; se for necessário, SPEC própria).
- Workflow de deploy no GitHub Actions: a Vercel publica pela integração com o GitHub. Os checks da SPEC-FDE 004 continuam valendo antes do merge.
- Sessão persistente (#21), monitoramento e limpeza de cache (#28), job agendado (#23), docker-compose (#27).
- `/health` checando o banco (fica para o #28).

## 5. Decisões

### D1 — Limites e estado em memória em várias instâncias

**Decidida em 2026-11-29: opção A.**

Na Vercel podem existir várias instâncias da função, e cada uma tem seus próprios contadores. Na pior hipótese, o limite efetivo de login, do lookup e do intervalo mínimo por provedor é multiplicado pelo número de instâncias ativas.

- **A (recomendada):** aceitar o estado por instância neste deploy acadêmico, de baixo tráfego, e registrar o risco no README e na SPEC-FDE 007. Com pouco tráfego, a Vercel tende a reutilizar a mesma instância.
- **B:** antes do deploy, mover os contadores de login para o PostgreSQL (tabela e migration novas). Exige SPEC própria e atrasa o deploy.
- **C:** A, mais uma regra de limite de requisições no firewall da Vercel para `POST /api/auth/login`, se o plano usado oferecer. A regra é configurada no painel, não fica no repositório, e deve ser registrada na issue.

### D2 — Deploys de preview

**Decidida em 2026-11-29: opção A.**

A Vercel cria um deploy de preview para cada branch e PR.

- **A (recomendada):** segredos do backend só no escopo Production, e previews do backend desativadas. Previews do frontend continuam (não têm segredo), mas não alcançam a API de produção por causa do CORS: servem só para revisar a interface.
- **B:** previews do backend com as mesmas variáveis. Rejeitada na recomendação: código de PR ainda não revisado rodaria com o banco e as chaves de produção.

### D3 — O banco atual vira o de produção

**Decidida em 2026-11-29: opção A. Premissa corrigida em 2026-11-30:** ao configurar o deploy, verificou-se que o `.env` local apontava para um PostgreSQL local, não para um Supabase. O deploy usa um projeto Supabase novo, só de produção, e o desenvolvimento local continua no PostgreSQL local. Os ambientes já ficam separados, o risco descrito abaixo não se aplica, e o item "Novo projeto Supabase" de "Fora do escopo" deixou de valer. As migrations foram aplicadas exportando `DATABASE_URL` e `DIRECT_URL` só no shell: `process.loadEnvFile` não sobrescreve variáveis já definidas, então o `.env` local não muda.

O texto original, mantido como registro: o Supabase atual guarda contas e caches criados durante o desenvolvimento, e o `.env` local aponta para ele.

- **A (recomendada):** manter os dados e o uso local por enquanto, e registrar o risco no README. Contas de teste conhecidas são removidas antes de divulgar o link. Separar os ambientes fica para o #27 (docker-compose).
- **B:** depois do deploy, o `.env` local deixa de apontar para o Supabase. Exige um PostgreSQL local para desenvolver, que hoje só existe na suíte de testes.

## 6. Critérios de aceite

| # | Critério | Como conferir |
| --- | --- | --- |
| CA1 | `npm run dev` e `npm start` do backend continuam funcionando, e a entrada da Vercel valida a config antes de importar `app.ts` | teste unitário ou de integração da entrada; execução local |
| CA2 | `TRUST_PROXY` ausente: `req.ip` ignora `X-Forwarded-For` (comportamento atual). `TRUST_PROXY=1`: o limite de login usa o IP do cabeçalho, e clientes diferentes têm contadores diferentes. Valor inválido falha sem imprimir o valor | testes de integração e unitários |
| CA3 | `CORS_ORIGINS` definida: origem listada recebe `Access-Control-Allow-Origin` e `Access-Control-Expose-Headers: Retry-After`; origem fora da lista não recebe; sem `Origin`, a resposta é normal. Ausente: comportamento atual. Valor inválido falha | testes de integração e unitários |
| CA4 | Os sete checks do CI passam, sem dependência nova | PR |
| CA5 | Na URL pública, com `TRUST_PROXY=1`: depois de 5 logins errados de um cliente para um email, outro cliente (outra rede) ainda faz login com esse email; um `X-Forwarded-For` forjado não zera o bloqueio | manual, registrado na issue #20 |
| CA6 | `/health` responde 200; cadastro, login, consulta de um IP público (`source: api`, depois `source: cache`) e watchlist funcionam pelo frontend publicado | manual |
| CA7 | Do frontend publicado, a consulta lê `Retry-After` num 429; de uma origem fora da lista, o navegador bloqueia a resposta da API | manual |
| CA8 | O build do frontend (`.next/static`) não contém `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET` nem nome ou valor de chave de provedor | busca no artefato de build com os valores fora do log |
| CA9 | `db:check` passa no banco de produção; build da Vercel não roda migration (log do build) | manual |
| CA10 | `JWT_SECRET` de produção tem 32 caracteres ou mais e difere do local; nenhum valor real aparece no repositório, na issue ou nos logs da função | manual; `npm run check:secrets` |
| CA11 | README com o link novo, a seção "Deploy" e os limites conhecidos; stub marcado como `substituída`; índice atualizado | revisão da PR |

## 7. Dependências

- #18 (SPEC-FDE 001 validada) e #56 (SPEC-FDE 008 validada): concluídas.
- SPEC-FDE 007: código mesclado. A validação manual pendente pode ser feita no ambiente publicado, junto com o CA5, antes de divulgar o link.
- Contas na Vercel (ligada ao GitHub) e acesso ao painel do Supabase atual: configuração manual, fora do repositório.

## 8. Como validar

**Automático (CI):** testes unitários de `TRUST_PROXY` e `CORS_ORIGINS` em `shared/config.ts`; testes de integração para o IP do limite de login com e sem `TRUST_PROXY`, CORS com origem permitida, negada e ausente, e a entrada da Vercel; `npm run check:secrets`; builds do backend e do frontend.

**Manual (registrar na issue #20, sem valores secretos):**

1. `db:validate`, `db:deploy` e `db:check` no Supabase atual (CA9).
2. Publicar o backend e conferir `curl -i <backend>/health` (CA6).
3. Publicar o frontend e preencher `CORS_ORIGINS` (E6, passo 5).
4. Pelo navegador: cadastro, login, consulta de IP público duas vezes (`api`, depois `cache`), consulta de domínio, item na watchlist (CA6).
5. Limite de login de dois clientes diferentes e com `X-Forwarded-For` forjado (CA5).
6. `fetch` para a API a partir de outra origem, no console do navegador (CA7).
7. Busca dos nomes e valores sensíveis no build do frontend (CA8).
8. Conferir o README publicado e o link (CA11).
