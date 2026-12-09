# Estudo: o que influencia a venda (MONITOR.IA)

> Pedido do Vitório (09/12/2026): "quero algo da NASA... não quero pressa". O corte raso de 09/12 (11 indicadores do Campo x % da meta) fica só como ponto de partida, na seção 7.
> Este documento é o **plano vivo** do estudo: o método, o que já foi feito e os resultados. Fontes de cada dado: [CATALOGO_DADOS.md](CATALOGO_DADOS.md).

## 0. Para que serve (o sistema de acompanhamento)

Descobrir **o que os vendedores de sucesso já fazem**, para ajudar quem não faz a fazer, **antes** de o mês se perder:

1. **Vendedor:** recebe, antecipado, o que os melhores da carteira dele fazem e ele não está fazendo, com o cliente e o R$ em jogo.
2. **Supervisor:** vê o mesmo que o vendedor recebeu e é cobrado por acompanhar (o cérebro mede se ele agiu e se o vendedor mudou).
3. **Gerente:** enxerga tudo, filial e supervisores, e quem não reage.

É o ciclo que as empresas de vendas de ponta usam: **descobrir o comportamento que gera resultado → dizer ao vendedor o que fazer agora (prescrição) → acompanhar a execução em cascata → medir se mudou → aprender de novo**.

### As quatro camadas de análise

| Camada | Pergunta | Como |
|---|---|---|
| Descritiva | o que aconteceu? | painéis, metas, ranking (o que já existe) |
| Diagnóstica | por que aconteceu? | o que separa os melhores, dentro da mesma carteira; efeito dentro do próprio vendedor |
| Preditiva | o que vai acontecer? | quem vai fechar o mês abaixo do gatilho, qual cliente vai comprar, qual vai sumir |
| Prescritiva | o que fazer agora, e quanto vale? | a "próxima melhor ação" para cada vendedor e cliente, priorizada pelo R$ e pela chance de dar certo |

### O que há de mais moderno e entra no estudo

- **Uplift / efeito causal (causal ML):** não basta prever quem vai comprar; mede **quem compra por causa da ação** (visita, oferta, mensagem). Separa o cliente que compraria de qualquer jeito do que só compra se o vendedor agir. É o que evita gastar esforço onde não muda nada.
- **Double machine learning e efeito fixo do vendedor:** estimam o efeito de cada comportamento tirando o que é sorte, carteira ou filial.
- **Análise de sobrevivência (tempo até a recompra e até o cliente sumir):** o ciclo de compra de cada cliente vira uma curva de risco, não uma média.
- **Modelos de árvores com explicação (gradient boosting + SHAP):** previsão com o porquê de cada caso ("este vendedor está em risco por cobertura baixa e 3 clientes do ciclo vencidos").
- **Next Best Action + bandits:** o sistema testa variações de mensagem e de ação e aprende sozinho qual funciona melhor para cada perfil, ajustando todo dia (aprendizado por reforço leve).
- **Experimento sorteado (tratamento x controle):** a prova final de que a ação muda o resultado, já montado no laboratório do MONITOR.IA.

## 1. A pergunta

O que um vendedor faz (ou deixa de fazer) que **move** o resultado dele? E quanto cada coisa vale em R$, em clientes positivados e em mix?

São três perguntas diferentes, e cada uma pede um tipo de resposta:

| Pergunta | Resposta que serve | Uso |
|---|---|---|
| Quem bate meta é diferente em quê? | **associação** entre vendedores | retrato, ranking |
| Quando o **mesmo** vendedor melhora X, o resultado dele melhora? | **efeito dentro do vendedor** (ele contra ele mesmo) | o que cobrar de cada um |
| O que acontece hoje antecipa o resultado de amanhã ou do mês? | **previsão** (indicador de hoje → resultado depois) | alerta do cérebro antes do problema |

O corte de 09/12 respondeu só a primeira, e de forma rasa: comparou vendedores diferentes, entre filiais com metas e realidades diferentes.

## 2. O que vamos explicar (resultados) = as 4 metas da RV do vendedor

As 4 metas do vendedor Varejo (regra oficial em [simulador_rv/REGRAS_MODELO_ATUAL_E_ANALISE.md](../simulador_rv/REGRAS_MODELO_ATUAL_E_ANALISE.md)):

