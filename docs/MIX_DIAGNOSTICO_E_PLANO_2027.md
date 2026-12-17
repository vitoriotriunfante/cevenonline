# +MIX — diagnóstico do que existe e plano para 2027

17/12/2026. Pedido do Vitório: "reformular tudo… tem coisa redundante, desnecessária". Trabalho previsto para a pausa da Liga (19/12 a 04/01).

## Como o +MIX funciona (regra de negócio, Vitório 17/12/2026)

- O vendedor abre o +MIX no CEVEN ou pede ao JOTA. O sistema pega os clientes num raio de 3 km (no mínimo os 8 mais próximos), lista os produtos mais vendidos entre eles e tira o que o cliente já compra.
- Sobra a oportunidade, com prova social: "25 clientes da região compram, entre eles a Padaria X".
- A lista quase não muda no mês: para mudar, um item novo teria de entrar em vários vizinhos.
- Por isso o certo é congelar a lista do mês e medir se ela vira venda.
- O estudo de quinzenas mostrou que quem aumenta o mix vende mais e compra 2 vezes ou mais no mês. Isso prova que mix e venda andam juntos, mas não que o +MIX é a causa.

## Como está hoje

O fluxo diário é o workflow `mix-dataset.yml`, disparado pelo worker-cron, que roda `analises/gerar_dados_mix.js` (791 linhas, limite de 150 min).

| Etapa | De onde lê | Onde grava |
|---|---|---|
| Pedidos do mês e dos 90 dias anteriores | 3 fontes somadas: banco SQLite do Drive (`pedidos_historico_ceven.db`) + `ceven_api_pedidos(_itens)` + `ceven_api_historico_compras` | memória |
| Carteira, GPS, rota, visitas | D1 (`ceven_api_carteira`, `_rota`, `_visitas`, `ceven_gps_visita`) + uma foto de outubro em `public/dados_mix_2026-10.json` | memória |
| Lista do +MIX por cliente | **chamada direta ao CEVEN** `/mixapi/mix/gap`, um cliente por vez. Na rodada: os clientes que compraram no mês, os da rota de hoje e 1/7 da carteira por dia (rodízio) | `analises/mix_gap_hist.db` (SQLite no Drive), `oportunidades_mix_gap` (D1) e `public/mix_rec/*.json` |
| Uso | cliques do Admin (`ceven_admin_acessos_mix_dia`) + mensagens do JOTA (`bot_msgs`) | `public/dados_mix.json`, `mix_cubo.json`, `mix_cli/`, `mix_hist/`, `mix_vend/`, `vendas_mes*/` (cerca de 20 MB por mês, guardados no Git) |
| Tela `/mix` | lê os JSONs acima + `/api/mix-uso` | — |

## Problemas encontrados

1. **Fora da base única.** O GitHub chama o CEVEN direto, quando a regra é que só o `cron-varredura-central` fala com o CEVEN. Além disso, há dois bancos SQLite no Drive e os dados ficam em JSON dentro de `public/`.
2. **A mesma lista gravada 3 vezes:**
   - no `mix_gap_hist.db` do Drive;
   - no `oportunidades_mix_gap` do D1, que nenhuma tela lê e que grava cerca de 90 mil linhas por dia;
   - em `public/mix_rec/*.json`.
