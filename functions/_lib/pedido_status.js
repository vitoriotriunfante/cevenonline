// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/pedido_status.js
// O QUE É: LINHA DO TEMPO DO STATUS DE CADA PEDIDO (Vitorio, 26/10/2026: "os que estao como bloqueados ou liberados a gente precisa rechecar... isso precisa ficar
//   registrado com os timelines... se nao tem para tras comece a fazer a partir de hoje"). FATURADO = status final; BLOQUEADO/LIBERADO/AGUARDANDO = rechecar.
// GRAVA (D1):
//   pedido_status       1 linha por pedido: ultimo status, valor, corte, quando foi visto pela 1a vez e pela ultima, e se ja e final.
//   pedido_status_hist  1 linha por MUDANCA de status (num, status, visto_em): a linha do tempo. So grava quando muda (custo D1 = linhas gravadas).
// QUEM CHAMA: toda leitura do historico do cliente no CEVEN (tv-vendedor, chamado pelo coletor de lances). O historico traz os ultimos pedidos do cliente,
//   entao cada leitura atualiza tambem os pedidos antigos daquele cliente, sem chamada extra.
// =========================================================================
export const STATUS_FINAL = /FATURAD|CANCELAD|DEVOLVID/i;

// Identifica o RCA dono do pedido a partir do número (no Winthor: [RCA][6 digitos])
export function rcaDoPedido(numPedido, codigosConhecidos) {
  const n = String(numPedido || '').trim();
  if (!/^\d+$/.test(n)) return '';
  if (Array.isArray(codigosConhecidos) && codigosConhecidos.length) {
    for (const c of codigosConhecidos) {
      const s = String(c);
      if (n.length === s.length + 6 && n.startsWith(s)) return s;
    }
    for (const c of codigosConhecidos) {
      const s = String(c);
      const rem = n.length - s.length;
      if (rem >= 5 && rem <= 7 && n.startsWith(s)) return s;
    }
  }
  return n.length > 6 ? n.slice(0, -6) : '';
}