| Meta | Peso na RV | Realizado | Meta | Fonte |
|---|---|---|---|---|
| **Faturamento** | 40% (gatilho 85%) | faturado líquido | Meta (R$) | `gerot_vendedor_mes` |
| **Positivação** | 30% (independente) | clientes distintos com faturado | Meta de positivação (nunca "Meta clientes") | `gerot_vendedor_mes` |
| **Recorrência** | 20% (meta = 80% da lista GEROT) | positivados da pasta | meta da pasta | `gerot_recorrencia_pasta` (só nov/2026 em diante) |
| **Mix** | 10% | SKU por cliente | **não existe no D1** (só set/2026 no SQLite local) | `gerot_vendedor_mes` (realizado) |

Por isso o estudo explica **cada meta separadamente** e também o **R$ de RV** que o vendedor teria pela regra atual (motor do simulador_rv). Mix entra pelo realizado e pela evolução, porque a meta não existe. Recorrência no mensal só tem nov e dez; no diário, o ciclo de compra de cada cliente (`cliente_pedido_hist`) cobre de mai–ago em diante.

**Margem: fora do estudo** (Vitório, 09/12/2026: "esquece margem").

**Cuidados herdados do simulador_rv (já medidos lá):**
- Ago–Out: colunas promovidas (`meta`, `fat_liq`, `meta_pos`) vêm NULL; ler `COALESCE(col, json_extract(dados, '$."Meta (R$)"'))`.
- Ignorar linhas sintéticas com `|` no rca (~360 por mês em ago–out).
- Escopo: Varejo CLT (VJ e PET VJ), sem PJ, interno ou promotor.
- TBE e TCG são mono-Mondelez, com regra própria: analisar à parte.
- 14 carteiras (TPA, MCD e TPH divididas por gerente): comparar dentro da carteira.

## 3. Os candidatos a influência (inventário)

Cada família vira um conjunto de indicadores por vendedor-mês e, quando houver dado diário, por vendedor-dia. O período disponível limita o que dá para usar em cada nível.

| Família | Indicadores | Fonte (tabela) | Desde |
|---|---|---|---|
| Campo | eficiência, eficácia, 1º check-in, último checkout, tempo de visita, tempo de rota, hora do 1º pedido, pedidos após 18h, venda captada, venda sem visita, cobertura de PDV, carteira visitada | `gerot_campo_mes` | ago/2026 |
| Base de PDVs | nº de clientes na carteira, ativos, novos, inativos, cadastros | `gerot_cliven_carteira`, `gerot_cadastro_clientes`, `clube_carteira_cliente` | ago/2026 |
| Metas (as 4) | faturamento (R$), positivação, meta de clientes (Pos + Captação), meta ideal de captação; tamanho da meta contra M-1, 3M, A-1 e bench jul/25 — CONFIRMAR com o Vitório quais são as 4 | `gerot_vendedor_mes` (campo dados: ~80 indicadores por vendedor-mês), `gerot_metas_pna` | nov/2025 |
| Metas das indústrias (aceleradores/Top 5) | % por indústria, nº de indústrias batidas | `gerot_jbp_sku`, `gerot_batalha_carrinho` | ago/2026 |
| Mix do cliente | indústrias e SKUs por cliente, concentração, profundidade | `gerot_cliente_forn_mes`, `ceven_api_hist_cliente_forn_mes` | mai–ago/2026 |
| Mix do vendedor | indústrias/SKUs vendidos no total, amplitude do portfólio | idem | idem |
| Recorrência | ciclo de compra de cada cliente, % comprando no ciclo, clientes "sumidos" | `cliente_pedido_hist`, `gerot_recorrencia_clientes`, `gerot_rfv_clientes` | mai/2026 |
| Venda na visita x fora | pedido no dia da visita, venda sem visita, cliente comprou fora da rota | `fato_visita`, `gerot_campo_mes` | nov/2026 |
| Horário de lançamento | hora do 1º e do último pedido, distribuição no dia, concentração no fim do dia | `clube_pedido`, `gerot_horario`, `gerot_pedido_entrada` | nov/2026 |
| Justificativas | nº, motivo, justificativa em cliente que costuma comprar, justificativa de 0 min | `clube_justificativa` | set/2026 |
| Champions | gols, cartões, pênaltis, impedimentos, pedido na rota | `tv_lances` | set/2026 |
| Devolução | R$, nº, motivo, "não pediu" | `gerot_devolucao_motivo_vend`, `ceven_api_devolucoes` | ago/2026 |
| Supervisão | compromisso feito, RET do supervisor com o vendedor, alertas recebidos | `ceven_api_compromisso_vend`, `ceven_api_supervisores_ret`, `monitoria_envios` | nov/2026 |
| Uso do JOTA | perguntas feitas, plano recebido | `bot_msgs` | out/2026 |

