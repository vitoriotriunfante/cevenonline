# Força de Vendas Triunfante: aba do Cliente e Vender

**Documento de passagem para quem vai continuar o desenvolvimento.**

- **Data:** 26/11/2026
- **Dono do produto:** Administração de Vendas
- **Dados:** **todos os exemplos são fictícios**: clientes, vendedores, preços, regras e números. Os nomes de tabela e campo são os do WinThor de verdade, porque a implementação vai ler deles.

---

## 1. Em uma página

O app **Minha RV** já está no ar para vendedores, supervisores e gerentes. Ele mostra:
- a remuneração variável (RV) do mês;
- a meta de hoje;
- a rota do dia;
- os clientes;
- a situação dos pedidos no WinThor.

O próximo passo é transformá-lo na **força de vendas** da Triunfante, com duas frentes:

1. **Aba do Cliente:** uma ficha completa do cliente, que hoje é só uma consulta. Ela passa a ser o ponto de partida do atendimento (crédito, histórico, oportunidades, visita e o botão de vender).
2. **Vender:** o vendedor monta o pedido no celular, com as regras de preço da rotina 316 do WinThor (plano, tabela, preço fixo, política, campanha, combo e flex). Antes de enviar, o app confere o pedido como o WinThor confere e mostra o efeito do pedido na RV.

Já existe um **protótipo navegável do Vender** (versão 19, com dados fictícios). Ele serve de referência de tela e de comportamento (seção 11). O protótipo **não grava nada no WinThor**.

**O que é preciso entregar:**
- a aba do Cliente e o Vender dentro do app real;
- os dados vindos do banco de leitura;
- o pedido chegando ao WinThor pelo caminho que for decidido (seção 10).

---

## 2. Glossário rápido

| Termo | O que é |
|---|---|
| **RCA** | O vendedor no WinThor (código do representante). O login do vendedor no app é `rca<código>`. |
| **Supervisor / Gerente** | Supervisor tem uma equipe de RCAs. Gerente tem uma ou mais filiais. |
| **Varejo / AS** | Os dois canais de venda. Cada um tem indicadores de RV diferentes (seção 8). |
| **Positivação** | Cliente que comprou no mês, com venda faturada e sem bonificação. |
| **Recorrência** | Clientes de uma lista do mês que precisam "voltar a comprar". |
| **Mix** | Média de itens diferentes por cliente positivado. É inteiro: 0,5 arredonda para cima. |
| **Acelerador** | Prêmio extra por indústria. Exemplo: positivar N clientes com Mars Pet. |
| **A faturar** | Pedido digitado e ainda sem nota. Entra na visão "faturado + a faturar". |
| **Corte / Falta** | **Corte:** item cortado no faturamento (`PCCORTEI`). **Falta:** item sem estoque quando o pedido entrou (`PCFALTA`). |
| **Flex (saldo flex / conta corrente do RCA)** | Saldo em R$ do vendedor para dar desconto manual e bonificar (`PCUSUARI.VLCORRENTE`). Sem saldo, o WinThor bloqueia o pedido. |
| **Plano de pagamento** | Prazo do pedido (`PCPLPAG`). Cada plano tem um **nível de preço** (`NUMPR`), que escolhe a coluna de preço da tabela. |
| **Rotina 316** | Tela de digitação de pedido do WinThor. É a referência das regras do Vender. |
| **Roteiro / Rota** | Clientes que o vendedor visita em cada dia, vindos do Clube da Venda. |

---

## 3. O que já existe (app Minha RV, no ar)

### 3.1 Arquitetura

- **Repositório:** pasta `PRODUTO_REMUNERACAO_VARIAVEL`.
  - **Pedir o acesso ao repositório e aos ambientes à Administração de Vendas.** Nenhuma senha ou endereço vai neste documento.
- **Backend:** Python + FastAPI (`app/backend`), como serviço do sistema. Há dois ambientes, **DEV** e **PROD**, cada um com o seu endereço HTTPS.
- **Frontend do app:** uma página só (`app/minha_rv/index.html`), em HTML, CSS e JavaScript puros, sem framework e sem build. As telas são funções que devolvem HTML (`telaInicio`, `telaRota`, `telaCli`…), e um único `document.addEventListener('click')` trata os botões pelo atributo `data-act`.
  - `app/minha_rv/dados.js` monta as estruturas que as telas usam a partir das rotas do backend.
  - O **motor da RV** (`/minha-rv/motor.js`) é o mesmo da tela de apuração. **Não se cria regra de RV no app:** para simular, chame o motor (`calcIndicadorRV`).
- **Dados:** só leitura num banco Postgres (o **BANCO_ADM_VENDAS**), que recebe cópias das tabelas do WinThor a cada 2 horas pelo Airflow (schema `winthor`) e do Clube da Venda.
  - O app **não lê o WinThor direto** e não grava nele.
