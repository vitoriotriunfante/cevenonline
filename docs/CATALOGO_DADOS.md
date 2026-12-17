# CATÁLOGO DOS DADOS — O QUE JÁ ESTÁ NO D1

> **Não editar à mão.** Gerado por `node scripts/catalogo_d1.mjs` em 2026-12-17 13:34 UTC, lendo o D1 de produção. Descrições: `docs/catalogo_descricoes.json` (essa sim se edita).
> **Regra:** antes de dizer que um dado não existe, de propor coletar algo ou de responder de onde vem um número, procurar aqui. Quem grava cada tabela: [MAPA_DADOS_GERADO.md](MAPA_DADOS_GERADO.md).

**230 tabelas · 198 com dado · 32 vazias.**

## Índice
- CEVEN Partner (API oficial do CEVEN) (18)
- Clube da Venda (atividade ao vivo) (20)
- GEROT (oficial: faturamento, metas, campo) (40)
- JOTA / WhatsApp (19)
- MONITOR.IA / Cérebro (7)
- Outros (119)
- TV / Liga (7)

## CEVEN Partner (API oficial do CEVEN)

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `ceven_api_pedidos_itens` | 394.036 | dia: 2026-11-26 → 2026-12-17 (21) | 11 | Itens dos pedidos (90 dias) Fonte: CEVEN Partner. |
| `ceven_api_historico_compras` | 375.332 | dia: 2026-11-26 → 2026-12-17 (21) | 11 | Item a item das compras (janela de 90 dias, apagado depois) Fonte: CEVEN Partner. |
| `ceven_api_hist_cliente_forn_mes` | 374.869 | mes: 2026-05 → 2026-12 (8) | 11 | Cliente (CNPJ) x indústria x mês: pedidos, SKUs, quantidade, valor, última compra Fonte: CEVEN Partner historico_compras. Uso: mix por cliente sem depender do GEROT; mesmo período do cliente_pedido_hist. |
| `cliente_pedido_hist` | 283.397 | dia: 2026-05-06 → 2026-12-08 (212) | 11 | 1 linha por pedido do cliente: filial, número, dia, dia da semana, CNPJ, vendedor, valor, itens, SKUs, indústrias Fonte: CEVEN Partner historico_compras (bloco historico_12m, carga por filial); sem código do cliente: cruzar pelo CNPJ. Uso: ritmo/ciclo de compra (cérebro: compra vencendo hoje). Começa entre 06/05 (TSJ) e 06/08 (MCD/TCG) conforme a filial. |
| `ceven_api_visitas` | 71.519 | dia: 2026-11-30 → 2026-12-17 (14) | 11 | Visitas do dia: na rota, check-in, horário Fonte: CEVEN Partner. Uso: Matinal (visitas de ontem). |
| `ceven_api_carteira` | 59.908 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, codigo_cliente, cnpj, razao_social, fantasia, vendedor_id, cidade, uf, latitude, longitude, segmento, ativo… |
| `ceven_api_rota` | 55.149 | dia: 2026-11-30 → 2026-12-17 (12) | 11 | Rota do dia por vendedor: cliente, CNPJ, data da última compra Fonte: CEVEN Partner. Uso: rota planejada; cérebro. |
| `ceven_api_pedidos` | 48.225 | dia: 2026-11-26 → 2026-12-17 (21) | 11 | Pedidos digitados no CEVEN Fonte: CEVEN Partner. |
| `ceven_api_devolucoes_itens` | 24.484 | dia: 2026-11-03 → 2026-12-17 (38) | 11 | _sem descrição_ · colunas: filial, numero_nota, dia, codigo_produto, descricao, fornecedor, quantidade, valor, motivo, nao_pediu, sincronizado_em |
| `ceven_api_compromisso_vend` | 4.863 | dia: 2026-11-26 → 2026-12-17 (16) | 11 | Compromisso matinal do supervisor POR VENDEDOR: positivação, eficácia e faturamento registrados Fonte: CEVEN Partner bloco supervisores. Uso: conferir compromisso x realizado. |
| `ceven_api_devolucoes` | 4.370 | dia: 2026-11-03 → 2026-12-17 (38) | 11 | Devoluções com motivo principal, itens e 'não pediu' Fonte: CEVEN Partner. Uso: Liga (devolução) e cérebro. |
| `ceven_api_supervisores_ret` | 1.250 | dia: 2026-11-26 → 2026-12-17 (16) | 11 | RET do supervisor: cada visita com vendedor, cliente, check-in e checkout Fonte: CEVEN Partner bloco supervisores (Locomotiva); a Partner ignora a data pedida — o dia vem do check-in. Uso: rota do supervisor (tela Supervisores). |
| `ceven_api_resumo_mes` | 1.082 | mes: 2026-11 → 2026-12 (2) | 11 | _sem descrição_ · colunas: mes, filial, vendedor_id, dia_json, mes_json, mix_mes, hash, sincronizado_em |
| `ceven_api_supervisores_compromisso` | 687 | dia: 2026-11-26 → 2026-12-17 (16) | 11 | Compromisso por supervisor/dia (antigo; 1 linha por supervisor, o último vendedor sobrescreve) Fonte: CEVEN Partner. |
| `ceven_api_equipe` | 596 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, vendedor_id, vendedor_nome, supervisor_id, supervisor_nome, gerente, canal, ativo, meta_faturamento_mes, meta_positivacao_mes, hash, sincronizado_em |
| `ceven_api_cursor` | 43 | sem coluna de período | 12 | _sem descrição_ · colunas: bloco, filial, ultimo_sync_em, cursor_desde, status, linhas, duracao_ms, erro |
| `ceven_api_linkup` | 0 | — | 0 | _sem descrição_ · colunas: filial, solicitacao_id, cnpj, vendedor_id, status, criado_em, dados_json, hash, sincronizado_em |
| `ceven_api_prospects` | 0 | — | 0 | _sem descrição_ · colunas: filial, prospect_id, cnpj, nome, vendedor_id, status, criado_em, dados_json, hash, sincronizado_em |

