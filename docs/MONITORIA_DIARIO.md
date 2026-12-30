# MONITOR.IA — Diário do Analista

Meta única até 18/12/2026: conversão de visita em pedido **35% → 50%** (Brasil, só varejo). Conversão = `visitou=1 AND converteu=1` sobre `visitou=1` em `fato_visita` (mesma definição de `/api/monitoria-funil`). Relatório novo sempre no topo. Fonte: D1 produção (`fato_visita`, `monitoria_eventos`, `monitoria_envios`, `jogo_envios`, `plano_acao_dia`, `planos_cobranca`, `bot_msgs`, `monitoria_experimento`), leitura via `wrangler d1 execute --remote` e `/api/monitoria-funil`. Sem dado = "sem dado"; nunca número inventado.

---

## 📅 30/12/2026 (leitura ~19:18–19:30 SP; recesso sem rota regular; último dia útil fechado da meta: 18/12)

**Meta encerrada em 18/12: não atingida.** 14–18/12: 5.249/16.506 = **31,8%** (só check-in do próprio dia: 5.228/16.209 = 32,3%). Meta: 50%.

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — JOTA citou rota no recesso:** 4 das 8 respostas de hoje, 2 destinatários (`bot_msgs`): 3 com "Zerados hoje (varejo com rota)" (33633, 33637, 33648) e 1, para vendedor, com "Na rota e sem visita (20)" + "Hoje à tarde: visitar ou ligar" (33639).
- 🔴 **`fato_visita` de 30/12 (parcial, gravado 18:34):** 155 "visitas", **155 com check-in de data antiga** (11/11 a 19/12), 137 têm linha no dia original, 104 repetem o mesmo check-in, 52 são cópia exata (check-in, check-out e conversão). 5.097 clientes como planejados.
- Pelo mesmo critério, 28/12 tem 85 check-ins repetidos e 36 cópias exatas; o "85 cópias" do relatório de 29/12 corresponde a check-in repetido.
- ✅ Avisos, jogo e cobrança do plano em 30/12: **0 enviados, 0 barrados** (`monitoria_envios`, `jogo_envios`, `planos_cobranca`). Esperado no recesso. Sem escalação nova (2 planos, última 22/12).
- 🔴 Seguem: TPA sem linha em `plano_acao_dia` desde 07/12 (as outras 10 filiais têm a de 30/12); 19 linhas em `ENVIANDO` (26/11–09/12); `monitoria_eventos` parado desde 10/12.
- Menor: a resposta 33646 ("venda da equipe TPA") saiu com o horário vazio: "_CEVEN · _".
- Pedidos CEVEN (`ceven_api_pedidos`): 29/12 = 46 (37 clientes); 30/12 parcial = 37 (36 clientes).

### 2) Resultado
- **Recesso, fora da meta:** em `fato_visita` 30/12 há 36 linhas convertidas e nenhuma com visita e conversão juntas. Não serve como conversão.
- **Último dia útil (18/12: 648/2.607 = 24,9%; remedido):** TSJ 40,1% (292), TCG 32,8% (131), ABC 29,2% (267), TBL 28,4% (229), TCV 26,3% (224), API 22,9% (279), TPH 21,5% (479), TBE 20,3% (138), TCA 19,5% (87), TPA 16,2% (303), MCD 14,0% (178).
- **Supervisor (18/12, ≥15 vis.; remedido):** topo KLEBERSON (TBL) 53,3% (45), ANA CRISTINA (TSJ) 44,7% (114), DELINLSON (TCG) 42,4% (33), TIAGO CORREA (TCG) 41,3% (46), VICTOR HUGO (TSJ) 41,0% (134). Fundo: JEFFERSON (TPH) 5,9% (17), TIAGO MARTINES (MCD) 6,7% (45), VINICIUS (MCD) 7,5% (40), LEANDRO (TPA) 7,5% (53), EDERSON (TPH) 8,6% (35).
- **Controle × tratamento (remedido, `monitoria_experimento` dez26):** 18/11–01/12 T 34,0% (14.668) × C 32,6% (14.949); 02–18/12 T 35,9% (20.224) × C 33,1% (19.390); **DiD +1,5 p.p.**, p = 0,45 (de 21/12). **Efeito do aviso não comprovado.** 28–30/12: T 1/151, C 1/191 (check-ins antigos; não usar).

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão | DiD remedido | +1,5 p.p.; p = 0,45 | **sem dado** (suficiente) |
| H2, H3, H7 | não reavaliadas | sem dado | **sem dado** |
| H4 volume alto + baixa conversão | sem dia novo | 14,0% em 14–18/12 | **confirmada** (mantida) |
| H5 TPA abaixo do Brasil | sem dia novo | 19,9% × 31,8% | **confirmada** (mantida) |
| H6 gap de TPA = 2 supervisores | sem dia novo | 11,9% × 28,2% | **confirmada** (mantida) |
| H8 sem TPA o tratamento ganha mais | sem dia novo | +0,2 | **refutada** (mantida) |
| H9 dia sem aviso derruba o tratamento | sem dia novo | +4,5 p.p. (17/12) | **refutada** (mantida) |
| H10 efeito só com aviso saindo | sem dia novo | p = 0,30 × 0,98 | **sem dado** (suficiente) |
| H11 MCD/TPH caem por poucos supervisores | sem dia novo | 6 supervisores de TPH ≤ 16,3% | **refutada** (mantida) |
| H12 efeito só com supervisor ENVIADO | 0 aviso hoje | sem dado | **sem dado** |
| H13 3 supervisores de TPH | sem dia novo | 19,2% em 14–18/12 | **confirmada em parte** (mantida) |
| H14 JULIO CESAR persistente | sem dia novo | 23,3% em 18/12 | **refutada** (mantida) |
| H15 queda geral | sem dia novo | 39,4% (14/12) → 24,9% (18/12) | **confirmada** (causa sem dado) |
| H16 fechamento tardio infla a queda | 18/12 igual | 648/2.607 | **refutada** (mantida) |
| H17 cota barra quem renderia mais | 0 jogo hoje | +13,5 p.p. de 1 dia | **sem dado** novo |
| H18 check-in antigo vira visita do dia | 30/12 | 155/155 antigos; 104 repetidos | **confirmada** |
| H19 jogo aumenta conversão no dia | só a partir de 05/01 | sem dado | **sem dado** |
| H20 bloqueio de dia sem rota não cobre todos os envios | saídas de hoje | 4 de 8 respostas | **confirmada** |
| H21 cópia de check-in derruba a conversão em dia útil | sem dia novo | 14–18/12: 32,3% × 31,8% | **confirmada** (mantida) |
| H22 "Amanhã: visitar" ignora o calendário fora do recesso | só a partir de 05/01 | sem dado | **sem dado** |
| H23 `planejada` zerada em dias úteis | sem dia útil novo | 0 em 09, 15 e 16/12 | **confirmada** (mantida; causa sem dado) |
| H24 parado há 91+ dias converte menos | sem dia novo | 6,4% (91+) × 42,4% (15–30) | **confirmada como associação** |
| H25 visita curta converte menos | ver H27 | <5 min 27,6% das visitas | **confirmada como associação** |
| H26 fora do planejado converte mais | sem dia novo | 48,0% × 34,6% | **confirmada como associação** |
| H27 visita curta, mesmo vendedor | sem dia novo (de 29/12) | 17,7% × 47,4% | **confirmada** (causa não provada) |
| H28 visita tarde converte menos | **novo corte: mesmo vendedor**, 18/11–18/12, antes das 12h × a partir das 15h (20+ de cada) | 248 vendedores; manhã melhor em 217; **39,4% × 25,5%** | **confirmada**: não é só quem é o vendedor; tipo de cliente, sem dado |

Novas (18/11–18/12, só check-in do próprio dia):
- **H29 — dia com muitas visitas converte menos.** Teste: mesmo vendedor, dias com <16 × 16+ visitas (5+ dias de cada; média ponderada). Número: 106 vendedores; em 64 o dia leve converte mais; **34,0% × 31,9%**. No Brasil, por faixa: <10 visitas 32,2%, 10–15 34,5%, 16–21 33,6%, 22+ 31,3%; pedidos (clientes convertidos) por vendedor/dia sobem de 1,7 para 7,5. Veredito: **confirmada, diferença pequena** (2,1 p.p., sem teste de significância). Não justifica cortar visitas.
- **H30 — sexta-feira converte menos.** Teste: conversão por dia da semana. Número: seg 34,4%, ter 34,3%, qua 33,1%, qui 33,5%, **sex 31,5%** (11.841 visitas, 5 sextas). Veredito: **confirmada como associação, fraca**. 18/12 (24,9%) foi sexta, mas o dia da semana não explica a queda sozinho.

### 4) Ajustes recomendados (só recomendação; nada de envio, regra ou cota foi mudado)
- **Agora (recesso):** `tiraRota` cobrir "Zerados hoje (varejo com rota)" e "Na rota e sem visita" / "Hoje à tarde: visitar" (4 de 8 respostas hoje).
- **Antes de 05/01:** não contar em `fato_visita` check-in de outra data (155 de 155 hoje).
- **Antes de 05/01:** "Amanhã" virar "próximo dia útil" pelo `feriados.js`; ver por que `planejada` zerou em 09, 15 e 16/12.
- **Rota a partir de 05/01 (testar em grupo, contra controle):** clientes de maior chance antes das 12h (mesmo vendedor: 39,4% × 25,5% depois das 15h).
- **Aviso:** não usar "visite menos" como conteúdo (H29: só 2,1 p.p.).
- **Conferir** TPA em `plano_acao_dia`, as 19 `ENVIANDO` e o horário vazio na resposta de equipe.

---

## 📅 29/12/2026 (leitura ~19:18–19:35 SP; recesso sem rota regular; último dia útil fechado da meta: 18/12)

**Meta encerrada em 18/12: não atingida.** 14–18/12: 5.249/16.506 = **31,8%**. Meta: 50%.

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — JOTA citou rota no recesso:** 2 das 8 respostas de hoje (1 destinatário, `bot_msgs` 33600 e 33604) com "Zerados hoje (varejo com rota): 17". Em 28/12 (dia inteiro): 4 de 29 respostas, 4 destinatários.
- 🔴 **`fato_visita` de 29/12 (parcial, gravado 18:34):** 153 "visitas", **153 com check-in de data antiga** (09/11 a 19/12), 129 têm linha no dia original, 96 são cópia exata. 28/12: 132 de 132 antigas, 85 cópias. 5.171 clientes como planejados em 29/12.
- ✅ Avisos, jogo e cobrança do plano em 28 e 29/12: **0 enviados, 0 barrados** (`monitoria_envios`, `jogo_envios`, `planos_cobranca`). Esperado no recesso. Sem escalação nova (2 planos, última 22/12).
- 🔴 Seguem: TPA sem linha em `plano_acao_dia` desde 07/12 (as outras 10 filiais têm a de 29/12); 19 linhas em `ENVIANDO` (26/11–09/12); `monitoria_eventos` parado desde 10/12.
- Pedidos CEVEN (`ceven_api_pedidos`, sem cancelados): 28/12 = 109 (97 clientes); 29/12 parcial 18:40 = 39 (30 clientes).

### 2) Resultado
- **Recesso, fora da meta:** em `fato_visita` 29/12 há 29 linhas convertidas, 28 sem check-in; 28/12, 97 e 96. Conversão por visita desses dias não serve.
- **Último dia útil (18/12: 648/2.607 = 24,9%; remedido):** TSJ 40,1% (292), TCG 32,8% (131), ABC 29,2% (267), TBL 28,4% (229), TCV 26,3% (224), API 22,9% (279), TPH 21,5% (479), TBE 20,3% (138), TCA 19,5% (87), TPA 16,2% (303), MCD 14,0% (178).
- Supervisor (≥15 vis.; do relatório de 25/12, não remedido): topo KLEBERSON (TBL) 53,3%, ANA CRISTINA (TSJ) 44,7%, DELINLSON (TCG) 42,4%; fundo JEFFERSON (TPH) 5,9%, TIAGO MARTINES (MCD) 6,7%, VINICIUS (MCD) 7,5%, LEANDRO (TPA) 7,5%, EDERSON (TPH) 8,6%.
- Controle × tratamento (de 28/12, não remedido): pré 18/11–01/12 T 34,0% × C 32,6%; 02–18/12 T 35,9% × C 33,1%; **DiD +1,5 p.p.**, p = 0,45 (de 21/12). **Efeito do aviso não comprovado.** No recesso: T 1 convertida em 102 visitas e C 0 em 121 (28 e 29/12, check-ins antigos; não usar).

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão | sem dia útil novo | +1,5 p.p.; p = 0,45 | **sem dado** (suficiente) |
| H2, H3, H7 | não reavaliadas | sem dado | **sem dado** |
| H4 volume alto + baixa conversão | sem dia novo | 14,0% em 14–18/12 | **confirmada** (mantida) |
| H5 TPA abaixo do Brasil | sem dia novo | 19,9% × 31,8% | **confirmada** (mantida) |
| H6 gap de TPA = 2 supervisores | sem dia novo | 11,9% × 28,2% | **confirmada** (mantida) |
| H8 sem TPA o tratamento ganha mais | sem dia novo | +0,2 | **refutada** (mantida) |
| H9 dia sem aviso derruba o tratamento | sem dia novo | +4,5 p.p. (17/12) | **refutada** (mantida) |
| H10 efeito só com aviso saindo | sem dia novo | p = 0,30 × 0,98 | **sem dado** (suficiente) |
| H11 MCD/TPH caem por poucos supervisores | sem dia novo | 6 supervisores de TPH ≤ 16,3% | **refutada** (mantida) |
| H12 efeito só com supervisor ENVIADO | 0 aviso hoje | sem dado | **sem dado** |
| H13 3 supervisores de TPH | sem dia novo | 19,2% em 14–18/12 | **confirmada em parte** (mantida) |
| H14 JULIO CESAR persistente | sem dia novo | 23,3% em 18/12 | **refutada** (mantida) |
| H15 queda geral | sem dia novo | 39,4% (14/12) → 24,9% (18/12) | **confirmada** (causa sem dado) |
| H16 fechamento tardio infla a queda | 18/12 igual | 648/2.607 | **refutada** (mantida) |
| H17 cota barra quem renderia mais | 0 jogo hoje | +13,5 p.p. de 1 dia | **sem dado** novo |
| H18 check-in antigo vira visita do dia | 29/12 | 153/153 antigos; 96 cópias | **confirmada** |
| H19 jogo aumenta conversão no dia | só a partir de 05/01 | sem dado | **sem dado** |
| H20 bloqueio de dia sem rota não cobre todos os envios | saídas de hoje | 2 de 8 respostas | **confirmada** |
| H21 cópia de check-in derruba a conversão em dia útil | sem dia novo | 14–18/12: 32,3% × 31,8% | **confirmada** (mantida) |
| H22 "Amanhã: visitar" ignora o calendário fora do recesso | só a partir de 05/01 | sem dado | **sem dado** |
| H23 `planejada` zerada em dias úteis | sem dia útil novo | 0 em 09, 15 e 16/12 | **confirmada** (mantida; causa sem dado) |
| H24 parado há 91+ dias converte menos | sem dia novo | 6,4% (91+) × 42,4% (15–30) | **confirmada como associação** |
| H25 visita curta converte menos | ver H27 | <5 min 27,6% das visitas | **confirmada como associação** |
| H26 fora do planejado converte mais | sem dia novo | 48,0% × 34,6% | **confirmada como associação** |