3. **A lista não é congelada.** `INSERT OR REPLACE` por dia, com rodízio de 1/7 da carteira: a lista de um cliente é recalculada a cada 7 dias ou quando ele está na rota. Não existe a "lista do mês" para servir de gabarito, então a conversão é medida contra uma lista que muda.
4. **Pedidos de 3 fontes misturadas.** O Drive, `ceven_api_pedidos` e `historico_compras` são juntados por número de pedido. Com o CEVEN de volta como fonte do dia (17/12), o banco do Drive é redundante.
5. **Clique no Admin sem cliente.** O CEVEN Admin dá cliques por vendedor e dia, não por cliente. Não dá para saber de qual cliente a lista foi vista. Só o JOTA tem o cliente.
6. **Medir o resultado, não o clique (Vitório, 17/12/2026).** Saber se o vendedor "viu" a lista é impossível de medir direito: ele pode ter visto na visita anterior, anotado num papel ou saber de cabeça. A medida que vale é se os itens sugeridos viram venda e se o mix cresce, qualquer que tenha sido o caminho. Clique e JOTA servem para entender o comportamento, não como prova.
7. **Dois números de conversão diferentes.** A tela mostra 2,8% (SKUs vendidos ÷ SKUs disponíveis no mês). A conferência de 17/12 mostrou outro número: das 102 mil sugestões de 10/12, 142 viraram compra até 17/12; dos 1.172 clientes que compraram na semana, 87 levaram item da lista (7,4%). É preciso fixar uma definição oficial.
8. **Tamanho do processo.** São milhares de chamadas ao CEVEN por dia, 150 min de limite e 20 MB de JSON por mês no Git. Quando a rodada falha, a tela fica com o dado velho e não avisa.