## Clube da Venda (atividade ao vivo)

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `clube_checkin` | 171.408 | dia: 2026-11-12 → 2026-12-17 (29) | 11 | Check-in/checkout do Clube da Venda Fonte: Clube da Venda. Uso: atividade ao vivo. |
| `clube_roteiro` | 102.696 | dia: 2026-11-18 → 2026-12-16 (20) | 11 | _sem descrição_ · colunas: dia, filial, rca, cliente, nome, cnpj, razao, fantasia, cidade, bairro, endereco, recorrencia… |
| `clube_justificativa` | 76.555 | dia: 2026-09-14 → 2026-12-17 (57) | 11 | Justificativas de não venda Fonte: Clube da Venda. |
| `clube_pedido` | 62.421 | dia: 2026-11-17 → 2026-12-17 (27) | 11 | Pedidos colocados no Clube da Venda (ao vivo) Fonte: Clube da Venda. |
| `clube_carteira_cliente` | 53.169 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, cliente, cnpj, razao, fantasia, atividade_comercial, cidade, bairro, endereco, latitude, longitude… |
| `clube_venda_dia` | 19.273 | dia: 2026-11-12 → 2026-12-17 (34) | 11 | _sem descrição_ · colunas: dia, filial, rca, sup_cod, nome, total_pedido, total_faturado, roteiros, visitas_rota, ped_rota, ped_fora, ped_total… |
| `clube_rodada` | 1.895 | dia: 2026-11-12 → 2026-12-17 (34) |  | _sem descrição_ · colunas: id, dia, lido_em, vendedores, checkins, justificativas, nao_sinc, falhas, duracao_s, gate_json |
| `clube_combo_venda` | 1.393 | dia: 2026-11-28 → 2026-11-28 (1) | 1 | _sem descrição_ · colunas: dia, filial, pedido, cod_produto, cod_combo, rca, cliente, desc_produto, desc_combo, quantidade, preco, pct_desconto… |
| `clube_representante` | 905 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, nome, supervisor, tipo_canal, telefone, email, imei, versao, ativo, online, carga_pendente… |
| `clube_fornecedor_dia` | 635 | dia: 2026-11-28 → 2026-11-28 (1) | 12 | _sem descrição_ · colunas: dia, filial, fornecedor, venda, pct_venda, positivacao, pct_positivacao, skus, skus_total, skus_vendidos, filiais_lista, hash… |
| `clube_coleta_status` | 609 | dia: 2026-11-12 → 2026-11-28 (17) |  | _sem descrição_ · colunas: id, dia, lido_em, vendedores, falhas, duracao_s |
| `clube_acompanhamento_dia` | 477 | dia: 2026-11-28 → 2026-11-28 (1) | 10 | _sem descrição_ · colunas: dia, filial, rca, sup_cod, sup_nome, nome, carteira, objetivo_visitas, visitas, pedidos_venda, pedidos_rota, pedidos_fora… |
| `clube_alerta_aparelho` | 90 | dia: 2026-11-28 → 2026-11-28 (1) | 1 | _sem descrição_ · colunas: dia, filial, rca, acao, data_hora, nome, descricao, lido_em |
| `clube_roteiro_leitura` | 20 | dia: 2026-11-18 → 2026-12-16 (20) |  | _sem descrição_ · colunas: dia, filiais, linhas, lido_em |
| `clube_mix_foco` | 3 | sem coluna de período |  | _sem descrição_ · colunas: id, data_inicial, data_final, descricao, produto, tipo, hash, lido_em |
| `clube_atendimento_dia` | 0 | — | 0 | _sem descrição_ · colunas: dia, filial, rca, sup_cod, nome, total_pedido, total_troca, roteiro, visitas_rota, rendimento, inicio_rota, termino_rota… |
| `clube_combo_estoque` | 0 | — | 0 | _sem descrição_ · colunas: dia, filial, rca, cod_combo, nome_rca, desc_combo, editavel, qtd_vendida, verba, estoque_inicial, estoque_atual, hash… |
| `clube_km_dia` | 0 | — | 0 | _sem descrição_ · colunas: dia, filial, rca, sup_cod, nome, km_programado, km_percorrido, km_diferenca, hash, lido_em |
| `clube_produto` | 0 | — |  | _sem descrição_ · colunas: codigo, descricao, desc_simplificada, fornecedor, prioridade, estoque, qtd_caixa, unidade, embalagem, ean13, dun14, hash… |
| `clube_saude_carga` | 0 | — |  | _sem descrição_ · colunas: dia, arquivo_erro, data_inicial, data_final, status_carga, lido_em |

