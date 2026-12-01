# 🛡️ KapiTrace — Threat Intelligence & IP Reputation

> **Por que este repositório?** Escolhi o KapiTrace para aprofundar meus conhecimentos em cibersegurança, aprendendo na prática a coletar, normalizar e avaliar evidências de ameaças por meio de fontes reais de reputação de IPs, domínios e hashes.

🔗 **Link**: <https://dsai-ap2-kapitrace.vercel.app/> (API: <https://kapitrace-backend.vercel.app/health>). O deploy na Vercel segue a [SPEC-FDE 009](SPEC/SPEC-FDE/2026-11-29-deploy-vercel-supabase.md); o endereço `dsai-ap1-kapitrace.vercel.app` é do projeto original (AP1).

> Plataforma de inteligência de ameaças e verificação de reputação de IPs, domínios e hashes. A integração de emails ainda não está disponível.
> Consulta **7 serviços externos**, conforme as chaves e o plano configurados, para produzir um **score de reputação unificado**. Sem evidência disponível, informa dados insuficientes; não fabrica reputação.

---

## 🤖 Ferramentas e Modelos de IA Utilizados

| Ferramenta / Plataforma | Modelo | Função no Projeto |
| ----------------------- | ------ | ----------------- |
| **Codex** | **GPT-6** | SPEC datada, migração de mocks para HTTP nativo, resiliência/cache, segurança, autenticação Bearer/JWT, migração Supabase/PostgreSQL e testes nativos de banco/interface |
| **Antigravity IDE**     | **Gemini 3.8 Flash** | Especificação Formal (SDD), Arquitetura de Software, Implementação do Motor de ThreatScore, Validadores RFC e Automação da Suíte de Testes (Unit, Integration, E2E) |
| **Claude Code**         | Claude 3.5 Sonnet | Prototipação e Scaffolding Inicial |
| **Devin AI**            | Devin Engine | Configurações de Ambiente e Integração Contínua |

---

## 🚀 Stack Tecnológica

| Camada         | Tecnologia                                   |
| -------------- | -------------------------------------------- |
| **Frontend**   | Next.js 16 (React 19) + TypeScript           |
| **Estilização**| Vanilla CSS — Dark Mode Cybersec Theme       |
| **Backend**    | Node.js + Express.js + TypeScript            |
| **Banco**      | PostgreSQL + Prisma ORM (Supabase)                   |
| **Auth**       | JWT + bcrypt + RBAC (admin/analyst/viewer)    |
| **Cache**      | Database-layer cache com TTL (Prisma)        |

## 📡 APIs Integradas

| API              | Dados                         | Cotas |
| ---------------- | ----------------------------- | ------------ |
| AbuseIPDB        | IP reputation, abuse reports  | Conforme plano/conta |
| VirusTotal       | IP, domain, hash analysis     | Conforme plano/conta |
| IPInfo           | Geolocalização, ASN, ISP      | Conforme plano/conta |
| Shodan           | Portas abertas, vulns         | Conforme plano/conta |
| GreyNoise        | IP classification             | Conforme plano/conta |
| URLScan.io       | Domain/URL scanning           | Conforme plano/conta |
| AlienVault OTX   | Threat feeds, IOCs            | Conforme plano/conta |

## 📁 Estrutura do Monorepo

```
dsai-ap1-KapiTrace/
├── README.md
├── TASKS.md
├── plano_ap1_ciberseguranca.md
├── .gitignore
│
├── SPEC/                        # Especificações técnicas e SDD
│   ├── 2026-10-01-threat-analyzer.md
│   ├── 2026-10-06-real-api-integration.md
│   ├── 2026-10-06-auth-and-middleware-reactivation.md
│   └── 2026-10-06-supabase-postgresql-migration.md
│
├── src/
│   ├── frontend/                # Next.js 16 App Router (React 19)
│   │   └── src/
│   │       ├── app/
│   │       │   ├── page.tsx         # Landing com busca inicial
│   │       │   ├── login/page.tsx   # Entrar / Criar conta (abas)
│   │       │   ├── (app)/           # Shell autenticado (sidebar, gaveta no celular)
│   │       │   │   ├── lookup/      # Consulta (/lookup)
│   │       │   │   └── dashboard/   # Watchlist (/dashboard)
│   │       │   └── globals.css      # Tokens e design system
│   │       ├── components/
│   │       │   ├── AppShell.tsx, UserMenu.tsx, RequireSession.tsx
│   │       │   ├── lookup/          # Medidor, cobertura, fontes, skeleton, copiar
│   │       │   └── ui/              # Botão, campo, card, badge, alerta, toast, abas, ícones
│   │       └── lib/                 # Regras puras testáveis + sessão/API em memória
│   │
│   └── backend/                 # Express.js API
│       ├── api/index.ts         # Entrada da função na Vercel (exporta o app)
│       ├── vercel.json          # Rewrite para a função, duração máxima, só produção
│       ├── src/
│       │   ├── server.ts        # Entrada local (npm run dev / start)
│       │   ├── load-app.ts      # .env opcional → validação → import do app
│       │   ├── middleware/auth.ts
│       │   ├── modules/
│       │   │   ├── auth/            # Register + Login (JWT)
│       │   │   ├── lookup/          # IP, Domain & Hash lookup com cache
│       │   │   ├── watchlist/       # CRUD watchlist
│       │   │   └── threat-analyzer/ # Motor de ThreatScore e validadores estritos
│       │   └── shared/prisma.ts
│       └── prisma/schema.prisma
│
├── tests/
│   ├── unit/                    # Testes unitários do ThreatScore e validadores
│   ├── integration/             # Testes de integração de Auth, Lookup com Cache e Watchlist
│   └── e2e/                     # Testes E2E de fluxos completos
└── prompts/
    └── sessoes/                 # Logs de sessões e prompts brutos
```

## ⚡ Como Rodar

### Backend
```bash
cd src/backend
cp .env.example .env   # Preencha JWT_SECRET, DATABASE_URL e as chaves desejadas
npm install
npm run db:generate    # Gera o cliente Prisma PostgreSQL
npm run db:validate    # Valida schema e configuração
npm run db:deploy      # Aplica migrations versionadas no Supabase
npm run db:check       # Verifica conexão, estrutura e permissões
npm run dev            # Dev server com hot-reload (tsx watch)
```

### Frontend
```bash
cd src/frontend
cp .env.example .env.local # NEXT_PUBLIC_API_BASE_URL
npm install
npm run dev            # http://localhost:3000 (outra porta: npm run dev -- --port 3001)
```

