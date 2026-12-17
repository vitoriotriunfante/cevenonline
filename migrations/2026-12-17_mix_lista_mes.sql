-- 17/12/2026 (+MIX 2027): lista do mes por cliente (fonte 'D1' = regra propria; 'CEVEN' = a do app), gravada 1 vez por cliente/mes.
-- Ver docs/MIX_DIAGNOSTICO_E_PLANO_2027.md. As tabelas tambem sao criadas pelo codigo (CREATE IF NOT EXISTS).
CREATE TABLE IF NOT EXISTS ceven_cliente_produto (filial TEXT NOT NULL, cnpj TEXT NOT NULL, codigo_produto TEXT NOT NULL, fornecedor TEXT, primeira TEXT, ultima TEXT, atualizado_em TEXT, PRIMARY KEY (filial, cnpj, codigo_produto));
CREATE TABLE IF NOT EXISTS mix_lista_mes (mes TEXT NOT NULL, fonte TEXT NOT NULL, filial TEXT NOT NULL, cnpj TEXT NOT NULL, codigo_cliente TEXT, rca TEXT, ordem INTEGER, codigo_produto TEXT NOT NULL, fornecedor TEXT, n_vizinhos INTEGER, universo INTEGER, vizinhos_json TEXT, capturado_em TEXT, PRIMARY KEY (mes, fonte, filial, cnpj, codigo_produto));
CREATE INDEX IF NOT EXISTS idx_mix_lista_rca ON mix_lista_mes (mes, filial, rca);
-- acerto: item da lista comprado DEPOIS do dia em que a lista foi capturada
DROP VIEW IF EXISTS cv_mix_acerto;
CREATE VIEW cv_mix_acerto AS
SELECT l.mes, l.fonte, l.filial, l.cnpj, l.codigo_cliente, l.rca, l.ordem, l.codigo_produto, l.fornecedor, l.n_vizinhos, l.universo, l.capturado_em,
       CASE WHEN cp.ultima > substr(l.capturado_em, 1, 10) THEN 1 ELSE 0 END AS comprou,
       CASE WHEN cp.ultima > substr(l.capturado_em, 1, 10) THEN cp.ultima END AS dia_compra,
       CASE WHEN cp.primeira IS NOT NULL AND cp.primeira < substr(l.capturado_em, 1, 10) THEN 1 ELSE 0 END AS ja_comprou_antes
FROM mix_lista_mes l
LEFT JOIN ceven_cliente_produto cp ON cp.filial = l.filial AND cp.cnpj = l.cnpj AND cp.codigo_produto = l.codigo_produto;