## GEROT (oficial: faturamento, metas, campo)

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `gerot_cliven_carteira` | 608.433 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, filial, rca, rca_int, cod_sup, perfil, cliente, forn_cod, positivado, fat_mes, m1, media_3m… |
| `gerot_pedido` | 506.941 | mes: 2026-08 → 2026-12 (5) | 11 | 1 linha por pedido/NF (filial, vendedor, cliente, CNPJ, data, valores em dados) Fonte: GEROT. Uso: pedido oficial faturado; ago/2026 em diante. |
| `gerot_cliente_forn_mes` | 406.115 | mes: 2026-08 → 2026-12 (5) | 11 | Cliente x vendedor x indústria (fornecedor) x mês Fonte: GEROT. Uso: mix por cliente; ago–dez/2026. |
| `gerot_cliente_mes` | 380.549 | mes: 2025-11 → 2026-12 (6) | 11 | Cliente x vendedor x mês: faturamento líquido, carteira, positivação (JSON em dados) Fonte: GEROT. Uso: positivação e carteira por cliente. |
| `gerot_rfv_clientes` | 103.707 | mes: 2026-11 → 2026-12 (2) | 11 | RFV do cliente (recência, frequência, valor, segmento, dias sem compra, valor 120d) — FOTO do dia da coleta Fonte: GEROT. Uso: segmentar carteira. Só nov e dez/2026 (meses antigos seriam a foto de hoje: não gravar). |
| `gerot_pedido_entrada` | 72.171 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, pedido, rca, cnpj, entrada, visto_em, mp, nforn, skus |
| `gerot_cliven_clientes` | 43.267 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, cliente, cnpj, nome, cep, rede, uf, municipio, tipologia, status, motivo_bloqueio, hash… |
| `gerot_dim_agregado` | 38.151 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, dim, filial, chave, nome, dados, hash, em |
| `gerot_jbp_sku` | 37.606 | mes: 2026-08 → 2026-12 (5) | 11 | JBP por SKU e mês Fonte: GEROT. |
| `gerot_batalha_carrinho` | 32.770 | mes: 2026-08 → 2026-12 (5) | 11 | Batalha do carrinho por mês Fonte: GEROT. |
| `gerot_vendas` | 26.113 | mes: 2025-11 → 2026-12 (6) | 11 | _sem descrição_ · colunas: mes, filial, rca, fornecedor, cod_sup, supervisor, vendedor, dados, hash, em, rca_int, fat_liq… |
| `gerot_recorrencia_clientes` | 23.036 | mes: 2026-11 → 2026-12 (2) | 11 | Recorrência de compra por cliente (foto do dia da coleta) Fonte: GEROT. |
| `gerot_est_winthor` | 12.154 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, sku, produto, fornecedor, depto, secao, dias_estoque, valor, caixas, peso_kg, disponivel, estoque… |
| `gerot_curva_neg_margem` | 11.791 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, filial, pedido, nf, data, rca, vendedor, sup_cod, cliente, cnpj, itens, fat_bruto… |
| `gerot_carteira` | 10.724 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, pedido, rca, vendedor, sup_cod, entrada, origem, status, situacao, motivo, cliente, cnpj… |
| `gerot_rfv_resumo` | 7.821 | mes: 2026-11 → 2026-12 (2) | 12 | _sem descrição_ · colunas: mes, filial, sup_cod, rca, segmento, clientes, valor_120d, em |
| `gerot_devolucao_motivo_vend` | 7.353 | mes: 2026-08 → 2026-12 (5) | 11 | Devoluções por motivo, vendedor e mês Fonte: GEROT. |
| `gerot_recorrencia_faixas` | 6.187 | mes: 2026-11 → 2026-12 (2) | 12 | _sem descrição_ · colunas: mes, filial, sup_cod, rca, faixa, clientes, valor_3m, em |
| `gerot_desvio_mes` | 4.096 | mes: 2026-08 → 2026-12 (5) | 12 | Níveis: brasil:5 filial:55 fornecedor:700 supervisor:575 vendedor:2761. |
| `gerot_vendedor_mes` | 3.806 | mes: 2025-11 → 2026-12 (6) | 11 | Faturamento, meta, carteira, captação, positivação e meta de positivação por vendedor e mês + campo dados com ~80 indicadores (mix SKU/cliente, ticket, cortes, tendência, M-1/3M/A-1). Ago–Out: colunas promovidas NULL, ler json_extract(dados); ignorar rca com / Fonte: GEROT. Uso: as 4 metas da RV (faturamento, positivação, mix realizado; recorrência vem de gerot_recorrencia_pasta). Estudo da RV: simulador_rv/. |
| `gerot_dre_mes` | 3.516 | mes: 2026-08 → 2026-12 (5) | 12 | DRE por filial e mês (margem) Fonte: GEROT. Níveis: brasil:5 filial:55 fornecedor:313 supervisor:540 vendedor:2603. |
| `gerot_campo_mes` | 3.185 | mes: 2026-08 → 2026-12 (5) | 12 | Indicadores do CAMPO do GEROT (tela Visão Campo – IV) por mês e por nível (brasil/filial/supervisor/vendedor): eficiência %, eficácia %, 1º check-in, último checkout, minutos de visita, minutos de rota, hora do 1º pedido, % pedidos após 18h, venda captada, pedidos captados, venda sem visita, % sem visita, cobertura de PDV %, carteira visitada % Fonte: GEROT (gerot-coleta.yml → gerot-carga). Uso: estudo do que influencia a venda; pontuação mista; comparar vendedor x colegas mês a mês. GEROT só tem desde ago/2026. Níveis: brasil:5 filial:55 supervisor:434 vendedor:2691. |
| `gerot_pmi_mes` | 2.913 | mes: 2026-11 → 2026-12 (2) | 12 | Níveis: brasil:2 filial:22 supervisor:378 vendedor:2511. |
| `gerot_cliven_resumo` | 2.772 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, filial, cod_sup, rca, vendedor, supervisor, gerente, perfil, clientes_carteira, clientes_ativos, clientes_bloq, positivados… |
| `gerot_recorrencia_pasta` | 2.524 | mes: 2026-09 → 2026-12 (4) | 11 | Recorrência da RV (lista/pasta GEROT): objetivo, meta (80%), positivados, faturado, PDVs a faturar, por vendedor/supervisor/filial Fonte: GEROT. Uso: 4ª meta da RV (20%). Só nov/2026 em diante; vendedor com 2 pastas usa a do supervisor atual. Regras: simulador_rv/. Níveis: filial:44 supervisor:364 vendedor:2116. |
| `gerot_cadastro_clientes` | 1.714 | mes: 2026-08 → 2026-12 (5) | 12 | _sem descrição_ · colunas: mes, filial, sup_cod, rca, cadastrados, cadastrados_dia, ja_compraram, pct_primeira_compra, bloqueados, excluidos, saldo, em |
| `gerot_fefo` | 1.623 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, sku, lote, produto, fornecedor, depto, secao, marca, faixa, validade, dias_vencer, pct_vida… |
| `gerot_filial_dia` | 1.498 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, filial, data, dados, hash, em |
| `gerot_horario` | 1.473 | sem coluna de período |  | _sem descrição_ · colunas: id, lido_em, ok, ultima, carga, posicao, segundos, erro |
| `gerot_carga_controle` | 1.073 | mes: 2026-03 → 2026-12 (7) |  | _sem descrição_ · colunas: lote_id, mes, etapa, status, filiais, linhas, gravadas, removidas, posicao, detalhe, iniciado_em, atualizado_em |
| `gerot_supervisor_mes` | 1.029 | mes: 2025-11 → 2026-12 (6) | 11 | Os mesmos números do vendedor, somados por supervisor e mês Fonte: GEROT. |
| `gerot_devolucao_motivo` | 1.015 | mes: 2026-08 → 2026-12 (5) | 12 | Devoluções por motivo e mês Fonte: GEROT. |
| `gerot_histograma_margem` | 960 | mes: 2026-08 → 2026-12 (5) | 12 | _sem descrição_ · colunas: mes, filial, tipo, faixa, itens, fat_bruto, margem_rs, margem_pct, em |
| `gerot_recorrencia` | 537 | mes: 2026-11 → 2026-11 (1) | 11 | Níveis: filial:11 supervisor:82 vendedor:444. |
| `gerot_coleta_status` | 530 | mes: 2025-11 → 2026-12 (8) |  | _sem descrição_ · colunas: id, mes, linhas, enviadas, posicao, colunas, em |
| `gerot_historico_supervisores` | 390 | mes: 2026-08 → 2026-11 (4) |  | _sem descrição_ · colunas: id, mes, supervisor, media_ponderada, faturado, faturado_carteira, captacao, positivacao, mix, cortes, devolucao, criado_em |
| `gerot_historico_industrias` | 300 | mes: 2026-08 → 2026-11 (4) |  | _sem descrição_ · colunas: id, mes, fornecedor, fornecedor_limpo, media_ponderada, faturado, faturado_carteira, captacao, positivacao, mix, cortes, devolucao… |
| `gerot_historico_filiais` | 96 | mes: 2026-08 → 2026-11 (4) | 55 | _sem descrição_ · colunas: id, mes, filial, media_ponderada, faturado, faturado_carteira, captacao, positivacao, mix, cortes, devolucao, tmf… |
| `gerot_filial_mes` | 66 | mes: 2025-11 → 2026-12 (6) | 11 | Os mesmos números por filial e mês Fonte: GEROT. |
| `gerot_metas_pna` | 3 | mes: 2026-11 → AMOSTRA_META (3) |  | Metas PNA Fonte: GEROT. |

