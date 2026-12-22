// =========================================================================
// FICHA DO ARQUIVO: functions/api/estudo-supervisores.js  (22/12/2026)
// PEDIDO (Vitorio, 22/12/2026): "nessa tela sao os supervisores que olhamos... RET e compromissos... quero saber quem ta fazendo RET direitinho,
//   compromissos, se quando ele visita o vendedor vende mais, quais clientes ele visitou... uma analise completa da performance do supervisor
//   (assim como a tela vendedores & dia a dia) - compromisso e RET vc tem tudo no CEVEN... so vai precisar cruzar dados".
// O QUE CRUZA (tudo do D1, nada do CEVEN direto):
//   - RET: ceven_api_supervisores_ret (cada visita do supervisor com o vendedor: dia, cliente, check-in/out, vendedor)
//   - Compromisso: ceven_api_compromisso_vend (o que o supervisor combinou com cada vendedor no dia: faturamento e positivacao)
//   - Realizado: ceven_api_pedidos (pedido digitado por vendedor, dia e cliente)
//   - Equipe: arvore_supervisores (arvore do CEVEN admin) ; Resultado do mes: gerot_vendedor_mes (faturado + carteira x meta, GEROT)
// DIA UTIL do periodo = seg-sex, sem feriado, fora do periodo sem rota regular (19/12-04/01), com pedido na filial.
// GET ?lista=1&de=&ate=&filial=  -> um resumo por supervisor
// GET ?ficha=FIL|SUP_ID&de=&ate= -> visitas do RET, efeito por vendedor, compromisso x realizado dia a dia
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { ehFeriado, ehFimDeSemana, semRotaRegular } from '../_lib/feriados.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const all = async (db, q, ...b) => ((await db.prepare(q).bind(...b).all()).results || []);
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const somaDias = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/^(CLT|PJ|SUP)\b\s*-?\s*/, '').replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const util = (d) => !ehFeriado(d) && !ehFimDeSemana(d) && !semRotaRegular(d);
const naoSup = (n) => /^(GERENTE|VAGO|SEM SUPERVISOR|RCAS INATIVOS|VENDA EMPRESA)/i.test(String(n || '').trim());
const minutos = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return x && y && y > x ? (y - x) / 60000 : null; };
const R0 = (x) => x == null || !isFinite(x) ? null : Math.round(x);
const R1 = (x) => x == null || !isFinite(x) ? null : Math.round(x * 10) / 10;

async function autoriza(request, env) {
  if (await chaveAdminOk(env, request)) return true;
  const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js');
  return !(await exigeSenhaEquipe(request, env, H));
}

