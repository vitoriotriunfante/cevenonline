// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/jota/respostas/momentos.js
// O QUE E: os 3 MOMENTOS DO DIA do vendedor (proposta do diretor, 10/11/2026; estudo em docs/ESTUDO_3_MOMENTOS_JOTA.md; Vitorio 11/11: 'comecar com todos').
//   O vendedor cumprimenta ("bom dia", "oi Jota", "boa tarde") e o Jota responde o momento certo, escolhido pelo ESTADO DA ROTA (e pelo relogio):
//   ☀️ PLANO DO DIA  — 4 indicadores (faturamento, positivacao, mix, recorrencia) + 5 clientes de foco da rota de hoje
//   🍽️ MEIO DO DIA   — o que fez de manha, quantos dos 5 de foco ja compraram, o que falta para a tarde
//   🌙 FECHAMENTO    — visitas, tempo em rota, positivacao, vendido, +MIX, foco que virou pedido, Liga
// REGRAS: tudo do D1 (base unica); nunca inventa (sem dado = nao mostra a linha); maximo ~12 linhas; 1 dica de acao; tom de colega de equipe;
//   8 versoes de abertura/fechamento por momento (antispam: a estrutura muda, nao so o nome); a versao muda todo dia para o mesmo vendedor.
//   Os 5 de foco sao fixados na 1a resposta do dia (jota_foco_dia) para o meio do dia e o fechamento medirem quantos viraram pedido.
//   Chave de desligar: config_flags 'jota_momentos' = 'off' -> volta a saudacao de antes (menu).
// =========================================================================
import { FILIAIS, N, R$, hojeSP, titulo, diasUteisRestantes, vn } from '../base.js';
import { FILIAIS_DUPLAS, chaveGerencia, gerenciaDeRca, mapaGrupoGestao } from '../escopo.js';
import { lerGerotMes } from './gerot_painel.js';
import { semCompraNaRota } from './rota.js';
// 18/11/2026: VISITA NA ROTA = a conta do Clube: check-in OU justificativa OU pedido do Clube no cliente (API 268: 4 visitas = 4 pedidos, nenhum check-in)
const visitouC = (c) => minHM(c.checkin_horario) != null || /VISITADO|JUSTIFICADO|POSITIVADO|EFETIVADO/i.test(String(c.status || ''));
import { posGerotFiliais } from './resumo.js';
import { diasUteisMes } from './gestao.js';
import { diasUteis as diasUteisGerot } from '../../fatos/dias.js';

const hhmm = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const minHM = (s) => { const m = String(s || '').match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const fmtMin = (m) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
const pc = (a, b) => (b ? (a / b * 100).toFixed(1).replace('.', ',') + '%' : '—');
const nomeLimpo = (raw, fb = 'parceiro') => {
  const tokens = String(raw || '').replace(/^CLT\s*-?\s*/i, '').trim().split(/\s+/).filter((w) => w && !/^(RCA|ANALISTA|GERENTE|SUPERVISOR|PROMOTOR|VENDEDOR|VENDEDORA|DE|DA|DO|DOS|DAS|E)$/i.test(w) && !/^\d+$/.test(w));
  return tokens[0] ? titulo(tokens[0]) : fb;
};
const nome1 = (v) => nomeLimpo(v && v.nome, 'parceiro');
const limpaNomeCli = (raw) => {
  let s = String(raw || '').replace(/\b\d{2,3}[\.\s]\d{3}[\.\s]\d{3}[\/\-\s]?\d{2,4}[\-\s]?\d{0,2}\b/g, '').replace(/\b\d{8,14}\b/g, '').replace(/\s+/g, ' ').trim();
  if (!s || /^(N\/D|ND|NULL|UNDEFINED|-|\.+)$/i.test(s)) return '';
  return titulo(s);
};
const hashN = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
// versao do dia: muda todo dia para o mesmo vendedor (dia do ano + vendedor), nunca a mesma de ontem
const versao = (v, momento, n = 8) => { const d = new Date(hojeSP() + 'T12:00:00Z'), doy = Math.floor((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 0))) / 864e5); return (doy + hashN(v.filial + v.rca + momento)) % n; };

