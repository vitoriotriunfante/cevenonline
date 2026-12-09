-- BASE DO ESTUDO: 1 linha por vendedor x mes (2026-08 em diante).
-- Fontes: gerot_vendedor_mes, gerot_campo_mes, gerot_recorrencia_pasta, clube_justificativa,
-- cliente_pedido_hist, tv_lances, ceven_admin_acessos_mix_dia, bot_msgs+bot_contatos, canal_ceven.
-- Recalcula os meses informados (sem apagar+regravar a tabela inteira).
DROP VIEW IF EXISTS analise_vendedor_mes_modelo;
DROP TABLE IF EXISTS analise_vendedor_mes;
CREATE TABLE analise_vendedor_mes (
  mes TEXT, filial TEXT, rca TEXT, canal TEXT, sup_cod TEXT, vendedor TEXT,
  fat_liq REAL, meta_fat REAL, pct_fat REAL,
  pos REAL, meta_pos REAL, pct_pos REAL,
  mix_sku_cli REAL, ticket REAL, devol_pct REAL, cortes_rs REAL, captacao REAL, fat_m1 REAL, fat_3m REAL,
  rec_objetivo REAL, rec_meta REAL, rec_positivados REAL, pct_rec REAL,
  eficiencia_pct REAL, eficacia_pct REAL, hora_checkin TEXT, hora_ped1 TEXT, min_visita REAL, min_rota REAL,
  pct_ped18 REAL, pct_sem_visita REAL, cobertura_pdv_pct REAL, carteira_visitada_pct REAL,
  pedidos INTEGER, clientes_compraram INTEGER, dias_com_pedido INTEGER, itens_medio REAL, skus_medio REAL,
  justif_n INTEGER, justif_clientes INTEGER, justif_ausente INTEGER, justif_sem_interesse INTEGER, justif_sem_tempo INTEGER,
  lances_n INTEGER, amarelos INTEGER,
  mix_app_dias INTEGER, mix_app_qtd INTEGER,
  jota_msgs_in INTEGER, jota_dias INTEGER,
  pessoa_id TEXT, ativo INTEGER, mes_fechado INTEGER, mono_industria INTEGER, carteira_dividida INTEGER,
  bateu_fat INTEGER, bateu_pos INTEGER, bateu_rec INTEGER, pct_fat_cap REAL,
  em TEXT,
  PRIMARY KEY (mes, filial, rca)
);

INSERT OR REPLACE INTO analise_vendedor_mes
SELECT g.mes, g.filial, g.rca, c.canal, g.cod_sup, g.vendedor,
  g.fat_liq,
  COALESCE(g.meta, json_extract(g.dados,'$."Meta (R$)"')) AS meta_fat,
  CASE WHEN COALESCE(g.meta, json_extract(g.dados,'$."Meta (R$)"'))>0 THEN g.fat_liq/COALESCE(g.meta, json_extract(g.dados,'$."Meta (R$)"')) END,
  g.pos,
  COALESCE(g.meta_pos, json_extract(g.dados,'$."Meta de positivação"')),
  CASE WHEN COALESCE(g.meta_pos, json_extract(g.dados,'$."Meta de positivação"'))>0 THEN g.pos*1.0/COALESCE(g.meta_pos, json_extract(g.dados,'$."Meta de positivação"')) END,
  json_extract(g.dados,'$."SKU / Cliente (mix)"'),
  json_extract(g.dados,'$."Ticket médio / Pedido (R$)"'),
  CASE WHEN json_extract(g.dados,'$."% Devolução s/ bruto"') BETWEEN 0 AND 1 THEN json_extract(g.dados,'$."% Devolução s/ bruto"') END,
  json_extract(g.dados,'$."Cortes total (R$)"'),
  json_extract(g.dados,'$."Captação (R$)"'),
  json_extract(g.dados,'$."Faturado M-1 (R$)"'),
  json_extract(g.dados,'$."Faturado 3M (média) (R$)"'),
  r.objetivo, r.meta, r.positivados, CASE WHEN r.meta>0 THEN r.positivados*1.0/r.meta END,
  cm.eficiencia_pct/100.0, cm.eficacia_pct/100.0, cm.hora_checkin, cm.hora_ped1, cm.min_visita, cm.min_rota,
  cm.pct_ped18/100.0, cm.pct_sem_visita/100.0, cm.cobertura_pdv_pct/100.0, cm.carteira_visitada_pct/100.0,
  p.pedidos, p.clientes, p.dias, p.itens, p.skus,
  j.n, j.cli, j.ausente, j.seminteresse, j.semtempo,
  l.n, l.amarelos,
  m.dias, m.qtd,
  b.msgs, b.dias,
  upper(trim(g.vendedor)),
  (g.fat_liq>0 AND COALESCE(g.meta, json_extract(g.dados,'$."Meta (R$)"'))>0 AND COALESCE(g.meta_pos, json_extract(g.dados,'$."Meta de positivação"'))>0),
  (g.mes < strftime('%Y-%m','now')),
  (g.filial IN ('TBE','TCG')),
  (g.filial IN ('TPA','MCD','TPH')),
  (g.fat_liq >= COALESCE(g.meta, json_extract(g.dados,'$."Meta (R$)"'))),
  (g.pos >= COALESCE(g.meta_pos, json_extract(g.dados,'$."Meta de positivação"'))),
  CASE WHEN r.meta>0 THEN r.positivados>=r.meta END,
  CASE WHEN COALESCE(g.meta, json_extract(g.dados,'$."Meta (R$)"'))>0 THEN min(max(g.fat_liq/COALESCE(g.meta, json_extract(g.dados,'$."Meta (R$)"')),0),1.5) END,
  strftime('%Y-%m-%dT%H:%M:%SZ','now')
