# CATÁLOGO DOS DADOS — O QUE JÁ ESTÁ NO D1

> **Não editar à mão.** Gerado por `node scripts/catalogo_d1.mjs` em 2026-12-09 13:45 UTC, lendo o D1 de produção. Descrições: `docs/catalogo_descricoes.json` (essa sim se edita).
> **Regra:** antes de dizer que um dado não existe, de propor coletar algo ou de responder de onde vem um número, procurar aqui. Quem grava cada tabela: [MAPA_DADOS_GERADO.md](MAPA_DADOS_GERADO.md).

**213 tabelas · 186 com dado · 27 vazias.**

## Índice
- CEVEN Partner (API oficial do CEVEN) (18)
- Clube da Venda (atividade ao vivo) (20)
- GEROT (oficial: faturamento, metas, campo) (40)
- JOTA / WhatsApp (19)
- MONITOR.IA / Cérebro (6)
- Outros (103)
- TV / Liga (7)

## CEVEN Partner (API oficial do CEVEN)

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `ceven_api_hist_cliente_forn_mes` | 348.960 | mes: 2026-05 → 2026-12 (8) | 11 | Cliente (CNPJ) x indústria x mês: pedidos, SKUs, quantidade, valor, última compra Fonte: CEVEN Partner historico_compras. Uso: mix por cliente sem depender do GEROT; mesmo período do cliente_pedido_hist. |
| `cliente_pedido_hist` | 283.397 | dia: 2026-05-06 → 2026-12-08 (212) | 11 | 1 linha por pedido do cliente: filial, número, dia, dia da semana, CNPJ, vendedor, valor, itens, SKUs, indústrias Fonte: CEVEN Partner historico_compras (bloco historico_12m, carga por filial); sem código do cliente: cruzar pelo CNPJ. Uso: ritmo/ciclo de compra (cérebro: compra vencendo hoje). Começa entre 06/05 (TSJ) e 06/08 (MCD/TCG) conforme a filial. |
| `ceven_api_pedidos_itens` | 219.062 | dia: 2026-11-26 → 2026-12-09 (13) | 11 | Itens dos pedidos (90 dias) Fonte: CEVEN Partner. |
| `ceven_api_historico_compras` | 173.764 | dia: 2026-11-26 → 2026-12-08 (12) | 11 | Item a item das compras (janela de 90 dias, apagado depois) Fonte: CEVEN Partner. |
| `ceven_api_carteira` | 59.733 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, codigo_cliente, cnpj, razao_social, fantasia, vendedor_id, cidade, uf, latitude, longitude, segmento, ativo… |
| `ceven_api_visitas` | 41.545 | dia: 2026-11-30 → 2026-12-09 (8) | 11 | Visitas do dia: na rota, check-in, horário Fonte: CEVEN Partner. Uso: Matinal (visitas de ontem). |
| `ceven_api_rota` | 35.753 | dia: 2026-11-30 → 2026-12-08 (7) | 11 | Rota do dia por vendedor: cliente, CNPJ, data da última compra Fonte: CEVEN Partner. Uso: rota planejada; cérebro. |
| `ceven_api_pedidos` | 27.537 | dia: 2026-11-26 → 2026-12-09 (13) | 11 | Pedidos digitados no CEVEN Fonte: CEVEN Partner. |
| `ceven_api_devolucoes_itens` | 19.632 | dia: 2026-11-03 → 2026-12-09 (31) | 11 | _sem descrição_ · colunas: filial, numero_nota, dia, codigo_produto, descricao, fornecedor, quantidade, valor, motivo, nao_pediu, sincronizado_em |
| `ceven_api_devolucoes` | 3.561 | dia: 2026-11-03 → 2026-12-09 (31) | 11 | Devoluções com motivo principal, itens e 'não pediu' Fonte: CEVEN Partner. Uso: Liga (devolução) e cérebro. |
| `ceven_api_compromisso_vend` | 3.040 | dia: 2026-11-26 → 2026-12-09 (10) | 11 | Compromisso matinal do supervisor POR VENDEDOR: positivação, eficácia e faturamento registrados Fonte: CEVEN Partner bloco supervisores. Uso: conferir compromisso x realizado. |
| `ceven_api_resumo_mes` | 1.076 | mes: 2026-11 → 2026-12 (2) | 11 | _sem descrição_ · colunas: mes, filial, vendedor_id, dia_json, mes_json, mix_mes, hash, sincronizado_em |
| `ceven_api_supervisores_ret` | 750 | dia: 2026-11-26 → 2026-12-09 (10) | 10 | RET do supervisor: cada visita com vendedor, cliente, check-in e checkout Fonte: CEVEN Partner bloco supervisores (Locomotiva); a Partner ignora a data pedida — o dia vem do check-in. Uso: rota do supervisor (tela Supervisores). |
| `ceven_api_equipe` | 586 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, vendedor_id, vendedor_nome, supervisor_id, supervisor_nome, gerente, canal, ativo, meta_faturamento_mes, meta_positivacao_mes, hash, sincronizado_em |
| `ceven_api_supervisores_compromisso` | 433 | dia: 2026-11-26 → 2026-12-09 (10) | 11 | Compromisso por supervisor/dia (antigo; 1 linha por supervisor, o último vendedor sobrescreve) Fonte: CEVEN Partner. |
| `ceven_api_cursor` | 43 | sem coluna de período | 12 | _sem descrição_ · colunas: bloco, filial, ultimo_sync_em, cursor_desde, status, linhas, duracao_ms, erro |
| `ceven_api_linkup` | 0 | — | 0 | _sem descrição_ · colunas: filial, solicitacao_id, cnpj, vendedor_id, status, criado_em, dados_json, hash, sincronizado_em |
| `ceven_api_prospects` | 0 | — | 0 | _sem descrição_ · colunas: filial, prospect_id, cnpj, nome, vendedor_id, status, criado_em, dados_json, hash, sincronizado_em |

