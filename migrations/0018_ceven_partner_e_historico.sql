-- =========================================================================
-- MIGRATION 0018: CEVEN PARTNER API (9 BLOCOS) + SÉRIES TEMPORAIS + FINOPS D1
-- 100% aditiva (CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS).
-- ZERO DROP TABLE ou comando destrutivo.
-- =========================================================================

-- 1. CONTROLE DE CURSOR E DIMENSÕES CANÔNICAS
CREATE TABLE IF NOT EXISTS ceven_api_cursor (
  bloco TEXT NOT NULL,
  filial TEXT NOT NULL,
  ultimo_sync_em TEXT,
  cursor_desde TEXT,
  status TEXT,
  linhas INTEGER DEFAULT 0,
  duracao_ms INTEGER,
  erro TEXT,
  PRIMARY KEY (bloco, filial)
);

CREATE TABLE IF NOT EXISTS dim_fornecedor_canonico (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo_gerot TEXT,
  nome_canonico TEXT NOT NULL UNIQUE,
  eh_marca_propria INTEGER DEFAULT 0,
  ativo INTEGER DEFAULT 1,
  atualizado_em TEXT
);

CREATE TABLE IF NOT EXISTS dim_fornecedor_alias (
  alias_norm TEXT PRIMARY KEY,
  fornecedor_id INTEGER NOT NULL,
  fonte TEXT,
  atualizado_em TEXT
);

-- 2. TABELAS CEVEN PARTNER API (9 BLOCOS — DELTA-BY-HASH)
CREATE TABLE IF NOT EXISTS ceven_api_equipe (
  filial TEXT NOT NULL,
  vendedor_id TEXT NOT NULL,
  vendedor_nome TEXT,
  supervisor_id TEXT,
  supervisor_nome TEXT,
  gerente TEXT,
  canal TEXT,
  ativo INTEGER DEFAULT 1,
  meta_faturamento_mes REAL,
  meta_positivacao_mes REAL,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (filial, vendedor_id)
);

CREATE TABLE IF NOT EXISTS ceven_api_rota (
  dia TEXT NOT NULL,
  filial TEXT NOT NULL,
  vendedor_id TEXT NOT NULL,
  codigo_cliente TEXT NOT NULL,
  ordem INTEGER,
  cnpj TEXT,
  fantasia TEXT,
  latitude REAL,
  longitude REAL,
  data_ultima_compra TEXT,
  prospect INTEGER DEFAULT 0,
  tags_json TEXT,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (dia, filial, vendedor_id, codigo_cliente)
);

CREATE TABLE IF NOT EXISTS ceven_api_visitas (
  dia TEXT NOT NULL,
  filial TEXT NOT NULL,
  vendedor_id TEXT NOT NULL,
  codigo_cliente TEXT NOT NULL,
  na_rota INTEGER,
  status INTEGER,
  checkin_horario TEXT,
  checkout_horario TEXT,
  checkin_lat REAL,
  checkin_lng REAL,
  checkout_lat REAL,
  checkout_lng REAL,
  distancia_metros REAL,
  motivo_nao_venda TEXT,
  observacao_nao_venda TEXT,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (dia, filial, vendedor_id, codigo_cliente)
);

CREATE TABLE IF NOT EXISTS ceven_api_pedidos (
  filial TEXT NOT NULL,
  numero TEXT NOT NULL,
  dia TEXT NOT NULL,
  vendedor_id TEXT,
  codigo_cliente TEXT,
  cnpj TEXT,
  data TEXT,
  valor_digitado REAL,
  valor_faturado REAL,
  status TEXT,
  motivo_bloqueio TEXT,
  qtd_itens INTEGER DEFAULT 0,
  skus_distintos INTEGER DEFAULT 0,
  valor_mp REAL DEFAULT 0,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (filial, numero)
);

CREATE TABLE IF NOT EXISTS ceven_api_pedidos_itens (
  filial TEXT NOT NULL,
  numero TEXT NOT NULL,
  dia TEXT NOT NULL,
  codigo_produto TEXT NOT NULL,
  descricao TEXT,
  fornecedor TEXT,
  marca_propria INTEGER DEFAULT 0,
  qt_pedida REAL,
  qt_faturada REAL,
  qt_cortada REAL,
  valor REAL,
  motivo_corte TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (filial, numero, codigo_produto)
);

CREATE TABLE IF NOT EXISTS ceven_api_resumo_mes (
  mes TEXT NOT NULL,
  filial TEXT NOT NULL,
  vendedor_id TEXT NOT NULL,
  dia_json TEXT,
  mes_json TEXT,
  mix_mes INTEGER,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (mes, filial, vendedor_id)
);