Novas (07–18/12, só check-in do próprio dia):
- **H27 — a diferença da visita curta (H25) não é só "quem é o vendedor".** Teste: comparar, dentro do mesmo vendedor, visitas <5 min × ≥5 min (vendedores com 20+ de cada; média ponderada). Número: 162 vendedores; em 155 a visita longa converte mais; **17,7% (7.873 curtas) × 47,4% (12.370 longas)**. Veredito: **confirmada**. Continua sem provar causa: tirar pedido alonga a visita.
- **H28 — visita mais tarde converte menos.** Teste: conversão pela hora do check-in (como gravada). Número: 7–11h **38,6%** (19.266); 12–14h 33,0% (8.231); 15–18h **27,1%** (6.848). Veredito: **confirmada como associação**; pode ser o tipo de cliente deixado para o fim, sem dado.

### 4) Ajustes recomendados (só recomendação; nada de envio, regra ou cota foi mudado)
- **Agora (recesso):** `tiraRota` cobrir "Zerados hoje (varejo com rota)" (2 de 8 respostas hoje), além de "na rota de hoje ainda sem compra" e "Amanhã: visitar" (vistos em 28/12).
- **Antes de 05/01:** não contar em `fato_visita` check-in de outra data (122 de 2.607 em 18/12; 153 de 153 hoje).
- **Antes de 05/01:** "Amanhã" virar "próximo dia útil" pelo `feriados.js`; ver por que `planejada` zerou em 09, 15 e 16/12.
- **Rota a partir de 05/01 (testar em grupo, contra controle):** clientes de maior chance antes das 12h (38,6% × 27,1% depois das 15h).
- **A partir de 05/01:** acompanhar por vendedor a parcela de visitas <5 min antes de usar em aviso (17,7% × 47,4%, causa não provada).
- **Conferir** TPA em `plano_acao_dia` e as 19 `ENVIANDO`.

---

## 📅 28/12/2026 (leitura ~19:18–19:30 SP; recesso sem rota regular; último dia útil fechado da meta: 18/12)

**Meta encerrada em 18/12: não atingida.** 14–18/12: 5.249/16.506 = **31,8%**. Meta: 50%. (26 e 27/12: sem relatório no diário.)

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — JOTA falou de rota e "visitar amanhã" no recesso:** 4 das 28 respostas de hoje, 4 destinatários (`bot_msgs`): 2 com "na rota de hoje ainda sem compra" + "👉 *Amanhã:* visitar ou ligar" (33539 e 33548) e 2 com "Zerados hoje (varejo com rota)" (33526 e 33574). Contagem só por esses padrões. `tiraRota` não cobre `resumo.js:416`, `resumo.js:183` nem `momentos.js:250`.
- 🔴 **`fato_visita` de 28/12 (parcial, gravado 18:34):** 132 "visitas", **132 com check-in de data antiga** (16/11 a 19/12), 117 têm linha no dia original, 85 são cópia exata; 0 visita com check-in de hoje. 4.987 clientes aparecem como planejados.
- ✅ Avisos, jogo e cobrança do plano de 26 a 28/12: **0 enviados, 0 barrados** (`monitoria_envios`, `jogo_envios`, `planos_cobranca`). Esperado no recesso. Sem escalação nova (2 planos, última 22/12).
- 🔴 Seguem: TPA sem linha em `plano_acao_dia` desde 07/12 (as outras 10 filiais têm a de 28/12); 19 linhas em `ENVIANDO` (26/11–09/12); `monitoria_eventos` parado desde 10/12.
- Pedidos CEVEN (`ceven_api_pedidos`): 24/12 = 107 (103 clientes); 28/12 parcial 19:10 = **102 (92 clientes)**.

### 2) Resultado do último dia útil (18/12: 648/2.607 = 24,9%; remedido hoje, sem mudança)
- Filial: TSJ 40,1% (292), TCG 32,8% (131), ABC 29,2% (267), TBL 28,4% (229), TCV 26,3% (224), API 22,9% (279), TPH 21,5% (479), TBE 20,3% (138), TCA 19,5% (87), TPA 16,2% (303), MCD 14,0% (178).
- Supervisor (≥15 vis.; do relatório de 25/12, não remedido): topo KLEBERSON (TBL) 53,3%, ANA CRISTINA (TSJ) 44,7%, DELINLSON (TCG) 42,4%; fundo JEFFERSON (TPH) 5,9%, TIAGO MARTINES (MCD) 6,7%, VINICIUS (MCD) 7,5%, LEANDRO (TPA) 7,5%, EDERSON (TPH) 8,6%.
- Controle × tratamento (remedido; dias úteis): pré 18/11–01/12 T 34,0% (14.651) × C 32,6% (14.906); 02–18/12 T 35,9% (20.218) × C 33,1% (19.390); **DiD +1,5 p.p.** p = 0,45 (de 21/12). **Efeito do aviso não comprovado.**

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão | DiD remedido | +1,5 p.p.; p = 0,45 | **sem dado** (suficiente) |
| H2, H3, H7 | não reavaliadas | sem dado | **sem dado** |
| H4 volume alto + baixa conversão | sem dia novo | 14,0% em 14–18/12 | **confirmada** (mantida) |
| H5 TPA abaixo do Brasil | sem dia novo | 19,9% × 31,8% | **confirmada** (mantida) |
| H6 gap de TPA = 2 supervisores | sem dia novo | 11,9% × 28,2% | **confirmada** (mantida) |
| H8 sem TPA o tratamento ganha mais | sem dia novo | +0,2 | **refutada** (mantida) |
| H9 dia sem aviso derruba o tratamento | sem dia novo | +4,5 p.p. (17/12) | **refutada** (mantida) |
| H10 efeito só com aviso saindo | sem dia novo | p = 0,30 × 0,98 | **sem dado** (suficiente) |
| H11 MCD/TPH caem por poucos supervisores | sem dia novo | 6 supervisores de TPH ≤ 16,3% | **refutada** (mantida) |
| H12 efeito só com supervisor ENVIADO | 0 aviso hoje | sem dado | **sem dado** |
| H13 3 supervisores de TPH | sem dia novo | 19,2% em 14–18/12 | **confirmada em parte** (mantida) |
| H14 JULIO CESAR persistente | sem dia novo | 23,3% em 18/12 | **refutada** (mantida) |
| H15 queda geral | sem dia novo | 39,4% (14/12) → 24,9% (18/12) | **confirmada** (causa sem dado) |
| H16 fechamento tardio infla a queda | 18/12 igual | 648/2.607 | **refutada** (mantida) |
| H17 cota barra quem renderia mais | 0 jogo hoje | +13,5 p.p. de 1 dia | **sem dado** novo |
| H18 check-in antigo vira visita do dia | 28/12 | 132/132 antigos; 85 cópias | **confirmada** |
| H19 jogo aumenta conversão no dia | só a partir de 05/01 | sem dado | **sem dado** |
| H20 bloqueio de dia sem rota não cobre todos os envios | saídas de hoje | 4 de 28 respostas | **confirmada** |
| H21 cópia de check-in derruba a conversão em dia útil | sem dia novo | 14–18/12: 32,3% × 31,8% | **confirmada** (mantida) |
| H22 "Amanhã: visitar" ignora o calendário fora do recesso | só a partir de 05/01 | sem dado | **sem dado** |
| H23 `planejada` zerada em dias úteis | sem dia útil novo | 0 em 09, 15 e 16/12 | **confirmada** (mantida; causa sem dado) |
| H24 parado há 91+ dias converte menos | sem dia novo | 6,4% (91+) × 42,4% (15–30) | **confirmada como associação** |

Novas (07–18/12, só visita com check-in do próprio dia):
- **H25 — visita curta converte menos.** Teste: conversão por `dur_min`. Menos de 2 min 15,5% (4.300); 2–5 19,9% (5.218); 5–15 33,8% (12.658); 15–40 **49,8%** (8.290); 40+ 48,5% (3.426); sem duração 45,7% (549). Abaixo de 5 min: 9.518 de 34.441 (27,6%). Veredito: **confirmada como associação**; a causa pode ser a inversa (tirar pedido leva tempo).
- **H26 — visita fora do planejado converte mais.** Teste: conversão por `planejada`, sem 09, 15 e 16/12 (H23). Fora 48,0% (1.354) × planejada 34,6% (22.224). Veredito: **confirmada como associação**; pode ser seleção (ida chamada pelo cliente), causa sem dado.

### 4) Ajustes recomendados (só recomendação; nada de envio, regra ou cota foi mudado)
- **Agora (recesso):** `tiraRota` cobrir "na rota de hoje ainda sem compra", "Amanhã: visitar" e "Zerados hoje (varejo com rota)" (4 de 28 respostas hoje).
- **Antes de 05/01:** "Amanhã" virar "próximo dia útil" pelo `feriados.js`.
- **Antes de 05/01:** não contar em `fato_visita` check-in de outra data (122 de 2.607 em 18/12; 132 de 132 hoje).
- **Antes de 05/01:** ver por que `planejada` zerou em 09, 15 e 16/12.
- **A partir de 05/01:** acompanhar por vendedor a parcela de visitas abaixo de 5 min (27,6%) antes de usar em aviso (H25 não prova causa); priorizar 8–30 dias sem compra (H24).
- **Conferir** TPA em `plano_acao_dia` e as 19 `ENVIANDO`.

---

## 📅 25/12/2026 (leitura ~19:18–19:25 SP; feriado; último dia útil fechado: 18/12)

**Meta encerrada em 18/12: não atingida.** 14–18/12: 5.249/16.506 = **31,8%**. Meta: 50%.

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Sem falha nova de envio hoje. Seguem abertas:** TPA sem linha em `plano_acao_dia` desde 07/12 (as outras 10 filiais têm a de 25/12); 19 linhas em `ENVIANDO` (26/11–09/12); `monitoria_eventos` parado desde 10/12; `clube_pedido` sem dia novo desde 17/12.
- ✅ Avisos, jogo e cobrança do plano em 25/12: **0 enviados, 0 barrados** (`monitoria_envios`, `jogo_envios`, `planos_cobranca`). Esperado em feriado. Nenhuma escalação nova (2 planos em `estudo_planos`, última em 22/12).
- ✅ `bot_msgs` 25/12: 5 "pronta" e 5 recebidas, 1 destinatário; nenhuma cita visita, rota ou "Amanhã".
- 🔴 `fato_visita` de 24/12 (fechado): 240 linhas, 137 "visitas", 137 com check-in de data antiga, 115 cópias exatas. 25/12: sem linha até a leitura.
- Pedidos CEVEN (`ceven_api_pedidos`): 24/12 = 107 (103 clientes); 25/12 = 1.

### 2) Resultado do último dia útil (18/12: 648/2.607 = 24,9%; remedido hoje, sem mudança)
- Filial: TSJ 40,1% (292), TCG 32,8% (131), ABC 29,2% (267), TBL 28,4% (229), TCV 26,3% (224), API 22,9% (279), TPH 21,5% (479), TBE 20,3% (138), TCA 19,5% (87), TPA 16,2% (303), MCD 14,0% (178).
- Supervisor (≥15 vis.), topo: KLEBERSON (TBL) 53,3% (45), ANA CRISTINA (TSJ) 44,7% (114), DELINLSON (TCG) 42,4% (33). Fundo: JEFFERSON (TPH) 5,9% (17), TIAGO MARTINES (MCD) 6,7% (45), VINICIUS (MCD) 7,5% (40), LEANDRO (TPA) 7,5% (53), EDERSON (TPH) 8,6% (35).
- Controle × tratamento (remedido; dias úteis): pré 18/11–01/12 T 34,0% × C 32,6%; 02–18/12 T 35,9% × C 33,1% (**DiD +1,5 p.p.**); 18/12 T 24,7% (1.171) × C 25,5% (1.144). Significância (de 21/12): p = 0,45. **Efeito do aviso não comprovado.**

### 3) Hipóteses (sem dia útil novo)
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão | DiD remedido | +1,5 p.p.; p = 0,45 (de 21/12) | **sem dado** (suficiente) |
| H2, H3, H7 | não reavaliadas | sem dado | **sem dado** |
| H4 volume alto + baixa conversão | sem dia novo | 14,0% em 14–18/12 | **confirmada** (mantida) |
| H5 TPA abaixo do Brasil | sem dia novo | 19,9% × 31,8% | **confirmada** (mantida) |
| H6 gap de TPA = 2 supervisores | sem dia novo | 11,9% × 28,2% | **confirmada** (mantida) |
| H8 sem TPA o tratamento ganha mais | sem dia novo | +0,2 | **refutada** (mantida) |
| H9 dia sem aviso derruba o tratamento | sem dia novo | +4,5 p.p. (17/12) | **refutada** (mantida) |
| H10 efeito só com aviso saindo | sem dia novo | p = 0,30 × 0,98 | **sem dado** (suficiente) |
| H11 MCD/TPH caem por poucos supervisores | sem dia novo | 6 supervisores de TPH ≤ 16,3% | **refutada** (mantida) |
| H12 efeito só com supervisor ENVIADO | 0 aviso hoje | sem dado | **sem dado** |
| H13 3 supervisores de TPH | sem dia novo | 19,2% em 14–18/12 | **confirmada em parte** (mantida) |
| H14 JULIO CESAR persistente | sem dia novo | 23,3% em 18/12 | **refutada** (mantida) |
| H15 queda geral | sem dia novo | 39,4% (14/12) → 24,9% (18/12) | **confirmada** (causa sem dado) |
| H16 fechamento tardio infla a queda | 18/12 igual | 648/2.607 | **refutada** (mantida) |
| H17 cota barra quem renderia mais | 0 jogo hoje | +13,5 p.p. de 1 dia | **sem dado** novo |
| H18 check-in antigo vira visita do dia | 25/12 sem linha; 24/12 fechado | 137/137 antigos, 115 cópias | **confirmada** (mantida) |
| H19 jogo aumenta conversão no dia | só a partir de 05/01 | sem dado | **sem dado** |
| H20 bloqueio de dia sem rota não cobre todos os envios | saídas de hoje | 0 com visita em 5; seguem 9 com "Amanhã: visitar" desde 21/12 | **confirmada** (mantida; hoje sem caso) |
| H21 cópia de check-in derruba a conversão em dia útil | sem dia novo | 14–18/12: 32,3% sem check-in de outra data × 31,8% | **confirmada** (mantida) |
| H22 "Amanhã: visitar" ignora o calendário fora do recesso | só a partir de 05/01 | sem dado | **sem dado** |

Novas:
- **H23 — `fato_visita.planejada` vem zerada em alguns dias úteis.** Teste: soma de `planejada` por dia útil, 30/11–18/12. Número: **0 em 09, 15 e 16/12**, nas 11 filiais, com 3.845, 3.659 e 3.452 visitas; nos outros 12 dias, 4.458 a 5.322. Veredito: **confirmada**; causa não investigada. Nesses dias não dá para medir cumprimento de rota.
- **H24 — cliente parado há muito tempo converte bem menos.** Teste: conversão por `dias_sem_compra`, 07–18/12, só check-in do próprio dia (nenhuma linha tem última compra no dia ou depois). Número: 0–7 dias 34,0% (4.430 vis.); 8–14 41,5% (7.699); 15–30 42,4% (4.866); 31–90 26,0% (2.988); **91+ 6,4% (2.241)**; sem data 35,6% (12.217, 35% do total). Veredito: **confirmada como associação**, não como causa.