// carrega tudo do periodo (uma leitura de cada fonte) e monta os supervisores
async function base(db, de, ate, filial) {
  const fW = filial ? ' AND filial = ?' : '', fB = filial ? [filial] : [];
  const fWd = filial ? ' AND upper(substr(r.filial,1,3)) = ?' : '';
  const [arv, ret, comp, ped, ger, qual] = await Promise.all([
    all(db, `SELECT filial, rca, sup_id, sup_nome, nome FROM arvore_supervisores WHERE 1=1${fW}`, ...fB),
    all(db, `SELECT r.dia, r.filial, r.supervisor_nome, r.codigo_cliente, r.cliente_nome, r.checkin, r.checkout, r.vendedor_id, r.vendedor_nome,
        (SELECT SUM(p.valor_digitado) FROM ceven_api_pedidos p WHERE p.filial = r.filial AND p.vendedor_id = r.vendedor_id AND p.dia = r.dia AND p.codigo_cliente = r.codigo_cliente) valor
      FROM ceven_api_supervisores_ret r WHERE r.dia BETWEEN ? AND ?${fW.replace('filial', 'r.filial')}`, de, ate, ...fB),
    all(db, `SELECT dia, filial, supervisor_id, supervisor_nome, vendedor_id, vendedor_nome, positivacao, faturamento FROM ceven_api_compromisso_vend WHERE dia BETWEEN ? AND ?${fW}`, de, ate, ...fB),
    all(db, `SELECT filial, vendedor_id, dia, SUM(valor_digitado) v, COUNT(DISTINCT codigo_cliente) c FROM ceven_api_pedidos WHERE dia BETWEEN ? AND ?${fW} GROUP BY filial, vendedor_id, dia`, de, ate, ...fB),
    all(db, `SELECT filial, cod_sup, MAX(supervisor) sup, SUM(COALESCE(meta, json_extract(dados,'$."Meta (R$)"'))) m, SUM(COALESCE(fat_liq, json_extract(dados,'$."Faturado líquido (R$)"'))) f,
        SUM(COALESCE(carteira, json_extract(dados,'$."Carteira pendente (R$)"'))) p FROM gerot_vendedor_mes WHERE mes = ?${fW} GROUP BY filial, cod_sup`, ate.slice(0, 7), ...fB).catch(() => []),
    // 22/12/2026 (Vitorio mandou o PDF do RET do CEVEN admin): nota da IA e checklist por etapa vem de supervisores_ret_detalhe (o RET completo)
    all(db, `SELECT upper(substr(r.filial,1,3)) filial, r.supervisor, json_extract(st.value,'$.name') etapa, COUNT(DISTINCT json_extract(v.value,'$.id')) n,
        AVG(json_extract(v.value,'$.ia_score')) score, SUM(json_extract(st.value,'$.done')) feitos, SUM(json_extract(st.value,'$.total')) total
      FROM supervisores_ret_detalhe r, json_each(r.json,'$.dias') d, json_each(d.value,'$.visitas') v, json_each(v.value,'$.checklist.steps') st
      WHERE r.data_ref BETWEEN ? AND ?${fWd} GROUP BY 1,2,3`, de, ate, ...fB).catch(() => []),
  ]);
  // dias uteis por filial (com pedido)
  const DU = new Map(); for (const x of ped) if (util(x.dia)) { if (!DU.has(x.filial)) DU.set(x.filial, new Set()); DU.get(x.filial).add(x.dia); }
  const PED = new Map(ped.map((x) => [x.filial + '|' + String(Number(x.vendedor_id)) + '|' + x.dia, x]));
  // supervisores = arvore do CEVEN admin (sem gerente/vago)
  const S = new Map(), porNome = new Map();
  for (const a of arv) {
    if (naoSup(a.sup_nome) || !a.sup_id) continue;
    const k = a.filial + '|' + a.sup_id; let s = S.get(k);
    if (!s) { s = { k, filial: a.filial, sup_id: String(a.sup_id), nome: a.sup_nome, equipe: [] }; S.set(k, s); porNome.set(a.filial + '|' + norm(a.sup_nome), s); }
    if (norm(a.nome) === norm(a.sup_nome)) continue;   // o RCA do proprio supervisor nao e vendedor da equipe
    s.equipe.push({ rca: String(Number(a.rca)), nome: a.nome });
  }
  const acha = (fil, id, nome) => S.get(fil + '|' + id) || porNome.get(fil + '|' + norm(nome)) || null;
  const novo = (fil, id, nome) => { const s = { k: fil + '|' + (id || norm(nome)), filial: fil, sup_id: String(id || norm(nome)), nome, equipe: [], fora_arvore: true }; S.set(s.k, s); porNome.set(fil + '|' + norm(nome), s); return s; };
  for (const s of S.values()) { s.ret = []; s.comp = []; }
  for (const r of ret) { const s = acha(r.filial, null, r.supervisor_nome) || novo(r.filial, null, r.supervisor_nome); (s.ret = s.ret || []).push(r); s.comp = s.comp || []; }
  for (const c of comp) { const s = acha(c.filial, c.supervisor_id, c.supervisor_nome) || novo(c.filial, c.supervisor_id, c.supervisor_nome); (s.comp = s.comp || []).push(c); s.ret = s.ret || []; }
  const G = new Map(ger.map((g) => [g.filial + '|' + g.cod_sup, g]));
  for (const q of qual) { const s = acha(q.filial, null, q.supervisor); if (!s) continue; s.qual = s.qual || {}; s.qual[q.etapa] = q; }
  return { S, DU, PED, G };
}

