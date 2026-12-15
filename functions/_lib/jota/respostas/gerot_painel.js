// ==========================================================================================
// FICHA DO ARQUIVO: functions/_lib/jota/respostas/gerot_painel.js
// O QUE FAZ: os numeros do mes do Brasil / de uma filial SO PELO GEROT, com a carteira e os comparativos do proprio GEROT.
//   Uma conta so para "como esta o Brasil", "tendencia" e "positivacao" (Vitorio, 17/11/2026: "ta errado sua tendencia... precisa pegar os
//   dados do GEROT... incluir pendentes (carteira)... note o tanto de dados que tenho de faturamento e comparativos... e positivacao, que e o meu foco").
// FONTES (D1): gerot_filial_mes (mes atual: faturado, carteira, meta, captacao, meta ideal de captacao, necessidade/dia, captacao M-1 ate o mesmo dia,
//   positivacao e seus comparativos A-1, 3M, M-1, Bench); gerot_vendas (faturado dos meses fechados: M-1, media 3M, A-1).
// RITMO = o do GEROT: captacao do mes / meta ideal de captacao de hoje. Nao e projecao do Jota: e a regua do GEROT. Nada estimado.
// ==========================================================================================
import { N, R$, hojeSP, sem } from '../base.js';
import { FILIAIS_DUPLAS, gerenciaDeRca, mapaGrupoGestao, rotuloGerencia } from '../escopo.js';
import { diasUteis, filiaisGerot, historicoFilialGerot, posicaoGerot, positivacaoPorGrupos, vendedoresGerot } from '../../fatos/index.js';

const K = {
  fat: 'Faturado líquido (R$)', cart: 'Carteira pendente (R$)', fc: 'Faturado + Carteira (R$)', meta: 'Meta (R$)',
  cap: 'Captação (R$)', ideal: 'Meta Ideal captação (R$)', nec: 'Necessidade dia captação (R$)', capM1: 'Captação M-1 (R$)', capDia: 'Captação Dia (R$)',
  pos: 'Positivação (filial + CNPJ)', posC: 'Positivação + Carteira', posM1: 'Positivação M-1', pos3M: 'Positivação 3M (média)', posA1: 'Positivação A-1',
  posDia: 'Positivação do dia', metaPos: 'Meta de positivação', dev: 'Devolução (R$)', corte: 'Cortes total (R$)',
};
const num = (d, k) => { const x = d[k]; return x == null || x === '' ? null : Number(x); };
const pct = (a, b) => (b ? (a / b * 100).toFixed(1).replace('.', ',') + '%' : '—');
const delta = (a, b) => { if (!b) return ''; const d = (a / b - 1) * 100; return `${d >= 0 ? '▲ +' : '▼ '}${d.toFixed(1).replace('.', ',')}%`; };
const mi = (x) => (Math.abs(x) >= 1e6 ? `R$ ${(x / 1e6).toFixed(2).replace('.', ',')} mi` : R$(x));
const NOME_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesMenos = (mes, n) => { const [y, m] = mes.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 - n, 1)); return d.toISOString().slice(0, 7); };
const rotMes = (mes) => `${NOME_MES[Number(mes.slice(5)) - 1]}/${mes.slice(2, 4)}`;