### 4) Ajustes recomendados (só recomendação; nada de envio, regra ou cota foi mudado)
- **Rota a partir de 05/01:** priorizar 8–30 dias sem compra (41,5% a 42,4%) e tratar 91+ como reativação, com meta à parte (6,4%, 2.241 visitas). Só tirar os 91+ da conta levaria cerca de 35% a 37% (conta aritmética, não é ganho de venda); sozinho não chega a 50%.
- **Antes de 05/01:** "Amanhã" virar "próximo dia útil" pelo `feriados.js`, e `tiraRota` cobrir "Amanhã: visitar", "na rota de hoje ainda sem compra" e "Ficaram na mesa" (9 mensagens desde 21/12).
- **Antes de 05/01:** não contar em `fato_visita` check-in de outra data (122 de 2.607 em 18/12).
- **Antes de 05/01:** ver por que `planejada` zerou em 3 dos 15 dias úteis.
- **Retomar a medição em 05/01**, com sorteio dentro dos elegíveis do jogo (H19).
- **Conferir** TPA em `plano_acao_dia` e as 19 `ENVIANDO`.

---

## 📅 24/12/2026 (leitura ~19:18–19:30 SP; sem expediente; último dia útil fechado: 18/12)

**Meta encerrada em 18/12: não atingida.** 14–18/12: 5.249/16.506 = **31,8%**. Meta: 50%.

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — card do JOTA mandou visitar "amanhã" (25/12, feriado) e citou "rota de hoje":** 2 mensagens, 2 destinatários (`bot_msgs` 33478 e 33495). `tiraRota` não cobre as linhas "👉 *Amanhã:* visitar ou ligar" (`functions/_lib/jota/respostas/momentos.js:250`) nem "na rota de hoje ainda sem compra" (`resumo.js`, bloco "Faltam N positivações").
- 🔴 **`fato_visita` de 24/12: 137 "visitas", 137 com check-in de data antiga** (12/11 a 19/12), 115 são cópia exata da visita do dia original. 23/12 fechado: 158 de 158 (129 cópias). Vêm assim em `ceven_api_visitas`.
- ✅ Avisos, jogo e cobrança do plano em 23 e 24/12: **0 enviados, 0 barrados** (`monitoria_envios`, `jogo_envios`, `planos_cobranca`). Esperado. Nenhuma escalação nova (2 planos em `estudo_planos`, ambos já escalados).
- ✅ `bot_msgs` 24/12: 16 "pronta" (7 destinatários), 19 recebidas. "Ficaram na mesa": 0 hoje (6 em 23/12; o filtro não mudou).
- 🔴 Seguem: TPA sem linha em `plano_acao_dia` desde 07/12 (as outras 10 filiais têm a de hoje); 19 linhas em `ENVIANDO` (26/11–09/12); `monitoria_eventos` parado desde 10/12; `clube_pedido` sem dia novo desde 17/12.
- Pedidos CEVEN (`ceven_api_pedidos`): 23/12 = 131 (108 clientes); 24/12 parcial 106 (102 clientes, leitura 17:10). Nenhum desses 102 clientes casa com as 137 "visitas".

### 2) Resultado do último dia útil (18/12: 648/2.607 = 24,9%; remedido hoje, sem mudança)
- Filial: TSJ 40,1% (292), TCG 32,8% (131), ABC 29,2% (267), TBL 28,4% (229), TCV 26,3% (224), API 22,9% (279), TPH 21,5% (479), TBE 20,3% (138), TCA 19,5% (87), TPA 16,2% (303), MCD 14,0% (178).
- Supervisor (≥15 vis.), topo: KLEBERSON (TBL) 53,3% (45), ANA CRISTINA (TSJ) 44,7% (114), DELINLSON (TCG) 42,4% (33). Fundo: JEFFERSON (TPH) 5,9% (17), TIAGO MARTINES (MCD) 6,7% (45), VINICIUS (MCD) 7,5% (40), LEANDRO (TPA) 7,5% (53), EDERSON (TPH) 8,6% (35).
- Controle × tratamento (remedido; dias úteis): pré 18/11–01/12 T 34,0% × C 32,6%; 02–18/12 T 35,9% × C 33,1% (**DiD +1,5 p.p.**); 18/12 T 24,7% (1.171) × C 25,5% (1.144). Significância (de 21/12): p = 0,45. **Efeito do aviso não comprovado.**

### 3) Hipóteses (sem dia útil novo)
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão | DiD remedido | +1,5 p.p.; p = 0,45 (de 21/12) | **sem dado** (suficiente) |
| H2, H3, H7 | não reavaliadas | sem dado | **sem dado** |
| H4 volume alto + baixa conversão | sem dia novo | 14,0% em 14–18/12 | **confirmada** (mantida) |
| H5 TPA abaixo do Brasil | sem dia novo | 19,9% × 31,8% | **confirmada** (mantida) |
| H6 gap de TPA = 2 supervisores | sem dia novo | 11,9% × 28,2% | **confirmada** (mantida) |
| H8 sem TPA o tratamento ganha mais | sem dia novo | +0,2 | **refutada** (mantida) |
| H9 dia sem aviso derruba o tratamento | sem dia novo | +4,5 p.p. (17/12) | **refutada** (mantida) |
| H10 efeito só com aviso saindo | sem dia novo | p = 0,30 × 0,98 | **sem dado** (suficiente) |
| H11 MCD/TPH caem por poucos supervisores | sem dia novo | 6 supervisores de TPH ≤ 16,3% | **refutada** (mantida) |
| H12 efeito só com supervisor ENVIADO | 0 aviso hoje | sem dado | **sem dado** |
| H13 3 supervisores de TPH | sem dia novo | 19,2% em 14–18/12 | **confirmada em parte** (mantida) |
| H14 JULIO CESAR persistente | sem dia novo | 23,3% em 18/12 | **refutada** (mantida) |
| H15 queda geral | sem dia novo | 39,4% (14/12) → 24,9% (18/12) | **confirmada** (causa sem dado) |
| H16 fechamento tardio infla a queda | 18/12 igual | 648/2.607 | **refutada** (mantida) |
| H17 cota barra quem renderia mais | 0 jogo hoje | +13,5 p.p. de 1 dia | **sem dado** novo |
| H18 check-in antigo vira visita do dia | 23/12 e 24/12 | 158/158 e 137/137 antigos; 129 e 115 cópias | **confirmada** |
| H19 jogo aumenta conversão no dia | só a partir de 05/01 | sem dado | **sem dado** |
| H20 bloqueio de dia sem rota não cobre todos os envios | saídas desde 21/12 | 9 mensagens com "Amanhã: visitar" (2 hoje, véspera de feriado) | **confirmada** |
| H21 cópia de check-in derruba a conversão em dia útil | remedido sem check-in de outra data | 16/12 29,9% (era 29,3%); 17/12 28,8% (28,2%); 18/12 25,7% (24,9%); 14–18/12 32,3% (31,8%) | **confirmada** (peso ≤ 0,8 p.p.; não explica a queda) |

Novas:
- **H22 — a recomendação "Amanhã: visitar" ignora o calendário também fora deste recesso.** Teste: a partir de 05/01, contar cards com "Amanhã:" enviados em sexta ou véspera de feriado. Base no código: `momentos.js:250` escolhe o texto só pelo momento do dia. Veredito hoje: **sem dado** (fora do recesso não foi contado).

### 4) Ajustes recomendados (só recomendação; nada de envio, regra ou cota foi mudado)
- **Antes de amanhã, se o Vitório pedir o conserto:** `tiraRota` também remover "👉 *Amanhã/Hoje à tarde:* visitar…", "na rota de hoje ainda sem compra" e "Ficaram na mesa" (9 mensagens com "Amanhã: visitar" desde 21/12).
- **Antes de 05/01:** "Amanhã" virar "próximo dia útil" pelo `feriados.js`.
- **Antes de 05/01:** não contar em `fato_visita` check-in de outra data (122 de 2.607 em 18/12). Conferir antes, numa chamada ao CEVEN, os não copiados (hoje 22 de 137).
- **Retomar a medição em 05/01**, com sorteio dentro dos elegíveis do jogo (H19).
- **Conferir** TPA em `plano_acao_dia` e as 19 `ENVIANDO`.

---

## 📅 23/12/2026 (leitura a partir de 19:18 SP; sem expediente; último dia útil fechado: 18/12)

**Meta encerrada em 18/12: não atingida.** 14–18/12: 5.249/16.506 = **31,8%**. Meta: 50%.

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — `fato_visita` de 23/12 mostra 158 "visitas" (0 convertidas) e as 158 têm check-in de data antiga** (11/11 a 19/12). 129 são **cópia exata** de visita já gravada no dia do check-in.
- 🔴 **Filtro "sem rota" deixou passar:** 6 respostas do JOTA (16h–17h, 1 só destinatário, 3 textos) trazem o bloco "Ficaram na mesa (visitados, sem pedido...)". `tiraRota` (`functions/_lib/jota/acabamento.js`) não tem padrão para essa linha.
- ✅ Avisos, jogo e cobrança do plano: **0 enviados, 0 barrados** (`monitoria_envios`, `jogo_envios`, `planos_cobranca`). Esperado. Nenhuma cobrança automática nova (ontem saiu 1).
- ✅ `bot_msgs`: 42 "pronta", 44 recebidas, 1 `momento_abertura` (cita as visitas de 18/12, como histórico).
- 🔴 Seguem: TPA sem linha em `plano_acao_dia` desde 07/12; 19 linhas em `ENVIANDO` (26/11–09/12); `monitoria_eventos` parado desde 10/12; `clube_pedido` sem dia novo desde 17/12.
- Pedidos CEVEN (`ceven_api_pedidos`): 22/12 fechou com 135 (124 clientes); 23/12 parcial 120 (97 clientes).

### 2) Resultado do último dia útil (18/12: 648/2.607 = 24,9%; reconferido, sem mudança)
- Filial: TSJ 40,1% (292), TCG 32,8% (131), ABC 29,2% (267), TBL 28,4% (229), TCV 26,3% (224), API 22,9% (279), TPH 21,5% (479), TBE 20,3% (138), TCA 19,5% (87), TPA 16,2% (303), MCD 14,0% (178).
- Supervisor (≥15 vis.), topo: KLEBERSON (TBL) 53,3% (45), ANA CRISTINA (TSJ) 44,7% (114), DELINLSON (TCG) 42,4% (33). Fundo: JEFFERSON (TPH) 5,9% (17), TIAGO MARTINES (MCD) 6,7% (45), VINICIUS (MCD) 7,5% (40), LEANDRO (TPA) 7,5% (53), EDERSON (TPH) 8,6% (35).
- Controle × tratamento (recalculado hoje, dias úteis): pré 18/11–01/12 T 34,0% × C 32,6%; 02–18/12 T 35,9% × C 33,1% (**DiD +1,5 p.p.**); 18/12 T 24,7% (1.171) × C 25,5% (1.144). Significância (21/12, mesmos dados): p = 0,45. **Efeito do aviso não comprovado.**

### 3) Hipóteses (não houve dia útil novo desde 18/12)
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão | DiD reconferido | +1,5 p.p.; p = 0,45 (de 21/12) | **sem dado** (suficiente) |
| H2, H3, H7 | não reavaliadas | sem dado | **sem dado** |
| H4 volume alto + baixa conversão | sem dia novo | 14,0% em 14–18/12 | **confirmada** (mantida) |
| H5 TPA abaixo do Brasil | sem dia novo | 19,9% × 31,8% | **confirmada** (mantida) |
| H6 gap de TPA = 2 supervisores | sem dia novo | 11,9% × 28,2% | **confirmada** (mantida) |
| H8 sem TPA o tratamento ganha mais | sem dia novo | +0,2 | **refutada** (mantida) |
| H9 dia sem aviso derruba o tratamento | sem dia novo | +4,5 p.p. (17/12) | **refutada** (mantida) |
| H10 efeito só com aviso saindo | sem dia novo | p = 0,30 × 0,98 | **sem dado** (suficiente) |
| H11 MCD/TPH caem por poucos supervisores | sem dia novo | 6 supervisores de TPH ≤ 16,3% | **refutada** (mantida) |
| H12 efeito só com supervisor ENVIADO | 0 aviso hoje | sem dado | **sem dado** |
| H13 3 supervisores de TPH | sem dia novo | 19,2% em 14–18/12 | **confirmada em parte** (mantida) |
| H14 JULIO CESAR persistente | sem dia novo | 23,3% em 18/12 | **refutada** (mantida) |
| H15 queda geral | totais por dia reconferidos | 39,4% (14/12) → 24,9% (18/12) | **confirmada** (causa sem dado) |
| H16 fechamento tardio infla a queda | 18/12 igual | 648/2.607 | **refutada** (mantida) |
| H17 cota barra quem renderia mais | 0 jogo hoje | +13,5 p.p. de 1 dia | **sem dado** novo |
| H18 check-in antigo vira visita do dia | linha no dia do check-in com o mesmo horário | 21/12 122/160; 22/12 158/203; 23/12 129/158 | **confirmada, agora com cópia provada** |
| H19 jogo aumenta conversão no dia | só a partir de 05/01 | sem dado | **sem dado** |
| H20 bloqueio de dia sem rota não cobre todos os envios | saídas com visita desde 21/12 | 3 cobranças até 22/12 (1 automática) + 6 respostas hoje com "Ficaram na mesa" | **confirmada** |

**Correção do relatório de 22/12:** estava escrito que só 2 dos 203 check-ins antigos tinham linha no dia do check-in. Está errado: são 186, e 158 com o mesmo horário (linhas gravadas antes daquela leitura). A ressalva "regrava o último não está provado" deixa de valer para as cópias: elas já vêm com o horário antigo em `ceven_api_visitas`. Se a origem é a resposta do CEVEN ou o coletor, ainda não foi testado.

Nova:
- **H21 — a cópia de check-in também derruba a conversão em dia útil.** Teste: conversão com e sem cópia exata, por dia. Em 16–18/12 há 89, 59 e 91 cópias; convertem 6, 5 e 10 (6,7% a 11,0%), bem abaixo do dia (29,3%, 28,2%, 24,9%). Veredito: **confirmada**; o peso é menor que 1 p.p. por dia e não explica a queda.

### 4) Ajustes recomendados (só recomendação; nada de envio, regra ou cota foi mudado)
- **Antes de 05/01: não contar como visita check-in de outra data** em `fato_visita` (122 de 2.607 em 18/12 = 4,7%). Antes, ver numa chamada ao CEVEN se os não copiados (31 em 18/12) são visitas reais fora do dia certo.
- **Incluir "Ficaram na mesa" e linhas de justificativa em `tiraRota`:** 6 respostas hoje.
- **Segurar a escalação de planos até 05/01** (1 cobrança saiu em 22/12).
- **Retomar a medição em 05/01**, com sorteio dentro dos elegíveis do jogo (H19).
- **Conferir** TPA em `plano_acao_dia` e as 19 `ENVIANDO`.

---

## 📅 22/12/2026 (leitura ~19:20–19:35 SP; sem expediente; último dia útil fechado: 18/12)

