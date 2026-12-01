# SPEC-FDE 012 — Relatório em PDF da watchlist

- **ID:** SPEC-FDE 012
- **Prioridade:** P2
- **Data:** 2026-11-30
- **Status:** validada em 2026-12-01: CA10 conferido em produção pela responsável pelo repositório (relatório gerado e PDF salvo pela janela de impressão do Chrome; evidências na issue #86). Implementada em 2026-11-30 (SPEC: PR #87; código: PR #88, merge `6b90cc1`, com os ajustes do layout de impressão em `81b86a7` e os achados da revisão automatizada em `c882530`). Aprovada em 2026-11-30 pela responsável pelo repositório, com as recomendações de D1 e D2 (opção A nas duas): PDF gerado no navegador e reavaliação usada quando não há cache
- **Agente:** Claude Code (Claude Opus 5.5)
- **Origem:** issue #86 (item 3.5 da ordem de implementação), pedido da responsável pelo repositório
- **SPECs relacionadas:** [SPEC-FDE 010](2026-11-30-reconsulta-agendada-watchlist.md) (resultado da reavaliação gravado em cada item), [SPEC-FDE 001](2026-11-18-consulta-indicadores-seguranca.md) (cache, `stale`, `partial`, score `null` sem métrica), [SPEC-FDE 006](2026-11-24-experiencia-frontend.md) (tela da watchlist, F5, e componentes visuais), [SPEC-FDE 011](2026-11-30-monitoramento-limpeza-cache.md) (limpeza do cache vencido, que preserva a janela de 48 h)
- **Substitui:** nada

## Contexto

A watchlist (F5 da SPEC-FDE 006) lista os indicadores de cada usuário. Desde a SPEC-FDE 010, cada item guarda o resultado da última reavaliação agendada (`lastCheckedAt`, `lastStatus`, `lastThreatScore`, `lastRiskLevel`). O detalhe da avaliação (confiança, fontes e status de cada uma, `partial`, data de coleta e de expiração) fica no cache de lookup (`IpCache`, `DomainCache`, `HashCache`), num JSON versionado (`real-api-v1`).

A responsável pelo repositório pediu um relatório em PDF desses itens, filtrado por tipo. Todos os dados já existem: o relatório não depende do histórico em `AuditLog` (#22), ao contrário do relatório de consultas (#25).

## 1. Problema

1. Não há como entregar a situação da watchlist para fora da tela: quem acompanha os indicadores precisa copiar item por item.
2. A tela mostra só o resumo da última reavaliação. Confiança, fontes consultadas e se o resultado é parcial ou desatualizado só aparecem ao consultar o indicador de novo, o que gasta cota dos provedores.
3. Um relatório ingênuo (consultar cada item na hora) gastaria a cota do VirusTotal e do AbuseIPDB e poderia mostrar `0` para item sem evidência, contrariando a regra de não fabricar reputação.

## 2. Resultado esperado

- Na tela da watchlist, o usuário escolhe os tipos (IP, domínio, hash; "Todos" marca os três) e gera um relatório dos próprios itens, que salva em PDF pelo navegador ou pelo backend, conforme a D1.
- O relatório tem um cabeçalho (usuário, data e hora de geração, filtros aplicados, totais) e, para cada item, o indicador, o tipo, o ThreatScore com o nível de risco, a confiança, as fontes e o status de cada uma, a data da última avaliação e as marcações "desatualizado" (`stale`) e "parcial" (`partial`).
- Gerar o relatório **não chama nenhum provedor**: usa só o cache de lookup e o resultado da reavaliação (D2).
- Item sem resultado aparece como "Sem dados", nunca com score `0`. Itens `email` ficam fora do relatório enquanto a integração não existir.

## 3. Escopo

### E1 — Leitura do cache sem coleta (`modules/lookup/lookup.service.ts`)

- Exportar uma função que lê e valida o cache de um indicador **sem** chamar `collectIntelligence`, reaproveitando a validação atual de `parseCache` (versão, tipo, indicador, faixa do score, datas). Para vários itens, a leitura é feita em lote: no máximo uma consulta `findMany({ where: { <chave>: { in: [...] } } })` por tipo, nunca uma por item.
- O cache aceito segue as regras do lookup: dentro da validade é `assessed`; vencido, mas com até `LOOKUP_STALE_MAX_AGE_SECONDS` (48 h) desde a coleta, é `stale`; mais antigo que isso é ignorado.
- `GET /api/lookup/...`, o job da SPEC-FDE 010 e `calculate_threat_score` não mudam.

### E2 — Montagem do relatório (função pura, `modules/watchlist/watchlist-report.ts`)

Função pura (sem I/O, testável em unidade) que recebe os itens do usuário, os caches lidos (E1), o relógio, os tipos pedidos e o limite, e devolve o relatório:

1. Descarta itens `email` e itens de tipo fora do filtro. Os `email` descartados entram só na contagem `excludedEmail`.
2. Ordena como a tela (inclusão mais recente primeiro) e corta em `WATCHLIST_REPORT_MAX_ITEMS` = **200** itens. Passando do limite, `truncated: true` e `totalMatching` com o total antes do corte. 200 itens cabem numa resposta pequena e num PDF de poucas páginas; o usuário refina pelo filtro de tipo.
3. Normaliza o valor com `normalizeIndicator` para achar o cache (a chave do cache é o valor normalizado). Valor que a normalização recusa (por exemplo, IP privado) vira `reportStatus: "invalid"`, sem score.
4. Escolhe a origem do resultado, nesta ordem:
   - cache aceito (E1): `origin: "cache"`, com score, nível de risco, `confidencePercentage`, fontes (`name` e `status`, sem `details`), `partial`, `evaluatedAt` (= `cachedAt`) e `expiresAt`. `reportStatus` é `assessed` ou `stale`;
   - (D2 = A) sem cache aceito, mas com `lastThreatScore` numérico da reavaliação: `origin: "refresh"`, `reportStatus: "stale"`, score e nível de risco da reavaliação, `evaluatedAt` = `lastCheckedAt`, confiança e fontes `null` (não disponíveis);
   - nenhum dos dois: `origin: null`, `reportStatus: "no_data"`, score, nível de risco e confiança `null`.
5. Cada item leva também a última reavaliação (`lastCheckedAt`, `lastStatus`), como na tela.
6. Totais do cabeçalho: itens por tipo e por nível de risco, mais os `no_data` e `invalid` (contados à parte, nunca como risco baixo).

### E3 — Endpoint (`GET /api/watchlist/report`)

- Atrás do `authenticate` da watchlist; só itens do `req.user.id` (sem RBAC, que segue no #30).
- Parâmetro `types`: lista separada por vírgula com valores de `ip`, `domain`, `hash`; ausente ou `all` = os três. Valor desconhecido, repetido ou vazio → 400 `{ "error": "Validation Error", "message": "..." }`, antes de ler o banco.
- Resposta 200:

  ```json
  {
    "generatedAt": "2026-11-30T21:00:00.000Z",
    "user": { "email": "usuario@example.com" },
    "filters": { "types": ["ip", "domain"] },
    "limit": 200,
    "totalMatching": 3,
    "truncated": false,
    "excludedEmail": 1,
    "summary": { "byType": { "ip": 2, "domain": 1, "hash": 0 }, "byRisk": { "LOW": 1, "SUSPICIOUS": 0, "HIGH": 1, "CRITICAL": 0 }, "noData": 1, "invalid": 0 },
    "items": [
      {
        "id": "…", "indicator": "8.8.8.8", "type": "ip", "addedAt": "…",
        "reportStatus": "assessed", "origin": "cache",
        "threatScore": 12, "riskLevel": "LOW", "confidencePercentage": 100,
        "sources": [{ "name": "AbuseIPDB", "status": "ok" }, { "name": "Shodan", "status": "not_configured" }],
        "partial": false, "stale": false, "evaluatedAt": "…", "expiresAt": "…",
        "lastRefresh": { "checkedAt": "…", "status": "assessed" }
      }
    ]
  }
  ```

  As chaves de `byRisk` são os níveis que `calculate_threat_score` já produz (`LOW`, `SUSPICIOUS`, `HIGH`, `CRITICAL`), sem faixas novas.
- O e-mail do cabeçalho vem do banco (`User.email` do `req.user.id`), não de um parâmetro.
- `Cache-Control: no-store`. O backend não grava o relatório nem registra indicadores em log (só a categoria do erro, como na SPEC-FDE 007).
- Erro de banco → 500 `{ "error": "Failed to build watchlist report" }`, sem erro bruto do Prisma.

### E4 — Geração do PDF

Conforme a D1. Na opção A (recomendada):

- Página nova dentro de `(app)`, por exemplo `/dashboard/relatorio`, protegida por `RequireSession`. Abre **na mesma aba**, por navegação do próprio app: a sessão vive só em memória (SPEC-FDE 006), e uma aba nova pediria login.
- Formulário de filtro: caixas IP, Domínio e Hash, mais "Todos", que marca ou desmarca as três. Pelo menos um tipo é obrigatório (mensagem de validação, sem chamar a API). Ao vir da watchlist, a página já marca o tipo que estava filtrado na tela (`?types=`).
- "Gerar relatório" chama `GET /api/watchlist/report` e mostra a pré-visualização; "Salvar em PDF" chama `window.print()`. O texto ao lado do botão explica que o PDF é salvo pela opção "Salvar como PDF" da janela de impressão.
- CSS de impressão (`@media print` em `globals.css`): esconde a navegação, o menu do usuário, o formulário e os botões; A4 retrato; tabela com cabeçalho repetido em cada página (`thead { display: table-header-group }`) e sem linha quebrada entre páginas; cores de risco com texto, não só cor. `document.title` passa a `KapiTrace - relatório da watchlist - AAAA-MM-DD` enquanto a página está aberta, para servir de nome sugerido do arquivo.
- Conteúdo, por item: indicador, tipo, score e nível ("Alto · 85"), confiança ("80%" ou "—"), fontes com status em português (OK, não configurada, não se aplica, limite atingido, falha…), data da última avaliação, marcações "Desatualizado" e "Parcial", e a origem quando for a reavaliação ("Da reavaliação agendada; fontes e confiança não disponíveis"). `no_data` → "Sem dados"; `invalid` → "Indicador não pode ser consultado".
- Cabeçalho: e-mail do usuário, data e hora de geração em pt-BR com o fuso do navegador, tipos filtrados, totais (E2.6), aviso de corte quando `truncated` ("200 de N itens; refine o filtro") e quantos itens de email ficaram fora ("Email: integração ainda indisponível").
- Rodapé fixo: "Sem dados não significa indicador limpo. O relatório usa só resultados já coletados e não consulta os provedores."
- Textos e regras puras em `lib/watchlist-report.ts` (rótulos de status de fonte, filtro de tipos, texto do score, cabeçalho), com teste unitário. Seguem `src/frontend/AGENTS.md`.

Na opção B, E4 troca a página de impressão por um botão que baixa o PDF de `GET /api/watchlist/report.pdf`, gerado no backend com a biblioteca escolhida na implementação; o conteúdo e as regras acima continuam os mesmos.

### E5 — Tela da watchlist

- Botão "Relatório PDF" no cabeçalho da página, ao lado de "Consultar indicador", que leva à página de E4 com o tipo filtrado na tela. Desabilitado (com o motivo) quando a watchlist está vazia ou só tem email.
- A tabela, o filtro, a busca e a remoção (F5) não mudam. Como o #24 (alertas) também mexe nesta tela, as duas implementações acontecem em sequência; esta SPEC só acrescenta o botão no cabeçalho.

### E6 — Documentação

- README: endpoint novo, o que o relatório mostra, que não consulta provedores e como salvar o PDF.
- `SPEC/README.md`: linha desta SPEC, item 3.5 da ordem de implementação e próximo ID livre.

## 4. Fora do escopo

- Relatório das consultas (#25), que depende do histórico em `AuditLog` (#22). O layout desta SPEC pode ser reaproveitado lá.
- Consultar provedores, renovar cache ou disparar a reavaliação ao gerar o relatório.
- Itens `email` (#29). Entram no relatório quando a integração existir, por SPEC própria.
- Agendar, enviar por e-mail ou guardar relatórios no servidor; histórico de relatórios gerados.
- Outros formatos (CSV, JSON para download) e gráficos.
- Relatório de outros usuários ou de toda a organização (depende de RBAC, #30).
- Comparar com avaliações anteriores ou destacar mudanças de risco (#24).

## 5. Decisões

Aprovadas em 2026-11-30: **D1 = A** e **D2 = A**.

### D1 — Onde o PDF é gerado

- **A (recomendada): no navegador**, com uma página de impressão e `window.print()` (E4). Sem dependência nova, sem custo de CPU nem de tempo na função da Vercel (limite de 30 s, SPEC-FDE 009) e sem mexer no `npm audit` do job `security`. O texto do PDF fica selecionável. Limites: o layout final depende do navegador (margens e cabeçalho/rodapé da impressão são escolhas do usuário na janela) e o usuário precisa escolher "Salvar como PDF". Os testes conferem a página e o CSS de impressão, não o arquivo PDF.
- **B: no backend**, com uma biblioteca de PDF (por exemplo `pdfkit`). PDF idêntico em qualquer navegador e download direto. Custos: dependência nova em runtime (passa pelo `npm audit` do job `security` e aumenta o pacote da função), fontes com acentuação embutidas, layout escrito à mão e tempo de geração dentro dos 30 s da função.

### D2 — Item sem cache, mas com resultado da reavaliação

O cache vencido há mais de 48 h é ignorado (E1) e pode já ter sido apagado pela limpeza da SPEC-FDE 011. A reavaliação, porém, guarda score e nível de risco no próprio item.

- **A (recomendada):** usar o resultado da reavaliação, marcado como "Desatualizado", com a data da reavaliação e confiança e fontes como "não disponíveis". O relatório fica coerente com a tela, que já mostra esse score.
- **B:** só o cache conta; sem cache aceito o item sai como "Sem dados", mesmo que a tela mostre um score da reavaliação.

## 6. Critérios de aceite

| # | Critério | Como conferir |
| --- | --- | --- |
| CA1 | A montagem (E2) filtra por tipo, descarta e conta `email`, ordena, corta em 200 com `truncated`/`totalMatching`, e escolhe cache, reavaliação (D2) ou `no_data` conforme a ordem de E2.4 | testes unitários da função pura |
| CA2 | Item sem resultado sai com `threatScore`, `riskLevel` e `confidencePercentage` `null` e `reportStatus: "no_data"`; IP privado sai `invalid`; nenhum dos dois conta como risco baixo | testes unitários e de integração |
| CA3 | Cache válido sai `assessed`; vencido com até 48 h sai `stale`; com mais de 48 h, de outra versão ou malformado é ignorado | testes unitários de E1/E2 |
| CA4 | Gerar o relatório não faz nenhuma requisição HTTP externa nem altera cache ou itens da watchlist | teste de integração com `tests/http-fixtures.ts` (nenhuma chamada registrada) e comparação do banco antes e depois |
| CA5 | Sem token: 401. O relatório de um usuário nunca inclui item de outro; `types` inválido: 400 `Validation Error` | testes de integração |
| CA6 | O cabeçalho traz o e-mail do usuário vindo do banco, `generatedAt`, os filtros e os totais; a resposta tem `Cache-Control: no-store` | teste de integração |
| CA7 | A leitura do cache usa no máximo uma consulta por tipo, independentemente do número de itens | teste de integração (contagem de consultas) ou revisão do código |
| CA8 | (D1 = A) A página de relatório filtra por tipo com "Todos", exige um tipo, mostra "Sem dados" sem `0`, as marcações "Desatualizado"/"Parcial" e o aviso de corte, e o botão chama `window.print()` | testes unitários de `lib/watchlist-report.ts` e e2e com `window.print` substituído |
| CA9 | Nenhuma dependência nova (D1 = A) ou dependência justificada sem alerta crítico/alto (D1 = B); os sete checks do CI passam | PR |
| CA10 | O PDF salvo pelo Chrome tem cabeçalho, tabela legível em A4, cabeçalho da tabela repetido nas páginas e nenhum elemento de navegação | manual, evidência na issue #86 sem dados reais de usuário |

## 7. Dependências

- SPEC-FDE 010 implementada (PR #82): fornece os campos de reavaliação. O relatório funciona sem o job ligado em produção (CA12 da 010 pendente); nesse caso os itens sem cache saem "Sem dados".
- #24 (alertas) mexe na mesma tela: implementar em sequência.

## 8. Como validar

**Automático (CI):** testes unitários de E1/E2 e de `lib/watchlist-report.ts`; testes de integração do endpoint (autenticação, isolamento entre usuários, filtro, nenhuma chamada externa); e2e da página de relatório; builds e lint; `npm run check:secrets`.

**Manual (registrar na issue #86, com dados de teste):**

1. Com itens de IP, domínio, hash e email na watchlist, alguns com cache válido, um com cache vencido e um sem resultado, gerar o relatório com "Todos" e só com "Hash".
2. Conferir no cabeçalho o e-mail, a data e hora, os filtros, os totais e a contagem de email fora do relatório.
3. Salvar em PDF pelo Chrome (D1 = A) ou baixar o PDF (D1 = B) e conferir o CA10.
4. Conferir nos painéis do VirusTotal e do AbuseIPDB que gerar o relatório não consumiu cota.