// LE O MES DO GEROT: por filial e total (soma). filiais = null => todas
export async function lerGerotMes(B, filiais = null) {
  if (!B || !B.env || !B.env.DB) return null;
  const cacheK = Array.isArray(filiais) && filiais.length ? filiais.join(',') : 'BR';
  B._gerotMesCache = B._gerotMesCache || new Map();
  if (B._gerotMesCache.has(cacheK)) return B._gerotMesCache.get(cacheK);
  const prom = (async () => {
    const db = B.env.DB, mes = hojeSP().slice(0, 7);
    let R = await filiaisGerot(db, mes).catch(() => null); if (!R) return null;
    if (filiais && filiais.length) R = R.filter((r) => filiais.includes(r.filial));
    if (!R.length) return null;
    const F = R.map((r) => { const d = r.d || {}; const o = { filial: r.filial }; for (const [k, lab] of Object.entries(K)) o[k] = num(d, lab); o.bench = (() => { const kb = Object.keys(d).find((x) => /^Positivação Bench/i.test(x)); return kb ? { rot: kb.replace(/^Positivação Bench\s*/i, ''), v: Number(d[kb]) } : null; })(); return o; });
    const T = { filial: 'Brasil' };
    for (const k of Object.keys(K)) { const vs = F.map((x) => x[k]).filter((x) => x != null); T[k] = vs.length ? vs.reduce((a, b) => a + b, 0) : null; }
    if (F.length > 1 && T.meta != null && T.cap != null) { const du = diasUteis(); T.nec = du.restantes > 0 ? Math.max(0, T.meta - T.cap) / du.restantes : 0; }
    const bs = F.map((x) => x.bench).filter(Boolean); T.bench = bs.length ? { rot: bs[0].rot, v: bs.reduce((a, b) => a + b.v, 0) } : null;
    if (T.fc == null && T.fat != null) T.fc = (T.fat || 0) + (T.cart || 0);
    for (const x of F) if (x.fc == null && x.fat != null) x.fc = (x.fat || 0) + (x.cart || 0);
    const meses = [mesMenos(mes, 1), mesMenos(mes, 2), mesMenos(mes, 3), mesMenos(mes, 12)];
    const H = new Map();
    try {
      const results = await historicoFilialGerot(db, meses, filiais);
      for (const r of results || []) H.set(r.mes + '|' + r.filial, Number(r.fat) || 0);
    } catch (e) { /* sem historico: sem comparativo de faturado */ }
    const hist = (fil) => { const v = (m) => (fil ? H.get(m + '|' + fil) : [...H.entries()].filter(([k]) => k.startsWith(m + '|')).reduce((a, [, x]) => a + x, 0)) ?? null;
      const tem = (m) => (fil ? H.has(m + '|' + fil) : [...H.keys()].some((k) => k.startsWith(m + '|')));
      const m1 = tem(meses[0]) ? v(meses[0]) : null, tres = [0, 1, 2].every((i) => tem(meses[i])) ? (v(meses[0]) + v(meses[1]) + v(meses[2])) / 3 : null, a1 = tem(meses[3]) ? v(meses[3]) : null;
      return { m1, tres, a1 }; };
    T.hist = hist(null); for (const x of F) x.hist = hist(x.filial);

    // Abertura por gerencia (14 carteiras no Brasil) nas filiais duplas (MCD, TPH, TPA)
    let G = [];
    const duplasAlvo = F.length > 1 ? F.filter((f) => FILIAIS_DUPLAS.has(f.filial)) : [];
    const mapa = duplasAlvo.length ? await mapaGrupoGestao(B).catch(() => null) : null;
    const vgPorFil = new Map(), pgPorFil = new Map();
    if (duplasAlvo.length && mapa) {
      const du = diasUteis();
      await Promise.all(duplasAlvo.map(async (f) => {
        const VG = await vendedoresGerot(db, f.filial, mes).catch(() => []);
        if (!VG || !VG.length) return;
        vgPorFil.set(f.filial, VG);
        const rcasMap = new Map();
        const gm = mapa.gruposFilial && mapa.gruposFilial.get(f.filial);
        if (gm) for (const [g, s] of gm.entries()) rcasMap.set(rotuloGerencia(f.filial, g), [...s]);
        for (const row of VG) {
          const rot = gerenciaDeRca(mapa, f.filial, row.rca);
          if (!rcasMap.has(rot)) rcasMap.set(rot, []);
          const rStr = String(row.rca);
          if (!rcasMap.get(rot).includes(rStr)) rcasMap.get(rot).push(rStr);
        }
        const pg = await positivacaoPorGrupos(db, f.filial, rcasMap, mes).catch(() => new Map());
        pgPorFil.set(f.filial, { pg, du });
      }));
    }
    for (const f of F) {
      const VG = vgPorFil.get(f.filial);
      if (!VG || !VG.length || F.length <= 1) {
        G.push({ ...f, filialBase: f.filial, grupo: null });
        continue;
      }
      const buckets = new Map();
      const { pg, du } = pgPorFil.get(f.filial) || { pg: new Map(), du: diasUteis() };
      for (const row of VG) {
        const rot = gerenciaDeRca(mapa, f.filial, row.rca);
        const cur = buckets.get(rot) || { rot, meta: 0, fat: 0, cart: 0, cap: 0, capM1: 0, dev: 0, corte: 0 };
        const d = row.d || {};
        cur.meta += num(d, K.meta) || 0;
        cur.fat += num(d, K.fat) || 0;
        cur.cart += num(d, K.cart) || 0;
        cur.cap += num(d, K.cap) || 0;
        cur.capM1 += num(d, K.capM1) || 0;
        cur.dev += num(d, K.dev) || 0;
        cur.corte += num(d, K.corte) || 0;
        buckets.set(rot, cur);
      }
      let sumFc = 0, sumFat = 0, sumCart = 0, sumMeta = 0, sumCap = 0;
      const outRot = `${f.filial} · Outros`;
      for (const [rot, b] of buckets.entries()) {
        if (rot === outRot) continue;
        const fc = b.fat + b.cart;
        sumFc += fc; sumFat += b.fat; sumCart += b.cart; sumMeta += b.meta; sumCap += b.cap;
        const grpKey = sem(rot.split('·')[1] || '');
        const pInfo = pg && pg.get(rot);
        const mPosG = mapa.metasPosGrupo ? mapa.metasPosGrupo.get(`${f.filial}|${grpKey}`) : null;
        G.push({
          filial: rot,
          filialBase: f.filial,
          grupo: grpKey || null,
          meta: b.meta,
          fat: b.fat,
          cart: b.cart,
          fc,
          cap: b.cap,
          ideal: du.total ? (b.meta * du.decorridos) / du.total : null,
          nec: du.restantes > 0 ? Math.max(0, b.meta - b.cap) / du.restantes : 0,
          capM1: b.capM1 || null,
          pos: pInfo ? pInfo.pos : null,
          posC: pInfo ? pInfo.posC : null,
          metaPos: mPosG || null,
          posM1: null, pos3M: null, posA1: null, bench: null, hist: {}
        });
      }
      const resFc = (f.fc || 0) - sumFc;
      const resMeta = (f.meta || 0) - sumMeta;
      const outBucket = buckets.get(outRot);
      if (outBucket && (Math.abs(resFc) > 1000 || Math.abs(resMeta) > 1000)) {
        const fcO = outBucket.fat + outBucket.cart;
        const pOut = pg && pg.get(outRot);
        G.push({
          filial: outRot,
          filialBase: f.filial,
          grupo: null,
          meta: outBucket.meta,
          fat: outBucket.fat,
          cart: outBucket.cart,
          fc: fcO,
          cap: outBucket.cap,
          ideal: du.total ? (outBucket.meta * du.decorridos) / du.total : null,
          pos: pOut ? pOut.pos : null,
          posC: pOut ? pOut.posC : null,
          metaPos: null, hist: {}
        });
      }
    }
    const pos = await posicaoGerot(db, mes).catch(() => null);
    return { mes, F, G, T, pos, meses };
  })();
  B._gerotMesCache.set(cacheK, prom);
  return prom;
}

