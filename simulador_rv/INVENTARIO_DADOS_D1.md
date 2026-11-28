# Inventário de Dados — D1 Produção (`ceven_noc_d1`) e Fontes Locais

> **Auditoria realizada em:** 27/11/2026 (leitura direta via API D1 `SELECT`, zero alterações)
> **Banco principal:** Cloudflare D1 `ceven_noc_d1` (`6112e60c-3546-41dd-aae1-ef44958596b7`)
> **Posição GEROT medida:** `Atual · 27/11/2026 · atualizado 27/11/26 12:39` (carga gravada às `2026-11-27T17:48:53Z`)
> **Base local complementar:** `analises/pedidos_historico_ceven.db` (snapshot histórico até 06/11/2026, incluindo extração `/rv/api` de Setembro/2026)

---

## 1. Resumo Executivo: O que já temos pronto para simular

Para montar o simulador **"Como está hoje vs. Novo modelo"**, o D1 de produção já reúne praticamente toda a massa real de vendas, metas financeiras, positivação, recorrência de novembro, margem de contribuição, comissões reais pagas (novembro), descontos, bonificações e produtividade de campo:

- **Faturamento, Devolução, Meta R$, Positivação, Meta Positivação, Mix Realizado, Ticket Médio Realizado:** disponíveis de **Ago/2026 a Nov/2026** (além de Nov/2025) nas 11 filiais (`ABC, API, MCD, TBE, TBL, TCA, TCG, TCV, TPA, TPH, TSJ`).
- **Comissão real, Margem de Contribuição (MC), Bonificação (custo) e Descontos detalhados (Política, Campanha, Comercial, Acima da Tabela):** disponíveis em **Nov/2026** na tabela `gerot_dre_mes` para **545 vendedores**, **115 supervisores**, **64 fornecedores** e **11 filiais**.
- **Recorrência (Lista GEROT):** disponível em **Nov/2026** na tabela `gerot_recorrencia_pasta` (**583 vendedores**, **95 supervisores**, **11 filiais**).
- **Faseamento (corte dia 20 / próximo dia útil):** calculável a partir dos pedidos com data em `gerot_pedido` (Ago–Nov) + carteira aberta em `gerot_carteira`.
- **Hierarquia oficial (Vendedor → Supervisor → Gerente → Canal):** disponível em `config_equipe_soberana` (**613 vendedores**) e `canal_ceven` (**662 códigos**).

As **4 lacunas objetivas** que não constam no D1 (descritas na Seção 4) não devem ser inventadas (`CLAUDE.md`): precisam de confirmação ou parametrização junto com você.

---

## 2. Matriz de Disponibilidade por Indicador / Variável de Cálculo