## Clube da Venda (atividade ao vivo)

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `clube_checkin` | 132.299 | dia: 2026-11-12 → 2026-12-09 (22) | 11 | Check-in/checkout do Clube da Venda Fonte: Clube da Venda. Uso: atividade ao vivo. |
| `clube_roteiro` | 77.619 | dia: 2026-11-18 → 2026-12-09 (15) | 11 | _sem descrição_ · colunas: dia, filial, rca, cliente, nome, cnpj, razao, fantasia, cidade, bairro, endereco, recorrencia… |
| `clube_justificativa` | 59.550 | dia: 2026-09-14 → 2026-12-09 (51) | 11 | Justificativas de não venda Fonte: Clube da Venda. |
| `clube_carteira_cliente` | 53.169 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, cliente, cnpj, razao, fantasia, atividade_comercial, cidade, bairro, endereco, latitude, longitude… |
| `clube_pedido` | 45.190 | dia: 2026-11-17 → 2026-12-09 (20) | 11 | Pedidos colocados no Clube da Venda (ao vivo) Fonte: Clube da Venda. |
| `clube_venda_dia` | 15.323 | dia: 2026-11-12 → 2026-12-09 (27) | 11 | _sem descrição_ · colunas: dia, filial, rca, sup_cod, nome, total_pedido, total_faturado, roteiros, visitas_rota, ped_rota, ped_fora, ped_total… |
| `clube_rodada` | 1.506 | dia: 2026-11-12 → 2026-12-09 (27) |  | _sem descrição_ · colunas: id, dia, lido_em, vendedores, checkins, justificativas, nao_sinc, falhas, duracao_s, gate_json |
| `clube_combo_venda` | 1.393 | dia: 2026-11-28 → 2026-11-28 (1) | 1 | _sem descrição_ · colunas: dia, filial, pedido, cod_produto, cod_combo, rca, cliente, desc_produto, desc_combo, quantidade, preco, pct_desconto… |
| `clube_representante` | 905 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, nome, supervisor, tipo_canal, telefone, email, imei, versao, ativo, online, carga_pendente… |
| `clube_fornecedor_dia` | 635 | dia: 2026-11-28 → 2026-11-28 (1) | 12 | _sem descrição_ · colunas: dia, filial, fornecedor, venda, pct_venda, positivacao, pct_positivacao, skus, skus_total, skus_vendidos, filiais_lista, hash… |
| `clube_coleta_status` | 609 | dia: 2026-11-12 → 2026-11-28 (17) |  | _sem descrição_ · colunas: id, dia, lido_em, vendedores, falhas, duracao_s |
| `clube_acompanhamento_dia` | 477 | dia: 2026-11-28 → 2026-11-28 (1) | 10 | _sem descrição_ · colunas: dia, filial, rca, sup_cod, sup_nome, nome, carteira, objetivo_visitas, visitas, pedidos_venda, pedidos_rota, pedidos_fora… |
| `clube_alerta_aparelho` | 90 | dia: 2026-11-28 → 2026-11-28 (1) | 1 | _sem descrição_ · colunas: dia, filial, rca, acao, data_hora, nome, descricao, lido_em |
| `clube_roteiro_leitura` | 15 | dia: 2026-11-18 → 2026-12-09 (15) |  | _sem descrição_ · colunas: dia, filiais, linhas, lido_em |
| `clube_mix_foco` | 3 | sem coluna de período |  | _sem descrição_ · colunas: id, data_inicial, data_final, descricao, produto, tipo, hash, lido_em |
| `clube_atendimento_dia` | 0 | — | 0 | _sem descrição_ · colunas: dia, filial, rca, sup_cod, nome, total_pedido, total_troca, roteiro, visitas_rota, rendimento, inicio_rota, termino_rota… |
| `clube_combo_estoque` | 0 | — | 0 | _sem descrição_ · colunas: dia, filial, rca, cod_combo, nome_rca, desc_combo, editavel, qtd_vendida, verba, estoque_inicial, estoque_atual, hash… |
| `clube_km_dia` | 0 | — | 0 | _sem descrição_ · colunas: dia, filial, rca, sup_cod, nome, km_programado, km_percorrido, km_diferenca, hash, lido_em |
| `clube_produto` | 0 | — |  | _sem descrição_ · colunas: codigo, descricao, desc_simplificada, fornecedor, prioridade, estoque, qtd_caixa, unidade, embalagem, ean13, dun14, hash… |
| `clube_saude_carga` | 0 | — |  | _sem descrição_ · colunas: dia, arquivo_erro, data_inicial, data_final, status_carga, lido_em |