- **Login e perfis:** cada pessoa tem login e senha próprios, e o servidor só entrega o que o perfil pode ver. Toda rota confere o RCA pedido contra o escopo de quem pede.

| Perfil | Vê |
|---|---|
| vendedor | Só o próprio RCA |
| supervisor | As equipes dele |
| gerente / analista | As filiais dele |
| diretoria | Tudo, sem administração |
| admin | Tudo, mais usuários, arquivos e "Ver como" |

- **Testes:** `python -m unittest discover -s PRODUTO_REMUNERACAO_VARIAVEL/tests`. Hoje são cerca de 300 testes. Toda mudança entra com teste.
- **Fluxo de trabalho:** commit numa branch → publica no **DEV** → confere → publica no **PROD** com o OK do dono do produto.

### 3.2 Rotas do backend que já existem (só leitura)

| Rota | O que devolve |
|---|---|
| `GET /api/minha-rv/vendedor?rca=` | Clientes do vendedor (carteira + quem comprou dele), compra por fornecedor nos últimos 6 meses, itens da última compra, pedido a faturar, visitas do roteiro, lista de recorrência e dia a dia do mês |
| `GET /api/minha-rv/equipe` | Resumo dos vendedores para supervisor e gerente |
| `GET /api/minha-rv/pedidos?rca=` | Pedidos dos últimos 40 dias com situação, motivo de bloqueio, cortes e faltas |
| `GET /api/minha-rv/fechamento` | Números oficiais de um mês fechado |
| `GET/POST /api/minha-rv/reportes` | "Algo errado aqui?", com as respostas da Administração |

### 3.3 Telas que já existem

- **Vendedor:**
  - **Meu mês:** RV, meta de hoje, próximo passo, indicadores, aceleradores, indústrias e Meus pedidos.
  - **Dia a dia**.
  - **Rota:** rota de hoje com o filtro "Sem compra no mês" e o PDF.
  - **Clientes:** lista com filtros e a ficha (seção 4.1).
  - **Pedidos** e **Fale conosco**.
- **Supervisor:** Premiação, Equipe (mapa e prioridades), Dia a dia, Rota da equipe e Reportes. Desce até a tela de cada vendedor.
- **Gerente / diretoria / admin:** Filial, Dia a dia, Indústrias e Reportes, com seletor de filial.
- **PDFs:** da RV e da rota. Abrem numa aba e o "Salvar como PDF" do navegador gera o arquivo.

---

## 4. Frente 1: aba do Cliente

### 4.1 Como está hoje (ficha do cliente)

A ficha (`telaCli`) já mostra:
- nome, segmento, bairro e código;
- etiquetas: hoje na rota / dia de visita, frequência, comprou ou sem compra no mês, bloqueado;
- **"Esse cliente ajuda em":** positivação, recorrência e aceleradores que ele costuma comprar e ainda não comprou no mês;
- **Última compra** (valor e data; toque para ver os itens) e **média por mês** (3 ou 6 meses; toque para ver mês a mês);
- **pedido a faturar**, quando há;
- razão social, cidade, CNPJ e limite de crédito, além do aviso "fora do seu roteiro";
- **Costuma comprar:** indústrias com a média mensal;
- **Clientes como ele também compram:** indústrias que o segmento compra e ele não;
- itens da última compra, telefone (copiar) e dia de visita;
- "Algo errado aqui?".

### 4.2 O que a nova aba do Cliente deve ter

Prioridade **A** = primeira entrega; **B** = em seguida.

| # | Bloco | Conteúdo | Prioridade |
|---|---|---|---|
| 1 | **Cabeçalho** | Nome fantasia, razão social, código, CNPJ/CPF, segmento (ramo), bairro e cidade, etiquetas (na rota hoje, bloqueado, sem compra no mês, recorrência) | A |
| 2 | **Situação de crédito** | Limite, valor em aberto, disponível, títulos vencidos (quantidade, valor e o mais antigo) e cliente bloqueado com o motivo | A |
| 3 | **Ação principal** | Botão **Vender**. Se o cliente tem um rascunho, o botão vira "Continuar o pedido (N itens)". Tem também **Pedir de novo** (abre o Vender com a última compra) e **Visita sem venda** (com motivo) | A |
| 4 | **Ajuda na RV** | O que esse cliente soma se comprar hoje: +1 positivação, +1 recorrência, acelerador X e quanto falta para o próximo degrau | A |
| 5 | **Compras** | Última compra (itens), média de 3 ou 6 meses, mês atual, histórico mês a mês por indústria e pedido a faturar com a situação | A |
| 6 | **Pedidos** | Os últimos pedidos do cliente: situação no WinThor, motivo de bloqueio, cortes e faltas, e a nota | A |
| 7 | **Oportunidades** | Indústrias que ele costuma comprar e ainda não comprou no mês; o que clientes do mesmo segmento compram; campanhas e preços fixos que valem para ele hoje | B |
| 8 | **Condição comercial** | Plano padrão e planos liberados (com o nível de preço), cobrança e tabela/região de preço | B |
| 9 | **Visitas** | Dias de visita no roteiro, últimas visitas e visitas sem venda com o motivo | B |
| 10 | **Contato** | Telefone (copiar, ligar, WhatsApp) e endereço (abrir no mapa) | A |