**Meta encerrada em 18/12: não atingida.** 14–18/12: 5.249/16.506 = **31,8%**. Meta: 50%.

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — saiu cobrança em dia sem expediente:** `PLANO:escalacao_gerente` 1 ENVIADO às 08:06 (gerente MCD, vendedor 1064), por plano com prazo em 21/12 (também sem expediente). O texto do plano é "Verificar clientes sem visita", num período em que o combinado é não falar de visita (19/12–04/01). `escalarPlanosVencidos` (`functions/api/estudo-vendedores.js:162`) não mostra checagem de feriado nem de `SEM_ROTA_REGULAR`.
- 🟡 Rota em mensagem no período: além da escalação, 2 mensagens de 21/12 citam "sem visita" (10:34 `pronta`, 12:37 `momento_meio`).
- ✅ Jogo e cobrança do plano (`jogo_envios`, `planos_cobranca`): 0 linhas em 21 e 22/12, esperado. Nenhuma linha de `CEREBRO`/`VENDEDOR` em `monitoria_envios`.
- ✅ `bot_msgs` 22/12: 38 "pronta", 40 recebidas, 1 `momento_abertura`, 1 comemoração, 1 escalação.
- 🔴 **`fato_visita` segue contando check-in antigo como visita:** 21/12 160 de 160 e 22/12 203 de 203 (1 "convertida") têm check-in de outra data (03/11 a 19/12). 22/12 também traz 5.239 clientes como planejados.
- 🔴 `plano_acao_dia` sem TPA (última linha de TPA: **07/12**). 19 linhas presas em `ENVIANDO` (26/11–09/12). `monitoria_eventos` parado desde 10/12. `clube_pedido` sem dia novo desde 17/12.
- Pedidos CEVEN (`ceven_api_pedidos`): 21/12 fechou com 176 (151 clientes); 22/12 parcial 120 (111 clientes).

### 2) Resultado do último dia útil (18/12: 648/2.607 = 24,9%; conferido hoje, sem mudança)
- Filial: TSJ 40,1%, TCG 32,8%, ABC 29,2%, TBL 28,4%, TCV 26,3%, API 22,9%, TPH 21,5%, TBE 20,3%, TCA 19,5%, TPA 16,2%, MCD 14,0%.
- Supervisor (≥15 vis.), topo: KLEBERSON (TBL) 53,3% (45), ANA CRISTINA (TSJ) 44,7% (114), DELINLSON (TCG) 42,4% (33). Fundo: JEFFERSON (TPH) 5,9% (17), TIAGO MARTINES (MCD) 6,7% (45), VINICIUS (MCD) 7,5% (40), LEANDRO (TPA) 7,5% (53), EDERSON (TPH) 8,6% (35).
- Controle × tratamento em 18/12: T 24,7% (1.171 vis.) × C 25,5% (1.144) = −0,8 p.p. Período 02–18/12 (calculado em 21/12, sem dia útil novo): DiD +1,5 p.p., p = 0,45. **Efeito do aviso não comprovado.**

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão | sem dia útil novo | +1,5 p.p., p = 0,45 | **sem dado** (suficiente) |
| H2, H3, H7 | não reavaliadas | sem dado | **sem dado** |
| H4 volume alto + baixa conversão | sem dia novo | 14,0% em 14–18/12 | **confirmada** (mantida) |
| H5 TPA abaixo do Brasil | sem dia novo | 19,9% × 31,8% | **confirmada** (mantida) |
| H6 gap de TPA = 2 supervisores | sem dia novo | 11,9% × 28,2% | **confirmada** (mantida) |
| H8 sem TPA o tratamento ganha mais | sem dia novo | +0,2 (anterior) | **refutada** (mantida) |
| H9 dia sem aviso derruba o tratamento | sem dia novo | +4,5 p.p. (17/12) | **refutada** (mantida) |
| H10 efeito só com aviso saindo | sem dia novo | p = 0,30 × 0,98 | **sem dado** (suficiente) |
| H11 MCD/TPH caem por poucos supervisores | sem dia novo | 6 supervisores de TPH ≤ 16,3% | **refutada** (mantida) |
| H12 efeito só com supervisor ENVIADO | 0 aviso hoje | sem dado | **sem dado** |
| H13 3 supervisores de TPH | sem dia novo | 19,2% em 14–18/12 | **confirmada em parte** (mantida) |
| H14 JULIO CESAR persistente | sem dia novo | 23,3% em 18/12 | **refutada** (mantida) |
| H15 queda geral | sem dia novo | −12,3 p.p. | **confirmada** (causa sem dado) |
| H16 fechamento tardio infla a queda | 18/12 não mudou desde 19/12 | 648/2.607 | **refutada** (mantida) |
| H17 cota barra quem renderia mais | 0 jogo hoje | +13,5 p.p. de 1 dia | **sem dado** novo |
| H18 check-in antigo vira visita do dia | `ceven_api_visitas` de 22/12 | 203/203 antigos; só 2 têm linha no dia do check-in | **confirmada**, mas "regrava o último" não está provado |
| H19 jogo aumenta conversão no dia | só a partir de 05/01 | sem dado | **sem dado** |

Sobre H18: o coletor (`functions/api/cron-ceven-partner.js`, `syncVisitas`) grava o `checkin_horario` recebido sem conferir se é do dia. Como só 2 de 203 têm linha no dia do check-in, parte pode ser visita real **ausente do dia certo**, e não cópia. Testar antes de filtrar.

Nova:
- **H20 — o bloqueio de dia sem expediente e sem rota não cobre todos os envios.** Teste: contar saídas com cobrança de visita entre 21/12 e 04/01. Número até hoje: 3 mensagens, 1 delas cobrança automática a gerente. Veredito: **confirmada**.

### 4) Ajustes recomendados (só recomendação; nada de envio, regra ou cota foi mudado)
- **Segurar a escalação de planos até 05/01** (usar `ehFeriado`/`semRotaRegular`): 1 cobrança saiu hoje. Há 2 planos em `estudo_planos`, ambos já escalados; o risco é com planos novos.
- **Check-in antigo:** antes de 05/01, chamar o CEVEN para 1 vendedor e 1 dia e ver qual data vem na resposta (363 linhas em 21–22/12, 122 em 18/12). Só depois filtrar ou mover.
- **Conversão:** não medir de 19/12 a 04/01; retomar a linha de base em 05/01, com o sorteio da H19.
- **Conferir** TPA em `plano_acao_dia` (sem linha desde 07/12) e as 19 `ENVIANDO`.

---

## 📅 21/12/2026 (leitura ~19:20–19:40 SP; primeiro dia SEM EXPEDIENTE; último dia fechado: 18/12)

**Meta encerrada em 18/12: não atingida.** 14–18/12: 5.249/16.506 = **31,8%** (07–11/12: 6.805/18.230 = 37,3%). Meta: 50%.

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha de dado: `fato_visita` de 21/12 mostra 160 "visitas" e 0 pedido, mas os check-ins são de datas antigas** (09/11 a 19/12; 0 com data de 21/12). Vêm assim de `cv_checkin` (linhas com `dia`=21/12 e `data_hora` antiga). O mesmo ocorre em dias fechados: 16/12 93, 17/12 82, 18/12 122 visitas com check-in de outro dia. Sem elas: 16/12 29,9% (era 29,3%), 17/12 28,8% (28,2%), **18/12 25,7% (24,9%)**, 14–18/12 32,3% (31,8%). De 30/11 a 15/12: 0 casos.
- ✅ Avisos, jogo e cobrança: **0 linhas hoje, esperado** (21/12 está em `SEM_EXPEDIENTE`; sem rota regular de 19/12 a 04/01).
- 🔴 `plano_acao_dia` segue sem TPA (18 a 21/12, 10 filiais). Pista, causa não provada: a flag `rota_planejada_ult` de TPA está parada em **07/12**.
- 🔴 19 linhas presas em `ENVIANDO` (26/11 a 09/12). `monitoria_eventos` sem linha desde 10/12.
- 🟡 `clube_pedido` sem linha nova desde 17/12 (71 linhas no dia 17; 0 em 18). Não altera a conversão, que usa `cv_pedido` e `ceven_api_pedidos`.
- ✅ Pedidos CEVEN hoje: 135 (116 clientes); nenhum casa com as 160 "visitas". `bot_msgs` hoje: 60 "pronta" enviadas, 67 recebidas.
- **18/12 final (envios):** `CEREBRO` 6 ENVIADO, 9 ERRO (8 sem motivo, 1 "já recebeu uma proativa hoje"), 59 BLOQUEADO_COTA, 10 COTA_PAPEL; `VENDEDOR:foco` 9 ENVIADO × 11 ERRO (sem motivo); jogo 16 ENVIADO × 103 BLOQUEADO_COTA × 5 ADIADO; cobrança 11 ENVIADO × 17 BLOQUEADO_COTA × 17 ERRO.

### 2) Resultado do último dia fechado (18/12: 648/2.607 = 24,9%)
- Filial: TSJ 40,1% (292), TCG 32,8%, ABC 29,2%, TBL 28,4%, TCV 26,3%, API 22,9%, TPH 21,5% (479), TBE 20,3%, TCA 19,5%, TPA 16,2% (303), **MCD 14,0% (178)**.
- Supervisor (≥15 vis.), topo: KLEBERSON (TBL) 53,3% (45), ANA CRISTINA (TSJ) 44,7% (114), DELINLSON (TCG) 42,4% (33). Fundo: JEFFERSON (TPH) 5,9% (17), TIAGO MARTINES (MCD) 6,7% (45), VINICIUS (MCD) 7,5% (40), LEANDRO (TPA) 7,5% (53), EDERSON (TPH) 8,6% (35).
- Controle × tratamento (28 T × 22 C; pré 18/11–01/12; dias úteis): pré T 34,0 × C 32,6; 02–18/12 T 35,9 × C 33,1; **DiD +1,5 p.p.** 18/12: T 24,7 × C 25,5 (−0,8).
- Permutação por supervisor (≥30 visitas, 20.000): 02–18/12 +1,14 (**p = 0,45**, 23 T × 21 C); 02–10/12 +1,81 (p = 0,30); 11–18/12 +0,04 (p = 0,98, 22 × 19). **Efeito do aviso não comprovado; experimento encerrado sem prova.**

### 3) Hipóteses
| # | Teste | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão | DiD + permutação 02–18/12 | +1,5 p.p. (visitas); +1,14 (supervisor), p = 0,45 | **sem dado suficiente** (encerrada sem prova) |
| H2, H3, H7, H8 | não reavaliadas | sem dado | **sem dado** (H8 segue refutada) |
| H4 volume alto + baixa conversão | EDUARDO CABRAL 14–18/12 | 85/606 = 14,0% | **confirmada** |
| H5 TPA abaixo do Brasil | 14–18/12 | 19,9% × 31,8% | **confirmada** |
| H6 gap de TPA = 2 supervisores | EDUARDO+LEANDRO × resto | 112/945 = 11,9% × 258/915 = 28,2% | **confirmada** na semana |
| H9 dia sem aviso derruba o tratamento | dias sem aviso | ver H10 | **refutada** (mantida) |
| H10 efeito só com aviso saindo | com × sem aviso | +1,81 (p = 0,30) × +0,04 (p = 0,98) | **sem dado suficiente** (direção a favor, nada significativo) |
| H11 MCD/TPH caem por poucos supervisores | 18/12 final | TPH com 6 supervisores ≤ 16,3% | **refutada** (mantida) |
| H12 efeito só com supervisor ENVIADO | 3 supervisores com ENVIADO em 18/12 | sem dado | **sem dado** |
| H13 3 supervisores de TPH | 14–18/12 | LUIZ AUGUSTO+PRISCILA+GERENTE TPH 202/1.051 = 19,2% | **confirmada em parte** (mantida) |
| H14 JULIO CESAR persistente | 18/12 fechado | 23,3% (43); semana 22,8% | **refutada** (mantida) |
| H15 queda geral | medida em 17/12 | −12,3 p.p. sem TPA/TPH/MCD; o check-in repetido explica menos de 1 p.p. do total | **confirmada** (causa sem dado; fim de ano é suposição) |
| H16 fechamento tardio infla a queda | parcial × final de 18/12 | 24,3% → 24,9% (+0,6) | **refutada** para 18/12 (limite era 2 p.p.) |
| H17 cota barra quem renderia mais | jogo 18/12, mesma filial, ENVIADO × BLOQUEADO_COTA | 07–17/12: 39,3% × 40,4%; 18/12: 38,8% (47/121) × 28,8% (239/829); diferença das diferenças ponderada por filial **+13,5 p.p.** | **indício, não confirmada**: 1 dia, 16 vendedores no jogo, sem sorteio e sem teste de significância |

Novas:
- **H18 — o coletor regrava o último check-in do cliente como visita do dia.** Teste: `fato_visita` com `substr(checkin,1,10) <> dia`. Número: 93 / 82 / 122 / 160 em 16, 17, 18 e 21/12. Veredito: **confirmada que o dado está assim**; a causa no coletor não foi investigada.
- **H19 — o jogo aumenta a conversão no mesmo dia.** Teste a partir de 05/01: entre os elegíveis, sortear quem recebe e comparar ≥ 5 dias úteis; confirmada se ENVIADO ficar ≥ 3 p.p. acima com p < 0,05.

### 4) Ajustes recomendados (só recomendação; nada de envio, regra ou cota foi mudado)
- **Antes de 05/01: corrigir o check-in repetido** (`cv_checkin`): 122 de 2.607 visitas em 18/12 (4,7%). `fato_visita` deveria contar só check-in com data do próprio dia.
- **Não medir conversão de 19/12 a 04/01** (sem rota regular). Retomar a linha de base em 05/01.
- **Novo experimento em janeiro com sorteio dentro dos elegíveis do jogo** (H19). O atual, por supervisor, não detectou +1 a +2 p.p. (p = 0,45).
- **Cota (`wa_teto` = 30 pessoas, 60 mensagens):** o jogo entregou 16 de 124 em 18/12. Avaliar rever só junto com o risco de restrição do WhatsApp (houve uma em 10/11).
- **Gravar o motivo do ERRO:** 23 dos 24 erros de `CEREBRO` + `VENDEDOR:foco` em 18/12 sem motivo útil; `planos_cobranca` (17 ERRO) não tem coluna de motivo.
- **Contato direto quando a rota voltar:** EDUARDO CABRAL e LEANDRO AVILA (11,9% na semana × 28,2% do resto de TPA).
- **Conferir** TPA em `plano_acao_dia`, as 19 `ENVIANDO`, `clube_pedido` parado e `monitoria_eventos` parado.

---