## JOTA / WhatsApp

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `bot_contexto` | 45.175 | sem coluna de período |  | _sem descrição_ · colunas: celular, json, em |
| `bot_msgs` | 32.056 | sem coluna de período |  | Todas as mensagens do JOTA (entrada e saída) Fonte: bot WhatsApp. |
| `jota_foco_dia` | 1.709 | dia: 2026-11-11 → 2026-12-17 (25) | 11 | _sem descrição_ · colunas: dia, filial, rca, clientes_json, em |
| `wa_cota` | 917 | dia: 2026-11-09 → 2026-12-17 (27) |  | Pessoas/mensagens iniciadas por dia (teto antiban; teto em config_flags wa_teto) Fonte: functions/_lib/jota/base.js. |
| `bot_sugestoes` | 728 | sem coluna de período | 12 | _sem descrição_ · colunas: id, quando, celular, nome, papel, filial, texto, sobre, situacao, resposta, feito_em |
| `bot_contatos` | 517 | sem coluna de período | 11 | Contatos do JOTA: celular, nome, papel, filial, grupo, rca, CPF, situação Fonte: Central JOTA. |
| `bot_contatos_log` | 482 | sem coluna de período |  | _sem descrição_ · colunas: id, quando, celular, acao, antes, depois |
| `jota_campanha_sim` | 189 | sem coluna de período |  | _sem descrição_ · colunas: id, celular, papel, ordem, criado_em, enviado_em |
| `jota_auditoria` | 178 | sem coluna de período |  | _sem descrição_ · colunas: id, em, origem, ok, total, resumo_json, falhas_json, amarracao_json |
| `jota_aprendizados` | 80 | dia: 2026-11-21 → 2026-12-16 (17) |  | _sem descrição_ · colunas: id, dia, categoria, pergunta_exemplo, ocorrencias, diagnostico, acao_sugerida, sinonimo_chave, criado_em |
| `bot_envio_fila` | 74 | sem coluna de período |  | _sem descrição_ · colunas: id, celular, numero, nome, texto, tipo, tentativas, criado_em |
| `jota_gabarito` | 37 | sem coluna de período |  | _sem descrição_ · colunas: id, quando, hoje, passou, casos, aprovados, geral, por_papel, falhas |
| `bot_reproc` | 23 | sem coluna de período |  | _sem descrição_ · colunas: id, n, em |
| `jota_piloto` | 23 | sem coluna de período |  | _sem descrição_ · colunas: celular, criado_em |
| `jota_dev_tarefas` | 19 | sem coluna de período |  | _sem descrição_ · colunas: id, criado_em, origem, texto, categoria, exemplo, status, resposta, feito_em |
| `bot_avisos_equipe` | 9 | sem coluna de período | 4 | _sem descrição_ · colunas: id, quando, celular, quem, filial, texto, situacao |
| `bot_sem_acesso_excluidos` | 6 | sem coluna de período | 5 | _sem descrição_ · colunas: filial, sup_id, sup_nome, motivo, em |
| `jota_sinonimos` | 2 | sem coluna de período |  | _sem descrição_ · colunas: termo, significa, origem, criado_em |
| `jota_admin_pendente` | 0 | — |  | _sem descrição_ · colunas: celular, acao_json, resumo, criado_em |

## MONITOR.IA / Cérebro

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `monitoria_envios` | 3.257 | data: 2026-11-14 → 2026-12-17 (26) | 13 | Toda mensagem proativa: regra, destino, papel, status (ENVIADO, SEM_CONTATO, BLOQUEADO_COTA, COTA_PAPEL...) Fonte: MONITOR.IA, cérebro, foco. Uso: funil e cards da Central. |
| `cerebro_dia` | 2.276 | dia: 2026-12-08 → 2026-12-17 (8) | 11 | Leitura do cérebro por vendedor e dia: nota, sinais, cadeia, clientes a salvar, escada de toques Fonte: functions/_lib/monitoria/cerebro.js. Uso: tela /cerebro, pontaria (?avaliar=). Níveis: null:1010 gerente:201 melhorou:569 supervisor:117 vendedor:379. |
| `monitoria_eventos` | 1.218 | dia: 2026-11-30 → 2026-12-10 (9) | 11 | Níveis: 1:1142 2:41 3:16 4:5 5:4 6:3 7:7. |
| `monitoria_lab_dia` | 677 | dia: 2026-11-26 → 2026-12-15 (18) | 11 | Laboratório do experimento T x C por supervisor e dia Fonte: functions/_lib/monitoria/laboratorio.js. |
| `monitoria_roi` | 54 | data: 2026-11-16 → 2026-11-16 (1) | 10 | _sem descrição_ · colunas: id, data, filial, supervisor, tipo, referencia, rca, valor_em_risco, valor_recuperado, status, detalhe, criado_em… |
| `monitoria_experimento` | 50 | periodo: dez26 → dez26 (1) | 11 | _sem descrição_ · colunas: periodo, filial, sup_chave, sup_nome, braco, criado_em |
| `cerebro_respostas` | 3 | dia: 2026-12-10 → 2026-12-10 (1) | 2 | _sem descrição_ · colunas: n, dia, filial, rca, celular, nome, texto, audio, envio_em, em, repassado |