## GEROT (oficial: faturamento, metas, campo)

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `gerot_cliven_carteira` | 574.672 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, filial, rca, rca_int, cod_sup, perfil, cliente, forn_cod, positivado, fat_mes, m1, media_3m… |
| `gerot_pedido` | 485.952 | mes: 2026-08 → 2026-12 (5) | 11 | 1 linha por pedido/NF (filial, vendedor, cliente, CNPJ, data, valores em dados) Fonte: GEROT. Uso: pedido oficial faturado; ago/2026 em diante. |
| `gerot_cliente_forn_mes` | 373.370 | mes: 2026-08 → 2026-12 (5) | 11 | Cliente x vendedor x indústria (fornecedor) x mês Fonte: GEROT. Uso: mix por cliente; ago–dez/2026. |
| `gerot_cliente_mes` | 367.247 | mes: 2025-11 → 2026-12 (6) | 11 | Cliente x vendedor x mês: faturamento líquido, carteira, positivação (JSON em dados) Fonte: GEROT. Uso: positivação e carteira por cliente. |
| `gerot_rfv_clientes` | 103.582 | mes: 2026-11 → 2026-12 (2) | 11 | RFV do cliente (recência, frequência, valor, segmento, dias sem compra, valor 120d) — FOTO do dia da coleta Fonte: GEROT. Uso: segmentar carteira. Só nov e dez/2026 (meses antigos seriam a foto de hoje: não gravar). |
| `gerot_pedido_entrada` | 51.656 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, pedido, rca, cnpj, entrada, visto_em, mp, nforn, skus |
| `gerot_cliven_clientes` | 43.090 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, cliente, cnpj, nome, cep, rede, uf, municipio, tipologia, status, motivo_bloqueio, hash… |
| `gerot_jbp_sku` | 37.600 | mes: 2026-08 → 2026-12 (5) | 11 | JBP por SKU e mês Fonte: GEROT. |
| `gerot_dim_agregado` | 37.100 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, dim, filial, chave, nome, dados, hash, em |
| `gerot_batalha_carrinho` | 32.374 | mes: 2026-08 → 2026-12 (5) | 11 | Batalha do carrinho por mês Fonte: GEROT. |
| `gerot_vendas` | 25.805 | mes: 2025-11 → 2026-12 (6) | 11 | _sem descrição_ · colunas: mes, filial, rca, fornecedor, cod_sup, supervisor, vendedor, dados, hash, em, rca_int, fat_liq… |
| `gerot_recorrencia_clientes` | 23.387 | mes: 2026-11 → 2026-12 (2) | 11 | Recorrência de compra por cliente (foto do dia da coleta) Fonte: GEROT. |
| `gerot_est_winthor` | 12.035 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, sku, produto, fornecedor, depto, secao, dias_estoque, valor, caixas, peso_kg, disponivel, estoque… |
| `gerot_curva_neg_margem` | 10.703 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, filial, pedido, nf, data, rca, vendedor, sup_cod, cliente, cnpj, itens, fat_bruto… |
| `gerot_rfv_resumo` | 7.782 | mes: 2026-11 → 2026-12 (2) | 12 | _sem descrição_ · colunas: mes, filial, sup_cod, rca, segmento, clientes, valor_120d, em |
| `gerot_carteira` | 7.652 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, pedido, rca, vendedor, sup_cod, entrada, origem, status, situacao, motivo, cliente, cnpj… |
| `gerot_devolucao_motivo_vend` | 7.118 | mes: 2026-08 → 2026-12 (5) | 11 | Devoluções por motivo, vendedor e mês Fonte: GEROT. |
| `gerot_recorrencia_faixas` | 6.170 | mes: 2026-11 → 2026-12 (2) | 12 | _sem descrição_ · colunas: mes, filial, sup_cod, rca, faixa, clientes, valor_3m, em |
| `gerot_desvio_mes` | 4.070 | mes: 2026-08 → 2026-12 (5) | 12 | Níveis: brasil:5 filial:55 fornecedor:698 supervisor:574 vendedor:2738. |
| `gerot_vendedor_mes` | 3.772 | mes: 2025-11 → 2026-12 (6) | 11 | Faturamento, meta, carteira, captação, positivação e meta de positivação por vendedor e mês + campo dados com ~80 indicadores (mix SKU/cliente, ticket, cortes, tendência, M-1/3M/A-1). Ago–Out: colunas promovidas NULL, ler json_extract(dados); ignorar rca com / Fonte: GEROT. Uso: as 4 metas da RV (faturamento, positivação, mix realizado; recorrência vem de gerot_recorrencia_pasta). Estudo da RV: simulador_rv/. |
| `gerot_dre_mes` | 3.473 | mes: 2026-08 → 2026-12 (5) | 12 | DRE por filial e mês (margem) Fonte: GEROT. Níveis: brasil:5 filial:55 fornecedor:309 supervisor:534 vendedor:2570. |
| `gerot_campo_mes` | 3.171 | mes: 2026-08 → 2026-12 (5) | 12 | Indicadores do CAMPO do GEROT (tela Visão Campo – IV) por mês e por nível (brasil/filial/supervisor/vendedor): eficiência %, eficácia %, 1º check-in, último checkout, minutos de visita, minutos de rota, hora do 1º pedido, % pedidos após 18h, venda captada, pedidos captados, venda sem visita, % sem visita, cobertura de PDV %, carteira visitada % Fonte: GEROT (gerot-coleta.yml → gerot-carga). Uso: estudo do que influencia a venda; pontuação mista; comparar vendedor x colegas mês a mês. GEROT só tem desde ago/2026. Níveis: brasil:5 filial:55 supervisor:432 vendedor:2679. |
| `gerot_pmi_mes` | 2.905 | mes: 2026-11 → 2026-12 (2) | 12 | Níveis: brasil:2 filial:22 supervisor:377 vendedor:2504. |
| `gerot_recorrencia_pasta` | 2.501 | mes: 2026-09 → 2026-12 (4) | 11 | Recorrência da RV (lista/pasta GEROT): objetivo, meta (80%), positivados, faturado, PDVs a faturar, por vendedor/supervisor/filial Fonte: GEROT. Uso: 4ª meta da RV (20%). Só nov/2026 em diante; vendedor com 2 pastas usa a do supervisor atual. Regras: simulador_rv/. Níveis: filial:44 supervisor:362 vendedor:2095. |
| `gerot_cadastro_clientes` | 1.615 | mes: 2026-08 → 2026-12 (5) | 12 | _sem descrição_ · colunas: mes, filial, sup_cod, rca, cadastrados, cadastrados_dia, ja_compraram, pct_primeira_compra, bloqueados, excluidos, saldo, em |
| `gerot_fefo` | 1.580 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, sku, lote, produto, fornecedor, depto, secao, marca, faixa, validade, dias_vencer, pct_vida… |
| `gerot_filial_dia` | 1.412 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, filial, data, dados, hash, em |
| `gerot_supervisor_mes` | 1.025 | mes: 2025-11 → 2026-12 (6) | 11 | Os mesmos números do vendedor, somados por supervisor e mês Fonte: GEROT. |
| `gerot_horario` | 986 | sem coluna de período |  | _sem descrição_ · colunas: id, lido_em, ok, ultima, carga, posicao, segundos, erro |
| `gerot_devolucao_motivo` | 984 | mes: 2026-08 → 2026-12 (5) | 12 | Devoluções por motivo e mês Fonte: GEROT. |
| `gerot_histograma_margem` | 958 | mes: 2026-08 → 2026-12 (5) | 12 | _sem descrição_ · colunas: mes, filial, tipo, faixa, itens, fat_bruto, margem_rs, margem_pct, em |
| `gerot_carga_controle` | 728 | mes: 2026-03 → 2026-12 (7) |  | _sem descrição_ · colunas: lote_id, mes, etapa, status, filiais, linhas, gravadas, removidas, posicao, detalhe, iniciado_em, atualizado_em |
| `gerot_recorrencia` | 537 | mes: 2026-11 → 2026-11 (1) | 11 | Níveis: filial:11 supervisor:82 vendedor:444. |
| `gerot_coleta_status` | 420 | mes: 2025-11 → 2026-12 (8) |  | _sem descrição_ · colunas: id, mes, linhas, enviadas, posicao, colunas, em |
| `gerot_historico_supervisores` | 390 | mes: 2026-08 → 2026-11 (4) |  | _sem descrição_ · colunas: id, mes, supervisor, media_ponderada, faturado, faturado_carteira, captacao, positivacao, mix, cortes, devolucao, criado_em |
| `gerot_historico_industrias` | 300 | mes: 2026-08 → 2026-11 (4) |  | _sem descrição_ · colunas: id, mes, fornecedor, fornecedor_limpo, media_ponderada, faturado, faturado_carteira, captacao, positivacao, mix, cortes, devolucao… |
| `gerot_historico_filiais` | 96 | mes: 2026-08 → 2026-11 (4) | 55 | _sem descrição_ · colunas: id, mes, filial, media_ponderada, faturado, faturado_carteira, captacao, positivacao, mix, cortes, devolucao, tmf… |
| `gerot_filial_mes` | 66 | mes: 2025-11 → 2026-12 (6) | 11 | Os mesmos números por filial e mês Fonte: GEROT. |
| `gerot_metas_pna` | 3 | mes: 2026-11 → AMOSTRA_META (3) |  | Metas PNA Fonte: GEROT. |
| `gerot_cliven_resumo` | erro | — |  | _sem descrição_ · colunas: mes, filial, cod_sup, rca, vendedor, supervisor, gerente, perfil, clientes_carteira, clientes_ativos, clientes_bloq, positivados… |