**Regras da aba:**
- O vendedor só vê os clientes dele: a carteira mais quem comprou dele nos últimos 6 meses.
- O supervisor e o gerente veem a ficha pela tela do vendedor. Se eles podem vender, é decisão em aberto (seção 12).
- Cliente bloqueado: a ficha mostra o motivo, e o Vender deixa só salvar como proposta.
- Mês fechado (seletor de período): a ficha mostra o mês escolhido, sem os botões de vender.

### 4.3 Cliente: dados de exemplo (fictícios)

```json
{
  "id": 361001,
  "nome": "MERCADO BOA VISTA",
  "razao": "BOA VISTA COMERCIO DE ALIMENTOS LTDA",
  "cnpj": "12345678000190",
  "seg": "SUPERMERCADO",
  "bairro": "CENTRO",
  "cidade": "CIDADE EXEMPLO",
  "fone": "4133334444",
  "tabela": "Capital",
  "regiao": 1,
  "prazo": 5,
  "planosLiberados": [28, 2, 3, 4, 19, 5],
  "cob": "BK",
  "limite": 15000.00,
  "emAberto": 6200.00,
  "titulosVencidos": [{"dup": "123456-1", "venc": "2026-11-10", "valor": 850.00}],
  "bloq": false,
  "visita": 4,
  "rota": true,
  "ordemHoje": 3,
  "freq": "Semanal",
  "rec": true,
  "recVoltou": false,
  "media": 3150.00,
  "mes": 0,
  "aFaturar": 0,
  "ult": "2026-10-29",
  "hist": {"set": {"MARSC": 420.10, "YPE": 610.00}, "out": {"MARSC": 380.00, "HEINZ": 290.50}}
}
```

> Campos: `prazo` = plano padrão do cadastro (código do `PCPLPAG`); `visita` = dia da semana (0 = domingo); `hist` = líquido por indústria e mês. Os demais seguem o nome.

---

## 5. Frente 2: Vender

### 5.1 Onde começa

- **Na ficha do cliente**, nas listas (Rota, Clientes, "onde buscar" de cada indicador e de cada acelerador) e na folha da indústria. Pela folha da indústria, o pedido já abre filtrado naquele fornecedor.
- **Botão flutuante "Vender"** nas telas do vendedor. Ele abre a escolha do cliente:
  - filtros: Rota de hoje, Sem compra no mês, Recorrência e Carteira, com busca por nome ou código;
  - cada cliente mostra o que soma: +1 positivação, +1 recorrência, pedido a faturar, pedido em andamento.
- **Pedidos em andamento** (rascunhos) aparecem no topo.

### 5.2 O Vender tem três abas

1. **Novo pedido:** o fluxo da seção 5.3.
2. **Propostas:**
   - "Salvar como proposta" guarda itens, plano e descontos, com validade de 7 dias;
   - a proposta vira pedido com um toque (os preços são recalculados na tabela do dia, com aviso se mudaram);
   - também pode ir para o WhatsApp ou ser excluída.
3. **Enviados:**
   - pedidos com a situação do WinThor (seção 7), cortes e faltas;
   - resumo do mês: a faturar (quantos bloqueados), bloqueados, faturado e cortes e faltas.

### 5.3 Passos do pedido (livres)

O topo fica fixo com **Cliente · Condição · Itens · Revisão**. O vendedor vai a qualquer passo a qualquer momento, e trocar de cliente não perde o pedido aberto.

1. **Cliente:** escolha, com o alerta de crédito e de títulos vencidos. O alerta não trava a navegação, só o envio (seção 6.4).
2. **Condição:**
   - **Plano de pagamento:** só os planos liberados do cliente (`PCPLPAGCLI`). Cada um mostra o prazo médio, o nível de preço e quanto o preço muda em relação ao plano padrão. O plano com prazo acima do prazo médio do cliente leva o selo **"vai bloqueado"**.
   - **Cobrança** (`PCCOB`), por exemplo BK, D e PIX.
   - **Pedido do cliente** (ordem de compra): opcional, até 15 caracteres. Vai para `PCPEDC.NUMPEDCLI`.