## 📅 18/12/2026 (leitura ~19:20 SP; `fato_visita` gravada às 18:34 SP: 2.582 visitas, dia ainda incompleto; 17/12 fechou com 3.158 visitas, 28,2%, não os 27,4% lidos ontem)

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — avisos que chegaram: `CEREBRO` 6 ENVIADO (gerente 1, supervisor 3, vendedor 2) e `VENDEDOR:foco` 9 ENVIADO × 11 ERRO (55% de erro)**; `CEREBRO` ainda tem 8 ERRO (gerente 4, vendedor 4, **motivo vazio**), 17 supervisor + 42 vendedor BLOQUEADO_COTA e 10 gerente COTA_PAPEL (1/dia). Primeira vez com `CEREBRO` ENVIADO (antes só em 09–10/12: 98 e 84). Regras `PILOTO:*` seguem só SOMBRA (144) e `EVENTO` 44 só registro; **0 ENVIADO de `PILOTO:*` desde 11/12**. `monitoria_eventos`: última linha **10/12**.
- 🔴 **Cobrança do plano (`planos_cobranca`): 11 ENVIADO, 17 BLOQUEADO_COTA, 17 ERRO** (ontem 4 / 32 / 7). Mais enviados, mas **erro subiu de 7 para 17** (38%). Motivo do erro: sem dado (`planos_cobranca` não guarda).
- ✅/🔴 **Jogo (`jogo_envios`): voltou — 16 ENVIADO, 5 ADIADO, 103 BLOQUEADO_COTA** (cota do dia `wa_teto` esgotada). Antes: última linha em 10/12. Só 16 de 124 (13%) chegaram.
- 🔴 **`plano_acao_dia` sem TPA** (16, 17, 18/12: mesmas 10 filiais).
- 🔴 **19 linhas presas em `ENVIANDO`** (a mais antiga 26/11), nenhuma resolvida.
- ✅ `bot_msgs` hoje: 151 "pronta" + 25 figurinhas, 259 recebidas diretas/grupo (187 + 68) + 3 sem cadastro, 10 `plano_acao` e 9 `proativo_foco` enviados; atendimento funciona.

### 2) Resultado do dia
- Conversão Brasil hoje (parcial): **628/2.582 = 24,3%** (17/12 fechado: 890/3.158 = **28,2%**; 16/12 29,3%; 15/12 34,7%; 14/12 39,4%). **5º dia seguido de queda.** 14–18/12: **5.229/16.481 = 31,7%**. Faltam **25,7 p.p. para 50%**, e o prazo é hoje: **meta de 50% não atingida**. Ponto de partida do projeto: 35%; o patamar de dez/26 ficou em ~34–37% até 15/12, e a última semana caiu abaixo dele.
- Por filial hoje: TSJ 39,9% (291), TCG 29,2% (130), ABC 28,4%, TBL 27,1%, TCV 26,2% (221), API 22,6%, TPH 21,1% (479), TCA 19,8%, TBE 19,7%, **TPA 16,1% (298)**, **MCD 13,7% (168)**. 14–18/12: TCV 43,3%, TSJ 39,8%, TBL 36,8%, ABC 36,7% … TPH 26,2% (2.989), MCD 24,6%, **TPA 19,9% (1.855)**.
- Por supervisor hoje (≥15 vis.): topo KLEBERSON B. LIDUARIO (TBL) 51,1% (45), ANA CRISTINA YAMATO (TSJ) 43,9% (114), DELINLSON A. LIMA SILVA (TCG) 43,8% (32), VICTOR HUGO F. CARVALHO (TSJ) 41,0% (134). Fundo: **JEFFERSON POLETTO (TPH) 5,9% (17)**, **TIAGO MARTINES OTAVIANO (MCD) 6,8% (44)**, **LEANDRO AVILA XAVIER (TPA) 7,8% (51)**, **VINICIUS C. DO NASCIMENTO (MCD) 7,9% (38)**, EDERSON SUONSKI (TPH) 8,6% (35), HAMILTON R. S. MENDES (TBE) 10,3% (39), API DEIVYS A. CORREIA 12,5% (40), TBE NEIVA C. S. ISOPPO 12,5% (24), EDI CARLOS MEIRA (TPH) 13,5% (52), PRISCILA A. D. N. STRAPASSON (TPH) 14,1% (71), MAICON PALU ENES (TPH) 14,3% (49), EDUARDO CABRAL (TPA) 15,9% (107), LUIZ AUGUSTO RAMOS (TPH) 16,3% (92).
- Controle × tratamento (`monitoria_experimento` dez26: 28 T × 22 C; dias com >1.000 visitas; pós = 02–17/12 (12 dias), pré = 18/11–01/12 (9 dias)): **T 36,6% (6.978/19.047) × C 33,6% (6.126/18.246)**; pré T 34,0% × C 32,6%. **DiD = +1,6 p.p.** (ontem +1,7). **Hoje (parcial): T 283/1.161 = 24,4% × C 285/1.136 = 25,1% → T−C −0,7** (ontem +4,5). Com aviso (02–10/12): T 37,9% × C 34,2%; sem aviso (11–17/12): T 34,8% × C 32,5%.
- **Significância (cluster por supervisor, ≥30 visitas, 23 T × 21 C, permutação 20.000):** 02–17/12 DiD +1,45 p.p., **p = 0,34**; 02–10/12 +1,83, **p = 0,30**; 11–17/12 +0,65, **p = 0,73**; incluindo hoje (02–18/12) +1,16, **p = 0,44**. **Nenhum significativo → efeito do aviso não comprovado.** Hoje, com avisos do cérebro saindo (6 ENVIADO) e T−C negativo, nada indica efeito.

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão (T×C) | DiD 02–17/12 + permutação | +1,6 p.p. (visitas) / +1,45 (supervisor), p = 0,34; com hoje p = 0,44 | **sem dado suficiente** (não significativo; fim do prazo sem prova) |
| H2 "sem check-in" tem maior efeito | não reavaliado | sem dado | **sem dado** |
| H3 justificativa só registro foi certa | não reavaliado | sem dado | **sem dado** |
| H4 alto volume + baixa conversão = visita de fachada | EDUARDO CABRAL (TPA), hoje | 107 vis., 17 pedidos, **15,9%** (Brasil 24,3%) | **confirmada** |
| H5 TPA persistente abaixo do Brasil | TPA × Brasil | hoje 16,1% × 24,3%; 14–18/12 19,9% × 31,7% (gap 11,8 p.p.) | **confirmada** |
| H6 gap de TPA = 2 supervisores | EDUARDO+LEANDRO × resto de TPA, hoje | 158 vis., **13,3%** (21) × 140 vis., **19,3%** (27) | **parcial**: os 2 são piores, mas o resto de TPA (19,3%) também fica 5 p.p. abaixo do Brasil hoje |
| H7 ganho vem de supervisores já bons | não calculado | sem dado | **sem dado** |
| H8 sem TPA o tratamento ganha mais | não reavaliado | sem dado | **sem dado** (mantém refutada) |
| H9 dia sem aviso derruba o tratamento | T−C hoje (dia com 6 avisos do cérebro) | −0,7 p.p. | **refutada** (mantida; hoje o tratamento não ganha nem com aviso) |
| H10 o experimento não mede o aviso porque o aviso não sai | DiD com × sem aviso | +1,83 (p = 0,30) × +0,65 (p = 0,73) | **confirmada em parte** (efeito maior com aviso, mas nenhum significativo) |
| H11 MCD/TPH caem por poucos supervisores | MCD+TPH hoje | TPH 21,1% × Brasil 24,3%; **TPH tem 6 supervisores ≤ 16,3% hoje** (EDERSON 8,6%, JEFFERSON 5,9%, EDI 13,5%, PRISCILA 14,1%, MAICON 14,3%, LUIZ AUGUSTO 16,3%) | **refutada hoje**: a queda de TPH é de vários supervisores, não de 3 |
| H12 efeito só quando o supervisor recebe ENVIADO | não separável | sem dado (só 3 supervisores com `CEREBRO` ENVIADO hoje; 0 de `PILOTO:*`) | **sem dado** |
| H13 LUIZ AUGUSTO, PRISCILA e GERENTE TPH = "TPA de TPH" | os 3 × resto de MCD/TPH, hoje | **16,0% (28/175)** × **20,3% (96/472)** | **confirmada em parte**: gap caiu para 4,3 p.p. (ontem 7,6); a 20,3% dariam +7 pedidos, não +21 |
| H14 JULIO CESAR S. DE PAULO (TSJ) é caso persistente | conversão dele hoje (≥30 vis.) | 42 vis., 10 pedidos, **23,8%**; 14–18/12: 62 pedidos em 271 vis. (22,9%); série 14/12 46,0% → 15/12 21,8% → 16/12 9,1% → 17/12 10,7% → hoje 23,8% | **refutada** (23,8% ≥ 20%): voltou; TSJ foi a melhor filial hoje (39,9%) |
| H15 a queda 14/12 → 17/12 é geral, não de poucos supervisores | 8 filiais sem TPA/TPH/MCD, 14/12 × 17/12 × hoje | 14/12 **45,0%** (1.045/2.321) → 17/12 **32,7%** (671/2.050) → hoje **27,9%** (456/1.637): **−12,3 p.p. até 17/12, −17,1 até hoje** | **confirmada** (≥ 8 p.p. também fora das 3 filiais piores) |

Novas (máx. 2):
- **H16 — o fechamento tardio de `fato_visita` infla a queda do "dia corrente".** Fato: 17/12 lido ontem 27,4% (3.097 vis.), fechado 28,2% (3.158); 16/12 lido 34,1% (2.311), fechado 29,3%. Os dois sentidos aparecem, então o parcial não tem viés fixo. Teste: comparar a leitura das 19h de 18/12 (24,3%, 2.582) com o fechamento em 19/12; confirmada se o fechamento diferir ≥ 2 p.p. do parcial.
- **H17 — a cota (`wa_teto`) barra mais o que mais importa: jogo e cobrança.** Fato: hoje jogo 103 de 124 BLOQUEADO_COTA (83%), cobrança 17 de 45 (38%), `CEREBRO:vendedor` 42 de 50. Teste: em 21/12, comparar a conversão de supervisores/vendedores com ENVIADO × BLOQUEADO_COTA no mesmo dia, controlando a filial; confirmada se ENVIADO ficar ≥ 3 p.p. acima. Hoje: **sem dado** (só 6 ENVIADO de `CEREBRO`, n pequeno demais).

### 4) Ajustes recomendados (só recomendação — não mudei envio, regra nem cota)
- **Fim do prazo: a meta de 50% não foi atingida** (31,7% em 14–18/12; 24,3% hoje, parcial). O experimento de aviso não prova efeito (p = 0,34; 23 T × 21 C). Recomendação: para janeiro, **mais supervisores no experimento** (hoje não detecta +2 p.p.) e **gravar o motivo do ERRO** antes de religar o aviso real.
- **Gravar o motivo do ERRO:** `monitoria_envios.motivo` está vazio em 8 de 8 ERRO do `CEREBRO` e 11 de 11 de `VENDEDOR:foco`; `planos_cobranca` não tem coluna de motivo e teve 17 ERRO (38%). Sem isso não dá para saber se o erro é número inválido, janela de 24 h ou limite.
- **Cota:** priorizar quem tem pior conversão hoje com volume: **TIAGO MARTINES (MCD) 6,8% (44)**, **VINICIUS (MCD) 7,9% (38)**, **LEANDRO AVILA (TPA) 7,8% (51)**, EDERSON SUONSKI (TPH) 8,6% (35), EDI CARLOS (TPH) 13,5% (52), **EDUARDO CABRAL (TPA) 15,9% (107)**. Jogo hoje chegou a 16 de 124 (13%).
- **MCD (13,7% hoje; 24,6% em 14–18/12):** pior filial hoje; conferir **TIAGO MARTINES** e **VINICIUS** (2 supervisores de 5 piores).
- **TPH:** conferir a rota de **6 supervisores** (lista na H11), não só 3; 479 visitas a 21,1% — a 24,3% seriam +15 pedidos hoje.
- **TPA:** contato direto com EDUARDO CABRAL e LEANDRO AVILA: 158 visitas a 13,3% hoje; a 19,3% (resto de TPA) seriam +9 pedidos hoje.
- **Corrigir** `plano_acao_dia` de TPA, limpar as 19 `ENVIANDO` e conferir por que `monitoria_eventos` parou em 10/12.
- **Ressalva de leitura:** dados de hoje são parciais (18:34 SP). Comparar só dias fechados; o fechamento fica pronto na madrugada seguinte.

---

## 📅 17/12/2026 (leitura ~19:20 SP; `fato_visita` gravada às 18:35 SP: 3.097 visitas, dia quase cheio; 16/12 fechou com 3.452, não com as 2.311 lidas ontem)

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — aviso real ao supervisor segue em zero: 0 ENVIADO há 5 dias úteis** (11, 14, 15, 16, 17/12). Hoje: 140 SOMBRA (`pulso_1130` 46, `bloqueados_1530` 41, `compromisso` 30, `zerados_14h` 23) + 43 EVENTO só registro. `bloqueados_1530` voltou (41). `monitoria_eventos` tem última linha em **10/12**. Causa: sem dado.
- 🔴 **`VENDEDOR:foco`: 3 ENVIADO, 17 ERRO (85%)** (ontem 4 / 15; 15/12 1 / 18). Causa do ERRO: sem dado (`monitoria_envios` não guarda o motivo).
- 🔴 **Cobrança do plano (`planos_cobranca`): 4 ENVIADO, 32 BLOQUEADO_COTA, 7 ERRO** (ontem 5 / 31 / 6). Cota barra 32 de 43 (74%) pelo 3º dia seguido. `PLANO:supervisor` (MCD, vendedor 1064): ERRO; `PLANO:gerente`: BLOQUEADO_COTA.
- 🟡 **Linha nova: `CEREBRO:*`** (gerente 2 BLOQUEADO_COTA + 1 CONTROLE; supervisor 2 BLOQUEADO_COTA). Os 4 avisos novos do cérebro foram **todos barrados pela cota**: 0 chegou a alguém. Só 1 CONTROLE (TCA, braço sem aviso).
- 🔴 **Jogo (`jogo_envios`): última linha em 10/12** (137 linhas no total). Nada em 11, 14, 15, 16, 17/12.
- 🔴 **`plano_acao_dia` sem TPA** (15, 16, 17/12: mesmas 10 filiais).
- 🔴 **19 linhas presas em `ENVIANDO`** (a mais antiga 26/11).
- ✅ `bot_msgs` hoje: 139 "pronta" + 22 figurinhas, 271 recebidas (175 diretas + 93 grupo + 3 sem cadastro); canal de atendimento funciona.

