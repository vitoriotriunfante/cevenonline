-- BASE DO ESTUDO, nivel cliente-visita: 1 linha por cliente na rota planejada do dia (clube_roteiro).
-- Cruza: pedido do dia (cliente_pedido_hist por filial+CNPJ), justificativa do dia, check-in (ceven_api_visitas),
-- e o historico ANTERIOR ao dia (baseline sem vazamento: so dias < dia da visita).
-- Rodar por dia: substituir :DIA (o runner scripts/analise_cliente_visita.mjs faz isso).
CREATE TABLE IF NOT EXISTS analise_cliente_visita (
  dia TEXT, filial TEXT, rca TEXT, cliente TEXT, cnpj TEXT, dow TEXT, recorrencia TEXT, cidade TEXT,
  comprou_dia INTEGER, valor_dia REAL, itens_dia REAL, skus_dia REAL, comprou_outro_vend INTEGER,
  comprou_prox7 INTEGER,
  justificou INTEGER, motivo TEXT, hora_justif TEXT,
  checkin INTEGER, hora_checkin TEXT, min_visita REAL,
  ped_90d INTEGER, valor_med_90d REAL, skus_med_90d REAL, dias_desde_ult INTEGER, intervalo_medio REAL,
  quinzenas_90d INTEGER, justif_seguidas_antes INTEGER,
  tem_pedido_dado INTEGER, em TEXT,
  PRIMARY KEY (dia, filial, rca, cliente)
);

INSERT OR REPLACE INTO analise_cliente_visita
SELECT r.dia, r.filial, r.rca, r.cliente, r.cnpj, r.dia_semana, r.recorrencia, r.cidade,
  COALESCE(pd.n>0,0), pd.valor, pd.itens, pd.skus, COALESCE(pd.n>0 AND instr(','||pd.vends||',', ','||r.rca||',')=0,0),
  (SELECT count(*)>0 FROM cliente_pedido_hist h WHERE h.cnpj=r.cnpj AND h.filial=r.filial AND h.dia>r.dia AND h.dia<=date(r.dia,'+7 day')),
  (j.motivo IS NOT NULL), j.motivo, substr(j.data_hora,12,5),
  (v.checkin_horario IS NOT NULL), v.checkin_horario,
  CASE WHEN v.checkin_horario IS NOT NULL AND v.checkout_horario IS NOT NULL
       THEN (julianday(v.checkout_horario)-julianday(v.checkin_horario))*1440 END,
  b.n, b.valor, b.skus, CAST(julianday(r.dia)-julianday(b.ult) AS INTEGER),
  CASE WHEN b.n>=2 THEN (julianday(b.ult)-julianday(b.pri))/(b.n-1) END,
  b.quinz,
  (SELECT count(*) FROM json_each(jx.dias) d WHERE d.value>COALESCE(b.ult,'2000-01-01')),
  (r.dia <= (SELECT max(dia) FROM cliente_pedido_hist)),
  strftime('%Y-%m-%dT%H:%M:%SZ','now')
FROM cv_roteiro r
LEFT JOIN (SELECT filial, cnpj, count(*) n, sum(valor) valor, avg(itens) itens, avg(skus) skus,
                  group_concat(vendedor_id) vends
           FROM cliente_pedido_hist WHERE dia=':DIA' GROUP BY 1,2) pd ON pd.filial=r.filial AND pd.cnpj=r.cnpj
LEFT JOIN (SELECT filial, cliente, max(motivo) motivo, max(data_hora) data_hora FROM cv_justificativa
           WHERE dia=':DIA' AND motivo<>'PEDIDO A DIGITAR' GROUP BY 1,2) j ON j.filial=r.filial AND j.cliente=r.cliente
-- dias com justificativa por cliente, lidos UMA vez por filial (02/01/2027: a versao por cliente lia 35 a 89 milhoes de linhas por filial, todo dia)
LEFT JOIN (SELECT filial, codigo_cliente, json_group_array(DISTINCT dia) dias FROM ceven_api_visitas
           WHERE dia<':DIA' AND motivo_nao_venda IS NOT NULL AND motivo_nao_venda<>'' AND motivo_nao_venda<>'PEDIDO A DIGITAR'
           GROUP BY 1,2) jx ON jx.filial=r.filial AND jx.codigo_cliente=r.cliente
LEFT JOIN ceven_api_visitas v ON v.dia=r.dia AND v.filial=r.filial AND v.codigo_cliente=r.cliente AND v.vendedor_id=r.rca
LEFT JOIN (SELECT filial, cnpj, count(*) n, avg(valor) valor, avg(skus) skus, max(dia) ult, min(dia) pri,
                  count(DISTINCT substr(dia,1,7)||(CAST(substr(dia,9,2) AS INTEGER)>15)) quinz
           FROM cliente_pedido_hist WHERE dia<':DIA' AND dia>=date(':DIA','-90 day') GROUP BY 1,2) b
  ON b.filial=r.filial AND b.cnpj=r.cnpj
WHERE r.dia=':DIA';