3. **Itens.** Duas formas de achar o produto:
   - **Sugeridos**, em abas que só aparecem quando têm item:
     - **Última compra** (com "Repetir os N itens");
     - **Aceleradores** que o cliente ainda não comprou;
     - **Combos**;
     - **Parecidos** ("clientes como ele também compram");
     - **Campanhas** e preços fixos de hoje.
   - **Catálogo:**
     - duas caixas de seleção múltipla, **Fornecedores** e **Seções** (as seções seguem os fornecedores marcados);
     - busca por nome, código ou EAN;
     - itens agrupados por fornecedor e seção.
   - Cartão "Hoje valem N campanhas, políticas e preços fixos". Cada regra leva aos itens dela.
   - **Linha do item (compacta):**
     - nome, preço unitário no plano, estoque, a regra que está valendo (selo) e a quantidade com − e +;
     - a quantidade anda pelo **múltiplo de venda**, em UN ou CX;
     - quantidade digitada é arredondada para o múltiplo, com aviso.
   - **Detalhes do item:**
     - as regras do dia, com o aviso de quantidade mínima (ex.: "Com 36 un (3 CX) entra: Política Ypê");
     - **Desconto flex %**;
     - **Bonificar**;
     - ficha do produto: EAN13, DUN14, NCM, embalagem, múltiplo, estoque, desconto máximo e como o preço foi formado.
4. **Revisão:**
   - cliente, plano, cobrança e pedido do cliente (dá para trocar);
   - itens e totais: tabela, descontos, flex e total;
   - **bonificação junto** e o limite;
   - **flex** usado e o saldo antes e depois;
   - **efeito na RV** (seção 8);
   - **conferência antes do envio** (seção 6.4);
   - botões **Enviar pedido**, **Salvar como proposta** e **Copiar resumo para o WhatsApp**.
5. **Enviado:**
   - com internet, o pedido sobe;
   - sem internet, vira **"Na carga"** e sobe sozinho quando a conexão volta ("carga 41 enviada com 2 pedidos").

**Barra de baixo (sempre visível):** total, número de itens, "+1 positivação", "RV +R$ X" e "mais R$ X sobe a RV" quando o próximo degrau está perto.

**Rascunho:** fica guardado no aparelho por cliente até enviar. Fechar o app não perde o pedido.

### 5.4 Bonificação junto com a venda

- Em qualquer item, "Detalhes" › **Bonificar**, andando pelo múltiplo.
- Vale o **preço base**: preço fixo ou tabela no plano, sem desconto.
- O valor **sai do saldo flex**, junto com o desconto flex.
- **Limite:** 10% do valor vendido. Passou do limite ou faltou flex, o envio fica travado.
- No WinThor vira um **pedido de bonificação** (`CONDVENDA = 5`) ligado ao de venda (`PCPEDC.NUMPEDTV1`).
- **Não soma na RV:** o motor tira bonificação do faturamento, da positivação e do mix.

### 5.5 Combos

- Kit de itens com desconto. Ele **só vale com o kit completo** no pedido (cada item com a quantidade mínima em caixas).
- Botão **"Pôr o combo no pedido"**.
- Só entram combos vigentes. O WinThor bloqueia combo com a campanha inativa.

### 5.6 Visita sem venda

Na rota e na ficha, com o motivo:
- cliente fechado;
- comprador ausente;
- estoque cheio;
- sem dinheiro ou sem crédito;
- comprou do concorrente;
- outro motivo.

---

## 6. Regras de preço e conferência (rotina 316)

### 6.1 Formação do preço do item

```
1. PREÇO DE TABELA
   nivel  = PCPLPAG.NUMPR do plano escolhido
   tabela = PCTABPR.PVENDA<nivel> do produto na região de preço do cliente
   (nível 1 = PIX, bonificação e planos "D"; 2 = 7 dias; 3 = 14 dias; 4 = 21 dias e parcelados até 24; 5 = 28 dias)

2. PREÇO FIXO (PCPRECOPROM)
   se houver um que vale para o cliente e for menor que a tabela → vira a BASE
   com mais de um, vale o de menor valor
   senão BASE = tabela

3. DESCONTOS SOBRE A BASE (campanha PCDESCONTOC/I, política PCDESCONTO, combo)
   só os que valem para o cliente (PCDESCONTORESTRICAO: todos, ramo, região, praça, RCA, cliente...)
   e cuja quantidade mínima foi atingida
   se há POLÍTICA PRIORITÁRIA válida → vale só ela (com mais de uma, a de maior %)
   senão → vale o MAIOR desconto entre campanha, política e combo
   (somar ou não: EM ABERTO, ver seção 12)
   PREÇO DA REGRA = BASE × (1 − desconto)

4. DESCONTO FLEX (manual do vendedor), por último
   PREÇO FINAL = PREÇO DA REGRA × (1 − flex%)
   flex consumido = (PREÇO DA REGRA − PREÇO FINAL) × quantidade
   flex% acima de PCTABPR.PERDESCMAX → o pedido vai BLOQUEADO
   ("Item com desconto acima do permitido")
```