CREATE TABLE IF NOT EXISTS ceven_api_devolucoes (
  filial TEXT NOT NULL,
  numero_nota TEXT NOT NULL,
  dia TEXT NOT NULL,
  vendedor_id TEXT,
  codigo_cliente TEXT,
  cnpj TEXT,
  pedido_origem TEXT,
  valor_total REAL,
  motivo_principal TEXT,
  nao_pediu INTEGER DEFAULT 0,
  qtd_itens INTEGER DEFAULT 0,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (filial, numero_nota)
);

CREATE TABLE IF NOT EXISTS ceven_api_devolucoes_itens (
  filial TEXT NOT NULL,
  numero_nota TEXT NOT NULL,
  dia TEXT NOT NULL,
  codigo_produto TEXT NOT NULL,
  descricao TEXT,
  fornecedor TEXT,
  quantidade REAL,
  valor REAL,
  motivo TEXT,
  nao_pediu INTEGER DEFAULT 0,
  sincronizado_em TEXT,
  PRIMARY KEY (filial, numero_nota, codigo_produto)
);

CREATE TABLE IF NOT EXISTS ceven_api_supervisores_compromisso (
  dia TEXT NOT NULL,
  filial TEXT NOT NULL,
  supervisor_id TEXT NOT NULL,
  supervisor_nome TEXT,
  fez INTEGER DEFAULT 0,
  horario TEXT,
  texto TEXT,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (dia, filial, supervisor_id)
);

CREATE TABLE IF NOT EXISTS ceven_api_supervisores_ret (
  dia TEXT NOT NULL,
  filial TEXT NOT NULL,
  supervisor_id TEXT NOT NULL,
  supervisor_nome TEXT,
  codigo_cliente TEXT NOT NULL,
  cliente_nome TEXT,
  checkin TEXT,
  checkout TEXT,
  status TEXT,
  obs TEXT,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (dia, filial, supervisor_id, codigo_cliente)
);

CREATE TABLE IF NOT EXISTS ceven_api_historico_compras (
  filial TEXT NOT NULL,
  dia TEXT NOT NULL,
  numero_pedido TEXT NOT NULL,
  codigo_produto TEXT NOT NULL,
  vendedor_id TEXT,
  codigo_cliente TEXT,
  cnpj TEXT,
  fornecedor TEXT,
  quantidade REAL,
  valor REAL,
  numero_nota TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (filial, dia, numero_pedido, codigo_produto)
);

CREATE TABLE IF NOT EXISTS ceven_api_hist_cliente_forn_mes (
  mes TEXT NOT NULL,
  filial TEXT NOT NULL,
  cnpj TEXT NOT NULL,
  fornecedor TEXT NOT NULL,
  vendedor_id TEXT,
  codigo_cliente TEXT,
  qtd_pedidos INTEGER DEFAULT 0,
  qtd_skus INTEGER DEFAULT 0,
  quantidade REAL DEFAULT 0,
  valor REAL DEFAULT 0,
  ultima_compra TEXT,
  atualizado_em TEXT,
  PRIMARY KEY (mes, filial, cnpj, fornecedor)
);

CREATE TABLE IF NOT EXISTS ceven_api_carteira (
  filial TEXT NOT NULL,
  codigo_cliente TEXT NOT NULL,
  cnpj TEXT,
  razao_social TEXT,
  fantasia TEXT,
  vendedor_id TEXT,
  cidade TEXT,
  uf TEXT,
  latitude REAL,
  longitude REAL,
  segmento TEXT,
  ativo INTEGER DEFAULT 1,
  data_ultima_compra TEXT,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (filial, codigo_cliente)
);

CREATE TABLE IF NOT EXISTS ceven_api_prospects (
  filial TEXT NOT NULL,
  prospect_id TEXT NOT NULL,
  cnpj TEXT,
  nome TEXT,
  vendedor_id TEXT,
  status TEXT,
  criado_em TEXT,
  dados_json TEXT,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (filial, prospect_id)
);

CREATE TABLE IF NOT EXISTS ceven_api_linkup (
  filial TEXT NOT NULL,
  solicitacao_id TEXT NOT NULL,
  cnpj TEXT,
  vendedor_id TEXT,
  status TEXT,
  criado_em TEXT,
  dados_json TEXT,
  hash TEXT,
  sincronizado_em TEXT,
  PRIMARY KEY (filial, solicitacao_id)
);

