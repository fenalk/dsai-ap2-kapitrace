# SPEC-FDE 008 — Segurança antes do deploy: histórico sem segredos e dependências sem alertas críticos/altos

- **ID:** SPEC-FDE 008
- **Prioridade:** P0
- **Data:** 2026-11-24
- **Status:** validada (2026-11-30). SPEC na PR #65; código na PR #66. Decisões de 2026-11-29: D1 opção A, D2 e D3 com a recomendação. CA6 (PR de teste #68, fechada sem merge), CA8 (configuração do GitHub) e CA9 (`JWT_SECRET` local) com evidência na issue #56. O `JWT_SECRET` do deploy ainda não existe e fica para o #20
- **Agente:** Claude Code (Claude Opus 5.5)
- **Origem:** issue #56 (item 1.5 da ordem de implementação, pré-requisito do deploy #20); verificação de segredos e dependências feita em 2026-11-24
- **SPECs relacionadas:** [SPEC-FDE 004](2026-11-18-ci-code-review-ia-merge.md) (checks obrigatórios e caminhos sensíveis), [SPEC-FDE 007](2026-11-24-limite-tentativas-login.md) (outra pendência de segurança anterior ao deploy)
- **Substitui:** nada

## Contexto

Verificação feita em 2026-11-24, sem alterar o repositório, sobre 113 commits de todas as branches (inclusive as do upstream).

**Segredos no histórico:**

| Origem | Achado | Situação no `HEAD` |
| --- | --- | --- |
| gitleaks v8.21.2 (`--redact`) | `generic-api-key` em `tests/test-helper.ts:7`, commit `23be8bc` (2026-10-01): `JWT_SECRET` fixo **de teste** | Trocado por `randomBytes` em `45b94f0`; não existe mais |
| Varredura complementar por padrões | `JWT_SECRET` padrão fixo em `middleware/auth.ts` e `auth.controller.ts`, commit `8915496` (2026-09-30) | Removido; `shared/config.ts` exige `JWT_SECRET` com ≥32 caracteres e não tem padrão |
| Varredura complementar por padrões | valor literal de `JWT_SECRET` no `.env.example`, commit `7514266` (2026-10-01) | Removido (campo vazio desde `cf970d4`) |

- Os três valores têm menos de 32 caracteres: o backend atual não sobe com nenhum deles.
- Nenhuma chave de provedor, senha de banco, token de serviço ou `.env` real foi commitado. Um registro em `prompts/sessoes/` (2026-10-06) mostra o usuário do pooler, que contém o identificador do projeto Supabase, com a senha como modelo: não é segredo, mas identifica o projeto.
- Secret scanning do GitHub: 0 alertas abertos. **Dependabot está desativado** no repositório.
- `npm run check:secrets` só olha o conteúdo rastreado atual, não o histórico.

**Dependências (`npm audit`):**

| Gravidade | Pacote (instalado) | Onde | Advisory | Correção sem major |
| --- | --- | --- | --- | --- |
| **Crítica** | `next` 16.3.8 | frontend, direta, runtime | RCE sem autenticação na otimização de imagem com SVG; DoS em Server Actions (GHSA-2464-fhr4-w9xw, GHSA-p3m5-59mp-jv5r, GHSA-673q-mjm6-r5xr) | `next` 16.4.6 |
| Alta | `body-parser` 2.3.0, via `express` 5.2.1 | backend, runtime | DoS com bytes após corpo comprimido (GHSA-27r3-jxmh-p828) | atualizar a transitiva |
| Alta | `follow-redirects` 1.16.0, via `axios` 1.20.0 | backend | cabeçalhos de credencial não removidos em redirect (GHSA-q3jh-wrc6-jgq8, GHSA-8r9p-f939-6h3c, GHSA-mrwp-f3q8-3g9p) | remover `axios`: nenhum arquivo o importa |
| Alta | `zod` 4.6.5, via `eslint-config-next` | frontend, só desenvolvimento | memória esgotada em coleções grandes (GHSA-mrhx-c7xc-m3w5) | atualizar a transitiva |
| Moderada (10) | `minimatch` (via `nodemon` e `typescript-eslint`), `qs` | quase todas de desenvolvimento | DoS | ver D3 |

`dotenv`, `node-cache` e `nodemon` também estão no `src/backend/package.json` e não são usados (`AGENTS.md`, seção 10; nenhum script os chama).

## 1. Problema

