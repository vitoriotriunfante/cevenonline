// =========================================================================
// MOTOR PRESCRITIVO DO VENDEDOR — COMEÇOU O JOGO & BOM DIA (Nível NASA)
// 16/12/2026 (Vitório: "foco 100% vendedor — sem ser chato, informação útil, precisa e mensurável"):
//   - 📝 Pedido a digitar não convertido (2+ dias sem virar pedido no Clube/Partner/Histórico)
//   - 📆 Dia da semana / Ciclo vencido sem compra no mês (ex.: "costuma comprar na quarta e ainda não comprou em dez.")
//   - 📉 Maior gap de ticket no mês atual × média dos últimos 3 meses fechados
//   - 🧺 Oportunidade +MIX cruzando o que o PRÓPRIO vendedor já vende bem (mix_vend) com o que o cliente ainda não compra (mix_rec)
//   - 🔁 Justificativas seguidas reais (2+ visitas sem pedido, excluindo Pedido a digitar convertido)
// Eficiência D1: usa APENAS índices compostos (rca IN variantes, idx_clube_just_fil_rca_dia, idx_cph_vend, ix_clube_pedido_dia,
//   idx_ceven_ped_dia_fil). Quando jogo_vendedor != 'on' e !opts.ensaio, sai imediatamente com 0 leituras extras.
// Medição: cada foco entra em jogo_focos e é avaliado por avaliaFocos às 19h15 + manhã seguinte.
// =========================================================================
import { cotaEnvio, hojeSP, N, titulo } from '../jota/base.js';
import R from '../../../public/regras.js';
import { podeVendedor, pctMetaMes } from './regra_proativo.js';

const todos = async (db, sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (e) { return []; } };
const flag = async (db, k) => { try { const r = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(k).first(); return r ? r.valor : null; } catch (e) { return null; } };
const curto = (s) => titulo(String(s || '').toLowerCase()).split(' ').filter((w, i) => w && (i === 0 || !/^(De|Da|Do|Dos|Das|E|A)$/.test(w))).slice(0, 2).join(' ');
const nomeCli = (x) => titulo(String(x.nome || x.fantasia || x.razao || '').toLowerCase()).slice(0, 34) || `Cliente #${x.cliente || '?'}`;
const sem0 = (x) => String(x || '').toUpperCase().trim();
const dias = (iso, hoje) => iso ? Math.round((Date.parse(hoje + 'T12:00:00Z') - Date.parse(String(iso).slice(0, 10) + 'T12:00:00Z')) / 864e5) : null;
const somaDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const DOW_PT = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MES_PT = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const mesCurto = (iso) => MES_PT[Math.max(0, Math.min(11, Number(String(iso).slice(5, 7)) - 1))] || 'este mês';

// Variantes de texto do RCA para bater índices TEXT (filial, rca, dia) sem CAST(rca AS INTEGER)
export function rcaVars(rca) {
  const s = String(rca == null ? '' : rca).trim();
  const n = Number(s.replace(/\D/g, ''));
  const out = new Set();
  if (s) out.add(s);
  if (Number.isFinite(n) && n > 0) {
    out.add(String(n));
    out.add(String(n).padStart(4, '0'));
  }
  return [...out];
}
const qs = (arr) => arr.map(() => '?').join(',');

// Meses fechados imediatamente anteriores ao mês de `hoje` (para média 3M justa)
function tresMesesAnteriores(hoje) {
  const y = Number(hoje.slice(0, 4)), m = Number(hoje.slice(5, 7));
  const out = [];
  for (let i = 1; i <= 3; i++) {
    let yy = y, mm = m - i;
    while (mm <= 0) { mm += 12; yy--; }
    out.push(`${yy}-${String(mm).padStart(2, '0')}`);
  }
  return out;
}

const FOCOS_MAX = 5;

