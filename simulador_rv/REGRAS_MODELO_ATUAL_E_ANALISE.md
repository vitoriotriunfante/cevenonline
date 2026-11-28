# Regras Canônicas do Modelo Atual de RV, Análise Crítica e Integração

> **Fontes consolidadas:**
> - [Texto do analista e infográficos oficiais](referencias/texto_analista_rv.md)
> - [Documento de passagem — Força de Vendas Triunfante (26/11/2026)](referencias/documento_passagem_forca_de_vendas.md)
> - [Protótipo Vender v19 (06/11/2026)](referencias/prototipo_vender_v19.html)

---

## 1. Especificação Canônica do Modelo Atual

### 1.1 Elegibilidade e Estrutura
- **Vendedor CLT (`TIPOVEND = 'E'`):** recebe **RV pelos indicadores** + **comissão** sobre faturamento líquido (sem bonificação).
- **Representante PJ (`TIPOVEND = 'R'`):** recebe **somente comissão do cadastro**, sem RV (exceções pontuais de indústria em algumas filiais). Contudo, **seus resultados compõem a equipe do supervisor**.
- **Interno / Televendas (`TIPOVEND = 'I'`):** em regra **não tem RV**, salvo exceção combinada.
- **Canal do Vendedor:** `Varejo` ou `AS (MC/KA)` conforme área de atuação no WinThor.
- **Canal do Supervisor:** o canal da **maioria da equipe**.
- **Fechamento oficial:** somente pelo **faturado líquido** (`notas do mês - devoluções`), excluindo **bonificação**, **cortes** (`PCCORTEI`) e **faltas** (`PCFALTA`). A visão `faturado + a faturar` serve para acompanhamento e simulação no app (única exceção: **Faseamento AS**, que desde novembro/2026 considera faturado + a faturar tirados até o dia do corte).
- **Arredondamento oficial:** **Positivação** e **Mix** (meta e realizado) são **arredondados para número inteiro antes do cálculo do %**, com `0,5` subindo (ex.: `23,7` vs `23,6` vira `24 / 24 = 100%`).

---

### 1.2 Vendedor Varejo (Base `R$ 2.500` · Máximo `R$ 3.500` sem aceleradores)

| Indicador | Peso | Valor Base | < 85% | 85%–89,9% (30%) | 90%–99,9% (60%) | 100%–109,9% (130%) | ≥ 110% (150%) | Trava / Regra Oficial |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| **Faturamento** | 40% | R$ 1.000 | R$ 0 | R$ 300 | R$ 600 | R$ 1.300 | R$ 1.500 | **Gatilho geral de 85%** |
| **Positivação** | 30% | R$ 750 | R$ 0 | R$ 225 | R$ 450 | R$ 975 | R$ 1.125 | **Independente** do faturamento |
| **Recorrência** (80% GEROT) | 20% | R$ 500 | R$ 0 | R$ 150 | R$ 300 | **R$ 500** *(teto 100%)* | **R$ 500** *(teto 100%)* | Presa ao menor % entre própria e Fat.; zera se Fat < 85%; sem meta = batida |
| **Mix** | 10% | R$ 250 | R$ 0 | R$ 75 | R$ 150 | R$ 325 | R$ 375 | Preso ao menor % entre próprio e Fat.; zera se Fat < 85% |
| **Total (mesma faixa)** | **100%** | **R$ 2.500** | **R$ 0** | **R$ 750** | **R$ 1.500** | **R$ 3.100** | **R$ 3.500** | — |

**Conferência pelo exemplo oficial:** Fat 100% (`R$ 1.300`) + Pos 95% (`R$ 450`) + Rec 100% (`R$ 500`) + Mix 88% (`R$ 75`) = **`R$ 2.325`**.

---

### 1.3 Supervisor Varejo (Base `R$ 5.000` · Teto `R$ 5.000`)

Apurado pelo **resultado consolidado da equipe inteira (incluindo PJs)**:
- **Faturamento:** soma da equipe.
- **Positivação:** clientes distintos (cliente repetido conta 1 vez).
- **Mix:** clientes e itens distintos (cada cliente e cada item contam 1 vez).
- **Recorrência:** pasta da equipe no GEROT (meta = 80%).

| Indicador | Peso | Valor Base | < 85% | 85%–89,9% (30%) | 90%–99,9% (60%) | ≥ 100% (100% teto) | Trava / Regra Oficial |
|---|---:|---:|---:|---:|---:|---:|---|
| **Faturamento equipe** | 40% | R$ 2.000 | R$ 0 | R$ 600 | R$ 1.200 | R$ 2.000 | **Gatilho de 85%** |
| **Positivação equipe** | 30% | R$ 1.500 | R$ 0 | R$ 450 | R$ 900 | R$ 1.500 | **Independente** do faturamento |
| **Recorrência equipe** | 20% | R$ 1.000 | R$ 0 | R$ 300 | R$ 600 | R$ 1.000 | Zera se Fat < 85%; batido o gatilho, paga pela **própria faixa** |
| **Mix equipe** | 10% | R$ 500 | R$ 0 | R$ 150 | R$ 300 | R$ 500 | Zera se Fat < 85%; batido o gatilho, paga pela **própria faixa** |
| **Total (mesma faixa)** | **100%** | **R$ 5.000** | **R$ 0** | **R$ 1.500** | **R$ 3.000** | **R$ 5.000** | Sem pagamento acima de 100% |