1. Um alerta crítico (RCE) e dois altos em runtime não podem ir para um endereço público. O app não usa `next/image`, `dangerouslyAllowSVG` nem Server Actions, o que torna a exploração do `next` improvável, mas não impossível: o endpoint de otimização de imagem existe por padrão.
2. Nada impede que um alerta novo ou um segredo novo entre no repositório: o CI não roda `npm audit` nem varre o histórico, e o Dependabot está desativado.
3. Os achados do histórico não estão registrados. Qualquer varredura futura vai apontá-los de novo, sem dizer que já foram avaliados.

## 2. Resultado esperado

- `npm audit --audit-level=high` sai com código 0 em `src/backend` e em `src/frontend`.
- O gitleaks, em versão fixada, varre o histórico completo sem achado que não esteja registrado e justificado.
- Alertas e segredos novos são detectados automaticamente (D1).
- Nenhum histórico é reescrito.

## 3. Escopo

### E1 — Dependências do backend (`src/backend/package.json` e lockfile)

- Remover `axios` (elimina `follow-redirects`).
- Remover `dotenv`, `node-cache` e `nodemon`, que não são usados (D2).
- Atualizar a árvore do `express` para uma versão de `body-parser` sem o advisory, sem trocar a major do `express`.
- Sem dependência nova.

### E2 — Dependências do frontend (`src/frontend/package.json` e lockfile)

- `next` e `eslint-config-next` de 16.3.8 para 16.4.6, as duas na mesma versão.
- Atualizar a transitiva `zod` para ≥4.6.6.
- Antes de mexer, ler as notas de versão em `node_modules/next/dist/docs/`, como pede `src/frontend/AGENTS.md`. Se o `next dev` regenerar o bloco de `src/frontend/AGENTS.md`, ele entra no diff sem edição manual.

### E3 — Achados do histórico

- Criar `.gitleaksignore` na raiz com a *fingerprint* do achado do gitleaks (`<commit>:<arquivo>:<regra>:<linha>`), precedida de um comentário com o motivo ("segredo só de teste, removido em `45b94f0`, nunca usado fora dos testes").
- `.gitleaksignore` passa a ser **caminho sensível** em `.github/scripts/ai-review/rules.mjs`: uma entrada nova pode esconder um segredo real, então exige revisão humana.
- Os dois achados da varredura complementar (`8915496`, `7514266`) não são detectados pelo gitleaks e ficam registrados só nesta SPEC.
- O histórico **não** é reescrito (ver Fora do escopo).

### E4 — Verificação contínua (conforme D1)

Com a opção A de D1:
- Job novo `security` em `.github/workflows/ci.yml`, com `permissions: contents: read`, sem secrets e com `timeout-minutes: 10`:
  - `npm audit --audit-level=critical` nos dois pacotes (bloqueia qualquer crítico, inclusive de dev);
  - `npm audit --omit=dev --audit-level=high` nos dois pacotes (bloqueia alto em runtime);
  - gitleaks numa imagem fixada **por digest**, com checkout `fetch-depth: 0` e `--redact`, sobre o histórico completo da branch.
- `security` entra em `REQUIRED_CHECKS` (`rules.mjs`), nos testes de `tests/unit/ai-review.test.ts` e numa anotação da SPEC-FDE 004, que lista os checks obrigatórios.

### E5 — Configuração manual do GitHub (sem código)

- Ativar *Dependabot alerts* e *Dependabot security updates*. Os PRs do Dependabot mexem em `package*.json` e nunca recebem merge automático.
- Ativar *Secret scanning* com *push protection*.
- Incluir `security` nos checks obrigatórios da proteção de `main`.
- Registrar a evidência na issue #56, sem nenhum valor de secret.

### E6 — Documentação

- README: seção de segurança com como rodar o gitleaks e o `npm audit` localmente, o que o job `security` bloqueia e por que o histórico não foi reescrito.

## 4. Fora do escopo

- **Reescrever o histórico** (`git filter-repo`, BFG). Não há credencial real a remover. Além disso, reescrever muda o hash de todos os commits, exige force-push em `main`, quebra as referências de PRs, issues, SPECs e trailers, e não alcança as cópias que já estão no upstream e em outros clones.
- Atualização de major de qualquer dependência.
- Alertas moderados de desenvolvimento sem correção fora de major (D3).
- SAST, varredura de container e análise de licenças.
- Remover o identificador do projeto Supabase do registro de sessão de 2026-10-06: os registros de `prompts/sessoes/` não são reescritos (`AGENTS.md`, seção 9).

## 5. Decisões

Aprovadas pela responsável em 2026-11-29, todas com a recomendação: **D1 = A**, **D2 = remover as quatro**, **D3 = corrigir sem major e listar o resto**. O texto original das opções fica abaixo como registro.