## 4. Método

1. **Base de análise no D1** (feature store), gerada por script versionado e descrita no catálogo:
   - `analise_vendedor_mes`: 1 linha por vendedor-mês, todas as famílias acima, ago/2026 em diante.
   - `analise_vendedor_dia`: 1 linha por vendedor-dia, o que é diário, nov/2026 em diante.
   - `analise_cliente_visita`: 1 linha por cliente-visita, para "o que faz a visita virar pedido".

   Cada coluna com nome, unidade, fonte e regra de cálculo num dicionário.

2. **Higiene antes de qualquer conclusão:**
   - Tirar quem não tem rota ou meta, os vagos e os ocultos fora das médias.
   - Comparar dentro da filial, porque realidades e metas diferem.
   - Separar o indicador que é o próprio resultado. Cobertura de PDV e positivação contam a mesma coisa, então não vale dizer que uma explica a outra.

3. **Três análises, uma para cada pergunta da seção 1:**
   - **Associação:** correlação por ordem, dentro da filial, com intervalo de confiança.
   - **Efeito dentro do vendedor:** cada vendedor contra a própria média (efeito fixo de vendedor e de mês). Responde "quando ele melhora X, o resultado dele melhora?".
   - **Previsão:** modelo de árvores (gradient boosting). Indicadores da semana ou do mês **anterior** preveem o resultado **seguinte**. Validação por tempo: treina no passado e testa no mês seguinte, nunca misturando. A importância de cada indicador é medida por permutação: embaralho o indicador e vejo quanto a previsão piora.

4. **Interações:** cobertura vale mais em carteira grande? Eficácia vale mais com mix alto? Horário importa em filial de capital? O modelo de árvores mostra isso; confirmo com cortes simples.

5. **De número para R$:** cada efeito traduzido em quanto vale um passo, por exemplo "+10 pontos de cobertura = +R$ X por mês e +Y clientes". Isso vira a pontuação mista e o incentivo do cérebro.

6. **Prova:** o que sair daqui é testado no campo, com o experimento sorteado (tratamento x controle) do MONITOR.IA, antes de virar regra.

## 5. Limites conhecidos

- **Histórico curto:** mensal de ago a nov (4 meses fechados, ~450 vendedores) e diário só desde 12/11. Dá para efeito dentro do vendedor no mensal e previsão no diário. Sazonalidade anual só em 2027.
- **Mudanças de equipe:** a troca de supervisor em 08/12 (62 trocas) muda a comparação por equipe; o estudo usa a árvore de cada mês.
- Indicador com menos de 70% de cobertura nos vendedores entra marcado, e não pesa na conclusão.

## 6. Andamento

| Etapa | Situação |
|---|---|
| Inventário das fontes (seção 3) | feito em 09/12 |
| `analise_vendedor_mes` + dicionário | a fazer |
| `analise_vendedor_dia` | a fazer |
| `analise_cliente_visita` | a fazer |
| Associação dentro da filial | a fazer |
| Efeito dentro do vendedor | a fazer |
| Previsão com validação por tempo | a fazer |
| Tradução em R$ e pontuação | a fazer |
| Teste no experimento | a fazer |

## 7. Corte inicial (09/12/2026, raso: só associação entre vendedores, 11 indicadores do Campo)

1.784 vendedor-mês (ago–nov). Correlação por ordem com % da meta de faturamento e de positivação:

| Indicador | Faturamento | Positivação |
|---|---|---|
| Cobertura de PDV | 0,40 | 0,64 (mede quase o mesmo que a positivação) |
| Eficácia | 0,25 | 0,41 |
| Carteira visitada | 0,19 | 0,11 |
| Eficiência | 0,17 | 0,11 |
| Pedidos após 18h | 0,15 | 0,14 |
| Hora do 1º pedido | −0,11 | −0,19 |
| Tempo de rota, 1º check-in, último checkout, tempo de visita | 0,04 a 0,08 | ≈ 0,1 |
| % venda sem visita | 0,00 | −0,06 |

