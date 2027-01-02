// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/fatos/fato_visita.js   (camada 1 do MONITOR.IA "cerebro", Vitorio 01/12/2026: "se nao comecar a medir nao vamos chegar nunca")
// O QUE E: fotografa todo dia UMA LINHA POR (dia, filial, vendedor, cliente) com tudo o que aconteceu na rota, antes que as fontes girem
//   (CEVEN Partner guarda so 2 dias de rota/visitas; Clube tem check-in desde 12/11). Dicionario: docs/MONITORIA_DICIONARIO_VARIAVEIS.md
// FONTES (so leitura): ceven_api_rota (planejada), cv_checkin (check-in/out), ceven_api_visitas (GPS/status/motivo CEVEN), cv_justificativa,
//   cv_pedido (pedido do dia no Clube), ceven_api_pedidos (status/valor CEVEN), monitoria_envios (alerta recebido pelo supervisor no dia),
//   tv_lances (lances da Liga no dia), arvore_supervisores (supervisor do admin).
// CUSTO: 1 INSERT ... SELECT por dia (~5-6 mil linhas). Idempotente; 02/01/2027: regrava so a linha que mudou (eram 3 regravacoes inteiras por dia).
// =========================================================================
import { conflitoSoMudou } from '../grava_delta.js';

const DDL = `CREATE TABLE IF NOT EXISTS fato_visita (
  dia TEXT NOT NULL, filial TEXT NOT NULL, rca TEXT NOT NULL, cliente TEXT NOT NULL,
  sup_id TEXT, sup_nome TEXT, dow INTEGER,
  planejada INTEGER, ordem_rota INTEGER, data_ultima_compra TEXT, dias_sem_compra INTEGER,
  visitou INTEGER, checkin TEXT, checkout TEXT, dur_min REAL, n_checkins INTEGER,
  ceven_status TEXT, ceven_na_rota INTEGER, ceven_checkin_lat REAL, ceven_checkin_lng REAL, ceven_motivo TEXT,
  justificou INTEGER, motivo TEXT, just_hora TEXT, just_sem_visita INTEGER,
  pedido_clube INTEGER, valor_clube REAL, pedido_ceven INTEGER, valor_ceven REAL, status_ceven TEXT, skus INTEGER,
  converteu INTEGER, alertas_sup_dia INTEGER, lances_dia INTEGER, pontos_dia REAL,
  gravado_em TEXT, PRIMARY KEY (dia, filial, rca, cliente))`;

const COLS = ['dia', 'filial', 'rca', 'cliente', 'sup_id', 'sup_nome', 'dow', 'planejada', 'ordem_rota', 'data_ultima_compra', 'dias_sem_compra', 'visitou', 'checkin', 'checkout', 'dur_min', 'n_checkins', 'ceven_status', 'ceven_na_rota', 'ceven_checkin_lat', 'ceven_checkin_lng', 'ceven_motivo', 'justificou', 'motivo', 'just_hora', 'just_sem_visita', 'pedido_clube', 'valor_clube', 'pedido_ceven', 'valor_ceven', 'status_ceven', 'skus', 'converteu', 'alertas_sup_dia', 'lances_dia', 'pontos_dia', 'gravado_em'];

