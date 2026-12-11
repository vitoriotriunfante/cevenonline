# Central JOTA — plano consolidado dos especialistas (11/12/2026)

Missão (Vitório): tudo existe para VENDER MAIS; o difícil é transformar estratégia em execução na ponta. Cada função tem lado reativo (consulta)
e proativo: **identifico fora da curva → trato → notifico a pessoa certa → meço se deu resultado**. Qualidade e análise profunda, sem pressa.

Quatro especialistas (só leitura): execução comercial, dados/previsão, UX/UI, arquitetura. Base: docs/CENTRAL_JOTA_ARQUITETURA.md (inventário) e docs/CATALOGO_DADOS.md.

## 1. Por que os números não batem (achado da arquitetura)
Quatro definições de "vendedor", todas certas, nenhuma rotulada: 651 cadastrados na Gestão (tv-mostra) · 655 cadastro + contato do JOTA (pessoas) ·
416 ativos no mês (estudo-vendedores, analise_vendedor_mes.ativo=1) · 388 contato ativo no JOTA (central-resumo, Adoção).
Supervisor: 61 árvore do CEVEN (tv-supervisores) · 67 contato no JOTA · 85 em Pessoas (casa por NOME; deve casar por filial|sup_cod).
**Correção:** um módulo único `functions/_lib/universo.js` (regras puras em public/regras.js), com cache numa linha de config_flags, e toda tela
escrevendo "416 ativos de 651 cadastrados · 499 na Champions". Teste que falha se duas telas contarem diferente.

Definições propostas: **cadastrado** = RCA na Gestão (inclui vago/oculto) · **ativo** = cadastrado com venda/atividade no mês (GEROT), e quem tem
número fora da Gestão entra marcado "fora da Gestão" · **na Champions** = ativo com mostra SIM · **supervisor** = filial|sup_cod da árvore do CEVEN
com ao menos um vendedor · **filial/grupo** = filial canônica + grupo da Gestão.

## 2. A cadeia de venda que todas as telas usam
visita → conversão → positivação → mix → faturamento (só canais V e P; bottom-up, sem rateio). Indicadores e tabelas: cobertura de rota
(ceven_api_rota, clube_checkin), eficácia (clube_venda_dia, cliente_pedido_hist), positivação x meta (gerot_vendedor_mes), mix (gerot_cliente_forn_mes),
recompra > 60 dias (ceven_api_hist_cliente_forn_mes), ritmo de compra do cliente (cliente_pedido_hist), ticket, justificativas repetidas
(clube_justificativa), compromisso matinal (ceven_api_compromisso_vend), RET (ceven_api_supervisores_ret), devolução "não pediu", uso do +MIX.

## 3. Nova árvore e o ciclo de cada aba
| Aba | Pergunta principal | Ciclo proativo (gatilho → quem → medição) |
|---|---|---|
| Início | vamos bater? onde a cadeia quebrou hoje? | resumo dos ciclos: alertas → ações → convertidos |
| Vendedores (ficha única) | quais 3-5 clientes ataco hoje e por quê? | eficácia da manhã abaixo do normal dele → 3 focos → pedido desses clientes até 19h |
| Supervisores | quem da minha equipe está fora da curva? cumpri matinal/RET? | vendedor com nota alta após 3 toques → supervisor → nota no dia seguinte; RET no pior vendedor da semana |
| Gerentes/Filiais (nova) | que supervisor puxa para baixo? gap em rota, positivação ou mix? | supervisor no último quartil 2 semanas → gerente → ranking em 14 dias |
| +MIX | quem usa vende mais mix? que gap tenho por cliente? | sem acesso 5 dias e mix caindo → vendedor → mix do mês |
| Champions | classificação, lances, auditoria | reconhecimento: melhorou = reconhece |
| JOTA | o que perguntam, o que erramos, o que saiu e deu resultado | regra com pontaria baixa 5 dias é desligada sozinha |
| Gestão | Pessoas, acessos, decisões de cadastro, aprovações, metas (decisão SIM/NÃO só aqui) | — |
| Monitor | fontes, TVs, WhatsApp, custos | fonte parada > 2 h → Vitório |

## 4. Análises e previsões (dados/ML)
Rodam numa Action noturna (Python, 2h-5h), gravando só o que mudou em tabelas pequenas; todo número previsto aparece rotulado "previsão" com o erro
medido no histórico (backtest).
1. **Linha de base de cada vendedor** (normal dele por dia da semana, mediana e desvio) — formaliza a nota do cérebro.
2. **Efeito real dos alertas** (experimento tratado x controle que já existe em monitoria_experimento) — responde "o alerta funciona?".
3. **Cliente que vai parar de comprar** (ritmo de compra do próprio cliente; depois modelo) → foco do dia do vendedor.
4. **Guardar SKU x cliente por mês para sempre** (hoje o item a item some em 90 dias: cada dia sem isso é histórico perdido).
5. Rankings e fora da curva mensais (Pareto da cadeia: o elo mais fraco de cada vendedor).
6. Propensão +MIX por cliente (top 5 para a rota de amanhã) e SKU perdido > 60 dias.
7. Justificativa suspeita/recorrente e devolução anômala.
8. Depois de 90 dias de visitas: conversão da visita, demanda por filial x indústria, prospects.
Falta coletar: resultado por alvo de cada mensagem (cliente/SKU sugerido → comprou?), histórico das fotos (RFV/carteira), estoque/ruptura diário.