### 2) Resultado do dia
- Conversão Brasil hoje: **849/3.097 = 27,4%** (16/12 final: 1.012/3.452 = **29,3%**; 15/12 34,7%; 14/12 39,4%). **Queda de 4 dias seguidos.** Últimos 5 dias úteis (11, 14, 15, 16, 17/12): **5.629/16.925 = 33,3%**. Faltam **22,6 p.p. para 50%** com 1 dia útil (18/12): **meta não será atingida**.
- Por filial hoje: TCV 42,3% (298), TCA 35,8% (109), TSJ 34,2% (325), TBL 32,8%, ABC 30,3%, API 28,5%, TBE 25,7%, TPH 22,4% (487), TCG 21,7%, MCD 17,9% (224), **TPA 14,8% (379)**. 5 dias: TCV 45,7%, ABC 39,2%, TSJ 39,1%, TBL 38,8% … TPH 28,1% (3.090), MCD 27,2%, TCG 26,7%, **TPA 20,3% (1.958)**.
- Por supervisor hoje (≥15 vis.): topo KLEBERSON B. LIDUARIO (TBL) 53,4% (58), ALLISON PINHEIRO (TPH) 50,0% (26), GIANI GREGOLIN (TCV) 48,9% (94). Fundo: **VINICIUS C. DO NASCIMENTO (MCD) 2,9% (35)**, YASMIM P. DA SILVA (TCA) 6,7% (15), **LEANDRO AVILA XAVIER (TPA) 10,7% (75)**, **JULIO CESAR S. DE PAULO (TSJ) 10,7% (56)**, RAFAEL CARPENA (TPA) 12,2% (41), **EDUARDO CABRAL (TPA) 12,7% (126)**, **LUIZ AUGUSTO RAMOS (TPH) 12,8% (109)**.
- Controle × tratamento (`monitoria_experimento` dez26: 28 T × 22 C; dias úteis; pós = 02–17/12; pré = 18/11–01/12; 403 das 3.097 visitas de hoje sem braço): **T 36,6% (6.953/19.006) × C 33,5% (6.116/18.238)**; pré T 34,0% × C 32,6%. **DiD = +1,7 p.p.** (ontem +1,5). Hoje: T 417/1.403 = 29,7% × C 326/1.291 = 25,3% (**T−C +4,5**). Com aviso (02–10/12): T 37,9% × C 34,2%, DiD **+2,3**; sem aviso (11–17/12): T 34,6% × C 32,4%, DiD **+0,8** (ontem +0,0).
- **Significância (calculada hoje, cluster por supervisor: variação pós−pré de cada supervisor com ≥30 visitas, 23 T × 21 C, permutação 20.000):** 02–17/12 DiD +1,45 p.p., EP 1,53, **p = 0,34**; 02–10/12 +1,81, EP 1,75, **p = 0,30**; 11–17/12 +0,66, EP 1,99, **p = 0,74**. **Nenhum é significativo** → efeito do aviso **não comprovado**.

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão (T×C) | DiD 02–17/12 + permutação por supervisor | +1,7 p.p. (visitas) / +1,45 (supervisor), p = 0,34 | **sem dado suficiente** (não significativo) |
| H2 "sem check-in" tem maior efeito | não reavaliado | sem dado | **sem dado** |
| H3 justificativa só registro foi certa | não reavaliado | sem dado | **sem dado** |
| H4 alto volume + baixa conversão = visita de fachada | EDUARDO CABRAL (TPA), 5 dias | 642 vis., 88 pedidos, **13,7%**; hoje 126 vis., 12,7% | **confirmada** |
| H5 TPA persistente abaixo do Brasil | TPA × Brasil | 5 dias 20,3% × 33,3% (gap 13,0 p.p.); hoje 14,8% × 27,4% | **confirmada** |
| H6 gap de TPA = 2 supervisores | TPA 5 dias | EDUARDO + LEANDRO: 1.014 vis., 119 pedidos, **11,7%**; resto de TPA: 944 vis., 278 pedidos, **29,4%** | **confirmada** (e hoje o resto de TPA também caiu: 18,0%, 32/178) |
| H7 ganho vem de supervisores já bons | DiD por faixa pré | não calculado | **sem dado** |
| H8 sem TPA o tratamento ganha mais | não reavaliado hoje | sem dado novo (ontem refutada: +0,2) | **sem dado** (mantém refutada) |
| H9 dia sem aviso derruba o tratamento | T−C 17/12 (5º dia sem aviso) | +4,5 p.p. | **refutada** (mantida) |
| H10 o experimento não mede o aviso porque o aviso não sai | DiD com × sem aviso | +2,3 × +0,8 | **confirmada em parte** (efeito maior nos dias com aviso, mas p = 0,30 com e 0,74 sem) |
| H11 MCD/TPH caem por poucos supervisores | 3 piores × resto (MCD+TPH, 5 dias) | 3 piores: LUIZ AUGUSTO, PRISCILA, GERENTE TPH = 1.073 vis., **20,7%**; resto de MCD/TPH: 3.149 vis., **30,3%** | **parcial**: concentra a queda, mas o resto (30,3%) também fica 3 p.p. abaixo do Brasil (33,3%) |
| H12 efeito só quando o supervisor recebe ENVIADO | permutação por supervisor, com × sem aviso | +1,81 (p = 0,30) × +0,66 (p = 0,74) | **sem dado suficiente** (não dá para separar por supervisor-dia: 0 ENVIADO desde 11/12) |
| H13 LUIZ AUGUSTO, PRISCILA e GERENTE TPH = "TPA de TPH" | conversão dos 3 hoje × resto de MCD/TPH hoje | **15,6% (33/212)** × **23,2% (116/499)**; 5 dias 20,7% × 30,3% | **confirmada**: a 30,3% eles dariam 325 pedidos em vez de 222 = **+103 em 5 dias** (~21/dia, +0,6 p.p. no Brasil) |

Novas (máx. 2):
- **H14 — JULIO CESAR S. DE PAULO (TSJ) é caso persistente, não ruído de um dia.** Fato: 3,2% em 16/12 (1/31) e 10,7% hoje (6/56) = 7 pedidos em 87 visitas (8,0%) nos dois dias; no 5 dias 23,6% (65/276) × resto de TSJ 42,3% (571/1.351). Teste: conversão dele em 18/12; confirmada se < 20% com ≥ 30 visitas.
- **H15 — A queda de 14/12 → 17/12 (39,4% → 27,4%) é geral, não de poucos supervisores.** Fato: T e C caem juntos (T 39,1% → 29,7%; C 40,7% → 25,3%) e quase todas as filiais estão abaixo da média de 5 dias hoje. Teste: tirar TPA/TPH/MCD e comparar 14/12 × 17/12 nas outras 8 filiais; se cair ≥ 8 p.p. também lá, a causa é de calendário/mercado (fim de ano), não de rota. Hoje: **sem dado** (só agregado por filial: TCV 42,3 × 5d 45,7; TBL 32,8 × 38,8; TBE 25,7 × 36,9; ABC 30,3 × 39,2).

### 4) Ajustes recomendados (só recomendação — não mudei envio, regra nem cota)
- **Aviso real ao supervisor: religar só vale se o efeito for provado.** Número: DiD +1,45 p.p. com p = 0,34 (+0,66, p = 0,74 sem aviso); × ~1.660 visitas/dia do braço T ≈ 24–38 pedidos/dia **se** o efeito for real. Com 1 dia útil de meta, o ganho não altera o resultado de 18/12; vale para janeiro com teste de poder (hoje 23 T × 21 C não detecta +2 p.p.).
- **Cota barrando o que é mais útil:** `CEREBRO:*` 4 de 4 barrados e cobrança do plano 32 de 43 (74%). Priorizar na cota os supervisores com conversão < 15% hoje: VINICIUS (MCD, 2,9%), LEANDRO (TPA, 10,7%), JULIO CESAR (TSJ, 10,7%), EDUARDO (TPA, 12,7%), LUIZ AUGUSTO (TPH, 12,8%).
- **TPA: contato direto do gerente com EDUARDO CABRAL e LEANDRO AVILA.** 1.014 visitas a 11,7% em 5 dias; a 29,4% (resto de TPA) = **+180 pedidos** em 5 dias (~36/dia, +1,1 p.p. no Brasil).
- **TPH: rota de LUIZ AUGUSTO, PRISCILA e GERENTE TPH** (+103 pedidos em 5 dias, H13).
- **TSJ: conferir JULIO CESAR S. DE PAULO** (H14) — 2 dias seguidos abaixo de 11%.
- **MCD: conferir VINICIUS C. DO NASCIMENTO** — 1 pedido em 35 visitas hoje (dia único; confirmar em 18/12 antes de agir).
- **Investigar o ERRO de `VENDEDOR:foco` (85%)** e a cobrança (7 ERRO): gravar o motivo do erro em `monitoria_envios`; hoje não há como saber a causa.
- **Corrigir** plano de TPA em `plano_acao_dia`, limpar as 19 `ENVIANDO`, conferir por que o jogo não roda desde 10/12 e `monitoria_eventos` (parado em 10/12).
- **Ressalva de leitura:** a leitura de ontem (19:20) usou o dia incompleto (2.311 visitas; 34,1%) e o dia fechou em 29,3%; o fechamento tardio puxa a conversão para baixo. Comparar só dias fechados.

---

## 📅 16/12/2026 (leitura ~19:20 SP; `fato_visita` do dia: 2.311 visitas, abaixo dos ~3.600 de dia cheio → dia incompleto; 15/12 fechou cheio com 3.659)

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — aviso real quase não saiu: `VENDEDOR:foco` 4 ENVIADO, 15 ERRO** (ontem 1 / 18; 14/12 0 / 20). Supervisores/gerentes: **78 SOMBRA** (`pulso_1130` 46, `compromisso` 23, `zerados_14h` 9) + 40 EVENTO só registro, **0 ENVIADO**. Supervisores do tratamento sem aviso real há **4 dias úteis** (11, 14, 15, 16/12). **`bloqueados_1530` = 0 hoje** (ontem 42): a regra não gerou linha. Causa do ERRO/SOMBRA/ausência: sem dado.
- 🔴 **Cobrança do plano (`planos_cobranca`): 5 ENVIADO, 31 BLOQUEADO_COTA, 6 ERRO** (ontem 5 / 32 / 6; 14/12 3 / 29 / 9). Cota barra 31 de 42 (74%) — a cobrança não chega a ~3 em cada 4 supervisores.
- ✅ `PLANO:escalacao_gerente`: 1 ENVIADO (ontem 1 ERRO).
- 🔴 **Jogo (`jogo_envios`): última linha em 10/12** (31 ENVIADO). Nada em 11, 14, 15, 16/12. Se houve jogo, não rodou; se não houve, sem dado para afirmar.
- 🔴 **`plano_acao_dia` sem TPA** (14, 15, 16/12: as mesmas 10 filiais; TPA ausente).
- 🔴 **19 linhas presas em `ENVIANDO`** (a mais antiga 26/11), nenhuma resolvida.
- ✅ `bot_msgs` hoje: 120 "pronta" + 29 figurinhas, 162 mensagens recebidas (ontem 239 / 42 / 310); canal de atendimento funciona.

### 2) Resultado do dia
- Conversão Brasil hoje: **789/2.311 = 34,1%** (dia incompleto). **15/12 (dia cheio): 1.270/3.659 = 34,7%** — o parcial de 13h (30,0%) subestimava; o dia cheio ficou abaixo dos 39,4% de 14/12. Últimos 5 dias úteis (10, 11, 14, 15, 16/12): **6.035/16.449 = 36,7%**. Faltam **13,3 p.p. para 50%** com 2 dias úteis (17 e 18/12): meta de 50% **não será atingida**; o teto realista é o patamar de 35–39%.
- Por filial hoje: TCV 50,0% (218), TBE 44,8% (163), TBL 43,4% (242) … MCD 27,9% (165), TCG 25,2% (103), TPH 23,6% (453), **TPA 20,6% (252)**. Em 5 dias: TCV 48,5%, TBL 47,0%, ABC 43,1% … TCG 31,1%, TPH 30,0% (3.059 vis.), MCD 29,3%, **TPA 23,2% (1.885)**.
- Por supervisor hoje (≥15 vis.): topo GABRIEL GIROTO (TCV) 56,9% (72), KLEBERSON B. LIDUARIO (TBL) 53,8% (39), GIANI GREGOLIN (TCV) 50,7% (67), HAMILTON R. S. MENDES (TBE) 51,2% (43). Fundo: **JULIO CESAR S. DE PAULO (TSJ) 3,2% (31)**, GERENTE TPH 8,0% (25), **EDUARDO CABRAL S. DA SILVA (TPA) 8,1% (74)**, ALYFER P. MENDES (MCD) 12,5% (16), LUIZ AUGUSTO RAMOS (TPH) 12,8% (94), EDI CARLOS MEIRA (TPH) 16,7% (48), PRISCILA A. D. N. STRAPASSON (TPH) 17,4% (69), RAFAEL S. CARPENA (TPA) 17,8% (45), LEANDRO AVILA XAVIER (TPA) 18,9% (37).
- Controle × tratamento (`monitoria_experimento` dez26: 28 T × 22 C; pós = 02–16/12 úteis sem 05/12; pré = 18/11–01/12 úteis): Tratamento **37,6%** (6.400/17.020) × Controle **34,7%** (5.714/16.486); pré T 34,0% (4.981/14.651) × C 32,6% (4.865/14.927). **DiD = +1,5 p.p.** (15/12: +1,1). Dia a dia T−C (p.p.): 08 +7,9 · 09 +3,6 · 10 +3,7 · 11 −2,2 · 14 −1,6 · 15 +3,9 · **16 +6,5** (T 37,6 × C 31,1; 994 × 972 vis.). Significância (cluster por supervisor) **não calculada → não comprovado**.

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão (T×C) | DiD 02–16/12 | +1,5 p.p. (T 37,6 × C 34,7; pré 34,0 × 32,6) | **sem dado suficiente** (sem significância por supervisor) |
| H2 "sem check-in" tem maior efeito | não reavaliado | sem dado | **sem dado** |
| H3 justificativa só registro foi certa | não reavaliado | sem dado | **sem dado** (segue confirmada do dia 08) |
| H4 alto volume + baixa conversão = visita de fachada | EDUARDO CABRAL (TPA), 5 dias | 626 vis., 90 pedidos, **14,4%**; hoje 74 vis., 8,1% | **confirmada** |
| H5 TPA persistente abaixo do Brasil | TPA × Brasil | 5 dias 23,2% × 36,7% (gap 13,5 p.p.); hoje 20,6% × 34,1% | **confirmada** |
| H6 gap de TPA = 2 supervisores | TPA 5 dias | EDUARDO + LEANDRO: 970 vis., 127 pedidos, **13,1%**; resto de TPA (ROGERIO 39,9%, ANDERSON 30,0%, RAFAEL 29,0%, DOUGLAS 2 de 9): 915 vis., **34,0%** | **confirmada** |
| H7 ganho vem de supervisores já bons | DiD por faixa pré | não calculado | **sem dado** |
| H8 sem TPA o tratamento ganha mais | DiD sem TPA, 02–16/12 | pós T 39,8% (5.936/14.903) × C 36,8% (5.158/14.002) = +3,0; pré T 36,0% × C 33,2% = +2,8 → DiD **+0,2 p.p.** | **refutada** (reconfirmada: vantagem do T sem TPA já existia antes do aviso) |
| H9 dia sem aviso derruba o tratamento | T−C nos dias sem aviso de supervisor | 11/12 −2,2; 14/12 −1,6; 15/12 +3,9; 16/12 +6,5 | **refutada** (2 dos 4 dias sem aviso têm T bem acima de C; oscilação ±4 p.p. é ruído de dia) |
| H10 o experimento não mede o aviso porque o aviso não sai | DiD com aviso (02–10/12) × sem aviso (11–16/12) | com aviso: T 37,9% × C 34,2% = +3,7 → DiD **+2,3** vs. pré +1,4; sem aviso: T 37,0% × C 35,6% = +1,4 → DiD **+0,0** | **confirmada em parte**: o efeito aparece só nos dias com ENVIADO e some sem aviso; ainda sem teste de significância |
| H11 MCD/TPH caem por poucos supervisores | MCD+TPH 5 dias: 3 piores × resto | 3 piores por conversão com volume (LUIZ AUGUSTO 22,5%, PRISCILA 22,6%, GERENTE TPH 23,0%): 1.019 vis., **22,6%**; resto: 3.146 vis., **32,1%** (Brasil 36,7%). Os 3 nomeados ontem (TIAGO 28,2%, ALLISON 43,2%, JONATHAN 29,2%) **não** são os piores | **parcial**: 3 supervisores concentram a queda, mas o resto de MCD/TPH também fica 4,6 p.p. abaixo do Brasil; os nomes da H11 de ontem eram ruído de manhã |

