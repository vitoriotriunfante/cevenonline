-- 17/12/2026 (Vitório): "Trocar a fonte nas telas e mensagens que ainda leem do Clube ... faça agora".
-- Visões com o MESMO formato das tabelas clube_* montadas só com dados do CEVEN (ceven_api_*).
-- Os leitores trocam apenas o nome da tabela (clube_x -> cv_x). Nada é gravado: zero custo de escrita.
-- Horários de check-in do CEVEN vêm com 'Z' mas são hora de Brasília (conferido com o Clube) -> só tira o 'T'/'Z'.
-- status da visita (API_PARCEIRO.md): 0 aberto, 1 visitado, 2 efetivado, 3 justificado sem visita, 4 fora de rota, 5 justificado com pedido.

DROP VIEW IF EXISTS cv_pedido;
CREATE VIEW cv_pedido AS
SELECT p.filial, p.numero AS pedido, p.dia, p.vendedor_id AS rca, p.vendedor_id AS id,
       NULL AS pedido_winthor, p.codigo_cliente AS cliente, c.razao_social AS razao,
       p.valor_digitado AS total, p.valor_digitado AS valor_total, p.status, NULL AS confirmado, NULL AS sincronizado, p.motivo_bloqueio AS tipo_bloqueio,
       datetime(p.primeiro_visto_em, '-4 hours') AS data_inicial, datetime(p.primeiro_visto_em, '-4 hours') AS data_emissao, -- 1a vez no CEVEN, Brasilia, com tolerancia de sincronizacao
       NULL AS operacao, 0 AS excluido, 'CEVEN' AS origem, p.sincronizado_em AS lido_em
FROM ceven_api_pedidos p
LEFT JOIN ceven_api_carteira c ON c.filial = p.filial AND c.codigo_cliente = p.codigo_cliente;

DROP VIEW IF EXISTS cv_roteiro;
CREATE VIEW cv_roteiro AS
SELECT v.dia, v.filial, v.vendedor_id AS rca, v.codigo_cliente AS cliente, e.vendedor_nome AS nome,
       COALESCE(r.cnpj, c.cnpj) AS cnpj, c.razao_social AS razao, COALESCE(r.fantasia, c.fantasia) AS fantasia,
       c.cidade, NULL AS bairro, NULL AS endereco, NULL AS recorrencia, NULL AS dia_semana,
       v.sincronizado_em AS lido_em
FROM ceven_api_visitas v
LEFT JOIN ceven_api_rota r ON r.dia = v.dia AND r.filial = v.filial AND r.vendedor_id = v.vendedor_id AND r.codigo_cliente = v.codigo_cliente
LEFT JOIN ceven_api_carteira c ON c.filial = v.filial AND c.codigo_cliente = v.codigo_cliente
LEFT JOIN ceven_api_equipe e ON e.filial = v.filial AND e.vendedor_id = v.vendedor_id
WHERE v.na_rota = 1 AND COALESCE(v.status, 0) <> 4;

DROP VIEW IF EXISTS cv_checkin;
CREATE VIEW cv_checkin AS
SELECT NULL AS codigo, v.dia, v.filial, v.vendedor_id AS rca, e.vendedor_nome AS nome, 'CHECKIN' AS tipo,
       replace(substr(v.checkin_horario, 1, 19), 'T', ' ') AS data_hora,
       v.codigo_cliente AS cliente, COALESCE(c.cnpj, r.cnpj) AS cnpj, c.razao_social AS razao, COALESCE(c.fantasia, r.fantasia) AS fantasia
FROM ceven_api_visitas v
LEFT JOIN ceven_api_carteira c ON c.filial = v.filial AND c.codigo_cliente = v.codigo_cliente
LEFT JOIN ceven_api_rota r ON r.dia = v.dia AND r.filial = v.filial AND r.vendedor_id = v.vendedor_id AND r.codigo_cliente = v.codigo_cliente
LEFT JOIN ceven_api_equipe e ON e.filial = v.filial AND e.vendedor_id = v.vendedor_id
WHERE v.checkin_horario IS NOT NULL
UNION ALL
SELECT NULL, v.dia, v.filial, v.vendedor_id, e.vendedor_nome, 'CHECKOUT',
       replace(substr(v.checkout_horario, 1, 19), 'T', ' '),
       v.codigo_cliente, COALESCE(c.cnpj, r.cnpj), c.razao_social, COALESCE(c.fantasia, r.fantasia)
FROM ceven_api_visitas v
LEFT JOIN ceven_api_carteira c ON c.filial = v.filial AND c.codigo_cliente = v.codigo_cliente
LEFT JOIN ceven_api_rota r ON r.dia = v.dia AND r.filial = v.filial AND r.vendedor_id = v.vendedor_id AND r.codigo_cliente = v.codigo_cliente
LEFT JOIN ceven_api_equipe e ON e.filial = v.filial AND e.vendedor_id = v.vendedor_id
WHERE v.checkout_horario IS NOT NULL;