export async function gravaFatoVisita(env, dia) {
  const db = env.DB, t0 = Date.now();
  await db.prepare(DDL).run();
  const sql = `INSERT INTO fato_visita (${COLS.join(', ')})
  WITH
  rota AS (SELECT filial, CAST(vendedor_id AS TEXT) rca, CAST(codigo_cliente AS TEXT) cliente, MIN(ordem) ordem, MAX(data_ultima_compra) ult FROM ceven_api_rota WHERE dia = ?1 GROUP BY 1, 2, 3),
  chk AS (SELECT filial, CAST(rca AS TEXT) rca, CAST(cliente AS TEXT) cliente, MIN(CASE WHEN tipo = 'CHECKIN' THEN data_hora END) ci, MAX(CASE WHEN tipo = 'CHECKOUT' THEN data_hora END) co, SUM(tipo = 'CHECKIN') n FROM cv_checkin WHERE dia = ?1 GROUP BY 1, 2, 3),
  cvis AS (SELECT filial, CAST(vendedor_id AS TEXT) rca, CAST(codigo_cliente AS TEXT) cliente, MAX(status) st, MAX(na_rota) nr, MAX(checkin_lat) la, MAX(checkin_lng) lo, MAX(motivo_nao_venda) mo FROM ceven_api_visitas WHERE dia = ?1 GROUP BY 1, 2, 3),
  jus AS (SELECT filial, CAST(rca AS TEXT) rca, CAST(cliente AS TEXT) cliente, MAX(motivo) motivo, MIN(data_hora) h FROM cv_justificativa WHERE dia = ?1 GROUP BY 1, 2, 3),
  pcl AS (SELECT filial, CAST(rca AS TEXT) rca, CAST(cliente AS TEXT) cliente, COUNT(*) n, SUM(total) v FROM cv_pedido WHERE dia = ?1 GROUP BY 1, 2, 3),
  pcv AS (SELECT filial, CAST(vendedor_id AS TEXT) rca, CAST(codigo_cliente AS TEXT) cliente, COUNT(*) n, SUM(valor_digitado) v, MAX(status) st, SUM(skus_distintos) sk FROM ceven_api_pedidos WHERE dia = ?1 AND status <> 'CANCELADO' GROUP BY 1, 2, 3),
  chaves AS (SELECT * FROM (SELECT filial, rca, cliente FROM rota UNION SELECT filial, rca, cliente FROM chk UNION SELECT filial, rca, cliente FROM jus UNION SELECT filial, rca, cliente FROM pcl UNION SELECT filial, rca, cliente FROM pcv) WHERE filial IS NOT NULL AND rca IS NOT NULL AND cliente IS NOT NULL),
  alr AS (SELECT filial, CAST(rca AS TEXT) rca, COUNT(*) n FROM monitoria_envios WHERE data = ?1 AND status = 'ENVIADO' AND rca IS NOT NULL GROUP BY 1, 2),
  lan AS (SELECT filial, CAST(rca AS TEXT) rca, COUNT(*) n, NULL p FROM tv_lances WHERE dia = ?1 GROUP BY 1, 2)
  SELECT ?1, k.filial, k.rca, k.cliente, a.sup_id, a.sup_nome, CAST(strftime('%w', ?1) AS INTEGER),
    CASE WHEN r.cliente IS NOT NULL THEN 1 ELSE 0 END, r.ordem, r.ult, CASE WHEN r.ult IS NOT NULL THEN CAST(julianday(?1) - julianday(substr(r.ult, 1, 10)) AS INTEGER) END,
    CASE WHEN c.ci IS NOT NULL THEN 1 ELSE 0 END, c.ci, c.co, CASE WHEN c.ci IS NOT NULL AND c.co IS NOT NULL THEN ROUND((julianday(c.co) - julianday(c.ci)) * 1440, 1) END, COALESCE(c.n, 0),
    v.st, v.nr, v.la, v.lo, v.mo,
    CASE WHEN j.cliente IS NOT NULL THEN 1 ELSE 0 END, j.motivo, j.h, CASE WHEN j.cliente IS NOT NULL AND c.ci IS NULL THEN 1 ELSE 0 END,
    COALESCE(p1.n, 0), COALESCE(p1.v, 0), COALESCE(p2.n, 0), COALESCE(p2.v, 0), p2.st, p2.sk,
    CASE WHEN COALESCE(p1.n, 0) + COALESCE(p2.n, 0) > 0 THEN 1 ELSE 0 END, COALESCE(al.n, 0), COALESCE(ln.n, 0), COALESCE(ln.p, 0),
    ?2
  FROM chaves k
  LEFT JOIN rota r ON r.filial = k.filial AND r.rca = k.rca AND r.cliente = k.cliente
  LEFT JOIN chk c ON c.filial = k.filial AND c.rca = k.rca AND c.cliente = k.cliente
  LEFT JOIN cvis v ON v.filial = k.filial AND v.rca = k.rca AND v.cliente = k.cliente
  LEFT JOIN jus j ON j.filial = k.filial AND j.rca = k.rca AND j.cliente = k.cliente
  LEFT JOIN pcl p1 ON p1.filial = k.filial AND p1.rca = k.rca AND p1.cliente = k.cliente
  LEFT JOIN pcv p2 ON p2.filial = k.filial AND p2.rca = k.rca AND p2.cliente = k.cliente
  LEFT JOIN arvore_supervisores a ON a.filial = k.filial AND CAST(a.rca AS INTEGER) = CAST(k.rca AS INTEGER)
  LEFT JOIN alr al ON al.filial = k.filial AND al.rca = k.rca
  LEFT JOIN lan ln ON ln.filial = k.filial AND ln.rca = k.rca
  WHERE true
  ${conflitoSoMudou('fato_visita', ['dia', 'filial', 'rca', 'cliente'], COLS, ['gravado_em'])}`;
  const r = await db.prepare(sql).bind(dia, new Date().toISOString()).run();
  const c = await db.prepare('SELECT COUNT(*) n, SUM(planejada) plan, SUM(visitou) vis, SUM(converteu) conv, SUM(justificou) jus FROM fato_visita WHERE dia = ?').bind(dia).first();
  return { dia, gravadas: r.meta && r.meta.changes, ...c, ms: Date.now() - t0 };
}
