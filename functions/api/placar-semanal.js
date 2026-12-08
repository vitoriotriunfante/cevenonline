// =========================================================================
// FICHA DO ARQUIVO: functions/api/placar-semanal.js   (GET /api/placar-semanal[?semana=AAAA-MM-DD (segunda)][&filial=TPH])
// O QUE E: placar semanal de COBERTURA (visitou / planejada) e CONVERSAO (visita que virou pedido / visitou) por filial e por supervisor,
//   semana atual x semana anterior. Peca 4 do plano 30/11-18/12 (meta: conversao 35% -> 50%). Pedido no plano de 29/11, feito em 08/12.
// FONTE: fato_visita (D1; Clube + CEVEN, fotografado toda noite e intraday). So varejo: AS fica fora (regra de rota/eficacia).
//   Sabado, domingo e feriado nao entram (Vitorio, 08/12: "domingo, sabados e feriados nao tem jogo").
// =========================================================================
import R from '../../public/regras.js';
import { ehFeriado } from '../_lib/feriados.js';
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
const seg = (iso) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const mais = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

async function canalAS(db) {
  const S = new Set();
  try { const g = JSON.parse((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()).conteudo_json);
    for (const [f, L] of Object.entries(g.filiais || {})) for (const v of L || []) if (!R.ehVarejo(String(v.canal || '').toUpperCase())) S.add(f.split('_')[0].toUpperCase() + '|' + String(Number(v.rca) || v.rca)); } catch (e) {}
  return S;
}

export async function onRequestGet({ request, env }) {
  const db = env.DB, u = new URL(request.url);
  const s1 = seg(/^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('semana') || '') ? u.searchParams.get('semana') : R.hojeSP()), s0 = mais(s1, -7);
  const fil = (u.searchParams.get('filial') || '').toUpperCase();
  const { results } = await db.prepare(`SELECT dia, filial, rca, COALESCE(sup_nome, '') sup, SUM(planejada = 1) plan, SUM(planejada = 1 AND visitou = 1) vis_plan, SUM(visitou = 1) vis, SUM(visitou = 1 AND converteu = 1) conv
      FROM fato_visita WHERE dia >= ? AND dia <= ? AND CAST(strftime('%w', dia) AS INTEGER) BETWEEN 1 AND 5${fil ? ' AND filial = ?' : ''} GROUP BY dia, filial, rca, sup`).bind(s0, mais(s1, 4), ...(fil ? [fil] : [])).all();
  const AS = await canalAS(db);
  const soma = () => ({ plan: 0, vis_plan: 0, vis: 0, conv: 0 });
  const F = new Map(), S = new Map(), T = { atual: soma(), anterior: soma() };
  for (const r of results || []) {
    if (ehFeriado(r.dia) || AS.has(r.filial + '|' + String(Number(r.rca) || r.rca))) continue;
    const q = r.dia >= s1 ? 'atual' : 'anterior';
    for (const [M, k] of [[F, r.filial], [S, r.filial + '|' + (r.sup || 'sem supervisor')]]) {
      if (!M.has(k)) M.set(k, { atual: soma(), anterior: soma() });
      for (const c of ['plan', 'vis_plan', 'vis', 'conv']) M.get(k)[q][c] += Number(r[c]) || 0;
    }
    for (const c of ['plan', 'vis_plan', 'vis', 'conv']) T[q][c] += Number(r[c]) || 0;
  }
  const linha = (k, x) => ({ chave: k, cobertura: pct(x.atual.vis_plan, x.atual.plan), conversao: pct(x.atual.conv, x.atual.vis), visitas: x.atual.vis, pedidos: x.atual.conv,
    cobertura_ant: pct(x.anterior.vis_plan, x.anterior.plan), conversao_ant: pct(x.anterior.conv, x.anterior.vis) });
  const ord = (a, b) => (b.conversao ?? -1) - (a.conversao ?? -1);
  return J({ semana: s1, anterior: s0, meta_conversao: 50, fonte: 'fato_visita (Clube + CEVEN), so varejo, seg-sex sem feriado',
    brasil: linha('BRASIL', T), filiais: [...F].map(([k, x]) => linha(k, x)).sort(ord),
    supervisores: [...S].map(([k, x]) => ({ filial: k.split('|')[0], supervisor: k.split('|')[1], ...linha(k, x) })).filter((x) => x.visitas >= 10).sort(ord) });
}