export async function montaJogo(db, v, hoje, mix = null, comFocos = false, opts = {}) {
  const fil = String(v.filial || '').toUpperCase().trim();
  const rvs = rcaVars(v.rca);
  if (!fil || !rvs.length) return null;
  const rQ = qs(rvs);
  const modo = opts.modo || 'jogo';

  // 1) ROTA DE HOJE (rota_planejada -> fallback cv_roteiro -> fallback carteira ativa no modo bomdia)
  let rota = await todos(db, `SELECT cliente, nome, cnpj, ult_compra FROM rota_planejada WHERE dia = ? AND filial = ? AND rca IN (${rQ})`, hoje, fil, ...rvs);
  let origemRota = 'rota';
  if (!rota.length) {
    const cr = await todos(db, `SELECT cliente, COALESCE(NULLIF(fantasia,''), NULLIF(razao,''), nome) AS nome, cnpj, NULL AS ult_compra FROM cv_roteiro WHERE dia = ? AND filial = ? AND rca IN (${rQ})`, hoje, fil, ...rvs);
    if (cr.length) rota = cr;
  }
  if (!rota.length && modo === 'bomdia') {
    const cart = await todos(db, `SELECT cliente, COALESCE(NULLIF(fantasia,''), razao) AS nome, cnpj, NULL AS ult_compra FROM clube_carteira_cliente WHERE filial = ? AND rca IN (${rQ}) LIMIT 120`, fil, ...rvs);
    if (cart.length) { rota = cart; origemRota = 'carteira'; }
  }

  // Em paralelo (todas indexadas!): check-ins hoje, justificativas 45d, histórico 130d do vendedor, pedidos Clube/Partner 50d
  const d45 = somaDias(hoje, -45), d50 = somaDias(hoje, -50), d130 = somaDias(hoje, -130);
  const [ckRows, J, HX, PC, PP] = await Promise.all([
    opts.incluirJaVisitados ? Promise.resolve([]) : todos(db, `SELECT DISTINCT cliente FROM cv_checkin WHERE dia = ? AND filial = ? AND rca IN (${rQ})`, hoje, fil, ...rvs),
    todos(db, `SELECT cliente, dia, motivo, COALESCE(NULLIF(fantasia,''), razao) AS nome FROM cv_justificativa WHERE filial = ? AND rca IN (${rQ}) AND dia >= ? AND dia < ? ORDER BY dia DESC`, fil, ...rvs, d45, hoje),
    todos(db, `SELECT codigo_cliente, cnpj, dia, dow, valor FROM cliente_pedido_hist WHERE filial = ? AND vendedor_id IN (${rQ}) AND dia >= ?`, fil, ...rvs, d130),
    todos(db, `SELECT cliente, dia, total AS valor FROM cv_pedido WHERE dia >= ? AND filial = ? AND rca IN (${rQ}) AND COALESCE(excluido, 0) = 0`, d50, fil, ...rvs),
    todos(db, `SELECT codigo_cliente AS cliente, dia, valor_digitado AS valor FROM ceven_api_pedidos WHERE dia >= ? AND filial = ? AND vendedor_id IN (${rQ})`, d50, fil, ...rvs),
  ]);

  const jaVisitou = new Set(ckRows.map((x) => String(x.cliente)));
  const R0 = rota.filter((c) => !jaVisitou.has(String(c.cliente)));

  // Se o vendedor não tem rota hoje (ex.: rota ainda não carregou ou já visitou tudo), no modo 'bomdia' ainda montamos focos da carteira/PAD/histórico
  const pool = R0.length ? R0 : (modo === 'bomdia' ? rota : []);
  if (!pool.length && !J.length && !HX.length) return null;

  const novo = montaFocosPrescritivos({ v, fil, hoje, mix, mixVend: opts.mixVend || null, rota, R0: pool, origemRota, modo, J, HX, PC, PP });
  if (novo) return comFocos ? novo : novo.texto;
  return null;
}

