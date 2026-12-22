// =========================================================================
// JOTA · functions/_lib/jota/respostas/simples.js
// RESPOSTAS SIMPLES (Vitorio, 22/12/2026, print do Rudinei no grupo: "olha a simplicidade das coisas que o pessoal ta mandando... tem hora que
// precisamos ser mais simples"). Uma linha por filial (ou supervisor): quanto falta e o % da meta, faturado + carteira do GEROT. Nada mais.
// Fonte: gerot_vendedor_mes somado (bate com a tabela da diretoria: Brasil -6.041.805 / 91,4% em 22/12/2026).
// =========================================================================
import { FILIAIS, hojeSP, titulo } from '../base.js';

const K = (k) => `SUM(json_extract(dados, '$."${k}"'))`;
const brl = (v) => (v < 0 ? '−' : '+') + 'R$ ' + Math.abs(Math.round(v)).toLocaleString('pt-BR');
const pct = (v) => v.toFixed(1).replace('.', ',') + '%';

// E: { nacional } -> por filial; { filial, rcas? (gerencia), nome } -> por supervisor
export async function respFaltaMeta(B, E) {
  const db = B && B.env && B.env.DB; if (!db) return null;
  const mes = hojeSP().slice(0, 7);
  let W = 'mes = ?', bnd = [mes];
  if (!E.nacional) { W += ' AND filial = ?'; bnd.push(E.filial); if (E.rcas && E.rcas.length) { W += ` AND rca IN (${E.rcas.map(() => '?').join(',')})`; bnd.push(...E.rcas); } }
  const grp = E.nacional ? 'filial' : 'cod_sup';
  let L = [];
  try { L = (await db.prepare(`SELECT ${grp} k, MAX(supervisor) sup, ${K('Meta (R$)')} m, ${K('Faturado líquido (R$)')} f, ${K('Carteira pendente (R$)')} p FROM gerot_vendedor_mes WHERE ${W} GROUP BY ${grp}`).bind(...bnd).all()).results || []; } catch (e) { return null; }
  // 22/12/2026: o total soma TUDO (grupo sem meta com devolucao tambem conta: TCV gerente dava +571.616 e o Brasil +571.387); so a linha sem meta nao aparece
  const TT = L.filter((x) => !E.nacional || FILIAIS.includes(String(x.k))).reduce((a, x) => ({ m: a.m + (Number(x.m) || 0), v: a.v + (Number(x.f) || 0) + (Number(x.p) || 0) }), { m: 0, v: 0 });
  L = L.filter((x) => Number(x.m) > 0).map((x) => ({ ...x, d: (Number(x.f) || 0) + (Number(x.p) || 0) - Number(x.m), pc: ((Number(x.f) || 0) + (Number(x.p) || 0)) / Number(x.m) * 100 }));
  if (!L.length) return null;
  if (E.nacional) L = L.filter((x) => FILIAIS.includes(String(x.k)));
  L.sort((a, b) => a.pc - b.pc);
  const T = TT;
  let hG = ''; try { const st = await db.prepare('SELECT posicao, em FROM gerot_coleta_status ORDER BY id DESC LIMIT 1').first(); const mm = String((st && st.posicao) || '').match(/(\d{1,2}:\d{2})/); hG = mm ? mm[1] : ''; } catch (e) { /* sem hora */ }
  const nomeL = (x) => (E.nacional ? String(x.k) : titulo(String(x.sup || x.k || '').replace(/^\s*\d+\s*-\s*/, '').toLowerCase()).split(' ').slice(0, 2).join(' '));
  return [`🎯 *Falta para a meta — ${E.nacional ? 'Brasil' : E.nome || E.filial}*`, `_faturado + carteira · GEROT${hG ? ' ' + hG : ''}_`, '',
    ...L.map((x) => `${x.pc >= 100 ? '🟢' : '🔴'} *${nomeL(x)}*  ${brl(x.d)} · ${pct(x.pc)}`), '',
    `*Total  ${brl(T.v - T.m)} · ${pct(T.v / T.m * 100)}*`].join('\n');
}