## Outros

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `pedido_status_hist` | 218.390 | sem coluna de período |  | _sem descrição_ · colunas: num, status, visto_em |
| `oportunidades_mix_gap` | 177.255 | sem coluna de período |  | _sem descrição_ · colunas: id, data_snapshot, rca_codigo, filial_id, target_cnpj, id_cliente, razao_social, total_universo, impacto_total_estimado, industria, n_vizinhos_compram, penetracao_pct… |
| `fato_visita` | 135.432 | dia: 2026-11-12 → 2026-12-16 (32) | 11 | Fato do dia por visita: planejada, visitou, converteu, check-in, duração, valor Clube/CEVEN, dias sem compra Fonte: montado pelo cron-ceven-admin (so=fato) a partir das fontes do dia. Uso: normal de cada vendedor (cérebro, laboratório); desde 12/11/2026. |
| `rota_planejada` | 115.048 | dia: 2026-11-23 → 2026-12-24 (25) | 11 | _sem descrição_ · colunas: dia, filial, rca, cliente, nome, cnpj, ult_compra, lido_em |
| `analise_cliente_visita` | 102.750 | dia: 2026-11-18 → 2026-12-16 (20) | 11 | _sem descrição_ · colunas: dia, filial, rca, cliente, cnpj, dow, recorrencia, cidade, comprou_dia, valor_dia, itens_dia, skus_dia… |
| `pedido_status` | 98.549 | sem coluna de período | 11 | _sem descrição_ · colunas: num, filial, rca, id_cliente, data_pedido, status, valor, valor_winthor, categoria_corte, itens_cortados, final, primeiro_em… |
| `notif_lance_enviado` | 75.638 | dia: 2026-10-07 → 2026-12-17 (45) | 12 | _sem descrição_ · colunas: dia, filial, chave, enviado_em |
| `prospects_mapa` | 58.544 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, cnpj, json, em |
| `ficha_cliente` | 36.316 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, id_cliente, hash, json, em |
| `varredura_central_rca` | 27.966 | sem coluna de período |  | _sem descrição_ · colunas: rca_codigo, filial_sigla, data_ref, roteiro_json, produtividade_json, dashboard_json, devolucoes_json, falhas, updated_at, roteiro_em, prod_em, roteiro_mes_json… |
| `cliente_focos` | 23.038 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, id_cliente, tag, origem, atualizado_em |
| `ceven_gps_visita` | 17.044 | dia: 2026-11-23 → 2026-11-27 (5) | 11 | _sem descrição_ · colunas: dia, filial, rca, cliente, cli_lat, cli_lon, ci_lat, ci_lon, co_lat, co_lon, checkin, checkout… |
| `notif_envio_log` | 16.554 | dia: 2026-10-13 → 2026-12-17 (37) | 11 | _sem descrição_ · colunas: id, quando, dia, filial, supervisor, supervisorid, lances, ok, status, payload |
| `historico_cliente` | 10.718 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, id_cliente, rca, assinatura, json, atualizado_em |
| `winthor_divergencias` | 9.417 | sem coluna de período | 11 | _sem descrição_ · colunas: num, filial, rca, id_cliente, cliente, data_pedido, valor, status, achado_em |
| `conferencia_rca` | 8.106 | dia: 2026-10-06 → 2026-11-10 (23) | 11 | _sem descrição_ · colunas: dia, filial, rca, dig_d1, dig_ceven, dev_d1, dev_ceven, em |
| `devolucao_nota_motivo` | 6.197 | sem coluna de período |  | _sem descrição_ · colunas: rca, nota, nao_pediu, motivos, resolvido_em |
| `lances_excluidos_liga` | 5.147 | dia: 2026-09-27 → 2026-12-15 (34) |  | _sem descrição_ · colunas: dia, chave, motivo, em |
| `ceven_devolucao_nota` | 3.979 | data: 2026-11-03 → 2026-12-17 (38) | 11 | _sem descrição_ · colunas: filial, rca, nota, data, valor, cliente_id, cliente, visto_em |
| `auditoria_lance_falha` | 3.090 | dia: 2026-09-29 → 2026-10-09 (7) | 12 | _sem descrição_ · colunas: dia, chave, filial, regra, falhas_json, hora, vendedor, rca, pontos, em |
| `analise_vendedor_mes` | 2.994 | mes: 2026-08 → 2026-12 (5) | 11 | _sem descrição_ · colunas: mes, filial, rca, canal, sup_cod, vendedor, fat_liq, meta_fat, pct_fat, pos, meta_pos, pct_pos… |
| `rota_gerente_dia` | 2.668 | sem coluna de período | 11 | _sem descrição_ · colunas: data_ref, filial, supervisor_id, json, lido_em |
| `cache_analise_cliente` | 2.541 | sem coluna de período |  | _sem descrição_ · colunas: chave, json, criado_em |
| `hist_intraday_snapshot` | 2.460 | dia: 2026-11-28 → 2026-12-17 (17) |  | Níveis: brasil:205 filial:2255. |
| `pedido_leitura` | 2.203 | sem coluna de período | 11 | _sem descrição_ · colunas: data_ref, filial, rca, dig |
| `coleta_falhas` | 1.959 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, indicador, motivo, vezes, primeira, ultima |
| `saude_coleta` | 1.560 | sem coluna de período |  | _sem descrição_ · colunas: id, ts, modo, rcas, gravados, chamadas, ok, r429, r401, falhas, duracao_ms |
| `linha_corporativa` | 1.341 | sem coluna de período |  | Lista da operadora (8 últimos dígitos → ATIVO/SUSPENSO). Atualizada à mão (última 21/11/2026) Fonte: operadora. |
| `ceven_devolucao_checado` | 723 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, em |
| `canal_ceven` | 682 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, canal, em, existe |
| `supervisores_ret_detalhe` | 680 | sem coluna de período | 10 | _sem descrição_ · colunas: data_ref, filial, supervisor, json, atualizado_em |
| `prospects_coleta_status` | 652 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, data_ref, estado, total, em |
| `ceven_admin_fat` | 646 | mes: 2026-12 → 2026-12 (1) | 11 | Níveis: filial:11 supervisor:95 vendedor:540. |
| `planos_cobranca` | 619 | dia: 2026-11-30 → 2026-12-17 (14) | 11 | _sem descrição_ · colunas: dia, celular, filial, supervisor, fez, vencidos, status, texto, em |
| `winthor_fila` | 591 | mes: 2026-11 → 2026-11 (1) | 11 | _sem descrição_ · colunas: filial, rca, em, pedidos, faltavam, faltavam_valor, primeira_leitura, mes, pend_lido, vazio_em |
| `representantes` | 560 | sem coluna de período |  | _sem descrição_ · colunas: codigo, nome, filial_id, setor, ativo, versao_app, ultimo_acesso, dias_sem_acesso, dispositivo |
| `rca_kpis` | 519 | data: 2026-09-08 → 2026-09-08 (1) |  | _sem descrição_ · colunas: id, data, filial_id, rca_codigo, meta_fat, fat_liq, pendente, falta, pct_fat, ticket_medio, devolucao_total, cortes_total… |
| `bkp20261211_bot_contatos` | 517 | sem coluna de período | 11 | _sem descrição_ · colunas: celular, nome, papel, filial, grupo, supervisor, ativo, criado_em, situacao, rca, atualizado_em, cpf… |
| `arvore_supervisores` | 514 | sem coluna de período | 11 | Árvore do CEVEN admin: vendedor → supervisor Fonte: CEVEN admin. |
| `passaporte_cadastros` | 497 | sem coluna de período | 11 | _sem descrição_ · colunas: id, quando, celular, nome, cpf, rca, filial, supervisor, indicadores, origem, dados |
| `recheca_fila` | 464 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, em |
| `bola_cheia` | 404 | dia: 2026-10-07 → 2026-12-16 (37) | 11 | _sem descrição_ · colunas: dia, filial, rca, vendedor, supervisor, pontos, visitas, positivados, digitado, resumo_json |
| `d1_telemetria_rotas` | 393 | sem coluna de período |  | _sem descrição_ · colunas: rota, data_ref, hora_faixa, total_chamadas, total_linhas_lidas, ms_acumulado, ultimo_em |
| `ceven_admin_acessos_mix_dia` | 391 | dia: 2026-07-31 → 2026-12-17 (96) | 11 | _sem descrição_ · colunas: dia, filial, rca, nome, qtd_mix, atualizado_em |
| `cascata_dia` | 384 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, data_ref, json, atualizado_em |
| `painel_gerente_dia` | 318 | sem coluna de período | 11 | _sem descrição_ · colunas: data_ref, filial, json, lido_em |
| `matinal_cards` | 210 | data: 2026-12-17 → 2026-12-17 (1) | 12 | _sem descrição_ · colunas: chave, data, filial, cod_sup, supervisor, png_b64, atualizado_em |
| `plano_acao_dia` | 199 | sem coluna de período | 11 | _sem descrição_ · colunas: data_ref, filial, json, lido_em |
| `hist_fechamento_dia` | 192 | dia: 2026-11-28 → 2026-12-16 (16) |  | Níveis: brasil:16 filial:176. |
| `recorrencia_resumo_live` | 192 | sem coluna de período |  | _sem descrição_ · colunas: filial_sigla, data_ref, na_rota, positivados, pedidos_campo, updated_at |
| `equipe_tentativas` | 153 | sem coluna de período |  | _sem descrição_ · colunas: ip, ts |
| `jogo_envios` | 137 | dia: 2026-11-30 → 2026-12-10 (9) | 10 | _sem descrição_ · colunas: dia, celular, filial, rca, status, texto, em |
| `jogo_focos` | 126 | dia: 2026-12-10 → 2026-12-17 (2) | 9 | _sem descrição_ · colunas: dia, filial, rca, cliente, celular, nome, cnpj, tipo, objetivo, produtos, visitou, pedido… |
| `ceven_admin_acessos_mix_resumo` | 125 | sem coluna de período | 11 | _sem descrição_ · colunas: filial, rca, nome, dias, total_mix, media_mix, ultimo_acesso, atualizado_em |
| `equipe_sync_log` | 113 | sem coluna de período | 9 | Cada troca de supervisor/canal que a sincronização com o CEVEN fez na Gestão Fonte: functions/_lib/arvore_ceven.js. |
| `supervisores_dia` | 100 | sem coluna de período |  | JSON diário de compromissos e RET do CEVEN admin Fonte: cron-ceven-admin (so=sup). Uso: tela da TV de supervisores; desde 26/10/2026. |
| `config_flags` | 96 | sem coluna de período |  | Botões de configuração (cerebro_envio, wa_teto, pausas, tokens...) Fonte: manual / Central. |
| `fatos_briefing_cache` | 95 | mes: 2026-12 → 2026-12 (1) | 11 | Níveis: brasil:1 filial:11 supervisor:83. |
| `bola_cheia_as` | 83 | dia: 2026-10-16 → 2026-12-11 (8) | 11 | _sem descrição_ · colunas: dia, filial, rca, vendedor, supervisor, pontos, positivados, digitado, resumo_json |
| `audit_alteracoes_equipe` | 75 | sem coluna de período |  | _sem descrição_ · colunas: id, alterado_em, usuario, total_rcas, resumo |
| `vendedor_pj` | 63 | sem coluna de período | 10 | _sem descrição_ · colunas: filial, rca, nome, supervisor, fonte, ativo, desde, aceite_em |
| `domain_events` | 60 | sem coluna de período | 9 | _sem descrição_ · colunas: id, event_type, entity_key, filial, rca, payload_json, source, occurred_at, processed_at |
| `solicitacoes_ajuste_equipe` | 60 | sem coluna de período | 8 | _sem descrição_ · colunas: id, criado_em, filial, gerente_nome, rca_id, rca_nome, tipo_acao, motivo, dados_extras, status, respondido_por, respondido_em… |
| `macro_fora_arvore` | 54 | mes: 2026-10 → 2026-11 (2) | 11 | _sem descrição_ · colunas: filial, rca, mes, dev_mes, notas_json, em |
| `auditoria_lance_resumo` | 53 | dia: 2026-09-29 → 2026-12-09 (53) |  | _sem descrição_ · colunas: dia, auditados, ok, com_falha, por_regra_json, em |
| `cache_resposta` | 51 | sem coluna de período |  | _sem descrição_ · colunas: chave, corpo, tipo, em |
| `bola_cheia_dia` | 44 | dia: 2026-10-07 → 2026-12-16 (44) |  | _sem descrição_ · colunas: dia, congelado_em, hora_sp, regras_versao, vencedores |
| `central_login_log` | 39 | sem coluna de período |  | _sem descrição_ · colunas: quando, celular, evento, ip |
| `coleta_estado` | 37 | sem coluna de período |  | _sem descrição_ · colunas: chave, valor, motivo, atualizado_em |
| `codigos_descobertos` | 27 | sem coluna de período | 10 | _sem descrição_ · colunas: filial, codigo, notas_mes, devolucao_mes, rota_hoje, pedidos_hoje, dig_hoje, primeira_vez, atualizado_em, nome, meta_fat, fat_mes… |
| `hist_fechamento_mes` | 24 | mes: 2026-11 → 2026-12 (2) |  | Níveis: brasil:2 filial:22. |
| `bkp20261211_central_usuarios` | 22 | sem coluna de período | 11 | _sem descrição_ · colunas: celular, email, nome, papel, filial, grupo, perfil, status, senha_hash, sal, troca_senha, telas_json… |
| `central_usuarios` | 22 | sem coluna de período | 11 | _sem descrição_ · colunas: celular, email, nome, papel, filial, grupo, perfil, status, senha_hash, sal, troca_senha, telas_json… |
| `regras_monitoria` | 18 | sem coluna de período |  | _sem descrição_ · colunas: id, onda, papel, nome, horario, limiar_json, bonequinho, modo, ativo, atualizado_em |
| `central_sessoes` | 12 | sem coluna de período |  | _sem descrição_ · colunas: token_hash, celular, criado_em, expira_em |
| `consolidado_executivo_live` | 12 | sem coluna de período |  | _sem descrição_ · colunas: filial_id, filial_sigla, data_ref, hora_snapshot, fat_liq_total, meta_fat_total, pct_fat, pendente_total, devolucoes_total, cortes_total, meta_cli_total, real_cli_total… |
| `consolidado_diario_filial` | 11 | sem coluna de período |  | _sem descrição_ · colunas: id, data_snapshot, filial_id, total_rcas_ativos, rcas_zerados, rcas_sem_acesso_app, total_fat_liq, total_meta_fat, pct_atingimento, total_pendente, total_falta, total_devolucoes… |
| `filiais` | 11 | sem coluna de período |  | _sem descrição_ · colunas: id, codigo, nome |
| `semana_invicta_checada` | 11 | sem coluna de período |  | _sem descrição_ · colunas: semana, feito_em, qtd |
| `bola_cheia_as_dia` | 8 | dia: 2026-10-16 → 2026-12-11 (8) |  | _sem descrição_ · colunas: dia, semana_de, congelado_em, hora_sp, regras_versao, vencedores |
| `d1_migrations` | 2 | sem coluna de período |  | _sem descrição_ · colunas: id, name, applied_at |
| `acoes_especiais` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, nome, inicio, fim, regra_json, ativo, criado_em, criado_por |
| `acoes_resultado` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, calc_json, em |
| `bkp20261211_equipe` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, conteudo_json, atualizado_por, atualizado_em |
| `coletor_estado` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, ultima_exec |
| `config_custo` | 1 | sem coluna de período |  | _sem descrição_ · colunas: chave, valor, atualizado_em |
| `config_equipe_soberana` | 1 | sem coluna de período |  | GESTÃO DE EQUIPE (fonte de quem aparece): JSON com filiais → vendedores (rca, nome, supervisor, canal, grupo, mostra, oculto) Fonte: tela /gestao-equipe + sincronização com a árvore do CEVEN. Uso: TV, Liga, JOTA, cérebro. |
| `config_equipe_soberana_copia` | 1 | sem coluna de período |  | _sem descrição_ · colunas: copiado_em, motivo, conteudo_json |
| `descoberta_cursor` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, pos, ciclo, ciclo_inicio, ciclo_fim, dono, criado_em |
| `estudo_docs` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, titulo, md, versao, em |
| `estudo_docs_tmp` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, md |
| `estudo_planos` | 1 | sem coluna de período | 1 | _sem descrição_ · colunas: n, filial, rca, vendedor, texto, prazo, autor, criado_em, mes_base, pct_fat_base, pct_pos_base, pct_rec_base… |
| `gerentes_filiais` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, filial_id, filial_sigla, nome_gerente, whatsapp_numero, ativo, alertas_cortes, resumo_abertura, resumo_parcial, resumo_fechamento, created_at, updated_at |
| `resumo_snapshot` | 1 | sem coluna de período |  | _sem descrição_ · colunas: data_ref, versao, gerado_em, rcas, de_hoje, anteriores, sem_leitura, mais_antiga, meta_fat, faturado, meta_pos, positivados |
| `varredura_slot` | 1 | sem coluna de período |  | _sem descrição_ · colunas: id, dono, criado_em, ciclo |
| `anomalias_roteiro_auditoria` | 0 | — |  | _sem descrição_ · colunas: id, data_auditoria, rca_codigo, filial_id, total_planejado, total_mapa, diferenca, clientes_suprimidos, updated_at |
| `auditoria_conciliacao_dia` | 0 | — | 0 | _sem descrição_ · colunas: dia, hora_brt, filial, status, regras_ok, regras_alerta, regras_critico, fila_winthor_2h_qtd, fila_winthor_2h_vlr, detalhes_json, criado_em |
| `briefings_ia_clientes` | 0 | — |  | _sem descrição_ · colunas: cnpj, rca_codigo, filial_id, nome_cliente, ramo, bairro, cidade, frases_dicas_json, fatos_json, created_at |
| `ceven_cliente_produto` | 0 | — | 0 | Primeira e ultima compra de cada cliente (CNPJ) x produto. Fonte: CEVEN Partner historico_compras (carga de 12 meses + diaria). Uso: lista propria do +MIX. |
| `clientes_historico_compras` | 0 | — |  | _sem descrição_ · colunas: id_cliente, rca_codigo, filial_id, cnpj, razao_social, nome_fantasia, ultima_compra_data, ultima_compra_valor, dias_sem_compra, total_pedidos_historico, skus_ultima_venda_json, skus_deixou_de_comprar_json… |
| `config_equipe_apoio` | 0 | — |  | _sem descrição_ · colunas: parte, txt |
| `config_tv` | 0 | — |  | _sem descrição_ · colunas: filial_id, grid_default, tempo_rotacao_seg, intervalo_alerta_min, duracao_alerta_min, alertas_ativos |
| `cron_lock_global` | 0 | — |  | _sem descrição_ · colunas: id, dono, criado_em |
| `devolucoes_auditoria` | 0 | — |  | _sem descrição_ · colunas: id, filial_id, numnota, codcli, rca_codigo, nomecli, cnpj, data_nota, vl_devolvido, motivo_devolucao, categoria_motivo, created_at |
| `dim_fornecedor_alias` | 0 | — |  | _sem descrição_ · colunas: alias_norm, fornecedor_id, fonte, atualizado_em |
| `dim_fornecedor_canonico` | 0 | — |  | _sem descrição_ · colunas: id, codigo_gerot, nome_canonico, eh_marca_propria, ativo, atualizado_em |
| `estudo_comentarios` | 0 | — |  | _sem descrição_ · colunas: n, id, secao, texto, autor, status, resposta, em |
| `estudo_flags` | 0 | — | 0 | _sem descrição_ · colunas: filial, rca, prioridade, motivo, autor, em |
| `flash_alerts` | 0 | — |  | _sem descrição_ · colunas: id, filial_id, tipo, titulo, mensagem, detalhes_json, created_at, exibido |
| `linkup_cadastros_preparados` | 0 | — |  | _sem descrição_ · colunas: cnpj, rca_codigo, filial_id, vendedor_nome, razao_social, nome_fantasia, cnae, cnae_desc, endereco_rua, numero, bairro, municipio… |
| `meu_jota_erros` | 0 | — |  | _sem descrição_ · colunas: ip, n, ate |
| `mix_lista_mes` | 0 | — | 0 | Lista do +MIX do mes por cliente, gravada 1 vez por cliente/mes. fonte D1 = regra propria (vizinhos 3 km, 90 dias, tira recompra de 60 dias); fonte CEVEN = 5 industrias x 8 produtos do app. Uso: medir acerto (cv_mix_acerto). |
| `pedidos_cortes_auditoria` | 0 | — |  | _sem descrição_ · colunas: id, num_pedido, filial_id, rca_codigo, id_cliente, nome_cliente, cod_item, descricao_item, data_pedido, status_pedido, categoria_corte, vl_original… |
| `pedidos_faturados_itens` | 0 | — |  | _sem descrição_ · colunas: id, id_cliente, rca_codigo, filial_id, num_pedido, data_visita, status_pedido, categoria_corte, vl_faturado_winthor, total_original, tipo_item, codprod… |
| `pessoas_agenda` | 0 | — |  | _sem descrição_ · colunas: id, desde, corpo_json, quem, motivo, criado_em, aplicado_em, resultado |
| `pessoas_log` | 0 | — |  | _sem descrição_ · colunas: em, quem, pessoa, campo, antes, depois, motivo, vale_desde |
| `prospects_gerente` | 0 | — | 0 | _sem descrição_ · colunas: filial, cliente, nome, cnpj, vendedor, supervisor_id, primeiro_em, visto_em, json |
| `prospects_receita` | 0 | — |  | _sem descrição_ · colunas: cnpj, rca_codigo, filial_id, razao_social, nome_fantasia, cnae, cnae_desc, familia_cnae, endereco, bairro, municipio, telefone… |
| `roteiros_visitas` | 0 | — |  | _sem descrição_ · colunas: id, data_visita, rca_codigo, filial_id, id_cliente, razao_social, nome_fantasia, cnpj, endereco, bairro, municipio, ordem_visita… |