## 5. Visual (UX/UI)
Arquivo único de estilo e componentes (jota-ui.css/js): cartão KPI com comparação, tendência e "conta: X de Y"; ranking com barra e "você está em Nº";
tabela ordenável que vira cartões no celular; alerta com botões [Mandar pelo JOTA] [Criar plano] e o status do ciclo; gráficos leves (uPlot + SVG próprio).
Vermelho #c8102e só para marca; "ruim" sempre com ícone ✗. PC: menu lateral com os 9 grupos; celular: barra inferior de 5 itens por papel.
Estados: carregando (esqueleto), sem dado (com fonte e hora), erro (faixa com "tentar de novo").

## 6. Ordem de execução
0. Universo único + testes de contagem igual e de login.
1. Login único (toda API aceita a sessão da Central; as 5 telas param de pedir senha).
2. Menu com os 9 grupos (nada some).
3. Gestão como lugar único das decisões de cadastro.
4. Gerentes/Filiais (tela nova, já com o visual novo e gráficos).
5. Champions dentro da Central.
6. Vendedores (ficha única) e Supervisores refeitos no visual novo.
7. JOTA e Monitor juntando o que está espalhado.
8. Início com gráficos e o resumo dos ciclos.
Em paralelo (noturno): linha de base do vendedor, efeito dos alertas, guarda de SKU x cliente, risco de cliente parar de comprar.

## 7. Decisões do Vitório
- Aprovar as definições do universo e a frase padrão ("X ativos de Y cadastrados · Z na Champions").
- Previsão rotulada (ex.: "previsão de fechamento do mês, erro médio X pp") pode aparecer? Hoje a regra é nunca projetar.
- Grupo de controle por cliente: deixar ~20% dos clientes sinalizados sem aviso para medir se o alerta funciona?

## 8. Decisões tomadas (11/12/2026)
- **Universo aprovado, com cadastro vivo:** controle único e centralizado, mas que aceita ajuste sempre. GEROT tem todos; CEVEN tem os ativos;
  a Gestão/Pessoas guarda as decisões. Toda mudança de pessoa (cargo, filial, supervisor, Champions) grava **com data de vigência e motivo**
  (ex.: Roberto Otfinoski passa a gerente da TCV a partir de 01/2027), para a história continuar certa (meta, Liga e RV do mês antigo não mudam).
- **Contexto e finalidade para tudo:** cada tela, número, alerta e tabela diz para que serve, quem usa e que decisão apoia.
- **Cópia de segurança antes da reforma:** tag git `central-antes-reforma-20261211` (código) e tabelas no D1 `bkp20261211_equipe`,
  `bkp20261211_bot_contatos` (517), `bkp20261211_central_usuarios` (22).
- Pendentes: previsão rotulada (sim/não) e grupo de controle por cliente (sim/não).

## 9. Conselho (lentes Falconi, Musk, Brito, Gates, Trajano, Kotler) — 11/12/2026
- **Falconi:** falta meta desdobrada (empresa → filial → supervisor → vendedor → cliente) e rotina: toda tela "meta x real x gap"; rotina diária/semanal/mensal; alerta repetido 3x vira plano de ação com verificação.
- **Musk:** deletar antes de otimizar — alvo 5-6 grupos, não 9; cortar das primeiras ondas propensão +MIX, justificativa suspeita, conversão de visita, prospects.
- **Brito:** dono nominal de cada número (com vigência); base zero mensal de alertas (sem efeito em 30 dias, sai); ranking da liderança ligado a reconhecimento.
- **Gates:** medir o uso (quem abre, quem age, mensagem → cliente/SKU → comprou?); cadastro de pessoas como API única; aprovar grupo de controle.
- **Trajano:** a ponta está no WhatsApp: a Central é o bastidor, o JOTA a frente ("3 clientes às 7h, com motivo e SKU"); piloto em 1 filial ouvindo supervisores e vendedores.
- **Kotler:** centrar no cliente: segmentar carteira (RFV + potencial + canal), ficha do cliente, resultado por segmento.
- **Ondas:** 30 dias — universo com cadastro vigente, login único, guarda SKU x cliente, telemetria de uso, meta desdobrada, piloto "3 focos às 7h" (indicador: zero divergência e ≥ 70% dos supervisores do piloto usando todo dia).
  60 dias — Gerentes/Filiais meta x real x gap, ritual semanal do gerente, linha de base, grupo de controle, segmentação (≥ 80% reuniões com a tela; alerta → ação ≥ 50%).
  90 dias — 11 filiais, base zero, ficha do cliente, ranking da liderança, visual novo nas telas que provaram uso (efeito medido tratado x controle).
- 11/12 (Vitório): **previsão** fica para depois (não é necessária agora). **Grupo de controle por cliente**: não; usar o sorteio por supervisor que já existe.
  **Piloto dos focos**: às **8h** (não 7h), em **todas as filiais**, só com os **vendedores mais críticos de cada filial** (grupo piloto).
- 11/12 (Vitório): **teste A/B** aceito desde que monitorado: sorteio por vendedor dentro da filial (mais poder que por supervisor), métrica e duração
  combinadas antes, resultado sempre com intervalo de 95%; sem intervalo fora do zero = "não provado". **Focos das 8h** seguem todas as regras de mensagem
  (teto, pacing humano com digitando, por quê + objetivo monitorado).
