// =========================================================================
// FICHA DO ARQUIVO: functions/api/conversao-dia.js   (GET /api/conversao-dia?filial=TPH&grupo=VAGNER)
// O QUE E: PLACAR DA META CRUCIAL (Vitorio, 29/11/2026: "fechamos a meta crucial como conversao de visita de 35% para 50% ate 18/12... vira o placar da TV").
//   Conversao = pedidos na rota / visitas na rota (Clube da Venda, clube_venda_dia) de HOJE: filial, grupo do gerente (Gestao de Equipe) e Brasil,
//   + a semana (seg ate hoje) para a TV mostrar a tendencia. Meta em config_flags meta_conversao_empresa. So le o D1. Sem chave (sem dado pessoal).
// =========================================================================
import R from '../../public/regras.js';

const J = (o) => new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=120' } });
const todos = async (db, sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (e) { return []; } };

export async function onRequestGet({ request, env }) {
  const db = env.DB, u = new URL(request.url), fil = String(u.searchParams.get('filial') || '').toUpperCase().slice(0, 3), grupo = String(u.searchParams.get('grupo') || '').toUpperCase();
  const hoje = R.relogioSP().dia, dow = new Date(hoje + 'T12:00:00Z').getUTCDay(), seg = new Date(Date.parse(hoje + 'T12:00:00Z') - ((dow + 6) % 7) * 864e5).toISOString().slice(0, 10);
  let meta = { meta: 0.5, ate: '2026-12-18', base: 0.35 }; try { const r = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'meta_conversao_empresa'").first(); if (r) meta = { ...meta, ...JSON.parse(r.valor) }; } catch (e) {}
  let rcasGrupo = null;
  if (fil && grupo) { try { const g = JSON.parse((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()).conteudo_json); rcasGrupo = new Set(((g.filiais || {})[fil] || []).filter((v) => String(v.grupo || '').toUpperCase() === grupo).map((v) => String(Number(v.rca) || v.rca))); } catch (e) { rcasGrupo = null; } }
  const L = await todos(db, 'SELECT dia, filial, CAST(rca AS INTEGER) r, visitas_rota v, ped_rota p FROM clube_venda_dia WHERE dia >= ? AND dia <= ?', seg, hoje);
  const soma = (F) => { const v = F.reduce((a, x) => a + (Number(x.v) || 0), 0), p = F.reduce((a, x) => a + (Number(x.p) || 0), 0); return { visitas: v, pedidos: p, conversao: v ? p / v : null }; };
  const doEsc = (x) => (!fil || x.filial === fil) && (!rcasGrupo || rcasGrupo.has(String(x.r)));
  const semana = [...new Set(L.map((x) => x.dia))].sort().map((d) => ({ dia: d, ...soma(L.filter((x) => x.dia === d && doEsc(x))) }));
  const porFil = [...new Set(L.filter((x) => x.dia === hoje).map((x) => x.filial))].sort().map((f) => ({ filial: f, ...soma(L.filter((x) => x.dia === hoje && x.filial === f)) }));
  return J({ dia: hoje, meta, escopo: fil ? (grupo ? `${fil} · ${grupo}` : fil) : 'Brasil', hoje: soma(L.filter((x) => x.dia === hoje && doEsc(x))), brasil: soma(L.filter((x) => x.dia === hoje)), semana, filiais: porFil,
    regra: 'conversao = pedidos na rota / visitas na rota (Clube da Venda)' });
}