// LINHAS DO MES (vendas + ritmo + comparativos) para um total (Brasil ou filial)
export function linhasVendas(G, x) {
  const L = [];
  if (x.fat != null) L.push(`💰 Faturado *${mi(x.fat)}* + carteira ${mi(x.cart || 0)} = *${mi(x.fc || 0)}*` + (x.meta ? ` → *${pct(x.fc || 0, x.meta)}* da meta de ${mi(x.meta)}` : ''));
  if (x.cap != null && x.ideal) L.push(`📈 Captação do mês *${mi(x.cap)}* = *${pct(x.cap, x.ideal)}* do ideal para hoje (${mi(x.ideal)}) → no ritmo de hoje fecha em *${pct(x.cap, x.ideal)}* da meta`);
  if (x.nec != null && x.nec > 0) L.push(`🎯 Precisa captar *${mi(x.nec)}* por dia útil até o fim do mês`);
  if (x.capM1 > 50000) L.push(`📅 Mês passado até o mesmo dia: captação ${mi(x.capM1)} → hoje *${delta(x.cap || 0, x.capM1)}*`);
  const h = x.hist || {}, hs = [];
  if (h.m1 != null) hs.push(`${rotMes(G.meses[0])} ${mi(h.m1)}`);
  if (h.tres != null) hs.push(`média 3M ${mi(h.tres)}`);
  if (h.a1 != null) hs.push(`${rotMes(G.meses[3])} ${mi(h.a1)}`);
  if (hs.length) L.push(`🗓️ Faturado de meses fechados: ${hs.join(' · ')}`);
  return L;
}
// LINHAS DA POSITIVACAO com os comparativos do GEROT
export function linhasPositivacao(G, x) {
  const L = [];
  if (x.pos == null) return L;
  L.push(`👥 Positivação: *${N(x.pos)}* faturados · com carteira *${N(x.posC || x.pos)}*` + (x.metaPos ? ` de ${N(x.metaPos)} → *${pct(x.posC || x.pos, x.metaPos)}* (faturado ${pct(x.pos, x.metaPos)})` : ''));
  const c = [];
  if (x.posM1) c.push(`M-1 ${N(x.posM1)} (${delta(x.posC || x.pos, x.posM1)})`);
  if (x.pos3M) c.push(`3M ${N(Math.round(x.pos3M))} (${delta(x.posC || x.pos, x.pos3M)})`);
  if (x.posA1) c.push(`A-1 ${N(x.posA1)} (${delta(x.posC || x.pos, x.posA1)})`);
  if (x.bench && x.bench.v) c.push(`Bench ${x.bench.rot} ${N(x.bench.v)} (${delta(x.posC || x.pos, x.bench.v)})`);
  if (c.length) L.push(`   comparado (com carteira × mês inteiro): ${c.join(' · ')}`);
  if (x.posDia != null) L.push(`   positivação do dia: *${N(x.posDia)}*`);
  return L;
}
export const fonteGerot = (G) => `_Fonte: GEROT${G.pos ? ` (${G.pos})` : ''} · ritmo = captação ÷ meta ideal de captação do GEROT · comparativos de positivação = mês inteiro._`;