**Conferência pelo exemplo oficial:** Fat 92% (`R$ 1.200`) + Pos 100% (`R$ 1.500`) + Rec 87% (`R$ 300`) + Mix 105% (`R$ 500`) = **`R$ 3.500`**.

---

### 1.4 Vendedor AS — MC/KA (`2,00%` sobre Faturamento Realizado)

| Indicador | % Nominal s/ Fat. | < 90% | 90%–99,9% (50%) | 100%–109,9% (100%) | ≥ 110% | Trava / Regra Oficial |
|---|---:|---:|---:|---:|---:|---|
| **Faturamento** | 0,70% | 0% | 50% (0,35%) | 100% (0,70%) | **130% (0,91%)** | **Gatilho geral de 90%** |
| **Ticket Médio** | 0,40% | 0% | 50% (0,20%) | 100% (0,40%) | 100% (teto) | Travado pelo degrau do Faturamento |
| **Mix** | 0,40% | 0% | 50% (0,20%) | 100% (0,40%) | 100% (teto) | Travado pelo degrau do Faturamento |
| **Faseamento** | 0,50% | — | — | 100% se ≥ 60% até corte | 100% | Tudo ou nada; zera se Fat final < 90% |

*Corte do Faseamento:* dia 20 (ou próximo dia útil se fim de semana/feriado; ex.: 23 em nov/2026). Conta pedidos tirados até o corte, já faturados ou ainda a faturar.

---

### 1.5 Supervisor AS (Base `R$ 7.000` · Teto `R$ 7.805`)

| Indicador | Base | < 90% | 90%–94,9% (50%) | 95%–99,9% (70%) | 100%–109,9% (100%) | ≥ 110% |
|---|---:|---:|---:|---:|---:|---:|
| **Faturamento equipe** | R$ 2.450 | R$ 0 | R$ 1.225 | R$ 1.715 | R$ 2.450 | **R$ 3.255** |
| **Média por cliente (TM)** | R$ 1.400 | R$ 0 | R$ 700 | R$ 980 | R$ 1.400 | R$ 1.400 |
| **Faseamento** | R$ 1.750 | R$ 0 | R$ 875? *(ou tudo/nada no motor)* | — | R$ 1.750 | R$ 1.750 |
| **Mix equipe** | R$ 1.400 | R$ 0 | R$ 700 | R$ 980 | R$ 1.400 | R$ 1.400 |

*(Nota: em `prototipo_vender_v19.html` linha 1258, `parcelaSup` para AS aplica `f(p)` [50%/70%/100%] sobre `fase` também caso `real.fase / meta.fase` fique entre 90% e 99,9%, e exige `fp >= 0.9` no faturamento da equipe — se formos simular o canal AS com precisão, confirmar com a Administração de Vendas se `fase` do supervisor AS é tudo/nada ou escalonada.)*

---

### 1.6 Aceleradores (Prêmios de Indústria)
- Prêmios fixos em R$ por fornecedor/marca (positivar X clientes ou bater meta de faturamento).
- Regra geral: **bateu, levou**, condicionado a **Faturamento do vendedor ≥ 90%**.

---

## 2. Divergência Encontrada em `prototipo_vender_v19.html` vs. Regra Oficial

Ao auditar o código do protótipo ([prototipo_vender_v19.html](referencias/prototipo_vender_v19.html), datado de `06/11/2026`), encontramos **uma divergência crítica** na regra do **Vendedor Varejo** em relação ao texto do analista, ao infográfico oficial e ao próprio documento de passagem (26/11/2026):

- **Em `prototipo_vender_v19.html` — linhas `445–448` (`calcRVcom`):**
  ```javascript
  // Varejo: abaixo de 85% do faturamento nada paga; positivação, recorrência e mix usam o menor % entre o indicador e o faturamento
  det.fat = PESO.fat * faixa(fp); ef.fat = fp;
  ['pos','rec','mix'].forEach(k => { const own = real[k] / META[k]; ef[k] = Math.min(own, fp);
    let m = faixa(ef[k]); if (k === 'rec') m = Math.min(m, 1); det[k] = PESO[k] * m; });
  ```
- **E na linha `1067` (`telaKpi` → `comoFunc.pos`):**
  ```javascript
  pos: 'Clientes diferentes que compraram no mês. Usa o menor % entre a positivação e o faturamento.',
  ```
- **O que diz a regra oficial (Texto do Analista §4, Infográfico Oficial Vendedor Varejo, Documento de Passagem §8 e até a função `parcelaSup` linha `1260-1263` do próprio HTML):**
  - **Positivação é independente do faturamento:** paga pelo **próprio %**, mesmo que o faturamento fique abaixo de 85% (ou limite o resto).
  - Apenas **Recorrência** e **Mix** (no Vendedor Varejo) ficam presos ao menor % entre o próprio indicador e o Faturamento, e zeram abaixo de 85% de Faturamento.