## JOTA / WhatsApp

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `bot_contexto` | 40.615 | sem coluna de período |  | _sem descrição_ · colunas: celular, json, em |
| `bot_msgs` | 27.964 | sem coluna de período |  | Todas as mensagens do JOTA (entrada e saída) Fonte: bot WhatsApp. |
| `jota_foco_dia` | 1.352 | dia: 2026-11-11 → 2026-12-09 (19) | 11 | _sem descrição_ · colunas: dia, filial, rca, clientes_json, em |
| `bot_sugestoes` | 707 | sem coluna de período | 12 | _sem descrição_ · colunas: id, quando, celular, nome, papel, filial, texto, sobre, situacao, resposta, feito_em |
| `wa_cota` | 548 | dia: 2026-11-09 → 2026-12-09 (19) |  | Pessoas/mensagens iniciadas por dia (teto antiban; teto em config_flags wa_teto) Fonte: functions/_lib/jota/base.js. |
| `bot_contatos` | 509 | sem coluna de período | 11 | Contatos do JOTA: celular, nome, papel, filial, grupo, rca, CPF, situação Fonte: Central JOTA. |
| `bot_contatos_log` | 470 | sem coluna de período |  | _sem descrição_ · colunas: id, quando, celular, acao, antes, depois |
| `jota_campanha_sim` | 189 | sem coluna de período |  | _sem descrição_ · colunas: id, celular, papel, ordem, criado_em, enviado_em |
| `jota_auditoria` | 150 | sem coluna de período |  | _sem descrição_ · colunas: id, em, origem, ok, total, resumo_json, falhas_json, amarracao_json |
| `bot_envio_fila` | 74 | sem coluna de período |  | _sem descrição_ · colunas: id, celular, numero, nome, texto, tipo, tentativas, criado_em |
| `jota_aprendizados` | 68 | dia: 2026-11-21 → 2026-12-08 (13) |  | _sem descrição_ · colunas: id, dia, categoria, pergunta_exemplo, ocorrencias, diagnostico, acao_sugerida, sinonimo_chave, criado_em |
| `jota_piloto` | 23 | sem coluna de período |  | _sem descrição_ · colunas: celular, criado_em |
| `jota_gabarito` | 19 | sem coluna de período |  | _sem descrição_ · colunas: id, quando, hoje, passou, casos, aprovados, geral, por_papel, falhas |
| `jota_dev_tarefas` | 13 | sem coluna de período |  | _sem descrição_ · colunas: id, criado_em, origem, texto, categoria, exemplo, status, resposta, feito_em |
| `bot_avisos_equipe` | 8 | sem coluna de período | 4 | _sem descrição_ · colunas: id, quando, celular, quem, filial, texto, situacao |
| `bot_reproc` | 8 | sem coluna de período |  | _sem descrição_ · colunas: id, n, em |
| `bot_sem_acesso_excluidos` | 6 | sem coluna de período | 5 | _sem descrição_ · colunas: filial, sup_id, sup_nome, motivo, em |
| `jota_sinonimos` | 2 | sem coluna de período |  | _sem descrição_ · colunas: termo, significa, origem, criado_em |
| `jota_admin_pendente` | 0 | — |  | _sem descrição_ · colunas: celular, acao_json, resumo, criado_em |

