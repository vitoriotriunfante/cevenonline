// =========================================================================
// JOTA · VENDA EM CAIXAS E TONELADAS (29/11/2026, Vitorio: "colocar venda em caixas e venda em toneladas tbm! somando faturado mais carteira";
//   "uai... pq nao... se tem"). Fonte: GEROT (gerot_filial_mes / gerot_vendedor_mes): 'Caixas faturadas', 'Caixas em carteira',
//   'Peso liquido faturado (kg)'. O GEROT nao traz o peso da carteira: tonelada = so faturado (nunca estimado).
// =========================================================================
import { hojeSP, N, sem } from '../base.js';

const FILS = ['ABC', 'API', 'MCD', 'TBE', 'TBL', 'TCA', 'TCG', 'TCV', 'TPA', 'TPH', 'TSJ'];
const todos = async (db, sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (e) { return []; } };
const J = (c) => `COALESCE(json_extract(dados, '$."${c}"'), 0)`;
const ton = (kg) => (kg / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export function ehPerguntaVolume(t) { return /\bCAIXAS?\b|TONELAD|\bPESO\b|\bKG\b|\bVOLUME\b/.test(t) && !/RECORR|PROSPECT|CLIENTE \d/.test(t); }

export async function respVolume(db, c, t) {
  const mes = hojeSP().slice(0, 7), fm = (t.match(/\b(ABC|API|MCD|TBE|TBL|TCA|TCG|TCV|TPA|TPH|TSJ)\b/) || [])[1];
  const papel = String((c && c.papel) || '');
  if (papel === 'vendedor' && c.rca) {
    const r = (await todos(db, `SELECT SUM(${J('Caixas faturadas')}) cx, SUM(${J('Caixas em carteira')}) cc, SUM(${J('Peso líquido faturado (kg)')}) kg FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? AND CAST(rca AS INTEGER) = ?`, mes, c.filial, Number(c.rca)))[0];
    if (!r || !(Number(r.cx) || Number(r.cc))) return null;
    return [`📦 *Seu volume — ${mes.slice(5)}/${mes.slice(0, 4)}*`, `Caixas: *${N(r.cx)}* faturadas + *${N(r.cc)}* em carteira = *${N(Number(r.cx) + Number(r.cc))} cx*`, `Peso faturado: *${ton(Number(r.kg))} t*`, '', '_GEROT · o GEROT não traz o peso da carteira._'].join('\n');
  }
  const fils = fm ? [fm] : (papel === 'gerente' || papel === 'supervisor') && c.filial ? [c.filial] : FILS;
  const L = await todos(db, `SELECT filial, SUM(${J('Caixas faturadas')}) cx, SUM(${J('Caixas em carteira')}) cc, SUM(${J('Peso líquido faturado (kg)')}) kg FROM gerot_filial_mes WHERE mes = ? AND filial IN (${fils.map(() => '?').join(',')}) GROUP BY filial ORDER BY 2 DESC`, mes, ...fils);
  if (!L.length) return null;
  const tot = L.reduce((a, x) => ({ cx: a.cx + Number(x.cx), cc: a.cc + Number(x.cc), kg: a.kg + Number(x.kg) }), { cx: 0, cc: 0, kg: 0 });
  const nome = fils.length === 1 ? fils[0] : 'Brasil';
  const out = [`📦 *Volume — ${nome}* · ${mes.slice(5)}/${mes.slice(0, 4)}`, `Caixas: *${N(tot.cx)}* faturadas + *${N(tot.cc)}* em carteira = *${N(tot.cx + tot.cc)} cx*`, `Peso faturado: *${ton(tot.kg)} t*`];
  if (L.length > 1) out.push('', '*Por filial* (cx fat. + carteira · t faturadas):', ...L.map((x) => `• *${x.filial}*: ${N(Number(x.cx) + Number(x.cc))} cx · ${ton(Number(x.kg))} t`));
  out.push('', '_GEROT · o GEROT não traz o peso da carteira (tonelada = só faturado)._');
  return out.join('\n');
}