DROP VIEW IF EXISTS cv_justificativa;
CREATE VIEW cv_justificativa AS
SELECT NULL AS id, v.dia, v.filial, e.supervisor_id AS sup_cod, v.vendedor_id AS rca, e.vendedor_nome AS nome,
       v.codigo_cliente AS cliente, COALESCE(c.cnpj, r.cnpj) AS cnpj, c.razao_social AS razao,
       COALESCE(c.fantasia, r.fantasia) AS fantasia,
       CAST(julianday(v.dia) - julianday(substr(COALESCE(r.data_ultima_compra, c.data_ultima_compra), 1, 10)) AS INTEGER) AS dias_sem_comprar,
       v.motivo_nao_venda AS motivo,
       replace(substr(COALESCE(v.checkout_horario, v.checkin_horario, v.sincronizado_em), 1, 19), 'T', ' ') AS data_hora,
       v.observacao_nao_venda AS obs
FROM ceven_api_visitas v
LEFT JOIN ceven_api_rota r ON r.dia = v.dia AND r.filial = v.filial AND r.vendedor_id = v.vendedor_id AND r.codigo_cliente = v.codigo_cliente
LEFT JOIN ceven_api_carteira c ON c.filial = v.filial AND c.codigo_cliente = v.codigo_cliente
LEFT JOIN ceven_api_equipe e ON e.filial = v.filial AND e.vendedor_id = v.vendedor_id
WHERE v.motivo_nao_venda IS NOT NULL AND v.motivo_nao_venda <> '';

DROP VIEW IF EXISTS cv_venda_dia;
-- sem CTE: subconsultas por chave usam os índices (dia, filial, vendedor_id); a versão com CTE lia 166 mil linhas por chamada.
CREATE VIEW cv_venda_dia AS
SELECT k.dia, k.filial, k.rca, e.supervisor_id AS sup_cod, e.vendedor_nome AS nome,
  (SELECT ROUND(COALESCE(SUM(p.valor_digitado), 0), 2) FROM ceven_api_pedidos p WHERE p.dia = k.dia AND p.filial = k.filial AND p.vendedor_id = k.rca) AS total_pedido,
  (SELECT ROUND(COALESCE(SUM(p.valor_faturado), 0), 2) FROM ceven_api_pedidos p WHERE p.dia = k.dia AND p.filial = k.filial AND p.vendedor_id = k.rca) AS total_faturado,
  (SELECT COUNT(*) FROM ceven_api_visitas v WHERE v.dia = k.dia AND v.filial = k.filial AND v.vendedor_id = k.rca AND v.na_rota = 1 AND COALESCE(v.status, 0) <> 4) AS roteiros,
  (SELECT COUNT(*) FROM ceven_api_visitas v WHERE v.dia = k.dia AND v.filial = k.filial AND v.vendedor_id = k.rca AND v.na_rota = 1 AND v.status IN (1, 2, 3, 5)) AS visitas_rota,
  (SELECT COUNT(*) FROM ceven_api_pedidos p JOIN ceven_api_visitas v ON v.dia = p.dia AND v.filial = p.filial AND v.vendedor_id = p.vendedor_id AND v.codigo_cliente = p.codigo_cliente AND v.na_rota = 1 AND COALESCE(v.status, 0) <> 4 WHERE p.dia = k.dia AND p.filial = k.filial AND p.vendedor_id = k.rca) AS ped_rota,
  (SELECT COUNT(*) FROM ceven_api_pedidos p WHERE p.dia = k.dia AND p.filial = k.filial AND p.vendedor_id = k.rca AND NOT EXISTS (SELECT 1 FROM ceven_api_visitas v WHERE v.dia = p.dia AND v.filial = p.filial AND v.vendedor_id = p.vendedor_id AND v.codigo_cliente = p.codigo_cliente AND v.na_rota = 1 AND COALESCE(v.status, 0) <> 4)) AS ped_fora,
  (SELECT COUNT(*) FROM ceven_api_pedidos p WHERE p.dia = k.dia AND p.filial = k.filial AND p.vendedor_id = k.rca) AS ped_total,
  (SELECT ROUND(AVG(p.skus_distintos), 1) FROM ceven_api_pedidos p WHERE p.dia = k.dia AND p.filial = k.filial AND p.vendedor_id = k.rca) AS media_sku,
  NULL AS eficiencia, NULL AS eficacia,
  (SELECT MAX(p.sincronizado_em) FROM ceven_api_pedidos p WHERE p.dia = k.dia AND p.filial = k.filial) AS lido_em,
  (SELECT MAX(p.sincronizado_em) FROM ceven_api_pedidos p WHERE p.dia = k.dia AND p.filial = k.filial AND p.vendedor_id = k.rca) AS mudou_em
FROM (SELECT dia, filial, vendedor_id AS rca FROM ceven_api_visitas UNION SELECT dia, filial, vendedor_id FROM ceven_api_pedidos WHERE vendedor_id IS NOT NULL) k
LEFT JOIN ceven_api_equipe e ON e.filial = k.filial AND e.vendedor_id = k.rca;

-- clube_rodada (frescor) -> última sincronização dos blocos do CEVEN
DROP VIEW IF EXISTS cv_rodada;
CREATE VIEW cv_rodada AS
SELECT dia, MAX(sincronizado_em) AS lido_em, MAX(sincronizado_em) AS em FROM ceven_api_pedidos GROUP BY dia;

-- 17/12/2026: hora em que o pedido apareceu no CEVEN pela 1a vez (gravada só no INSERT). Já aplicado em produção.
-- ALTER TABLE ceven_api_pedidos ADD COLUMN primeiro_visto_em TEXT;