Não serve para decidir nada sozinho: compara vendedores de filiais diferentes e não separa causa de coincidência.

## 8. Cláusula pétrea: a visita não se negocia (Vitório, 09/12/2026)

Nenhuma conclusão do estudo pode recomendar visitar menos. O estudo mede **o que fazer melhor dentro da visita**, nunca se ela vale.

**Justificativas seguidas do mesmo cliente** (≥2 dias com justificativa desde o último pedido, últimos 45 dias, medido em 09/12):

| Seguidas | Clientes |
|---|---|
| 2 | 9.597 |
| 3 | 1.737 |
| 4 ou mais | 766 |

Por filial: TPH 2.660 · TPA 1.902 · TSJ 1.310 · TBE 1.073 · API 1.055 · TBL 1.001 · MCD 928 · ABC 865 · TCV 579 · TCG 365 · TCA 360.
Motivo mais recente mais comum: responsável pela compra ausente (4.894), cliente sem interesse (2.492), não deu tempo de visitar (802), pedido anterior não entregue (570).

Vira sinal do cérebro: 2 seguidas → vendedor; 3 → supervisor; 4+ → gerente.

## 9. Aprendizado de máquina: claro, medido e melhorando

O nome é **aprendizado de máquina** (machine learning) com ciclo fechado:
1. **Prevê** (ex.: cliente com chance de não comprar hoje).
2. **Age** (o cérebro avisa vendedor → supervisor → gerente).
3. **Mede todo dia**: pontaria (acertou quem ia mal?), efeito do aviso (avisados x não avisados; uplift) e quem melhorou depois do toque.
4. **Reaprende** com o resultado e troca o peso dos sinais que não funcionam.

Métodos de dependência não linear e saneamento (vindos da conversa com o Gemini) entram na fase de análise: Chatterjee ξ, dCor, MIC, HSIC; base de cada PDV pelas últimas 5 visitas com `shift(1)` (sem vazamento); tempo de negociação líquido do nº de itens; saneamento das justificativas antes de tudo; segmentar AS / Varejo / CNAE (paradoxo de Simpson); separar converter (sim/não) de volume; SHAP para explicar.

## 10. Um sistema só (Vitório, 09/12/2026: "isso E aquilo, tudo é um contexto")

Uma única base por vendedor (dia e mês), gravada no D1, alimenta tudo:

- **Ficha do vendedor** (clique no nome): visitas, rota e cobertura, justificativas (e seguidas), recorrência, clientes há mais de 30 dias sem compra, as 4 metas e todos os indicadores do GEROT, metas das indústrias, horário dos pedidos, venda no dia da visita e fora dela, devolução, bloqueados e crédito, prospects, Liga, uso do JOTA e do +MIX, RET e compromisso do supervisor, planos de ação.
- **Estudo**: lê a mesma base e diz o que separa os bons dos fracos.
- **Cérebro**: lê a mesma base, avisa vendedor → supervisor → gerente.
- **Flag do Vitório + plano de ação obrigatório via JOTA**: gravado, com prazo; vira gabarito do aprendizado de máquina.
- **Medição**: antes e depois contra vendedores parecidos sem plano; placar na Central.

Ordem: (1) base por vendedor; (2) ficha + filtros na aba Estudos; (3) flag e plano de ação; (4) análises do estudo; (5) cérebro passa a ler a base.

## 11. Base por vendedor: construída e revisada (09/12/2026)

Tabela `analise_vendedor_mes` (ago–dez/2026, todos os vendedores) e visão `analise_vendedor_mes_modelo` (só Varejo VJ/PET VJ, ativo, meta ≥ R$10 mil, mês fechado, sem TBE/TCG). Script: `scripts/analise_vendedor_mes.sql`.

Revisão independente: **apta com ressalvas**. Corrigido: linhas sem meta/faturamento fora; escalas 0–1; % fat travado em 0–150%; alvos "bateu" das metas; mês do vendedor anterior (LAG) sem vazamento; justificativas antes de nov = sem dado (não zero).