> **Ação obrigatória no Simulador:** o motor de **"Como está hoje"** do `simulador_rv/` implementará rigorosamente a **regra oficial** (Positivação independente), e não o bug/versão antiga de `calcRVcom` do protótipo de 06/11.

---

## 3. Diagnóstico Estrutural: 6 Distorções do Modelo Atual (Varejo)

Antes de simular com os dados reais do D1, já ficam evidentes 6 pontos estruturais que o novo modelo precisa atacar:

1. **Degrau extremo em 99,9% → 100% no Vendedor (efeito penhasco):**
   Não existe pagamento de `100%` para Faturamento, Positivação e Mix — a régua salta de **60%** direto para **130%**. Um vendedor em `99,9%` nos 4 indicadores ganha **R$ 1.500**; em `100,0%` salta para **R$ 3.100** (**+R$ 1.600 por 0,1 p.p.**). Isso estimula esticar/empurrar pedido no fechamento (gerando devoluções no mês seguinte) e desmobiliza quem percebe no dia 22 que não chegará a 100%.
2. **Desalinhamento de teto entre Vendedor e Supervisor Varejo:**
   O Vendedor acelera até **150%** em ≥ 110%, mas o Supervisor Varejo **trava em 100% (R$ 5.000)** sem nenhum bônus por superação. Além disso, o supervisor também tem um salto brusco de R$ 3.000 (99,9%) para R$ 5.000 (100%).
3. **Assimetria nas travas de Mix e Recorrência:**
   No Vendedor, Recorrência e Mix pagam pelo menor % entre o indicador e o Faturamento; no Supervisor, basta a equipe bater 85% de Faturamento para Recorrência e Mix pagarem pela própria faixa até 100%.
4. **Positivação completamente solta do faturamento (risco de "positivação oca"):**
   Um vendedor que entregue apenas 40%–60% da meta de faturamento pode focar em pedidos mínimos e faturar até **R$ 1.125** só na Positivação (e o supervisor, até **R$ 1.500**).
5. **RV fixa em R$ desconectada de porte de rota e de Margem de Contribuição:**
   Rotas com meta de R$ 80 mil e rotas com meta de R$ 350 mil disputam o mesmo teto de R$ 3.500 (ao contrário do AS, que é % do faturamento). Pior: o modelo atual não olha **Margem de Contribuição**, **Desconto Flex/Comercial** ou **Bonificação** — vender com margem negativa ou estourando desconto comercial paga exatamente a mesma RV de vender com margem saudável.
6. **Arredondamento para inteiro antes do cálculo do % no Mix:**
   Como o Mix médio gira entre 3 e 7 itens por cliente, arredondar para inteiro antes de dividir desloca o atingimento em 15–25 p.p. (ex.: meta `4,4` e realizado `3,5`, que seria `79,5%`, vira `4 / 4 = 100%` e pula direto de `0%` para `130%`).

---

## 4. Pontos de Integração com o App Real (`Minha RV` + `Vender`)

Extraído de [documento_passagem_forca_de_vendas.md](referencias/documento_passagem_forca_de_vendas.md) para garantir que o novo modelo nasça compatível com o produto em produção:

1. **Arquitetura única de cálculo (`PRODUTO_REMUNERACAO_VARIAVEL`):**
   - O app real já usa um motor compartilhado (`/minha-rv/motor.js` — `calcIndicadorRV`) entre a tela de apuração e o app do vendedor.
   - Qualquer novo modelo desenhado aqui precisa ser expressável como função determinística pura sobre dados disponíveis no WinThor / `BANCO_ADM_VENDAS` / GEROT para rodar tanto no fechamento quanto na simulação ao vivo na tela **Revisão** do Vender.
2. **Simulação pedido a pedido no Vender:**
   - Na Revisão do pedido, o vendedor vê o impacto do novo pedido na RV (`faturado + a faturar`, sem bonificação) e quanto falta para o próximo degrau. Se o novo modelo usar **curva contínua** ou **faixas mais suaves**, a barra inferior ("RV +R$ X") reage de forma muito mais imediata e motivadora do que nos degraus largos atuais.
3. **Controle de Desconto Flex e Bonificação:**
   - O Vender controla o consumo de saldo flex (`PCUSUARI.VLCORRENTE`) para desconto manual + bonificação (limite atual de 10% da venda). Isso abre caminho para que o novo modelo de RV considere **rentabilidade / margem / uso disciplinado de flex** usando dados que o WinThor e o GEROT (`gerot_dre_mes`) já medem.
4. **Pendências de TI para o Vender (seção 10 do documento de passagem):**
   - Ainda aguardando chegada ao `BANCO_ADM_VENDAS`: `PCTABPR`, `PCPREST`, `PCEMBALAGEM`, `PCPRACA`, `PCPEDI` completa, `PCLOGRCA`, `PCCOMBOCLI`/`PCGRUPOCOMBOCLIC/I`. (Não bloqueiam as simulações de RV no `ceven_noc_d1`, que já tem as vendas, metas, DRE e recorrência no GEROT.)