- **D1 — Verificação contínua:**
  - **A (recomendada):** job `security` obrigatório no CI (E4), mais o Dependabot e o push protection (E5).
  - **B:** só a configuração do GitHub (E5), sem job no CI. É mais simples, mas um alerta crítico não bloqueia o merge.
  - **C:** só os comandos locais documentados no README.

  Trade-off da opção A: um advisory publicado depois deixa vermelho um PR que não tem relação com ele. Por isso o bloqueio de dev se limita a crítico, e o de alto vale só para runtime.
- **D2 — Dependências residuais:** remover `dotenv`, `node-cache` e `nodemon` junto com o `axios` (recomendado). Nenhum é importado nem usado em script, e o `nodemon` puxa um `minimatch` com alerta moderado.
- **D3 — Alertas moderados:** corrigir os que tiverem atualização sem major. Os de desenvolvimento que sobrarem ficam listados no README como aceitos, com o motivo (recomendado).

## 6. Critérios de aceite

- **CA1 — Sem crítico ou alto:** `npm audit --audit-level=high` sai com código 0 em `src/backend` e em `src/frontend`.
- **CA2 — Sem resíduo:** `axios`, `dotenv`, `node-cache` e `nodemon` não aparecem em `src/backend/package.json`, e `npm ls follow-redirects` no backend não lista nada.
- **CA3 — Versões:** `npm ls next eslint-config-next` no frontend mostra 16.4.6 para os dois, e `npm ls body-parser` no backend mostra uma versão fora da faixa vulnerável.
- **CA4 — Histórico:** o gitleaks, na versão do E4, sobre o histórico completo (`--log-opts=--all`), termina sem achados além dos registrados em `.gitleaksignore`, e cada entrada desse arquivo tem um comentário com o motivo.
- **CA5 — Caminho sensível:** um PR que altera `.gitleaksignore` recebe de `decide_merge` o motivo "requer revisão humana" (teste unitário).
- **CA6 — CI bloqueia (D1 A):** num PR de teste que adiciona um segredo falso de formato conhecido, o job `security` falha, sem imprimir o valor. Esse PR é fechado sem merge. Se o push protection (E5) já recusar o push, isso também vale como evidência.
- **CA7 — Sem secret no CI:** o job `security` não recebe secrets e tem só `contents: read` (verificável no YAML).
- **CA8 — Configuração do GitHub:** Dependabot alerts, security updates, secret scanning e push protection aparecem ativados, e `security` está entre os checks obrigatórios da proteção de `main`. A evidência fica na #56.
- **CA9 — JWT de ambientes:** a responsável confirma que o `JWT_SECRET` de todo ambiente (local e de deploy) foi gerado aleatoriamente com ≥32 caracteres e não é nenhum dos valores antigos.
- **CA10 — Regressão:** `npm run check:secrets`, `npm run test:unit`, `npm run test:integration`, `npm run test:e2e`, `npm --prefix src/backend run build`, `npm --prefix src/frontend run lint` e `npm --prefix src/frontend run build` passam.

## 7. Dependências

- **Bloqueia o deploy (#20)**, assim como a SPEC-FDE 007.
- A PR de implementação altera `package*.json`, `.github/**` e o `.gitleaksignore`, então o merge é humano (SPEC-FDE 004, seção 7).
- A configuração E5 é manual e precisa de quem administra o repositório.
- Docker, para rodar o gitleaks localmente. Se o caminho do repositório não for compartilhado com o Docker Desktop, use um clone espelho copiado para dentro do container (`docker cp`), sem montar volume.
- Componentes: `src/backend/package.json` e lockfile, `src/frontend/package.json` e lockfile, `.github/workflows/ci.yml`, `.github/scripts/ai-review/rules.mjs`, `tests/unit/ai-review.test.ts`, `.gitleaksignore` (novo), `README.md` e uma anotação na SPEC-FDE 004.

## 8. Como validar

**Automatizado:**
1. `npm install` em `src/backend` e em `src/frontend`.
2. `npm audit --audit-level=high` nos dois pacotes (CA1) e `npm ls` (CA2, CA3).
3. gitleaks com `git <repo> --log-opts=--all --redact` (CA4).
4. `npm run test:unit` (CA5) e as demais suítes e builds (CA10).

**No GitHub:**
1. Abrir um PR de teste com um segredo falso e conferir que o `security` falha (CA6). Fechar o PR sem merge e apagar a branch.
2. Conferir as configurações de E5 e registrar a evidência na #56 (CA8).

**Manual:** CA9, feito pela responsável.