## TV / Liga

| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |
|---|---|---|---|---|
| `tv_lances` | 168.313 | dia: 2026-09-24 → 2026-12-17 (67) | 13 | Lances da Liga (gols, cartões, pedidos na rota) por vendedor e dia Fonte: cron-lances. Uso: TV e Liga; desde 24/09/2026. Níveis: amarelo:4436 defesa:9993 gol:39343 golcontra:1609 hattrick:3291 impedimento:14272 marker:628 pedido_rota:73041 penalti:12625 semanainvicta:640 supervisor:332 venda10:336 vermelho:7524 visita10:243. |
| `liga_dia_fechado` | 137.748 | dia: 2026-09-27 → 2026-12-16 (63) | 12 | _sem descrição_ · colunas: dia, chave, filial, lance_json |
| `liga_as_foto_dia` | 14.198 | dia: 2026-11-24 → 2026-12-17 (22) | 11 | _sem descrição_ · colunas: dia, filial, rca, meta, faturado, pendente, em |
| `tv_lances_retirados` | 4.633 | dia: 2026-09-28 → 2026-11-27 (43) | 12 | Níveis: defesa:172 gol:501 hattrick:38 impedimento:3055 pedido_rota:844 penalti:13 vermelho:10. |
| `liga_fechamento_copia` | 155 | dia: 2026-09-28 → 2026-12-08 (49) |  | _sem descrição_ · colunas: dia, copiado_em, fechamento_json, lances_json |
| `tv_ping` | 86 | sem coluna de período | 12 | _sem descrição_ · colunas: chave, filial, grupo, tela, versao, ocupado, espera, vendedores, dados_de, ip, visto_em, aparelho… |
| `liga_fechamento` | 63 | dia: 2026-09-27 → 2026-12-16 (63) |  | _sem descrição_ · colunas: dia, fechado_em, regras_versao, total_lances, total_pontos |