export async function momentosLigados(B) {
  if (!B.env || !B.env.DB) return true;
  try { const r = await B.env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'jota_momentos'").first(); return !(r && /^(off|0|nao|desligado)$/i.test(String(r.valor || ''))); } catch (e) { return true; }
}

// qual momento: fechamento so apos 17h00 (evita "boa noite" as 11h30 em rota curta)
export function qualMomento(v) {
  const m = minHM(hhmm()), R = Array.isArray(v.rotaHoje) ? v.rotaHoje.filter((c) => !/FORA/i.test(String(c.status || ''))) : [];
  const prog = R.length, feitas = R.filter((c) => visitouC(c)).length, frac = prog ? feitas / prog : 0;
  if (m >= 17 * 60) return 'fechamento';
  if (m < 11 * 60 && frac < 0.4) return 'plano';
  return 'meio';
}

async function recorrenciaGerot(B, v) {
  try { return await B.env.DB.prepare(/* 23/11/2026 (dicionario 3.18, conflito 13): so a pasta ATUAL (a do supervisor de hoje no GEROT), nunca a soma com a pasta velha */ "SELECT r.objetivo, r.meta, r.positivados FROM gerot_recorrencia_pasta r WHERE r.mes = ? AND r.filial = ? AND r.nivel = 'vendedor' AND r.cod = ? ORDER BY (r.sup = (SELECT g.cod_sup FROM gerot_vendedor_mes g WHERE g.mes = r.mes AND g.filial = r.filial AND CAST(g.rca AS INTEGER) = CAST(r.cod AS INTEGER) ORDER BY coalesce(json_extract(g.dados, '$.\"Faturado líquido (R$)\"'), 0) DESC LIMIT 1)) DESC, r.em DESC LIMIT 1").bind(hojeSP().slice(0, 7), String(v.filial), String(v.rca)).first(); } catch (e) { return null; }
}
// Resultado do ultimo dia fechado no Clube da Venda (ontem) para compor o planejamento matinal (Vitorio, 13/11/2026)
// PLANEJAMENTO E OPORTUNIDADES DO DIA (Vitorio, 23-24/11/2026: de manha nao mostrar venda/zerados — mostrar oportunidades reais:
//   visitas planejadas, vendedores varejo < 20 visitas, TAG recorrencia na rota, +30d sem compra na rota, prospects e pedidos bloqueados).
//   Query enxuta usando PK de cliente_focos (filial, rca IN ('', r.rca), id_cliente, tag) e PK de ficha_cliente (< 100ms no D1).
export async function planejamentoHoje(B, V) {
  if (!B || !B.env || !B.env.DB) return null;
  const hj = hojeSP(), F = [...new Set((V || []).map((v) => String(v.filial)).filter(Boolean))]; if (!F.length) return null;
  const meus = new Map((V || []).map((v) => [v.filial + '|' + v.rca, v]));
  const getV = (fil, raw) => {
    const k1 = fil + '|' + raw;
    if (meus.has(k1)) return meus.get(k1);
    const num = Number(raw);
    return Number.isFinite(num) ? (meus.get(fil + '|' + String(num)) || null) : null;
  };
  const qs = F.map(() => '?').join(','), db = B.env.DB;
  let R0 = [], P0 = [], B0 = [], CVD = [];
  try {
    const [rRot, rPro, rBlq, rCvd] = await Promise.all([
      db.prepare(`SELECT r.filial, r.rca, COUNT(*) n, SUM(CASE WHEN EXISTS (SELECT 1 FROM cliente_focos f WHERE f.filial = r.filial AND f.rca IN ('', r.rca) AND f.id_cliente = r.cnpj AND f.tag LIKE '%RECORR%') THEN 1 ELSE 0 END) rec, SUM(CASE WHEN fc.json IS NOT NULL AND json_extract(fc.json, '$.ult') IS NOT NULL AND substr(json_extract(fc.json, '$.ult'), 1, 10) <= date(?, '-30 days') THEN 1 ELSE 0 END) inat30 FROM cv_roteiro r LEFT JOIN ficha_cliente fc ON fc.filial = r.filial AND fc.id_cliente = r.cliente WHERE r.dia = ? AND r.filial IN (${qs}) GROUP BY r.filial, r.rca`).bind(hj, hj, ...F).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT filial, rca, COUNT(*) n FROM prospects_mapa WHERE filial IN (${qs}) GROUP BY filial, rca`).bind(...F).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT filial, rca, COUNT(*) n, COALESCE(SUM(valor), 0) v FROM gerot_carteira WHERE situacao LIKE 'Bloqueado%' AND filial IN (${qs}) GROUP BY filial, rca`).bind(...F).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT filial, rca, roteiros n FROM cv_venda_dia WHERE dia = ? AND filial IN (${qs}) AND roteiros > 0`).bind(hj, ...F).all().catch(() => ({ results: [] })),
    ]);
    R0 = rRot.results || []; P0 = rPro.results || []; B0 = rBlq.results || []; CVD = rCvd.results || [];
  } catch (e) { return null; }
  const rotMap = new Map();
  for (const r of R0) { const k = r.filial + '|' + r.rca; if (meus.has(k)) rotMap.set(k, { filial: r.filial, rca: r.rca, n: Number(r.n) || 0, rec: Number(r.rec) || 0, inat30: Number(r.inat30) || 0 }); }
  for (const r of CVD) { const k = r.filial + '|' + r.rca; if (meus.has(k) && !rotMap.has(k)) rotMap.set(k, { filial: r.filial, rca: r.rca, n: Number(r.n) || 0, rec: 0, inat30: 0 }); }
  const pf = new Map();
  const getF = (fil) => { if (!pf.has(fil)) pf.set(fil, { cli: 0, vend: 0, rec: 0, inat30: 0, curtos: [], prospects: 0, bloqN: 0, bloqV: 0 }); return pf.get(fil); };
  for (const [k, r] of rotMap) {
    const v = meus.get(k), gKey = v ? chaveGerencia(v) : r.filial, o = getF(gKey);
    o.cli += r.n; o.vend++; o.rec += r.rec; o.inat30 += r.inat30;
    if (v && v.varejo && r.n > 0 && r.n < 20) o.curtos.push(`${r.rca} (${r.n})`);
  }
  const mapa = await mapaGrupoGestao(B).catch(() => null);
  for (const p of P0) { const v = getV(p.filial, p.rca); if (v) getF(chaveGerencia(v)).prospects += Number(p.n) || 0; }
  for (const b of B0) {
    const v = getV(b.filial, b.rca);
    const gKey = v ? chaveGerencia(v) : (mapa ? gerenciaDeRca(mapa, b.filial, b.rca) : null);
    if (v || (gKey && !gKey.endsWith('· Outros'))) {
      const o = getF(gKey); o.bloqN += Number(b.n) || 0; o.bloqV += Number(b.v) || 0;
    }
  }
  if (!pf.size) return null;
  const tot = { cli: 0, vend: 0, rec: 0, inat30: 0, curtos: 0, prospects: 0, bloqN: 0, bloqV: 0 };
  for (const o of pf.values()) { tot.cli += o.cli; tot.vend += o.vend; tot.rec += o.rec; tot.inat30 += o.inat30; tot.curtos += o.curtos.length; tot.prospects += o.prospects; tot.bloqN += o.bloqN; tot.bloqV += o.bloqV; }
  if (!tot.cli && !tot.prospects && !tot.bloqN) return null;
  return { porFilial: pf, tot };
}

async function ontemClubeResumo(B, V, nacional = false) {
  if (!B || !B.env || !B.env.DB) return null;
  try {
    // 23/11/2026 (Vitorio: 'vc pegou venda de ontem... deveria ter pego do dia util anterior'): ultimo DIA UTIL (seg-sex, sem feriado) com venda no Clube
    const { ehFeriado } = await import('../../feriados.js');
    const { results: DS } = await B.env.DB.prepare("SELECT DISTINCT dia FROM ceven_api_pedidos WHERE dia < ? AND dia >= date(?, '-20 days') AND valor_digitado > 0 AND strftime('%w', dia) BETWEEN '1' AND '5' ORDER BY dia DESC LIMIT 6").bind(hojeSP(), hojeSP()).all();
    const dia = ((DS || []).map((x) => x.dia).find((d) => !ehFeriado(d))) || null;
    if (!dia) return null;
    const fmt = `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
    if (nacional) {
      const r = await B.env.DB.prepare('SELECT ROUND(SUM(total_pedido), 2) val, SUM(ped_total) ped, SUM(visitas_rota) vis, SUM(roteiros) rot, SUM(CASE WHEN total_pedido > 0 THEN 1 ELSE 0 END) com FROM cv_venda_dia WHERE dia = ?').bind(dia).first();
      return r ? { fmt, val: Number(r.val || 0), ped: Number(r.ped || 0), vis: Number(r.vis || 0), rot: Number(r.rot || 0), com: Number(r.com || 0) } : null;
    }
    const filiais = [...new Set((V || []).map((v) => String(v.filial)).filter(Boolean))];
    if (!filiais.length) return null;
    const keys = new Set((V || []).map((v) => `${v.filial}|${v.rca}`));
    const { results } = await B.env.DB.prepare(`SELECT filial, rca, total_pedido, ped_total, visitas_rota, roteiros FROM cv_venda_dia WHERE dia = ? AND filial IN (${filiais.map(() => '?').join(',')})`).bind(dia, ...filiais).all();
    const rows = (results || []).filter((r) => keys.has(`${r.filial}|${r.rca}`));
    return {
      fmt,
      val: rows.reduce((a, r) => a + (Number(r.total_pedido) || 0), 0),
      ped: rows.reduce((a, r) => a + (Number(r.ped_total) || 0), 0),
      vis: rows.reduce((a, r) => a + (Number(r.visitas_rota) || 0), 0),
      rot: rows.reduce((a, r) => a + (Number(r.roteiros) || 0), 0),
      com: rows.filter((r) => Number(r.total_pedido) > 0).length,
    };
  } catch (e) { return null; }
}
// CHECK-IN PELA ROTA DO GERENTE (plano de 11/11, item 3): /api/gerente/supervisor/roteiro-hoje, cota propria do gerente, lida no fim de cada rodada.
// Traz status e tem_checkin por cliente (sem horario). Visitado = check-in na leitura individual OU na rota do gerente.
async function rotaGerente(B, v) {
  const M = new Map(); if (!B.env || !B.env.DB) return M;
  try {
    const { results } = await B.env.DB.prepare('SELECT json FROM rota_gerente_dia WHERE data_ref = ? AND filial = ?').bind(hojeSP(), String(v.filial)).all();
    for (const r of results || []) { let a = []; try { a = JSON.parse(r.json); } catch (e) { continue; } for (const c of a) if (String(c.id_representante) === String(v.rca)) M.set(String(c.id_cliente), c); }
  } catch (e) { /* sem tabela */ }
  return M;
}
// DIA DO VENDEDOR CLIENTE A CLIENTE PELO CLUBE (Vitorio, 16/11/2026: "vendeu para 3 e para quais nao vendeu? quais deixou na mesa? quais nem visitou?").
// Fonte unica do dia: cv_venda_dia (totais), cv_checkin (quem foi visitado e a hora) e cv_justificativa (quem nao comprou e por que).
// Com pedido = visitado sem justificativa; os nomes so aparecem quando essa conta bate exatamente com 'pedidos na rota' do Clube (nunca deduz).
export async function diaClube(B, v) {
  if (!B.env || !B.env.DB) return null;
  const db = B.env.DB, dia = hojeSP(), rca = String(v.rca), fil = String(v.filial);
  try {
    const t = await db.prepare('SELECT total_pedido, ped_total, ped_rota, ped_fora, roteiros, visitas_rota, lido_em FROM cv_venda_dia WHERE dia = ? AND filial = ? AND rca = ?').bind(dia, fil, rca).first();
    if (!t) return null;
    const [{ results: C }, { results: J }] = await Promise.all([
      db.prepare("SELECT tipo, data_hora, cliente, fantasia, razao FROM cv_checkin WHERE dia = ? AND filial = ? AND rca = ? ORDER BY data_hora").bind(dia, fil, rca).all(),
      db.prepare('SELECT data_hora, cliente, fantasia, razao, dias_sem_comprar, motivo FROM cv_justificativa WHERE dia = ? AND filial = ? AND rca = ? ORDER BY data_hora').bind(dia, fil, rca).all(),
    ]);
    const vis = new Map();
    for (const c of C || []) { const k = String(c.cliente || ''); if (!k) continue; const x = vis.get(k) || { id: k, nome: limpaNomeCli(c.fantasia || c.razao) || `Cliente #${k}`, ini: null, fim: null }; const h = String(c.data_hora || '').slice(11, 16); if (/IN/i.test(c.tipo) && !x.ini) x.ini = h; if (/OUT/i.test(c.tipo)) x.fim = h; vis.set(k, x); }
    const jus = new Map();
    for (const j of J || []) { const k = String(j.cliente || ''); if (k) jus.set(k, { id: k, nome: limpaNomeCli(j.fantasia || j.razao) || `Cliente #${k}`, dias: j.dias_sem_comprar, motivo: titulo(String(j.motivo || '').toLowerCase()) }); }
    // 18/11/2026: "visitou e nao vendeu" = justificou e NAO tem pedido do Clube hoje (Ronda #12812: justificou e fez pedido depois); dias sem compra = data do
    // PEDIDO mais recente (mesma conta da "minha rota"; o numero do proprio Clube nao batia: Ronda 8 x 26, Thays 8 x 12)
    let pedHojeCli = new Set(); try { pedHojeCli = new Set(((await db.prepare('SELECT DISTINCT cliente FROM cv_pedido WHERE dia = ? AND filial = ? AND rca = ?').bind(dia, fil, rca).all()).results || []).map((x) => String(x.cliente))); } catch (e) { /* sem pedidos */ }
    try { const { ultimaCompraGerot } = await import('./rota.js'); const ids = [...jus.keys()], U = await ultimaCompraGerot(B, fil, ids, new Map()); for (const x of jus.values()) { const u = U.get(x.id); if (u && u < dia) x.dias = Math.max(0, Math.round((Date.parse(dia) - Date.parse(u)) / 864e5)); else if (!u) x.dias = null; } } catch (e) { /* fica o numero do Clube */ }
    const semPed = [...jus.values()].filter((x) => !pedHojeCli.has(x.id)).sort((a, b) => (b.dias ?? 9999) - (a.dias ?? 9999));
    const visSemJus = [...vis.values()].filter((x) => !jus.has(x.id));
    const comPed = Number(t.ped_rota) === visSemJus.length ? visSemJus : null;
    const naoVis = Math.max(0, (Number(t.roteiros) || 0) - (Number(t.visitas_rota) || 0));
    // NOMES DE QUEM FICOU SEM VISITA (18/11/2026): rota do dia do CLUBE (cv_roteiro); visitado = check-in OU justificativa OU pedido do Clube (a conta do Clube);
    // ultima compra = a mais recente entre ficha e GEROT. Sem a rota do Clube, o roteiro do mes gravado. So vale se o total bate com o do Clube (nunca deduz).
    let naoVisNomes = null;
    if (naoVis > 0) {
      try {
        const [{ results: RT }, { results: PDc }] = await Promise.all([
          db.prepare('SELECT cliente, fantasia, razao, endereco, bairro, cidade FROM cv_roteiro WHERE dia = ? AND filial = ? AND rca = ?').bind(dia, fil, rca).all().catch(() => ({ results: [] })),
          db.prepare('SELECT DISTINCT cliente FROM cv_pedido WHERE dia = ? AND filial = ? AND rca = ?').bind(dia, fil, rca).all().catch(() => ({ results: [] })),
        ]);
        let hoje = (RT || []).map((c) => ({ id_cliente: String(c.cliente), nome_cliente: c.fantasia || c.razao, endereco: [c.endereco, c.bairro, c.cidade].filter(Boolean).join(', ') }));
        if (!hoje.length) {
          const rm = await db.prepare("SELECT roteiro_mes_json j FROM varredura_central_rca WHERE rca_codigo = ? AND filial_sigla = ? AND roteiro_mes_json IS NOT NULL ORDER BY data_ref DESC LIMIT 1").bind(rca, fil).first();
          const arr = rm && rm.j ? JSON.parse(rm.j) : null, lista = Array.isArray(arr) ? arr : (arr && Object.values(arr).find(Array.isArray)) || [];
          hoje = lista.filter((c) => String(c.data_visita || '').slice(0, 10) === dia);
        }
        const comPedHoje = new Set((PDc || []).map((x) => String(x.cliente)));
        const falta = hoje.filter((c) => !vis.has(String(c.id_cliente)) && !jus.has(String(c.id_cliente)) && !comPedHoje.has(String(c.id_cliente)));
        if (hoje.length === Number(t.roteiros) && falta.length === naoVis) {
          const { ultimaCompraGerot } = await import('./rota.js');
          const U = await ultimaCompraGerot(B, fil, falta.map((c) => String(c.id_cliente)), new Map(falta.filter((c) => c.data_ultima_compra).map((c) => [String(c.id_cliente), String(c.data_ultima_compra).slice(0, 10)])));
          naoVisNomes = falta.map((c) => ({ id: String(c.id_cliente), nome: limpaNomeCli(c.nome_cliente || c.razao_social) || `Cliente #${c.id_cliente}`, end: titulo(String(c.endereco || '').toLowerCase()), ult: U.get(String(c.id_cliente)) || null }));
        }
      } catch (e) { /* sem rota: fica so a quantidade */ }
    }
    return { t, vis: [...vis.values()], semPed, comPed, pedHojeCli: [...pedHojeCli], naoVis, naoVisNomes, lido: t.lido_em ? new Date(t.lido_em).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) : null };
  } catch (e) { return null; }
}
// ONDE ESTA / ROTA DE HOJE DE UM VENDEDOR (Vitorio, 17/11/2026: "onde esta a Fernanda de TSJ" veio o card do mes; "gostei muito mais da resposta" do Cleverson
// = visitas com horario e motivo). Fonte: Clube de hoje (check-in/out + justificativas). Venda por cliente so com prova (pedido do dia no GEROT ou na carteira).
export async function respOndeEsta(B, v) {
  // 17/12/2026 (Maicon MCD 441: rota de 24 no D1 e o JOTA disse 'sem leitura'): D1 ocupado devolve null; tenta de novo antes de dizer que nao ha leitura
  let D = await diaClube(B, v);
  if (!D) { await new Promise((r) => setTimeout(r, 800)); D = await diaClube(B, v); }
  if (!D) return `📍 *${vn(v)}* (${v.filial}): sem leitura do CEVEN hoje ainda.`;
  const db = B.env.DB, dia = hojeSP(), fil = String(v.filial), rca = String(v.rca);
  const comPed = new Set([...(D.comPed || []).map((x) => String(x.id)), ...(D.pedHojeCli || []).map(String)]);
  try {
    const { results } = await db.prepare('SELECT cliente FROM gerot_pedido WHERE filial = ? AND rca = ? AND data = ?').bind(fil, rca, dia).all(); for (const r of results || []) comPed.add(String(r.cliente));
  } catch (e) { /* sem GEROT do dia */ }
  try {
    const { results } = await db.prepare('SELECT cliente FROM gerot_carteira WHERE entrada = ? AND filial = ? AND rca_int = ?').bind(dia, fil, Number(rca)).all(); for (const r of results || []) comPed.add(String(r.cliente));
  } catch (e) { /* sem carteira do dia */ }
  const jus = new Map(D.semPed.map((x) => [String(x.id), x]));
  const V = D.vis.filter((x) => x.ini).sort((a, b) => a.ini.localeCompare(b.ini)), ult = V[V.length - 1];
  const t = D.t, L = [`📍 *${vn(v)}* (${v.filial}) · hoje`];
  if (ult) L.push(ult.fim && ult.fim >= ult.ini ? `Último check-out às *${ult.fim}* em *${ult.nome}* (#${ult.id})` : `*Agora em ${ult.nome}* (#${ult.id}) · check-in às ${ult.ini}, sem check-out ainda`);
  else L.push('*Nenhum check-in hoje* até a última leitura do CEVEN.');
  L.push((Number(t.roteiros) > 0 ? `🚶 Visitou *${N(t.visitas_rota || 0)} de ${N(t.roteiros || 0)}* da rota` : '🚶 *Sem rota hoje*') + ` · 📝 ${R$(t.total_pedido || 0)} em ${N(t.ped_total || 0)} pedido(s)`);
  if (V.length) {
    L.push('', '_✅ vendeu · ⚠️ não vendeu (motivo) · 👣 visitou_');
    for (const x of V) { const j = jus.get(String(x.id)); L.push(`${x.ini}${x.fim ? '–' + x.fim : ''} ${comPed.has(String(x.id)) ? '✅' : j ? '⚠️' : '👣'} ${x.nome} (#${x.id})${!comPed.has(String(x.id)) && j ? ` · ${j.motivo}` : ''}`); }
  }
  if (D.naoVisNomes && D.naoVisNomes.length) L.push('', `⏳ *Falta visitar (${D.naoVisNomes.length}):* ${D.naoVisNomes.slice(0, 10).map((x) => `${x.nome} (#${x.id})`).join(', ')}`);
  else if (D.naoVis) L.push('', `⏳ *Falta visitar:* ${N(D.naoVis)} cliente(s) da rota`);
  if (D.lido) L.push('', `_CEVEN · ${D.lido}_`);
  return L.join('\n');
}

export function linhasDiaClube(D, momento) {
  const t = D.t, L = [];
  // 17/11/2026 (auditoria ampla: 'visitou 0 de 0 · rota completa'): sem rota no Clube = 'sem rota hoje'
  L.push(!(Number(t.roteiros) > 0) ? '🚶 *Sem rota hoje* no CEVEN' : `🚶 Rota: visitou *${N(t.visitas_rota || 0)} de ${N(t.roteiros || 0)}*` + (D.naoVis ? ` · *${N(D.naoVis)} sem visita*` : ' · rota completa'));
  L.push(`📝 Vendeu *${R$(t.total_pedido || 0)}* em *${N(t.ped_total || 0)}* pedido(s)` + (t.ped_fora ? ` (${N(t.ped_fora)} fora da rota)` : ''));
  if (D.comPed && D.comPed.length) L.push(`✅ Com pedido: ${D.comPed.map((x) => x.nome).join(', ')}`);
  if (D.semPed.length) {
    L.push('', `🟡 *Visitou e não vendeu (${D.semPed.length})* _· nº = dias sem compra · motivo_`);
    for (const x of D.semPed.slice(0, 6)) L.push(`• ${x.nome} (#${x.id}) · ${x.dias != null && Number(x.dias) > 0 ? N(x.dias) : '🆕'} · ${x.motivo}`);
    if (D.semPed.length > 6) L.push(`• e mais ${D.semPed.length - 6}`);
  }
  if (D.naoVisNomes && D.naoVisNomes.length) {
    const dd = (s) => { const d = Math.round((Date.parse(hojeSP()) - Date.parse(s)) / 864e5); return d > 0 ? ` · ${d} dias sem comprar` : ''; };
    L.push('', `🔴 *Na rota e sem visita (${D.naoVisNomes.length})* _· nº = dias sem compra_`);
    const dn = (u) => { const d = u ? Math.round((Date.parse(hojeSP()) - Date.parse(u)) / 864e5) : null; return d == null ? '🆕' : d > 0 ? String(d) : 'pediu hoje'; };
    void dd; for (const x of D.naoVisNomes.slice(0, 8)) L.push(`• ${x.nome} (#${x.id}) · ${dn(x.ult)}`);
    if (D.naoVisNomes.length > 8) L.push(`• e mais ${D.naoVisNomes.length - 8}`);
  }
  const parado = D.semPed.find((x) => Number(x.dias) > 30);
  const acao = parado ? `👉 *${momento === 'meio' ? 'Hoje à tarde' : 'Amanhã cedo'}:* ligar para *${parado.nome}* (${N(parado.dias)} dias sem comprar) e marcar o pedido.`
    : D.naoVis ? `👉 *${momento === 'meio' ? 'Hoje à tarde' : 'Amanhã'}:* ${D.naoVisNomes && D.naoVisNomes.length ? `visitar ou ligar para *${D.naoVisNomes.slice(0, 2).map((x) => x.nome).join('* e *')}*` : `${N(D.naoVis)} cliente(s) da rota ficaram sem visita: encaixar ou ligar`}.`
      : D.semPed.length ? `👉 *Próxima visita:* ${D.semPed.length} cliente(s) visitados sem pedido; ligar para quem estava com comprador ausente.` : null;
  if (acao) L.push('', acao);
  if (D.lido) L.push(`_CEVEN · ${D.lido}_`);
  return { L, temPerda: !!(D.semPed.length || D.naoVis) };
}

// CADASTROS PERTO DA ROTA DE HOJE: prospects do vendedor (prospects_mapa) mais perto de algum cliente da rota de hoje (distancia em linha reta).
// Sem coordenada na rota, vale a distancia da rota gravada no proprio prospect (km).
const MIN_VISITAS = 20;
const curtaPal = (s, n) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…');
async function prospectsPerto(B, v, rota, n) {
  if (!B.env || !B.env.DB) return [];
  let P = [];
  try { const { results } = await B.env.DB.prepare('SELECT cnpj, json FROM prospects_mapa WHERE filial = ? AND rca = ?').bind(String(v.filial), String(v.rca)).all(); P = (results || []).map((r) => { try { return { cnpj: r.cnpj, ...JSON.parse(r.json) }; } catch (e) { return null; } }).filter(Boolean); } catch (e) { return []; }
  const R = (rota || []).map((c) => ({ lat: Number(c.latitude), lon: Number(c.longitude), nome: limpaNomeCli(c.nome_cliente || c.razao_social) || `Cliente #${c.id_cliente}` })).filter((c) => c.lat && c.lon && Math.abs(c.lat) <= 34 && Math.abs(c.lon) <= 74);
  const km = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  for (const p of P) {
    const la = Number(p.lat), lo = Number(p.lon); if (!R.length || !la || !lo) continue;
    for (const c of R) { const d = km(la, lo, c.lat, c.lon); if (p.dist == null || d < p.dist) { p.dist = d; p.perto = c.nome; } }
  }
  return P.filter((p) => p.dist != null || p.km != null).sort((a, b) => (a.dist ?? a.km ?? 999) - (b.dist ?? b.km ?? 999)).slice(0, n);
}

async function mixRec(B, v) { try { return JSON.parse(await B.raw(`public/mix_rec/${v.filial}.json`) || '{}').clientes || {}; } catch (e) { return {}; } }
async function mixVend(B, v) { try { return JSON.parse(await B.raw(`public/mix_vend/${v.filial}.json`) || '{}').vend || {}; } catch (e) { return {}; } }

// 5 de foco: da rota de hoje, sem compra no mes; primeiro TAG recorrencia, depois outra TAG, depois mais tempo sem compra
function escolheFoco(sem) {
  const rec = (x) => (x.c.focos || []).some((f) => /RECORR/i.test(f.industria_foco || '')), tag = (x) => (x.c.focos || []).some((f) => f.industria_foco && !/RECORR/i.test(f.industria_foco));
  const ord = (a, b) => (b.dias ?? 999) - (a.dias ?? 999);
  return [...sem.filter(rec).sort(ord), ...sem.filter((x) => !rec(x) && tag(x)).sort(ord), ...sem.filter((x) => !rec(x) && !tag(x)).sort(ord)].slice(0, 5);
}
export async function focoDoDia(B, v, sem) {
  const db = B.env && B.env.DB, dia = hojeSP();
  if (db) {
    try {
      await db.prepare('CREATE TABLE IF NOT EXISTS jota_foco_dia (dia TEXT NOT NULL, filial TEXT NOT NULL, rca TEXT NOT NULL, clientes_json TEXT, em TEXT, PRIMARY KEY (dia, filial, rca))').run();
      const r = await db.prepare('SELECT clientes_json FROM jota_foco_dia WHERE dia = ? AND filial = ? AND rca = ?').bind(dia, String(v.filial), String(v.rca)).first();
      if (r && r.clientes_json) return JSON.parse(r.clientes_json).map((x) => ({ ...x, nome: limpaNomeCli(x.nome) || `Cliente #${x.id}` }));
    } catch (e) { /* sem tabela: escolhe na hora */ }
  }
  const F = escolheFoco(sem).map((x) => ({ id: String(x.c.id_cliente), nome: limpaNomeCli(x.c.nome_cliente || x.c.razao_social) || `Cliente #${x.c.id_cliente}`, dias: x.dias, cnpj: String(x.c.cnpj || '').replace(/\D/g, ''), rec: (x.c.focos || []).some((f) => /RECORR/i.test(f.industria_foco || '')), tag: (x.c.focos || []).map((f) => f.industria_foco).filter((t) => t && !/RECORR/i.test(t))[0] || null }));
  if (db && F.length) { try { await db.prepare('INSERT OR IGNORE INTO jota_foco_dia (dia, filial, rca, clientes_json, em) VALUES (?,?,?,?,?)').bind(dia, String(v.filial), String(v.rca), JSON.stringify(F), new Date().toISOString()).run(); } catch (e) { /* segue */ } }
  return F;
}

const ABRE = {
  plano: [(n) => `☀️ Bom dia, ${n}! Bora pra mais um dia de jogo.`, (n) => `☀️ Bom dia, ${n}! Separei o seu plano de hoje.`, (n) => `Bom dia, ${n}! ☀️ Olha como você começa o dia:`, (n) => `☀️ Opa, ${n}, bom dia! Seu resumo antes de pegar a estrada:`,
  (n) => `Bom dia, ${n}! 💪 Aqui vai o seu ponto de partida de hoje.`, (n) => `☀️ ${n}, bom dia! Antes do primeiro cliente, dá uma olhada:`, (n) => `Bom dia, ${n}! ⚽ O time conta com você hoje. Seus números:`, (n) => `☀️ Bom dia, ${n}! Café na mão? Seu dia em poucas linhas:`],
  meio: [(n) => `🍽️ E aí, ${n}! Metade do dia: olha como está.`, (n) => `Opa, ${n}! 🍽️ Hora de ver a manhã e planejar a tarde.`, (n) => `🍽️ ${n}, boa! Seu meio de dia em resumo:`, (n) => `Fala, ${n}! 🍽️ Como foi a manhã e o que falta:`,
  (n) => `🍽️ Oi, ${n}! Pausa rápida para o placar do dia:`, (n) => `${n}, bom te ver! 🍽️ Seu dia até agora:`, (n) => `🍽️ Tudo certo, ${n}? Aqui vai o seu parcial:`, (n) => `Opa, ${n}! ⚽ Fim do primeiro tempo. O placar:`],
  fechamento: [(n) => `🌙 Fechando o dia, ${n}! Olha o que você fez hoje:`, (n) => `🌙 ${n}, missão do dia: aqui vai o seu balanço.`, (n) => `Boa, ${n}! 🌙 Seu dia em números:`, (n) => `🌙 Fim de jogo, ${n}! Seu resultado de hoje:`,
  (n) => `${n}, dia batalhado! 🌙 O resumo:`, (n) => `🌙 Oi, ${n}! Como foi o seu dia:`, (n) => `🌙 Valeu pelo dia, ${n}! Olha o placar:`, (n) => `${n}, apito final! 🌙 Seu dia:`],
};
const FECHA = {
  plano: ['Bora pra cima! 🚀', 'Bom trabalho hoje! 💪', 'Conta comigo no caminho. ⚽', 'Foco nesses 5 e o dia rende! 🎯', 'Vamos juntos! 🙌', 'Boas vendas! 🛒', 'Hoje é dia de positivar! ✅', 'Sucesso na rota! 🚗'],
  meio: ['A tarde é sua! 💪', 'Bora fechar forte! 🚀', 'Ainda dá tempo, vamos! ⚽', 'Segue firme! 🙌', 'Tarde boa pra positivar! ✅', 'Conta comigo! 💪', 'Vamos virar esse jogo! ⚽', 'Bora pra próxima! 🚗'],
  fechamento: ['Descansa que amanhã tem mais! 🙌', 'Obrigado pelo dia! 💪', 'Amanhã a gente vai com tudo! 🚀', 'Bom descanso! 🌙', 'Orgulho do seu dia! ⚽', 'Valeu, time! 🙌', 'Amanhã tem mais jogo! ⚽', 'Recarrega as energias! 🔋'],
};
const RODAPE = '_Quer ver mais? Escreva *mais*._';

export async function respMomento(B, c, Ev, momentoForcado = null) {
  const v = Ev && Ev.vend && Ev.vend[0]; if (!v) return null;
  // VENDEDOR PJ (30/11/2026, Marcus PJ recebeu o momento do meio do dia com rota e visitas): PJ nao recebe momento; segue a resposta normal (filtrada)
  try { if (c && c.rca && B && B.env && B.env.DB && await B.env.DB.prepare('SELECT 1 FROM vendedor_pj WHERE ativo = 1 AND filial = ? AND rca = ?').bind(String(c.filial || ''), Number(String(c.rca).replace(/\D/g, ''))).first()) return null; } catch (e) { /* segue */ }
  const momento = momentoForcado || qualMomento(v), n = nome1(v) || 'time', ix = versao(v, momento);
  const { rota, sem, pedidoHoje } = await semCompraNaRota(B, v).catch(() => ({ rota: [], sem: [], pedidoHoje: new Map() }));
  const foco = await focoDoDia(B, v, sem);
  const comprouHoje = (id) => (pedidoHoje && pedidoHoje.has(String(id)));
  const comprouMes = (id) => !sem.some((x) => String(x.c.id_cliente) === String(id));
  const L = [ABRE[momento][ix](n), ''];
  // mesma conta do CEVEN e do item 1 do Jota (11/11): % = (faturado + a faturar) / meta; falta = meta - faturado - a faturar
  const vend = (v.fat || 0) + (v.pend || 0), falta = Math.max(0, (v.meta || 0) - vend), du = diasUteisGerot().restantes, porDia = v.necDia != null ? v.necDia : null;   /* 23/11/2026: precisa/dia = Necessidade dia captacao do GEROT (3.8), nunca (meta - fat - cart) / dias */
  if (momento === 'plano') {
    const [g, ont] = await Promise.all([recorrenciaGerot(B, v), ontemClubeResumo(B, [v])]);
    if (ont) L.push(`📅 *Último dia útil (${ont.fmt}):* ${ont.val > 0 ? `*${R$(ont.val)}* em ${N(ont.ped)} ped.` : 'sem pedido no Clube'}${ont.rot ? ` · ${ont.vis}/${ont.rot} visitas` : ''}`);
    // 11/11 (parecer do analista, item 4): nunca chamar de 'faturamento' a soma; separar faturado e a faturar
    if (v.meta > 0) L.push(`💰 *Acumulado:* *${pc(vend, v.meta)}* da meta (${R$(vend)} de ${R$(v.meta)}) · fat. ${R$(v.fat || 0)} + a fat. ${R$(v.pend || 0)}`);
    if (v.metaPos) L.push(`👥 Positivação: *${N(v.pos || 0)} de ${N(v.metaPos)}* clientes`);
    if (v.mixMes && v.mixMes.clientes_distintos) L.push(`🧺 Mix: *${(v.mixMes.soma_skus_por_cliente / v.mixMes.clientes_distintos).toFixed(1).replace('.', ',')}* produtos por cliente`);
    if (g && g.meta) L.push(`🔄 Recorrência: *${N(g.positivados || 0)} de ${N(g.meta)}* da meta`);
    if (v.meta > 0 && porDia != null) L.push(porDia > 0 ? `🎯 *Hoje:* precisa captar *${R$(porDia)}* por dia útil para a meta (GEROT, ${du}d úteis)` : `🏆 *Meta do mês batida!* Foco hoje em positivação e mix.`);
    // ROTA x 20 VISITAS (Vitorio, 17/11/2026: "varejo tem que ter no minimo 20 visitas por dia... sugerir pelo menos uns 2 cadastros proximos a rota").
    // Tamanho da rota = Clube da Venda de hoje (roteiros); sem leitura do Clube, a rota do mes gravada. Cadastros = prospects_mapa mais perto dos clientes de hoje.
    let nRota = rota.length;
    try { const cv = await B.env.DB.prepare('SELECT roteiros FROM cv_venda_dia WHERE dia = ? AND filial = ? AND rca = ?').bind(hojeSP(), String(v.filial), String(v.rca)).first(); if (cv && Number(cv.roteiros) > 0) nRota = Number(cv.roteiros); } catch (e) { /* fica a rota do mes */ }
    if (v.varejo && nRota > 0 && nRota < MIN_VISITAS) {
      const PR = await prospectsPerto(B, v, rota, 2);
      L.push('', `🚶 *Rota de hoje: ${N(nRota)} clientes* · no varejo são *${MIN_VISITAS} visitas por dia* → encaixe mais *${MIN_VISITAS - nRota}*:`);
      if (PR.length) {
        L.push(`📍 *${PR.length === 1 ? '1 cadastro novo' : PR.length + ' cadastros novos'} perto da rota:*`);
        for (const p of PR) L.push(`• *${titulo(p.fantasia || p.razao || 'Sem nome')}*${p.cnae ? ` · ${curtaPal(titulo(String(p.cnae).replace(/^[\d.\-/ ]+/, '').replace(/^Com[eé]rcio Varejista De /i, '')), 40)}` : ''}\n   ${[p.end, p.bairro].filter(Boolean).map((s) => titulo(String(s).toLowerCase())).join(', ')}${p.dist != null ? ` · ${String(p.dist.toFixed(1)).replace('.', ',')} km de ${p.perto}` : p.km != null ? ` · ${String(p.km).replace('.', ',')} km da rota` : ''}${p.tel ? `\n   📞 ${p.tel}` : ''}`);
      }
      L.push(`📞 Para completar: clientes da carteira sem compra no mês — escreva *curva negativa*.`);
    }
    // MOTOR PRESCRITIVO DO VENDEDOR (16/12/2026 — Vitório: nunca responder genérico "fique em casa"):
    // cruza Pedido a digitar não convertido + compra no dia da semana/ciclo + gap de ticket 3M + +MIX do que o próprio vendedor já vende bem
    let presc = null;
    if (B.env && B.env.DB) {
      try {
        const [{ montaJogo, gravaFocos }, M, MV] = await Promise.all([import('../../monitoria/jogo.js'), mixRec(B, v), mixVend(B, v)]);
        presc = await montaJogo(B.env.DB, v, hojeSP(), M, true, { mixVend: MV, modo: 'bomdia', incluirJaVisitados: true });
        if (presc && presc.focos && presc.focos.length && !B.seco) {   // 22/12/2026: auditoria seca nunca grava foco
          await gravaFocos(B.env.DB, hojeSP(), v, c && c.celular, presc.focos);
        }
      } catch (e) { presc = null; }
    }
    if (presc && presc.focos && presc.focos.length) {
      L.push('', `🎯 *${presc.focos.length} foco${presc.focos.length > 1 ? 's' : ''} prescritivo${presc.focos.length > 1 ? 's' : ''} para destravar hoje* _(eu confiro no fim do dia)_:`);
      for (const f of presc.focos) L.push(f.linha);
      if (sem.length > presc.focos.length) L.push('', `📋 São *${N(sem.length)}* sem compra no mês na rota de hoje — escreva *sem compra hoje* para a lista completa.`);
    } else if (foco.length) {
      const M = await mixRec(B, v);
      L.push('', `📌 *${foco.length} clientes de foco hoje* (sem compra no mês)`, '_nº = dias sem compra · 🔄 recorrência · 🏷️ tag · 🛒 o que oferecer_');
      const usados = new Set();
      foco.forEach((f, i) => {
        const recs = (M[f.cnpj] || {}).rec || [], its = recs.filter((x) => !usados.has(String(x[0]))).slice(0, 3);
        for (const x of recs) { if (its.length >= 3) break; if (!its.includes(x)) its.push(x); }
        its.forEach((x) => usados.add(String(x[0])));
        L.push(`*${i + 1}. ${f.nome}* (#${f.id}) · ${f.dias != null ? f.dias : '🆕'}${f.rec ? ' · 🔄' : f.tag ? ` · 🏷️ ${titulo(f.tag)}` : ''}`);
        if (its.length) L.push(`   🛒 ${its.map((x) => titulo(x[1])).join(' · ')}`);
      });
      if (sem.length > foco.length) L.push('', `📋 São *${N(sem.length)}* sem compra no mês na rota de hoje — escreva *sem compra hoje* para a lista completa.`);
    } else if (rota.length) L.push('', '✅ Todos os clientes da sua rota de hoje já compraram no mês — escreva *oferecer <código>* para puxar o +MIX de cada cliente! 🧺');
    else if (nRota > 0) L.push('', `📅 Rota de hoje no CEVEN: *${N(nRota)} clientes* — escreva *curva negativa* para atacar clientes sem compra no mês.`);
    else L.push('', '📅 Escreva *curva negativa* para ver clientes da sua carteira sem compra no mês ou *oferecer <código>* para abrir +MIX.');
  } else {
    const DC = await diaClube(B, v);
    if (DC) {
      if (v.meta > 0) L.push(`📊 *Mês:* *${pc(vend, v.meta)}* da meta${v.metaPos ? ` · Positivação: *${N(v.pos || 0)}/${N(v.metaPos)}*` : ''}`);
      const { L: LC, temPerda } = linhasDiaClube(DC, momento);
      L.push(...LC);
      if (momento === 'meio' && porDia > 0) { const fh = Math.max(0, porDia - (Number(DC.t.total_pedido) || 0)); L.splice(3, 0, fh > 0 ? `💰 Para o ritmo da meta faltam *${R$(fh)}* hoje` : '💰 Ritmo da meta de hoje: *batido!*'); }
      L.push('', RODAPE, `〔M:${momento}〕`);
      return { texto: L.join('\n'), momento, incentiva: false, comemora: !temPerda && (Number(DC.t.ped_total) || 0) > 0 };
    }
    const RG = await rotaGerente(B, v), R = rota, feitas = R.filter((x) => visitouC(x) || Number((RG.get(String(x.id_cliente)) || {}).tem_checkin) === 1), ci = feitas.map((x) => minHM(x.checkin_horario)), co = R.map((x) => minHM(x.checkout_horario)).filter((x) => x != null);
    const fFeitos = foco.filter((f) => comprouHoje(f.id) || comprouMes(f.id));
    if (momento === 'meio') {
      if (v.meta > 0) L.push(`📊 *Mês:* *${pc(vend, v.meta)}* da meta${v.metaPos ? ` · Positivação: *${N(v.pos || 0)}/${N(v.metaPos)}*` : ''}`);
      if (R.length) L.push(`🚶 Visitas: *${feitas.length} de ${R.length}*` + (R.length - feitas.length ? ` · faltam ${R.length - feitas.length}` : ' · rota concluída'));
      L.push(`📝 Vendido hoje: *${R$(v.dig || 0)}*` + (v.ped ? ` em ${N(v.ped)} ${v.ped === 1 ? 'cliente' : 'clientes'}` : ''));
      if (foco.length && fFeitos.length > 0) L.push(`🎯 Foco do dia: *${fFeitos.length} de ${foco.length}* já compraram`);
      const naoVis = foco.filter((f) => !feitas.some((x) => String(x.id_cliente) === f.id) && !comprouHoje(f.id) && !/^Cliente #/.test(f.nome));
      if (porDia > 0) { const fh = Math.max(0, porDia - (v.dig || 0)); L.push(fh > 0 ? `💰 Para o ritmo da meta faltam *${R$(fh)}* hoje` : '💰 Ritmo da meta de hoje: *batido!* 🎉'); }
      if (naoVis.length) L.push('', `💡 Na tarde, não esquece: *${naoVis.slice(0, 3).map((f) => f.nome).join('*, *')}*.`);
      else if (R.length > 0 && feitas.length >= R.length) L.push('', '⚡ Rota da manhã concluída! Tarde livre pra puxar inativos no WhatsApp e encaixar pedido extra.');
      else if (R.length - feitas.length > 0) L.push('', `💡 Restam ${R.length - feitas.length} clientes na rota: cada um é uma chance de positivar.`);
    } else {
      if (R.length) L.push(`🚶 Visitou *${feitas.length} de ${R.length}* clientes da rota`);
      if (ci.length && co.length) L.push(`⏱️ Tempo em rota: *${fmtMin(Math.max(...co) - Math.min(...ci))}* (${String(Math.floor(Math.min(...ci) / 60)).padStart(2, '0')}h${String(Math.min(...ci) % 60).padStart(2, '0')} às ${String(Math.floor(Math.max(...co) / 60)).padStart(2, '0')}h${String(Math.max(...co) % 60).padStart(2, '0')})`);
      L.push(`📝 Vendeu hoje: *${R$(v.dig || 0)}*` + (v.ped ? ` · positivou *${N(v.ped)}* cliente(s)` : ''));
      if (foco.length && fFeitos.length > 0) L.push(`🎯 Foco do dia: *${fFeitos.length} de ${foco.length}* viraram pedido`);
      try { const lc = await B.lances(); const hj = lc ? (lc.lances || []).filter((l) => String(l.rca) === String(v.rca) && l.filial === v.filial) : []; if (hj.length) L.push(`⚽ Liga hoje: *${hj.reduce((a, l) => a + (l.pontos || 0), 0)} pontos* em ${hj.length} lance(s)`); } catch (e) { /* sem liga */ }
      const faltaF = foco.filter((f) => !comprouHoje(f.id) && !comprouMes(f.id));
      L.push('', fFeitos.length >= 3 ? `🏆 Dia forte no foco! ${fFeitos.length} dos ${foco.length} clientes compraram.` : faltaF.length ? `💡 Para a próxima visita: *${faltaF.slice(0, 2).map((f) => f.nome).join('* e *')}* seguem sem compra no mês.` : '💡 Amanhã tem rota nova: bora repetir!');
    }
  }
  L.push('', FECHA[momento][(ix + 3) % 8], RODAPE, `〔M:${momento}〕`);
  // INCENTIVO (Vitorio, 11/11/2026: 'para incentivar as vezes seria necessario'): figurinha 'bora destravar' quando o dia esta fraco (nunca bronca)
  const focoOk = foco.filter((f) => comprouHoje(f.id) || comprouMes(f.id)).length;
  const incentiva = momento === 'meio' ? (foco.length > 0 && focoOk === 0 && porDia > 0 && (v.dig || 0) < porDia * 0.5) : momento === 'fechamento' ? (foco.length > 0 && focoOk === 0) : false;
  return { texto: L.join('\n'), momento, incentiva, comemora: momento === 'fechamento' ? (foco.length && foco.filter((f) => comprouHoje(f.id) || comprouMes(f.id)).length >= 3) : momento === 'meio' ? (porDia > 0 && (v.dig || 0) >= porDia) : (ix % 2 === 0) };
}

// =========================================================================
// 3 MOMENTOS DO SUPERVISOR (Vitorio, 11/11/2026: 'manda bala'; estudo em docs/ESTUDO_3_MOMENTOS_SUPERVISOR.md)
//   ☀️ ABERTURA DA EQUIPE  — KPIs da equipe (faseamento no AS), compromisso ate 10h, RET sugerida (vendedor mais atras do ritmo + 5 de foco dele), quem comecou a rota
//   🍽️ MEIO DO DIA         — visitas, vendido, quem tem rota e esta sem pedido (para ligar), foco da equipe, vendedores numerados
//   🌙 FECHAMENTO          — visitas, positivacao, vendido, foco que virou pedido, 3 melhores do dia, quem precisa de atencao, Liga da equipe
// O numero de um vendedor da lista abre o menu dele (marcador 〔MS:momento〕; o indice do supervisor trata). Mesmos 5 de foco do vendedor (jota_foco_dia).
// =========================================================================
const semAc = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const ehAS = (v) => /^(AS|PET)/i.test(String(v.canal || ''));
const curto = (v) => `${v.rca} - ${titulo(String(v.nome || '').replace(/^CLT\s*-?\s*/i, '').split(/\s+/).filter((w) => !/^(DE|DA|DO|DOS|DAS|E)$/i.test(w)).slice(0, 2).join(' '))}`;

async function statusSupervisor(B, filial, nomeSup) {
  const out = { compromisso: null, ret: null };
  if (!B.env || !B.env.DB) return out;
  try {
    const { results } = await B.env.DB.prepare("SELECT tipo, json FROM supervisores_dia WHERE data_ref = ? AND tipo IN ('compromissos','ret')").bind(hojeSP()).all();
    const alvo = semAc(nomeSup);
    for (const r of results || []) {
      let j; try { j = JSON.parse(r.json); } catch (e) { continue; }
      const s = (j.supervisores || []).find((x) => String(x.filial || '').toUpperCase().startsWith(String(filial)) && (semAc(x.nome) === alvo || semAc(x.nome).startsWith(alvo) || alvo.startsWith(semAc(x.nome))));
      if (s) out[r.tipo === 'ret' ? 'ret' : 'compromisso'] = (s.porDia || [])[0] === true;
    }
  } catch (e) { /* sem dado */ }
  return out;
}
async function recorrenciaEquipe(B, filial, nomeSup) {
  try { return await B.env.DB.prepare("SELECT objetivo, meta, positivados FROM gerot_recorrencia_pasta WHERE mes = ? AND filial = ? AND nivel = 'supervisor' AND upper(nome) LIKE ? ORDER BY em DESC LIMIT 1").bind(hojeSP().slice(0, 7), String(filial), '%' + semAc(nomeSup).split(' ').slice(0, 2).join(' ') + '%').first(); } catch (e) { return null; }
}

export function qualMomentoEquipe(V) {
  const m = minHM(hhmm());
  let prog = 0, feitas = 0;
  for (const v of V) { const R = Array.isArray(v.rotaHoje) ? v.rotaHoje.filter((c) => !/FORA/i.test(String(c.status || ''))) : []; prog += R.length; feitas += R.filter((c) => visitouC(c)).length; }
  const frac = prog ? feitas / prog : 0;
  if (m >= 17 * 60) return 'fechamento';
  if (m < 10 * 60 + 30 && frac < 0.4) return 'abertura';
  return 'meio';
}

const ABRE_S = {
  abertura: [(n) => `☀️ Bom dia, ${n}! O plano da sua equipe hoje:`, (n) => `☀️ ${n}, bom dia! Antes do time sair, olha o placar:`, (n) => `Bom dia, ${n}! ⚽ Sua equipe começa assim:`, (n) => `☀️ Opa, ${n}! Seu ponto de partida com o time:`,
  (n) => `Bom dia, ${n}! 💪 Onde a equipe está e onde focar:`, (n) => `☀️ ${n}, bom dia! O resumo do time em poucas linhas:`, (n) => `Bom dia, ${n}! 🎯 O dia da equipe começa aqui:`, (n) => `☀️ Bom dia, ${n}! Café na mão? O time hoje:`],
  meio: [(n) => `🍽️ ${n}, metade do dia! Como está o time:`, (n) => `Opa, ${n}! 🍽️ O parcial da equipe:`, (n) => `🍽️ E aí, ${n}! Onde agir agora:`, (n) => `${n}, boa! 🍽️ A manhã da equipe em resumo:`,
  (n) => `🍽️ Oi, ${n}! O time até agora:`, (n) => `Fala, ${n}! ⚽ Fim do primeiro tempo da equipe:`, (n) => `🍽️ ${n}, pausa rápida: o placar do time:`, (n) => `Opa, ${n}! 🍽️ Quem precisa de você agora:`],
  fechamento: [(n) => `🌙 Fechando o dia, ${n}! O balanço da equipe:`, (n) => `🌙 ${n}, apito final! Como o time foi:`, (n) => `Boa, ${n}! 🌙 O dia da equipe em números:`, (n) => `🌙 Fim de jogo, ${n}! O resultado do time:`,
  (n) => `${n}, dia batalhado! 🌙 O resumo da equipe:`, (n) => `🌙 Oi, ${n}! Como foi o dia do time:`, (n) => `🌙 Valeu pelo dia, ${n}! O placar da equipe:`, (n) => `${n}, missão do dia! 🌙 A equipe:`],
};
const FECHA_S = {
  abertura: ['Bora com o time! 🚀', 'Bom jogo hoje! ⚽', 'Conta comigo! 💪', 'Foco na RET e o dia rende! 🎯', 'Vamos juntos! 🙌', 'Boas vendas para a equipe! 🛒', 'Hoje é dia de positivar! ✅', 'Sucesso, técnico! 🏆'],
  meio: ['A tarde é do time! 💪', 'Bora virar o jogo! ⚽', 'Ainda dá tempo! 🚀', 'Segue firme com a equipe! 🙌', 'Uma ligação agora muda o dia! 📞', 'Conta comigo! 💪', 'Bora pra cima! 🚀', 'Tarde boa pra positivar! ✅'],
  fechamento: ['Descansa que amanhã tem mais! 🙌', 'Obrigado pelo dia! 💪', 'Amanhã a gente vai com tudo! 🚀', 'Bom descanso! 🌙', 'Orgulho do time! ⚽', 'Valeu, técnico! 🏆', 'Amanhã tem mais jogo! ⚽', 'Recarrega as energias! 🔋'],
};

export async function respMomentoSupervisor(B, c, Ev, momentoForcado = null) {
  if (momentoForcado === 'fechamento') { try { const { respPreDia } = await import('./resumo.js'); const pd = await respPreDia(B, Ev); if (pd) return { texto: pd, momento: 'fechamento', comemora: false, incentiva: false }; } catch (e) { /* segue */ } }   // 17/11/2026
  const V = (Ev && Ev.vend ? Ev.vend : []).filter((v) => v.ehVendedorReal !== false).sort((a, b) => Number(a.rca) - Number(b.rca));
  if (!V.length) return null;
  const nomeSup = c.supervisor || c.nome, filial = String(c.filial || V[0].filial), n = titulo(String(c.nome || '').split(/\s+/)[0]) || 'time';
  const momento = momentoForcado || qualMomentoEquipe(V), ix = versao({ filial, rca: 'S' + semAc(nomeSup) }, momento);
  const vend = (v) => (v.fat || 0) + (v.pend || 0);
  // KPIs da equipe = TODOS os vendedores da equipe (inclusive setor vago), igual ao item 2 do menu (11/11: R$ 540 mil x R$ 600 mil no Victor Hugo); listas = so pessoas
  const TODOS = ((Ev && Ev.vend) || V).concat((Ev && Ev.ocultos) || []);   // + ocultos da Gestao que estao na arvore do CEVEN (mesma regra do item 2: 'tudo que existe hoje no CEVEN soma')
  const soma = (f) => TODOS.reduce((a, v) => a + (Number(f(v)) || 0), 0);
  const soAS = !V.some((v) => Array.isArray(v.rotaHoje) && v.rotaHoje.length);
  // por vendedor: rota, visitas (individual ou rota do gerente), vendido hoje, foco do dia (o MESMO do vendedor)
  const linhas = [];
  for (const v of V) {
    const x = { v, prog: 0, feitas: 0, dig: v.dig || 0, foco: [], focoOk: 0, pct: v.meta ? vend(v) / v.meta : null };
    if (Array.isArray(v.rotaHoje) && v.rotaHoje.length) {
      const RG = await rotaGerente(B, v);
      const { rota, sem, pedidoHoje } = await semCompraNaRota(B, v).catch(() => ({ rota: [], sem: [], pedidoHoje: new Map() }));
      x.prog = rota.length; x.feitas = rota.filter((r) => visitouC(r) || Number((RG.get(String(r.id_cliente)) || {}).tem_checkin) === 1).length;
      x.foco = await focoDoDia(B, v, sem);
      const semIds = new Set(sem.map((s) => String(s.c.id_cliente)));
      x.focoOk = x.foco.filter((f) => (pedidoHoje && pedidoHoje.has(f.id)) || !semIds.has(f.id)).length;
    }
    linhas.push(x);
  }
  const L = [ABRE_S[momento][ix](n), ''];
  const meta = soma((v) => v.meta), vd = soma(vend), du = diasUteisGerot().restantes, temCap = TODOS.some((v) => v.cap != null), porDia = du && temCap ? Math.max(0, meta - soma((v) => v.cap)) / du : 0;   /* 23/11/2026: (meta - captacao) / dias restantes, a conta do GEROT para grupo (3.8) */
  const dig = soma((v) => v.dig), prog = linhas.reduce((a, x) => a + x.prog, 0), feitas = linhas.reduce((a, x) => a + x.feitas, 0);
  const fTot = linhas.reduce((a, x) => a + x.foco.length, 0), fOk = linhas.reduce((a, x) => a + x.focoOk, 0);
  const lista = [];
  const linhaV = (x, extra) => { lista.push(x.v); return `• *${curto(x.v)}*${extra ? ' · ' + extra : ''}`; };   // 11/11/2026: sem posicao; o numero digitado e o CODIGO do vendedor
  if (momento === 'abertura') {
    const ont = await ontemClubeResumo(B, TODOS);
    if (ont) L.push(`📅 *Último dia útil (${ont.fmt}):* *${R$(ont.val)}* em ${N(ont.ped)} ped. (${ont.com} vendedores com venda${ont.rot ? ` · ${ont.vis}/${ont.rot} visitas` : ''})`);
    // as duas partes explicitas (11/11: o item 2 mostra so o faturado em %; aqui faturado + a faturar, como o CEVEN)
    if (meta > 0) L.push(`💰 *Acumulado:* *${pc(vd, meta)}* da meta · fat. ${R$(soma((v) => v.fat))} (${pc(soma((v) => v.fat), meta)}) + a fat. ${R$(soma((v) => v.pend))} de ${R$(meta)}`);
    if (porDia > 0) L.push(`🎯 *Hoje:* a equipe precisa captar *${R$(porDia)}* por dia útil para a meta (GEROT, ${du}d úteis)`);
    const vAS = TODOS.filter(ehAS);
    if (vAS.length) { const m = vAS.reduce((a, v) => a + (v.meta || 0), 0), f = vAS.reduce((a, v) => a + (v.fat || 0), 0); if (m > 0) L.push(`📐 Faseamento AS (60% até o dia 20): *${pc(f, m * 0.6)}* do alvo (${R$(f)} de ${R$(m * 0.6)})`); }
    const mp = soma((v) => v.metaPos); if (mp) L.push(`👥 Positivação: *${N(soma((v) => v.pos))} de ${N(mp)}* clientes`);
    const mx = TODOS.filter((v) => v.mixMes && v.mixMes.clientes_distintos);
    if (mx.length) L.push(`🧺 Mix: *${(mx.reduce((a, v) => a + v.mixMes.soma_skus_por_cliente, 0) / mx.reduce((a, v) => a + v.mixMes.clientes_distintos, 0)).toFixed(1).replace('.', ',')}* produtos por cliente`);
    const g = await recorrenciaEquipe(B, filial, nomeSup); if (g && g.meta) L.push(`🔄 Recorrência: *${N(g.positivados || 0)} de ${N(g.meta)}* da meta`);
    const st = await statusSupervisor(B, filial, nomeSup);
    if (st.compromisso === true) L.push('', '✅ Compromisso de hoje: *feito*');
    else if (st.compromisso === false) L.push('', minHM(hhmm()) < 9 * 60 + 30 ? '⏰ Compromisso de hoje: *ainda não feito* · prazo até as 09h30' : '⚠️ Compromisso de hoje: *não feito*');
    const PLN = await planejamentoHoje(B, V).catch(() => null);
    if (PLN) {
      const p = PLN.tot;
      const pts = [`*${N(p.cli)}* visitas planejadas`];
      if (p.rec) pts.push(`🔄 *${N(p.rec)}* TAG Recorrência na rota`);
      if (p.inat30) pts.push(`⏳ *${N(p.inat30)}* +30d sem comprar`);
      if (p.curtos) pts.push(`⚠️ *${N(p.curtos)}* <20 visitas`);
      if (p.prospects) pts.push(`🆕 *${N(p.prospects)}* prospects`);
      if (p.bloqN) pts.push(`🔒 *${N(p.bloqN)}* bloqueados (${R$(p.bloqV)})`);
      L.push('', `🎯 *Oportunidades de hoje:* ${pts.join(' · ')}`);
    }
    // RET sugerida: vendedor de rota mais atras do ritmo da meta, com os 5 de foco dele
    const cand = linhas.filter((x) => x.prog && x.pct != null).sort((a, b) => a.pct - b.pct)[0];
    if (cand) { L.push('', `🚗 *RET sugerida: ${curto(cand.v)}* (${pc(vend(cand.v), cand.v.meta)} da meta, o mais atrás da equipe)`); if (cand.foco.length) { const rep = new Set(cand.foco.map((f) => f.nome).filter((nm, i, a) => a.indexOf(nm) !== i)); L.push(`   Foco dele hoje: ${cand.foco.slice(0, 5).map((f) => f.nome + (rep.has(f.nome) ? ` (#${f.id})` : '')).join(' · ')}`); } }
    if (!soAS && minHM(hhmm()) >= 9 * 60 + 30) { const semCk = linhas.filter((x) => x.prog && !x.feitas); L.push('', `🚶 Rota: *${linhas.filter((x) => x.feitas).length} de ${linhas.filter((x) => x.prog).length}* vendedores já começaram` + (semCk.length ? ` · ainda sem check-in: ${semCk.slice(0, 4).map((x) => curto(x.v)).join(', ')}` : '')); }
    else if (!soAS && linhas.some((x) => x.feitas > 0)) { L.push('', `🚶 Rota: *${linhas.filter((x) => x.feitas).length} de ${linhas.filter((x) => x.prog).length}* vendedores já iniciaram os check-ins`); }
    if (porDia > 0) L.push(`💡 Para o ritmo da meta, a equipe precisa de *${R$(porDia)}* por dia útil.`);
  } else if (momento === 'meio') {
    if (meta > 0) L.push(`📊 *Mês:* *${pc(vd, meta)}* da meta${porDia > 0 ? ` · ritmo hoje: *${R$(porDia)}*` : ''}`);
    if (!soAS && prog) L.push(`🚶 Visitas: *${feitas} de ${prog}*`);
    const pedEq = soma((v) => v.ped);
    L.push(`📝 Vendido hoje: *${R$(dig)}*` + (pedEq ? ` em ${N(pedEq)} ${pedEq === 1 ? 'cliente' : 'clientes'}` : ''));
    if (fTot && fOk > 0) L.push(`🎯 Foco da equipe: *${fOk} de ${fTot}* clientes já compraram`);
    const ligarRota = linhas.filter((x) => x.prog && x.feitas && !(x.dig > 0) && !/VAGO|SEM VENDEDOR/i.test(String(x.v.nome || ''))).sort((a, b) => b.feitas - a.feitas);
    const ligarSemCk = (!ligarRota.length && minHM(hhmm()) >= 10 * 60) ? linhas.filter((x) => !(x.dig > 0) && !/VAGO|SEM VENDEDOR/i.test(String(x.v.nome || ''))) : [];
    const ligar = ligarRota.length ? ligarRota : ligarSemCk;
    if (ligar.length) { L.push('', ligarRota.length ? '📞 *Ligar agora (rota e sem pedido):*' : '📞 *Ligar agora (sem pedido hoje):*'); for (const x of ligar.slice(0, 5)) L.push(linhaV(x, ligarRota.length ? `${x.feitas} de ${x.prog} visitas · R$ 0` : `sem check-in · R$ 0`)); }
    const resto = linhas.filter((x) => !ligar.includes(x)).sort((a, b) => (b.dig || 0) - (a.dig || 0));
    if (resto.length) { L.push('', '*Equipe hoje:*'); for (const x of resto.slice(0, 12)) L.push(linhaV(x, `${R$(x.dig)}${x.prog ? ` · ${x.feitas}/${x.prog} visitas` : ''}${x.foco.length && x.focoOk > 0 ? ` · foco ${x.focoOk}/${x.foco.length}` : ''}`)); if (resto.length > 12) { const rem = resto.length - 12; L.push(`_+${rem} ${rem === 1 ? 'vendedor' : 'vendedores'}_`); } }
    L.push('', `👉 *Digite o código do vendedor* (ex.: *${(lista[0] || V[0]).rca}*) para abrir o menu dele.`);
  } else {
    if (!soAS && prog) L.push(`🚶 Visitas: *${feitas} de ${prog}*`);
    L.push(`📝 Vendido hoje: *${R$(dig)}* · positivou *${N(soma((v) => v.ped))}* cliente(s)`);
    if (fTot && fOk > 0) L.push(`🎯 Foco da equipe: *${fOk} de ${fTot}* viraram pedido`);
    try { const lc = await B.lances(); const rcas = new Set(V.map((v) => v.filial + '|' + v.rca)); const hj = lc ? (lc.lances || []).filter((l) => rcas.has(l.filial + '|' + String(l.rca))) : []; if (hj.length) L.push(`⚽ Liga hoje: *${hj.reduce((a, l) => a + (l.pontos || 0), 0)} pontos* da equipe em ${hj.length} lance(s)`); } catch (e) { /* sem liga */ }
    const top = linhas.filter((x) => x.dig > 0).sort((a, b) => b.dig - a.dig).slice(0, 3);
    if (top.length) { L.push('', '🏆 *Destaques do dia (para elogiar):*'); for (const x of top) L.push(linhaV(x, `${R$(x.dig)}${x.foco.length ? ` · foco ${x.focoOk}/${x.foco.length}` : ''}`)); }
    const aten = linhas.filter((x) => x.prog && !(x.dig > 0)).slice(0, 4);
    if (aten.length) { L.push('', '👀 *Atenção amanhã (rota e sem pedido hoje):*'); for (const x of aten) L.push(linhaV(x, `${x.feitas} de ${x.prog} visitas`)); }
    if (lista.length) L.push('', `👉 *Digite o código do vendedor* (ex.: *${(lista[0] || V[0]).rca}*) para abrir o menu dele.`);
  }
  L.push('', FECHA_S[momento][(ix + 3) % 8], '_Quer ver mais? Escreva *mais*._', `〔MS:${momento}〕`);
  const comemora = momento === 'fechamento' ? (fTot > 0 && fOk / fTot >= 0.5) : momento === 'meio' ? (porDia > 0 && dig >= porDia * 0.5) : (ix % 2 === 0);
  const incentiva = !comemora && (momento === 'meio' ? (fTot > 0 && fOk === 0 && dig < porDia * 0.25) : momento === 'fechamento' ? (fTot > 0 && fOk === 0) : false);
  return { texto: L.join('\n'), momento, comemora, incentiva, vendedores: lista.map((v) => ({ filial: v.filial, rca: String(v.rca), nome: v.nome })) };
}

// =========================================================================
// 3 MOMENTOS DO GERENTE (Vitorio, 11/11/2026: 'falta o do gerente... ele ve resumo dos supervisores... dai abre por supervisor... depois abre por vendedor')
//   Mesma base do vendedor e do supervisor. Filial (ou grupo, em TPH/MCD) -> supervisores numerados -> o numero abre o MOMENTO DO SUPERVISOR -> o numero abre o vendedor.
//   O que os gerentes pedem (144 mensagens): numeros por supervisor, faturado + carteira, venda de hoje, piores vendedores, sem pedido hoje.
// =========================================================================
export function supervisoresDaEquipe(V) {
  const m = new Map();
  for (const v of V) { const s = String(v.supervisor || 'sem supervisor'); if (!m.has(s)) m.set(s, []); m.get(s).push(v); }
  return [...m.entries()].filter(([s]) => !/^(sem supervisor|GERENTE)/i.test(s)).sort((a, b) => a[0].localeCompare(b[0]));
}
const ABRE_G = {
  abertura: [(n, f) => `☀️ Bom dia, ${n}! A ${f} começa o dia assim:`, (n, f) => `Bom dia, ${n}! ⚽ O plano da ${f} hoje:`, (n, f) => `☀️ ${n}, bom dia! Onde a ${f} está e onde focar:`, (n, f) => `☀️ Opa, ${n}! Seu ponto de partida na ${f}:`,
  (n, f) => `Bom dia, ${n}! 💪 A ${f} em poucas linhas:`, (n, f) => `☀️ Bom dia, ${n}! O placar da ${f}:`, (n, f) => `Bom dia, ${n}! 🎯 O dia da ${f} começa aqui:`, (n, f) => `☀️ ${n}, café na mão? A ${f} hoje:`],
  meio: [(n, f) => `🍽️ ${n}, metade do dia! Como está a ${f}:`, (n, f) => `Opa, ${n}! 🍽️ O parcial da ${f}:`, (n, f) => `🍽️ E aí, ${n}! Onde agir na ${f}:`, (n, f) => `${n}, boa! 🍽️ A manhã da ${f}:`,
  (n, f) => `🍽️ Oi, ${n}! A ${f} até agora:`, (n, f) => `Fala, ${n}! ⚽ Fim do primeiro tempo da ${f}:`, (n, f) => `🍽️ ${n}, o placar da ${f}:`, (n, f) => `Opa, ${n}! 🍽️ Quem precisa de você na ${f}:`],
  fechamento: [(n, f) => `🌙 Fechando o dia, ${n}! O balanço da ${f}:`, (n, f) => `🌙 ${n}, apito final na ${f}:`, (n, f) => `Boa, ${n}! 🌙 O dia da ${f} em números:`, (n, f) => `🌙 Fim de jogo, ${n}! A ${f} hoje:`,
  (n, f) => `${n}, dia batalhado! 🌙 A ${f}:`, (n, f) => `🌙 Oi, ${n}! Como foi o dia da ${f}:`, (n, f) => `🌙 Valeu pelo dia, ${n}! O placar da ${f}:`, (n, f) => `${n}, missão do dia! 🌙 A ${f}:`],
};
export async function respMomentoGerente(B, c, Ev, momentoForcado = null) {
  const V = (Ev && Ev.vend ? Ev.vend : []).filter((v) => v.ehVendedorReal !== false);
  if (!V.length) return null;
  const TODOS = ((Ev && Ev.vend) || V).concat((Ev && Ev.ocultos) || []);
  const filial = String(c.filial || V[0].filial), nomeF = filial + (c.grupo ? ' · ' + titulo(c.grupo) : ''), n = nomeLimpo(c.nome, 'time');
  const momento = momentoForcado || qualMomentoEquipe(V), ix = versao({ filial, rca: 'G' + (c.grupo || '') }, momento);
  const vend = (v) => (v.fat || 0) + (v.pend || 0), soma = (L, f) => L.reduce((a, v) => a + (Number(f(v)) || 0), 0);
  // visitas = mesma conta do supervisor e do vendedor: check-in individual OU tem_checkin na rota do gerente (11/11: 67 x 69 na equipe do Eder)
  const RGf = new Map(); try { const { results } = await B.env.DB.prepare('SELECT json FROM rota_gerente_dia WHERE data_ref = ? AND filial = ?').bind(hojeSP(), filial).all(); for (const r of results || []) { let a2 = []; try { a2 = JSON.parse(r.json); } catch (e) { continue; } for (const x of a2) RGf.set(String(x.id_representante) + '|' + String(x.id_cliente), x); } } catch (e) { /* sem rota do gerente */ }
  const visitas = (L) => { let p = 0, f = 0; for (const v of L) { const vis = new Set(), R = Array.isArray(v.rotaHoje) ? v.rotaHoje.filter((x) => !/FORA/i.test(String(x.status || '')) && !vis.has(String(x.id_cliente)) && vis.add(String(x.id_cliente))) : []; p += R.length; f += R.filter((x) => visitouC(x) || Number((RGf.get(String(v.rca) + '|' + String(x.id_cliente)) || {}).tem_checkin) === 1).length; } return { p, f }; };
  const S = supervisoresDaEquipe(V), meta = soma(TODOS, (v) => v.meta), vd = soma(TODOS, vend), du = diasUteisGerot().restantes;
  let porDia = 0; try { const { kpisMes } = await import('../../fatos/index.js'); const K = await kpisMes(B.env.DB, { nivel: 'filial', filiais: [filial] }); porDia = K && K.nec != null ? K.nec : 0; } catch (e) { porDia = 0; }   /* 23/11/2026: Necessidade dia captacao da filial no GEROT (3.8) */
  const st = momento === 'abertura' ? await Promise.all(S.map(([s]) => statusSupervisor(B, filial, s))) : [];
  const L = [ABRE_G[momento][ix](n, nomeF), ''];
  if (momento === 'abertura') {
    const ont = await ontemClubeResumo(B, TODOS);
    if (ont) L.push(`📅 *Último dia útil (${ont.fmt}):* *${R$(ont.val)}* em ${N(ont.ped)} ped.${ont.rot ? ` · ${N(ont.vis)}/${N(ont.rot)} visitas` : ''}`);
  }
  if (meta > 0) L.push(`💰 *Acumulado:* *${pc(vd, meta)}* da meta (${R$(vd)} de ${R$(meta)}) · fat. ${R$(soma(TODOS, (v) => v.fat))} (${pc(soma(TODOS, (v) => v.fat), meta)}) + a fat. ${R$(soma(TODOS, (v) => v.pend))}`);
  // Mesma fonte de resumo.js para o gerente de filial: macro.dig / macro.pedidos (inclui todos os canais/ocultos)
  const vi = visitas(V);
  const dig = (!c.grupo && Ev && Ev.macro && Ev.macro.dig != null) ? Number(Ev.macro.dig) : soma(TODOS, (v) => v.dig);
  const ped = (!c.grupo && Ev && Ev.macro && Ev.macro.pedidos != null) ? Number(Ev.macro.pedidos) : soma(TODOS, (v) => v.ped);
  let posG = soma(TODOS, (v) => v.pos), mp = soma(TODOS, (v) => v.metaPos);
  if (!c.grupo) {
    try { const gf = (await posGerotFiliais(B)).get(filial); if (gf) { if (gf.pos != null) posG = gf.pos; if (gf.metaPos != null) mp = gf.metaPos; } } catch (e) { /* usa soma */ }
  }
  if (momento === 'abertura') {
    if (porDia > 0) L.push(`🎯 *Ritmo necessário (GEROT):* a ${filial} precisa captar *${R$(porDia)}*/dia útil (${du}d úteis)`);
    if (mp) L.push(`👥 Positivação: *${N(posG)} de ${N(mp)}* clientes`);
    const vAS = TODOS.filter(ehAS); if (vAS.length) { const m = soma(vAS, (v) => v.meta), f = soma(vAS, (v) => v.fat); if (m > 0) L.push(`📐 Faseamento AS (60% até o dia 20): *${pc(f, m * 0.6)}* do alvo`); }
    try { const g = await B.env.DB.prepare("SELECT objetivo, meta, positivados FROM gerot_recorrencia_pasta WHERE mes = ? AND filial = ? AND nivel = 'filial' LIMIT 1").bind(hojeSP().slice(0, 7), filial).first(); if (g && g.meta && !c.grupo) L.push(`🔄 Recorrência: *${N(g.positivados || 0)} de ${N(g.meta)}* da meta`); } catch (e) { /* sem GEROT */ }
    const PLN = await planejamentoHoje(B, V).catch(() => null);
    if (PLN) {
      const p = PLN.tot;
      const pts = [`*${N(p.cli)}* visitas planejadas (${N(p.vend)} vend.)`];
      if (p.curtos) pts.push(`⚠️ *${N(p.curtos)}* <20 visitas`);
      if (p.rec) pts.push(`🔄 *${N(p.rec)}* TAG Recorrência`);
      if (p.inat30) pts.push(`⏳ *${N(p.inat30)}* +30d sem compra`);
      if (p.prospects) pts.push(`🆕 *${N(p.prospects)}* prospects`);
      if (p.bloqN) pts.push(`🔒 *${N(p.bloqN)}* bloqueados (${R$(p.bloqV)})`);
      L.push(`🎯 *Oportunidades de hoje:* ${pts.join(' · ')}`);
    }
    const semComp = S.filter((x, i) => st[i] && st[i].compromisso === false).map(([s]) => titulo(s.split(' ')[0]));
    if (st.length) L.push(`🗓️ Compromisso: *${S.length - semComp.length} de ${S.length}* supervisores` + (semComp.length ? ` · faltam: ${semComp.join(', ')}` : ' ✅'));
  } else {
    if (mp) L.push(`👥 Positivação: *${N(posG)} de ${N(mp)}* clientes`);
    if (porDia > 0) { const fh = Math.max(0, porDia - dig); L.push(fh > 0 ? `🎯 *Ritmo de hoje:* meta *${R$(porDia)}* · faltam *${R$(fh)}*` : `🎯 *Ritmo de hoje:* *batido!* (meta ${R$(porDia)}) 🎉`); }
    if (vi.p) L.push(`🚶 Visitas: *${vi.f} de ${vi.p}*`);
    L.push(`📝 Digitado hoje: *${R$(dig)}*` + (ped ? ` em *${N(ped)}* ${ped === 1 ? 'pedido' : 'pedidos'}` : ''));
    const semPed = V.filter((v) => Array.isArray(v.rotaHoje) && v.rotaHoje.some((x) => minHM(x.checkin_horario) != null) && !(v.dig > 0));
    if (semPed.length) L.push(`📞 Vendedores com visita e sem pedido: *${semPed.length}* · escreva *zerados* para ver quem são`);
    if (momento === 'fechamento') { try { const lc = await B.lances(); const rcas = new Set(V.map((v) => v.filial + '|' + v.rca)); const hj = lc ? (lc.lances || []).filter((l) => rcas.has(l.filial + '|' + String(l.rca))) : []; if (hj.length) L.push(`⚽ Liga hoje: *${hj.reduce((a, l) => a + (l.pontos || 0), 0)} pontos* da ${filial}`); } catch (e) { /* sem liga */ } }
  }
  L.push('', '*Supervisores:*');
  S.forEach(([s, Vs], i) => {
    const vs = visitas(Vs), d = soma(Vs, (v) => v.dig), m = soma(Vs, (v) => v.meta);
    const extra = momento === 'abertura' ? `${m ? pc(soma(Vs, vend), m) + ' da meta' : 'sem meta'}${st[i] && st[i].compromisso === false ? ' · ⏰ sem compromisso' : st[i] && st[i].compromisso ? ' · ✅' : ''}` : `hoje ${R$(d)}${vs.p ? ` · ${vs.f}/${vs.p} visitas` : ''}${m ? ` · ${pc(soma(Vs, vend), m)} da meta` : ''}`;
    L.push(`${i + 1}. *${titulo(s.split(' ').slice(0, 2).join(' '))}* · ${extra}`);
  });
  if (momento !== 'abertura') { const ordem = S.map(([s, Vs]) => [s, soma(Vs, (v) => v.dig)]).sort((a, b) => b[1] - a[1]); if (ordem.length > 1) L.push('', `🏆 Melhor do dia: *${titulo(ordem[0][0].split(' ')[0])}* (${R$(ordem[0][1])}) · 👀 atenção: *${titulo(ordem[ordem.length - 1][0].split(' ')[0])}* (${R$(ordem[ordem.length - 1][1])})`); }
  L.push('', '👉 *Digite o número do supervisor* para abrir a equipe dele.', '', FECHA_S[momento === 'abertura' ? 'abertura' : momento][(ix + 3) % 8], '_Quer ver mais? Escreva *mais*._', `〔MG:${momento}〕`);
  const comemora = momento === 'fechamento' ? (porDia > 0 && dig >= porDia) : momento === 'meio' ? (porDia > 0 && dig >= porDia * 0.5) : (ix % 2 === 0);
  return { texto: L.join('\n'), momento, comemora, incentiva: false, supervisores: S.map(([s]) => s) };
}

// =========================================================================
// 3 MOMENTOS DA DIRETORIA / CEO (Vitorio, 13/11/2026: "um diretor manda bom dia... o que ele quer saber?")
//   Visao executiva do Grupo (11 filiais) pela base unica (GEROT + Clube + CEVEN fallback):
//   faturado + a faturar vs meta e ritmo do calendario, positivacao e recorrencia GEROT, digitado e rota de hoje (Clube),
//   placar das 11 filiais, lances da Liga, leitura do Jota (pior filial e maior foco de zerados) + atalhos diretos.
// =========================================================================
const ABRE_D = {
  abertura: [
    (n) => `☀️ Bom dia, ${n}! O grupo começa o dia assim:`,
    (n) => `☀️ ${n}, bom dia! O placar do Brasil (11 filiais):`,
    (n) => `Bom dia, ${n}! ⚽ O retrato executivo do grupo hoje:`,
    (n) => `☀️ Opa, ${n}! Seu briefing de abertura nas 11 filiais:`,
    (n) => `Bom dia, ${n}! 💪 O grupo em poucas linhas agora:`,
    (n) => `☀️ ${n}, bom dia! Onde o Brasil está e onde cobrar:`,
    (n) => `Bom dia, ${n}! 🎯 O dia comercial das 11 filiais:`,
    (n) => `☀️ ${n}, café na mão? O placar do grupo hoje:`,
  ],
  meio: [
    (n) => `🍽️ ${n}, parcial do dia! Como está o grupo agora:`,
    (n) => `Opa, ${n}! 🍽️ O pulso das 11 filiais até aqui:`,
    (n) => `🍽️ E aí, ${n}! O Brasil neste momento:`,
    (n) => `${n}, boa! 🍽️ O parcial executivo do grupo:`,
    (n) => `🍽️ Oi, ${n}! O grupo até agora nas 11 filiais:`,
    (n) => `Fala, ${n}! ⚽ Fim do primeiro tempo no Brasil:`,
    (n) => `🍽️ ${n}, o placar atualizado do grupo:`,
    (n) => `Opa, ${n}! 🍽️ Quem puxa e quem precisa de atenção:`,
  ],
  fechamento: [
    (n) => `🌙 Fechando o dia, ${n}! O balanço do grupo:`,
    (n) => `🌙 ${n}, apito final! Como fecharam as 11 filiais:`,
    (n) => `Boa, ${n}! 🌙 O fechamento executivo do Brasil:`,
    (n) => `🌙 Fim de jogo, ${n}! O resultado do grupo hoje:`,
    (n) => `${n}, dia batalhado! 🌙 O balanço das 11 filiais:`,
    (n) => `🌙 Oi, ${n}! O placar de fechamento do grupo:`,
    (n) => `🌙 Valeu pelo dia, ${n}! O resumo do Brasil:`,
    (n) => `${n}, resumo da noite! 🌙 As 11 filiais hoje:`,
  ],
};

export async function respMomentoDiretoria(B, c, Ev, momentoForcado = null) {
  const V = (Ev && Ev.vend ? Ev.vend : []).filter((v) => v.ehVendedorReal !== false);
  const TODOS = ((Ev && Ev.vend) || V).concat((Ev && Ev.ocultos) || []);
  if (!TODOS.length) return null;
  const n = nomeLimpo(c.nome, 'time');
  const mNow = minHM(hhmm());
  const momento = momentoForcado || (mNow < 11 * 60 ? 'abertura' : mNow < 17 * 60 ? 'meio' : 'fechamento');
  const ix = versao({ filial: 'BR', rca: 'DIR' }, momento);
  const vend = (v) => (v.fat || 0) + (v.pend || 0);
  const soma = (L, f) => L.reduce((a, v) => a + (Number(f(v)) || 0), 0);

  let gFil = new Map(), clubeHoje = new Map();
  try { gFil = await posGerotFiliais(B); } catch (e) { gFil = new Map(); }
  try {
    if (B && B.env && B.env.DB) {
      const { results } = await B.env.DB.prepare('SELECT filial, SUM(total_pedido) dig, SUM(ped_total) ped FROM cv_venda_dia WHERE dia = ? GROUP BY filial').bind(hojeSP()).all();
      for (const r of results || []) clubeHoje.set(r.filial, { dig: Number(r.dig || 0), ped: Number(r.ped || 0) });
    }
  } catch (e) { /* sem clube hoje */ }

  const Vr = V.filter((v) => v.varejo);
  const gmGerot = await lerGerotMes(B).catch(() => null);
  const gerMap = new Map(((gmGerot && gmGerot.G) || []).map((g) => [g.filial, g]));
  const porFilTot = [];
  const porFil = [];
  for (const sig of FILIAIS) {
    const Tf = TODOS.filter((v) => v.filial === sig);
    const Vf = Vr.filter((v) => v.filial === sig);
    const gf = gFil.get(sig);
    const ch = clubeHoje.get(sig);
    const mF = (gf && gf.meta != null) ? gf.meta : soma(Tf, (v) => v.meta);
    const fF = (gf && gf.fat != null) ? gf.fat : soma(Tf, (v) => v.fat);
    const pF = (gf && gf.pend != null) ? gf.pend : soma(Tf, (v) => v.pend);
    const vdF = fF + pF;
    const dF = ((Ev.porFilial && Ev.porFilial[sig] && Ev.porFilial[sig].macro && Ev.porFilial[sig].macro.dig) || soma(Tf, (v) => v.dig)) || (ch ? ch.dig : 0);
    const pedF = (Ev.porFilial && Ev.porFilial[sig] && Ev.porFilial[sig].macro && Ev.porFilial[sig].macro.pedidos) || (ch ? ch.ped : 0);
    const zF = Vf.filter((v) => v.zerado).length;
    if (mF > 0 || dF > 0) porFilTot.push({ sig, mF, fF, pF, vdF, dF, pedF, zF, pct: mF ? vdF / mF : 0 });

    if (!FILIAIS_DUPLAS.has(sig)) {
      if (mF > 0 || dF > 0) porFil.push({ sig, mF, fF, pF, vdF, dF, pedF, zF, pct: mF ? vdF / mF : 0 });
    } else {
      const grpSet = new Set();
      for (const v of Tf) grpSet.add(chaveGerencia(v));
      for (const g of (gmGerot && gmGerot.G) || []) if (g.filialBase === sig) grpSet.add(g.filial);
      const outSig = `${sig} · Outros`;
      let sumD = 0, sumVd = 0, sumM = 0;
      for (const gRot of grpSet) {
        if (gRot === outSig) continue;
        const Tg = Tf.filter((v) => chaveGerencia(v) === gRot);
        const Vg = Vf.filter((v) => chaveGerencia(v) === gRot);
        const gx = gerMap.get(gRot);
        const gmF = (gx && gx.meta != null) ? gx.meta : soma(Tg, (v) => v.meta);
        const gfF = (gx && gx.fat != null) ? gx.fat : soma(Tg, (v) => v.fat);
        const gpF = (gx && gx.cart != null) ? gx.cart : soma(Tg, (v) => v.pend);
        const gvdF = gfF + gpF;
        const gdF = soma(Tg, (v) => v.dig);
        const gpedF = soma(Tg, (v) => v.ped);
        const gzF = Vg.filter((v) => v.zerado).length;
        sumD += gdF; sumVd += gvdF; sumM += gmF;
        if (gmF > 0 || gdF > 0 || gvdF > 0) porFil.push({ sig: gRot, mF: gmF, fF: gfF, pF: gpF, vdF: gvdF, dF: gdF, pedF: gpedF, zF: gzF, pct: gmF ? gvdF / gmF : 0 });
      }
      const remD = dF - sumD, remVd = vdF - sumVd, remM = mF - sumM;
      if (Math.abs(remD) > 100 || Math.abs(remVd) > 1000 || Math.abs(remM) > 1000) {
        const TgO = Tf.filter((v) => chaveGerencia(v) === outSig);
        const VgO = Vf.filter((v) => chaveGerencia(v) === outSig);
        const gxO = gerMap.get(outSig);
        const omF = (gxO && gxO.meta != null) ? gxO.meta : Math.max(0, remM);
        const ofF = (gxO && gxO.fat != null) ? gxO.fat : Math.max(0, fF - soma(Tf.filter((v) => chaveGerencia(v) !== outSig), (v) => v.fat));
        const opF = (gxO && gxO.cart != null) ? gxO.cart : Math.max(0, pF - soma(Tf.filter((v) => chaveGerencia(v) !== outSig), (v) => v.pend));
        const ovdF = ofF + opF;
        porFil.push({ sig: outSig, mF: omF, fF: ofF, pF: opF, vdF: ovdF, dF: Math.max(0, remD), pedF: Math.max(0, pedF - soma(Tf.filter((v) => chaveGerencia(v) !== outSig), (v) => v.ped)), zF: VgO.filter((v) => v.zerado).length, pct: omF ? ovdF / omF : 0 });
      }
    }
  }
  const fat = porFilTot.reduce((a, f) => a + f.fF, 0), pend = porFilTot.reduce((a, f) => a + f.pF, 0), meta = porFilTot.reduce((a, f) => a + f.mF, 0), vd = fat + pend;
  const du = diasUteisGerot().restantes; let porDia = 0; try { const { kpisMes } = await import('../../fatos/index.js'); const K = await kpisMes(B.env.DB, { nivel: 'brasil' }); porDia = K && K.nec != null ? K.nec : 0; } catch (e) { porDia = 0; }   /* 23/11/2026: max(0, soma das metas - soma das captacoes) / dias restantes (3.8) */
  const { tot, pass } = diasUteisMes(), esp = tot ? (pass / tot * 100) : 0;
  const prVd = meta ? (vd / meta * 100) : 0;

  let pos = soma(TODOS, (v) => v.pos), mpos = soma(TODOS, (v) => v.metaPos);
  if (gFil && gFil.size) {
    let gp = 0, gm = 0;
    for (const g of gFil.values()) { gp += g.pos || 0; gm += g.metaPos || 0; }
    if (gp > 0 || gm > 0) { pos = gp; if (gm > 0) mpos = gm; }
  }

  let recPos = 0, recMeta = 0;
  try {
    const gr = await B.env.DB.prepare("SELECT sum(meta) meta, sum(positivados) positivados FROM gerot_recorrencia_pasta WHERE mes = ? AND nivel = 'filial'").bind(hojeSP().slice(0, 7)).first();
    if (gr && gr.meta) { recPos = Number(gr.positivados || 0); recMeta = Number(gr.meta || 0); }
  } catch (e) { /* sem recorrencia */ }

  const dig = porFilTot.reduce((a, f) => a + f.dF, 0) || (Ev.macro && Ev.macro.dig) || soma(V, (v) => v.dig);
  const ped = porFilTot.reduce((a, f) => a + f.pedF, 0) || (Ev.macro && Ev.macro.pedidos) || soma(V, (v) => v.ped);
  const visF = soma(Vr, (v) => v.visF), visP = soma(Vr, (v) => v.visP), zerados = Vr.filter((v) => v.zerado).length;

  const ehAbertura = momento === 'abertura';
  const L = [ABRE_D[momento][ix](n), ''];
  if (new Date(hojeSP() + 'T12:00:00Z').getUTCDay() === 0) L.push('📅 _Hoje é domingo (filiais paradas; números até o último dia útil)._', '');
  if (ehAbertura) {
    const ont = await ontemClubeResumo(B, TODOS, true);
    if (ont) L.push(`📅 *Último dia útil (${ont.fmt}, Clube):* *${R$(ont.val)}* em *${N(ont.ped)}* pedidos` + (ont.rot ? ` · ${N(ont.vis)}/${N(ont.rot)} visitas` : ''));
  }

  if (meta > 0) {
    L.push(`💰 *Vendido (fat. + a faturar):* *${pc(vd, meta)}* da meta (${R$(vd)} de ${R$(meta)})`);
    L.push(`   Faturado: ${R$(fat)} (${pc(fat, meta)}) · A faturar: ${R$(pend)}`);
    const statusRitmo = prVd >= esp ? '📈 acima do ritmo' : prVd >= esp * 0.9 ? '⚖️ jogo apertado' : '⚠️ abaixo do ritmo';
    L.push(`📊 *Ritmo:* ${statusRitmo} (calendário pede *${esp.toFixed(0)}%*)` + (du && meta > vd ? ` · precisa *${R$(porDia)}/dia útil* (${du}d)` : ''));
  }
  if (mpos > 0) L.push(`👥 *Positivação (GEROT):* *${N(pos)} de ${N(mpos)}* (${pc(pos, mpos)})` + (recMeta > 0 ? ` · 🔄 Recorrência: *${N(recPos)} de ${N(recMeta)}* (${pc(recPos, recMeta)})` : ''));
  // 24/11/2026 (Vitorio): na ABERTURA nao mostrar venda/zerados de hoje — mostrar OPORTUNIDADES do dia (visitas, <20, TAG recorrencia, +30d, prospects, bloqueados).
  const PLN = ehAbertura ? await planejamentoHoje(B, TODOS).catch(() => null) : null;
  if (ehAbertura) {
    if (PLN) {
      const p = PLN.tot;
      const pts = [`*${N(p.cli)}* visitas planejadas (${N(p.vend)} vend.)`];
      if (p.curtos) pts.push(`⚠️ *${N(p.curtos)}* varejo < 20 visitas`);
      if (p.rec) pts.push(`🔄 *${N(p.rec)}* TAG Recorrência na rota`);
      if (p.inat30) pts.push(`⏳ *${N(p.inat30)}* +30d sem compra na rota`);
      if (p.prospects) pts.push(`🆕 *${N(p.prospects)}* prospects mapeados`);
      if (p.bloqN) pts.push(`🔒 *${N(p.bloqN)}* pedidos bloqueados (${R$(p.bloqV)})`);
      L.push(`🎯 *Oportunidades de hoje:* ${pts.join(' · ')}`);
    } else {
      L.push('🎯 *Oportunidades de hoje:* rota do Clube em carregamento.');
    }
  } else {
    L.push(`📝 *Hoje (Clube):* *${R$(dig)}* em *${N(ped)}* pedidos` + (ped ? ` (ticket ${R$(dig / ped)})` : ''));
    if (visP > 0) L.push(`🚶 *Rota varejo:* *${N(visF)} de ${N(visP)}* visitas · ⚠️ *${zerados}* em rota sem pedido`);
  }

  try {
    if (await (await import('../../champions_encerrada.js')).championsEncerrada(B.env.DB)) throw new Error('liga encerrada');   // 02/01/2027: sem Liga no resumo da diretoria
    const [lc, lg] = await Promise.all([B.lances(), B.liga()]);
    const lances = (lc && lc.lances) || [];
    const lider = lg && lg.filiais && lg.filiais[0];
    if (lances.length || lider) {
      const gols = lances.filter((l) => l.nivel === 'gol').length;
      const pen = lances.filter((l) => l.nivel === 'penalti').length;
      L.push(`⚽ *Liga:* ${lances.length ? `${gols} gol(s) · ${pen} pênalti(s) hoje` : 'sem lances hoje'}` + (lider ? ` · 🏆 Líder: *${lider.sigla}* (${lider.pts_tabela} pts)` : ''));
    }
  } catch (e) { /* sem liga */ }

  // Por filial / gerencia: 14 carteiras ordenadas por % vendido (fat + a faturar / meta)
  porFil.sort((a, b) => b.pct - a.pct);
  if (porFil.length) {
    L.push('', ehAbertura ? '*Por filial / gerência (% vendido · fat. · oportunidades hoje):*' : '*Por filial / gerência (% vendido · fat. · hoje):*');
    for (const f of porFil) {
      const p0 = PLN && PLN.porFilial.get(f.sig);
      if (ehAbertura) {
        const opp = !p0 ? 'sem rota carregada hoje'
          : p0.cli > 0 ? `${N(p0.cli)} vis. · 🔄 ${N(p0.rec)} rec. · ⏳ ${N(p0.inat30)} +30d` + (p0.curtos.length ? ` · ⚠️ ${p0.curtos.length} <20v` : '') + (p0.bloqN ? ` · 🔒 ${p0.bloqN} blq.` : '')
            : [p0.prospects ? `🆕 ${N(p0.prospects)} prosp.` : '', p0.bloqN ? `🔒 ${p0.bloqN} blq.` : ''].filter(Boolean).join(' · ') || 'sem rota carregada hoje';
        L.push(`• *${f.sig}* ${pc(f.vdF, f.mF)} (fat ${pc(f.fF, f.mF)}) · ${opp}`);
      } else {
        L.push(`• *${f.sig}* ${pc(f.vdF, f.mF)} (fat ${pc(f.fF, f.mF)}) · hoje ${R$(f.dF)}` + (visP > 0 ? ` · ${f.zF} zer.` : ''));
      }
    }
    const reaisF = porFil.filter((x) => !String(x.sig).endsWith('· Outros'));
    const poolF = reaisF.length ? reaisF : porFil;
    const pior = poolF[poolF.length - 1];
    const obs = [];
    if (pior) obs.push(`cobrar *${pior.sig}* (${pc(pior.vdF, pior.mF)} da meta, a mais atrás)`);
    if (ehAbertura) {
      const maisInat = PLN ? [...PLN.porFilial.entries()].filter(([k, o]) => o.inat30 > 0 && !k.endsWith('· Outros')).sort((a, b) => b[1].inat30 - a[1].inat30)[0] : null;
      if (maisInat && (!pior || maisInat[0] !== pior.sig)) obs.push(`atacar *${maisInat[0]}* (${N(maisInat[1].inat30)} +30d e 🔄 ${N(maisInat[1].rec)} rec. na rota)`);
    } else {
      const maisZer = visP > 0 ? poolF.slice().sort((a, b) => b.zF - a.zF)[0] : null;
      if (maisZer && maisZer.zF > 0 && (!pior || maisZer.sig !== pior.sig)) obs.push(`destravar *${maisZer.sig}* (${maisZer.zF} zerados em rota)`);
    }
    if (obs.length) L.push('', `💡 *Leitura do Jota:* ${obs.join(' e ')}.`);
  }

  L.push('', '_Peça uma filial (ex.: "TPH"), "indústrias", "zerados", "liga", "recorrência" ou "+mix"._', `〔MD:${momento}〕`);
  const comemora = momento === 'fechamento' ? (porDia > 0 && dig >= porDia) : momento === 'meio' ? (porDia > 0 && dig >= porDia * 0.5) : prVd >= esp;
  return { texto: L.join('\n'), momento, comemora, incentiva: false };
}

// VESPERTINA DO SUPERVISOR (03/12/2026, Vitorio #662/#696): 2 piores desempenhos do dia em blocos separados + o que atacar
export async function respVespertinaSupervisor(B, c, Ev) {
  const V0 = ((Ev && Ev.vend) || []).filter((v) => v.ehVendedorReal !== false && !/VAGO|SEM VENDEDOR/i.test(String(v.nome || '')));
  if (!V0.length) return 'Não encontrei vendedores na sua equipe agora para montar a Vespertina.';
  const VJ = V0.filter((v) => v.varejo);
  const V = VJ.length ? VJ : V0;
  const hoje = hojeSP(), fil = String((c && c.filial) || V[0].filial || '');
  const rcas = V.map((v) => Number(v.rca)).filter((n) => Number.isFinite(n) && n > 0);
  const cvMap = new Map(), jusMap = new Map();
  let clubeHora = hhmm();
  if (B && B.env && B.env.DB && rcas.length) {
    const inR = rcas.join(',');
    const [cvRows, jusRows, clRow] = await Promise.all([
      B.env.DB.prepare(`SELECT CAST(rca AS INTEGER) r, roteiros, visitas_rota, ped_total, total_pedido FROM cv_venda_dia WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inR})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
      B.env.DB.prepare(`SELECT CAST(rca AS INTEGER) r, COUNT(*) n FROM cv_justificativa WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inR}) GROUP BY 1`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
      B.env.DB.prepare('SELECT MAX(lido_em) l FROM cv_rodada WHERE dia = ?').bind(hoje).first().catch(() => null),
    ]);
    for (const r of cvRows) cvMap.set(String(r.r), r);
    for (const r of jusRows) jusMap.set(String(r.r), Number(r.n) || 0);
    if (clRow && clRow.l) clubeHora = new Date(clRow.l).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false });
  }
  const cand = V.map((v) => {
    const k = String(Number(v.rca)), cv = cvMap.get(k) || {};
    const dig = Math.max(Number(v.dig) || 0, Number(cv.total_pedido) || 0);
    const ped = Math.max(Number(v.ped) || 0, Number(cv.ped_total) || 0);
    const visF = Math.max(Number(v.visF) || 0, Number(cv.visitas_rota) || 0);
    const visP = Math.max(Number(v.visP) || 0, Number(cv.roteiros) || 0);
    const conv = visF > 0 ? ped / visF : (ped > 0 ? 1 : 0);
    const just = jusMap.get(k) || 0;
    const vendMes = (Number(v.fat) || 0) + (Number(v.pend) || 0);
    const pctMes = v.meta > 0 ? vendMes / Number(v.meta) : null;
    return { v, dig, ped, visF, visP, conv, just, pctMes };
  });
  cand.sort((a, b) => ((a.dig > 0 ? 1 : 0) - (b.dig > 0 ? 1 : 0)) || (a.conv - b.conv) || (a.dig - b.dig) || (b.visP - a.visP));
  const piores = cand.slice(0, 2);
  const nomeSup = titulo(String((Ev && Ev.nome) || (c && (c.supervisor || c.nome)) || 'Equipe').replace(/^Equipe\s+/i, '').toLowerCase());
  const blocos = [];
  for (let i = 0; i < piores.length; i++) {
    const x = piores[i];
    let semLista = [];
    try { const r = await semCompraNaRota(B, x.v); semLista = (r && r.sem) || []; } catch (e) { semLista = []; }
    const alvos = semLista.slice(0, 3).map((s) => `${limpaNomeCli(s.c && (s.c.nome_cliente || s.c.razao_social)) || 'Cliente'} (#${s.c && s.c.id_cliente})`);
    // 09/12/2026 (Vitorio: "tem que mostrar as justificativas, quanto tempo sem venda de cada cliente... e tudo mais"):
    // cada justificativa de hoje com cliente, motivo, dias sem compra e quantas vezes seguidas; depois os clientes da rota que ainda nao compraram, com os dias.
    let jus = [];
    if (B && B.env && B.env.DB) {
      jus = await B.env.DB.prepare("SELECT CAST(cliente AS TEXT) cli, MAX(COALESCE(NULLIF(fantasia, ''), razao)) nome, MAX(motivo) motivo, MAX(dias_sem_comprar) dsc, MIN(data_hora) h FROM cv_justificativa WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) = ? GROUP BY 1 ORDER BY h").bind(hoje, fil, Number(x.v.rca)).all().then((r) => r.results || []).catch(() => []);
      if (jus.length) {
        const ids = jus.map((j) => String(Number(j.cli)));
        const S = await B.env.DB.prepare(`SELECT CAST(cliente AS INTEGER) cli, GROUP_CONCAT(DISTINCT dia) ds FROM cv_justificativa WHERE filial = ? AND dia >= date(?, '-60 days') AND dia < ? AND motivo <> 'PEDIDO A DIGITAR' AND CAST(cliente AS INTEGER) IN (${ids.join(',')}) GROUP BY 1`).bind(fil, hoje, hoje).all().then((r) => r.results || []).catch(() => []);
        const SM = new Map(S.map((r) => [String(r.cli), String(r.ds || '').split(',').filter(Boolean)]));
        const ultS = new Map(semLista.map((s) => [String(Number(s.c && s.c.id_cliente)), s.u]));
        for (const j of jus) { const u = ultS.get(String(Number(j.cli))); j.seg = /PEDIDO A DIGITAR/i.test(String(j.motivo || '')) ? 0 : 1 + (SM.get(String(Number(j.cli))) || []).filter((d) => !u || d > u).length; }
      }
    }
    const jusTxt = jus.map((j) => `• ${(/^[0\s]*$/.test(String(j.nome || '')) ? '' : limpaNomeCli(j.nome)) || 'Cliente'} (#${Number(j.cli)}) — ${String(j.motivo || '').toLowerCase()} · ${j.dsc != null ? N(j.dsc) + 'd sem compra' : 'sem histórico'}${j.seg >= 2 ? ` · ⚠️ ${j.seg}ª seguida` : ''}`);
    const jusIds = new Set(jus.map((j) => String(Number(j.cli))));
    const semTxt = semLista.filter((s) => !jusIds.has(String(Number(s.c && s.c.id_cliente)))).map((s) => `• ${limpaNomeCli(s.c && (s.c.nome_cliente || s.c.razao_social)) || 'Cliente'} (#${s.c && s.c.id_cliente}) — ${s.dias == null ? 'sem histórico' : N(s.dias) + 'd sem compra'}`);
    const visTxt = x.visP ? `${N(x.visF)} de ${N(x.visP)} visitas (${x.visF ? `conversão ${pc(x.ped, x.visF)} das realizadas` : 'sem visita iniciada'})` : `${N(x.visF)} visita(s) registrada(s)`;
    const acao = x.dig === 0 && x.visF === 0
      ? `Ligar agora para destravar a rota${alvos[0] ? ` começando por ${alvos[0]}` : ''}.`
      : x.dig === 0
        ? `Cobrar conversão ainda hoje${alvos[0] ? ` (priorizar ${alvos[0]})` : ''}.`
        : `Acompanhar os próximos atendimentos para subir a conversão de ${pc(x.ped, x.visF)}.`;
    blocos.push([
      `👤 *${i + 1}º vendedor para atacar — ${vn(x.v)}*`,
      `💰 Hoje: *${R$(x.dig)}* em *${N(x.ped)}* ${x.ped === 1 ? 'pedido' : 'pedidos'}` + (x.pctMes != null ? ` · mês ${pc(x.pctMes, 1)}` : ''),
      `🚶 Rota: ${visTxt}` + (x.just ? ` · ${N(x.just)} ${x.just === 1 ? 'justificativa' : 'justificativas'}` : ''),
      ...(alvos.length ? [`🎯 *Atacar:* ${alvos.join(' · ')}`] : []),
      ...(jusTxt.length ? ['', `📝 *Justificativas de hoje (${jusTxt.length}):*`, ...jusTxt.slice(0, 25), ...(jusTxt.length > 25 ? [`… e mais ${jusTxt.length - 25}`] : [])] : []),
      ...(semTxt.length ? ['', `⏳ *Na rota sem compra no mês (${semTxt.length}):*`, ...semTxt.slice(0, 20), ...(semTxt.length > 20 ? [`… e mais ${semTxt.length - 20}`] : [])] : []),
      '',
      `👉 *Ação:* ${acao}` + (jus.some((j) => j.seg >= 2) ? ` E cobrar visita de verdade nos ${jus.filter((j) => j.seg >= 2).length} clientes com justificativa seguida (⚠️): a visita não se negocia.` : ''),
    ].join('\n'));
  }
  return [
    `🌆 *Vespertina — ${nomeSup}* (${hoje.slice(8)}/${hoje.slice(5, 7)} · 2 piores desempenhos do dia)`,
    '',
    // 08/12/2026 (Vitorio: "um resumo com tudo que precisa tratar em duas mensagens separadas"): cada vendedor numa mensagem (separador do bot.js)
    blocos.join('\n⟪⟫\n'),
    '',
    `👉 _Digite o código do vendedor para abrir o detalhamento._`,
    `_CEVEN · ${clubeHora}_`,
  ].join('\n');
}