| Indicador / Variável | Tabela(s) no D1 (`ceven_noc_d1`) | Meses Disponíveis | Cobertura Medida | Status | Observações Técnicas / Armadilhas |
|---|---|---|---|---|---|
| **Faturado líquido, bruto, devolução, meta R$** | `gerot_vendedor_mes`, `gerot_supervisor_mes`, `gerot_filial_mes` | `2025-11`, `2026-08`, `2026-09`, `2026-10`, `2026-11` (parcial até 27/11) | `2026-08`: 568 RCAs (456 c/ meta, Fat R$ 66,49M / Meta R$ 82,97M)<br>`2026-09`: 589 RCAs (451 c/ meta, Fat R$ 76,92M / Meta R$ 76,87M)<br>`2026-10`: 622 RCAs (447 c/ meta, Fat R$ 80,48M / Meta R$ 80,04M)<br>`2026-11`: 681 RCAs (470 c/ meta, Fat parc. R$ 49,30M / Meta R$ 80,67M) | **Pronto** | 1) Em `2026-08/09/10`, as colunas numéricas promovidas (`meta`, `fat_liq`, `meta_pos`, `mc_rs`) estão `NULL` — ler sempre `COALESCE(col, json_extract(dados, '$."..."'))`.<br>2) Filtrar `rca NOT LIKE '%|%'` (em Ago–Out existem ~357–360 linhas sintéticas com `|`). |
| **Carteira pendente (a faturar)** | `gerot_carteira` (vivo hoje) + `dados` em `gerot_vendedor_mes` | Vivo (`8.417` pedidos em aberto em 27/11) + snapshot `dados` | Montado: 4.185 (R$ 8,07M); Liberado: 3.493 (R$ 5,13M); Bloq. Fin.: 347 (R$ 910,9k); Bloq. Com.: 292 (R$ 525,3k); Pendente: 100 (R$ 583,7k) | **Pronto** | Usado para simular visão "faturado + a faturar" (no fechamento oficial conta só faturado líquido, exceto faseamento). |
| **Positivação realizada & Meta de positivação** | `gerot_vendedor_mes`, `gerot_supervisor_mes`, `gerot_cliente_mes` | `2026-08` a `2026-11` (`gerot_cliente_mes` tem ~72k–75k linhas/mês) | RCAs c/ `Meta de positivação`: `2026-08`: 460 · `2026-09`: 452 · `2026-10`: 448 · `2026-11`: 470 | **Pronto** | **Regra do Supervisor (`DICIONARIO_KPIS.md` §3.9 / §3.27):** positivação **não soma** vendedores. Para equipe da Gestão de Equipe, deduplicar CNPJ com faturado líquido somado `> 0` em `gerot_cliente_mes` (Regra 4). Nunca usar `"Meta clientes"` como meta de positivação. |
| **Recorrência (Varejo — meta 80% GEROT)** | `gerot_recorrencia_pasta` | Apenas `2026-11` | `filial`: 11 · `supervisor`: 95 · `vendedor`: 583 | **Parcial (só Nov/26)** | Traz `objetivo`, `meta` (80%), `positivados`, `faturado`, `pdvs_afat`, `vlr_afat`, `pdvs_vend`. **Atenção (`DICIONARIO_KPIS.md` §3.18):** vendedor com 2 pastas no mês usa só a pasta do `sup` atual; não somar pastas nem vendedores para o supervisor. |
| **Mix realizado (`SKU / Cliente (mix)`)** | `gerot_vendedor_mes`, `gerot_supervisor_mes` | `2025-11` e `2026-08` a `2026-11` | `2026-08`: 477 · `2026-09`: 472 · `2026-10`: 469 · `2026-11`: 478 RCAs | **Pronto (Realizado)** | No modelo atual da RV, arredondar para inteiro (`0,5` sobe) antes de calcular o `%`. Para equipe deduplicada, calcular a partir de itens/clientes se necessário, ou usar `gerot_supervisor_mes`. |
| **Meta de Mix** | **Não existe no D1** (`analises/pedidos_historico_ceven.db` tem `metas_ticket_medio_mix` de Set/2026) | Set/2026 (SQLite local, por fornecedor) | `2.506` linhas, `460` RCAs (`meses: 3`), extraídas de `/rv/api/metas-tmmix` | **LACUNA NO D1** | GEROT não exporta a meta oficial de Mix do vendedor/supervisor. Precisamos definir regra de cálculo ou obter tabela/meta da Administração de Vendas. |
| **Ticket Médio (AS)** | `gerot_vendedor_mes` (`Fat por Cliente (R$)`) e `Meta (R$) / Meta de positivação` | `2026-08` a `2026-11` | Mesma cobertura de Faturado e Positivação | **Pronto** | Realizado = `Faturado líquido / Positivação`; Meta = `Meta R$ / Meta positivação`. |
| **Faseamento (AS — 60% até corte dia 20)** | `gerot_pedido` + `gerot_carteira` | `2026-08` (`49.827`), `2026-09` (`52.825`), `2026-10` (`57.322`), `2026-11` (`81.322` pedidos) | Pedidos datados de dia `01` a `31` em todas as filiais | **Calculável (proxy forte)** | Permite medir o acumulado até o dia útil de corte (ex.: 20/10, 23/11). Em meses fechados (Ago–Out), `gerot_pedido` não guarda o que estava "a faturar e foi cancelado depois", só pedidos efetivos; em Nov conta com `gerot_carteira`. |
| **Comissão real, MC (R$ e %), Bonificação e Descontos** | `gerot_dre_mes` (Nov/26) + `gerot_vendedor_mes` (`Margem de contribuição (R$)` Ago–Nov) | `gerot_dre_mes`: apenas `2026-11`<br>`MC` no JSON: `2026-08` a `2026-11` | `2026-11` DRE: 545 vendedores, 115 supervisores, 64 fornecedores, 11 filiais. Totais conciliados: Comissão `R$ 758.586,38`, MC `R$ 4.443.826,20`, Bonif. custo `R$ 731.395,28` | **Pronto em Nov/26** | Permite simular **modelo atrelado à Margem de Contribuição**, medir impacto real de descontos (`desc_politica`, `desc_campanha`, `desc_comercial`, `acima_tabela`) e bonificações, e somar RV + Comissão real paga. |
| **Aceleradores (indústrias)** | Realizado em `gerot_vendas` (Ago–Nov) e `gerot_cliente_forn_mes` (Nov: 140.700 linhas) | `gerot_vendas`: `2025-11` e `2026-08` a `2026-11` | `2026-08`: 6.711 · `2026-09`: 6.806 · `2026-10`: 7.043 · `2026-11`: 4.858 linhas | **Parcial (só realizado)** | Metas e prêmios em R$ por marca/filial mudam mês a mês e não estão no D1 — entram como parâmetros no simulador (ou lista fornecida pelo comercial). |
| **Hierarquia oficial & Canal (`Varejo` vs `AS`)** | `config_equipe_soberana` + `canal_ceven` | Atual (soberana 21/11+) | Gestão: `613` RCAs (`VJ: 358`, `PET VJ: 15`, `AS: 141`, `PET AS: 2`, `ESP: 4`, `SUP: 38`, `GER: 8`, vazio: `47`; `505` com `mostra=true`).<br>`canal_ceven`: `662` (`VJ: 339`, `AS: 146`, `PET VJ: 15`, `PET AS: 3`, `ESP: 5`, `FARMA: 1`, `SUP: 27`, `GER: 9`, vazio: `117`). | **Pronto** | `clube_representante` (da migration `0017`) ainda está vazia (`0` linhas). Para canal, cruzar `config_equipe_soberana.canal` e `canal_ceven`. |
| **Vínculo CLT vs PJ vs Interno (`TIPOVEND`)** | Proxy em `gerot_dre_mes` (Nov/26) + snapshot `winthor_usuarios_vendas` (Set/26 no SQLite local) | Nov/26 (DRE) e Set/26 (SQLite local) | DRE Nov/26: `387` vendedores c/ comissão `< 1,5%` (~0,45–0,55%, padrão CLT), `75` com `>= 2,5%` (padrão PJ), `5` entre `1,5–2,5%`, `1` em `0%`, `77` sem receita.<br>Set/26 (`winthor_usuarios_vendas`): `559` CLT (`E`), `72` PJ (`R`), `25` Interno (`I`). | **Parcial (proxy forte)** | Apenas CLT recebe RV (e supervisor recebe pelo resultado da equipe inteira, somando PJs). Precisamos confirmar eventuais exceções e custo fixo CLT/Supervisor se quisermos calcular custo total de folha / OTE. |
| **Produtividade de Campo & Execução** | `gerot_campo_mes`, `clube_venda_dia`, `clube_pedido`, `clube_checkin`, `clube_justificativa`, `clube_roteiro` | `gerot_campo_mes`: `2026-11` (`643` linhas)<br>`clube_venda_dia`: `12/11–27/11` (`9.053`)<br>`clube_pedido`: `17/11–27/11` (`23.018`)<br>`clube_checkin`: `12/11–27/11` (`77.350`)<br>`clube_justificativa`: `21/09–27/11` (`35.273`)<br>`clube_roteiro`: `18/11–27/11` (`36.792`) | 11 filiais | **Pronto (Nov/26)** | Permite simular indicadores qualitativos/execução no novo modelo (eficiência de rota, cobertura PDV, pedidos no roteiro, venda sem visita, tempo de rota). |