Arredondamento: 2 casas por unidade, como na 316. Confirmar o arredondamento exato com um pedido de teste.

### 6.2 Exemplos (números fictícios)

**Exemplo 1: campanha, combo e flex.** Cliente da tabela Capital, plano `5 - 28 DIAS` (nível 5). Item Ketchup 397g, CX com 12 un, múltiplo 6, preço de 7 dias R$ 9,89. Pedido de 24 un (2 CX), com o combo Heinz completo.

| Passo | Conta | Preço unitário |
|---|---|---|
| Tabela nível 5 | 9,89 × 1,035 | R$ 10,24 |
| Preço fixo | não tem | base R$ 10,24 |
| Campanha Ketchup −4% (mín. 2 CX) | 10,24 × 0,96 | R$ 9,83 |
| Combo Heinz molhos −5% (kit completo) | 10,24 × 0,95 | R$ 9,73 |
| Vale o maior desconto | combo −5% | **R$ 9,73** |
| Flex 2% | 9,73 × 0,98 | **R$ 9,54** |
| Total do item | 9,54 × 24 | R$ 228,96 |
| Flex consumido | (9,73 − 9,54) × 24 | R$ 4,56 |

**Exemplo 2: política prioritária.** Cliente do ramo CONVENIÊNCIA, plano `28 - PIX` (nível 1). Item Snickers 45g, R$ 3,19. Valem a campanha Mars Choc (−6%) e a política Mars Choc conveniência (−4%, **prioritária**). A prioritária vale sozinha: 3,19 × 0,96 = **R$ 3,06**, e não os R$ 3,00 da campanha.

**Exemplo 3: preço fixo.** Pedigree adulto 1kg, com tabela de R$ 18,90. O preço fixo da tabela Capital é R$ 17,49, menor que a tabela, então a base passa a ser **R$ 17,49**. Política e campanha descontam a partir dela.

### 6.3 Quantidade, embalagem e estoque

- A quantidade anda pelo **múltiplo** (`PCEMBALAGEM` / `PCPRODUT.MULTIPLO`) e pode ser digitada em UN ou CX.
- **Atenção:** há produtos com embalagem unitária inativa. Num caso real, um item saiu com **6 vezes a quantidade**. A conversão UN ↔ CX tem de usar a embalagem **ativa** e precisa de teste.
- **Estoque** = `PCEST.QTESTGER − QTRESERV − QTBLOQUEADA`. Acima do estoque é **só aviso**: o que faltar vira falta.

### 6.4 Conferência antes do envio (na Revisão)

Os textos dos motivos são os do WinThor (`PCBLOQUEIOSPEDIDO`):

| Situação | Quando | Efeito no app |
|---|---|---|
| **Impede o envio** | Cliente bloqueado no cadastro | Só deixa salvar como proposta |
| | Saldo flex insuficiente (desconto flex + bonificação > saldo) | Trava. No WinThor seria o bloqueio "RCA sem saldo disponível" |
| | Bonificação acima de 10% da venda | Trava |
| **Vai bloqueado** (o pedido vai e espera liberação) | "Cliente com título vencido" | Pede **"Estou ciente: enviar mesmo bloqueado"** |
| | "Limite de crédito excedido" (total > disponível) | idem |
| | "Prazo médio do plano é superior ao prazo médio do cliente" | idem |
| | "Item com desconto acima do permitido" | idem |
| **Só aviso** | Item acima do estoque | Não bloqueia |

- Se os motivos mudarem depois do "Estou ciente", o vendedor confirma de novo.
- O que passou aparece numa linha só: "Conferido: cliente, títulos, crédito, …".

---

## 7. Situação do pedido (Enviados e Meus pedidos)

| Código (`PCPEDC.POSICAO`) | No app | Explicação |
|---|---|---|
| Q (só no app) | Na carga | Sem internet: vai na próxima carga |
| P | Pendente | Aguardando liberação no WinThor |
| B | Bloqueado | Bloqueado até alguém liberar. Mostra o motivo e quem costuma liberar |
| L | Liberado | Liberado para montar a carga |
| M | Montado | Montado na carga de entrega |
| F | Faturado | Nota emitida |
| C | Cancelado | Cancelado no WinThor |