-- 3. SÉRIES TEMPORAIS & AUDITORIA 3-WAY
CREATE TABLE IF NOT EXISTS hist_intraday_snapshot (
  dia TEXT NOT NULL,
  hora_brt TEXT NOT NULL,
  nivel TEXT NOT NULL,
  chave TEXT NOT NULL,
  colocado_canonico REAL,
  colocado_clube REAL,
  colocado_partner_extra REAL,
  pedidos_qtd INTEGER,
  fat_mtd REAL,
  cart_mtd REAL,
  meta_mes REAL,
  pos_mes INTEGER,
  meta_pos INTEGER,
  ritmo_pct REAL,
  visitas_prog INTEGER,
  visitas_feitas INTEGER,
  eficacia_pct REAL,
  fonte_intraday TEXT,
  criado_em TEXT,
  PRIMARY KEY (dia, hora_brt, nivel, chave)
);

CREATE TABLE IF NOT EXISTS hist_fechamento_dia (
  dia TEXT NOT NULL,
  nivel TEXT NOT NULL,
  chave TEXT NOT NULL,
  colocado_canonico REAL,
  colocado_clube REAL,
  colocado_partner_extra REAL,
  pedidos_qtd INTEGER,
  fat_dia REAL,
  fat_mtd REAL,
  cart_mtd REAL,
  meta_mes REAL,
  pos_mes INTEGER,
  meta_pos INTEGER,
  visitas_prog INTEGER,
  visitas_feitas INTEGER,
  checkins INTEGER,
  devolucao_dia REAL,
  congelado_em TEXT,
  revisado_d1_em TEXT,
  PRIMARY KEY (dia, nivel, chave)
);

CREATE TABLE IF NOT EXISTS hist_fechamento_mes (
  mes TEXT NOT NULL,
  nivel TEXT NOT NULL,
  chave TEXT NOT NULL,
  fat_liq REAL,
  fat_bruto REAL,
  devolucao REAL,
  meta REAL,
  carteira REAL,
  captacao REAL,
  margem REAL,
  positivados INTEGER,
  meta_pos INTEGER,
  dias_uteis INTEGER,
  fechado_em TEXT,
  PRIMARY KEY (mes, nivel, chave)
);

CREATE TABLE IF NOT EXISTS auditoria_conciliacao_dia (
  dia TEXT NOT NULL,
  hora_brt TEXT NOT NULL,
  filial TEXT NOT NULL,
  status TEXT NOT NULL,
  regras_ok INTEGER DEFAULT 0,
  regras_alerta INTEGER DEFAULT 0,
  regras_critico INTEGER DEFAULT 0,
  fila_winthor_2h_qtd INTEGER DEFAULT 0,
  fila_winthor_2h_vlr REAL DEFAULT 0,
  detalhes_json TEXT,
  criado_em TEXT,
  PRIMARY KEY (dia, hora_brt, filial)
);

-- 4. ÍNDICES FINOPS CRÍTICOS (CORTE >100M READS/DIA)
CREATE INDEX IF NOT EXISTS idx_gerot_pedido_ped_fil_nf ON gerot_pedido (pedido, filial, nf);
CREATE INDEX IF NOT EXISTS idx_gerot_carteira_ped_fil_sit ON gerot_carteira (pedido, filial, situacao);
CREATE INDEX IF NOT EXISTS idx_gerot_cli_mes_regra4 ON gerot_cliente_mes (mes, filial, rca_int, cnpj, cliente, fat_liq, carteira);
CREATE INDEX IF NOT EXISTS idx_clube_pedido_fil_winthor ON clube_pedido (filial, pedido_winthor);
CREATE INDEX IF NOT EXISTS idx_clube_pedido_dia_sinc ON clube_pedido (dia, filial, sincronizado, excluido);
CREATE INDEX IF NOT EXISTS idx_clube_venda_fil_rca_dia ON clube_venda_dia (dia, filial, rca);
CREATE INDEX IF NOT EXISTS idx_ceven_ped_dia_fil ON ceven_api_pedidos (dia, filial, vendedor_id, status);
CREATE INDEX IF NOT EXISTS idx_ceven_ped_itens_forn ON ceven_api_pedidos_itens (dia, filial, fornecedor);
CREATE INDEX IF NOT EXISTS idx_ceven_vis_dia_fil ON ceven_api_visitas (dia, filial, vendedor_id);
CREATE INDEX IF NOT EXISTS idx_ceven_dev_dia_fil ON ceven_api_devolucoes (dia, filial, vendedor_id);
CREATE INDEX IF NOT EXISTS idx_ceven_hist_agg_cnpj ON ceven_api_hist_cliente_forn_mes (filial, cnpj, mes);
CREATE INDEX IF NOT EXISTS idx_ceven_hist_90d_dia ON ceven_api_historico_compras (dia, filial, cnpj);
CREATE INDEX IF NOT EXISTS idx_hist_snap_dia_nivel ON hist_intraday_snapshot (dia, nivel, hora_brt);