---

## 3. Outras Tabelas GEROT já Populares no D1 (Nov/2026) Úteis para Desenho do Novo Modelo

Se o novo modelo quiser premiar qualidade de carteira, margem, expansão de mix ou combate à ruptura/devolução, já existem no D1:

- `gerot_curva_neg_margem` (`1.217` linhas) e `gerot_histograma_margem` (`192` linhas): distribuição de vendas por faixa de margem e pedidos com margem negativa/perdida.
- `gerot_rfv_resumo` (`3.921` linhas) e `gerot_rfv_clientes` (`50.927` linhas): segmentação RFV (Recência, Frequência, Valor) da carteira por vendedor.
- `gerot_pmi_mes` (`1.442` linhas): Potencial de Mercado Interno (reativar, recuperar, aumentar mix, desenvolver share, abrir novos).
- `gerot_cadastro_clientes` (`339` linhas): clientes cadastrados, primeira compra, bloqueados, excluídos e saldo líquido de carteira.
- `gerot_devolucao_motivo_vend` (`1.178` linhas): devoluções por motivo × vendedor.
- `gerot_jbp_sku` (`7.364` linhas) e `gerot_desvio_mes` (`820` linhas): performance de SKUs JBP e desvios de meta.
- `gerot_dim_agregado` (`6.114` linhas): recortes de `canal_macro` (`Rota`, `AS`, `Sem classificação`), `depto`, `secao`, `cidade`, `rede` e `nf_devolucao`.