## MONITOR.IA / Cérebro

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `monitoria_envios` | 1.965 | data: 2026-11-14 → 2026-12-09 (20) | 13 | Toda mensagem proativa: regra, destino, papel, status (ENVIADO, SEM_CONTATO, BLOQUEADO_COTA, COTA_PAPEL...) Fonte: MONITOR.IA, cérebro, foco. Uso: funil e cards da Central. |
| `monitoria_eventos` | 1.136 | dia: 2026-11-30 → 2026-12-09 (8) | 11 | Níveis: 1:1071 2:35 3:13 4:5 5:4 6:3 7:5. |
| `cerebro_dia` | 524 | dia: 2026-12-08 → 2026-12-09 (2) | 11 | Leitura do cérebro por vendedor e dia: nota, sinais, cadeia, clientes a salvar, escada de toques Fonte: functions/_lib/monitoria/cerebro.js. Uso: tela /cerebro, pontaria (?avaliar=). Níveis: null:347 melhorou:77 supervisor:22 vendedor:78. |
| `monitoria_lab_dia` | 463 | dia: 2026-11-26 → 2026-12-08 (12) | 11 | Laboratório do experimento T x C por supervisor e dia Fonte: functions/_lib/monitoria/laboratorio.js. |
| `monitoria_roi` | 54 | data: 2026-11-16 → 2026-11-16 (1) | 10 | _sem descrição_ · colunas: id, data, filial, supervisor, tipo, referencia, rca, valor_em_risco, valor_recuperado, status, detalhe, criado_em… |
| `monitoria_experimento` | 50 | periodo: dez26 → dez26 (1) | 11 | _sem descrição_ · colunas: periodo, filial, sup_chave, sup_nome, braco, criado_em |