FROM gerot_vendedor_mes g
LEFT JOIN canal_ceven c ON c.filial=g.filial AND c.rca=g.rca
LEFT JOIN gerot_recorrencia_pasta r ON r.nivel='vendedor' AND r.mes=g.mes AND r.filial=g.filial AND r.cod=g.rca
LEFT JOIN gerot_campo_mes cm ON cm.nivel='vendedor' AND cm.mes=g.mes AND cm.filial=g.filial AND cm.cod=g.rca
LEFT JOIN (SELECT substr(dia,1,7) mes, filial, CAST(trim(vendedor_id) AS TEXT) rca, count(*) pedidos, count(DISTINCT cnpj) clientes,
             count(DISTINCT dia) dias, avg(itens) itens, avg(skus) skus
           FROM cliente_pedido_hist WHERE dia>='2026-08-01' GROUP BY 1,2,3) p
  ON p.mes=g.mes AND p.filial=g.filial AND p.rca=CAST(trim(g.rca) AS TEXT)
LEFT JOIN (SELECT substr(dia,1,7) mes, filial, rca, count(*) n, count(DISTINCT cliente) cli,
             sum(motivo LIKE 'RESPONSAVEL PELA COMPRA AUSENTE%') ausente,
             sum(motivo='CLIENTE SEM INTERESSE') seminteresse,
             sum(motivo LIKE 'NAO DEU TEMPO%') semtempo
           FROM clube_justificativa WHERE motivo<>'PEDIDO A DIGITAR' GROUP BY 1,2,3) j
  ON j.mes=g.mes AND j.filial=g.filial AND j.rca=g.rca
LEFT JOIN (SELECT substr(dia,1,7) mes, filial, rca, count(*) n, sum(nivel='amarelo') amarelos
           FROM tv_lances WHERE rca IS NOT NULL AND nivel<>'marker' GROUP BY 1,2,3) l
  ON l.mes=g.mes AND l.filial=g.filial AND l.rca=g.rca
LEFT JOIN (SELECT substr(dia,1,7) mes, filial, rca, count(DISTINCT dia) dias, sum(qtd_mix) qtd
           FROM ceven_admin_acessos_mix_dia GROUP BY 1,2,3) m
  ON m.mes=g.mes AND m.filial=g.filial AND m.rca=g.rca
LEFT JOIN (SELECT substr(x.quando,1,7) mes, k.filial, k.rca, count(*) msgs, count(DISTINCT substr(x.quando,1,10)) dias
           FROM bot_msgs x JOIN bot_contatos k ON k.celular=x.celular
           WHERE x.direcao='in' AND k.rca IS NOT NULL GROUP BY 1,2,3) b
  ON b.mes=g.mes AND b.filial=g.filial AND b.rca=g.rca
WHERE g.mes>='2026-08' AND g.rca NOT LIKE '%|%';

-- Justificativas antes de 2026-11: NULL estrutural (coleta comecou em novembro), nunca zero.
-- Canal = canal_ceven de HOJE (sem historico mensal ainda; ressalva P5).
CREATE VIEW analise_vendedor_mes_modelo AS
SELECT *,
  LAG(pct_fat_cap) OVER w AS pct_fat_m1, LAG(pct_pos) OVER w AS pct_pos_m1, LAG(pct_rec) OVER w AS pct_rec_m1,
  LAG(mix_app_dias) OVER w AS mix_app_m1, LAG(jota_msgs_in) OVER w AS jota_m1
FROM analise_vendedor_mes
WHERE ativo=1 AND mes_fechado=1 AND canal IN ('VJ','PET VJ') AND mono_industria=0 AND meta_fat>=10000
WINDOW w AS (PARTITION BY pessoa_id ORDER BY mes);