Novas (máx. 2):
- **H12 — O efeito do aviso aparece só quando o supervisor recebe ENVIADO.** Fato: DiD +2,3 p.p. com aviso e +0,0 sem. Teste: DiD por supervisor-dia com `ENVIADO` × sem, com erro-padrão agrupado por supervisor (e teste de permutação do braço). Hoje: **sem dado** (só agregado calculado).
- **H13 — LUIZ AUGUSTO, PRISCILA e GERENTE TPH (TPH) são o "TPA de TPH".** Teste: levar os 3 a 32% (o resto de MCD/TPH) e medir pedidos ganhos. Hoje: seriam **+98 pedidos em 5 dias** (1.019 × 32,1% = 327 contra 230) — ~20/dia, +0,6 p.p. no Brasil. Veredito amanhã: conversão dos 3 em 17/12.

### 4) Ajustes recomendados (só recomendação — não mudei envio, regra nem cota)
- **Religar o aviso real ao supervisor do tratamento** (78 SOMBRA, 0 ENVIADO há 4 dias úteis). Número: DiD +2,3 p.p. com aviso e +0,0 sem; × ~1.660 visitas/dia do braço T = ~38 pedidos/dia (efeito ainda sem significância).
- **Investigar por que `bloqueados_1530` não gerou nenhuma linha hoje** (ontem 42) e por que `VENDEDOR:foco` tem 15 ERRO de 19 (79%).
- **Cota barrando a cobrança** (31 de 42, 74%; no dia 10/12 foram 0 barrados): priorizar os supervisores com conversão abaixo de 20% hoje (EDUARDO, LEANDRO, RAFAEL em TPA; LUIZ AUGUSTO, EDI, PRISCILA em TPH; JULIO CESAR em TSJ).
- **TPA: contato direto do gerente com EDUARDO CABRAL e LEANDRO AVILA.** 970 visitas a 13,1% em 5 dias; levar os dois a 35% = +213 pedidos (~43/dia, +1,3 p.p. no Brasil). Aviso genérico não funciona neles.
- **TSJ: conferir JULIO CESAR S. DE PAULO** — 3,2% em 31 visitas hoje (1 pedido), diferente do resto de TSJ (38,6%). Dia único: confirmar com 17/12 antes de agir.
- **TPH: rota dos 3 supervisores da H13** (22,6% × 32,1% do resto). 
- Corrigir plano de TPA em `plano_acao_dia`, limpar as 19 `ENVIANDO` e conferir por que o jogo não roda desde 10/12.
- **Ressalva de leitura:** relatórios feitos no meio do dia (13h) trouxeram conversão 4–5 p.p. abaixo do dia cheio e nomes de supervisores diferentes; só usar supervisor com dia fechado.

---

## 📅 15/12/2026 (leitura ~13:10 SP; `fato_visita` do dia parcial: 2.086 visitas, dia cheio ~3.600–3.800)

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — quase nenhum aviso real: 1 ENVIADO, 18 ERRO** (todos `VENDEDOR:foco`, matinal do vendedor). Ontem: 0 ENVIADO, 20 ERRO. Os 131 avisos de supervisor/gerente (`pulso_1130` 43, `bloqueados_1530` 42, `compromisso` 24, `zerados_14h` 22) ficaram em **SOMBRA** (ontem 128); 41 EVENTO só registro. Supervisores do tratamento seguem **sem aviso real há 3 dias úteis** (11, 14, 15/12). Causa do ERRO/SOMBRA: sem dado.
- 🔴 **Falha — `PLANO:escalacao_gerente`: 1 ERRO** (vendedor 1168, TPA, plano vencido 14/12).
- 🔴 **Cobrança do plano (`planos_cobranca`) hoje: 5 ENVIADO, 32 BLOQUEADO_COTA, 6 ERRO** (ontem 3 / 29 / 9; dia 10/12: 47 ENVIADO, 0 barrados). Barrado pela cota = cobrança não chega a ~7 em cada 8 supervisores.
- 🔴 **Jogo (`jogo_envios`): última linha em 10/12** (31 ENVIADO). Nada em 11, 14 e 15/12. Se há jogo, não rodou; se não há, sem dado para afirmar.
- 🔴 **`plano_acao_dia` sem TPA** (08–15/12: sempre as mesmas 10 filiais, TPA ausente).
- 🔴 **19 linhas presas em `ENVIANDO`** (a mais antiga de 26/11), nenhuma resolvida.
- ✅ `bot_msgs` hoje: 231 respostas "pronta" + 41 figurinhas, 300 mensagens recebidas; canal de atendimento funciona.

### 2) Resultado do dia
- Conversão Brasil hoje (parcial, manhã): **625/2.086 = 30,0%**. Ontem (14/12, dia cheio): **1.429/3.630 = 39,4%** (melhor dia da série). Últimos 5 dias úteis (09,10,11,14,15/12 com o parcial): **6.023/16.410 = 36,7%**. Faltam 13,3 p.p. para 50% em 18/12 (3 dias úteis: 16, 17, 18).
- Por filial hoje (parcial): TBE 41,1%, TBL 40,9%, TCV 36,1% … TPH 23,9% (376 vis.), **TPA 21,1% (266)**, **MCD 16,3% (129)**. Ontem: topo TCV 54,2%, TSJ 47,4%, ABC 47,3%; fundo MCD 30,3%, TPH 30,8%, TPA 26,1%.
- Por supervisor hoje (≥15 vis.): topo SERGIO LOPES DE OLIVEIRA (TBL) 60,9% (46), KLEBERSON B. LIDUARIO (TBL) 55,9% (34), IVONEI P. DE MOURA (ABC) 50,9% (53). Fundo: **LEANDRO AVILA XAVIER (TPA) 4,0% (50)**, ALESSANDRO J. LOPES (API) 5,6% (18), TIAGO M. OTAVIANO (MCD) 7,4% (27), ALLISON A. F. M. PINHEIRO (TPH) 8,3% (24), MARCIO R. S. BATISTA (ABC) 8,6% (35), **EDUARDO CABRAL S. DA SILVA (TPA) 10,5% (86)**, JONATHAN FERNANDES (TPH) 12,2% (41).
- Controle × tratamento (`monitoria_experimento` dez26, 28 T × 22 C; pós = 02–14/12 sem 05/12; pré = 18/11–01/12): Tratamento **37,6%** (14.367 vis.) × Controle **35,1%** (14.014); pré T 34,0% × C 32,6%. **DiD = +1,1 p.p.** (11/12: +1,7; 10/12: +2,1 — caindo). Dia 14/12 isolado: T 39,1% × C 40,7% (**T < C**). Hoje parcial: T 31,8% × C 30,7%. Significância não recalculada (sem dado; último p=0,425) → **não comprovado**.

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão (T×C) | DiD desde 02/12 | +1,1 p.p. (T 37,6 × C 35,1; pré 34,0 × 32,6); 14/12 T 39,1 < C 40,7 | **sem dado suficiente** (efeito encolhendo, sem significância) |
| H2 "sem check-in" tem maior efeito | não reavaliado | sem dado | **sem dado** |
| H3 just. só registro foi certo | não reavaliado | sem dado | **sem dado** (segue confirmada do dia 08) |
| H4 alto volume + baixa conversão = visita de fachada | EDUARDO CABRAL (TPA), 5 dias | 651 vis., **13,8%**; hoje 86 vis., 10,5% | **confirmada** |
| H5 TPA persistente abaixo do Brasil | TPA × Brasil, hoje e ontem | hoje 21,1% × 30,0%; ontem 26,1% × 39,4% (gap 13,3 p.p.) | **confirmada** |
| H6 gap de TPA = 2 supervisores | TPA 5 dias | EDUARDO + LEANDRO: 1.019 vis., **12,8%** (13,8 e 10,9); resto: ROGERIO 39,4% (371), ANDERSON 30,8% (279), RAFAEL 32,0% (194) | **confirmada** |
| H7 ganho vem de supervisores já bons | DiD por faixa pré | não calculado | **sem dado** |
| H8 sem TPA o tratamento ganha mais | DiD sem TPA | pós T 40,0 × C 37,3 = +2,7; **pré T 35,9 × C 33,2 = +2,7** → DiD **0,0 p.p.** | **refutada**: a vantagem do T sem TPA já existia antes do aviso (sorteio desbalanceado, não efeito) |
| H9 dia sem aviso derruba o tratamento | T−C em 14/12 (0 ENVIADO a supervisor) | −1,6 p.p. (vs. +1,1 médio) | **sem dado** (1 dia; ruído de um dia não separa) |

Novas (máx. 2):
- **H10 — O experimento não mede efeito do aviso porque o aviso não está saindo.** Fato: supervisores recebem SOMBRA, não ENVIADO, desde 11/12. Teste: DiD pós restrito aos dias 02–10/12 (com ENVIADO) × 11–15/12 (sem). Hoje: **sem dado** (só calculei o agregado, DiD +1,1). Se dias sem aviso têm DiD ≈ 0, o efeito antes era real; se igual, era viés.
- **H11 — Conversão de MCD e TPH cai por poucos supervisores (como TPA).** Teste: 5 dias, MCD/TPH sem os 3 piores × com. Hoje: **sem dado** (começa a medir; hoje MCD 16,3% e TPH 23,9% parciais, piores supervisores TIAGO OTAVIANO 7,4%, ALLISON PINHEIRO 8,3%, JONATHAN 12,2%).

### 4) Ajustes recomendados (só recomendação — não mudei envio, regra nem cota)
- **Corrigir o envio `VENDEDOR:foco`** (18 ERRO hoje, 20 ontem): vendedores sem o matinal. Só 1 de 19 saiu.
- **Decidir sobre a SOMBRA dos avisos de supervisor** (131 hoje): com 3 dias úteis até 18/12, sem aviso real o tratamento não existe; e o DiD já caiu de +2,1 para +1,1 p.p.
- **Cota barrando a cobrança**: 32 de 43 (74%) hoje; no dia 10/12 foram 0 barrados e 47 enviados. Recomendo priorizar os 2 supervisores de TPA e os que têm vendedor <10% na fila de envio.
- **TPA: contato direto do gerente com EDUARDO CABRAL e LEANDRO AVILA** (hoje 136 visitas a ~8%; 5 dias 1.019 vis. a 12,8%). Levar os dois a 35% = ~+226 pedidos nos 5 dias (~45/dia). Aviso genérico não funciona nesses dois.
- **Rota em MCD hoje (16,3%)**: conferir TIAGO OTAVIANO (7,4%, 27 vis.) e CLEOMAR/VINICIUS antes do fechamento; dado parcial, confirmar com dia cheio.
- Corrigir plano de TPA em `plano_acao_dia`, limpar as 19 `ENVIANDO`, e conferir por que o jogo não roda desde 10/12.

---

## 📅 11/12/2026 (leitura ~16:35 SP; `fato_visita` do dia parcial: 3.035 visitas contra ~3.750 nos dias cheios)

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — 0 avisos reais enviados hoje a supervisores/gerentes.** `monitoria_envios` 11/12: 131 SOMBRA (`pulso_1130` 43, `bloqueados_1530` 40, `compromisso` 27, `zerados_14h` 21), 43 EVENTO SO_REGISTRO, **19 `VENDEDOR:foco` com ERRO** (enviados 07:30 SP), **0 ENVIADO**. Ontem: 109 ENVIADO + 22 ERRO. Causa do ERRO e do modo SOMBRA: sem dado (não medida aqui). Sem aviso ao tratamento, o experimento fica sem "tratamento" hoje.
- 🔴 **Falha — cobrança do plano (`planos_cobranca`) hoje: 0 ENVIADO, 31 BLOQUEADO_COTA, 11 ERRO** (ontem 47 ENVIADO, 0 barrados). Exemplo de ERRO: Victor Hugo e Julio Cesar (TSJ).
- 🔴 **Falha — jogo (`jogo_envios`): 0 linhas hoje** (ontem 31 ENVIADO). Pode ser ausência de jogo; sem dado para afirmar.
- 🔴 **`plano_acao_dia` sem TPA pelo 4º dia** (08–11/12: só 10 filiais; TPA ausente).
- 🔴 **19 linhas presas em `ENVIANDO`** (26/11 a 09/12), nenhuma resolvida.
- ⚠️ `bot_msgs` hoje: 123 "pronta" enviadas e 5 "bloqueado"; o canal de atendimento funciona.

### 2) Resultado do dia
- Conversão Brasil hoje (parcial): **1.020/3.035 = 33,6%**. Dia cheio anterior (10/12): 39,3%. Últimos 5 dias (07–11/12, incluindo o parcial): **7.760/21.171 = 36,7%**. Faltam 13,3 p.p. para 50% até 18/12.
- Por filial hoje (parcial): ABC 44,8%, TBE 42,0%, TCV 41,7%; fundo TCA 29,1%, **TPA 19,0% (399 vis.)**. Em 5 dias: TBL 49,3%, ABC 47,9%, TCV 46,8%; fundo MCD 30,8%, TPH 31,3% e **TPA 23,4% (2.183 vis.)**.
- Por supervisor hoje (≥15 vis.): topo SERGIO LOPES DE OLIVEIRA (TBL) 66,7% (24), IVONEI P. DE MOURA (ABC) 64,1% (92), NEIVA C. SERRA ISOPPO (TBE) 55,9% (59). Fundo: CRISTIANO R. MACHADO (TSJ) 0% (25), ELIENAY V. DA SILVA (TCG) 5,0% (20), **LEANDRO AVILA XAVIER (TPA) 9,3% (86)**, **EDUARDO CABRAL S. DA SILVA (TPA) 14,4% (146)**.
- Controle × tratamento (`monitoria_experimento` dez26: 28 T × 22 C; pós = 02–11/12 sem 05/12; pré = 18/11–01/12): Tratamento **37,4%** (12.693 vis.) × Controle **34,3%** (12.542); pré T 34,0% × C 32,6%. DiD = **+1,7 p.p.** (antes +2,1). **Hoje isolado (parcial) inverteu: T 32,9% × C 35,4%**, com 0 aviso enviado. Significância: não recalculada (sem dado; último p=0,425) → **não comprovado**.

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão (T×C) | DiD desde 02/12 | +1,7 p.p. (T 37,4 × C 34,3); hoje T < C sem aviso enviado | **sem dado suficiente** (sem significância; hoje parcial) |
| H2 "sem check-in" tem maior efeito | não reavaliado | sem dado | **sem dado** |
| H3 just. só registro foi certo | não reavaliado | sem dado | **sem dado** (segue confirmada do dia 08) |
| H4 alto volume + baixa conversão = visita de fachada | EDUARDO CABRAL (TPA), 5 dias | 801 vis., 14,1%; hoje 146 vis., 14,4% | **confirmada** (4º dia útil abaixo de 20%) |
| H5 TPA persistente abaixo do Brasil | TPA × Brasil, 5 dias | 23,4% × 36,7% (gap 13,3 p.p.); hoje 19,0% | **confirmada** |
| H6 gap de TPA = 2 supervisores | TPA 5 dias: EDUARDO + LEANDRO × resto | dois: 1.233 vis., **13,8%**; resto: 950 vis., **35,8%** (RAFAEL 40,8%, ROGERIO 36,8%, ANDERSON 30,7%) | **confirmada** (o resto de TPA está próximo da média Brasil) |
| H7 ganho do Cérebro vem de supervisores já bons | DiD por faixa de conversão pré | não calculado | **sem dado** |

