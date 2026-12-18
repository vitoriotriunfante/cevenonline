// =========================================================================
// FICHA: functions/_lib/monitoria/regra_proativo.js   (Vitorio, 18/12/2026)
// O QUE E: a regra UNICA de mensagem proativa para VENDEDOR. Todo envio proativo a vendedor (Comecou o jogo, Foco do dia, Cerebro) passa aqui.
//   1. PJ NUNCA recebe (clausula petrea: "foco e CLT, nunca envie msg para PJ... jamais"). Lista vendedor_pj, editavel em Pessoas.
//   2. Nada antes das 07:50 do horario LOCAL da filial. TCA, MCD e TCG estao 1 h atras de Brasilia (07:50 local = 08:50 Brasilia).
//   3. 1 mensagem proativa por vendedor por dia, somando todos os tipos ("vc mandou duas msgs para o mesmo vendedor... a segunda totalmente inutil").
//   4. Cobranca de resultado do dia (Cerebro: "0 pedidos em 10 visitas") so a partir das 10:30 locais: as 8h todo mundo esta zerado.
// Prioridade de quem recebe: pior % da meta de faturamento do mes primeiro (analise_vendedor_mes).
// =========================================================================
import R from '../../../public/regras.js';

export const FUSO_MENOS_1H = new Set(['TCA', 'MCD', 'TCG']);
export const TIPOS_PROATIVOS = ['jogo', 'proativo_foco', 'proativo_cerebro'];

export function minutoLocal(filial) {
  const rl = R.relogioSP();
  return rl.h * 60 + rl.m - (FUSO_MENOS_1H.has(String(filial || '').toUpperCase().slice(0, 3)) ? 60 : 0);
}

// tipo: 'abertura' (jogo, foco) a partir de 07:50 local; 'resultado' (cerebro) a partir de 10:30 local
export async function podeVendedor(db, { celular, filial, rca, tipo = 'abertura' }) {
  const F = String(filial || '').toUpperCase().slice(0, 3);
  if (!celular || !F || rca == null) return { ok: false, motivo: 'sem vendedor identificado' };
  const pj = await db.prepare('SELECT 1 x FROM vendedor_pj WHERE ativo = 1 AND filial = ? AND rca = ?').bind(F, Number(rca)).first().catch(() => 'erro');
  if (pj === 'erro') return { ok: false, motivo: 'sem ler a lista PJ, nao envia' };
  if (pj) return { ok: false, motivo: 'PJ: nunca recebe proativa' };
  const ini = tipo === 'resultado' ? 10 * 60 + 30 : 7 * 60 + 50, m = minutoLocal(F);
  if (m < ini) return { ok: false, motivo: `antes das ${tipo === 'resultado' ? '10:30' : '07:50'} locais`, espera: true };
  if (m > 18 * 60) return { ok: false, motivo: 'depois das 18:00 locais' };
  const hoje = R.hojeSP();
  const ja = await db.prepare(`SELECT tipo FROM bot_msgs WHERE substr(celular, -8) = substr(?, -8) AND direcao = 'out' AND tipo IN ('jogo','proativo_foco','proativo_cerebro') AND quando >= ? LIMIT 1`).bind(String(celular), hoje + ' 03:00:00').first().catch(() => 'erro');
  if (ja === 'erro') return { ok: false, motivo: 'sem ler o historico do dia, nao envia' };
  if (ja) return { ok: false, motivo: `ja recebeu hoje (${ja.tipo})` };
  return { ok: true };
}

// % da meta de faturamento do mes por filial|rca (menor = pior = recebe primeiro)
export async function pctMetaMes(db) {
  const mes = R.hojeSP().slice(0, 7);
  const { results } = await db.prepare('SELECT upper(filial) f, CAST(rca AS INTEGER) r, pct_fat p FROM analise_vendedor_mes WHERE mes = ?').bind(mes).all().catch(() => ({ results: [] }));
  const M = new Map(); for (const x of results || []) M.set(`${x.f}|${x.r}`, x.p == null ? null : Number(x.p));
  return M;
}