- **A faturar** = P + B + L + M.
- O detalhe do pedido tem a linha do tempo, os itens, os **cortes** (item, pedido × faturado, valor e motivo) e as **faltas**, com o aviso de que corte e falta não entram na RV.
- Quem libera (texto de ajuda, **a confirmar**):
  - título vencido e crédito: o financeiro;
  - prazo do plano, desconto acima do máximo e falta de saldo flex: o supervisor.

---

## 8. Ligação com a RV

O pedido novo entra na visão **"faturado + a faturar"**. A Revisão mostra:
- a **RV antes e depois** do pedido;
- cada indicador antes e depois, em valor e em % da meta;
- os **aceleradores** (o cliente passa a contar na indústria X);
- a **dica do mix** ("com N itens diferentes seu mix não cai");
- **quanto falta para o próximo degrau** e a RV que ele paga;
- quanto o pedido cobre da **meta de hoje**.

**Indicadores por canal** (o motor já calcula; **não reescrever as regras**):

| Canal | Indicadores | Gatilho |
|---|---|---|
| Varejo | Faturamento, Positivação, Recorrência, Mix | Faturamento ≥ 85% libera o resto (a positivação é independente) |
| AS | Faturamento, Ticket médio, Mix, Faseamento | Faturamento ≥ 90% |

**Como simular:**
1. Some o pedido ao "a faturar" do cliente.
2. Recalcule o realizado do vendedor (positivação, recorrência, mix e aceleradores contam o cliente; faturamento soma o total sem a bonificação).
3. Chame o motor.

Sem pedido, o simulado tem de ser **igual** ao realizado com o a faturar. Isso precisa de teste automático para todos os vendedores.

---

## 9. Modelo de dados (exemplos fictícios)

### 9.1 Plano de pagamento

```json
[
  {"cod": 28, "nome": "PIX",           "dias": 1,  "nivel": 1},
  {"cod": 2,  "nome": "7 DIAS",        "dias": 7,  "nivel": 2},
  {"cod": 3,  "nome": "14 DIAS",       "dias": 14, "nivel": 3},
  {"cod": 4,  "nome": "21 DIAS",       "dias": 21, "nivel": 4},
  {"cod": 19, "nome": "14/21/28 DIAS", "dias": 21, "nivel": 4},
  {"cod": 5,  "nome": "28 DIAS",       "dias": 28, "nivel": 5},
  {"cod": 34, "nome": "28 DIAS D",     "dias": 28, "nivel": 1}
]
```

### 9.2 Produto (catálogo)

```json
{
  "cod": 30118,
  "desc": "KETCHUP 397G",
  "fornec": {"cod": 900, "nome": "HEINZ"},
  "secao": "MOLHOS E CONDIMENTOS",
  "embalagem": "CX", "qtunitcx": 12, "multiplo": 6,
  "ean13": "7890000301183", "dun14": "17890000301180", "ncm": "2103.20.10",
  "estoque": 640,
  "precos": {"1": 9.89, "2": 9.89, "3": 10.04, "4": 10.14, "5": 10.24},
  "perdescmax": 8.0
}
```

### 9.3 Regras do dia

```json
[
  {"tipo": "camp",  "nome": "Campanha Mars Choc", "fornec": "MARSC", "desc": 0.06, "fim": "2026-11-30", "para": "todos"},
  {"tipo": "pol",   "nome": "Política Ypê (3 cx ou mais)", "fornec": "YPE", "desc": 0.03, "minCx": 3, "fim": "2026-12-31", "para": "todos"},
  {"tipo": "pol",   "nome": "Política Mars Choc conveniência", "fornec": "MARSC", "ramo": "CONVENIENCIA", "prioritaria": true, "desc": 0.04, "fim": "2026-12-31"},
  {"tipo": "camp",  "nome": "Campanha Leão para clientes selecionados", "fornec": "LEAO", "clientes": [361001, 361004], "desc": 0.05, "fim": "2026-11-30"},
  {"tipo": "fixo",  "nome": "Preço fixo Pedigree 1kg (Capital)", "produto": 30135, "regiao": "Capital", "preco": 17.49, "fim": "2026-11-30"},
  {"tipo": "combo", "nome": "Combo Heinz molhos", "desc": 0.05, "fim": "2026-11-30", "itens": [{"produto": 30118, "cx": 1}, {"produto": 30125, "cx": 1}, {"produto": 30152, "cx": 1}]}
]
```

### 9.4 Pedido (rascunho no aparelho / envio)

