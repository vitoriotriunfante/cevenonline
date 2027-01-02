// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/mix/lista_propria.js
// O QUE É: lista do +MIX do MÊS por cliente, calculada no D1 (base única), gravada UMA vez por cliente por mês (INSERT OR IGNORE).
// REGRA (Vitório, 17/12/2026; teste em docs/MIX_DIAGNOSTICO_E_PLANO_2027.md: acerta ~2x a lista do CEVEN com os mesmos vizinhos):
//   universo = clientes da carteira do MESMO vendedor num raio de 3 km (no mínimo os 8 mais próximos);
//   produtos que os vizinhos compraram nos últimos 90 dias, ordenados por quantos vizinhos compram;
//   tira o que o cliente comprou nos últimos 60 dias (regra da recompra: >60 dias volta a recomendar); SKU 12229 fora.
// FONTES (só D1): coordenadas e vendedor = ceven_api_rota (a "carteira" da Partner não tem GPS);
//   compras = ceven_cliente_produto (primeira/última compra cliente x produto, carga de 12 meses + diária).
// GRAVA: mix_lista_mes (fonte = 'D1'). Clientes que já têm lista no mês não são recalculados (custo D1 = linhas gravadas).
// =========================================================================
export const MIX_TOP = 20;

export async function garantirTabelas(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS mix_lista_mes (
    mes TEXT NOT NULL, fonte TEXT NOT NULL, filial TEXT NOT NULL, cnpj TEXT NOT NULL, codigo_cliente TEXT, rca TEXT,
    ordem INTEGER, codigo_produto TEXT NOT NULL, fornecedor TEXT, n_vizinhos INTEGER, universo INTEGER, vizinhos_json TEXT, capturado_em TEXT,
    PRIMARY KEY (mes, fonte, filial, cnpj, codigo_produto))`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_mix_lista_rca ON mix_lista_mes (mes, filial, rca)').run();
}

const rad = Math.PI / 180;
const dist = (a, b) => {
  const dl = (b.la - a.la) * rad, dn = (b.lo - a.lo) * rad;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a.la * rad) * Math.cos(b.la * rad) * Math.sin(dn / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const somaDias = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

export async function montarListaFilial(db, filial, hoje, { max = 100000 } = {}) {
  await garantirTabelas(db);
  const mes = hoje.slice(0, 7);
  const d90 = somaDias(hoje, -90), d60 = somaDias(hoje, -60), d35 = somaDias(hoje, -35);
  // clientes com coordenada: última posição/vendedor vista na rota dos últimos 35 dias
  const { results: geo } = await db.prepare(
    // SQLite: com MAX(dia), as colunas soltas vêm da linha mais recente (vendedor e posição atuais)
    `SELECT codigo_cliente c, MAX(dia) d, cnpj, latitude la, longitude lo, vendedor_id rca
     FROM ceven_api_rota WHERE filial = ? AND dia >= ? AND latitude IS NOT NULL AND latitude <> 0 AND cnpj IS NOT NULL AND cnpj <> ''
     GROUP BY codigo_cliente`).bind(filial, d35).all();
  const { results: ja } = await db.prepare("SELECT DISTINCT cnpj FROM mix_lista_mes WHERE mes = ? AND fonte = 'D1' AND filial = ?").bind(mes, filial).all();
  const feito = new Set((ja || []).map((x) => x.cnpj));
  // 02/01/2027: a lista do mes e congelada, mas o DONO do cliente acompanha a carteira (na virada do mes cliente troca de vendedor)
  const { results: dono } = await db.prepare("SELECT cnpj, MAX(rca) rca FROM mix_lista_mes WHERE mes = ? AND fonte = 'D1' AND filial = ? GROUP BY cnpj").bind(mes, filial).all();
  const donoHoje = new Map();
  for (const g of geo || []) { const cn = String(g.cnpj || '').replace(/\D/g, ''), a = donoHoje.get(cn); if (g.rca && (!a || g.d > a.d)) donoHoje.set(cn, { rca: String(g.rca), d: g.d }); }
  const trocou = (dono || []).filter((x) => donoHoje.has(x.cnpj) && donoHoje.get(x.cnpj).rca !== String(x.rca));
  for (let i = 0; i < trocou.length; i += 50) await db.batch(trocou.slice(i, i + 50).map((x) => db.prepare("UPDATE mix_lista_mes SET rca = ? WHERE mes = ? AND fonte = 'D1' AND filial = ? AND cnpj = ?").bind(donoHoje.get(x.cnpj).rca, mes, filial, x.cnpj)));
  const { results: cp } = await db.prepare(
    'SELECT cnpj, codigo_produto p, fornecedor f, ultima u FROM ceven_cliente_produto WHERE filial = ? AND ultima >= ?').bind(filial, d90).all();
  const compras = new Map(), forn = new Map();
  for (const x of cp || []) {
    if (x.p === '12229') continue;
    let m = compras.get(x.cnpj); if (!m) compras.set(x.cnpj, (m = new Map()));
    m.set(x.p, x.u); if (x.f && !forn.has(x.p)) forn.set(x.p, x.f);
  }
  const so = (s) => String(s || '').replace(/\D/g, '');
  const porR = new Map();
  for (const g of geo || []) {
    const cn = so(g.cnpj); if (cn.length !== 14 || !g.rca) continue;
    const o = { c: String(g.c), cn, la: Number(g.la), lo: Number(g.lo), r: String(g.rca) };
    if (!Number.isFinite(o.la) || !Number.isFinite(o.lo)) continue;
    (porR.get(o.r) || porR.set(o.r, []).get(o.r)).push(o);
  }
  const linhas = [];
  let clientes = 0, semCompraViz = 0;
  for (const lista of porR.values()) {
    for (const me of lista) {
      if (feito.has(me.cn) || clientes >= max) continue;
      const viz = lista.filter((x) => x.cn !== me.cn).map((x) => ({ ...x, d: dist(me, x) }));
      let u = viz.filter((x) => x.d <= 3);
      if (u.length < 8) u = viz.sort((a, b) => a.d - b.d).slice(0, 8);
      const cnt = new Map();
      for (const v of u) for (const p of (compras.get(v.cn) || new Map()).keys()) { const a = cnt.get(p) || []; a.push(v.cn); cnt.set(p, a); }
      const meu = compras.get(me.cn) || new Map();
      const ord = [...cnt].filter(([p]) => { const ult = meu.get(p); return !ult || ult < d60; })
        .sort((a, b) => b[1].length - a[1].length).slice(0, MIX_TOP);
      if (!ord.length) { semCompraViz++; continue; }
      clientes++;
      ord.forEach(([p, vs], i) => linhas.push([mes, 'D1', filial, me.cn, me.c, me.r, i + 1, p, forn.get(p) || null, vs.length, u.length, JSON.stringify(vs.slice(0, 5)), new Date().toISOString()]));
    }
  }
  const st = [], cols = 13, porCmd = Math.floor(100 / cols);
  for (let i = 0; i < linhas.length; i += porCmd) {
    const parte = linhas.slice(i, i + porCmd);
    st.push(db.prepare(`INSERT OR IGNORE INTO mix_lista_mes (mes, fonte, filial, cnpj, codigo_cliente, rca, ordem, codigo_produto, fornecedor, n_vizinhos, universo, vizinhos_json, capturado_em) VALUES ${parte.map(() => '(' + Array(cols).fill('?').join(',') + ')').join(',')}`).bind(...parte.flat()));
  }
  for (let i = 0; i < st.length; i += 80) await db.batch(st.slice(i, i + 80));
  return { bloco: 'mix_lista', filial, mes, clientes_com_geo: (geo || []).length, ja_tinham: feito.size, trocaram_vendedor: trocou.length, clientes_novos: clientes, sem_dado: semCompraViz, linhas: linhas.length, compras_lidas: (cp || []).length };
}
