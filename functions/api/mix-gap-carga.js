// =========================================================================
// FICHA DO ARQUIVO: functions/api/mix-gap-carga.js   (POST /api/mix-gap-carga, header X-Evo-Key)
// O QUE É: recebe lotes de oportunidades_mix_gap gerados pelo GitHub Actions (analises/gerar_dados_mix.js)
//          e guarda no D1 a recomendacao VIGENTE de cada cliente (uma linha por vendedor x cliente x industria). Nao chama o CEVEN.
// 02/01/2027 (Vitorio: "o mais MIX e um projeto super importante... nao podemos desligar... podemos talvez reestruturar... vai entrar nas
//   recomendacoes do MONITOR.IA"): antes gravava a foto inteira todo dia (~25 mil linhas; 83% a 87% iguais as da vespera) e guardava 7 copias.
//   Agora so grava a recomendacao que MUDOU. data_snapshot = desde quando a recomendacao esta assim. O historico dia a dia continua
//   completo em analises/mix_gap_hist.db (Drive) e a lista congelada do mes em mix_lista_mes.
// =========================================================================
import { chaveEvoValida } from '../_lib/chave_evo.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export async function onRequestPost({ request, env }) {
  if (!(await chaveEvoValida(request, env))) return J({ erro: 'nao autorizado' }, 401);
  if (!env || !env.DB) return J({ erro: 'sem D1' }, 500);
  // liga/desliga: config_flags 'mix_gap_gravar' = 'on' (ligada; nao desligar sem o Vitorio)
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return J({ erro: 'corpo invalido' }, 400);
  // 17/12/2026 (+MIX 2027): a lista do CEVEN tambem vai para mix_lista_mes (fonte 'CEVEN'), 1 vez por cliente no mes, ao lado da lista propria (fonte 'D1').
  //   Obs.: aqui chegam so as 5 industrias de maior impacto x ate 8 produtos (o que o gerador manda), nao a lista inteira do app.
  let naLista = 0;
  if (Array.isArray(body.linhas) && body.linhas.length) {
    try {
      const { garantirTabelas } = await import('../_lib/mix/lista_propria.js');
      await garantirTabelas(env.DB);
      const agora = new Date().toISOString(), st = [];
      for (const r of body.linhas) {
        const mes = String(r.data_snapshot || '').slice(0, 7); if (!/^\d{4}-\d{2}$/.test(mes) || !r.target_cnpj) continue;
        let ps = []; try { ps = JSON.parse(r.produtos_top_json || '[]'); } catch (e) { ps = []; }
        ps.forEach((p, i) => { if (!p || !p.codprod) return; naLista++;
          // lista congelada: so entra cliente sem lista no mes (ou a lista que esta chegando agora, mesmo capturado_em)
          st.push(env.DB.prepare("INSERT OR IGNORE INTO mix_lista_mes (mes, fonte, filial, cnpj, codigo_cliente, rca, ordem, codigo_produto, fornecedor, n_vizinhos, universo, vizinhos_json, capturado_em) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM mix_lista_mes x WHERE x.mes = ?1 AND x.fonte = ?2 AND x.filial = ?3 AND x.cnpj = ?4 AND x.capturado_em <> ?13)")
            .bind(mes, 'CEVEN', String(r.filial_id || ''), String(r.target_cnpj), r.id_cliente ? String(r.id_cliente) : null, String(r.rca_codigo || ''), i + 1, String(p.codprod), String(r.industria || '').slice(0, 120), Number(p.n_clientes) || 0, Number(r.total_universo) || 0, null, agora)); });
      }
      for (let i = 0; i < st.length; i += 80) await env.DB.batch(st.slice(i, i + 80));
    } catch (e) { /* a lista do mes nao pode derrubar a carga */ }
  }
  const fl = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'mix_gap_gravar'").first().catch(() => null);
  if (!fl || String(fl.valor) !== 'on') return J({ ok: true, em_espera: true, gravados: 0, lista_mes: naLista });

  let limpo = 0;
  if (typeof body.limpar_antes_de === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.limpar_antes_de)) {
    // sai a recomendacao parada ha 45 dias (cliente que deixou a carteira) e a copia antiga de quem ja tem uma mais nova
    for (const [sql, ...b] of [
      ["DELETE FROM oportunidades_mix_gap WHERE data_snapshot < date(?, '-45 days')", body.limpar_antes_de],
      ['DELETE FROM oportunidades_mix_gap WHERE id IN (SELECT a.id FROM oportunidades_mix_gap a WHERE EXISTS (SELECT 1 FROM oportunidades_mix_gap n WHERE n.target_cnpj = a.target_cnpj AND n.data_snapshot > a.data_snapshot AND n.rca_codigo = a.rca_codigo AND n.filial_id = a.filial_id AND n.industria = a.industria) LIMIT 40000)']
    ]) { const r = await env.DB.prepare(sql).bind(...b).run(); limpo += (r && r.meta && r.meta.changes) || 0; }
  }

  let gravados = 0, iguais = 0, sairam = 0;
  if (Array.isArray(body.linhas) && body.linhas.length > 0) {
    const agora = new Date().toISOString();
    const novas = new Map();
    for (const x of body.linhas.slice(0, 150)) {
      if (!x || !x.data_snapshot || x.rca_codigo == null || !x.filial_id || !x.target_cnpj || !x.industria) continue;
      const o = {
        data_snapshot: String(x.data_snapshot).slice(0, 10), rca_codigo: String(x.rca_codigo), filial_id: String(x.filial_id).slice(0, 10),
        target_cnpj: String(x.target_cnpj).slice(0, 20), id_cliente: String(x.id_cliente || ''), razao_social: String(x.razao_social || '').slice(0, 120),
        total_universo: Math.round(num(x.total_universo)), impacto_total_estimado: num(x.impacto_total_estimado), industria: String(x.industria).slice(0, 100),
        n_vizinhos_compram: Math.round(num(x.n_vizinhos_compram)), penetracao_pct: num(x.penetracao_pct), impacto_industria: num(x.impacto_industria),
        produtos_top_json: String(x.produtos_top_json || '[]'), vizinhos_compram_json: String(x.vizinhos_compram_json || '[]')
      };
      novas.set([o.filial_id, o.rca_codigo, o.target_cnpj, o.industria].join('|'), o);
    }
    const DADO = ['id_cliente', 'razao_social', 'total_universo', 'impacto_total_estimado', 'n_vizinhos_compram', 'penetracao_pct', 'impacto_industria', 'produtos_top_json', 'vizinhos_compram_json'];
    const clientes = new Set([...novas.values()].map((o) => [o.filial_id, o.rca_codigo, o.target_cnpj].join('|')));
    const { results: tem } = await env.DB.prepare('SELECT * FROM oportunidades_mix_gap WHERE target_cnpj IN (SELECT value FROM json_each(?)) ORDER BY data_snapshot DESC, id DESC')
      .bind(JSON.stringify([...new Set([...novas.values()].map((o) => o.target_cnpj))])).all();
    const vigente = new Map(), st = [], sai = (id) => st.push(env.DB.prepare('DELETE FROM oportunidades_mix_gap WHERE id = ?').bind(id));
    for (const t of tem || []) {
      const cli = [t.filial_id, t.rca_codigo, t.target_cnpj].join('|'), k = cli + '|' + t.industria;
      if (!clientes.has(cli)) continue;
      if (vigente.has(k)) { sai(t.id); continue; }   // copia antiga da mesma recomendacao
      if (!novas.has(k)) { if (body.clientes_inteiros) { sai(t.id); sairam++; } continue; }   // industria que deixou de ser oportunidade para este cliente
      vigente.set(k, t);
    }
    for (const [k, o] of novas) {
      const t = vigente.get(k);
      if (t && DADO.every((c) => (typeof o[c] === 'number' ? Number(t[c]) === o[c] : String(t[c] ?? '') === o[c]))) { iguais++; continue; }
      gravados++;
      if (t) st.push(env.DB.prepare(`UPDATE oportunidades_mix_gap SET data_snapshot = ?, ${DADO.map((c) => c + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(o.data_snapshot, ...DADO.map((c) => o[c]), agora, t.id));
      else { const cols = ['data_snapshot', 'rca_codigo', 'filial_id', 'target_cnpj', 'industria', ...DADO];
        st.push(env.DB.prepare(`INSERT INTO oportunidades_mix_gap (${cols.join(', ')}, updated_at) VALUES (${cols.map(() => '?').join(',')},?)`).bind(...cols.map((c) => o[c]), agora)); }
    }
    for (let i = 0; i < st.length; i += 80) await env.DB.batch(st.slice(i, i + 80));
  }

  return J({ ok: true, gravados, iguais, sairam, limpo });
}