function resumo(s, DU, PED, G) {
  const du = DU.get(s.filial) || new Set(), nDU = du.size;
  const diasRet = new Set(s.ret.map((r) => r.dia)), mins = s.ret.map((r) => minutos(r.checkin, r.checkout)).filter((x) => x != null);
  const compr = s.ret.filter((r) => Number(r.valor) > 0);
  // compromisso x realizado (vendedor-dia)
  let cN = 0, cFat = 0, cFatOk = 0, cPosOk = 0, cPosN = 0, cFatComp = 0, cFatReal = 0;
  const diasComp = new Set();
  for (const c of s.comp) {
    diasComp.add(c.dia); cN++;
    const p = PED.get(s.filial + '|' + String(Number(c.vendedor_id)) + '|' + c.dia) || { v: 0, c: 0 };
    if (Number(c.faturamento) > 0) { cFat++; cFatComp += Number(c.faturamento); cFatReal += Number(p.v) || 0; if ((Number(p.v) || 0) >= Number(c.faturamento)) cFatOk++; }
    if (Number(c.positivacao) > 0) { cPosN++; if ((Number(p.c) || 0) >= Number(c.positivacao)) cPosOk++; }
  }
  // efeito: venda do vendedor no dia acompanhado (RET) x nos outros dias uteis com venda
  const acomp = new Map(); for (const r of s.ret) { const k = String(Number(r.vendedor_id)); if (!acomp.has(k)) acomp.set(k, new Set()); acomp.get(k).add(r.dia); }
  let sA = 0, nA = 0, sN = 0, nN = 0;
  for (const [rca, dias] of acomp) for (const d of du) { const p = PED.get(s.filial + '|' + rca + '|' + d); if (!p || !(Number(p.v) > 0)) continue; if (dias.has(d)) { sA += Number(p.v); nA++; } else { sN += Number(p.v); nN++; } }
  const g = G.get(s.filial + '|' + s.sup_id) || null, vm = g && Number(g.m) > 0 ? ((Number(g.f) || 0) + (Number(g.p) || 0)) / Number(g.m) * 100 : null;
  return {
    k: s.k, filial: s.filial, sup_id: s.sup_id, nome: s.nome, fora_arvore: !!s.fora_arvore, equipe: s.equipe.length, dias_uteis: nDU,
    ret_dias: diasRet.size, ret_pct: nDU ? R0(Math.min(diasRet.size, nDU) / nDU * 100) : null, ret_visitas: s.ret.length,
    ret_vends: acomp.size, ret_cobertura: s.equipe.length ? R0(Math.min(acomp.size, s.equipe.length) / s.equipe.length * 100) : null,
    ret_min: mins.length ? R0(mins.reduce((a, b) => a + b, 0) / mins.length) : null, ret_curtas: mins.filter((x) => x < 5).length,
    ret_conv: s.ret.length ? R0(compr.length / s.ret.length * 100) : null, ret_valor: R0(compr.reduce((a, r) => a + Number(r.valor), 0)),
    comp_dias: diasComp.size, comp_pct: nDU ? R0(Math.min(diasComp.size, nDU) / nDU * 100) : null, comp_linhas: cN,
    comp_fat_ok: cFat ? R0(cFatOk / cFat * 100) : null, comp_pos_ok: cPosN ? R0(cPosOk / cPosN * 100) : null, comp_fat: R0(cFatComp), comp_real: R0(cFatReal),
    efeito_acomp: nA ? R0(sA / nA) : null, efeito_normal: nN ? R0(sN / nN) : null, efeito_pct: nA && nN && sN ? R0(((sA / nA) / (sN / nN) - 1) * 100) : null, efeito_n: nA,
    meta_pct: R1(vm),
    ...(() => { const Q = Object.values(s.qual || {}); if (!Q.length) return { ret_nota: null, ret_checklist: null, etapas: null };
      const f = Q.reduce((a, q) => a + (Number(q.feitos) || 0), 0), t = Q.reduce((a, q) => a + (Number(q.total) || 0), 0);
      return { ret_nota: R0(Q[0].score), ret_checklist: t ? R0(f / t * 100) : null, etapas: Object.fromEntries(Q.map((q) => [q.etapa, q.total ? R0(q.feitos / q.total * 100) : null])) }; })(),
  };
}

