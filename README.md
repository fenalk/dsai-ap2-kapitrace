# 🛡️ KapiTrace — Threat Intelligence & IP Reputation

**Autores:** Fernanda Borges e Artur Gomes · Projeto acadêmico — UFPA, DSAI (AP2, 2026)

🔗 **Aplicação:** <https://dsai-ap2-kapitrace.vercel.app/> · **API (saúde):** <https://kapitrace-backend.vercel.app/health>

> **Por que este repositório?** Escolhemos o KapiTrace para aprofundar nossos conhecimentos em cibersegurança, aprendendo na prática a coletar, normalizar e avaliar evidências de ameaças a partir de fontes reais de reputação de IPs, domínios e hashes.

---

## 📦 Entrega do ciclo FDE

O ciclo FDE (2026-11-17 a 2026-11-30, SPEC-FDE 001–015) foi devolvido ao repositório original em [hug0mgs/dsai-ap1-kapitrace#10](https://github.com/hug0mgs/dsai-ap1-kapitrace/pull/10), com complemento em [#11](https://github.com/hug0mgs/dsai-ap1-kapitrace/pull/11). Os documentos ficam em [`entrega/`](entrega/):

| Documento | Conteúdo |
| --- | --- |
| [Revisão do código gerado](entrega/revisao-codigo.md) | Verificações executadas (220 testes unitários, 109 de integração, build, lint, segredos), pontos fortes e 8 achados por severidade. Nenhum é alto; dois médios ficam para o backlog: limites de taxa por instância serverless e `AuditLog` sem retenção |
| [Custo de uso medido](entrega/custo.md) | Tokens e US$ por sessão, medidos com [`token-cost.mjs`](entrega/token-cost.mjs) sobre os transcripts do Claude Code. Inclui o teto da revisão por IA no CI e o que consome em produção |
| [Relatório final](entrega/relatorio-final.md) | Ponto de partida, o que foi entregue por fase e o estado de cada SPEC, backlog recomendado e lições |
| [Notas de passagem](entrega/notas-passagem.md) | O que mudou, variáveis para ligar no repositório original, rollback (`git revert -m 1 44b7d61`) e custo em tokens |

**Custo medido (Claude Code, Claude Opus 5.5, equivalente na API):**

| Item | US$ |
| --- | --: |
| Sessões de desenvolvimento (28 transcripts, 1.780 chamadas) | 128,98 |
| Sessão de entrega | 2,35 |
| **Total** | **131,33** |
| Revisão por IA no CI (DeepSeek, teto) | < 1,00 |

Para medir de novo: `node entrega/token-cost.mjs ~/.claude/projects/<pasta-do-projeto>/*.jsonl`.

---

## 🔎 O que é o KapiTrace

O KapiTrace é uma plataforma de **inteligência de ameaças**. Você informa um **IP**, um **domínio** ou o **hash** de um arquivo, e a aplicação consulta até **7 serviços de reputação** ao mesmo tempo. Ela junta as evidências e mostra um **ThreatScore de 0 a 100**, com o nível de risco e o que cada fonte respondeu.

**O que você pode fazer:**

- **Consultar indicadores:** IPv4/IPv6 públicos, domínios e hashes MD5, SHA-1 ou SHA-256. Aceita também indicadores "defanged" (`8.8.8[.]8`, `hxxps://…`) e URLs, de onde extrai o domínio.
- **Entender o resultado:** score, faixa de risco (Baixo, Suspeito, Alto, Crítico), cobertura das evidências e o status de cada fonte (consultada, sem registro, não configurada, com falha).
- **Acompanhar indicadores na watchlist:** guarde IPs, domínios e hashes, filtre por tipo e consulte de novo com um clique.
- **Gerar relatórios em PDF:** da watchlist e do histórico de consultas, filtrados por tipo.
- **Rever o que já consultou:** cada consulta fica no histórico da sua conta.

**Princípio central: não fabricar reputação.** Sem evidência válida, o score fica vazio ("Sem dados"), nunca `0`. Se nenhuma fonte responde e não há cache, a API devolve 503 e explica o motivo. A aplicação **só lê** dados públicos dos provedores: não envia arquivos, não submete URLs e não faz varredura ativa. Consulta de **email** ainda não está disponível.

---

## ⚙️ Como funciona uma consulta

1. Você entra na conta (JWT). Só usuários autenticados consultam.
2. O backend valida e normaliza o indicador. Entrada inválida ou IP privado é recusada antes de qualquer chamada externa.
3. Se houver um resultado recente no **cache** (PostgreSQL), ele é devolvido na hora.
4. Senão, os provedores configurados são consultados **em paralelo**, com prazo de 5 s por fonte e 10 s no total.
5. As evidências viram métricas, e o **motor do ThreatScore** (uma função pura, sem I/O) calcula o score.
6. O resultado vai para o cache (24 h; 5 min se for parcial) e para o histórico da conta.

**Como o ThreatScore é calculado:**

| Métrica | Peso | Fonte |
| --- | ---: | --- |
| Confiança de abuso | 0,35 | AbuseIPDB |
| Detecções maliciosas | 0,40 | VirusTotal |
| Exposição a vulnerabilidades | 0,15 | Shodan |
| Atividade suspeita | 0,10 | GreyNoise |

Os pesos são renormalizados sobre as métricas disponíveis. Para domínio e hash, só as detecções do VirusTotal se aplicam. A **cobertura de evidências** mostra quanto dos pesos teve dado real.

| Faixa | Score |
| --- | --- |
| Baixo | 0–19 |
| Suspeito | 20–49 |
| Alto | 50–79 |
| Crítico | 80–100 |

**Resiliência:**
- Se as fontes falham, um resultado real de até 48 h pode ser devolvido como **desatualizado**.
- Um provedor que responde "sem registro" não deixa o resultado parcial; só falhas deixam.
- Há limites por usuário: 30 consultas por minuto e bloqueio temporário após várias senhas erradas no login.

---

## 🤖 Ferramentas e Modelos de IA Utilizados

| Ferramenta / Plataforma | Modelo | Função no Projeto |
| --- | --- | --- |
| **Claude Code** | **Claude Opus 5.5** | SPECs FDE 001–015 e suas implementações: consulta real, mensagens de login e cadastro, experiência do frontend, limite de login, segurança de dependências, deploy na Vercel, reconsulta agendada, monitoramento, relatórios em PDF, demais provedores e histórico |
| **Codex** | **GPT-6** | SPECs datadas, migração de mocks para HTTP nativo, resiliência e cache, segurança, autenticação Bearer/JWT, migração Supabase/PostgreSQL e testes nativos de banco e interface |
| **Antigravity IDE** | **Gemini 3.8 Flash** | Especificação formal (SDD), arquitetura, motor do ThreatScore, validadores RFC e automação da suíte de testes |
| **DeepSeek** | **deepseek-flash** | Revisor automatizado de PRs no CI (veredito e merge automatizado sob regras fixas) |
| **Claude Code** | Claude 3.5 Sonnet | Prototipação e scaffolding inicial |
| **Devin AI** | Devin Engine | Configuração de ambiente e integração contínua |

Cada commit feito com IA registra a ferramenta e a SPEC nos trailers `Agent:` e `Spec:` (`git log --format='%h %(trailers:key=Agent,key=Spec)'`).

---

## 🚀 Stack Tecnológica

| Camada | Tecnologia |
| --- | --- |
| **Frontend** | Next.js 16 (App Router) + React 19 + TypeScript |
| **Estilização** | CSS vanilla (`globals.css`), tema escuro de cibersegurança |
| **Backend** | Node.js 22 + Express 5 + TypeScript |
| **Banco** | PostgreSQL 16 + Prisma 5.22 (Supabase em produção) |
| **Autenticação** | JWT (HS256) + bcrypt; sessão só em memória no navegador |
| **Cache** | Tabelas no PostgreSQL, com TTL e limpeza diária |
| **Testes** | `node:test` + `node:assert`; e2e com Chrome via CDP próprio (sem Jest, Playwright ou Selenium) |
| **Deploy e CI** | Vercel (backend e frontend) + GitHub Actions (CI, revisão por IA, monitoramento) |

---

## 📡 APIs Integradas

As **7 APIs estão integradas**. Cada uma só é chamada quando a chave correspondente está configurada no backend; sem chave, a fonte aparece como "Não configurada" e não atrapalha o resultado.

| API | Aplica a | O que traz | Variável |
| --- | --- | --- | --- |
| **AbuseIPDB** | IP | confiança de abuso e denúncias (entra no score) | `ABUSEIPDB_API_KEY` |
| **VirusTotal** | IP, domínio, hash | detecções por antivírus e motores (entra no score) | `VIRUSTOTAL_API_KEY` |
| **Shodan** | IP | portas expostas e CVEs com CVSS ≥ 7 (entra no score) | `SHODAN_API_KEY` |
| **GreyNoise Community** | IPv4 | classificação `malicious`/`benign` (entra no score) | `GREYNOISE_API_KEY` |
| **AlienVault OTX** | IP, domínio, hash | pulsos de inteligência (contexto) | `OTX_API_KEY` |
| **URLScan.io** | domínio | resultados de busca (contexto) | `URLSCAN_API_KEY` |
| **IPInfo** | IP | país, organização e ASN (contexto) | `IPINFO_TOKEN` |

**Cotas:** cada provedor tem o próprio limite, conforme o plano da conta. O intervalo mínimo entre chamadas é configurável por `<PROVEDOR>_MIN_INTERVAL_MS`; o VirusTotal usa 15 s por padrão. O plano gratuito do GreyNoise tem só **50 consultas por semana**, pouco para o uso do sistema; a decisão de mantê-lo desligado em produção está registrada na issue #33. Detalhes e validação das chaves: [SPEC-FDE 013](SPEC/SPEC-FDE/2026-11-30-ativacao-demais-provedores.md).

---

## 🖥️ Telas e percurso do frontend

O percurso completo funciona no desktop e no celular: página inicial → cadastro/login → consulta → resultado → watchlist → relatórios → sair.

| Tela | O que oferece |
| --- | --- |
| `/` | Página inicial com busca: leva à consulta e, sem sessão, passa pelo login antes. |
| `/login` | Abas "Entrar" e "Criar conta", mostrar/ocultar senha, mensagens de erro claras em português. |
| `/lookup` | Campo único com detecção automática do tipo (IP, domínio, hash). Mostra o medidor do ThreatScore, a cobertura de evidências, a origem (consulta nova ou cache), as fontes agrupadas por status, avisos de resultado parcial ou desatualizado, copiar e "Adicionar à Watchlist". Atalho para as últimas consultas da sessão. |
| `/dashboard` | Watchlist em tabela (desktop) ou cards (celular), filtro por tipo, busca, "Consultar", remoção com "Desfazer" e a última reavaliação de cada item. |
| `/dashboard/relatorio` | **Relatório da watchlist em PDF:** filtro por tipo, pré-visualização e "Salvar em PDF" pela janela de impressão do navegador. Sem dados aparece como "Sem dados", nunca 0. |
| `/historico` | **Histórico de consultas:** as últimas 100 consultas da conta, com data, tipo, indicador, resultado e origem; filtro por tipo e "Salvar em PDF". |

**Sessão:** o token fica só na memória da aba (nada em `localStorage` ou cookies). Recarregar a página ou fechar a aba exige novo login. Por isso os relatórios abrem na mesma aba.

**Layout e acessibilidade:** barra lateral fixa a partir de 1024 px, recolhida entre 768 e 1023 px e gaveta abaixo de 768 px. Navegação completa por teclado, foco visível, link "Pular para o conteúdo", papéis ARIA, e animações desligadas com `prefers-reduced-motion`.

---

## ⚡ Como Rodar

**Pré-requisitos:** Node.js **22+**, Docker (para o PostgreSQL local e para os testes) e, para o e2e, Google Chrome ou Chromium.

### 1. Banco local (PostgreSQL 16 no Docker)

```bash
docker run -d --name kapitrace-db -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=kapitrace -e POSTGRES_PASSWORD=<uma-senha-local> -e POSTGRES_DB=kapitrace \
  postgres:16
```

### 2. Backend (porta 4000)

```bash
cd src/backend
cp .env.example .env
```

Preencha no `.env`:
- `DATABASE_URL` e `DIRECT_URL`: `postgresql://kapitrace:<uma-senha-local>@127.0.0.1:55432/kapitrace`;
- `JWT_SECRET`: 32 caracteres ou mais (`node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`);
- as chaves dos provedores que quiser usar. Com só `ABUSEIPDB_API_KEY` e `VIRUSTOTAL_API_KEY` a aplicação já funciona.

```bash
npm install            # também gera o cliente Prisma
npm run db:validate
npm run db:deploy      # aplica as migrations versionadas
npm run db:check       # confere conexão, tabelas, RLS e permissões
npm run dev            # tsx watch
```

Ao subir, o log mostra só os **nomes** das fontes configuradas, nunca os valores: `Threat intelligence providers configured: ABUSEIPDB, VIRUSTOTAL`.

### 3. Frontend (porta 3000)

Em outro terminal:

```bash
cd src/frontend
cp .env.example .env.local   # NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
npm install
npm run dev
```

Abra <http://localhost:3000>, crie uma conta e consulte, por exemplo, `8.8.8.8`, `example.com` ou o SHA-256 do arquivo de teste EICAR (`275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f`).

**Cuidados:**
- Mantenha um backend só rodando. Dois `npm run dev` ao mesmo tempo disputam a porta 4000, e o navegador pode falar com o antigo.
- Ao mudar o `.env`, reinicie o backend.
- Ao trocar de branch com migrations novas, rode `npm run db:deploy` de novo.

### Rotas da API

| Método e rota | Autenticação | Uso |
| --- | --- | --- |
| `POST /api/auth/register`, `POST /api/auth/login` | pública | cadastro e login (devolve o JWT) |
| `POST /api/auth/refresh` | JWT | renova o token |
| `GET /api/lookup/{ip\|domain\|hash}/{indicador}` | JWT | consulta |
| `GET`, `POST /api/watchlist` · `DELETE /api/watchlist/{id}` | JWT | watchlist do próprio usuário |
| `GET /api/watchlist/report?types=ip,domain,hash` | JWT | dados do relatório da watchlist (não consulta provedores) |
| `GET /api/history?limit=50` | JWT | histórico de consultas do próprio usuário (até 100) |
| `GET /health` | pública | estado do banco e dos provedores |

---

## 🧪 Testes

```bash
npm run check:secrets      # procura segredos e arquivos .env no Git
npm run test:unit          # não precisa de banco
npm run test:integration   # sobe um PostgreSQL 16 descartável no Docker
CHROME_BIN=/usr/bin/google-chrome npm run test:e2e
npm test                   # unit + integration + e2e
npm --prefix src/backend run build
npm --prefix src/frontend run lint && npm --prefix src/frontend run build
```

- **Nenhum teste chama provedores de verdade.** A fronteira HTTP externa é interceptada, e qualquer chamada não simulada é bloqueada.
- **Cada suíte roda num schema próprio**, com as mesmas migrations do deploy. Os testes nunca usam o `DATABASE_URL` de produção e recusam endereços do Supabase.
- **O e2e sobe o frontend e o Chrome** e percorre o fluxo completo: login, consulta, watchlist, relatórios, histórico, 401 e celular.
- **Em 2026-12-01:** 220 testes unitários, 109 de integração e o percurso e2e passando.

---

## 📁 Estrutura do Monorepo

```
dsai-ap2-kapitrace/
├── README.md · AGENTS.md · package.json       # fachada: testes e check:secrets
├── SPEC/                         # Especificações (SDD); índice em SPEC/README.md
│   └── SPEC-FDE/                 # SPECs FDE 001–015, datadas pela criação
├── entrega/                      # revisão de código, custo, relatório final e notas de passagem
├── src/
│   ├── backend/                  # API Express
│   │   ├── api/index.ts          # entrada da função na Vercel
│   │   ├── vercel.json           # rewrite, duração máxima e cron de limpeza
│   │   ├── prisma/               # schema e migrations versionadas
│   │   └── src/
│   │       ├── server.ts · load-app.ts      # entrada local; carrega .env e valida a config
│   │       ├── middleware/       # autenticação, limite de login e de consulta
│   │       ├── modules/
│   │       │   ├── auth/         # cadastro, login e refresh (JWT)
│   │       │   ├── lookup/       # cache, single-flight e fallback desatualizado
│   │       │   ├── intelligence/ # chamadas HTTP e normalização por provedor
│   │       │   ├── threat-analyzer/  # validadores e motor puro do ThreatScore
│   │       │   ├── watchlist/    # CRUD, relatório e reconsulta agendada
│   │       │   ├── history/      # histórico de consultas (AuditLog)
│   │       │   └── monitoring/   # /health, estado dos provedores e limpeza do cache
│   │       └── shared/           # config validada, Prisma, logs sem dados sensíveis
│   └── frontend/                 # Next.js 16 (App Router)
│       └── src/
│           ├── app/              # /, /login e área autenticada (lookup, dashboard, relatório, histórico)
│           ├── components/       # shell, menu do usuário e componentes de UI
│           └── lib/              # regras puras testáveis, sessão em memória e cliente da API
├── tests/{unit,integration,e2e}/ # + helpers de banco e fixtures HTTP
├── scripts/                      # runner de testes, banco (deploy/check/baseline) e check de segredos
├── .github/                      # workflows de CI, revisão por IA, monitoramento e reconsulta
├── prompts/sessoes/              # registros das sessões com agentes de IA
└── metrics/                      # relatórios de linhas de código
```

---

## 🗄️ Supabase/PostgreSQL

Em produção, o banco é um projeto **Supabase só de produção**; o desenvolvimento usa o PostgreSQL local. O backend usa Prisma com usuário e senha do banco, sem Supabase Auth nem SDK. As migrations habilitam **RLS** e revogam o acesso de `PUBLIC`, `anon` e `authenticated`: só o backend lê e grava.

No painel do Supabase (**Connect → Connection String**), use:

| Variável | Conexão | Obrigatório na URL |
| --- | --- | --- |
| `DATABASE_URL` | Transaction Pooler, porta **6543** | `?pgbouncer=true&sslmode=require` (em funções, também `&connection_limit=1`) |
| `DIRECT_URL` | Session Pooler, porta **5432** (usado nas migrations) | `?sslmode=require` |

⚠️ O modelo de URL que o Supabase mostra **não traz `sslmode=require`**. Sem ele, o backend se recusa a subir ("requires TLS for Supabase"). Use só letras e números na senha do banco, para não precisar codificá-la na URL.

**Aplicar migrations em produção:** exporte as duas URLs **só no shell** e rode `npm run db:validate`, `npm run db:deploy` e `npm run db:check` em `src/backend`. Não edite o `.env` local, que continua no banco local. Se as tabelas já tiverem sido criadas pelo SQL Editor, rode antes `npm run db:baseline`. Nenhum script apaga ou recria dados. Migration nova deve ser aplicada **antes** do merge do código que depende dela.

Referências: [Prisma no Supabase](https://supabase.com/docs/guides/database/prisma) · [Transaction Pooler e prepared statements](https://supabase.com/docs/guides/troubleshooting/disabling-prepared-statements-qL8lEL)

---

## ☁️ Deploy na Vercel

Backend e frontend são **dois projetos** na Vercel, ligados a este repositório. Um merge no `main` publica os dois automaticamente; o backend só publica a partir do `main` (branches e PRs não geram preview do backend). Especificação: [SPEC-FDE 009](SPEC/SPEC-FDE/2026-11-29-deploy-vercel-supabase.md).

**Variáveis do backend** (escopo **Production**):

| Variável | Valor |
| --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | como na seção do Supabase |
| `JWT_SECRET` | aleatório, 32+ caracteres, diferente do local |
| chaves dos provedores | as que estiverem validadas (veja APIs Integradas) |
| `TRUST_PROXY` | `1`: os limites usam o IP real do cliente |
| `CORS_ORIGINS` | URL do frontend, sem barra final |
| `CRON_SECRET` | aleatório, 32+ caracteres (limpeza diária do cache) |

**Variável do frontend:** só `NEXT_PUBLIC_API_BASE_URL`, com a URL do backend. Ela é embutida no build: mudar o valor exige publicar de novo.

**Cuidados que aprendemos na prática:**
- **Variável nova ou alterada só vale num deploy novo.** Depois de mudar, faça **Redeploy**.
- **Se o backend cair ao subir** (`FUNCTION_INVOCATION_FAILED`), a causa costuma ser uma variável inválida. Os logs da função mostram o **nome** dela, nunca o valor.
- **Depois de um "Instant Rollback"**, a Vercel deixa de promover os deploys novos sozinha, até alguém promover um deles.
- **O plano gratuito tem limite diário de deploys.** Cada push em PR gera um preview do frontend.

**Limites conhecidos:** os limites de login e de consulta, o single-flight e o intervalo por provedor ficam em memória **por instância** da função.

---

## 🔄 Recursos operacionais

| Recurso | Situação | Especificação |
| --- | --- | --- |
| **Saúde:** `/health` com banco e provedores | ativo | [SPEC-FDE 011](SPEC/SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md) |
| **Alerta:** workflow `Monitor` abre uma issue se o `/health` falhar duas vezes seguidas | implementado; **falta a variável de repositório `MONITOR_HEALTH_URL`** (sem ela, o workflow só avisa) | [SPEC-FDE 011](SPEC/SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md) |
| **Limpeza do cache:** Vercel Cron diário apaga cache com mais de 72 h | implementada; depende do `CRON_SECRET` no backend da Vercel | [SPEC-FDE 011](SPEC/SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md) |
| **Histórico de consultas:** cada consulta grava tipo, indicador, resultado, origem e score no `AuditLog` | ativo | [SPEC-FDE 014](SPEC/SPEC-FDE/2026-11-30-historico-consultas-auditlog.md) |
| **Reconsulta agendada da watchlist:** GitHub Actions a cada 30 min, em lotes pequenos e com orçamento diário | implementada; **falta ligar em produção** (`WATCHLIST_REFRESH_SECRET` na Vercel e no GitHub e a variável `KAPITRACE_API_URL`) | [SPEC-FDE 010](SPEC/SPEC-FDE/2026-11-30-reconsulta-agendada-watchlist.md) |

Os logs são linhas JSON **sem o indicador consultado**, sem usuário e sem mensagens de erro brutas.

Para apagar um usuário que tem histórico, apague antes as linhas dele em `AuditLog`: a chave estrangeira é `ON DELETE RESTRICT`.

---

## ✅ CI, revisão por IA e merge automatizado

Todo PR para `main` roda o workflow **CI**, com sete checks obrigatórios: `secrets`, `unit`, `integration`, `build-backend`, `frontend`, `e2e` e `security`. Os jobs rodam com token somente leitura e sem secrets.

Ao fim do CI, o workflow **AI Review** roda a partir do `main`, para que o PR não altere o próprio revisor. Ele envia o diff ao DeepSeek com regras fixas e publica **um único comentário** no PR com o veredito:

| Veredito | Significado |
| --- | --- |
| `approve` | sem achados graves (necessário, mas não suficiente para o merge) |
| `request_changes` | a IA apontou um problema |
| `needs_human` | exige julgamento humano (inclui diffs muito grandes) |
| `not_run` | pré-condição não atendida (check vermelho, draft, fork): a IA nem é chamada |
| `error` | falha na chamada à IA: nunca há merge |

**O merge automatizado acontece só quando tudo passa:**
- checks verdes no SHA atual;
- veredito `approve`;
- autor com permissão de escrita;
- sem a label `no-automerge`;
- trailers `Agent:` e `Spec:` nos commits de código.

Também exige que o PR não toque em **caminhos sensíveis**, que sempre pedem merge humano: `SPEC/**`, `.github/**`, `scripts/**`, migrations, `README.md`, `AGENTS.md`, `package*.json`, `.env*` e outros.

**Bloquear:** adicione a label `no-automerge`. **Reexecutar:** *Actions → AI Review → Run workflow* com o número do PR.

Especificação: [SPEC-FDE 004](SPEC/SPEC-FDE/2026-11-18-ci-code-review-ia-merge.md), validada com a conferência registrada na issue #26.

---

## 🔐 Segurança das dependências e do histórico

O job `security` bloqueia o PR quando:
- o `npm audit` encontra alerta **crítico** em qualquer dependência, ou **alto** no que vai para produção;
- o **gitleaks** (imagem fixada por digest, sem rede, `--redact`) encontra um segredo novo no histórico da branch.

Achados já avaliados ficam em [`.gitleaksignore`](.gitleaksignore), cada um com o motivo. Hoje há só um: um `JWT_SECRET` de teste, já removido e curto demais para uso real. **O histórico não foi reescrito:** nenhuma credencial real foi commitada, e reescrever quebraria as referências de PRs, SPECs e trailers.

Também estão ativos no GitHub: alertas e atualizações do Dependabot, e *secret scanning* com *push protection*.

**Conferência local:**

```bash
npm --prefix src/backend audit --audit-level=high
npm --prefix src/frontend audit --audit-level=high
docker run --rm -v "$PWD:/repo:ro" \
  ghcr.io/gitleaks/gitleaks@sha256:0e99e8821643ea5b235718642b93bb32486af9c8162c8b8731f7cbdc951a7f46 \
  git /repo --log-opts=--all --redact --no-banner
```

Especificação: [SPEC-FDE 008](SPEC/SPEC-FDE/2026-11-24-seguranca-segredos-dependencias.md).

---

## 📊 Linhas de Código

Contagem com [cloc](https://github.com/AlDanial/cloc) em **2026-12-01**, sobre os arquivos versionados no Git. **Não entram:** dependências, locks, saídas de build, documentação Markdown, imagens, registros de sessão e `metrics/`. O schema Prisma também fica de fora, porque essa versão do cloc não reconhece a linguagem.

| Linguagem | Arquivos | Em branco | Comentários | Código |
| --- | ---: | ---: | ---: | ---: |
| TypeScript | 118 | 857 | 666 | 8.739 |
| JavaScript | 18 | 113 | 143 | 1.185 |
| CSS | 1 | 100 | 75 | 877 |
| YAML | 4 | 24 | 33 | 252 |
| JSON | 6 | 0 | 0 | 169 |
| SQL | 5 | 24 | 20 | 154 |
| **Total** | **152** | **1.118** | **937** | **11.376** |

| Área | Linhas de código |
| --- | ---: |
| `tests/` | 4.298 |
| `src/frontend` | 3.319 |
| `src/backend` | 2.320 |
| `.github/` | 1.056 |
| `scripts/` | 244 |

Documentação Markdown (README, SPECs, AGENTS e registros de sessão): 66 arquivos, cerca de 11.900 linhas.

---

## 🎨 Design System

O CSS (vanilla, `globals.css`) segue um design system **escuro, de cibersegurança**:

- **Tokens:** espaçamento, raios, tipografia fluida (`clamp`), cores das quatro faixas de risco e dos estados das fontes, com contraste WCAG AA.
- **Tipografia:** fontes do sistema (`system-ui` e `ui-monospace`), sem download de fontes.
- **Componentes:** botão, campo, card, badge, alerta, skeleton, toast, estado vazio e abas em `components/ui/`, com ícones SVG inline.
- **Impressão:** CSS próprio para os relatórios em PDF (A4, cores claras, cabeçalho da tabela repetido em cada página).
- **Animações:** discretas e desligadas com `prefers-reduced-motion`.
- **Responsivo:** breakpoints em 768 px e 1024 px.

---

## 📚 Especificações (SDD)

O projeto segue **desenvolvimento guiado por especificação**: toda mudança de comportamento começa por uma SPEC, commitada antes do código. O [índice das SPECs](SPEC/README.md) mostra o status de cada uma (`proposta → aprovada → implementada → validada`), a ordem de implementação e as divergências conhecidas.

As regras para agentes de IA neste repositório estão em [`AGENTS.md`](AGENTS.md).

---

## 🔁 Comparativo: original × fork

Compara o último estado do repositório original antes do ciclo FDE, [`hug0mgs/dsai-ap1-kapitrace@2f8be88`](https://github.com/hug0mgs/dsai-ap1-kapitrace/commit/2f8be88) (2026-10-06), com o `main` deste fork em `3be645e` (2026-11-30). Números tirados com `git diff`/`git ls-tree` entre os dois commits.

### Em números

| Item | Original | Fork | Diferença |
| --- | --: | --: | --- |
| Commits desde a base | — | 192 | 124 sem contar merges, em 63 PRs mescladas |
| Arquivos alterados | — | 193 | +18.042 / −2.934 linhas |
| Módulos do backend | 5 | 7 | + `history`, `monitoring` |
| Endpoints da API | 9 | 13 | + `/api/history`, `/api/watchlist/report`, 2 rotas internas protegidas por segredo |
| Páginas do frontend | 4 | 6 | + relatório da watchlist, histórico |
| Arquivos em `components/` e `lib/` do frontend | 5 | 26 | nova navegação e componentes compartilhados |
| Migrations | 3 | 5 | + `provider_health`, `watchlist_refresh` (só aditivas) |
| Workflows do GitHub Actions | 0 | 4 | `ci`, `ai-review`, `monitor`, `watchlist-refresh` |
| Arquivos de teste | 16 | 39 | |
| Casos de teste declarados (unit / integração / e2e) | 35 / 49 / 1 | 212 / 95 / 1 | o e2e é uma jornada única, ampliada para cobrir as telas novas |
| Arquivos em `SPEC/` | 17 (4 com requisitos, 13 stubs) | 33 | + índice e SPEC-FDE 001–015 |

Linhas por área: frontend +3.669 / −1.832, testes +3.153, SPECs +2.423, CI (`.github/`) +1.379, backend +1.269 / −132, registros de sessão +4.233, entrega +343.

### Por área

| Área | Original | Fork |
| --- | --- | --- |
| Consulta | Integração com os 7 provedores no código, mas chaves vazias e nada em produção | Provedores ativos em produção (SPEC-FDE 001, 013); "não configurado" e "sem registro" não tornam o resultado parcial |
| Login e cadastro | Sem limite de tentativas; mensagens genéricas | Limite por conta e por IP (429 + `Retry-After`), tempo de resposta igual para e-mail inexistente, mensagens claras e limites de tamanho (002, 003, 007) |
| Histórico | `AuditLog` existia no schema, mas nenhum código gravava nele | Cada consulta autenticada é gravada; `GET /api/history` e página `/historico` com PDF (014, 015) |
| Watchlist | CRUD | Reconsulta agendada com lease no banco e orçamento diário; relatório em PDF (010, 012) |
| Monitoramento | `/health` simples | `/health` verifica banco e provedores; monitor a cada 15 min abre e fecha issue; limpeza diária de cache vencido (011) |
| Frontend | 4 páginas soltas | Navegação comum em `(app)/`, nova base visual, acessibilidade e percurso completo no celular (006) |
| CI e segurança | Nenhum workflow | 7 checks obrigatórios, revisão por IA com merge fail-closed, gitleaks, `npm audit` e Dependabot (004, 008) |
| Deploy | Sem configuração versionada | Vercel (`vercel.json`, `api/index.ts`) + Supabase, CORS e `trust proxy` configuráveis (009) |
| Documentação | README e SPECs datadas | + `AGENTS.md`, índice de SPECs com status, `FDE/investigacao.md`, registros em `prompts/sessoes/`, [`entrega/`](entrega/) |

### O que continua igual

- **Motor do ThreatScore** (`modules/threat-analyzer/`): nenhuma linha alterada. Pesos, renormalização e o princípio "sem métrica, score `null`" são os do original.
- **Autenticação** (`middleware/auth.middleware.ts`): igual. O token continua sem revogação até expirar (24 h), e `authorize()` (RBAC) continua sem uso.
- **Sessão só em memória:** recarregar a página ainda exige novo login. Está aguardando decisão do cliente (issue #21).
- **Senha de 8 caracteres** sem regra de complexidade, divergente da SPEC de 2026-10-01.
- **Consulta de e-mail:** segue no escopo, mas sem integração.

---

## 📜 Licença

Projeto acadêmico — UFPA, DSAI (AP2, 2026), por **Fernanda Borges** e **Artur Gomes**. Derivado do KapiTrace da AP1 ([`hug0mgs/dsai-ap1-kapitrace`](https://github.com/hug0mgs/dsai-ap1-kapitrace)).