### Telas e percurso do frontend

Especificação: [SPEC-FDE 006](SPEC/SPEC-FDE/2026-11-24-experiencia-frontend.md). O percurso completo funciona no desktop e no celular: landing → cadastro/login → consulta → resultado → watchlist → nova consulta → sair.

| Tela | O que oferece |
| --- | --- |
| `/` | Busca inicial: leva a `/lookup?type=…&q=…`; sem sessão, passa pelo login e volta com o indicador. Mostra "Entrar" ou "Ir para consultas" conforme a sessão. |
| `/login` | Abas "Entrar" / "Criar conta", mostrar/ocultar senha. Após entrar, vai ao destino `next` (somente caminhos internos) ou a `/lookup`. Avisos de "Você saiu" e "Sua sessão expirou". |
| `/lookup` | Campo único com detecção do tipo (IP, domínio, hash), editável. Aceita indicadores "defanged" (`8.8.8[.]8`, `hxxps://…`) e URLs, mostrando "Consultando como: …". Skeleton durante a consulta (até 10 s) e contagem regressiva com `Retry-After`. Resultado com medidor do ThreatScore por faixa (Baixo, Suspeito, Alto, Crítico), cobertura de evidências ("—" sem análise), origem e datas legíveis, fontes agrupadas por estado, avisos de parcial/antigo, copiar e "Na watchlist". Últimas 8 consultas da sessão como atalho. |
| `/dashboard` | Watchlist em tabela (desktop) ou cards (celular), filtro por tipo, busca, "Consultar" e remoção com "Desfazer" por 6 s. |
| `/dashboard/relatorio` | Relatório da watchlist ([SPEC-FDE 012](SPEC/SPEC-FDE/2026-11-30-relatorio-pdf-watchlist.md)): filtro por tipo (IP, Domínio, Hash, "Todos"), pré-visualização e "Salvar em PDF" pela janela de impressão do navegador. Abre na mesma aba, pelo botão "Relatório PDF" da watchlist. |
| `/historico` | Histórico de consultas ([SPEC-FDE 015](SPEC/SPEC-FDE/2026-11-30-relatorio-consultas.md)): as últimas 100 consultas da conta (`GET /api/history`), com data, tipo, indicador, resultado ("Sem dados" nunca vira 0) e origem; filtro por tipo e "Salvar em PDF" pela janela de impressão, com o layout do relatório da watchlist. |

Layout: sidebar fixa a partir de 1024 px, recolhida só com ícones entre 768 e 1023 px, e gaveta com botão de menu abaixo de 768 px (fecha com Esc, clique fora ou ao navegar). Sem rolagem horizontal em 360, 390, 768 e 1280 px.

Acessibilidade: navegação completa por teclado com foco visível, link "Pular para o conteúdo", ícones SVG ocultos de leitores de tela, abas e radios com papéis ARIA, foco movido para o resultado ou para o erro ao fim da consulta, toasts com `role="status"` e erros com `role="alert"`. Animações desligadas com `prefers-reduced-motion`.

Sessão e dados: o token e as consultas recentes vivem só em memória (nada em `localStorage`/`sessionStorage`); recarregar a página exige novo login. A normalização de indicadores é só no frontend; a validação continua no backend. Email segue como "integração ainda indisponível".

### Configuração segura e chamadas externas

Requer **Node.js 22+**. O backend usa o carregador de `.env` nativo do Node, `fetch`, `AbortController`, `URL` e primitivas próprias de retry/cooldown; nenhuma nova biblioteca foi adicionada. Express, Prisma, React/Next e as bibliotecas de Auth existentes continuam na arquitetura.

Preencha localmente `src/backend/.env` a partir de [`.env.example`](src/backend/.env.example). Gere seu `JWT_SECRET` localmente:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

