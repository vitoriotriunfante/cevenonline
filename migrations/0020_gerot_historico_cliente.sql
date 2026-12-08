-- 08/12/2026: histórico de 12 meses do GEROT (backfill dez/2025..out/2026) para o cérebro preditivo.
-- Busca "histórico de um cliente ao longo dos meses" sem varrer a tabela. Já aplicado no D1 remoto.
CREATE INDEX IF NOT EXISTS idx_gerot_clif_cli_mes ON gerot_cliente_forn_mes (filial, cliente, mes);