Na visão de modelo: ago 215 vendedores, set 235, out 240, nov 245. Bateram faturamento: 75 / 139 / 175 / 151. Positivação: 49 / 57 / 110 / 87. Recorrência (desde set): 78 / 59 / 37.

Ressalvas abertas: canal é o de hoje (falta histórico mensal); pessoa pelo nome (Gestão de Equipe ainda não ligada); ~45 vendedores/mês ago–out com faturamento e sem pedido no histórico; amostra pequena (~1.000 vendedor-mês): conclusões fortes só no nível cliente-visita (próximo passo), e efeito de aviso só com grupo de comparação registrado.

## 12. O que já foi estudado antes e entra como hipótese a testar

**Apresentação CEVEN (Reunião de Gerentes, 18/09–out/2026):**
- Frequência quinzenal: só 26% dos clientes compram nas duas quinzenas; quem compra nas duas tem 20,7 SKUs contra 10,5 (mix quase dobra).
- Venda fora da rota no fechamento canibaliza: dos 5.577 clientes antecipados em 28–30/09, 90,5% zeraram na data oficial de outubro.
- Densidade da carteira: só 16 vendedores (5,2%) têm 200 clientes ou mais; média de 111 na carteira e 43 positivados.
- Drop size 9,5 SKUs e ticket R$ 800 (out); novos clientes: 18–21% dos cadastrados compram no mês.

**Estudo +MIX e dinheiro das ferramentas (out/2026, 300 vendedores):**
- Quartil que mais converte +MIX: 112,7% da meta de faturamento e R$ 1.775 de dinheiro no mês; quartil que menos converte: 96,3% e R$ 1.137.
- Champions: 25% melhores 117% fat / 113,6% pos (R$ 2.120); 25% piores 91,7% / 76% (R$ 1.104).
- Correlação de "uso do +MIX" (abrir a lista) com resultado ≈ 0: o que conta é converter a sugestão, não abrir.

Esses viram variáveis da base (quinzenas compradas, venda fora de rota no fechamento, densidade da carteira, conversão do +MIX, posição na Champions) e são testados com efeito fixo do vendedor: ver se o MESMO vendedor melhora no mês em que faz mais disso.

## 13. Primeiros achados por visita (18/11 a 01/12, 47 mil visitas planejadas, Varejo + AS)

Base `analise_cliente_visita`: cada cliente na rota do dia, com o histórico ANTERIOR ao dia. Descritivo (ainda sem controlar vendedor/filial).

**Ciclo de compra do cliente decide a visita:**

| Momento do cliente | Visitas | Comprou no dia | Ticket |
|---|---|---|---|
| Sem compra nos 90 dias | 11.322 | 7,9% | R$ 796 |
| Só 1 compra | 5.071 | 19,7% | R$ 520 |
| Cedo (< metade do ciclo) | 6.353 | 18,3% | R$ 2.306 |
| Quase vencendo | 6.976 | 29,4% | R$ 1.019 |
| **Vence (0,9 a 1,5 ciclo)** | 7.399 | **40,8%** | R$ 1.211 |
| Atrasado (até 3 ciclos) | 6.007 | 42,8% | R$ 1.604 |
| Muito atrasado | 4.149 | 31,3% | R$ 2.493 |

**Frequência (quinzenas com compra nos 90 dias) puxa conversão e mix:** 1 quinzena 20,1% e 6,5 SKUs; 4 quinzenas 34,2% e 8,1; 6 quinzenas 48,3% e 9,9 SKUs.

**Justificativas seguidas derrubam a compra:** nenhuma antes 26,5% compram no dia; 1 seguida 22,7%; 2 ou 3 seguidas 16,9%. Contando a semana seguinte, 33% (não é venda perdida só adiada).

**Recorrência da rota:** Quinzenal 27,6% compram na visita; Semanal 16,3%; 28 dias 19,1%; 21 dias 14,7%.

**Justificou hoje → comprou nos 7 dias:** 15,7% compraram nos 7 dias seguintes (quem não justificou: 19,4%).

Cuidados: descritivo; clientes atrasados também são clientes maiores (ticket maior); falta controlar vendedor, filial e canal (AS x Varejo) — próximo passo.

## 14. Mesmo vendedor contra ele mesmo (18/11 a 09/12, ~80 mil visitas; vendedores com 50+ visitas)