export async function onRequest({ request, env }) {
  if (!(await autoriza(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const db = env.DB, u = new URL(request.url);
  const ate = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('ate') || '') ? u.searchParams.get('ate') : hojeSP();
  const de = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('de') || '') ? u.searchParams.get('de') : somaDias(ate, -29);
  try {
    const fi = u.searchParams.get('ficha');
    if (fi) {
      const [F, id] = String(fi).split('|'); const fil = String(F || '').toUpperCase().slice(0, 3);
      if (!/^[A-Z]{3}$/.test(fil) || !id) return j({ erro: 'ficha=FIL|SUP_ID' }, 400);
      const { S, DU, PED, G } = await base(db, de, ate, fil);
      const s = S.get(fil + '|' + id); if (!s) return j({ erro: 'supervisor sem dado no periodo' }, 404);
      const R = resumo(s, DU, PED, G), du = [...(DU.get(fil) || [])].sort();
      // nomes dos clientes do RET (cliente_nome do CEVEN vem com o CNPJ)
      const cods = [...new Set(s.ret.map((r) => String(r.codigo_cliente)))];
      const NOM = new Map();
      for (let i = 0; i < cods.length; i += 90) { const ch = cods.slice(i, i + 90); // 22/12/2026: o cliente do RET esta no Cliven do GEROT (carteira do CEVEN so tem 5 de 105); carteira do CEVEN fica de reserva
        for (const c of await all(db, `SELECT cliente codigo_cliente, nome, municipio cidade FROM gerot_cliven_clientes WHERE filial = ? AND cliente IN (${ch.map(() => '?').join(',')})`, fil, ...ch).catch(() => [])) NOM.set(String(c.codigo_cliente), c);
        const falta = ch.filter((c) => !NOM.has(c)); if (falta.length) for (const c of await all(db, `SELECT codigo_cliente, COALESCE(NULLIF(fantasia,''), razao_social) nome, cidade FROM ceven_api_carteira WHERE filial = ? AND codigo_cliente IN (${falta.map(() => '?').join(',')})`, fil, ...falta).catch(() => [])) NOM.set(String(c.codigo_cliente), c); }
      const det = new Map(), falta = new Map();
      for (const row of await all(db, 'SELECT supervisor, json FROM supervisores_ret_detalhe WHERE upper(substr(filial,1,3)) = ? AND data_ref BETWEEN ? AND ?', fil, de, ate).catch(() => [])) {
        if (norm(row.supervisor) !== norm(s.nome) && !s.ret.some((r) => norm(r.supervisor_nome) === norm(row.supervisor))) continue;
        let J = {}; try { J = JSON.parse(row.json); } catch (e) { continue; }
        for (const d0 of J.dias || []) for (const v of d0.visitas || []) {
          const st = ((v.checklist || {}).steps || []);
          for (const e of st) for (const it of e.items || []) if (!it.done) falta.set(e.name + ' · ' + it.label, (falta.get(e.name + ' · ' + it.label) || 0) + 1);
          det.set(String(v.checkin_time || '').slice(0, 19), { nota: v.ia_score ?? null, feedback: v.ia_feedback || '', obs: v.observation || '', foto: v.photo_url || null, lat: v.latitude ?? null, lon: v.longitude ?? null, prec: v.geo_accuracy ?? null,
            etapas: st.map((e) => ({ n: e.name, f: e.done, t: e.total })), faltou: st.flatMap((e) => (e.items || []).filter((it) => !it.done).map((it) => it.label)) });
        }
      }
      const visitas = s.ret.map((r) => ({ dia: r.dia, checkin: r.checkin, min: R0(minutos(r.checkin, r.checkout)), rca: String(Number(r.vendedor_id)), vendedor: r.vendedor_nome, cliente: String(r.codigo_cliente), nome: (NOM.get(String(r.codigo_cliente)) || {}).nome || null, cidade: (NOM.get(String(r.codigo_cliente)) || {}).cidade || null, cnpj: r.cliente_nome, valor: Number(r.valor) || 0, ...(det.get(String(r.checkin || '').slice(0, 19)) || {}) }))
        .sort((a, b) => (b.dia + (b.checkin || '')).localeCompare(a.dia + (a.checkin || '')));
      // por vendedor da equipe: dias acompanhado, venda no dia acompanhado x normal, compromissos
      const eq = new Map(s.equipe.map((e) => [e.rca, { rca: e.rca, nome: e.nome, na_arvore: true }]));
      const eleMesmo = (n) => norm(n) === norm(s.nome);   // o RCA do proprio supervisor (ex.: 1102 - Sup Rodrigo Farias) nao e vendedor da equipe
      for (const r of s.ret) { const k = String(Number(r.vendedor_id)); if (!eq.has(k) && !eleMesmo(r.vendedor_nome)) eq.set(k, { rca: k, nome: r.vendedor_nome, na_arvore: false }); }
      for (const c of s.comp) { const k = String(Number(c.vendedor_id)); if (!eq.has(k) && !eleMesmo(c.vendedor_nome)) eq.set(k, { rca: k, nome: c.vendedor_nome, na_arvore: false }); }
      const vend = [...eq.values()].map((e) => {
        const dA = new Set(s.ret.filter((r) => String(Number(r.vendedor_id)) === e.rca).map((r) => r.dia));
        let sA = 0, nA = 0, sN = 0, nN = 0, dVend = 0;
        for (const d of du) { const p = PED.get(fil + '|' + e.rca + '|' + d); if (!p || !(Number(p.v) > 0)) continue; dVend++; if (dA.has(d)) { sA += Number(p.v); nA++; } else { sN += Number(p.v); nN++; } }
        const cs = s.comp.filter((c) => String(Number(c.vendedor_id)) === e.rca);
        const cOk = cs.filter((c) => Number(c.faturamento) > 0 && (Number((PED.get(fil + '|' + e.rca + '|' + c.dia) || {}).v) || 0) >= Number(c.faturamento)).length, cF = cs.filter((c) => Number(c.faturamento) > 0).length;
        return { ...e, dias_acomp: dA.size, visitas_ret: s.ret.filter((r) => String(Number(r.vendedor_id)) === e.rca).length, dias_venda: dVend, media_acomp: nA ? R0(sA / nA) : null, media_normal: nN ? R0(sN / nN) : null, efeito_pct: nA && nN && sN ? R0(((sA / nA) / (sN / nN) - 1) * 100) : null, comp: cs.length, comp_ok: cOk, comp_fat_n: cF };
      });
      const itens_pulados = [...falta].map(([k, n]) => ({ item: k, vezes: n })).sort((a, b) => b.vezes - a.vezes).slice(0, 8);
      // ---- 22/12/2026 (Vitorio: "acha que ficou nivel NASA? comparacoes? mes a mes? compromisso? consigo analisar e fazer alguma coisa?") ----
      // 1) COMPROMISSO calibrado ou no automatico: combinado x vendido por vendedor; igual ao dia anterior; mesmo valor para o time no dia
      const cFat = s.comp.filter((c) => Number(c.faturamento) > 0).sort((a, b) => a.dia.localeCompare(b.dia));
      const ult = new Map(); let igualAnt = 0, nAnt = 0;
      for (const c of cFat) { const k = String(Number(c.vendedor_id)); if (ult.has(k)) { nAnt++; if (Number(ult.get(k)) === Number(c.faturamento)) igualAnt++; } ult.set(k, c.faturamento); }
      const porDia = new Map(); for (const c of cFat) { if (!porDia.has(c.dia)) porDia.set(c.dia, []); porDia.get(c.dia).push(Number(c.faturamento)); }
      const diasPadrao = [...porDia.values()].filter((v) => v.length >= 4 && new Set(v).size <= 2).length;
      const calib = vend.filter((v) => v.comp_fat_n).map((v) => {
        const cs = cFat.filter((c) => String(Number(c.vendedor_id)) === v.rca);
        const comb = cs.reduce((a, c) => a + Number(c.faturamento), 0) / cs.length, real = cs.reduce((a, c) => a + (Number((PED.get(fil + '|' + v.rca + '|' + c.dia) || {}).v) || 0), 0) / cs.length;
        const ratio = comb ? real / comb : null;
        return { rca: v.rca, nome: v.nome, dias: cs.length, comb: R0(comb), real: R0(real), ratio: R1(ratio), ok: v.comp_ok, valores: new Set(cs.map((c) => Number(c.faturamento))).size,
          leitura: ratio == null ? '' : ratio >= 1.5 ? 'combinado baixo demais' : ratio <= 0.6 ? 'combinado alto demais' : 'calibrado' };
      }).sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0));
      // 2) MAPA dos dias (vendedor x dia): combinado, vendido, se o supervisor estava junto
      const retDia = new Map(); for (const x of s.ret) retDia.set(String(Number(x.vendedor_id)) + '|' + x.dia, true);
      const mapa = { dias: du, ret_por_dia: du.map((d) => s.ret.filter((x) => x.dia === d).length), linhas: vend.filter((v) => v.na_arvore || v.comp || v.visitas_ret).map((v) => ({ rca: v.rca, nome: v.nome,
        cel: du.map((d) => { const c = s.comp.find((x) => x.dia === d && String(Number(x.vendedor_id)) === v.rca), p = PED.get(fil + '|' + v.rca + '|' + d); return [c ? Number(c.faturamento) || 0 : null, p ? R0(Number(p.v) || 0) : 0, retDia.has(v.rca + '|' + d) ? 1 : 0]; }) })) };
      // 3) CHECKLIST repetido (mesmo resultado etapa por etapa em quase todas as visitas)
      const sigs = visitas.filter((v) => v.etapas && v.etapas.length).map((v) => v.etapas.map((x) => x.f + '/' + x.t).join(' · '));
      const cnt = new Map(); for (const g of sigs) cnt.set(g, (cnt.get(g) || 0) + 1);
      const [sigTop, sigN] = [...cnt].sort((a, b) => b[1] - a[1])[0] || ['', 0];
      // 4) MES A MES contra a media e o melhor da filial (RET e compromisso no D1 desde 26/11/2026)
      const meses = [];
      for (let m = '2026-11'; m <= ate.slice(0, 7); m = somaDias(m + '-28', 5).slice(0, 7)) {
        const mFim = somaDias(somaDias(m + '-28', 5).slice(0, 7) + '-01', -1), B = await base(db, m + '-01', mFim < ate ? mFim : ate, fil);
        const Ls = [...B.S.values()].map((x) => resumo(x, B.DU, B.PED, B.G)).filter((x) => x.equipe), eu = Ls.find((x) => x.k === s.k) || null;
        const K = ['ret_pct', 'ret_nota', 'ret_checklist', 'ret_cobertura', 'ret_conv', 'ret_curtas', 'efeito_pct', 'comp_pct', 'comp_fat_ok', 'comp_pos_ok', 'meta_pct'];
        const med = {}, top = {}; for (const k of K) { const v = Ls.map((x) => x[k]).filter((x) => x != null); med[k] = v.length ? R0(v.reduce((a, b) => a + b, 0) / v.length) : null; top[k] = v.length ? (k === 'ret_curtas' ? Math.min(...v) : Math.max(...v)) : null; }
        meses.push({ mes: m, eu, media: med, melhor: top, n_sup: Ls.length });
      }
      // 5) QUEM ACOMPANHAR NO PROXIMO RET: nunca acompanhado e vende menos por dia
      const sugeridos = vend.filter((v) => v.na_arvore && !v.dias_acomp && v.media_normal != null).sort((a, b) => a.media_normal - b.media_normal).slice(0, 4);
      const media_time = (() => { const v = vend.filter((x) => x.media_normal != null); return v.length ? R0(v.reduce((a, x) => a + x.media_normal, 0) / v.length) : null; })();
      // 6) DIAGNOSTICO: o que esta errado/certo, com numero e o que fazer
      const M0 = meses[meses.length - 1] || {}, med = M0.media || {}, D = [];
      const pc = (a, b) => b ? Math.round(a / b * 100) : 0;
      if (R.ret_pct != null) D.push({ n: R.ret_pct >= 80 ? 'ok' : R.ret_pct >= 50 ? 'med' : 'ruim', t: 'Frequência do RET', x: 'RET em ' + R.ret_dias + ' de ' + R.dias_uteis + ' dias úteis (' + R.ret_pct + '%; média da filial ' + (med.ret_pct ?? '—') + '%).', a: R.ret_pct >= 80 ? 'Manter.' : 'Cobrar RET diário: são ' + (R.dias_uteis - R.ret_dias) + ' dias sem ir a campo.' });
      const nunca = vend.filter((v) => v.na_arvore && !v.dias_acomp);
      if (nunca.length) D.push({ n: nunca.length > vend.filter((v) => v.na_arvore).length / 3 ? 'ruim' : 'med', t: 'Vendedores sem acompanhamento', x: nunca.length + ' de ' + vend.filter((v) => v.na_arvore).length + ' vendedores nunca foram acompanhados no período' + (sugeridos.length ? ' — entre eles quem menos vende: ' + sugeridos.map((v) => v.rca + ' ' + v.nome.split(' ')[0] + ' (R$ ' + Math.round(v.media_normal).toLocaleString('pt-BR') + '/dia)').join(', ') : '') + '.', a: 'Próximo RET com quem menos vende, não com quem já vende bem.' });
      const topV = vend.slice().sort((a, b) => b.visitas_ret - a.visitas_ret).slice(0, 2), topN = topV.reduce((a, v) => a + v.visitas_ret, 0);
      const topMed = topV.reduce((a, v) => a + (v.media_normal || 0), 0) / (topV.length || 1), certo = media_time != null && topMed < media_time;
      if (s.ret.length >= 10 && topN / s.ret.length >= 0.5) D.push({ n: certo ? 'med' : 'ruim', t: 'RET concentrado', x: pc(topN, s.ret.length) + '% das visitas do RET foram com ' + topV.map((v) => v.rca + ' ' + v.nome.split(' ')[0] + ' (vende R$ ' + Math.round(v.media_normal || 0).toLocaleString('pt-BR') + '/dia)').join(' e ') + (media_time ? '; média do time R$ ' + media_time.toLocaleString('pt-BR') + '/dia' : '') + '.', a: certo ? 'Foco em quem vende abaixo da média está certo' + (nunca.length ? ', mas ' + nunca.length + ' vendedores seguem sem nenhum RET.' : '.') : 'Está acompanhando quem já vende bem: levar o RET para quem vende menos.' });
      if (R.ret_nota != null) { const et = Object.entries(R.etapas || {}).sort((a, b) => (a[1] ?? 999) - (b[1] ?? 999))[0]; D.push({ n: R.ret_nota >= 90 ? 'ok' : R.ret_nota >= 75 ? 'med' : 'ruim', t: 'Qualidade do RET', x: 'Nota média ' + R.ret_nota + ' (filial ' + (med.ret_nota ?? '—') + '). Etapa mais fraca: ' + (et ? et[0] + ' ' + et[1] + '%' : '—') + (itens_pulados[0] ? '; o que mais pula: ' + itens_pulados.slice(0, 3).map((x) => x.item.split(' · ')[1]).join(', ') : '') + '.', a: R.ret_nota >= 90 ? 'Manter.' : 'Fazer a ' + (et ? et[0].toLowerCase() : 'etapa') + ' com o vendedor: ruptura, cross e gatilho de fechamento.' }); }
      if (sigs.length >= 8 && sigN / sigs.length >= 0.7 && String(sigTop).split(' · ').some((p) => { const [a, b] = p.split('/'); return Number(a) < Number(b); })) D.push({ n: 'ruim', t: 'Checklist preenchido no automático', x: sigN + ' de ' + sigs.length + ' visitas com o checklist idêntico, sempre com as mesmas falhas (' + sigTop + ').', a: 'Os mesmos itens ficam sem fazer em toda visita: cobrar esses itens ou conferir se o checklist é marcado sem fazer.' });
      if (R.ret_curtas) D.push({ n: R.ret_curtas >= 5 ? 'ruim' : 'med', t: 'Visitas curtas', x: R.ret_curtas + (R.ret_curtas === 1 ? ' visita' : ' visitas') + ' do RET com menos de 5 minutos (tempo médio ' + (R.ret_min ?? '—') + ' min).', a: 'RET de menos de 5 min não dá tempo de gôndola nem negociação.' });
      if (nAnt >= 10 && igualAnt / nAnt >= 0.6) D.push({ n: 'ruim', t: 'Compromisso no automático', x: pc(igualAnt, nAnt) + '% dos compromissos repetem o valor do dia anterior' + (diasPadrao ? ' e em ' + diasPadrao + ' dias o time inteiro recebeu o mesmo valor' : '') + '.', a: 'Combinar o compromisso com cada vendedor pela carteira e pelo histórico dele.' });
      const baixo = calib.filter((c) => c.leitura === 'combinado baixo demais'), alto = calib.filter((c) => c.leitura === 'combinado alto demais');
      if (baixo.length) D.push({ n: 'med', t: 'Compromisso fácil demais', x: baixo.length + ' vendedores vendem bem mais que o combinado: ' + baixo.slice(0, 4).map((c) => c.rca + ' ' + c.nome.split(' ')[0] + ' (' + String(c.ratio).replace('.', ',') + 'x)').join(', ') + '.', a: 'Subir o compromisso desses vendedores: hoje ele não puxa nada.' });
      if (alto.length) D.push({ n: 'ruim', t: 'Compromisso que não acontece', x: alto.length + ' vendedores vendem bem menos que o combinado: ' + alto.slice(0, 4).map((c) => c.rca + ' ' + c.nome.split(' ')[0] + ' (' + Math.round((c.ratio || 0) * 100) + '% do combinado)').join(', ') + '.', a: 'Acompanhar esses no RET e rever o combinado.' });
      if (R.efeito_pct != null) D.push({ n: R.efeito_pct > 5 ? 'ok' : R.efeito_pct < -5 ? 'ruim' : 'med', t: 'Venda com o supervisor junto', x: 'No dia em que ele vai a campo o vendedor vende ' + (R.efeito_pct > 0 ? '+' : '') + R.efeito_pct + '% (' + R.efeito_n + ' dias acompanhados).' + (R.efeito_n < 8 ? ' Poucos dias: indicativo.' : ''), a: R.efeito_pct > 5 ? 'O RET dele gera venda.' : 'O RET não está virando venda: rever o que faz na visita.' });
      return j({ ok: true, de, ate, resumo: R, diagnostico: D, meses, calib, comp_igual_ant: nAnt ? pc(igualAnt, nAnt) : null, dias_padrao: diasPadrao, mapa, checklist_igual: sigs.length ? { sig: sigTop, n: sigN, de: sigs.length } : null, sugeridos, media_time, visitas, vendedores: vend, itens_pulados });

    }
    const filial = /^[A-Z]{3}$/.test(String(u.searchParams.get('filial') || '').toUpperCase()) ? String(u.searchParams.get('filial')).toUpperCase() : '';
    const { S, DU, PED, G } = await base(db, de, ate, filial);
    const L = [...S.values()].map((s) => resumo(s, DU, PED, G)).filter((x) => x.equipe || x.ret_visitas || x.comp_linhas);
    const fontes = await all(db, "SELECT 'ret' t, MAX(dia) ult FROM ceven_api_supervisores_ret UNION ALL SELECT 'comp', MAX(dia) FROM ceven_api_compromisso_vend").catch(() => []);
    return j({ ok: true, de, ate, supervisores: L, ultimo: Object.fromEntries(fontes.map((x) => [x.t, x.ult])) });
  } catch (e) { return j({ erro: String(e.message || e).slice(0, 200) }, 500); }
}