| Serviço | Variável privada no backend | Documentação |
| --- | --- | --- |
| AbuseIPDB | `ABUSEIPDB_API_KEY` | [API v2](https://docs.abuseipdb.com/) |
| VirusTotal | `VIRUSTOTAL_API_KEY` | [API v3](https://docs.virustotal.com/reference/overview) |
| Shodan | `SHODAN_API_KEY` | [API](https://developer.shodan.io/api) |
| GreyNoise | `GREYNOISE_API_KEY` | [Community](https://docs.greynoise.io/docs/using-the-greynoise-community-api) |
| AlienVault OTX | `OTX_API_KEY` | [API](https://otx.alienvault.com/api) |
| URLScan.io | `URLSCAN_API_KEY` | [API](https://urlscan.io/docs/api/) |
| IPInfo | `IPINFO_TOKEN` | [Legacy/API e planos](https://ipinfo.io/developers) |

Chaves vazias desabilitam a fonte com estado explícito. IPInfo usa o endpoint legado `ipinfo.io/{ip}/json`; confirme a compatibilidade do seu plano. GreyNoise Community consulta somente IPv4. OTX e URLScan enriquecem contexto; pulsos e resultados de busca não comprovam C2/phishing. Não há upload, submissão de URLs ou varredura ativa. Consultas podem integrar os indicadores ao conjunto de dados do fornecedor; use apenas indicadores autorizados para compartilhamento.

Somente a URL do backend fica em `NEXT_PUBLIC_API_BASE_URL`. Todas as variantes `.env.*` estão ignoradas, com exceção dos exemplos sem segredos. Não coloque credenciais no frontend, Git ou registros de sessão. `npm run check:secrets` verifica conteúdo no Git por arquivos de ambiente proibidos e padrões conhecidos de segredos; é uma barreira adicional, não um detector universal. JWT precisa de pelo menos 32 caracteres; cadastro público não concede `admin`.

**Ativando AbuseIPDB e VirusTotal** ([SPEC-FDE 001](SPEC/SPEC-FDE/2026-11-18-consulta-indicadores-seguranca.md)):

1. Local: preencha só `ABUSEIPDB_API_KEY` e `VIRUSTOTAL_API_KEY` em `src/backend/.env` e reinicie o backend. O log de inicialização mostra apenas os **nomes** das fontes habilitadas, por exemplo `Threat intelligence providers configured: ABUSEIPDB, VIRUSTOTAL` (nunca valores).
2. Produção: cadastre as mesmas variáveis como variáveis de ambiente do **host do backend** (painel do provedor de hospedagem), nunca no projeto do frontend nem em `NEXT_PUBLIC_*`. Reimplante o backend e confira o mesmo log.
3. Ajuste `ABUSEIPDB_MIN_INTERVAL_MS` e `VIRUSTOTAL_MIN_INTERVAL_MS` à cota real das contas. Referência pública: AbuseIPDB gratuito ≈ 1.000 checks/dia; VirusTotal Public API ≈ 4 req/min e 500 req/dia, **sem uso comercial** (padrão do projeto: 15 s entre chamadas ao VirusTotal). Confirme no painel de cada conta.

Com só esses dois provedores, AbuseIPDB cobre IP; domínio e hash dependem apenas do VirusTotal. A tela `/lookup` mostra o status de cada fonte (consultada, não configurada, não aplicável, com falha) e, quando nenhuma fonte responde (HTTP 503), explica a causa em português, incluindo o tempo de `Retry-After` no caso de limite de consultas. O backend expõe `Retry-After` via CORS para essa mensagem.

**Ativando os demais provedores** ([SPEC-FDE 013](SPEC/SPEC-FDE/2026-11-30-ativacao-demais-provedores.md)):

| Provedor | Aplica a | Efeito no ThreatScore |
| --- | --- | --- |
| Shodan | IP | métrica de exposição (portas 22/23/445/3389 e CVEs com CVSS ≥ 7), peso 0,15 |
| GreyNoise Community | IPv4 | métrica de atividade suspeita (`malicious` = 100, `benign` = 0), peso 0,10 |
| AlienVault OTX | IP, domínio, hash | nenhum: só contexto (quantidade de pulsos) |
| URLScan | domínio | nenhum: só contexto (resultados da busca) |
| IPInfo | IP | nenhum: só contexto (país, organização) |

1. **Valide cada chave localmente** em `src/backend/.env` antes de produção: consulte `8.8.8.8`, um IP pouco conhecido, `example.com` e um hash. "Consultada" ou "Sem registro" indicam chave válida. "Indisponível" toda vez (plano sem acesso ao endpoint ou chave errada) reprova a chave: nesse caso, cada lookup sairia parcial, com cache de 5 min, gastando a cota de todos os provedores.
2. Ajuste `<PROVEDOR>_MIN_INTERVAL_MS` ao limite real do painel de cada conta, considerando também a reavaliação agendada (até 100 indicadores/dia).
3. Na Vercel (Production), cadastre a chave e o intervalo dos provedores aprovados, faça redeploy e confira o `/health`. Ordem recomendada: OTX e IPInfo (não mudam o score), depois Shodan e GreyNoise.
4. Chave vazia deixa a fonte "Não configurada", sem piorar o resultado.

"Sem registro" (`not_found`) é uma resposta completa da fonte e **não** torna o resultado parcial; só falhas (limite, tempo esgotado, indisponível, resposta inválida) tornam. Nenhum modificador do ThreatScore (C2, botnet, phishing, Tor, whitelist, infraestrutura) é ativado: os endpoints configurados não trazem evidência estruturada para eles.

Timeout por fonte: 5s; deadline total: 10s; no máximo um retry para rede/502/503/504. 429 e 503 ativam cooldown conforme `Retry-After`. Intervalos por fornecedor e capacidade global são configuráveis no exemplo; ajuste às cotas da sua conta. O Lookup autenticado limita 30 consultas/minuto por IP, após validar o JWT. Limites e single-flight são locais a cada processo; múltiplas instâncias exigem coordenação compartilhada.

### Supabase/PostgreSQL

A migração está na branch **`stagging`**. O backend mantém Prisma **5.22**, Auth JWT/bcrypt e os mesmos models; não usa Supabase Auth ou SDK e nenhuma biblioteca Node nova foi adicionada. IDs permanecem `text`; os payloads de cache permanecem JSON serializado em `text`.

No painel Supabase, clique em **Connect → Connection String → URI** e copie as conexões para `src/backend/.env` local:

- `DATABASE_URL`: Transaction Pooler (6543), com `pgbouncer=true` e `sslmode=require`.
- `DIRECT_URL`: Session Pooler (5432), ou conexão direta acessível, com `sslmode=require`, para migrations.

Use host/usuário exatos do painel e senha do banco codificada para URL; a publishable/anon key não é a senha PostgreSQL. Campos no exemplo ficam vazios. Cadastre as URLs somente no projeto **backend** da Vercel, junto ao `JWT_SECRET` e às chaves privadas. O frontend precisa somente de `NEXT_PUBLIC_API_BASE_URL` para falar com nossa API. O runtime não possui fallback SQLite e reutiliza Prisma Client por processo.

Para um banco novo:

```bash
npm --prefix src/backend run db:generate
npm --prefix src/backend run db:validate
npm --prefix src/backend run db:deploy
npm --prefix src/backend run db:check
```

Se as **sete tabelas já foram criadas pelo SQL Editor**, o deploy recusa criar novamente antes do baseline. Revise o schema e então use:

```bash
npm --prefix src/backend run db:baseline
npm --prefix src/backend run db:deploy
npm --prefix src/backend run db:check
```

O baseline confere colunas/tipos/nullabilidade, PKs, email único e FKs e registra somente a migration inicial como aplicada. A migration de segurança continua sendo executada pelo deploy. Se houver tabelas incompletas/incompatíveis, o baseline falha; não apaga nem recria dados. Migrations em `src/backend/prisma/migrations/` criam a estrutura, habilitam RLS e revogam acesso de PUBLIC/anon/authenticated, incluindo `_prisma_migrations` para que o histórico/logs do Prisma não fiquem expostos pela Data API. O backend precisa de um role PostgreSQL autorizado a acessar as tabelas e a passar RLS (owner/BYPASSRLS); o JWT do projeto não autentica a Data API Supabase. Os wrappers administrativos não imprimem URLs ou erros brutos de conexão.

Dados do SQLite **não são copiados automaticamente**. O arquivo antigo pode ser mantido para exportação/migração de dados em trabalho separado. Git push publica código no GitHub; aplicar alterações no Supabase depende de `db:deploy` com uma conexão configurada. Depois, cadastro/login/watchlist feitos pela interface usam PostgreSQL.

Documentação: [Prisma no Supabase](https://supabase.com/docs/guides/database/prisma), [Transaction Pooler e prepared statements](https://supabase.com/docs/guides/troubleshooting/disabling-prepared-statements-qL8lEL).

### Deploy na Vercel

Especificação: [SPEC-FDE 009](SPEC/SPEC-FDE/2026-11-29-deploy-vercel-supabase.md). Backend e frontend ficam em **dois projetos** na Vercel, ligados a este repositório, com o banco num projeto Supabase só de produção. O desenvolvimento local continua no PostgreSQL local.

**Como o backend roda:** `src/backend/vercel.json` reescreve todo caminho para a função `api/index.ts`, que chama `loadApp()` e exporta o app do Express. `loadApp()` é a mesma entrada de `server.ts`: carrega `.env` se existir (na Vercel não existe), valida a configuração e só depois importa o app, porque o Prisma inicializa no import. A função tem até 30 s, mais que o prazo do lookup (`LOOKUP_DEADLINE_MS`, 10 s). O `ignoreCommand` só deixa o backend publicar em produção: o build segue quando `VERCEL_ENV` é `production` **ou** a branch é `main` (`VERCEL_GIT_COMMIT_REF`), e é pulado nos demais casos, inclusive com as duas variáveis vazias. Branches e PRs não geram preview do backend. O comando imprime os dois valores no log do deploy, para explicar um build pulado; `npm run build`/`start` não dependem dele. O backend roda em Node `22.x`, a mesma major do CI. O backend precisa continuar CommonJS (`"type": "commonjs"`, `module: Node16`), porque a entrada importa o app com `require` adiado; um teste unitário garante isso. O `buildCommand` roda `prisma generate` (além do `postinstall`, que a Vercel pode pular quando usa o cache de dependências) e confere os tipos (`tsc --noEmit`); o build **nunca** aplica migrations. A Vercel exige uma pasta de saída estática e não aceita a pasta vazia, por isso `public/` tem só um `robots.txt` que pede aos buscadores para não indexar a API. `dist` não é usada como saída, para o JavaScript compilado não virar arquivo público.

**Variáveis do backend** (escopo **Production**):

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | Transaction Pooler (6543) com `pgbouncer=true&sslmode=require`; recomendado `&connection_limit=1` em funções |
| `DIRECT_URL` | Session Pooler (5432) ou conexão direta, com `sslmode=require` |
| `JWT_SECRET` | novo, aleatório, com 32 caracteres ou mais (ex.: `openssl rand -hex 32`), diferente do local |
| `ABUSEIPDB_API_KEY`, `VIRUSTOTAL_API_KEY` | chaves reais; as demais vazias ficam `not_configured` |
| `TRUST_PROXY` | `1`: os limites de login e de lookup usam o IP do cliente informado pela Vercel |
| `CORS_ORIGINS` | URL de produção do frontend, sem barra final (`https://<frontend>.vercel.app`); várias separadas por vírgula |
| `CRON_SECRET` | aleatório, com 32 caracteres ou mais (ex.: `openssl rand -hex 32`); a Vercel o envia ao chamar a limpeza do cache ([Monitoramento](#monitoramento-e-limpeza-do-cache)) |

Sem `TRUST_PROXY`, `X-Forwarded-For` é ignorado. Sem `CORS_ORIGINS`, qualquer origem é aceita, como no desenvolvimento local. Com a lista definida, uma origem fora dela não recebe nenhum cabeçalho CORS. Valores inválidos impedem o backend de subir, sem imprimir o valor.

**Variável do frontend:** só `NEXT_PUBLIC_API_BASE_URL`, com a URL do backend. Ela é embutida no build: mudar o valor exige publicar o frontend de novo. As previews do frontend continuam, mas não alcançam a API porque o CORS só aceita a origem de produção.

**Passo a passo:**

1. Na Vercel, criar o projeto do backend com Root Directory `src/backend` e o do frontend com `src/frontend` (framework Next.js). Branch de produção: `main`. Na aba Functions do backend, escolher a região mais próxima da do projeto Supabase.
2. Cadastrar as variáveis acima.
3. Na sua máquina, em `src/backend`, exporte `DATABASE_URL` e `DIRECT_URL` do Supabase **só no shell** e rode `npm run db:validate`, `npm run db:deploy` e `npm run db:check`. `process.loadEnvFile` não sobrescreve variáveis já definidas, então o `.env` local continua apontando para o PostgreSQL local. Se a senha do banco tiver caracteres especiais, codifique-os na URL ou gere uma senha só com letras e números.
4. Publicar o backend e conferir `curl -i https://<backend>.vercel.app/health`.
5. Publicar o frontend; depois preencher `CORS_ORIGINS` no backend com a URL do frontend e publicar o backend de novo.
6. Verificar pelo navegador: cadastro, login, consulta de um IP público (primeiro `api`, depois `cache`) e watchlist. Conferir o limite de login vindo de duas redes diferentes.
7. Remover as contas de teste e atualizar o link no topo deste README.

Migrations novas (ex.: `ProviderHealth`, da SPEC-FDE 011) seguem o passo 3 **antes do merge** do código que depende delas: o merge no `main` publica o backend. Como a migration só cria uma tabela, aplicá-la antes não afeta o código em produção. Sem ela, o `/health` responde 503 (a limpeza do cache não depende dessa tabela).

**Limites conhecidos** (decisões D1–D3 da SPEC): os limites de login e de lookup, o single-flight e o intervalo mínimo por provedor ficam em memória **por instância** da função. Com várias instâncias ativas, o limite efetivo é multiplicado. O banco do deploy é um projeto Supabase separado do desenvolvimento local.

### Reconsulta agendada da watchlist

Especificação: [SPEC-FDE 010](SPEC/SPEC-FDE/2026-11-30-reconsulta-agendada-watchlist.md). Os itens da watchlist são reavaliados automaticamente, em lotes pequenos, para não gastar as cotas dos provedores.

**Como funciona:** o workflow [`watchlist-refresh.yml`](.github/workflows/watchlist-refresh.yml) roda a cada 30 min no GitHub Actions (o GitHub pode atrasar ou pular execuções em horário de pico) e chama `POST /api/internal/watchlist/refresh` no backend com `Authorization: Bearer <WATCHLIST_REFRESH_SECRET>`. Cada chamada:

1. pega um lease na tabela `JobLease`: se outra execução estiver rodando, termina sem consultar nada (`stoppedBy: "running"`);
2. agrupa os itens de todos os usuários por indicador normalizado, para consultar cada IP, domínio ou hash uma vez só;
3. escolhe os vencidos (nunca reavaliados primeiro, depois os mais antigos), no máximo `WATCHLIST_REFRESH_BATCH_SIZE` por execução e `WATCHLIST_REFRESH_DAILY_LIMIT` indicadores com coleta nas últimas 24 h, contados no banco;
4. consulta pelo mesmo serviço do lookup (cache de 24 h, stale de até 48 h), esperando o intervalo mínimo dos provedores (`*_MIN_INTERVAL_MS`) entre um indicador e outro, e para antes de `WATCHLIST_REFRESH_DEADLINE_MS` ou se um provedor responder `rate_limited`;
5. grava em cada item `lastCheckedAt`, `lastStatus` (`assessed`, `stale`, `insufficient_data`, `unavailable`, `unsupported`, `invalid`), `lastThreatScore` e `lastRiskLevel`. Quando as fontes falham sem cache, o último score válido é mantido. Sem métrica, o score fica `null`.

Itens `email` (integração indisponível) e valores que o lookup recusa, como IP privado, recebem `unsupported`/`invalid` sem chamar provedor. A resposta traz só contagens (`checked`, `unsupported`, `invalid`, `skipped`, `remainingBudget`, `stoppedBy`), porque o log do workflow é público. `GET /api/watchlist` devolve os campos novos, e a tela da watchlist mostra a última reavaliação de cada item.

| Variável (backend) | Padrão | Uso |
| --- | --- | --- |
| `WATCHLIST_REFRESH_SECRET` | vazio | 32+ caracteres (`openssl rand -hex 32`). Vazio: job desligado, a rota responde 404 |
| `WATCHLIST_REFRESH_INTERVAL_SECONDS` | 86400 | idade mínima para reavaliar um indicador (3600–604800) |
| `WATCHLIST_REFRESH_BATCH_SIZE` | 2 | indicadores por execução (1–50) |
| `WATCHLIST_REFRESH_DAILY_LIMIT` | 100 | indicadores com coleta em 24 h (1–5000) |
| `WATCHLIST_REFRESH_DEADLINE_MS` | 27000 | prazo de uma execução, abaixo dos 30 s da função (1000–290000) |

Com os padrões e o VirusTotal a 15 s, cada execução reavalia até 2 indicadores, e o teto diário de 100 deixa cerca de 400 chamadas/dia do VirusTotal para as consultas dos usuários.

**Para ligar em produção:**

1. Aplicar a migration nova no Supabase (`db:validate`, `db:deploy`, `db:check`, como no passo 3 do deploy).
2. Gerar o segredo e cadastrá-lo como `WATCHLIST_REFRESH_SECRET` no projeto backend da Vercel (Production) e como secret do repositório no GitHub (Settings → Secrets and variables → Actions).
3. Criar a variável de repositório `KAPITRACE_API_URL` com a URL do backend (`https://<backend>.vercel.app`) e publicar o backend.
4. Rodar o workflow uma vez por "Run workflow" e conferir a resposta. Sem a variável ou o secret, o workflow só avisa e termina sem erro.

**Limites conhecidos:** o GitHub desativa workflows agendados de repositório público depois de 60 dias sem atividade. O orçamento conta indicadores distintos pela última reavaliação: com `WATCHLIST_REFRESH_INTERVAL_SECONDS` abaixo de 24 h, o mesmo indicador pode ser coletado mais de uma vez por dia e contar uma vez só. O intervalo por provedor continua por instância (D1 da SPEC-FDE 009), e as consultas dos usuários dividem a cota com o job.

### Histórico de consultas

Especificação: [SPEC-FDE 014](SPEC/SPEC-FDE/2026-11-30-historico-consultas-auditlog.md). Cada consulta autenticada que chega a um resultado grava uma linha em `AuditLog` (`action: lookup`). Ela guarda o tipo, o indicador normalizado, o resultado (`assessed`, `stale`, `insufficient_data` ou `unavailable`), a origem (`api`/`cache`) e o score (`null` sem métrica). Fontes, IP do cliente e erros não são gravados, nem entradas recusadas (400), 429 ou erros internos. Se a gravação falhar, a consulta responde normalmente e o log registra só a categoria do erro.

`GET /api/history?limit=50` (JWT; `limit` de 1 a 100) devolve o histórico do próprio usuário, mais recente primeiro. Não há tela nem retenção automática ainda. A FK de `AuditLog` é `ON DELETE RESTRICT`: para apagar um usuário com histórico, apague antes as linhas dele em `AuditLog`.

### Relatório em PDF da watchlist

Especificação: [SPEC-FDE 012](SPEC/SPEC-FDE/2026-11-30-relatorio-pdf-watchlist.md). `GET /api/watchlist/report?types=ip,domain,hash` (JWT; `types` ausente ou `all` = os três) devolve os itens do próprio usuário, até 200 por relatório, com cabeçalho (e-mail, data e hora de geração, filtros e totais). Cada item traz ThreatScore e nível de risco, confiança, fontes com status, data da última avaliação e as marcações `stale`/`partial`.

O relatório **não consulta provedores** nem grava nada. Ele lê o cache de lookup em lote, uma consulta por tipo: o cache dentro da validade sai como avaliado, e o vencido com até 48 h sai como desatualizado. Sem cache, usa o resultado da reavaliação agendada, também marcado como desatualizado. Sem nenhum dos dois, o item sai "Sem dados", nunca com score `0`. IP privado sai como "não pode ser consultado", e itens `email` ficam fora, só contados no cabeçalho.

O PDF é gerado no navegador: a página `/dashboard/relatorio` tem um CSS de impressão (A4, só o relatório, cabeçalho da tabela repetido nas páginas), e o botão "Salvar em PDF" abre a janela de impressão, onde se escolhe "Salvar como PDF". Não há dependência nova.

### Monitoramento e limpeza do cache

Especificação: [SPEC-FDE 011](SPEC/SPEC-FDE/2026-11-30-monitoramento-limpeza-cache.md).

**`GET /health`** (público) faz `SELECT 1` no banco com prazo de `HEALTH_DB_TIMEOUT_MS` (padrão 2 s) e informa o estado de cada provedor **configurado**:

```json
{ "status": "ok", "timestamp": "…", "database": "ok", "providers": { "abuseipdb": "ok", "virustotal": "unknown" } }
```

- `status`: `ok`; `degraded` (banco ok, algum provedor `degraded`); `unavailable` (banco falhou: HTTP 503, sem `providers`).
- Provedor: `ok`, `degraded` (`PROVIDER_DEGRADED_AFTER_FAILURES` coletas seguidas com `timeout`, `unavailable` ou `invalid_response`; padrão 3) ou `unknown` (nenhuma coleta registrada ainda, por exemplo logo após o deploy).
- O estado fica na tabela `ProviderHealth`, atualizada depois de cada coleta real; HIT de cache não conta. `ok`/`not_found` zeram a sequência; `rate_limited` não soma nem zera, porque também vem do intervalo mínimo local. A resposta nunca traz mensagem de erro, URL, contagem ou provedor não configurado.

**Logs:** cada consulta gera uma linha JSON `{"event":"lookup","type":…,"result":…,"providers":{…},"durationMs":…}`, sem o indicador. Também há eventos `health` (só quando não está `ok`), `cache_cleanup` e `provider_health` (falha ao gravar o estado, sem afetar a consulta). O log de requisições mostra a rota sem o indicador (`GET /api/lookup/ip/:indicator 200 …`).

**Limpeza:** um Vercel Cron diário (`0 9 * * *`, 06h de Brasília, em `src/backend/vercel.json`) chama `GET /api/internal/cache-cleanup` com `Authorization: Bearer <CRON_SECRET>`. A rota apaga de `IpCache`, `DomainCache` e `HashCache` as linhas com `updatedAt` mais antigo que `LOOKUP_CACHE_RETENTION_SECONDS` (padrão 72 h) e responde só as contagens. A retenção não pode ser menor que o `stale` (48 h) nem que os TTLs: o backend não sobe com um valor assim. Sem `CRON_SECRET` a rota responde 404; com segredo errado, 401. `EmailCache` e as demais tabelas não são tocadas. Para rodar manualmente: `curl -H "Authorization: Bearer $CRON_SECRET" https://<backend>.vercel.app/api/internal/cache-cleanup`, com o segredo vindo de uma variável, fora do histórico do shell.

**Alerta:** o workflow `Monitor` (`.github/workflows/monitor.yml`) roda a cada 15 min no `main` e consulta o `/health` da variável de repositório `MONITOR_HEALTH_URL` (Settings → Secrets and variables → Actions → Variables; sem ela, o job só avisa). Se duas verificações com 1 min de intervalo não voltarem `200` com `status: ok`, ele abre a issue "[monitoramento] KapiTrace com problema" (label `monitoramento`, criada se faltar), e quem acompanha o repositório recebe o email do GitHub. Quando o `/health` volta a `ok`, o workflow comenta e fecha a issue. Ao receber o alerta: conferir os eventos `health`/`lookup` nos logs da função na Vercel e o painel do Supabase. Limites: o GitHub pode atrasar execuções agendadas e desativa o agendamento após 60 dias sem atividade no repositório.

### Score e cache real

`GET /api/lookup/{ip|domain|hash}/{indicador}` exige `Authorization: Bearer <token>` e aceita IPv4/IPv6 públicos, MD5/SHA-1/SHA-256 e domínios normalizados. Sem token válido, retorna 401 antes de validação, cache ou chamadas externas. Com autenticação válida, tipos não suportados e entradas inválidas retornam 400 antes de consultar fornecedores. O ThreatScore mantém pesos 35/40/15/10 e renormaliza apenas métricas disponíveis; cobertura de evidência acompanha a análise. Sem métrica válida, o score é nulo, nunca zero por indisponibilidade.

Cache completo: 24h. Cache parcial com score: 5min. Uma fonte sem chave (`not_configured`) continua listada e reduz a cobertura de evidências, mas não torna o resultado parcial: com só AbuseIPDB e VirusTotal configurados, a consulta bem-sucedida fica 24h em cache. HIT retorna `source: cache` sem HTTP externo; MISS retorna `source: api`. Caches da simulação antiga são invalidados pela versão `real-api-v1`. Se a avaliação falhar, um último resultado real de até 48h pode ser retornado como `stale: true`, sem renovar a coleta. Sem fontes acessíveis e sem cache adequado, retorna 503; respostas válidas sem registro retornam dados insuficientes. A interface identifica erros, dados parciais e antigos.

Cadastro/login reais ficam em `/login`; busca em `/lookup`; inclusão, listagem e remoção da watchlist em `/dashboard`. O JWT fica em estado global privado **somente em memória**, durante a navegação Next; não é salvo em localStorage, sessionStorage, cookies ou URL. Recarregar a página, fechar a aba ou sair exige novo login. Estatísticas e notificações fictícias foram removidas.

### Login e rotas protegidas

O formulário envia `POST /api/auth/login` com JSON `{ "email": "<email da conta>", "password": "<senha da conta>" }`. Resposta 200: `{ "token": "<JWT>", "user": { "id": "<uuid>", "email": "<email>", "name": "<nome ou null>", "role": "analyst|viewer|admin" } }`. Corpo inválido retorna 400; credenciais incorretas/conta inexistente retornam 401 com a mesma mensagem; falhas operacionais retornam 500. Login e refresh enviam `Cache-Control: no-store`. Conta inexistente e senha errada levam tempo equivalente (o backend compara a senha com um hash fictício de mesmo custo), para não revelar por tempo de resposta se um email está cadastrado.

Limite de tentativas ([SPEC-FDE 007](SPEC/SPEC-FDE/2026-11-24-limite-tentativas-login.md)): só respostas 401 contam. Depois de 5 falhas do mesmo IP para o mesmo email, ou 20 falhas do mesmo IP no total, dentro de 15 min, o login responde 429 `{"error":"Too many login attempts"}` com `Retry-After`, sem consultar o banco, mesmo com a senha certa. Um login bem-sucedido zera o contador daquele email. Configurável por `LOGIN_MAX_FAILURES_PER_ACCOUNT`, `LOGIN_MAX_FAILURES_PER_IP` e `LOGIN_WINDOW_SECONDS`. O estado é por processo, como o limite do lookup. Atrás de proxy, `TRUST_PROXY` precisa indicar os saltos confiáveis (`1` na Vercel), senão todos os usuários dividem o mesmo IP; sem a variável, `X-Forwarded-For` é ignorado. Erros inesperados de auth são registrados só com a rota e a categoria do erro.

Sucesso guarda a sessão em memória e redireciona para o destino `next` (somente caminho interno) ou para `/lookup`. Erros são exibidos no formulário em português, escolhidos pelo tipo de falha e nunca pelo texto do servidor ([SPEC-FDE 002](SPEC/SPEC-FDE/2026-11-18-melhoria-mensagem-erro-login.md)): email ou senha vazios e email em formato inválido aparecem junto ao campo, sem enviar nada; 401 mostra "Email ou senha incorretos…" (igual para conta inexistente), limpa a senha e devolve o foco a ela; 429 diz quanto aguardar; falha de rede e falha inesperada (5xx, resposta inválida) têm mensagens próprias. A submissão fica desabilitada enquanto aguarda. No cadastro ([SPEC-FDE 003](SPEC/SPEC-FDE/2026-11-18-melhoria-preenchimento-cadastro.md)), Nome é opcional e Email/Senha são obrigatórios (marcados com `*`); a regra "Mínimo de 8 caracteres." aparece sob a senha e indica, com ícone e texto, quando é atendida. Os campos são validados ao sair deles e no envio, sem enviar nada com erro, e param nos limites do backend (nome 100, email 254, senha 1024 caracteres), que também recusa valores maiores com 400. Erros do servidor viram textos fixos em português. Se a conta é criada mas o login automático falha, a tela avisa, passa para "Entrar" com o email preenchido e não tenta criar a conta de novo. Lookup e watchlist redirecionam ao login quando não há sessão. Tokens do armazenamento legado são removidos ao entrar/sair.

O cliente HTTP injeta Bearer automaticamente em Lookup, Watchlist e refresh. Exemplo de header para um cliente externo: `Authorization: Bearer <JWT recebido no login>`; não coloque o token em query string. Em 401, a sessão correspondente é apagada e a interface exige novo login; falhas temporárias de rede/429/5xx não encerram a sessão. Um 401 atrasado de uma sessão antiga não apaga um novo login.

O middleware aceita apenas HS256 com issuer `kapitrace`, audience `kapitrace-web`, identidade válida e expiração de até 24h. Tokens ausentes, inválidos, expirados, com assinatura/algoritmo/claims incompatíveis retornam 401 e `WWW-Authenticate: Bearer`, incluindo tentativas de ler cache. Login/register e health continuam públicos. A verificação é stateless; excluir uma conta não revoga automaticamente um token já emitido. Memória reduz a persistência do token, mas não impede sua leitura por XSS ativo.

Especificação: [SPEC de Auth e middleware](SPEC/2026-10-06-auth-and-middleware-reactivation.md). Referências: [JWT Best Current Practices — RFC 8725](https://www.rfc-editor.org/info/rfc8725/), [Bearer Token Usage — RFC 6750](https://www.rfc-editor.org/info/rfc6750/).

### Testes sem consumo de cotas

```bash
npm run check:secrets
npm run test:unit
npm run test:integration
CHROME_BIN=/usr/bin/google-chrome npm run test:e2e
npm test
npm --prefix src/backend run build
npm --prefix src/frontend run lint
npm --prefix src/frontend run build
```

Integração/E2E exigem Docker em execução (imagem `postgres:16`) ou `TEST_DATABASE_URL` apontando explicitamente a PostgreSQL de testes. Unitários não exigem banco. Os testes nunca usam `DATABASE_URL` de produção como fallback e recusam endpoints Supabase.

Os testes usam `node:test`/`node:assert`, PostgreSQL 16 real em container Docker temporário e um schema exclusivo por processo. O container publica somente em loopback, não usa volume e tem senha aleatória em memória. O runner aplica as mesmas migrations do deploy e remove somente os schemas/container criados para o teste. A interceptação nativa permanece somente na fronteira HTTP externa. Tráfego externo não interceptado é bloqueado nos testes. Chrome/Chromium instalado é necessário para E2E; `CHROME_BIN` aponta para seu executável. O runner CDP/WebSocket é próprio, sem Playwright/Selenium. O fluxo HTTP anterior foi preservado em `tests/integration/workflow.test.ts`. Testes de Lookup autenticam uma conta real pelo endpoint de login; o helper anônimo permanece disponível para provar 401. A suíte cobre JWT isolado, login, HIT/MISS autenticados e E2E com erros de credenciais/rede, Bearer, 401, logout e recarga. Na validação desta etapa, **85 testes passaram**, além dos builds de backend/frontend e lint.

### CI, revisão por IA e merge automatizado

Especificação: [SPEC de CI com code review por IA](SPEC/SPEC-FDE/2026-11-18-ci-code-review-ia-merge.md).

Todo PR para `main` roda o workflow **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)). Cada job é um check obrigatório: `secrets`, `unit`, `integration` (PostgreSQL 16 descartável no Docker do runner), `build-backend`, `frontend` (lint + build), `e2e` (Chrome do runner) e `security` (ver [Segurança das dependências e do histórico](#segurança-das-dependências-e-do-histórico)). Esses jobs executam o código do PR com token somente leitura e sem secrets.

Ao fim do CI, o workflow **AI Review** ([`.github/workflows/ai-review.yml`](.github/workflows/ai-review.yml)) roda a partir da branch `main` (o PR não altera o próprio revisor) e lê o PR apenas como texto pela API:

1. `review` — confirma PR aberto, não-draft, da própria base e com todos os checks verdes no SHA atual; só então envia o diff ao DeepSeek com as regras fixas de [`.github/ai-review/prompt.md`](.github/ai-review/prompt.md). Tem `DEEPSEEK_API_KEY`, sem permissão de escrita.
2. `publish` — sem a chave do DeepSeek: recoleta o estado, aplica a função pura `decide_merge`, atualiza **um único** comentário no PR e, se todos os critérios passarem, faz merge commit **do SHA revisado**.

| Veredito | Significado |
| --- | --- |
| `approve` | IA sem findings `blocker`/`major` (condição necessária, não suficiente) |
| `request_changes` | IA apontou problema; também quando o modelo aprova com finding `blocker`/`major` |
| `needs_human` | exige julgamento humano; inclui diff acima de 100 arquivos / 120.000 bytes (IA não é chamada) |
| `not_run` | pré-condição não atendida (check vermelho, draft, fork, head mudou): IA não é chamada |
| `error` | DeepSeek indisponível, timeout, resposta fora do schema ou falha do job: nunca há merge |

O merge automatizado também exige: autor com permissão `write`/`admin`, ausência da label `no-automerge`, trailers `Agent:`/`Spec:` em todos os commits quando o PR altera `src/**` ou `tests/**`, e nenhum caminho sensível (`.github/**`, `scripts/**`, `SPEC/**`, migrations/schema Prisma, `README.md`, `AGENTS.md`/`CLAUDE.md`, `.gitleaksignore`, `.env*`, `package*.json`, diretórios de agentes, arquivos existentes em `prompts/sessoes/` e `metrics/`). Qualquer falha ou ambiguidade resulta em **não fazer merge**; os motivos ficam no comentário e no job summary.

- **Bloquear:** adicione a label `no-automerge` ao PR.
- **Reexecutar:** use *Re-run* no run do AI Review ou *Actions → AI Review → Run workflow* (a partir de `main`) informando o número do PR.
- **Configuração (administração do repositório):** proteção de `main` com PR e os sete checks acima obrigatórios; `GITHUB_TOKEN` somente leitura por padrão; secret `DEEPSEEK_API_KEY`; variáveis opcionais `DEEPSEEK_MODEL` (padrão `deepseek-chat`) e `DEEPSEEK_BASE_URL` (padrão `https://api.deepseek.com`); label `no-automerge` criada.
- Merges feitos pelo `GITHUB_TOKEN` não disparam novo CI no `push` em `main`; o SHA mesclado já passou pelo CI no PR.

### Segurança das dependências e do histórico

Especificação: [SPEC-FDE 008](SPEC/SPEC-FDE/2026-11-24-seguranca-segredos-dependencias.md).

O job `security` do CI bloqueia o PR quando:

- `npm audit` encontra alerta **crítico** em `src/backend` ou `src/frontend`, inclusive em dependência de desenvolvimento;
- `npm audit --omit=dev` encontra alerta **alto** no que vai para produção;
- o gitleaks v8.21.2 (imagem fixada por digest, sem rede, `--redact`) encontra um segredo no histórico da branch que não esteja em [`.gitleaksignore`](.gitleaksignore). O job varre só os commits alcançáveis pelo PR, sem `--log-opts=--all`, para que um segredo em outra branch não bloqueie um PR sem relação com ele. A varredura de todas as branches é a conferência local abaixo.

O `.gitleaksignore` lista os achados já avaliados, cada um com o motivo. Hoje há só um: um `JWT_SECRET` fixo usado apenas nos testes, removido em `45b94f0`, que tem menos de 32 caracteres e por isso não serve para subir o backend. Esse arquivo é caminho sensível: uma entrada nova pode esconder um segredo real, então exige revisão humana.

Para conferir localmente (sem instalar nada além do Docker):

```bash
npm --prefix src/backend audit --audit-level=high
npm --prefix src/frontend audit --audit-level=high

# Histórico completo, todas as branches; o relatório nunca mostra o valor (--redact)
docker run --rm -v "$PWD:/repo:ro" \
  ghcr.io/gitleaks/gitleaks@sha256:0e99e8821643ea5b235718642b93bb32486af9c8162c8b8731f7cbdc951a7f46 \
  git /repo --log-opts=--all --redact --no-banner
```

Se o Docker Desktop recusar o volume ("path is not shared"), crie o container com `docker create`, copie para dentro um clone do repositório com `docker cp <clone> <container>:/repo` e rode `docker start -a <container>`.

**Histórico não reescrito.** Nenhuma credencial real foi commitada: além do achado acima, a varredura de 2026-11-24 achou dois `JWT_SECRET` antigos de desenvolvimento (`8915496` e `7514266`), também com menos de 32 caracteres e já removidos. Reescrever o histórico mudaria o hash de todos os commits, exigiria force-push em `main`, quebraria as referências de PRs, SPECs e trailers e não alcançaria os clones e o upstream. Cada ambiente (local e de deploy) deve usar um `JWT_SECRET` gerado aleatoriamente, com 32 caracteres ou mais, e diferente dos valores antigos.

**Alertas aceitos.** Nenhum: em 2026-11-29, `npm audit` sai sem alertas (nem moderados) nos dois pacotes.

Configuração manual do GitHub (administração): *Dependabot alerts* e *security updates*, *Secret scanning* com *push protection* e `security` entre os checks obrigatórios de `main`. Os PRs do Dependabot mexem em `package*.json` e por isso nunca recebem merge automático.

### Scripts Disponíveis (Backend)
| Script        | Comando                  |
| ------------- | ------------------------ |
| `npm run dev` | `tsx watch src/server.ts`|
| `npm run build` | `tsc`                 |
| `npm run start` | `node dist/server.js` |
| `npm run db:deploy` | Aplica migrations PostgreSQL versionadas |
| `npm run db:push` | Alias compatível de `db:deploy`; não executa reset/diff destrutivo |
| `npm run db:baseline` | Adota tabelas existentes após conferir estrutura |
| `npm run db:validate` | Valida schema/configuração |
| `npm run db:check` | Verifica conexão, tabelas, histórico Prisma, RLS e permissões |
| `npm run db:studio` | `prisma studio`  |
| `npm test`    | Executa suíte de testes unitários, integração e E2E |

## 📊 Linhas de Código

Contagem feita com [cloc](https://github.com/AlDanial/cloc) sobre os arquivos versionados no Git. **Não entram na contagem:** dependências (`node_modules/`), locks (`package-lock.json`, `migration_lock.toml`), saídas de build (`.next/`, `dist/`), dados e evidências geradas (`prompts/sessoes/*.log`/`*.txt`, `metrics/`), imagens (`.svg`, `.ico`) e documentação Markdown (contada à parte).

| Linguagem     | Arquivos | Em branco | Comentários | Código    |
| ------------- | -------: | --------: | ----------: | --------: |
| TypeScript    | 50       | 327       | 181         | 3.382     |
| CSS           | 2        | 193       | 56          | 1.158     |
| JavaScript    | 5        | 2         | 8           | 240       |
| JSON          | 5        | 0         | 0           | 147       |
| SQL           | 3        | 18        | 17          | 104       |
| Prisma Schema | 1        | 13        | 0           | 61        |
| **Total**     | **66**   | **553**   | **262**     | **5.092** |

| Área           | Linhas de código |
| -------------- | ---------------: |
| `src/frontend` | 1.868            |
| `tests/`       | 1.503            |
| `src/backend`  | 1.479            |
| `scripts/`     | 226              |
| `package.json` (raiz) | 16        |

Documentação Markdown (README, SPECs, AGENTS e registros de sessão): 29 arquivos, 1.677 linhas.

## 🎨 Design System

O CSS (vanilla, `globals.css`) segue um design system **dark-mode cybersecurity**:
- **Tokens**: espaçamento, raios, tipografia fluida (`clamp`), cores das quatro faixas de risco e dos quatro estados de fonte; texto com contraste WCAG AA
- **Tipografia**: pilhas de fontes do sistema (`system-ui`… e `ui-monospace`…), sem download de fontes no build
- **Componentes**: botão, campo, card, badge, alerta, skeleton, toast, estado vazio e abas em `components/ui/`; ícones SVG inline
- **Animações**: discretas e desligadas com `prefers-reduced-motion: reduce`
- **Responsivo**: breakpoints em 768 px e 1024 px

## 📜 Licença

Projeto acadêmico — UFPA DSAI AP1 (2026)
