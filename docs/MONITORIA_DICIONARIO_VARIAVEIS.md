# MONITOR.IA — Dicionário de variáveis (camada 1: coletar tudo)

**Decisão (Vitório, 01/12/2026):** medir tudo o que acontece na rota a partir de agora, mesmo o que ainda não vira alerta.

**Base:** tabela `fato_visita` no D1, uma linha por dia × filial × vendedor × cliente.
- **Como grava:** fotografada toda noite (varredura `so=noite` das 01h e 03h, ontem e hoje); manual com `/api/cron-ceven-admin?so=fato&dia=` ou `&de=&ate=`.
- **Por que fotografar:** o CEVEN guarda só 2 dias de rota e visitas. O que não for fotografado se perde.
- **Histórico gravado:** desde 12/11 (check-in do Clube).

**Legenda:** ✅ já gravado em `fato_visita` · 🟡 a fonte existe, falta ligar · 🔴 falta a fonte.

## 1. A visita

| Pergunta do Vitório | Variável | Fonte | Status |
|---|---|---|---|
| O cliente estava na rota? | `planejada`, `ordem_rota` | CEVEN rota | ✅ desde 30/11 |
| Teve visita? | `visitou`, `checkin`, `checkout`, `n_checkins` | Clube | ✅ desde 12/11 |
| O tempo de visita foi adequado? | `dur_min` | Clube | ✅ |
| Onde fez o check-in (prova de visita)? | `ceven_checkin_lat/lng`, `ceven_status`, `ceven_na_rota` | CEVEN visitas | ✅ desde 30/11; distância até o cliente ainda vazia no CEVEN 🔴 |
| O vendedor justificou? O quê? | `justificou`, `motivo`, `just_hora` | Clube | ✅ |
| Justificou sem visitar? | `just_sem_visita` | Clube | ✅ |
| Dia da semana | `dow` | — | ✅ |

## 2. A venda

| Pergunta | Variável | Fonte | Status |
|---|---|---|---|
| Teve pedido no dia? Quanto? | `pedido_clube`, `valor_clube`, `pedido_ceven`, `valor_ceven`, `converteu` | Clube + CEVEN | ✅ (Clube desde 17/11) |
| Status do pedido (bloqueado, faturado) | `status_ceven` | CEVEN | ✅ desde 26/11 |
| Mix do pedido | `skus` | CEVEN | ✅ |
| Pedido no dia da rota ou fora? | `planejada` × `converteu`; pedido de cliente fora da rota entra como linha com `planejada=0` | — | ✅ |
| O cliente compra na 1ª ou na 2ª visita? | sequência de `fato_visita` por cliente | — | ✅ derivável (análise) |
| Dias sem compra / última compra | `data_ultima_compra`, `dias_sem_compra` | CEVEN rota | ✅ desde 30/11 |
| Que dia / horário o cliente mais compra? | histórico de pedidos por cliente | CEVEN histórico de compras (desde 26/11) + Clube | 🟡 visão `cliente_rfm` (lote noturno) |
| O que comprou e parou? | cliente × produto × mês | CEVEN histórico de compras + GEROT cliente×indústria | 🟡 guardar mês a mês (hoje o GEROT só tem o mês atual e o anterior) |
| Mix do cliente vs mix da filial | cliente × indústria | GEROT | 🟡 |

## 3. O supervisor

| Pergunta | Variável | Fonte | Status |
|---|---|---|---|
| Quem é o supervisor (árvore do admin) | `sup_id`, `sup_nome` | `arvore_supervisores` | ✅ |
| O supervisor recebeu alerta sobre esse vendedor no dia? | `alertas_sup_dia` | `monitoria_envios` | ✅ |
| O alerta virou ação? Em quanto tempo? | alerta → resposta → RET/check-in/pedido em 24h | `bot_msgs` + `fato_visita` | 🟡 tabela `fato_alerta` |
| O supervisor estava na rota (RET)? Tempo na loja? Nota? | RET por vendedor × cliente × dia | CEVEN admin (`supervisores_ret_detalhe`) | 🟡 desmontar o JSON por visita |
| Frequência e último RET com o vendedor | derivado | idem | 🟡 |
| Plano de ação lançado | `plano_acao_dia` | CEVEN gerente | 🟡 |
| Compromisso matinal | `supervisores_dia` | CEVEN admin | 🟡 |

## 4. Resultado e jogo

| Pergunta | Variável | Fonte | Status |
|---|---|---|---|
| Lances da Champions no dia | `lances_dia` | `tv_lances` | ✅ (pontos 🟡) |
| Meta, faturado, positivação, recorrência do vendedor | — | GEROT / CEVEN admin | 🟡 `fato_vendedor_mes` |
| IVs por indústria | — | GEROT | 🟡 |

## Próximas camadas

- **2. Experimentação:**
  - grupo de controle por supervisor;
  - alerta por evento, com limite por pessoa por dia;
  - 1 mensagem por dia ao vendedor do grupo de teste: lista de clientes quentes.
- **3. Modelos:**
  - probabilidade de compra na visita (recência, ciclo, dia da semana);
  - em janeiro: em quem o alerta muda o resultado, e o perfil dos melhores vendedores com controle de carteira e território.
- **4. Tela:** funil por alerta, efeito contra o grupo de controle, variáveis que mais explicam a conversão e previsões do dia.