Pontos percentuais acima/abaixo da conversão média DO PRÓPRIO vendedor — tira o efeito "vendedor bom / carteira boa".

| Sinal | Varejo | AS | Leitura |
|---|---|---|---|
| Compra vencendo (0,9–1,5 ciclo) | **+12,2** | +5,7 | real: visitar no dia do ciclo converte mais |
| Atrasado (até 3 ciclos) | **+14,2** | +6,8 | real |
| Comprou cedo (< meio ciclo) | −8,3 | −2,1 | real |
| Sem compra nos 90 dias | −12,1 | −9,9 | real |
| 6 quinzenas compradas nos 90 dias | **+21,2** | +7,3 | real: frequência gera frequência |
| 1 quinzena | −4,6 | −4,1 | real |
| 2–3 justificativas seguidas | −1,3 a −2,4 | −4,2 a −4,7 | **fraco no Varejo**: a queda bruta (30% → 18%) vem mais de QUAIS vendedores justificam muito do que do cliente |
| Recorrência da rota (semanal x quinzenal) | ~0 | ~0 | **sem efeito**: a diferença bruta era composição de vendedor |

**O que isso muda:**
- O cérebro já usa o ciclo ("compra vence hoje") e agora tem a medida: +12 a +14 pontos no Varejo.
- Justificativas seguidas são sinal de **vendedor** (cobrança do supervisor), mais do que de cliente perdido — reforça a cláusula pétrea da visita.
- Recorrência da rota não explica conversão; não mexer nela por isso.

Ainda falta: o que o vendedor FAZ (tempo de visita, horário do check-in, conversão do +MIX, venda fora da rota) — com check-in só a partir de 30/11.

## 15. O que o vendedor faz: check-in, horário e tempo de visita (Varejo, 30/11 a 09/12, mesmo vendedor contra ele mesmo)

Check-in existe em ~68% das visitas planejadas (CEVEN Partner, desde 30/11).

| Ação | Pontos vs média do próprio vendedor |
|---|---|
| Visita com check-in | +2,5 |
| Cliente da rota sem check-in | −8,1 |
| Check-in até 8h | +2,4 |
| Check-in 9h–11h | +2,8 a +3,0 |
| Check-in 12h–14h | −0,3 a −1,7 |
| Check-in 15h | −3,6 |
| Check-in 16h | −6,6 |
| Check-in 17h em diante | −12,8 |
| Visita < 5 min | −12,3 |
| 10–20 min | +9,4 |
| 20–40 min | +18,0 |
| 40 min ou mais | +19,5 |

**Leitura honesta:**
- **CORREÇÃO 09/12/2026:** a primeira versão desta tabela deslocou o horário 3 horas (tratou a hora do check-in como UTC, mas o Clube já grava na hora local). Refeito com a hora certa, mesma base (todas as visitas com check-in, desvio da média do próprio vendedor). **O efeito da manhã é pequeno (+2 a +3 pontos até 11h); o que derruba é o fim do dia: −3,6 às 15h, −6,6 às 16h, −12,8 a partir das 17h.** O sinal útil não é "começar às 7h", é "não deixar cliente para o fim da tarde". Parte pode ser a ordem da rota (melhores clientes primeiro) — testar fixando o cliente.
- **Tempo de visita** tem causa reversa: tirar pedido demora. Não dá para dizer "fique mais tempo" sem separar; o sinal útil é a visita de menos de 5 min (passou e não vendeu).
- Horário = hora local gravada pelo Clube da Venda.

Ação candidata para o cérebro: avisar o supervisor quando o vendedor ainda tem muitos clientes da rota sem visita depois das 15h, e quando tem muitas visitas < 5 min.

## 16. +MIX e venda fora da rota (09/12/2026)

### +MIX (uso do app, `ceven_admin_acessos_mix_dia`)

**O uso despencou:** vendedores que abriram o +MIX no mês: ago 96 · set 30 · out 17 · nov 11 · dez 5. Antes de medir efeito, o problema é adoção.

Mesmo vendedor, meses com uso x sem uso, descontado o efeito do mês (set–nov, base do modelo, 13 vendedores que alternaram):