function montaFocosPrescritivos({ v, hoje, mix, mixVend, rota, R0, origemRota, modo, J, HX, PC, PP }) {
  const mesAtual = hoje.slice(0, 7);
  const m3Set = new Set(tresMesesAnteriores(hoje));
  const dowHoje = new Date(hoje + 'T12:00:00Z').getUTCDay();
  const diaSemTxt = DOW_PT[dowHoje] || 'hoje';
  const mesTxt = mesCurto(hoje);
  const R$ = (x) => 'R$ ' + N(Math.round(Number(x) || 0));

  // Mapas auxiliares por cliente e por CNPJ
  const cliInfo = new Map();
  const cnpjParaCli = new Map();
  for (const c of [...rota, ...R0]) {
    const id = String(c.cliente || '').trim(); if (!id) continue;
    const cnpj = String(c.cnpj || '').replace(/\D/g, '');
    cliInfo.set(id, { cliente: id, nome: nomeCli(c), cnpj, ult_compra: c.ult_compra || null, naRota: R0.some((r) => String(r.cliente) === id) });
    if (cnpj) cnpjParaCli.set(cnpj, id);
  }
  for (const j of J) {
    const id = String(j.cliente || '').trim();
    if (id && !cliInfo.has(id)) cliInfo.set(id, { cliente: id, nome: nomeCli({ cliente: id, nome: j.nome }), cnpj: '', ult_compra: null, naRota: false });
  }

  // Estatísticas por cliente (ciclo, dia da semana, média 3M fechados, faturado/digitado no mês atual, datas de pedido)
  const stats = new Map();
  const getSt = (id) => {
    let s = stats.get(id);
    if (!s) {
      s = { diasSet: new Set(), dowHojeN: 0, m3Tot: 0, m3Meses: new Set(), mesAtualVal: 0, mesAtualPed: 0, pedHoje: false, ultDia: null, primDia: null, totalVal: 0, totalPed: 0 };
      stats.set(id, s);
    }
    return s;
  };
  const registraPed = (id, diaRaw, valRaw, dowRaw, contarValorMes = true) => {
    if (!id || !diaRaw) return;
    const d = String(diaRaw).slice(0, 10), m = d.slice(0, 7), val = Number(valRaw) || 0;
    const s = getSt(id);
    const novoDia = !s.diasSet.has(d);
    s.diasSet.add(d);
    if (!s.ultDia || d > s.ultDia) s.ultDia = d;
    if (!s.primDia || d < s.primDia) s.primDia = d;
    if (d === hoje) s.pedHoje = true;
    const dw = dowRaw != null && dowRaw !== '' ? Number(dowRaw) : new Date(d + 'T12:00:00Z').getUTCDay();
    if (novoDia && dw === dowHoje) s.dowHojeN++;
    if (m3Set.has(m)) { s.m3Tot += val; s.m3Meses.add(m); }
    if (m === mesAtual && contarValorMes) { s.mesAtualVal += val; s.mesAtualPed++; }
    if (val > 0) { s.totalVal += val; s.totalPed++; }
  };

  const hxChaveDia = new Set();
  for (const h of HX) {
    const cnpj = String(h.cnpj || '').replace(/\D/g, '');
    const id = String(h.codigo_cliente || '').trim() || cnpjParaCli.get(cnpj) || '';
    if (!id) continue;
    if (!cliInfo.has(id) && cnpj) cliInfo.set(id, { cliente: id, nome: `Cliente #${id}`, cnpj, ult_compra: null, naRota: false });
    if (cnpj && cliInfo.has(id) && !cliInfo.get(id).cnpj) cliInfo.get(id).cnpj = cnpj;
    hxChaveDia.add(`${id}|${String(h.dia).slice(0, 10)}`);
    registraPed(id, h.dia, h.valor, h.dow, true);
  }
  for (const p of [...PC, ...PP]) {
    const id = String(p.cliente || '').trim();
    const d = String(p.dia || '').slice(0, 10);
    if (!id || !d) continue;
    // Evita dupla contagem no valor do mês se já entrou pelo histórico no mesmo dia
    const jaNoHx = hxChaveDia.has(`${id}|${d}`);
    registraPed(id, d, jaNoHx ? 0 : p.valor, null, !jaNoHx);
  }

  const virou = (id, diaJust) => {
    const s = stats.get(id); if (!s) return false;
    const lim = somaDias(diaJust, 5);
    for (const d of s.diasSet) if (d >= diaJust && d <= lim) return true;
    return false;
  };
  const JJ = new Map();
  for (const j of J) { const k = String(j.cliente || '').trim(); if (!k) continue; if (!JJ.has(k)) JJ.set(k, []); JJ.get(k).push(j); }
  const ehPAD = (m) => /PEDIDO\s*A\s*DIGITAR/i.test(String(m || ''));
  const reais = (k) => (JJ.get(k) || []).filter((j) => !(ehPAD(j.motivo) && virou(k, j.dia)));
  const seguidas = (k) => {
    let n = 0; const s = stats.get(k);
    for (const j of reais(k)) {
      if (s && [...s.diasSet].some((d) => d > j.dia)) break;
      n++;
    }
    return n;
  };

  // SKUs que o PRÓPRIO vendedor já vende bem (mix_vend/<FIL>.json -> vend[rca].comp = { cod: nClientes })
  const rcaNum = String(Number(v.rca) || v.rca);
  const vComp = (mixVend && ((mixVend[rcaNum] && mixVend[rcaNum].comp) || (mixVend[String(v.rca)] && mixVend[String(v.rca)].comp))) || {};
  const skusDoVendedor = (c) => {
    const cnpj = String(c.cnpj || '').replace(/\D/g, '');
    const m = mix && cnpj ? mix[cnpj] : null;
    if (!m || !Array.isArray(m.rec) || !m.rec.length) return null;
    const vis = new Set();
    const itens = m.rec.filter((p) => { const k = sem0(p[1]); if (vis.has(k)) return false; vis.add(k); return true; })
      .map((p) => ({ cod: String(p[0]), nome: titulo(String(p[1] || '').toLowerCase()), pct: Math.round(Number(p[3]) || 0), vendCli: Number(vComp[String(p[0])]) || 0 }))
      .sort((a, b) => (b.vendCli > 0 ? 1 : 0) - (a.vendCli > 0 ? 1 : 0) || b.vendCli - a.vendCli || b.pct - a.pct);
    return { tipo: String(m.a || 'clientes').toLowerCase(), itens, temProprio: itens.some((x) => x.vendCli >= 2) };
  };

  const usados = new Set(), F = [];
  const add = (c, tipo, linha, objetivo, produtos = null) => {
    const id = String(c.cliente);
    if (usados.has(id) || F.length >= FOCOS_MAX) return;
    usados.add(id);
    F.push({ cliente: id, nome: c.nome || nomeCli(c), cnpj: String(c.cnpj || '').replace(/\D/g, ''), tipo, linha, objetivo, produtos });
  };

  const candidatosRota = R0.map((c) => cliInfo.get(String(c.cliente))).filter(Boolean);

  // PILAR 1: 📝 PEDIDO A DIGITAR NÃO CONVERTIDO (há 2+ dias, priorizando quem está na rota hoje, depois carteira recente)
  const padCands = [];
  for (const [id, lista] of JJ) {
    const u = lista[0];
    if (!u || !ehPAD(u.motivo) || virou(id, u.dia)) continue;
    const dd = dias(u.dia, hoje);
    if (dd == null || dd < 2 || dd > 21) continue;
    const info = cliInfo.get(id) || { cliente: id, nome: nomeCli({ cliente: id, nome: u.nome }), cnpj: '', naRota: false };
    padCands.push({ info, u, dd });
  }
  padCands.sort((a, b) => (b.info.naRota ? 1 : 0) - (a.info.naRota ? 1 : 0) || a.dd - b.dd);
  for (const x of padCands.slice(0, 2)) {
    const dt = `${x.u.dia.slice(8, 10)}/${x.u.dia.slice(5, 7)}`;
    add(x.info, 'pedido_a_digitar', `📝 *${x.info.nome}* (#${x.info.cliente}): em *${dt}* você justificou _"pedido a digitar"_ e o pedido ainda *não entrou* (${x.dd}d). Confirme e digite hoje.`, 'fechar pedido a digitar');
  }

  // PILAR 2: 📆 COMPRA NESTE DIA DA SEMANA OU ATRASO NO CICLO (sem compra no mês, pesado por ticket 3M)
  const semMes = candidatosRota.filter((c) => !usados.has(c.cliente)).map((c) => {
    const s = stats.get(c.cliente);
    if (s && (s.mesAtualPed > 0 || s.pedHoje)) return null;
    const ult = (s && s.ultDia) || (c.ult_compra ? String(c.ult_compra).slice(0, 10) : null);
    const dSem = ult ? dias(ult, hoje) : null;
    const nDias = s ? s.diasSet.size : 0;
    const ciclo = s && nDias >= 2 ? Math.max(7, Math.round(dias(s.primDia, s.ultDia) / (nDias - 1))) : null;
    const atraso = dSem != null && ciclo ? dSem - ciclo : null;
    const media3m = s && s.m3Meses.size ? s.m3Tot / s.m3Meses.size : 0;
    const tk = s && s.totalPed ? s.totalVal / s.totalPed : media3m;
    const dowN = s ? s.dowHojeN : 0;
    const score = (dowN >= 2 ? 1.6 : 1) * Math.max(tk, 150) * (atraso != null && atraso > 0 ? 1 + atraso / ciclo : 1);
    return { c, dSem, ciclo, atraso, media3m, tk, dowN, score };
  }).filter((x) => x && (x.dowN >= 2 || (x.dSem != null && x.dSem <= 365 && x.atraso != null && x.atraso > 0) || (x.media3m >= 300)))
    .sort((a, b) => (b.dowN >= 2 ? 1 : 0) - (a.dowN >= 2 ? 1 : 0) || b.score - a.score);

  const maxSemMes = F.length >= 2 ? 1 : 2;
  for (const x of semMes.slice(0, maxSemMes)) {
    const mx = skusDoVendedor(x.c);
    const fmtSku = (p) => `*${p.nome}*${p.vendCli >= 3 ? ` (${p.vendCli} clientes seus compram)` : ''}`;
    const dicaMix = mx && mx.itens.length ? ` Leve ${fmtSku(mx.itens[0])}${mx.itens[1] ? ` e *${mx.itens[1].nome}*` : ''}.` : '';
    if (x.dowN >= 2) {
      add(x.c, 'dia_semana', `📆 *${x.c.nome}* (#${x.c.cliente}): costuma comprar na *${diaSemTxt}* (${x.dowN}x nos últimos meses) e ainda *não comprou em ${mesTxt}*${x.media3m >= 100 ? ` (média ${R$(x.media3m)}/mês)` : ''}.${dicaMix}`, 'positivar cliente do dia');
    } else if (x.ciclo && x.atraso > 0) {
      add(x.c, 'atraso', `⏳ *${x.c.nome}* (#${x.c.cliente}): compra a cada *~${N(x.ciclo)}d*, está há *${N(x.dSem)}d* sem pedido${x.media3m >= 100 ? ` (média ${R$(x.media3m)}/mês)` : x.tk >= 100 ? ` (ticket ${R$(x.tk)})` : ''}.${dicaMix}`, 'pedido hoje');
    } else {
      add(x.c, 'sem_mes', `🎯 *${x.c.nome}* (#${x.c.cliente}): média de *${R$(x.media3m)}/mês* nos últimos 3M e ainda *sem compra em ${mesTxt}*.${dicaMix}`, 'positivar cliente 3M');
    }
  }

  // PILAR 3: 📉 MAIOR GAP DE TICKET (mês atual × média dos últimos 3 meses)
  const gaps = candidatosRota.filter((c) => !usados.has(c.cliente)).map((c) => {
    const s = stats.get(c.cliente); if (!s || !s.m3Meses.size) return null;
    const media3m = s.m3Tot / Math.max(1, s.m3Meses.size);
    const atual = s.mesAtualVal || 0;
    const gap = media3m - atual;
    if (media3m < 350 || gap < 250 || atual >= media3m * 0.72) return null;
    return { c, media3m, atual, gap };
  }).filter(Boolean).sort((a, b) => b.gap - a.gap);

  if (gaps.length && F.length < FOCOS_MAX) {
    const g = gaps[0];
    const mx = skusDoVendedor(g.c);
    const sug = mx && mx.itens.length ? ` Complete com *${mx.itens[0].nome}*${mx.itens[1] ? ` + *${mx.itens[1].nome}*` : ''}.` : '';
    add(g.c, 'gap_ticket', `📉 *${g.c.nome}* (#${g.c.cliente}): média de *${R$(g.media3m)}/mês* (3M) e está em *${g.atual > 0 ? R$(g.atual) : 'R$ 0'}* em ${mesTxt} (*gap de ${R$(g.gap)}*).${sug}`, 'recuperar gap de ticket', mx ? mx.itens.slice(0, 2).map((p) => p.cod) : null);
  }

  // PILAR 4: 🧺 OPORTUNIDADE +MIX COM O QUE O PRÓPRIO VENDEDOR JÁ VENDE BEM
  // Olha rota primeiro; se rota não tiver +MIX, busca na carteira inteira do vendedor (modo bomdia)
  const mixPool = [...candidatosRota, ...(modo === 'bomdia' ? [...cliInfo.values()].filter((c) => !c.naRota) : [])];
  const mixCands = mixPool.filter((c) => !usados.has(c.cliente)).map((c) => {
    const mx = skusDoVendedor(c); if (!mx) return null;
    const s = stats.get(c.cliente);
    const media3m = s && s.m3Meses.size ? s.m3Tot / s.m3Meses.size : 0;
    const topV = mx.itens[0] ? mx.itens[0].vendCli : 0;
    return { c, mx, media3m, score: (c.naRota ? 10000 : 0) + (mx.temProprio ? 5000 : 0) + topV * 80 + media3m };
  }).filter(Boolean).sort((a, b) => b.score - a.score);

  if (mixCands.length && F.length < FOCOS_MAX) {
    const y = mixCands[0], top = y.mx.itens.slice(0, 3);
    const listaSku = top.map((p) => `*${p.nome}* (cód. ${p.cod}${p.vendCli >= 2 ? `, você vende em ${p.vendCli} clientes` : p.pct ? `, ${p.pct}% dos ${y.mx.tipo} compram` : ''})`).join(', ');
    add(y.c, 'mix', `🧺 *${y.c.nome}* (#${y.c.cliente}) (+MIX): oportunidade do que você já vende bem e ele ainda não compra → ${listaSku}.`, 'vender 1+ item +MIX', top.map((p) => p.cod));
  }

  // PILAR 5: 🔁 JUSTIFICATIVAS SEGUIDAS REAIS (2+ visitas sem pedido)
  if (F.length < FOCOS_MAX) {
    const js = candidatosRota.filter((c) => !usados.has(c.cliente) && seguidas(c.cliente) >= 2)
      .sort((a, b) => seguidas(b.cliente) - seguidas(a.cliente))[0];
    if (js) {
      const nSeg = seguidas(js.cliente), L2 = reais(js.cliente).slice(0, nSeg);
      const mots = [...new Set(L2.map((j) => String(j.motivo || '').toLowerCase()))].slice(0, 2).join(', ');
      add(js, 'justificativas', `🔁 *${js.nome}* (#${js.cliente}): *${N(nSeg)} visitas seguidas sem pedido* (${mots}). Hoje é dia de destravar.`, 'virar pedido após justificativas');
    }
  }

  // Se ainda temos < 3 focos e há mais oportunidades +MIX ou gap de ticket na rota, completa até 3
  for (const y of mixCands.slice(1)) {
    if (F.length >= 3) break;
    if (usados.has(y.c.cliente)) continue;
    const top = y.mx.itens.slice(0, 2);
    add(y.c, 'mix', `🧺 *${y.c.nome}* (#${y.c.cliente}) (+MIX): leve ${top.map((p) => `*${p.nome}* (cód. ${p.cod}${p.vendCli >= 2 ? `, ${p.vendCli} clientes seus compram` : ''})`).join(' e ')}.`, 'vender 1+ item +MIX', top.map((p) => p.cod));
  }

  const L = F.slice(0, FOCOS_MAX);
  if (!L.length) return null;

  const escopoTxt = origemRota === 'rota'
    ? `Sua rota de hoje tem *${N(rota.length)} clientes*.`
    : `Prioridades da sua carteira para hoje:`;
  const texto = [
    `⚽ *Começou o jogo, ${curto(v.nome)}!*`,
    `${escopoTxt} *${L.length} foco${L.length > 1 ? 's' : ''} de maior retorno* (eu confiro o resultado no fim do dia):`,
    '',
    ...L.map((f) => f.linha),
    '',
    '🎯 _Me mande o código de qualquer cliente para a ficha completa ou escreva *oferecer <código>* para abrir o +MIX. Bom jogo!_',
  ].join('\n');

  return { texto, focos: L, origemRota, totalRota: rota.length };
}

