# MONITOR.IA — Diário do Analista

Meta única até 18/12/2026: conversão de visita em pedido **35% → 50%** (Brasil, só varejo). Conversão = `visitou=1 AND converteu=1` sobre `visitou=1` em `fato_visita` (mesma definição de `/api/monitoria-funil`). Relatório novo sempre no topo. Fonte: D1 produção (`fato_visita`, `monitoria_eventos`, `monitoria_envios`, `jogo_envios`, `plano_acao_dia`, `planos_cobranca`, `bot_msgs`, `monitoria_experimento`), leitura via `wrangler d1 execute --remote` e `/api/monitoria-funil`. Sem dado = "sem dado"; nunca número inventado.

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