| | Meses | Faturamento (pts) | Positivação (pts) | Mix SKU/cliente |
|---|---|---|---|---|
| Sem uso | 25 | −3,6 | +0,5 | −0,33 |
| Com uso | 14 | +6,4 | −0,9 | +0,59 |

Leitura: no mês em que usa, o mesmo vendedor tem **+0,9 SKU por cliente e +10 pontos de faturamento**. Amostra pequena (13 vendedores); sem descontar o mês o sinal se inverte, porque o uso se concentrou em agosto (mês fraco para todos) — por isso o desconto do mês é obrigatório. Não dá para medir por visita: a base de visitas começa em 18/11, quando quase ninguém usava mais.

### Venda fora da rota (pedidos de 18 a 30/11 em clientes que não estavam na rota daquele dia)

Mediana: **53% do valor vendido é fora da rota do dia**. Quartis dos vendedores de varejo (nov, ≥ 20 pedidos):

| Quartil | % fora da rota | Faturamento nov | Positivação nov |
|---|---|---|---|
| 1 | 1–35% | 97,0% | 90,3% |
| 2 | 35–53% | 99,4% | 90,1% |
| 3 | 53–70% | 102,0% | 85,9% |
| 4 | 71–100% | 104,6% | 93,5% |

Leitura: vender fora da rota **não** está associado a resultado pior (o quartil que mais vende fora tem o melhor faturamento). Comparação entre vendedores (não intra), então pode ser perfil de carteira. Cuidado: "fora da rota" aqui inclui cliente da rota de outro dia que comprou por telefone/antecipou. A cobrança de rota continua (cláusula pétrea), mas o fora da rota não deve ser tratado como desvio.

Próximo: retomar a adoção do +MIX (cérebro pode cobrar quem parou de usar) e medir de novo em janeiro com grupo de comparação.

### 16b. +MIX medido pelos dois caminhos (09/12/2026, Vitorio: "o importante e vender o que esta na sugestao"; "tem que usar os dois")

Uso = abriu o +MIX no app (cliques, Admin) **ou** pediu "+mix" ao JOTA. Resultado = % dos clientes que compraram produto NOVO da lista (uso_pct do /mix). Varejo. Script: `scripts/estudo_mix_uso.mjs`.

| Mês | Grupo | Vendedores | Sugestão vendida | Fat | Pos |
|---|---|---|---|---|---|
| nov | só JOTA | 15 | 27,2% | 117,6% | 97,9% |
| nov | só app | 2 | 20,6% | 108,6% | 73,8% |
| nov | app e JOTA | 1 | 8,7% | 150,0% | 109,3% |
| nov | nenhum | 253 | 24,9% | 98,9% | 89,8% |
| out | só app | 4 | 30,7% | 133,5% | 238,1% |
| out | nenhum | 268 | 28,2% | 106,3% | 96,6% |
| dez (parcial) | só JOTA | 4 | 32,3% | 17,2% | 19,4% |
| dez (parcial) | nenhum | 277 | 25,1% | 19,5% | 20,1% |

Leitura:
- **Quase ninguém usa nenhum dos dois** (nov: 18 de 271 vendedores de varejo).
- **Mesmo sem abrir, 25% dos clientes compram algo novo da lista** — a lista acerta o que o cliente ia comprar. Por isso "sugestão vendida" sozinha não prova uso: o efeito do +MIX é a diferença sobre esses 25%.
- Quem pede pelo JOTA vende +2 a +7 pontos da sugestão acima de quem não usa e fatura mais (nov 117,6% x 98,9%), mas são 15 vendedores e entre vendedores (pode ser perfil). Ressalva: o pedido pelo JOTA foi contado pela palavra "mix" na mensagem; pedidos por número do menu podem ficar de fora.
- Próximo: adoção (cérebro cobrar a lista do +MIX com os clientes da rota) e medir a diferença sobre a base de 25%.

**Atualização 09/12 (pedido pelo número do menu):** contando também as respostas do JOTA que entregaram a lista do +MIX (🧺), e não só a palavra "mix" digitada:

| Mês | Grupo | Vendedores | Sugestão vendida | Fat | Pos |
|---|---|---|---|---|---|
| nov | só JOTA | 37 | 22,9% | 107,8% | 95,5% |
| nov | nenhum | 231 | 25,5% | 98,7% | 89,4% |
| dez (parcial) | só JOTA | 21 | 29,8% | 24,9% | 30,2% |
| dez (parcial) | nenhum | 260 | 24,6% | 19,0% | 19,2% |