## Outros

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `pedido_status_hist` | 169.219 | sem coluna de período |  | _sem descrição_ · colunas: num, status, visto_em |
| `fato_visita` | 101.148 | dia: 2026-11-12 → 2026-12-08 (24) | 11 | Fato do dia por visita: planejada, visitou, converteu, check-in, duração, valor Clube/CEVEN, dias sem compra Fonte: montado pelo cron-ceven-admin (so=fato) a partir das fontes do dia. Uso: normal de cada vendedor (cérebro, laboratório); desde 12/11/2026. |
| `rota_planejada` | 88.291 | dia: 2026-11-23 → 2026-12-16 (18) | 11 | _sem descrição_ · colunas: dia, filial, rca, cliente, nome, cnpj, ult_compra, lido_em |
| `pedido_status` | 74.054 | sem coluna de período | 11 | _sem descrição_ · colunas: num, filial, rca, id_cliente, data_pedido, status, valor, valor_winthor, categoria_corte, itens_cortados, final, primeiro_em… |
| `prospects_mapa` | 58.544 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, cnpj, json, em |
| `notif_lance_enviado` | 55.516 | dia: 2026-10-07 → 2026-12-09 (39) | 12 | _sem descrição_ · colunas: dia, filial, chave, enviado_em |
| `oportunidades_mix_gap` | 41.375 | sem coluna de período |  | _sem descrição_ · colunas: id, data_snapshot, rca_codigo, filial_id, target_cnpj, id_cliente, razao_social, total_universo, impacto_total_estimado, industria, n_vizinhos_compram, penetracao_pct… |
| `ficha_cliente` | 36.316 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, id_cliente, hash, json, em |
| `varredura_central_rca` | 27.966 | sem coluna de período |  | _sem descrição_ · colunas: rca_codigo, filial_sigla, data_ref, roteiro_json, produtividade_json, dashboard_json, devolucoes_json, falhas, updated_at, roteiro_em, prod_em, roteiro_mes_json… |
| `cliente_focos` | 24.813 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, id_cliente, tag, origem, atualizado_em |
| `ceven_gps_visita` | 17.044 | dia: 2026-11-23 → 2026-11-27 (5) | 11 | _sem descrição_ · colunas: dia, filial, rca, cliente, cli_lat, cli_lon, ci_lat, ci_lon, co_lat, co_lon, checkin, checkout… |
| `notif_envio_log` | 12.938 | dia: 2026-10-13 → 2026-12-09 (31) | 11 | _sem descrição_ · colunas: id, quando, dia, filial, supervisor, supervisorid, lances, ok, status, payload |
| `historico_cliente` | 10.718 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, id_cliente, rca, assinatura, json, atualizado_em |
| `winthor_divergencias` | 9.417 | sem coluna de período | 11 | _sem descrição_ · colunas: num, filial, rca, id_cliente, cliente, data_pedido, valor, status, achado_em |
| `conferencia_rca` | 8.106 | dia: 2026-10-06 → 2026-11-10 (23) | 11 | _sem descrição_ · colunas: dia, filial, rca, dig_d1, dig_ceven, dev_d1, dev_ceven, em |
| `devolucao_nota_motivo` | 5.458 | sem coluna de período |  | _sem descrição_ · colunas: rca, nota, nao_pediu, motivos, resolvido_em |
| `lances_excluidos_liga` | 5.146 | dia: 2026-09-27 → 2026-11-24 (33) |  | _sem descrição_ · colunas: dia, chave, motivo, em |
| `auditoria_lance_falha` | 3.321 | dia: 2026-09-29 → 2026-10-09 (7) | 12 | _sem descrição_ · colunas: dia, chave, filial, regra, falhas_json, hora, vendedor, rca, pontos, em |
| `ceven_devolucao_nota` | 3.240 | data: 2026-11-03 → 2026-12-09 (31) | 11 | _sem descrição_ · colunas: filial, rca, nota, data, valor, cliente_id, cliente, visto_em |
| `analise_vendedor_mes` | 2.963 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, filial, rca, canal, sup_cod, vendedor, fat_liq, meta_fat, pct_fat, pos, meta_pos, pct_pos… |
| `cache_analise_cliente` | 2.541 | sem coluna de período |  | _sem descrição_ · colunas: chave, json, criado_em |
| `pedido_leitura` | 2.203 | sem coluna de período | 11 | _sem descrição_ · colunas: data_ref, filial, rca, dig |
| `rota_gerente_dia` | 2.173 | sem coluna de período | 11 | _sem descrição_ · colunas: data_ref, filial, supervisor_id, json, lido_em |
| `coleta_falhas` | 1.959 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, indicador, motivo, vezes, primeira, ultima |
| `saude_coleta` | 1.560 | sem coluna de período |  | _sem descrição_ · colunas: id, ts, modo, rcas, gravados, chamadas, ok, r429, r401, falhas, duracao_ms |
| `hist_intraday_snapshot` | 1.368 | dia: 2026-11-28 → 2026-12-09 (10) |  | Níveis: brasil:114 filial:1254. |
| `linha_corporativa` | 1.341 | sem coluna de período |  | Lista da operadora (8 últimos dígitos → ATIVO/SUSPENSO). Atualizada à mão (última 21/11/2026) Fonte: operadora. |
| `ceven_devolucao_checado` | 717 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, em |
| `canal_ceven` | 677 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, canal, em, existe |
| `prospects_coleta_status` | 652 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, data_ref, estado, total, em |
| `ceven_admin_fat` | 635 | mes: 2026-12 → 2026-12 (1) | 11 | Níveis: filial:11 supervisor:90 vendedor:534. |
| `winthor_fila` | 591 | mes: 2026-11 → 2026-11 (1) | 11 | _sem descrição_ · colunas: filial, rca, em, pedidos, faltavam, faltavam_valor, primeira_leitura, mes, pend_lido, vazio_em |
| `supervisores_ret_detalhe` | 572 | sem coluna de período | 10 | _sem descrição_ · colunas: data_ref, filial, supervisor, json, atualizado_em |
| `representantes` | 560 | sem coluna de período |  | _sem descrição_ · colunas: codigo, nome, filial_id, setor, ativo, versao_app, ultimo_acesso, dias_sem_acesso, dispositivo |
| `arvore_supervisores` | 522 | sem coluna de período | 11 | Árvore do CEVEN admin: vendedor → supervisor Fonte: CEVEN admin. |
| `rca_kpis` | 519 | data: 2026-09-08 → 2026-09-08 (1) |  | _sem descrição_ · colunas: id, data, filial_id, rca_codigo, meta_fat, fat_liq, pendente, falta, pct_fat, ticket_medio, devolucao_total, cortes_total… |
| `passaporte_cadastros` | 483 | sem coluna de período | 11 | _sem descrição_ · colunas: id, quando, celular, nome, cpf, rca, filial, supervisor, indicadores, origem, dados |
| `recheca_fila` | 464 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, em |
| `ceven_admin_acessos_mix_dia` | 379 | dia: 2026-07-31 → 2026-12-09 (90) | 11 | _sem descrição_ · colunas: dia, filial, rca, nome, qtd_mix, atualizado_em |
| `planos_cobranca` | 361 | dia: 2026-11-30 → 2026-12-09 (8) | 11 | _sem descrição_ · colunas: dia, celular, filial, supervisor, fez, vencidos, status, texto, em |
| `bola_cheia` | 349 | dia: 2026-10-07 → 2026-12-08 (32) | 11 | _sem descrição_ · colunas: dia, filial, rca, vendedor, supervisor, pontos, visitas, positivados, digitado, resumo_json |
| `cascata_dia` | 334 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, data_ref, json, atualizado_em |
| `painel_gerente_dia` | 238 | sem coluna de período | 11 | _sem descrição_ · colunas: data_ref, filial, json, lido_em |
| `d1_telemetria_rotas` | 221 | sem coluna de período |  | _sem descrição_ · colunas: rota, data_ref, hora_faixa, total_chamadas, total_linhas_lidas, ms_acumulado, ultimo_em |
| `matinal_cards` | 202 | data: 2026-12-09 → 2026-12-09 (1) | 12 | _sem descrição_ · colunas: chave, data, filial, cod_sup, supervisor, png_b64, atualizado_em |
| `recorrencia_resumo_live` | 192 | sem coluna de período |  | _sem descrição_ · colunas: filial_sigla, data_ref, na_rota, positivados, pedidos_campo, updated_at |
| `ceven_admin_acessos_mix_resumo` | 124 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, nome, dias, total_mix, media_mix, ultimo_acesso, atualizado_em |
| `plano_acao_dia` | 119 | sem coluna de período | 11 | _sem descrição_ · colunas: data_ref, filial, json, lido_em |
| `equipe_tentativas` | 116 | sem coluna de período |  | _sem descrição_ · colunas: ip, ts |
| `hist_fechamento_dia` | 108 | dia: 2026-11-28 → 2026-12-08 (9) |  | Níveis: brasil:9 filial:99. |
| `jogo_envios` | 106 | dia: 2026-11-30 → 2026-12-09 (8) | 9 | _sem descrição_ · colunas: dia, celular, filial, rca, status, texto, em |
| `fatos_briefing_cache` | 94 | mes: 2026-12 → 2026-12 (1) | 11 | Níveis: brasil:1 filial:11 supervisor:82. |
| `supervisores_dia` | 86 | sem coluna de período |  | JSON diário de compromissos e RET do CEVEN admin Fonte: cron-ceven-admin (so=sup). Uso: tela da TV de supervisores; desde 26/10/2026. |
| `audit_alteracoes_equipe` | 75 | sem coluna de período |  | _sem descrição_ · colunas: id, alterado_em, usuario, total_rcas, resumo |
| `bola_cheia_as` | 72 | dia: 2026-10-16 → 2026-12-04 (7) | 11 | _sem descrição_ · colunas: dia, filial, rca, vendedor, supervisor, pontos, positivados, digitado, resumo_json |
| `equipe_sync_log` | 64 | sem coluna de período | 8 | Cada troca de supervisor/canal que a sincronização com o CEVEN fez na Gestão Fonte: functions/_lib/arvore_ceven.js. |
| `config_flags` | 63 | sem coluna de período |  | Botões de configuração (cerebro_envio, wa_teto, pausas, tokens...) Fonte: manual / Central. |
| `vendedor_pj` | 63 | sem coluna de período | 10 | _sem descrição_ · colunas: filial, rca, nome, supervisor, fonte, ativo, desde, aceite_em |
| `domain_events` | 60 | sem coluna de período | 9 | _sem descrição_ · colunas: id, event_type, entity_key, filial, rca, payload_json, source, occurred_at, processed_at |
| `solicitacoes_ajuste_equipe` | 60 | sem coluna de período | 8 | _sem descrição_ · colunas: id, criado_em, filial, gerente_nome, rca_id, rca_nome, tipo_acao, motivo, dados_extras, status, respondido_por, respondido_em… |
| `macro_fora_arvore` | 54 | mes: 2026-10 → 2026-11 (2) | 11 | _sem descrição_ · colunas: filial, rca, mes, dev_mes, notas_json, em |
| `auditoria_lance_resumo` | 41 | dia: 2026-09-29 → 2026-11-19 (41) |  | _sem descrição_ · colunas: dia, auditados, ok, com_falha, por_regra_json, em |
| `bola_cheia_dia` | 39 | dia: 2026-10-07 → 2026-12-08 (39) |  | _sem descrição_ · colunas: dia, congelado_em, hora_sp, regras_versao, vencedores |
| `cache_resposta` | 39 | sem coluna de período |  | _sem descrição_ · colunas: chave, corpo, tipo, em |
| `coleta_estado` | 31 | sem coluna de período |  | _sem descrição_ · colunas: chave, valor, motivo, atualizado_em |
| `codigos_descobertos` | 27 | sem coluna de período | 10 | _sem descrição_ · colunas: filial, codigo, notas_mes, devolucao_mes, rota_hoje, pedidos_hoje, dig_hoje, primeira_vez, atualizado_em, nome, meta_fat, fat_mes… |
| `hist_fechamento_mes` | 24 | mes: 2026-11 → 2026-12 (2) |  | Níveis: brasil:2 filial:22. |
| `regras_monitoria` | 18 | sem coluna de período |  | _sem descrição_ · colunas: id, onda, papel, nome, horario, limiar_json, bonequinho, modo, ativo, atualizado_em |
| `consolidado_executivo_live` | 12 | sem coluna de período |  | _sem descrição_ · colunas: filial_id, filial_sigla, data_ref, hora_snapshot, fat_liq_total, meta_fat_total, pct_fat, pendente_total, devolucoes_total, cortes_total, meta_cli_total, real_cli_total… |
| `consolidado_diario_filial` | 11 | sem coluna de período |  | _sem descrição_ · colunas: id, data_snapshot, filial_id, total_rcas_ativos, rcas_zerados, rcas_sem_acesso_app, total_fat_liq, total_meta_fat, pct_atingimento, total_pendente, total_falta, total_devolucoes… |
| `filiais` | 11 | sem coluna de período |  | _sem descrição_ · colunas: id, codigo, nome |
| `semana_invicta_checada` | 10 | sem coluna de período |  | _sem descrição_ · colunas: semana, feito_em, qtd |
| `bola_cheia_as_dia` | 7 | dia: 2026-10-16 → 2026-12-04 (7) |  | _sem descrição_ · colunas: dia, semana_de, congelado_em, hora_sp, regras_versao, vencedores |
| `d1_migrations` | 2 | sem coluna de período |  | _sem descrição_ · colunas: id, name, applied_at |
| `acoes_especiais` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, nome, inicio, fim, regra_json, ativo, criado_em, criado_por |
| `acoes_resultado` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, calc_json, em |
| `coletor_estado` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, ultima_exec |
| `config_custo` | 1 | sem coluna de período |  | _sem descrição_ · colunas: chave, valor, atualizado_em |
| `config_equipe_soberana` | 1 | sem coluna de período |  | GESTÃO DE EQUIPE (fonte de quem aparece): JSON com filiais → vendedores (rca, nome, supervisor, canal, grupo, mostra, oculto) Fonte: tela /gestao-equipe + sincronização com a árvore do CEVEN. Uso: TV, Liga, JOTA, cérebro. |
| `config_equipe_soberana_copia` | 1 | sem coluna de período |  | _sem descrição_ · colunas: copiado_em, motivo, conteudo_json |
| `descoberta_cursor` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, pos, ciclo, ciclo_inicio, ciclo_fim, dono, criado_em |
| `estudo_docs` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, titulo, md, versao, em |
| `gerentes_filiais` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, filial_id, filial_sigla, nome_gerente, whatsapp_numero, ativo, alertas_cortes, resumo_abertura, resumo_parcial, resumo_fechamento, created_at, updated_at |
| `resumo_snapshot` | 1 | sem coluna de período |  | _sem descrição_ · colunas: data_ref, versao, gerado_em, rcas, de_hoje, anteriores, sem_leitura, mais_antiga, meta_fat, faturado, meta_pos, positivados |
| `varredura_slot` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, dono, criado_em, ciclo |
| `anomalias_roteiro_auditoria` | 0 | — |  | _sem descrição_ · colunas: id, data_auditoria, rca_codigo, filial_id, total_planejado, total_mapa, diferenca, clientes_suprimidos, updated_at |
| `auditoria_conciliacao_dia` | 0 | — | 0 | _sem descrição_ · colunas: dia, hora_brt, filial, status, regras_ok, regras_alerta, regras_critico, fila_winthor_2h_qtd, fila_winthor_2h_vlr, detalhes_json, criado_em |
| `briefings_ia_clientes` | 0 | — |  | _sem descrição_ · colunas: cnpj, rca_codigo, filial_id, nome_cliente, ramo, bairro, cidade, frases_dicas_json, fatos_json, created_at |
| `clientes_historico_compras` | 0 | — |  | _sem descrição_ · colunas: id_cliente, rca_codigo, filial_id, cnpj, razao_social, nome_fantasia, ultima_compra_data, ultima_compra_valor, dias_sem_compra, total_pedidos_historico, skus_ultima_venda_json, skus_deixou_de_comprar_json… |
| `config_equipe_apoio` | 0 | — |  | _sem descrição_ · colunas: parte, txt |
| `config_tv` | 0 | — |  | _sem descrição_ · colunas: filial_id, grid_default, tempo_rotacao_seg, intervalo_alerta_min, duracao_alerta_min, alertas_ativos |
| `cron_lock_global` | 0 | — |  | _sem descrição_ · colunas: id, dono, criado_em |
| `devolucoes_auditoria` | 0 | — |  | _sem descrição_ · colunas: id, filial_id, numnota, codcli, rca_codigo, nomecli, cnpj, data_nota, vl_devolvido, motivo_devolucao, categoria_motivo, created_at |
| `dim_fornecedor_alias` | 0 | — |  | _sem descrição_ · colunas: alias_norm, fornecedor_id, fonte, atualizado_em |
| `dim_fornecedor_canonico` | 0 | — |  | _sem descrição_ · colunas: id, codigo_gerot, nome_canonico, eh_marca_propria, ativo, atualizado_em |
| `flash_alerts` | 0 | — |  | _sem descrição_ · colunas: id, filial_id, tipo, titulo, mensagem, detalhes_json, created_at, exibido |
| `linkup_cadastros_preparados` | 0 | — |  | _sem descrição_ · colunas: cnpj, rca_codigo, filial_id, vendedor_nome, razao_social, nome_fantasia, cnae, cnae_desc, endereco_rua, numero, bairro, municipio… |
| `meu_jota_erros` | 0 | — |  | _sem descrição_ · colunas: ip, n, ate |
| `pedidos_cortes_auditoria` | 0 | — |  | _sem descrição_ · colunas: id, num_pedido, filial_id, rca_codigo, id_cliente, nome_cliente, cod_item, descricao_item, data_pedido, status_pedido, categoria_corte, vl_original… |
| `pedidos_faturados_itens` | 0 | — |  | _sem descrição_ · colunas: id, id_cliente, rca_codigo, filial_id, num_pedido, data_visita, status_pedido, categoria_corte, vl_faturado_winthor, total_original, tipo_item, codprod… |
| `prospects_gerente` | 0 | — | 0 | _sem descrição_ · colunas: filial, cliente, nome, cnpj, vendedor, supervisor_id, primeiro_em, visto_em, json |
| `prospects_receita` | 0 | — |  | _sem descrição_ · colunas: cnpj, rca_codigo, filial_id, razao_social, nome_fantasia, cnae, cnae_desc, familia_cnae, endereco, bairro, municipio, telefone… |
| `roteiros_visitas` | 0 | — |  | _sem descrição_ · colunas: id, data_visita, rca_codigo, filial_id, id_cliente, razao_social, nome_fantasia, cnpj, endereco, bairro, municipio, ordem_visita… |