```json
{
  "rca": 9001,
  "cliente": 361001,
  "plano": 5,
  "cob": "BK",
  "pedCli": "OC-7781",
  "itens": [
    {"produto": 30118, "qt": 24, "flexPct": 2.0, "regra": "combo:Combo Heinz molhos", "tabela": 10.24, "base": 10.24, "precoRegra": 9.73, "precoFinal": 9.54, "total": 228.96}
  ],
  "bonificacao": [{"produto": 30152, "qt": 3, "valorUnit": 7.29}],
  "totais": {"venda": 228.96, "bonif": 21.87, "limiteBonif": 22.90, "flexUsado": 26.43, "saldoFlexAntes": 120.00, "saldoFlexDepois": 93.57},
  "conferencia": {"impede": [], "motivos": ["Cliente com título vencido"], "ciente": "Cliente com título vencido"},
  "status": "Q",
  "criadoEm": "2026-11-26T10:42:00-03:00"
}
```

### 9.5 Pedido enviado (como volta do WinThor)

```json
{
  "num": 4900123, "cliente": 361001, "data": "2026-11-26", "valor": 228.96, "faturado": 0,
  "status": "B", "motivos": ["Cliente com título vencido"],
  "cortes": [], "faltas": [], "nota": null, "carga": 41
}
```

### 9.6 Vendedor (para o Vender)

```json
{"rca": 9001, "nome": "VENDEDOR EXEMPLO", "filial": "FILIAL TESTE", "sup": 9998, "canal": "VAREJO", "saldoFlex": 120.00}
```

---

## 10. De onde vem cada dado (WinThor → banco de leitura)

| No app | Tabela e campo no WinThor | Já está no banco de leitura? |
|---|---|---|
| Cliente, crédito, bloqueio, região, cobrança e plano padrão | `PCCLIENT` (LIMCRED, BLOQUEIO, NUMREGIAOCLI, CODCOB, CODPLPAG) | sim |
| Planos liberados do cliente | `PCPLPAGCLI` (CODCLI, CODPLPAG) | sim |
| Plano: nome, prazos, nível de preço, valor mínimo | `PCPLPAG` (DESCRICAO, PRAZO1..12, NUMPR, VLMINPEDIDO, TIPOPRAZO) | sim |
| Cobrança | `PCCOB`, `PCCOBCLI` | sim |
| Região de preço | `PCREGIAO` | sim |
| Praça → região | `PCPRACA` | **não** |
| **Preço de tabela e desconto máximo** | **`PCTABPR`** (PVENDA1..7, PTABELA1..7, PERDESCMAX) | **não: é o que mais falta** |
| Preço fixo | `PCPRECOPROM` | sim |
| Política de desconto | `PCDESCONTO` (PRIORITARIA, PRIORITARIAGERAL) | sim |
| Campanha e para quem vale | `PCDESCONTOC`, `PCDESCONTOI`, `PCDESCONTORESTRICAO` | sim |
| Combo | `PCCOMBOCLI`, `PCGRUPOCOMBOCLIC/I` | **não** |
| Estoque | `PCEST` | sim |
| Embalagem UN/CX, EAN, múltiplo | `PCEMBALAGEM` | **não** |
| Fornecedor, seção, produto | `PCFORNEC`, `PCSECAO`, `PCPRODUT` | sim |
| Títulos em aberto e vencidos | `PCPREST` | **não** |
| Saldo flex do RCA | `PCUSUARI.VLCORRENTE` (saldo) e `PCLOGRCA` (movimento) | saldo sim, movimento não |
| Situação e motivo do bloqueio | `PCPEDC.POSICAO`, `PCBLOQUEIOSPEDIDO` | sim |
| Itens do pedido com as regras usadas | `PCPEDI` (CODPRECOFIXO, CODDESCONTO, PERDESCPOLITICA, POLITICAPRIORITARIA, TIPOCOMBO, PERDESCFLEX, VLDESCFLEX, BONIFIC) | só a carteira |
| Cortes e faltas | `PCCORTEI`, `PCFALTA` | sim |
| Preço com ST | `PCTRIBUT`, `PCTABTRIB` | sim |
| Roteiro de visitas | Clube da Venda (roteiro do dia por cliente e RCA) | sim |

**Pedido à TI para trazer ao banco de leitura**, em ordem de importância:
1. `PCTABPR`, sem a qual não há preço real;
2. `PCPREST`;
3. `PCEMBALAGEM`;
4. `PCPRACA`;
5. `PCPEDI` completa;
6. `PCLOGRCA`;
7. `PCCOMBOCLI` e `PCGRUPOCOMBOCLIC/I`.

**O que se sabe dos dados reais:**
- o motivo de bloqueio mais comum, de longe, é a falta de saldo flex;
- quase toda bonificação é feita no mesmo cliente e dia de uma venda, o que confirma o desenho de bonificar dentro do pedido;
- o pedido do cliente (`NUMPEDCLI`) é preenchido em poucos pedidos, então fica opcional.

**Gravação do pedido no WinThor:** **decisão em aberto** (seção 12). Caminhos a avaliar com a TI:
- as tabelas de importação de pedidos de força de vendas do WinThor;
- o fluxo de exportação de pedidos que o produto Pricing já usa para as propostas;
- o sistema de pedidos atual (Clube da Venda).