let tabelasGarantidas = false;
export async function garanteTabelasPedido(env) {
  if (tabelasGarantidas) return;
  try {
    await env.DB.batch([
      env.DB.prepare('CREATE TABLE IF NOT EXISTS pedido_status (num TEXT PRIMARY KEY, filial TEXT, rca TEXT, id_cliente TEXT, data_pedido TEXT, status TEXT, valor REAL, valor_winthor REAL, categoria_corte TEXT, itens_cortados INTEGER, final INTEGER DEFAULT 0, primeiro_em TEXT, atualizado_em TEXT, rechecado_em TEXT)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS pedido_status_hist (num TEXT NOT NULL, status TEXT NOT NULL, visto_em TEXT NOT NULL, PRIMARY KEY (num, visto_em))'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_pedido_status_final ON pedido_status (final, rechecado_em)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_pedido_status_final_cli ON pedido_status (final, data_pedido, filial, id_cliente)')
    ]);
    // 10/11/2026 (Vitorio: 'o que cortou, o que mais cortou, de quem cortou, quanto'): lista dos itens cortados [{c,d,q,v}]
    try { await env.DB.prepare('ALTER TABLE pedido_status ADD COLUMN itens_cortados_json TEXT').run(); } catch (e) { /* ja existe */ }
    tabelasGarantidas = true;
  } catch (e) {}
}

// visitas = historico.ultimas_visitas do CEVEN (cada uma com num_pedido, status_pedido, data_visita, total_clube, itens_cortados...)
// Itens cortados de 1 pedido do historico-vendedor (CEVEN). Valor de cada item: preco do item quando vier; senao o preco unitario do mesmo
// codigo no pedido (skus); sem preco = v null (nunca inventa). Usado na 1a leitura e na rechecagem ate faturar (28/12/2026: a rechecagem nao gravava o corte).
export function cortesDaVisita(v) {
  const n = v && Array.isArray(v.itens_cortados) ? v.itens_cortados.length : 0;
  if (!n) return { n: 0, json: null };
  const unit = new Map((Array.isArray(v.skus) ? v.skus : []).filter((x) => Number(x.quantidade) > 0 && Number(x.total) > 0).map((x) => [String(x.codigo), Number(x.total) / Number(x.quantidade)]));
  return { n, json: JSON.stringify(v.itens_cortados.map((x) => { const q = Number(x.qt_cortada) || 0, pu = Number(x.preco) > 0 ? Number(x.preco) : unit.get(String(x.codigo)); return { c: String(x.codigo || ''), d: String(x.descricao || ''), q, v: pu ? Math.round(q * pu * 100) / 100 : null }; })) };
}

export async function gravaStatusPedidos(env, filialKey, rca, idCliente, visitas) {
  if (!env || !env.DB || !Array.isArray(visitas)) return 0;
  const lim = new Date(Date.now() - 15 * 864e5).toISOString().slice(0, 10);   // so pedidos dos ultimos 15 dias
  const V = visitas.filter((v) => v && v.num_pedido && v.status_pedido && String(v.data_visita || '').slice(0, 10) >= lim);
  if (!V.length) return 0;
  await garanteTabelasPedido(env);
  const nums = V.map((v) => String(v.num_pedido));
  const { results } = await env.DB.prepare(`SELECT num, status FROM pedido_status WHERE num IN (${nums.map(() => '?').join(',')})`).bind(...nums).all();
  const antes = new Map((results || []).map((r) => [r.num, r.status]));
  const agora = new Date().toISOString(), st = [];
  for (const v of V) {
    const num = String(v.num_pedido), status = String(v.status_pedido).toUpperCase().trim(), ant = antes.get(num);
    const { n: cort, json: cortJson } = cortesDaVisita(v);
    // o vendedor lido manda quando o numero do pedido comeca com o codigo dele; sem isso "5500001020" virava RCA 5500, que nao existe (31/10/2026)
    // DATA DO PEDIDO (Vitorio, 11/11/2026: 'o que precisamos fazer para corrigir de vez?'): data_visita do historico e a data da VISITA/entrega e pode ser FUTURA.
    // Data futura nunca vira data do pedido: fica NULL ate o Winthor dizer (leitura do mes ou consulta pelo numero). Sem data o pedido nao pontua.
    const dv = String(v.data_visita || '').slice(0, 10), hojeBR = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10), dataPed = /^\d{4}-\d{2}-\d{2}$/.test(dv) && dv <= hojeBR ? dv : null;
    const donoRca = rca && num.startsWith(String(rca)) ? String(rca) : (rcaDoPedido(num) || String(rca));
    st.push(env.DB.prepare(`INSERT INTO pedido_status (num, filial, rca, id_cliente, data_pedido, status, valor, valor_winthor, categoria_corte, itens_cortados, final, primeiro_em, atualizado_em, rechecado_em, itens_cortados_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (num) DO UPDATE SET rca = excluded.rca, status = excluded.status, valor = excluded.valor, valor_winthor = excluded.valor_winthor,
      categoria_corte = excluded.categoria_corte, itens_cortados = excluded.itens_cortados, itens_cortados_json = COALESCE(excluded.itens_cortados_json, pedido_status.itens_cortados_json), final = excluded.final, rechecado_em = excluded.rechecado_em,
      atualizado_em = CASE WHEN pedido_status.status = excluded.status THEN pedido_status.atualizado_em ELSE excluded.atualizado_em END`)
      .bind(num, String(filialKey).replace(/1$/, '').toUpperCase(), donoRca, String(idCliente), dataPed, status, Number(v.total_clube) || null,
        Number(v.vl_faturado_winthor) || null, v.categoria_corte || null, cort, STATUS_FINAL.test(status) ? 1 : 0, agora, agora, agora, cortJson));
    if (ant !== status) st.push(env.DB.prepare('INSERT OR IGNORE INTO pedido_status_hist (num, status, visto_em) VALUES (?, ?, ?)').bind(num, status, agora));
  }
  // confirmado_em: so aqui, com o pedido vindo do CEVEN (rechecado_em tambem anda quando o pedido nao vem, para a fila nao travar) (31/10/2026)
  for (const v of V) st.push(env.DB.prepare('UPDATE pedido_status SET confirmado_em = ? WHERE num = ?').bind(agora, String(v.num_pedido)));
  await env.DB.batch(st);
  return st.length;
}