## TV / Liga

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `tv_lances` | 147.387 | dia: 2026-09-24 → 2026-12-09 (61) | 13 | Lances da Liga (gols, cartões, pedidos na rota) por vendedor e dia Fonte: cron-lances. Uso: TV e Liga; desde 24/09/2026. Níveis: amarelo:4376 defesa:8675 gol:35194 golcontra:1445 hattrick:2621 impedimento:13768 marker:587 pedido_rota:59997 penalti:12114 semanainvicta:480 supervisor:307 venda10:336 vermelho:7244 visita10:243. |
| `liga_dia_fechado` | 117.450 | dia: 2026-09-27 → 2026-12-08 (57) | 12 | _sem descrição_ · colunas: dia, chave, filial, lance_json |
| `liga_as_foto_dia` | 9.743 | dia: 2026-11-24 → 2026-12-09 (15) | 11 | _sem descrição_ · colunas: dia, filial, rca, meta, faturado, pendente, em |
| `tv_lances_retirados` | 4.633 | dia: 2026-09-28 → 2026-11-27 (43) | 12 | Níveis: defesa:172 gol:501 hattrick:38 impedimento:3055 pedido_rota:844 penalti:13 vermelho:10. |
| `liga_fechamento_copia` | 127 | dia: 2026-09-28 → 2026-12-03 (46) |  | _sem descrição_ · colunas: dia, copiado_em, fechamento_json, lances_json |
| `tv_ping` | 84 | sem coluna de período | 12 | _sem descrição_ · colunas: chave, filial, grupo, tela, versao, ocupado, espera, vendedores, dados_de, ip, visto_em, aparelho… |
| `liga_fechamento` | 57 | dia: 2026-09-27 → 2026-12-08 (57) |  | _sem descrição_ · colunas: dia, fechado_em, regras_versao, total_lances, total_pontos |