Enquanto isso não for decidido, o Vender pode ser entregue até a Revisão e o "Salvar como proposta", com o envio desligado.

---

## 11. Protótipo de referência

- **Arquivo:** `prototipo_vender_v19.html`, enviado junto com este documento (versão 19, 06/11/2026). É uma página só, com **dados fictícios**, e abre direto no navegador.
- **Para entrar:** na tela de login, escolher um vendedor da "Filial de teste". Os botões de vender aparecem para o vendedor.
- **O que ver:** Vender (as três abas), Condição com os planos, Sugeridos em abas, Catálogo com seleção múltipla, Detalhes do item, Bonificar, Revisão com a conferência, Enviados com bloqueados, cortes e faltas, e o modo sem internet ("Simular sem internet").
- **Cuidados:**
  - o protótipo é de 06/11. O app real mudou depois (acessos, faseamento, meta de mix, filtro da rota, PDF);
  - **construa o Vender sobre o app real** (`app/minha_rv/index.html`), não sobre o protótipo;
  - use o protótipo como guia de tela e de regra.

---

## 12. Decisões em aberto (com o dono do produto)

1. **Campanha × política no mesmo item:** somam ou vale a maior? Hoje o protótipo usa a maior. Confirmar com um pedido de teste na 316, sem gravar, ou com quem cadastra as campanhas.
2. **Plano "D"** (`TIPOPRAZO` G): por que usa o nível de preço 1 com prazo longo?
3. **Desconto máximo** (`PERDESCMAX`): vale só para o flex ou para o desconto total?
4. **Destino do pedido:** gravar direto no WinThor, passar pelo sistema de pedidos atual ou reaproveitar a exportação do Pricing?
5. **Supervisor vende** pela tela do vendedor? Se vender, de quem é o flex e como o pedido é identificado?
6. **Flex:**
   - vender acima da tabela gera crédito no saldo, como no WinThor?
   - teto por item (o protótipo limita em 30%)?
   - a campanha debita o flex (`NAODEBITCCRCA`)?
7. **Verba de bonificação:** o limite é por vendedor ou por fornecedor (além dos 10%)?
8. **Offline:** precisa estar na primeira versão?
9. **Quem libera cada bloqueio:** os textos de ajuda são suposição.
10. **Preço com ST** e **valor mínimo por plano**: entram na primeira versão?
11. **Do TradePRO, ainda não feito:**
    - distribuição por rede (repartir o pedido entre lojas da mesma rede);
    - check-in com GPS;
    - fotos e lâminas dos produtos.

---

## 13. Sugestão de entregas

| Etapa | Entrega | Pronto quando |
|---|---|---|
| 0 | Dados | As tabelas que faltam (seção 10) chegam ao banco de leitura, e novas rotas só de leitura entregam cliente completo, catálogo, preços e regras do dia, respeitando o escopo do perfil |
| 1 | **Aba do Cliente** (blocos A da seção 4.2) | Ficha com crédito, títulos, compras, pedidos, ajuda na RV e contato, com testes. Publicada no DEV e conferida com vendedores de teste |
| 2 | **Vender até a Revisão** | Plano, catálogo, sugeridos, preço da 316 (seção 6), conferência e efeito na RV. Envio desligado; "Salvar como proposta" e "Copiar para o WhatsApp" funcionando |
| 3 | **Propostas e Enviados** | Propostas com validade, e Enviados lendo a situação do WinThor (a rota de pedidos já existe) |
| 4 | **Envio ao WinThor** | Caminho decidido (seção 12.4), pedido de teste numa filial piloto, bloqueios conferidos com o WinThor |
| 5 | **Sem internet e carga** | Rascunhos e carga no aparelho, com reenvio automático |

**Testes mínimos:**
- os três exemplos de preço da seção 6.2;
- a conversão UN ↔ CX com embalagem inativa;
- a conferência (cada linha da seção 6.4);
- o simulado da RV sem pedido igual ao realizado com o a faturar, para todos os vendedores;
- o escopo (vendedor não vê cliente de outro vendedor).

---

## 14. Combinados de trabalho do projeto

- **DEV primeiro.** O PROD só com o OK do dono do produto.
- **Banco de leitura só com SELECT.** Nada é gravado no WinThor fora do caminho decidido para o pedido.
- **Nenhuma senha, token ou dado de cliente real em código, log, teste, print ou documento.** Exemplos e testes usam dados fictícios.
- **Pessoas são citadas pelo nome**, não pelo código.
- **Textos do app em português simples.** O usuário é vendedor, não técnico.
- **Não criar expectativa:** o Vender não é anunciado às equipes antes de a diretoria validar.