Novas (máx. 2):
- **H8 — Retirando TPA, o tratamento ganha mais.** Pós 02–11/12 sem TPA: T 39,7% (11.067) × C 36,7% (10.612) = +3,0 p.p.; só TPA: T 21,7% × C 21,6% (+0,1). Hipótese: o aviso não move supervisores que convertem ~14%. Teste: DiD pré/pós sem TPA, com IC. Hoje: pós sem TPA = +3,0 p.p. (pré sem TPA **sem dado**).
- **H9 — Dia sem aviso derruba o tratamento.** Hoje T 32,9% × C 35,4% com 0 ENVIADO. Teste: comparar T−C nos dias com aviso (02–10/12) × dias sem aviso (11/12 e os próximos que falharem). Hoje: 1 dia só, parcial → **sem dado**.

### 4) Ajustes recomendados (só recomendação — não mudei envio, regra nem cota)
- **Restabelecer o envio hoje/amanhã**: 0 ENVIADO, 131 SOMBRA, 19 ERRO `VENDEDOR:foco`, cobrança com 11 ERRO e 31 barrados. Sem isso o experimento perde o braço tratado (T−C hoje = −2,5 p.p.).
- **TPA: tirar o foco da filial e ir em 2 supervisores** — EDUARDO CABRAL (146 vis. a 14,4% hoje) e LEANDRO AVILA (86 a 9,3%): 232 visitas a ~12%. Levar a 35% = ~+52 pedidos/dia. Aviso genérico não funcionou (H8); precisa de contato direto do gerente de TPA.
- **Corrigir a leitura de plano de TPA** (4 dias sem `plano_acao_dia`).
- **Limpar as 19 linhas `ENVIANDO`** presas desde 26/11.
- CRISTIANO R. MACHADO (TSJ, 0/25) e ELIENAY V. DA SILVA (TCG, 1/20): incluir na cobrança de amanhã (dia parcial; confirmar com o dia cheio).

---

## 📅 10/12/2026

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — 22 envios `CEREBRO` com status ERRO hoje** (5 `CEREBRO:gerente`, 6 `supervisor`, 11 `vendedor`) contra 84 ENVIADO e 0 ERRO ontem (98 ENVIADO). Causa do erro: sem dado (não medida aqui). Quem mantém o envio precisa olhar.
- 🔴 **Falha — `plano_acao_dia` sem TPA pelo 3º dia seguido** (08, 09 e 10/12: só 10 filiais; TPA ausente). TPA é a pior filial em conversão.
- 🔴 **Envios presos em `ENVIANDO`: 19 linhas** (desde 26/11; a mais nova 09/12, `bloqueados_1530` TIAGO MARTINES OTAVIANO, MCD). O de 08/12 também segue preso. Hoje nenhum novo.
- ⚠️ `PILOTO:compromisso`: 0 ENVIADO hoje (7 ADIADO_PRIORIDADE, 6 ADIADO_RODIZIO, 6 CONTROLE) — 3º dia sem sair. `bloqueados_1530` e `zerados_14h` ficaram 100% em SOMBRA (42 e 18).
- ✅ Piloto: 3 ENVIADO (`pulso_1130`), 72 SOMBRA, 21 CONTROLE, 27 adiados. Vendedor 19 ENVIADO, Plano 3 ENVIADO, EVENTO 47 SO_REGISTRO.
- ✅ Jogo (`jogo_envios`): 31 ENVIADO, 0 barrados (08/12: 7 + 6 BLOQUEADO_COTA).
- ✅ Cobrança (`planos_cobranca`): 47 ENVIADO, 0 barrados (08/12: 19 + 24 BLOQUEADO_COTA).

### 2) Resultado do dia
- Conversão Brasil hoje: **1.384/3.665 = 37,8%**. Últimos 5 dias úteis (04,07,08,09,10/12): **6.646/18.039 = 36,8%**. Faltam 13,2 p.p. para 50% até 18/12. (Obs.: 08/12 hoje lê 38,7%, o diário anterior registrou 37,0% — o `fato_visita` foi atualizado depois.)
- Por filial hoje (≥20 vis.): topo TCV 51,3%, TBL 48,8%, TCA 46,9%; fundo **TPA 25,1%**, MCD 28,9%, TPH 29,8%.
- Por filial 5 dias úteis: TBL 48,3%, TCV 47,7%, ABC 45,8% … TPH 30,3%, MCD 29,8%, **TPA 23,8%**.
- Supervisor hoje (≥15 vis.): topo KLEBERSON B. LIDUARIO (TBL) 69,6% (56), GESSANDRO SPEROTTO (TCV) 69,1% (110), IGOR R. DUARTE (TBL) 66,1% (62); fundo LEANDRO AVILA XAVIER (TPA) 14,1% (78), EDUARDO CABRAL S. DA SILVA (TPA) 15,5% (161), ALESSANDRO JUNIOR LOPES (API) 13,3% (15).
- Controle × tratamento (`monitoria_experimento` dez26, 25 sups T × 22 C; 02–10/12, sem 05/12): Tratamento **37,7%** (11.319 vis.) × Controle **34,2%** (11.382). Pré (18/11–01/12): T 34,0% × C 32,6%. DiD calculado agora = **+2,1 p.p.** (antes +1,8). Hoje isolado: T 40,1% × C 36,8%. Teste de significância: não recalculado (sem dado); o diário anterior dava p=0,425 → seguir tratando como **não comprovado**. Obs.: o Cérebro (84 enviados) é uma camada nova; `acao_pos_alerta` está nulo nos 84 (sem dado de ação).

### 3) Hipóteses
| # | Teste de hoje | Número | Veredito |
|---|---|---|---|
| H1 alerta aumenta conversão (T×C) | DiD desde 02/12 | +2,1 p.p. (T 37,7 × C 34,2; pré 34,0 × 32,6) | **sem dado suficiente** (direção positiva, sem significância) |
| H2 "sem check-in" é o alerta com maior efeito | não reavaliado hoje (exige `/api/monitoria-funil` dos 362 casos) | sem dado | **sem dado** |
| H3 just. só registro foi certo | idem | sem dado | **sem dado** (mantém confirmada do dia 08) |
| H4 alto volume + baixa conversão = "visita de fachada" | EDUARDO CABRAL (TPA), 161 vis. hoje | 15,5% hoje; vendedores dele 0–46% (10 rcas); nenhum alerta atinge o padrão | **confirmada em parte** (série dos 5 dias por supervisor não recalculada: sem dado) |
| H5 TPA persistente abaixo do Brasil | TPA × Brasil | 5d: 23,8% × 36,8% (gap 13,0 p.p.); hoje 25,1% × 37,8% (12,7) | **confirmada** (pior filial hoje e nos 5 dias) |

Novas (máx. 2):
- **H6 — O gap de TPA é de 2 supervisores (EDUARDO CABRAL 15,5% e LEANDRO AVILA 14,1%), não da filial toda.** ROGERIO DORNELLES (TPA) fez 47,3% (91 vis.) hoje, ANDERSON BOLTER 28,3%. Teste: por 5 dias, conversão de TPA sem esses dois × com. Hoje: **sem dado** (começa a medir).
- **H7 — Tratamento > controle também no 'Cérebro' (84 enviados hoje), mas o ganho vem de supervisores já bons.** Teste: DiD separado por supervisor com conversão pré >40% × ≤40%. **Sem dado** (recorte novo).

### 4) Ajustes recomendados (só recomendação — não mudei envio, regra nem cota)
- Investigar os 22 ERRO do `CEREBRO` hoje (0 ontem): se repetir amanhã, o tratamento perde cobertura e contamina o experimento.
- Corrigir leitura de plano de TPA (3 dias sem `plano_acao_dia`) — TPA 23,8% é a maior alavanca para a meta (2.225 vis. em 5 dias).
- Priorizar aviso/cobrança aos sup. LEANDRO AVILA XAVIER (14,1%) e EDUARDO CABRAL (15,5%, 161 vis.): juntos 239 visitas hoje a ~15%; levar a 35% = +~48 pedidos/dia.
- `PILOTO:compromisso`: 3º dia com 0 enviado; revisar prioridade da regra.
- Limpar as 19 linhas `ENVIANDO` presas (retry ou marcar ERRO) para não distorcer as contas de envio.

---

## 📅 08/12/2026

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — `plano_acao_dia` sem TPA hoje.** A varredura da noite leu plano de 10 das 11 filiais entre 06:02:59 e 06:03:05 (SP); TPA não tem linha para `data_ref='2026-12-08'`. `planos_cobranca` de TPA saiu mesmo assim hoje (2 BLOQUEADO_COTA), ou seja a cobrança rodou sobre plano desatualizado (ou sem plano) para essa filial.
- 🔴 **Falha — envio travado.** 1 linha em `monitoria_envios` ficou em `ENVIANDO` sem virar `ENVIADO`/`ERRO`: regra `PILOTO:bloqueados_1530`, destino TIAGO MARTINES OTAVIANO (MCD), `enviado_em` 16:36 (SP) — mais de 2h parado quando medido (19:19 SP), nunca reprocessado.
- ⚠️ `PILOTO:compromisso` enviou **0** hoje e **0** ontem: 100% dos gerados ficaram fora pela cota/rodízio/prioridade 2 dias seguidos (hoje: 11 ADIADO_RODIZIO + 4 ADIADO_PRIORIDADE + 7 CONTROLE = 22, 0 ENVIADO; ontem: 16+3+5=24, 0 ENVIADO). A regra existe mas, nas condições atuais de cota, nunca sai.
- ✅ Avisos gerais hoje (`monitoria_envios`): 51 ENVIADO, 52 CONTROLE, 55 ADIADO_RODIZIO, 4 ADIADO_PRIORIDADE, 46 SO_REGISTRO.
- ✅ Jogo (Champions, `jogo_envios` hoje): 7 ENVIADO, 6 BLOQUEADO_COTA.
- ✅ Cobrança do plano (`planos_cobranca` hoje): 19 ENVIADO, 24 BLOQUEADO_COTA.

### 2) Resultado do dia
- Conversão Brasil hoje (`fato_visita`, 08/12): **1.380/3.729 = 37,0%**.
- Conversão últimos 5 dias úteis (`/api/monitoria-funil`, janela que o próprio sistema usa): **33,6%** — ainda abaixo da base de 35% citada na meta; faltam 16,4 p.p. para 50% até 18/12.
- Por filial hoje (visitou ≥20): topo TBL 46,0%, ABC 46,5%, TSJ 45,1%, TCV 44,9%; fundo MCD 26,0%, TPA 26,4%.
- Por filial últimos 5 dias úteis (02,03,04,07,08/12 — 05/12 descartado, `fato_visita` quase vazio nesse dia, 5 visitas no Brasil todo): fundo **TPA 21,7%** e MCD 26,1%; topo TBL 44,5% e TCV 43,2%.
- Por supervisor hoje (visitou ≥15): topo IGOR RODRIGUES DUARTE (TBL) 77,8% (72 vis.), IVONEI PEDRO DE MOURA (ABC) 60,8% (79 vis.); fundo ALYFER PEREIRA MENDES (MCD) 0% (22 vis., 0 pedido), ELIENAY VIANA DA SILVA (TCG) 5,6% (18 vis.).
- Grupo controle × tratamento (`monitoria_experimento`, período dez26, desde 02/12): Tratamento 36,3% (7.956 vis.) × Controle 33,0% (8.039 vis.) → efeito líquido (DiD) **+1,8 p.p.**, p=0,425, IC90% [-1,9; 5,5] → **sem efeito comprovado**; no ritmo atual faltam ~30 dias úteis de dado para provar.

### 3) Hipóteses
Primeira entrada do diário — não há hipótese anterior registrada. Começo pelas 3 que já estão embutidas no motor do MONITOR.IA (dou o veredito com o número de hoje) e proponho 2 novas.

| # | Hipótese | Teste de hoje | Número | Veredito |
|---|---|---|---|---|
| H1 | O alerta do MONITOR.IA (piloto, geral) aumenta a conversão do supervisor tratado vs controle | DiD Tratamento × Controle desde 02/12 | +1,8 p.p., p=0,425 (IC90% -1,9 a 5,5) | **sem dado suficiente** (faltam ~30 dias úteis) |
| H2 | Entre os alertas por evento, "sem check-in" é o que mais muda a conversão do vendedor citado no dia seguinte | conv_dia_alerta → conv_dia_seguinte, 362 casos | 31,5% → 32,3% (+0,8 p.p.) | **confirmada (efeito fraco)** — maior delta positivo da lista, mas pequeno (devolução tem +0,1 p.p. em 101 casos) |
| H3 | Virar "justifica_tudo" e "just_zero" só registro (sem enviar) foi certo porque o alerta não mudava a conversão | conv_dia_alerta → conv_dia_seguinte | justifica_tudo: 31,4%→31,1% (-0,3 p.p., 468 casos); just_zero: 28,7%→25,9% (-2,8 p.p., 69 casos) | **confirmada** |

Novas (com teste proposto):
- **H4 — Vendedor com volume alto de visitas e conversão muito baixa é "visita de fachada" (não tenta vender), não "zerado por falta de rota" — os alertas atuais (zerados_14h, sem_checkin) não pegam esse caso.** Exemplo de hoje: EDUARDO CABRAL SOARES DA SILVA (TPA) — 169 a 181 visitas/dia nos últimos 5 dias úteis, conversão 21,3%→21,5%→17,8%→15,4%→14,9% (caindo, nunca passou de 22%). Teste proposto: a partir de hoje, separar vendedores/supervisores com ≥100 visitas/dia e conversão <20% por ≥3 dias seguidos; acompanhar se algum alerta existente os atinge e se a conversão muda no dia seguinte. Hoje: **sem dado** (recorte novo, começa a acompanhar a partir de agora).
- **H5 — A filial TPA converte abaixo da média do Brasil de forma persistente, não é um dia ruim isolado — pede investigação de causa (mix de cliente/canal), não só cobrança de vendedor.** Teste: comparar conversão de TPA com a média Brasil, dia a dia, últimos 5 dias úteis. Número: TPA 21,7% vs Brasil 33,6% nos 5 dias (gap 11,9 p.p.); hoje isolado TPA 26,4% vs Brasil 37,0% (gap 10,6 p.p.) — TPA foi a filial mais baixa ou 2ª mais baixa em todos os 5 dias. Veredito: **confirmada** (persistente).

### 4) Ajustes recomendados (recomendação apenas — não mudei envio, regra nem cota)
- `PILOTO:compromisso`: 0% de envio real 2 dias seguidos (0/22 hoje, 0/24 ontem, tudo barrado por cota/rodízio/prioridade) — revisar a prioridade dessa regra especificamente, porque hoje ela nunca vence o rodízio.
- EDUARDO CABRAL SOARES DA SILVA (TPA): candidato a um alerta específico de "alto volume, baixa conversão" — nenhum alerta hoje cobre esse padrão (169-181 visitas/dia, conversão caindo de 21,3% para 14,9% em 5 dias).
- TPA e MCD (21,7% e 26,1% nos últimos 5 dias úteis, as duas piores filiais do Brasil): checar se o padrão é de mix/canal de cliente antes de redirecionar conteúdo de aviso ou cobrança — investigar causa primeiro.
- Envio travado (TIAGO MARTINES OTAVIANO, MCD, `bloqueados_1530`) e falta de `plano_acao_dia` de TPA hoje são falhas operacionais do cron, não de regra — sinalizar para quem mantém a varredura.