Observado nos prints do app do CEVEN (v7.914): na aba "+MIX" do Nilton Gomes, o "Impacto estimado" aparece vazio e a lista do universo mostra só códigos (#1664727), sem nome. É assunto do app, não desta base.

## Comparação CEVEN × regra própria no D1 (17/12/2026, dados reais)

**Método.**
- **Lista do CEVEN:** a completa que o vendedor viu, gravada em 10/12 às 05h27 (`public/mix_rec`, commit 80170bdd).
- **Lista própria (D1):** mesma regra (vizinhos da carteira do vendedor num raio de 3 km, no mínimo 8; produtos que eles compraram nos últimos 90 dias; menos o que o cliente comprou nos últimos 90 dias), ordenada por quantos vizinhos compram e cortada no mesmo tamanho da lista do CEVEN.
- **Resultado:** compras de 10/12 a 17/12 no CEVEN.
- **Base:** 25.205 clientes nas 11 filiais.

| | CEVEN | Regra D1 |
|---|---|---|
| Itens da lista que viraram compra nova | 0,52% (3.065) | 1,62% (9.201) |
| Clientes com pelo menos 1 acerto | 1.706 | 3.686 |
| Acerto nos 5 primeiros da lista | 1,46% | 4,25% |
| Produtos novos comprados na semana que estavam na lista | 5,3% | 15,9% |
| Acertos que eram reativação (comprava antes de 10/09) | 16% | 46% |
| Acerto só em produto nunca comprado | 0,43% | 0,87% |

- As duas listas coincidem em 41% dos itens.
- O D1 ganha nas 11 filiais.
- O teste favorece o CEVEN, porque o vendedor viu a lista do CEVEN, não a do D1, e mesmo assim o D1 ganhou.
- A lista do CEVEN tem mediana de 12 itens por cliente; os 10% maiores passam de 61.

### Confirmação com base justa (17/12/2026, workflow mix-teste-listas.yml, run 50059884904)

**Método.**
- Mesmo universo de vizinhos que o CEVEN usou (gravado em `mix_gap_hist.db`).
- Histórico completo de pedidos (banco do Drive, que vai até 06/11).
- Listas de 20 a 23/10, com cerca de 17 mil clientes por dia; compras nos 14 dias seguintes.

| | CEVEN | Regra D1 |
|---|---|---|
| Acerto em 7 dias | 0,34% (4.314) | 0,71% (8.939) |
| Acerto em 14 dias | 0,53% (6.681) | 1,07% (13.459) |
| Clientes com acerto (14 dias) | 3.875 | 6.682 |
| Dos produtos novos comprados, estavam na lista | 7,95% | 16,02% |
| Reativação nos acertos | 14,6% | 20,9% |
| Só produto nunca comprado | 0,45% | 0,85% |

- O D1 dá cerca de 2 vezes o acerto do CEVEN em todos os 4 dias.
- As duas listas coincidem em 51% dos itens.
- Conclusão: a regra simples ("quantos vizinhos compram", excluindo só o que o cliente comprou nos 90 dias) acerta o dobro, mesmo com os mesmos vizinhos.

**Por que a diferença (hipóteses):**
1. O CEVEN parece excluir tudo que o cliente já comprou alguma vez. Assim, deixa de fora a reativação (comprava e parou), que é a venda mais fácil e que a regra dos 60 dias manda recomendar.
2. A ordem do CEVEN puxa indústria e valor estimado; a do D1 é só "quantos vizinhos compram".

**Limites:**
- Uma semana só (10 a 17/12).
- O histórico de 90 dias veio da cópia local do banco do Drive (até 03/11) somada ao D1 (desde 26/11). O buraco de 04 a 25/11 faz o D1 achar que o cliente "nunca comprou" alguns itens que comprou nesse intervalo.
- Coordenadas só de quem esteve na rota do CEVEN.

**O que falta no D1 para calcular sozinho (sem o Drive):**
- `ceven_api_carteira` está quebrada: TSJ tem 54 mil clientes e as outras de 36 a 3 mil, sem latitude/longitude.
- `ceven_api_historico_compras` vem sem código do cliente.
- Pedido item a item só desde 26/11; os 90 dias completos só no fim de fevereiro, a não ser que se carregue o histórico de 12 meses do Partner.

**Recomendação:** não escolher uma lista; usar as duas.
- Gravar as duas listas do mês e medir as duas, todo mês.
- Mostrar ao vendedor (JOTA) a que converter melhor.
- Levar ao time do CEVEN a regra da reativação e da ordem.

## Proposta para 2027

**Uma lista por cliente por mês, gravada uma vez, no D1.**

1. **`mix_lista_mes`** (mes, filial, cnpj, rca, codprod, produto, industria, ordem, n_vizinhos, penetracao, vizinhos_json, capturado_em).
   - `INSERT OR IGNORE`: a primeira lista do cliente no mês fica como gabarito.
   - Cliente novo entra quando aparecer.
   - Volume: cerca de 18 mil clientes × 10 a 30 itens, na faixa de 200 a 500 mil linhas por mês, gravadas uma vez.
2. **Quem calcula.** O `cron-varredura-central` (único que fala com o CEVEN) chama `/mixapi/mix/gap` de madrugada, 1/7 da carteira por noite. Na primeira semana do mês, todos os clientes têm lista.
3. **`mix_exposicao`** (dia, filial, rca, cnpj, canal: jota/admin, hora).
   - JOTA: por cliente.
   - Admin: por vendedor e dia, até o CEVEN dar o cliente. Pedir isso ao CEVEN.
4. **Conversão (visão no D1).** Item da lista comprado pelo cliente depois de `capturado_em`, conferido em `ceven_api_pedidos_itens`, com data, vendedor e valor. Definição oficial proposta: **itens da lista que viraram compra ÷ itens da lista**, por cliente, vendedor, supervisor, filial, produto e indústria.
5. **Indicadores principais:**
   - % dos itens da lista do mês que viraram venda;
   - mix do cliente no mês contra o mês anterior.
   Os dois saem por cliente, vendedor, supervisor, filial, produto e indústria. O uso (cliques e JOTA) entra ao lado, para mostrar o comportamento de quem acompanha o número.
6. **Tela `/mix`.** Lê do D1 por API. Somem os JSONs em `public/`.
7. **JOTA.** "Dos 10 sugeridos ao Nilton, ele comprou 2", com ranking de quem converte. Em 2027 pode virar regra da Liga ("item da lista convertido").
8. **Desligar depois de 2 semanas batendo:**
   - `mix_gap_hist.db`;
   - `oportunidades_mix_gap` e `/api/mix-gap-carga`;
   - os JSONs `mix_*` e `dados_mix*` em `public/`;
   - a leitura do `pedidos_historico_ceven.db` pelo +MIX;
   - a chamada ao CEVEN de dentro do GitHub.

## Decisões do Vitório (pendentes)

1. Lista: gravar e medir as duas (CEVEN e regra própria). Pelo teste de 17/12, a regra própria converteu 3 vezes mais. Decidir qual o JOTA mostra.
2. Quando a nova estrutura bater por 2 semanas, desligar as 3 cópias antigas.