Leitura: quem recebe o +MIX pelo JOTA fatura e positiva mais (nov +9 pts de fat, +6 de pos; dez +6 e +11), mas a sugestão vendida não é consistentemente maior (nov −2,6 pts; dez +5,2). Entre vendedores, não causal. Desde 09/12 o cérebro leva 3 produtos do +MIX em cada cliente que manda priorizar, e há grupo de comparação (10% sem aviso, 10 a 23/12): a medição causal sai em 24/12.

## 17. Horário x ordem da rota e modelo por visita (09/12/2026)

### Horário: é a hora ou é o cliente que fica para a tarde?

Mesmo **cliente** visitado em horas diferentes (clientes com 2+ visitas e pelo menos 2 h de diferença), desvio da média do próprio cliente:

| Check-in | Visitas | Pontos vs média do cliente |
|---|---|---|
| até 8h | 458 | +1,2 |
| 9h | 465 | +3,5 |
| 10h | 491 | +2,6 |
| 11h–13h | 942 | −1,1 a −1,5 |
| 14h | 423 | +0,2 |
| 15h | 365 | −2,3 |
| 16h | 298 | −2,8 |
| 17h+ | 214 | −2,7 |

**Leitura:** com o mesmo cliente, o fim da tarde custa só ~3 pontos (contra −12,8 na comparação por vendedor). **A maior parte da queda do fim do dia é QUAIS clientes ficam para a tarde** (os mais difíceis, ou os que sobraram), não o relógio. A cobrança certa não é "comece cedo", é "não empurre os clientes difíceis para o fim do dia".

### Modelo por visita (todos os fatores juntos, dentro do vendedor)

Regressão linear com efeito fixo do vendedor, 25.184 visitas com check-in, 381 vendedores, compra média 30,5%. Cada número = pontos de probabilidade de compra com os outros fatores fixos (± = faixa de 95%). Script: `scripts/estudo_modelo_visita.mjs`.

| Fator | Pontos | ± |
|---|---|---|
| Visita com menos de 5 min | **−18,8** | 1,3 |
| Cliente comprou há pouco (< metade do ciclo) | **−12,3** | 1,6 |
| Check-in 15h ou depois | −6,1 | 1,3 |
| Sem compra em 90 dias | −4,6 | 1,9 |
| Compra vencendo (0,9 a 1,5 ciclo) | +2,9 | 1,5 |
| Cada quinzena comprada nos 90 dias (0 a 6) | **+5,9** por quinzena | 0,4 |
| Justificativas seguidas antes | +0,3 | 0,8 (sem efeito) |

**Leitura:**
- O que mais pesa é **o histórico do cliente** (quinzenas compradas: um cliente de 6 quinzenas compra ~35 pontos mais que um de 0) e **a visita relâmpago** (−19).
- "Compra vencendo" perde força quando entram as quinzenas (de +12 para +3): parte do efeito era "cliente que compra sempre".
- Justificativas seguidas **não preveem** a próxima compra, uma vez descontado o resto. Continuam valendo pela cláusula pétrea (a visita não se negocia), não como sinal de venda.

### Revisão crítica (2ª rodada) — o que ainda pode estar errado

1. **Visita < 5 min tem causa reversa parcial**: quem não vai comprar encerra rápido. O sinal serve para alertar (passou e não vendeu), não para afirmar que ficar mais tempo causa venda. Teste definitivo só com experimento.
2. **Base curta**: visitas com check-in só desde 18/11 (15 dias). Efeitos de dia da semana e de mês (início x fim) ainda não separados.
3. **Linear para um evento 0/1**: os pontos são médias; para previsão individual, o próximo passo é regressão logística ou árvore (GBM) com explicação por fator (SHAP), validada em dias que o modelo não viu.
4. **Seleção**: só entram visitas com check-in. Cliente que o vendedor nem visitou (o pior caso) fica fora deste modelo — já coberto em §15 (sem check-in = −8,1).
5. **Uplift do aviso**: só o grupo de comparação (10 a 23/12) diz quanto o cérebro muda a venda. Até lá, "melhorou depois do aviso" é associação.