// UMA LINHA POR FILIAL (Brasil): % fat+cart, ritmo, mes passado ate o mesmo dia, positivacao com carteira
export function linhaFilial(x) {
  return `• *${x.filial}* ${pct(x.fc || 0, x.meta)} (fat.+cart.)` + (x.ideal ? ` · ritmo *${pct(x.cap || 0, x.ideal)}*` : '') + (x.capM1 ? ` · vs mês passado ${delta(x.cap || 0, x.capM1)}` : '') + (x.metaPos ? ` · pos. ${pct(x.posC || x.pos || 0, x.metaPos)}` : '');
}

// RESPOSTAS
export async function respBrasilGerot(B, filiais = null, titulo = null) {
  const G = await lerGerotMes(B, filiais); if (!G) return null;
  const x = filiais && filiais.length === 1 ? G.F[0] : G.T;
  const lista = (G.G && G.G.length) ? G.G : G.F;
  const L = [`📊 *${titulo || (filiais && filiais.length === 1 ? filiais[0] : 'Brasil — 11 filiais')}* · ${rotMes(G.mes)}`, ...linhasVendas(G, x), ...linhasPositivacao(G, x)];
  if (!(filiais && filiais.length === 1) && G.F.length > 1) { L.push('', '*Por filial / gerência (melhor ritmo primeiro):*'); for (const f of lista.slice().sort((a, b) => ((b.cap || 0) / (b.ideal || 1)) - ((a.cap || 0) / (a.ideal || 1)))) L.push(linhaFilial(f)); }
  L.push('', fonteGerot(G));
  return L.join('\n');
}
export async function respPositivacaoGerot(B, filiais = null) {
  const G = await lerGerotMes(B, filiais); if (!G) return null;
  const um = filiais && filiais.length === 1, x = um ? G.F[0] : G.T;
  const lista = (G.G && G.G.length) ? G.G : G.F;
  const L = [`👥 *Positivação — ${um ? filiais[0] : 'Brasil'}* · ${rotMes(G.mes)}`, ...linhasPositivacao(G, x)];
  if (!um && G.F.length > 1) {
    L.push('', '*Por filial / gerência (com carteira ÷ meta · vs M-1 mês inteiro):*');
    for (const f of lista.slice().sort((a, b) => ((b.posC || b.pos || 0) / (b.metaPos || 1)) - ((a.posC || a.pos || 0) / (a.metaPos || 1)))) L.push(`• *${f.filial}*: ${N(f.posC || f.pos || 0)}${f.metaPos ? ` de ${N(f.metaPos)} (${pct(f.posC || f.pos || 0, f.metaPos)})` : ''}${f.posM1 ? ` · M-1 ${N(f.posM1)} (${delta(f.posC || f.pos || 0, f.posM1)})` : ''}`);
  }
  L.push('', fonteGerot(G));
  return L.join('\n');
}
