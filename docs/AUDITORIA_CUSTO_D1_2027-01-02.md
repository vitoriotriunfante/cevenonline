# Auditoria de custo e estrutura do D1 — 02/01/2027

Pedido do Vitório: "verifique tudo... no detalhe... não posso ter mais surpresas". Números medidos na Cloudflare (insights) e no banco, salvo quando está escrito "estimativa".

## 1. Por que voltava
O D1 cobra por linha gravada, e cada índice da tabela conta de novo. O projeto tem centenas de comandos de gravação e **não tinha uma forma única de gravar**: cada rotina comparava (ou não) do seu jeito. Cada correção de outubro a dezembro tratou uma tabela, e ninguém mediu por tabela depois. O aviso diário só mostrava o total.

- 31 dias: **65,7 mi** de linhas gravadas (limite 50) e **53,4 bi** lidas (limite 25). Banco: **5,06 GB** (limite 5).
- Fatura: out ~US$ 170 · nov US$ 1,38 · dez US$ 49,26 (leitura 26,54; gravação 22,00; CPU 0,72).

## 2. Causas e estado
| # | Causa | Medido | Estado em 02/01 |
|---|---|---|---|
| 1 | Pedidos e devoluções: o CEVEN devolve os itens em ordem variável e o sistema achava que o pedido tinha mudado (714 de 714 da amostra) | ceven_api_pedidos 1,86 mi e itens de devolução 0,97 mi em 7 dias | corrigido |
| 2 | RFV e recorrência: "dias sem compra" sobe 1 por dia e regravava todos | rfv_clientes 5,4 mi em 31 dias | corrigido |
| 3 | Estoque Winthor: a hora da extração entrava na comparação | 4,26 mi em 31 dias para 12.181 produtos | corrigido |
| 4 | Nove resumos do GEROT apagados e regravados em toda carga (DRE, RFV, recorrência, campo, PMI, cliente x vendedor, cadastro, histograma, devolução por motivo) | ~1,1 mi em 7 dias | corrigido: grava o que mudou, tira o que sumiu |
| 5 | +MIX: a foto inteira todo dia, com 83% a 87% das linhas iguais às da véspera | 2,24 mi em 31 dias; 176 mil linhas guardadas em 7 cópias | reestruturado, segue LIGADO |
| 6 | Árvore de supervisores regravada inteira | 0,72 mi em 31 dias para 513 linhas | corrigido |
| 7 | Foto da Liga (AS) gravada 2 vezes por carga | 1,13 mi em 31 dias | corrigido |
| 8 | Fato de visita: dia inteiro regravado 3 vezes | 0,98 mi em 31 dias | corrigido |
| 9 | Estudo de visita (02h02): uma busca na tabela inteira por cliente | 9,07 bi lidas em 31 dias; em TCV (17/12), 21,9 mi → 1,0 mi, com resultado idêntico em API e TCG | corrigido |
| 10 | Pedidos do Clube x CEVEN sem índice utilizável | 24,7 bi lidas em 31 dias | já corrigido em 15/12 (f515f943) |
| 11 | Carteira por vendedor e laboratório do MONITOR.IA | 5,1 bi e 3,5 bi lidas em 31 dias | código já corrigido em dezembro; medir na volta da operação |

## 3. +MIX (não desligar — Vitório, 02/01/2027)
- `oportunidades_mix_gap` = recomendação **vigente**: uma linha por vendedor x cliente x indústria. `data_snapshot` = desde quando está assim. É a tabela pronta para o MONITOR.IA.
- Histórico diário completo: `mix_gap_hist.db` no Drive. Lista congelada do mês: `mix_lista_mes`.
- **Falta:** a lista própria (fonte 'D1') de janeiro ainda não existe: o bloco `mix_lista` não está em nenhum agendamento (a de dezembro foi rodada à mão). `mix_lista_mes` cresce ~1 milhão de linhas por mês (20 por cliente); em 1 linha por cliente seriam ~50 mil (estimativa).

## 4. Proteções novas
- `functions/_lib/grava_delta.js`: forma única de gravar só o que mudou.
- Testes, antes de cada publicação: carga repetida grava 0 linhas; comparação não depende de ordem nem de relógio; SQL do estudo publicado = fonte; **gravador novo que regrava sem comparar reprova** (`docs/gravadores_base.json`, só encolhe).
- Guarda de custo: diz qual tabela mais gravou e mais leu em 24 h; feriados de 2027; não promete mais que o freio resolve.

## 5. O que ainda é risco
1. **O freio não segura nada hoje:** só age em três rotinas da TV desligadas desde 16/11.
2. **Armazenamento:** 5,06 GB e subindo. Custa US$ 0,75 por GB extra ao mês.
3. Restam os gravadores antigos listados em `docs/gravadores_base.json` (pouco volume hoje ou carga única); a trava impede que aumentem.
4. RET de supervisor e visitas mandam tudo a cada rodada e o banco descarta o que é igual: não custa linha gravada, mas ocupa o banco.
5. Medição feita com a operação parada (19/12 a 04/01). O número real só sai a partir de 04 e 05/01.
6. Dos commits, foram revisados os que tratam de custo; as alterações das 4.644 mudanças não foram lidas uma a uma. O estado atual do código foi varrido inteiro em `functions`, `pipeline`, `scripts`, `worker-cron` e `analises`.

## 6. Decisões do Vitório
1. Remover 19 índices duplicados (outro índice já cobre a mesma busca). Não apaga dado; reduz gravação e espaço. Lista: consolidado_diario_filial.idx_consolidado_data, roteiros_visitas.idx_roteiros_data_rca, consolidado_executivo_live.idx_exec_live_filial, tv_lances.idx_tv_lances_dia e idx_tv_lances_dia_filial, pedido_status.idx_pedido_status_fil_cli, pedido_status_hist.idx_pedido_status_hist_num, gerot_vendas.idx_gerot_vendas_fil_rca, clube_venda_dia.idx_clube_venda_fil_rca_dia, cliente_focos.idx_cliente_focos_rca, gerot_cliente_mes.idx_gerot_cli_mes_rcaint, gerot_pedido.idx_gerot_pedido_mes_fil_ped, gerot_dim_agregado.idx_gerot_dim_ag_lookup, gerot_cadastro_clientes.idx_gerot_cad_fil, gerot_desvio_mes.idx_gerot_desvio_lookup, gerot_batalha_carrinho.idx_gerot_batcar_lookup, clube_atendimento_dia.idx_clube_atend_dia, clube_km_dia.idx_clube_km_dia, ceven_api_visitas.idx_ceven_vis_dia_fil.
2. Arquivar no Drive e tirar do D1 `varredura_central_rca` (27.966 linhas, ~203 MB, 29/09 a 16/11). 25 arquivos ainda citam a tabela: revisar antes.
3. Rotinas da Liga, que acabou em 18/12 e continuam agendadas.
4. +MIX: gerar a lista própria de janeiro já no formato compacto.
