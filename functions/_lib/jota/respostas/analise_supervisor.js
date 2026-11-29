// =========================================================================
// JOTA · análise de UMA equipe de supervisor, na hora (29/11/2026, Vitorio: "Jota fazer análise da Supervisora Priscila de TPH" ->
//   "Eu queria a análise agora... não depois"). Mesma régua do MONITOR.IA: conversão (meta 70% das visitas virando pedido),
//   dias parado, motivo de justificativa que se repete, % da meta e positivação no GEROT. Fontes: Clube (clube_venda_dia,
//   clube_acompanhamento_dia, clube_justificativa) e GEROT (gerot_vendedor_mes). Nada estimado: sem dado = fica de fora.
// =========================================================================
import { hojeSP, N, sem } from '../base.js';

const META_CONV = 0.70;
const todos = async (db, sql, ...b) => { try { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; } catch (e) { return []; } };
const curto = (n) => String(n || '').toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()).split(' ').filter((w, i) => w && (i === 0 || !/^(A|D|De|Da|Do|Dos|Das|E)$/.test(w))).slice(0, 2).join(' ');
const diaUtil = (iso) => { const d = new Date(iso + 'T12:00:00Z').getUTCDay(); return d >= 1 && d <= 5; };
function diasUteis(hoje, n) { const out = []; let d = new Date(hoje + 'T12:00:00Z'); while (out.length < n) { d = new Date(d.getTime() - 864e5); const iso = d.toISOString().slice(0, 10); if (diaUtil(iso)) out.push(iso); } return out; }

/** Acha o supervisor pelo texto ("analise da supervisora priscila de tph"). Devolve {filial, sup_cod, sup_nome} ou null. */
export async function achaSupervisor(db, texto) {
  const t = sem(texto), fm = t.match(/\b(ABC|API|MCD|TBE|TBL|TCA|TCG|TCV|TPA|TPH|TSJ)\b/);
  const S = await todos(db, "SELECT filial, sup_cod, MAX(sup_nome) sup_nome FROM clube_acompanhamento_dia WHERE dia >= date('now', '-20 days') AND sup_nome IS NOT NULL AND sup_nome <> '' GROUP BY 1, 2");
  const pal = t.split(/\W+/).filter((w) => w.length >= 4 && !/^(ANALISE|ANALISA|SUPERVISOR|SUPERVISORA|EQUIPE|FAZER|JOTA|POSITIVACAO|FILIAL|SOBRE|COMO|ESTA|TIME)$/.test(w));
  const C = S.filter((s) => (!fm || s.filial === fm[1]) && pal.some((w) => sem(s.sup_nome).split(/\s+/).includes(w)));
  return C.length === 1 ? C[0] : C.length > 1 ? { varios: C } : null;
}