---

## 4. As 4 Lacunas Objetivas (o que NÃO existe no D1 hoje)

Seguindo a premissa do projeto (*proibido inventar dados*), estas são exatamente as 4 informações que **não** estão completas no D1 atual:

1. **Meta oficial de Mix por vendedor/supervisor (Varejo e AS):**
   O realizado (`SKU / Cliente (mix)`) está no D1 para Ago–Nov/2026, mas a **meta de Mix** não vem no cubo do GEROT. No repositório existe apenas o histórico de Set/2026 por fornecedor em `analises/pedidos_historico_ceven.db` (`metas_ticket_medio_mix`, originada de `/rv/api/metas-tmmix`).
   - *Como resolver na simulação:* ou você nos envia a regra/tabela de meta de Mix (ex.: média dos últimos 3 meses + acréscimo, ou planilha da Administração de Vendas), ou simulamos a parcela de Mix separada / parametrizada por cenário.
2. **Recorrência em meses fechados anteriores (Ago–Out/2026):**
   A tabela `gerot_recorrencia_pasta` só tem dados de **Novembro/2026** (`2026-11`). Não há histórico de Ago–Out no D1 para simular o modelo atual integralmente em meses fechados anteriores sem o dado daquela lista.
   - *Como resolver na simulação:* usar **Novembro/2026** como base completa (que além de Recorrência também tem `gerot_dre_mes` com comissões e MC + `gerot_campo_mes`), ou coletar Ago–Out se o GEROT ainda mantiver as pastas fechadas.
3. **Tabela de Aceleradores do mês (metas e prêmios por indústria/filial):**
   Como mudam por filial e mês, só o realizado por indústria existe no D1 (`gerot_vendas`). Para incluir aceleradores no cálculo financeiro, entram como parâmetros configuráveis ou tabela informada.
4. **Confirmação oficial de `TIPOVEND` (CLT × PJ × Interno) e Salário Fixo / Encargos:**
   Temos o `tipovend` de Set/2026 no SQLite local (`559 E`, `72 R`, `25 I`) e a alíquota real de comissão na `gerot_dre_mes` de Nov/2026 (que separa claramente os ~387 CLTs de ~0,45%–0,55% dos ~75 PJs de ≥ 2,5%). Se formos calcular **custo total de folha (Fixo + Comissão + RV + Encargos)** vs. **% sobre Faturamento / % sobre Margem**, precisaremos do salário fixo base (vendedor CLT e supervisor) e da lista de eventuais exceções de RV.