// 22/12/2026: desde 19/12 nada era conferido (o relatorio noturno nao rodou e ele so reavaliava o ULTIMO dia). Confere todo dia dos ultimos 7
// ainda sem avaliacao ou avaliado no proprio dia (de novo no dia seguinte, quando o Partner ja chegou). Leve: dezenas de focos por dia.
export async function avaliaPendentes(db, hoje) {
  const d7 = new Date(Date.parse(hoje + 'T12:00:00Z') - 7 * 864e5).toISOString().slice(0, 10);
  const D = await todos(db, "SELECT DISTINCT dia FROM jogo_focos WHERE dia >= ? AND dia < ? AND (avaliado_em IS NULL OR date(avaliado_em, '-3 hours') <= dia)", d7, hoje);
  for (const d of D) await avaliaFocos(db, d.dia);
  return D.map((d) => d.dia);
}
// MONITORAMENTO dos focos: visitou? pedido? R$? vendeu item sugerido? (roda 19h15 e de novo na manhã seguinte)
export async function avaliaFocos(db, dia) {
  const F = await todos(db, 'SELECT filial, rca, cliente, cnpj, tipo, produtos FROM jogo_focos WHERE dia = ?', dia);
  for (const f of F) {
    const vis = await todos(db, 'SELECT 1 FROM cv_checkin WHERE dia = ? AND filial = ? AND cliente = ? LIMIT 1', dia, f.filial, f.cliente);
    const pc = await todos(db, 'SELECT SUM(total) v, COUNT(*) n FROM cv_pedido WHERE dia = ? AND filial = ? AND cliente = ? AND COALESCE(excluido, 0) = 0', dia, f.filial, f.cliente);
    const pp = await todos(db, 'SELECT numero, valor_digitado v FROM ceven_api_pedidos WHERE dia = ? AND filial = ? AND codigo_cliente = ?', dia, f.filial, f.cliente);
    const ped = Number((pc[0] || {}).n) > 0 || pp.length > 0, valor = Math.max(Number((pc[0] || {}).v) || 0, pp.reduce((a, x) => a + (Number(x.v) || 0), 0));
    let sug = null;
    if (f.tipo === 'mix' && f.produtos) {
      const prods = String(f.produtos).split(',').filter(Boolean); sug = 0;
      if (pp.length && prods.length) {
        const it = await todos(db, `SELECT COUNT(DISTINCT codigo_produto) n FROM ceven_api_pedidos_itens WHERE dia = '${String(dia).replace(/[^\d-]/g, '')}' AND filial = ? AND numero IN (${pp.map((x) => `'${String(x.numero).replace(/\D/g, '')}'`).join(',')}) AND codigo_produto IN (${prods.map((p) => `'${p.replace(/\D/g, '')}'`).join(',')})`, f.filial);
        sug = Number((it[0] || {}).n) || 0;
      }
    }
    const ok = f.tipo === 'mix' ? (sug || 0) > 0 : ped;
    await db.prepare("UPDATE jogo_focos SET visitou = ?, pedido = ?, valor = ?, vendeu_sug = ?, cumpriu = ?, avaliado_em = datetime('now') WHERE dia = ? AND filial = ? AND rca = ? AND cliente = ?")
      .bind(vis.length ? 1 : 0, ped ? 1 : 0, valor, sug, ok ? 1 : 0, dia, f.filial, f.rca, f.cliente).run().catch(() => {});
  }
  return F.length;
}
export const DDL_FOCOS = 'CREATE TABLE IF NOT EXISTS jogo_focos (dia TEXT NOT NULL, filial TEXT NOT NULL, rca TEXT NOT NULL, cliente TEXT NOT NULL, celular TEXT, nome TEXT, cnpj TEXT, tipo TEXT, objetivo TEXT, produtos TEXT, visitou INTEGER, pedido INTEGER, valor REAL, vendeu_sug INTEGER, cumpriu INTEGER, avaliado_em TEXT, PRIMARY KEY (dia, filial, rca, cliente))';

