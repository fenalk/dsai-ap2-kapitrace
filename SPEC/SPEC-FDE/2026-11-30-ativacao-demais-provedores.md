# SPEC-FDE 013 — Ativação dos demais provedores e modificadores do ThreatScore

- **ID:** SPEC-FDE 013
- **Prioridade:** P2
- **Data:** 2026-11-30
- **Status:** implementada em 2026-12-01 (SPEC: PR #91; código: PR #92, merge `c2bad1e`). Os sete provedores estão ativos em produção: chaves validadas localmente (E1) e `/health` com todos `ok` depois das consultas (evidências na issue #33). Aprovada em 2026-11-30 pela responsável pelo repositório, com as recomendações de D1 e D2 (opção A nas duas): `not_found` deixa de tornar o resultado parcial e nenhum modificador é ligado. Pendente para `validada`: CA5 (plano e limite de cada conta registrados na #33, com os intervalos ajustados se preciso) e a conferência do consumo depois de um dia
- **Agente:** Claude Code (Claude Opus 5.5)
- **Origem:** issue #33 (Fase 5, item "Demais provedores"), pedido da responsável pelo repositório, que vai cadastrar as chaves de Shodan, GreyNoise, AlienVault OTX e IPInfo. A chave do URLScan não funcionou.
- **SPECs relacionadas:** [SPEC-2026-10-06-real-api](../2026-10-06-real-api-integration.md) (endpoints em §3, normalização por provedor em §5, regra de `partial` em §7, modificadores inativos em §11), [SPEC-2026-10-01](../2026-10-01-threat-analyzer.md) (pesos e modificadores, §3.3), [SPEC-FDE 001](2026-11-18-consulta-indicadores-seguranca.md) (regra de `partial` e D1 opção B), [SPEC-FDE 009](2026-11-29-deploy-vercel-supabase.md) (variáveis só em Production), [SPEC-FDE 010](2026-11-30-reconsulta-agendada-watchlist.md) (intervalo entre indicadores do job), [SPEC-FDE 011](2026-11-30-monitoramento-limpeza-cache.md) (`/health` com estado dos provedores)
- **Substitui:** a regra de `partial` da SPEC-FDE 001 (D1) só no que diz respeito a `not_found` (D1 desta SPEC na opção A)

## Contexto

O backend consulta 7 provedores, mas só AbuseIPDB e VirusTotal têm chave em produção. Os outros cinco já têm código: endpoint, autenticação, intervalo mínimo (`<PROVEDOR>_MIN_INTERVAL_MS`) e normalização, tudo conforme a SPEC real-api §3 e §5.

| Provedor | Aplica a | Entra no ThreatScore? | Como (SPEC real-api §5) |
| --- | --- | --- | --- |
| Shodan | IP | Sim: `vulnerabilityExposureScore` (peso 0,15) | 10 por porta entre 22/23/445/3389 + 20 por CVE com CVSS ≥ 7, até 100 |
| GreyNoise Community | IPv4 | Sim: `suspiciousActivityScore` (peso 0,10) | `malicious` = 100, `benign` = 0, `unknown` = métrica ausente |
| AlienVault OTX | IP, domínio, hash | Não, só contexto | quantidade de pulsos |
| URLScan | domínio | Não, só contexto | quantidade de resultados da busca |
| IPInfo | IP | Não, só contexto | país, cidade, organização, hostname |

Os seis modificadores de `calculate_threat_score` (C2 +25, botnet +15, phishing +15, Tor +10, whitelist −40, infraestrutura −20) estão programados, mas nenhum normalizador os liga: a SPEC real-api §11 exige evidência estruturada.

## 1. Problema

1. **Ligar as chaves hoje deixaria a maioria dos IPs como parcial.** Shodan e GreyNoise Community respondem 404 para IPs que não conhecem, o que é comum (GreyNoise só conhece IPs vistos varrendo a internet ou de serviços conhecidos). O código conta `not_found` como fonte que não respondeu (`partial` = alguma fonte consultada com status diferente de `ok`). Resultado parcial fica 5 minutos no cache, em vez de 24 h, e cada nova consulta gasta de novo a cota de todos os provedores, inclusive VirusTotal e AbuseIPDB.
2. **Uma chave sem acesso ao endpoint também deixa tudo parcial.** Se o plano da conta não libera o endpoint usado (401/403), a fonte fica `unavailable` em toda consulta, sem cooldown.
3. **As cotas gratuitas são pequenas e diferentes entre si**, e não há registro de quais são as das contas do projeto. A SPEC real-api proíbe tratar as cotas citadas no README como garantia.
4. **Não está decidido** se algum modificador pode ser ligado com a evidência que esses endpoints devolvem.

## 2. Resultado esperado

- Cada chave é validada localmente antes de ir para produção, com a evidência registrada na issue #33 (sem valores secretos).
- Em produção, ficam ligados só os provedores cuja chave funciona no endpoint usado, com intervalo mínimo ajustado à cota real da conta.
- Um provedor que responde "sem registro" (`not_found`) não torna o resultado parcial (D1).
- Os modificadores seguem a D2.
- O ThreatScore de IP passa a usar as métricas de Shodan e GreyNoise quando houver evidência; domínio e hash continuam só com o VirusTotal.

## 3. Escopo

### E1 — Validação local de cada chave (manual, sem código)

Para cada provedor, com a chave só em `src/backend/.env`:

1. Reiniciar o backend e conferir no log de inicialização que o nome do provedor aparece (nunca o valor).
2. Consultar na tela `/lookup` os indicadores de referência:
   - **IP conhecido** (`8.8.8.8`): espera-se `Consultada` no Shodan, GreyNoise (provavelmente `benign`, serviço conhecido), OTX e IPInfo;
   - **IP sem registro** (um IP público residencial ou pouco conhecido): espera-se `Sem registro` em Shodan e/ou GreyNoise;
   - **domínio** (`example.com`): OTX `Consultada`;
   - **hash** (o SHA-256 do arquivo de teste EICAR): OTX `Consultada`.
3. Qualquer `Indisponível` persistente (401/403 do plano ou chave errada) reprova a chave: o provedor não vai para produção.
4. Registrar na issue #33, por provedor: plano da conta, limite informado no painel (por minuto, dia ou mês) e o status visto em cada indicador de referência.

### E2 — Intervalos e ativação em produção

1. Para cada provedor aprovado em E1, calcular `<PROVEDOR>_MIN_INTERVAL_MS` a partir do limite do painel, deixando folga para o uso real. Exemplo: 1.000 consultas/dia dão 86,4 s/consulta em média; com picos de uso, o intervalo mínimo pode ser menor, mas a cota diária precisa cobrir o volume esperado de lookups somado ao da reavaliação agendada (até 100 indicadores/dia, SPEC-FDE 010).
2. Cadastrar na Vercel (Production) a chave e o intervalo de cada provedor aprovado, fazer redeploy e conferir o `/health` (SPEC-FDE 011), que passa a listar o provedor.
3. Ordem recomendada: primeiro os de contexto (OTX e IPInfo), que não mudam o score. Depois Shodan e GreyNoise, só com a D1 já implementada.
4. **URLScan fica `not_configured`** até existir uma chave que passe na E1. Chave vazia não piora nada: a fonte só aparece como "Não configurada".

### E3 — Regra de parcial (código, conforme D1)

Na opção A: `partial` passa a ser "alguma fonte consultada terminou com status diferente de `ok` **e de `not_found`**". Mudança de uma linha em `collectIntelligence`, mais testes:

- unitário ou de integração: Shodan e GreyNoise `not_found` com AbuseIPDB e VirusTotal `ok` → `partial: false`, cache de 24 h;
- `rate_limited`, `timeout`, `unavailable` e `invalid_response` continuam tornando o resultado parcial;
- todas as fontes `not_found` → sem métrica → `insufficient_data`, sem score (regra atual, inalterada).

O ThreatScore não muda: `not_found` já não fornece métrica. A tela continua mostrando "Sem registro" para a fonte.

### E4 — Modificadores (conforme D2)

Na opção A, nada muda no código, e a SPEC registra por que cada modificador continua inativo:

| Modificador | Evidência que os endpoints atuais devolvem | Decisão |
| --- | --- | --- |
| C2 (+25), botnet (+15) | OTX `general` só traz contagem de pulsos; não há campo estruturado de C2/botnet | inativo |
| Phishing (+15) | a busca do URLScan não traz veredito por domínio exato | inativo (SPEC real-api §11) |
| Tor (+10) | nenhum dos endpoints configurados traz um campo de nó de saída Tor documentado | inativo |
| Whitelist (−40) | GreyNoise `riot: true` (IP de serviço empresarial conhecido) | inativo na A; ativo na B |
| Infraestrutura (−20) | IPInfo traz organização/ASN, que não comprova legitimidade (SPEC real-api §5) | inativo |

Na opção B, `riot: true` com `classification: benign` liga `isWhitelistedBenign`. Isso exige: normalizador do GreyNoise preenchendo o fator, teste unitário do score com e sem o modificador, `VERSION` do cache passando a `real-api-v2` (invalida o cache antigo) e atualização desta tabela.

### E5 — Documentação

- README: tabela de provedores com o que cada um muda no score, a validação de E1, os intervalos e a ordem de ativação; aviso de que chave que não funciona no plano deixa as consultas parciais.
- `.env.example`: sem mudança de nomes; comentário curto ao lado de cada `*_MIN_INTERVAL_MS` lembrando de ajustar à cota.
- `SPEC/README.md`: linha desta SPEC, item #33 da Fase 5 e próximo ID livre.

## 4. Fora do escopo

- Trocar endpoints ou planos (por exemplo, GreyNoise pago, IPInfo `privacy`, URLScan `result` com veredito). Exige SPEC própria.
- Novos fatores de score ou mudança de pesos.
- Consulta de email (#29).
- Coordenar cotas entre instâncias da função (D1 da SPEC-FDE 009 continua valendo).
- Submeter URLs ao URLScan ou qualquer varredura ativa (continua proibido).

## 5. Decisões

Aprovadas em 2026-11-30: **D1 = A** e **D2 = A**.

### D1 — `not_found` torna o resultado parcial?

- **A (recomendada): não.** "Sem registro" é uma resposta completa da fonte; só falhas (`rate_limited`, `timeout`, `unavailable`, `invalid_response`) tornam o resultado parcial. Com Shodan e GreyNoise ligados, a maioria dos IPs volta a ter cache de 24 h, e a cota dos provedores não é gasta de novo a cada 5 minutos. O mesmo vale hoje para hash ou domínio desconhecido no VirusTotal, que deixa de ser parcial.
- **B: manter como está.** Mais conservador, mas, com os provedores novos, a maioria dos lookups de IP fica com cache de 5 minutos, o que multiplica o consumo de cota.

### D2 — Ligar algum modificador agora?

- **A (recomendada): nenhum.** Os endpoints configurados não trazem evidência estruturada para C2, botnet, phishing, Tor ou infraestrutura (E4). O ganho de score com Shodan e GreyNoise vem das métricas, já especificadas.
- **B: ligar só a whitelist (−40) com GreyNoise `riot: true` e `classification: benign`.** Baixa o score de serviços conhecidos (por exemplo, DNS públicos). Risco: um serviço legítimo comprometido ou abusado teria o score reduzido em 40 pontos. Muda a versão do cache (E4).

## 6. Critérios de aceite

| # | Critério | Como conferir |
| --- | --- | --- |
| CA1 | (D1 = A) `not_found` de qualquer fonte não torna o resultado parcial; falhas continuam tornando | testes unitários/de integração com `tests/http-fixtures.ts` |
| CA2 | (D1 = A) Um IP com Shodan e GreyNoise `not_found` e AbuseIPDB/VirusTotal `ok` fica no cache por 24 h | teste de integração |
| CA3 | Score, confiança e `insufficient_data` não mudam para os casos já cobertos pelos testes atuais | testes de `threat-score` e de lookup sem mudar expectativas |
| CA4 | (D2 = B) `riot: true` + `benign` aplica −40, aparece em `modifiersApplied`, e o cache antigo é invalidado pela versão nova | testes unitários e de integração |
| CA5 | Cada provedor ligado em produção tem evidência da E1 na issue #33: plano, limite do painel e status nos indicadores de referência | manual |
| CA6 | Em produção, `/health` lista os provedores ligados como `ok`, e um lookup de `8.8.8.8` mostra as fontes novas como `Consultada` | manual, evidência na #33 |
| CA7 | Nenhum teste faz chamada externa real; os sete checks do CI passam, sem dependência nova | PR |

## 7. Dependências

- Contas e chaves dos provedores (responsável pelo repositório).
- D1 implementada antes de ligar Shodan e GreyNoise em produção.
- Variáveis na Vercel só em Production (SPEC-FDE 009) e redeploy depois de cada mudança.

## 8. Como validar

**Automático (CI):** testes da regra de parcial (E3) e, na D2 = B, do modificador; suítes atuais de score e lookup sem mudança de expectativa; builds, lint e `check:secrets`.

**Manual (registrar na issue #33, sem valores secretos):**

1. E1 para cada chave, localmente.
2. Ativação em produção na ordem de E2, com `/health` conferido depois de cada redeploy.
3. Lookup de `8.8.8.8` e de um IP sem registro em produção: fontes novas como `Consultada` ou `Sem registro`, resultado não parcial (D1 = A).
4. Depois de um dia, conferir no painel de cada provedor que o consumo ficou dentro da cota.