export async function analiseSupervisor(db, alvo) {
  const hoje = hojeSP(), D = diasUteis(hoje, 10), ini = D.at(-1), fim = D[0], mes = hoje.slice(0, 7);
  const V = await todos(db, `SELECT CAST(rca AS INTEGER) r, MAX(nome) nome, SUM(visitas_rota) v, SUM(ped_rota) p, SUM(ped_total) pt,
      SUM(CASE WHEN COALESCE(visitas_rota, 0) = 0 AND COALESCE(ped_total, 0) = 0 THEN 1 ELSE 0 END) parado
    FROM clube_venda_dia WHERE filial = ? AND sup_cod = ? AND dia BETWEEN ? AND ? AND strftime('%w', dia) NOT IN ('0', '6') GROUP BY 1`, alvo.filial, String(alvo.sup_cod), ini, fim);
  if (!V.length) return `Não achei a equipe de ${curto(alvo.sup_nome)} (${alvo.filial}) no Clube nos últimos 10 dias úteis.`;
  const rr = V.map((x) => x.r).join(',');
  const G = new Map((await todos(db, `SELECT CAST(rca AS INTEGER) r, SUM(fat_liq + COALESCE(carteira, 0)) f, SUM(meta) m, MAX(pos) po, MAX(meta_pos) mp FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${rr}) GROUP BY 1`, mes, alvo.filial)).map((g) => [g.r, g]));
  const MM = new Map(); for (const x of await todos(db, `SELECT CAST(rca AS INTEGER) r, motivo m, COUNT(*) n FROM clube_justificativa WHERE filial = ? AND dia BETWEEN ? AND ? AND CAST(rca AS INTEGER) IN (${rr}) GROUP BY 1, 2`, alvo.filial, ini, fim)) { const o = MM.get(x.r) || { t: 0, m: '', n: 0 }; o.t += Number(x.n); if (Number(x.n) > o.n) { o.n = Number(x.n); o.m = x.m; } MM.set(x.r, o); }
  const supN = sem(alvo.sup_nome);
  const L = V.map((x) => { const g = G.get(x.r), v = Number(x.v) || 0, p = Number(x.p) || 0;
    return { r: x.r, nome: curto(x.nome), v, p, conv: v ? p / v : null, parado: Number(x.parado) || 0, fat: g && Number(g.m) > 0 ? Number(g.f) / Number(g.m) : null, pos: g && Number(g.mp) > 0 ? Number(g.po) / Number(g.mp) : null, mot: MM.get(x.r), temMeta: !!(g && Number(g.m) > 0) }; })
    .filter((x) => x.temMeta && sem(x.nome) !== supN.split(' ').slice(0, 2).join(' '));
  const pc = (x) => x == null ? '—' : Math.round(x * 100) + '%';
  const tv = L.reduce((t, x) => t + x.v, 0), tp = L.reduce((t, x) => t + x.p, 0);
  const parados = L.filter((x) => x.parado >= 5).sort((a, b) => b.parado - a.parado);
  const baixos = L.filter((x) => x.v >= 10 && x.conv < META_CONV).sort((a, b) => a.conv - b.conv);
  const mot = new Map(); for (const x of L) if (x.mot) mot.set(x.mot.m, (mot.get(x.mot.m) || 0) + x.mot.n);
  const motTop = [...mot].sort((a, b) => b[1] - a[1])[0];
  const T = [`🔎 *Análise — Equipe ${curto(alvo.sup_nome)} (${alvo.filial})*`, `_últimos 10 dias úteis (${ini.slice(8)}/${ini.slice(5, 7)} a ${fim.slice(8)}/${fim.slice(5, 7)}) · Clube + GEROT_`, '',
    `🎯 Conversão da equipe: *${tv ? pc(tp / tv) : '—'}* das visitas viraram pedido (${N(tp)} de ${N(tv)}) · meta 70%`,
    `   ${L.filter((x) => x.conv != null && x.conv >= META_CONV).length} de ${L.length} vendedores chegam a 70%`];
  if (motTop) T.push(`🗣️ Motivo que mais aparece: *"${String(motTop[0]).toLowerCase()}"* (${N(motTop[1])} justificativas)`);
  T.push('');
  if (parados.length) { T.push('🔴 *Parados* (dias úteis sem visita e sem pedido):'); for (const x of parados) T.push(`• *${x.r} - ${x.nome}*: ${x.parado} de 10 dias · fat. ${pc(x.fat)} · posit. ${pc(x.pos)}`); T.push(''); }
  if (baixos.length) { T.push('🟠 *Visita que não vira pedido* (pior primeiro):');
    for (const x of baixos) T.push(`• *${x.r} - ${x.nome}*: converteu *${pc(x.conv)}* (${N(x.p)} de ${N(x.v)}) · fat. ${pc(x.fat)} · posit. ${pc(x.pos)}${x.mot && x.mot.t >= 5 && x.mot.n / x.mot.t >= 0.5 ? ` · "${String(x.mot.m).toLowerCase()}" em ${pc(x.mot.n / x.mot.t)}` : ''}${x.fat != null && x.pos != null && x.fat >= 1 && x.pos < 0.8 ? ' — bate R$ em poucos clientes' : ''}`);
    T.push(''); }
  const ok = L.filter((x) => !parados.includes(x) && !baixos.includes(x)); if (ok.length) T.push(`🟢 Sem alerta: ${ok.map((x) => `${x.r} - ${x.nome}`).join(', ')}`, '');
  const ac = []; if (parados.length) ac.push(`ligar hoje para ${parados.slice(0, 3).map((x) => x.nome).join(', ')}`);
  const atras = baixos.filter((x) => x.pos != null && x.pos < 1); if (atras.length) ac.push(`ir a campo com ${atras.slice(0, 2).map((x) => x.nome).join(' e ')} (positivação atrás)`);
  if (ac.length) T.push(`👉 *Ação:* ${ac.join('; ')}.`);
  return T.join('\n');
}