// Grava focos prescritivos (tanto do Começou o jogo quanto do Bom dia) para medição real às 19h15
// 22/12/2026 (Vitorio: 'o que me diz sobre essa tela?'): 67 dos focos de 17-22/12 eram da auditoria automatica (celular 55000...) e do numero de teste
// (Tamara TCV 352 pelo celular do Vitorio) e entravam no '% cumpridos'. Foco so nasce para o celular REAL do vendedor.
export const celularDeTeste = (cel) => { const c = String(cel || '').replace(/\D/g, ''); return !c || /^55000/.test(c) || ['554187525605', '5566996389884'].includes(c); };
export async function gravaFocos(db, dia, v, celular, focos) {
  if (!db || !Array.isArray(focos) || !focos.length || celularDeTeste(celular)) return;
  await db.prepare(DDL_FOCOS).run().catch(() => {});
  for (const f of focos) {
    await db.prepare('INSERT OR IGNORE INTO jogo_focos (dia, filial, rca, cliente, celular, nome, cnpj, tipo, objetivo, produtos) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(dia, String(v.filial), String(Number(v.rca) || v.rca), f.cliente, celular || null, f.nome, f.cnpj, f.tipo, f.objetivo, f.produtos ? f.produtos.join(',') : null).run().catch(() => {});
  }
}

// RAMPA progressiva anti-spam (cresce só se 0 erro/bloqueio e 30%+ resposta)
const POR_RODADA = 12;
async function rampaDoDia(db, hoje) {
  let cfg = { base: 20, max: 200 }; try { cfg = { ...cfg, ...JSON.parse((await flag(db, 'jogo_rampa')) || '{}') }; } catch (e) {}
  const H = await todos(db, "SELECT dia, COUNT(*) n, SUM(status = 'ENVIADO') ok, SUM(status IN ('ERRO','BLOQUEADO_COTA')) ruim, SUM(CASE WHEN status = 'ENVIADO' AND EXISTS (SELECT 1 FROM bot_msgs m WHERE m.celular = jogo_envios.celular AND m.direcao = 'in' AND m.quando >= jogo_envios.em) THEN 1 ELSE 0 END) resp FROM jogo_envios WHERE dia < ? GROUP BY 1 ORDER BY 1 DESC LIMIT 1", hoje);
  const u = H[0]; let tam = cfg.base;
  if (u) {
    const ult = await todos(db, "SELECT valor FROM config_flags WHERE chave = 'jogo_rampa_tam'"); const ant = Number(ult[0] && ult[0].valor) || cfg.base;
    const taxa = Number(u.ok) ? Number(u.resp) / Number(u.ok) : 0;
    tam = Number(u.ruim) > 0 ? Math.max(cfg.base, Math.floor(ant / 2)) : taxa >= 0.3 ? Math.min(cfg.max, ant * 2) : ant;
    if (!(await todos(db, "SELECT 1 FROM config_flags WHERE chave = 'jogo_rampa_dia' AND valor = ?", hoje)).length) {
      await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('jogo_rampa_tam', ?)").bind(String(tam)).run().catch(() => {});
      await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('jogo_rampa_dia', ?)").bind(hoje).run().catch(() => {});
    } else tam = ant;
    return { hoje: tam, ontem: { dia: u.dia, enviados: Number(u.ok), responderam: Number(u.resp), taxa: Math.round(taxa * 100), problemas: Number(u.ruim) } };
  }
  return { hoje: tam, ontem: null };
}

async function canaisGestao(db) {
  const M = new Map();
  try {
    const g = JSON.parse((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()).conteudo_json);
    for (const [f, L] of Object.entries(g.filiais || {})) for (const v of L || []) M.set(f + '|' + String(Number(v.rca) || v.rca), String(v.canal || '').toUpperCase());
  } catch (e) {}
  return M;
}
const varejo = (M, f, r) => { const c = M.get(f + '|' + String(Number(r) || r)); return c == null ? true : R.ehVarejo(c); };

async function lerJsonMix(env, opts, pasta, fil) {
  if (opts.origin) {
    try {
      const q = new Request(`${opts.origin}/${pasta}/${fil}.json`);
      const r = env.ASSETS ? await env.ASSETS.fetch(q) : await fetch(q);
      if (r.ok) return await r.json();
    } catch (e) {}
  }
  try {
    const gr = await fetch(`https://raw.githubusercontent.com/vitoriotriunfante/cevenonline/main/public/${pasta}/${fil}.json`, { headers: { 'User-Agent': 'ceven-jogo' }, signal: AbortSignal.timeout(6000) });
    if (gr.ok) return await gr.json();
  } catch (e) {}
  return null;
}

export async function rodarJogo(env, opts = {}) {
  const db = env.DB, hoje = opts.dia || hojeSP();
  const ligado = (await flag(db, 'jogo_vendedor')) === 'on' && !opts.ensaio;
  // 16/12/2026 (custo D1): quando jogo_vendedor = 'off' e não é ensaio explícito (?jogo=1), sai já com ZERO varredura!
  if (!ligado && !opts.ensaio) return { dia: hoje, ligado: false, pulado: 'jogo_vendedor desligado' };

  const mixCache = {}, vendCache = {};
  const mixDe = async (fil) => { if (!(fil in mixCache)) { const j = await lerJsonMix(env, opts, 'mix_rec', fil); mixCache[fil] = (j && j.clientes) || null; } return mixCache[fil]; };
  const mixVendDe = async (fil) => { if (!(fil in vendCache)) { const j = await lerJsonMix(env, opts, 'mix_vend', fil); vendCache[fil] = (j && j.vend) || null; } return vendCache[fil]; };

  await db.prepare('CREATE TABLE IF NOT EXISTS jogo_envios (dia TEXT NOT NULL, celular TEXT NOT NULL, filial TEXT, rca TEXT, status TEXT, texto TEXT, em TEXT, PRIMARY KEY (dia, celular))').run().catch(() => {});
  const piloto = String((await flag(db, 'jogo_piloto')) || 'ativos'), lista = piloto === 'ativos' ? null : new Set(piloto.split(',').map((s) => s.trim().toUpperCase()));
  const V = await todos(db, `SELECT c.celular, c.nome, c.filial, c.rca, (SELECT COUNT(*) FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in' AND m.quando >= datetime('now', '-30 days')) msgs FROM bot_contatos c WHERE c.papel = 'vendedor' AND COALESCE(c.situacao, CASE WHEN c.ativo = 1 THEN 'ativo' END) = 'ativo' AND c.rca IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vendedor_pj p WHERE p.ativo = 1 AND p.filial = c.filial AND p.rca = CAST(c.rca AS INTEGER))
    AND (SELECT COUNT(*) FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in' AND m.quando >= datetime('now', '-30 days')) >= 3 ORDER BY msgs DESC`);
  // 18/12/2026 (Vitorio: 'nao temos muito mais vendedores que estao piores?'): pior % da meta do mes recebe primeiro
  const PM = await pctMetaMes(db), pm = (v) => { const x = PM.get(`${String(v.filial).toUpperCase()}|${Number(v.rca)}`); return x == null ? 9 : x; };
  V.sort((a, b) => pm(a) - pm(b));
  const ramp = opts.ensaio ? null : await rampaDoDia(db, hoje), quota = ramp ? ramp.hoje : Infinity;
  const elegiveis = new Set(V.slice(0, quota).map((v) => v.celular));
  const C = new Set((await todos(db, 'SELECT DISTINCT filial, CAST(rca AS INTEGER) r FROM cv_checkin WHERE dia = ?', hoje)).map((x) => `${x.filial}|${x.r}`));
  const CAN = await canaisGestao(db);
  const ja = new Set((await todos(db, 'SELECT celular FROM jogo_envios WHERE dia = ? AND status = \'ENVIADO\'', hoje)).map((x) => x.celular));
  const out = { dia: hoje, ligado, candidatos: 0, enviados: 0, amostras: [] };

  for (const v of V) {
    const k = `${v.filial}|${Number(v.rca)}`;
    if (lista && !lista.has(k)) continue;
    if (!varejo(CAN, v.filial, v.rca)) continue;
    if (!opts.ensaio && !elegiveis.has(v.celular)) continue;
    if (ligado && out.enviados >= POR_RODADA) break;
    if (!ligado && out.amostras.length >= (opts.max || 5)) break;
    if (!opts.ensaio && (!C.has(k) || ja.has(v.celular))) continue;
    out.candidatos++;
    const mj = await montaJogo(db, v, hoje, await mixDe(v.filial), true, { mixVend: await mixVendDe(v.filial) });
    if (!mj) continue;
    const t = mj.texto;
    if (!ligado) { out.amostras.push({ vendedor: `${v.filial} ${v.rca} ${v.nome}`, texto: t, focos: mj.focos.length }); continue; }
    // regra unica do vendedor (PJ nunca, 07:50 local, 1 por dia): barrado fica ADIADO com o motivo e volta na proxima rodada
    const pode = await podeVendedor(db, { celular: v.celular, filial: v.filial, rca: v.rca, tipo: 'abertura' });
    let motivo = pode.ok ? null : pode.motivo;
    const cota = pode.ok ? await cotaEnvio(env, v.celular, { manual: true }) : { ok: false }; let st = pode.ok ? 'BLOQUEADO_COTA' : 'ADIADO';
    if (pode.ok && !cota.ok) motivo = 'cota do dia (wa_teto) esgotada';
    if (cota.ok) {
      const cfg = env.EVO_URL && env.EVO_KEY ? R.evoCfg(env) : null;
      const rt = cfg ? await R.enviarTexto(cfg, v.celular, t) : { ok: false };
      st = rt && rt.ok ? 'ENVIADO' : (rt && /^trava/.test(String(rt.erro || '')) ? 'ADIADO' : 'ERRO'); if (st !== 'ENVIADO') motivo = String((rt && rt.erro) || 'falha no envio').slice(0, 160);
      if (st === 'ENVIADO') await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'jogo')").bind(v.celular, v.nome, t.slice(0, 2500)).run().catch(() => {});
    }
    await db.prepare("INSERT OR REPLACE INTO jogo_envios (dia, celular, filial, rca, status, texto, em, motivo) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?)").bind(hoje, v.celular, v.filial, String(v.rca), st, t.slice(0, 1500), motivo).run().catch(() => {});
    if (st === 'ENVIADO') {
      await gravaFocos(db, hoje, v, v.celular, mj.focos);
      out.enviados++;
      await new Promise((r) => setTimeout(r, 4000 + Math.random() * 5000));
    } else if (st === 'ADIADO' && /90 s/.test(motivo || '')) break; // fila: o proximo sai na proxima rodada (90 s entre proativas)
  }
  out.rampa = ramp;
  return out;
}
