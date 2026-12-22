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
const MESES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const R1 = (x) => x == null || !isFinite(x) ? null : Math.round(x * 10) / 10;
const mediana = (a) => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const media = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
// 22/12/2026 (Jefferson TPH: -43% "com ele junto" vinha de 2 pedidos de R$ 106 mil e R$ 79 mil em dias sem ele): efeito pela MEDIANA do R$/dia
// e pela media de clientes com pedido/dia, sempre no MESMO vendedor (com ele x sem ele); o do supervisor = media ponderada pelos dias acompanhados
function efeitoVend(fil, rca, diasRet, du, PED) {
  const A = [], N = [], cA = [], cN = [];
  for (const d of du) { const p = PED.get(fil + '|' + rca + '|' + d); if (!p || !(Number(p.v) > 0)) continue; if (diasRet.has(d)) { A.push(Number(p.v)); cA.push(Number(p.c) || 0); } else { N.push(Number(p.v)); cN.push(Number(p.c) || 0); } }
  const mA = mediana(A), mN = mediana(N), pA = media(cA), pN = media(cN);
  return { nA: A.length, nN: N.length, mA, mN, pA, pN, pct: mA != null && mN ? (mA / mN - 1) * 100 : null, ppct: pA != null && pN ? (pA / pN - 1) * 100 : null };
}

async function autoriza(request, env) {
  if (await chaveAdminOk(env, request)) return true;
  const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js');
  return !(await exigeSenhaEquipe(request, env, H));
}

// carrega tudo do periodo (uma leitura de cada fonte) e monta os supervisores
async function base(db, de, ate, filial) {
  const fW = filial ? ' AND filial = ?' : '', fB = filial ? [filial] : [];
  const fWd = filial ? ' AND upper(substr(r.filial,1,3)) = ?' : '';
  const [arv, ret, comp, ped, ger, qual, pc7] = await Promise.all([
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
    // 22/12/2026 (Rei Pet TPH: RET em 07/12, pedido de R$ 47 mil em 10/12; a tela dizia 'nao comprou'): pedido do cliente visitado ate 7 dias depois, por qualquer vendedor da filial
    all(db, `SELECT filial, codigo_cliente, dia, vendedor_id, SUM(valor_digitado) v FROM ceven_api_pedidos WHERE dia BETWEEN ? AND ?${fW} AND (filial, codigo_cliente) IN (SELECT filial, codigo_cliente FROM ceven_api_supervisores_ret WHERE dia BETWEEN ? AND ?${fW}) GROUP BY 1,2,3,4`, de, somaDias(ate, 7), ...fB, de, ate, ...fB).catch(() => []),
  ]);
  const PC = new Map(); for (const p of pc7) { const k = p.filial + '|' + p.codigo_cliente; if (!PC.has(k)) PC.set(k, []); PC.get(k).push(p); }
  for (const x of ret) { const lim = somaDias(x.dia, 7), L7 = (PC.get(x.filial + '|' + x.codigo_cliente) || []).filter((p) => p.dia >= x.dia && p.dia <= lim).sort((a, b) => a.dia.localeCompare(b.dia));
    x.v7 = L7.reduce((a, p) => a + (Number(p.v) || 0), 0); x.d7 = L7.length ? L7[0].dia : null; x.p7 = L7.map((p) => ({ dia: p.dia, rca: String(Number(p.vendedor_id)), v: Math.round(Number(p.v) || 0) })); }
  // dias uteis por filial (com pedido)
  const DU = new Map(); for (const x of ped) if (util(x.dia)) { if (!DU.has(x.filial)) DU.set(x.filial, new Set()); DU.get(x.filial).add(x.dia); }
  const PED = new Map(ped.map((x) => [x.filial + '|' + String(Number(x.vendedor_id)) + '|' + x.dia, x]));
  // supervisores = arvore do CEVEN admin (sem gerente/vago)
  const S = new Map(), porNome = new Map();
  for (const a of arv) {
    if (naoSup(a.sup_nome) || !a.sup_id) continue;
    const k = a.filial + '|' + a.sup_id; let s = S.get(k);
    if (!s) { s = { k, filial: a.filial, sup_id: String(a.sup_id), nome: a.sup_nome, equipe: [] }; S.set(k, s); porNome.set(a.filial + '|' + norm(a.sup_nome), s); }
    if (norm(a.nome) === norm(a.sup_nome)) { s.rca_proprio = String(Number(a.rca)); continue; }   // o RCA do proprio supervisor nao e vendedor da equipe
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
  const compr = s.ret.filter((r) => Number(r.valor) > 0), compr7 = s.ret.filter((r) => r.v7 > 0);
  const vu = new Map(); for (const r of compr7) for (const p of r.p7) vu.set(r.codigo_cliente + '|' + p.dia + '|' + p.rca, p.v);   // sem contar 2x o mesmo pedido quando o cliente foi visitado 2 vezes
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
  let wP = 0, wQ = 0, nA = 0, sumP = 0, sumQ = 0;
  for (const [rca, dias] of acomp) { const e = efeitoVend(s.filial, rca, dias, du, PED); if (!e.nA || e.nN < 3) continue; nA += e.nA; if (e.pct != null) { sumP += e.pct * e.nA; wP += e.nA; } if (e.ppct != null) { sumQ += e.ppct * e.nA; wQ += e.nA; } }
  const g = G.get(s.filial + '|' + s.sup_id) || null, vm = g && Number(g.m) > 0 ? ((Number(g.f) || 0) + (Number(g.p) || 0)) / Number(g.m) * 100 : null;
  return {
    k: s.k, filial: s.filial, sup_id: s.sup_id, nome: s.nome, fora_arvore: !!s.fora_arvore, equipe: s.equipe.length, dias_uteis: nDU,
    ret_dias: diasRet.size, ret_pct: nDU ? R0(Math.min(diasRet.size, nDU) / nDU * 100) : null, ret_visitas: s.ret.length,
    ret_vends: acomp.size, ret_cobertura: s.equipe.length ? R0(Math.min(acomp.size, s.equipe.length) / s.equipe.length * 100) : null,
    ret_min: mins.length ? R0(mins.reduce((a, b) => a + b, 0) / mins.length) : null, ret_curtas: mins.filter((x) => x < 5).length,
    ret_conv: s.ret.length ? R0(compr7.length / s.ret.length * 100) : null, ret_conv_dia: s.ret.length ? R0(compr.length / s.ret.length * 100) : null, ret_valor: R0([...vu.values()].reduce((a, v) => a + v, 0)),
    comp_dias: diasComp.size, comp_pct: nDU ? R0(Math.min(diasComp.size, nDU) / nDU * 100) : null, comp_linhas: cN,
    comp_fat_ok: cFat ? R0(cFatOk / cFat * 100) : null, comp_pos_ok: cPosN ? R0(cPosOk / cPosN * 100) : null, comp_fat: R0(cFatComp), comp_real: R0(cFatReal),
    efeito_pct: wP ? R0(sumP / wP) : null, efeito_pos_pct: wQ ? R0(sumQ / wQ) : null, efeito_n: nA,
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
      const visitas = s.ret.map((r) => ({ dia: r.dia, checkin: r.checkin, min: R0(minutos(r.checkin, r.checkout)), rca: String(Number(r.vendedor_id)), vendedor: r.vendedor_nome, cliente: String(r.codigo_cliente), nome: (NOM.get(String(r.codigo_cliente)) || {}).nome || null, cidade: (NOM.get(String(r.codigo_cliente)) || {}).cidade || null, cnpj: r.cliente_nome, valor: Number(r.valor) || 0, v7: Math.round(r.v7 || 0), d7: r.d7, p7: r.p7, ...(det.get(String(r.checkin || '').slice(0, 19)) || {}) }))
        .sort((a, b) => (b.dia + (b.checkin || '')).localeCompare(a.dia + (a.checkin || '')));
      // por vendedor da equipe: dias acompanhado, venda no dia acompanhado x normal, compromissos
      const eq = new Map(s.equipe.map((e) => [e.rca, { rca: e.rca, nome: e.nome, na_arvore: true }]));
      const eleMesmo = (n) => norm(n) === norm(s.nome);   // o RCA do proprio supervisor (ex.: 1102 - Sup Rodrigo Farias) nao e vendedor da equipe
      for (const r of s.ret) { const k = String(Number(r.vendedor_id)); if (!eq.has(k) && !eleMesmo(r.vendedor_nome)) eq.set(k, { rca: k, nome: r.vendedor_nome, na_arvore: false }); }
      for (const c of s.comp) { const k = String(Number(c.vendedor_id)); if (!eq.has(k) && !eleMesmo(c.vendedor_nome)) eq.set(k, { rca: k, nome: c.vendedor_nome, na_arvore: false }); }
      const vend = [...eq.values()].map((e) => {
        const dA = new Set(s.ret.filter((r) => String(Number(r.vendedor_id)) === e.rca).map((r) => r.dia));
        const E = efeitoVend(fil, e.rca, dA, du, PED);
        const cs = s.comp.filter((c) => String(Number(c.vendedor_id)) === e.rca);
        const cOk = cs.filter((c) => Number(c.faturamento) > 0 && (Number((PED.get(fil + '|' + e.rca + '|' + c.dia) || {}).v) || 0) >= Number(c.faturamento)).length, cF = cs.filter((c) => Number(c.faturamento) > 0).length;
        return { ...e, dias_acomp: dA.size, visitas_ret: s.ret.filter((r) => String(Number(r.vendedor_id)) === e.rca).length, dias_venda: E.nA + E.nN, media_acomp: R0(E.mA), media_normal: R0(E.mN), pos_acomp: R1(E.pA), pos_normal: R1(E.pN), efeito_pct: E.nN >= 3 ? R0(E.pct) : null, efeito_pos_pct: E.nN >= 3 ? R0(E.ppct) : null, comp: cs.length, comp_ok: cOk, comp_fat_n: cF };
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
        // 22/12/2026: leitura pelos DIAS cumpridos (media em R$ engana: Vanessa TPH 2,5x na media e cumpriu so 9 de 17); razao = mediana do digitado/combinado do dia
        const reais = cs.map((c) => Number((PED.get(fil + '|' + v.rca + '|' + c.dia) || {}).v) || 0), comb = mediana(cs.map((c) => Number(c.faturamento))), real = mediana(reais);
        const ratio = mediana(cs.map((c, i) => reais[i] / Number(c.faturamento))), okP = Math.round(v.comp_ok / cs.length * 100);
        return { rca: v.rca, nome: v.nome, dias: cs.length, comb: R0(comb), real: R0(real), ratio: R1(ratio), ok: v.comp_ok, ok_pct: okP, valores: new Set(cs.map((c) => Number(c.faturamento))).size,
          leitura: cs.length < 5 ? 'poucos dias' : okP >= 80 ? 'fácil demais' : okP <= 30 ? 'não acontece' : 'calibrado' };
      }).sort((a, b) => b.ok_pct - a.ok_pct);
      // 2) MAPA dos dias (vendedor x dia): combinado, vendido, se o supervisor estava junto
      const retDia = new Map(); for (const x of s.ret) retDia.set(String(Number(x.vendedor_id)) + '|' + x.dia, true);
      const mapa = { dias: du, ret_por_dia: du.map((d) => s.ret.filter((x) => x.dia === d).length), linhas: vend.filter((v) => v.na_arvore || v.comp || v.visitas_ret).map((v) => ({ rca: v.rca, nome: v.nome,
        cel: du.map((d) => { const c = s.comp.find((x) => x.dia === d && String(Number(x.vendedor_id)) === v.rca), p = PED.get(fil + '|' + v.rca + '|' + d); return [c ? Number(c.faturamento) || 0 : null, p ? R0(Number(p.v) || 0) : 0, retDia.has(v.rca + '|' + d) ? 1 : 0, p ? Number(p.c) || 0 : 0, c ? Number(c.positivacao) || 0 : null]; }) })) };
      // 3) CHECKLIST repetido (mesmo resultado etapa por etapa em quase todas as visitas)
      const sigs = visitas.filter((v) => v.etapas && v.etapas.length).map((v) => v.etapas.map((x) => x.f + '/' + x.t).join(' · '));
      const cnt = new Map(); for (const g of sigs) cnt.set(g, (cnt.get(g) || 0) + 1);
      const [sigTop, sigN] = [...cnt].sort((a, b) => b[1] - a[1])[0] || ['', 0];
      // 4) MES A MES contra a media e o melhor da filial (RET e compromisso no D1 desde 26/11/2026)
      const meses = [];
      for (let m = '2026-11'; m <= ate.slice(0, 7); m = somaDias(m + '-28', 5).slice(0, 7)) {
        const mFim = somaDias(somaDias(m + '-28', 5).slice(0, 7) + '-01', -1), B = await base(db, m + '-01', mFim < ate ? mFim : ate, fil);
        const Ls = [...B.S.values()].map((x) => resumo(x, B.DU, B.PED, B.G)).filter((x) => x.equipe), eu = Ls.find((x) => x.k === s.k) || null;
        const K = ['ret_pct', 'ret_nota', 'ret_checklist', 'ret_cobertura', 'ret_conv', 'ret_curtas', 'efeito_pct', 'efeito_pos_pct', 'comp_pct', 'comp_fat_ok', 'comp_pos_ok', 'meta_pct'];
        const med = {}, top = {}; for (const k of K) { const v = Ls.map((x) => x[k]).filter((x) => x != null); med[k] = v.length ? R0(v.reduce((a, b) => a + b, 0) / v.length) : null; top[k] = v.length ? (k === 'ret_curtas' ? Math.min(...v) : Math.max(...v)) : null; }
        meses.push({ mes: m, eu, media: med, melhor: top, n_sup: Ls.length });
      }
      // 5) QUEM ACOMPANHAR NO PROXIMO RET: nunca acompanhado e vende menos por dia
      const sugeridos = vend.filter((v) => v.na_arvore && !v.dias_acomp && v.media_normal != null).sort((a, b) => a.media_normal - b.media_normal).slice(0, 4);
      const media_time = (() => { const v = vend.filter((x) => x.media_normal != null); return v.length ? R0(v.reduce((a, x) => a + x.media_normal, 0) / v.length) : null; })();
      // 8) O RET FUNCIONA? (Vitorio 22/12/2026: "o RET e uma ferramenta de apoio ao time... o RET e efetivo? quando o supervisor visita vende mais?
      //    o vendedor evolui comparando os RETs? como foi o RET dia 10 e depois dia 18... durante o dia o vendedor evolui? comeca a fazer o que foi orientado?")
      const iDU = new Map(du.map((d, i) => [d, i])), NOMV = new Map(vend.map((v) => [v.rca, v.nome]));
      const diasRetV = new Map(); for (const v of visitas) { if (!diasRetV.has(v.rca)) diasRetV.set(v.rca, new Set()); diasRetV.get(v.rca).add(v.dia); }
      // (b) DEPOIS: 5 dias uteis antes x 5 depois do RET, mesmo vendedor, sem os outros dias de RET dele (dia sem pedido conta zero)
      const depois = [];
      for (const [rca, dias] of diasRetV) for (const d of [...dias].sort()) {
        const i = iDU.get(d); if (i == null) continue;
        const pega = (arr) => arr.filter((x) => !dias.has(x)).map((x) => PED.get(fil + '|' + rca + '|' + x) || { v: 0, c: 0 });
        const A = pega(du.slice(Math.max(0, i - 5), i)), B = pega(du.slice(i + 1, i + 6));
        if (A.length < 3 || B.length < 3) continue;
        depois.push({ rca, nome: NOMV.get(rca) || '', dia: d, antes_v: R0(mediana(A.map((p) => Number(p.v) || 0))), depois_v: R0(mediana(B.map((p) => Number(p.v) || 0))), antes_c: R1(media(A.map((p) => Number(p.c) || 0))), depois_c: R1(media(B.map((p) => Number(p.c) || 0))), n_antes: A.length, n_dep: B.length });
      }
      const dMel = depois.filter((x) => x.depois_c > x.antes_c).length, dPio = depois.filter((x) => x.depois_c < x.antes_c).length;
      const sAc = depois.reduce((a, x) => a + x.antes_c, 0), sDc = depois.reduce((a, x) => a + x.depois_c, 0);
      // (c) ENTRE RETs e (d) DURANTE O DIA: nota da IA e checklist do mesmo vendedor
      const porV = new Map(); for (const v of visitas) if (v.nota != null) { if (!porV.has(v.rca)) porV.set(v.rca, new Map()); const m = porV.get(v.rca); if (!m.has(v.dia)) m.set(v.dia, []); m.get(v.dia).push(v); }
      const entre = [], durante = [];
      for (const [rca, m] of porV) {
        const ds = [...m.keys()].sort().map((d) => { const vs = m.get(d).sort((a, b) => String(a.checkin).localeCompare(String(b.checkin))); const F = vs.reduce((a, v) => a + (v.etapas || []).reduce((x, e) => x + (Number(e.f) || 0), 0), 0), T = vs.reduce((a, v) => a + (v.etapas || []).reduce((x, e) => x + (Number(e.t) || 0), 0), 0);
          const faltou = new Map(); for (const v of vs) for (const it of v.faltou || []) faltou.set(it, (faltou.get(it) || 0) + 1);
          if (vs.length >= 2) { const n1 = Number(vs[0].nota), n2 = Number(vs[vs.length - 1].nota), f1 = new Set(vs[0].faltou || []), f2 = new Set(vs[vs.length - 1].faltou || []);
            durante.push({ rca, nome: NOMV.get(rca) || vs[0].vendedor, dia: d, notas: vs.map((v) => v.nota), delta: n2 - n1, passou: [...f1].filter((x) => !f2.has(x)), voltou: [...f2].filter((x) => !f1.has(x)) }); }
          return { dia: d, visitas: vs.length, nota: R0(media(vs.map((v) => Number(v.nota)))), chk: T ? R0(F / T * 100) : null, faltou: [...faltou.keys()] }; });
        if (ds.length < 2) continue;
        const p = ds[0], u = ds[ds.length - 1], fP = new Set(p.faltou), fU = new Set(u.faltou);
        entre.push({ rca, nome: NOMV.get(rca) || '', rets: ds, delta: u.nota - p.nota, passou: [...fP].filter((x) => !fU.has(x)), continua: [...fP].filter((x) => fU.has(x)), novo: [...fU].filter((x) => !fP.has(x)) });
      }
      const efetividade = {
        dia: { pct: R.efeito_pct, pos_pct: R.efeito_pos_pct, dias: R.efeito_n },
        depois: { n: depois.length, melhorou: dMel, piorou: dPio, antes_c: depois.length ? R1(sAc / depois.length) : null, depois_c: depois.length ? R1(sDc / depois.length) : null, pct: sAc ? R0((sDc / sAc - 1) * 100) : null, lista: depois.sort((a, b) => b.dia.localeCompare(a.dia)) },
        entre: { n: entre.length, subiu: entre.filter((x) => x.delta > 0).length, caiu: entre.filter((x) => x.delta < 0).length, delta: entre.length ? R1(media(entre.map((x) => x.delta))) : null, passou: entre.reduce((a, x) => a + x.passou.length, 0), continua: entre.reduce((a, x) => a + x.continua.length, 0), lista: entre.sort((a, b) => a.delta - b.delta) },
        durante: { n: durante.length, subiu: durante.filter((x) => x.delta > 0).length, caiu: durante.filter((x) => x.delta < 0).length, delta: durante.length ? R1(media(durante.map((x) => x.delta))) : null, lista: durante.sort((a, b) => b.dia.localeCompare(a.dia)) },
      };
      // COMPROMISSO FUNCIONA? cumprem, melhora no periodo, cumprem mais com o supervisor junto
      const cDias = [...new Set(cFat.map((c) => c.dia))].sort(), meio = cDias[Math.floor(cDias.length / 2)] || '';
      const cAna = { com_ret: { n: 0, ok: 0 }, sem_ret: { n: 0, ok: 0 }, h1: { n: 0, ok: 0 }, h2: { n: 0, ok: 0 }, comb: 0, real: 0 };
      for (const c of cFat) { const rca = String(Number(c.vendedor_id)); if (eleMesmo(c.vendedor_nome)) continue; const v = Number((PED.get(fil + '|' + rca + '|' + c.dia) || {}).v) || 0, ok = v >= Number(c.faturamento) ? 1 : 0;
        const g1 = retDia.has(rca + '|' + c.dia) ? cAna.com_ret : cAna.sem_ret; g1.n++; g1.ok += ok; const g2 = c.dia < meio ? cAna.h1 : cAna.h2; g2.n++; g2.ok += ok; cAna.comb += Number(c.faturamento); cAna.real += v; }
      for (const k of ['com_ret', 'sem_ret', 'h1', 'h2']) cAna[k].pct = cAna[k].n ? R0(cAna[k].ok / cAna[k].n * 100) : null;
      cAna.comb = R0(cAna.comb); cAna.real = R0(cAna.real); cAna.meio = meio;
      cAna.facil = calib.filter((c) => c.leitura === 'fácil demais').length; cAna.nao = calib.filter((c) => c.leitura === 'não acontece').length; cAna.calibrado = calib.filter((c) => c.leitura === 'calibrado').length;
      // 6) VENDA PROPRIA do supervisor (RCA dele na arvore) e META por vendedor (GEROT, mes do fim do periodo)
      const rcaP = s.rca_proprio || null, propria = rcaP ? du.map((d) => { const p = PED.get(fil + '|' + rcaP + '|' + d); return p && Number(p.v) > 0 ? { dia: d, v: R0(Number(p.v)), c: Number(p.c) || 0 } : null; }).filter(Boolean) : [];
      const metas = await all(db, `SELECT rca, vendedor, COALESCE(meta, json_extract(dados,'$."Meta (R$)"')) meta, COALESCE(fat_liq, json_extract(dados,'$."Faturado líquido (R$)"')) fat, COALESCE(carteira, json_extract(dados,'$."Carteira pendente (R$)"')) cart, pos, meta_pos FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? AND cod_sup = ?`, ate.slice(0, 7), fil, s.sup_id).catch(() => []);
      // 7) DIAGNOSTICO: o que esta errado/certo, com numero e o que fazer; k = analise que abre ao clicar
      const M0 = meses[meses.length - 1] || {}, med = M0.media || {}, D = [];
      const pc = (a, b) => b ? Math.round(a / b * 100) : 0, rs = (v) => 'R$ ' + Math.round(v || 0).toLocaleString('pt-BR'), pn = (v) => v.rca + ' ' + String(v.nome || '').split(' ')[0];
      if (R.ret_pct != null) D.push({ k: 'freq', n: R.ret_pct >= 80 ? 'ok' : R.ret_pct >= 50 ? 'med' : 'ruim', t: 'Frequência do RET', x: 'RET em ' + R.ret_dias + ' de ' + R.dias_uteis + ' dias úteis (' + R.ret_pct + '%; média da filial ' + (med.ret_pct ?? '—') + '%).', a: R.ret_pct >= 80 ? 'Manter.' : 'Cobrar RET diário: são ' + (R.dias_uteis - R.ret_dias) + ' dias sem ir a campo.' });
      const nunca = vend.filter((v) => v.na_arvore && !v.dias_acomp), nArv = vend.filter((v) => v.na_arvore).length;
      if (nunca.length) D.push({ k: 'sem_acomp', n: nunca.length > nArv / 3 ? 'ruim' : 'med', t: 'Vendedores sem acompanhamento', x: nunca.length + ' de ' + nArv + ' vendedores sem nenhum RET no período' + (sugeridos.length ? ' — os que menos vendem: ' + sugeridos.map((v) => pn(v) + ' (' + rs(v.media_normal) + '/dia)').join(', ') : '') + '.', a: 'Próximo RET com quem menos vende.' });
      const topV = vend.slice().sort((a, b) => b.visitas_ret - a.visitas_ret).slice(0, 2), topN = topV.reduce((a, v) => a + v.visitas_ret, 0);
      const topMed = topV.reduce((a, v) => a + (v.media_normal || 0), 0) / (topV.length || 1), certo = media_time != null && topMed < media_time;
      if (s.ret.length >= 10 && topN / s.ret.length >= 0.5) D.push({ k: 'concentrado', n: certo ? 'med' : 'ruim', t: 'RET concentrado', x: pc(topN, s.ret.length) + '% das visitas do RET com ' + topV.map((v) => pn(v) + ' (' + rs(v.media_normal) + '/dia)').join(' e ') + (media_time ? '; mediana do time ' + rs(media_time) + '/dia' : '') + '.', a: certo ? 'Foco em quem vende abaixo do time está certo' + (nunca.length ? ', mas ' + nunca.length + ' seguem sem RET.' : '.') : 'Está acompanhando quem já vende bem: levar o RET para quem vende menos.' });
      if (R.ret_conv != null) D.push({ k: 'conv', n: R.ret_conv >= 50 ? 'ok' : R.ret_conv >= 30 ? 'med' : 'ruim', t: 'RET que virou pedido', x: R.ret_conv + '% dos clientes visitados compraram em até 7 dias (' + R.ret_conv_dia + '% no mesmo dia), ' + rs(R.ret_valor) + '. Filial: ' + (med.ret_conv ?? '—') + '%.', a: R.ret_conv >= 50 ? 'O RET está gerando pedido.' : 'Visita sem pedido: levar pré-pedido e fechar na hora.' });
      if (R.ret_nota != null) { const et = Object.entries(R.etapas || {}).sort((a, b) => (a[1] ?? 999) - (b[1] ?? 999))[0]; D.push({ k: 'qualidade', n: R.ret_nota >= 90 ? 'ok' : R.ret_nota >= 75 ? 'med' : 'ruim', t: 'Qualidade do RET', x: 'Nota média ' + R.ret_nota + ' (filial ' + (med.ret_nota ?? '—') + '). Etapa mais fraca: ' + (et ? et[0].toLowerCase() + ' ' + et[1] + '%' : '—') + (itens_pulados[0] ? '; mais pulados: ' + itens_pulados.slice(0, 3).map((x) => x.item.split(' · ')[1]).join(', ') : '') + '.', a: R.ret_nota >= 90 ? 'Manter.' : 'Cobrar os itens pulados na próxima visita.' }); }
      if (sigs.length >= 8 && sigN / sigs.length >= 0.7 && String(sigTop).split(' · ').some((p) => { const [a, b] = p.split('/'); return Number(a) < Number(b); })) D.push({ k: 'chk_auto', n: 'ruim', t: 'Checklist sempre igual', x: sigN + ' de ' + sigs.length + ' visitas com o checklist idêntico e as mesmas falhas (' + sigTop + ').', a: 'Os mesmos itens ficam sem fazer em toda visita: cobrar esses itens ou conferir se o checklist é marcado sem fazer.' });
      if (R.ret_curtas) D.push({ k: 'curtas', n: R.ret_curtas >= 5 ? 'ruim' : 'med', t: 'Visitas curtas', x: R.ret_curtas + (R.ret_curtas === 1 ? ' visita' : ' visitas') + ' do RET com menos de 5 minutos (tempo médio ' + (R.ret_min ?? '—') + ' min).', a: 'Menos de 5 min não dá tempo de gôndola nem negociação.' });
      if (nAnt >= 10 && igualAnt / nAnt >= 0.6) D.push({ k: 'comp', n: 'ruim', t: 'Compromisso no automático', x: pc(igualAnt, nAnt) + '% dos compromissos repetem o valor do dia anterior' + (diasPadrao ? ' e em ' + diasPadrao + ' dias o time inteiro recebeu o mesmo valor' : '') + '.', a: 'Combinar com cada vendedor pela carteira e pelo histórico dele.' });
      const facil = calib.filter((c) => c.leitura === 'fácil demais'), nao = calib.filter((c) => c.leitura === 'não acontece');
      if (facil.length) D.push({ k: 'comp', n: 'med', t: 'Compromisso fácil demais', x: facil.length + (facil.length === 1 ? ' vendedor cumpre' : ' vendedores cumprem') + ' em 80% ou mais dos dias: ' + facil.slice(0, 4).map((c) => pn(c) + ' (' + c.ok + ' de ' + c.dias + ')').join(', ') + '.', a: 'Subir o compromisso: hoje ele não puxa venda.' });
      if (nao.length) D.push({ k: 'comp', n: 'ruim', t: 'Compromisso que não acontece', x: nao.length + (nao.length === 1 ? ' vendedor cumpre' : ' vendedores cumprem') + ' em 30% ou menos dos dias: ' + nao.slice(0, 4).map((c) => pn(c) + ' (' + c.ok + ' de ' + c.dias + ')').join(', ') + '.', a: 'Rever o combinado e acompanhar esses no RET.' });
      if (R.efeito_pct != null) D.push({ k: 'efeito', n: R.efeito_pct > 5 ? 'ok' : R.efeito_pct < -5 ? 'ruim' : 'med', t: 'Venda com o supervisor junto', x: 'Com ele junto o vendedor vende ' + (R.efeito_pct > 0 ? '+' : '') + R.efeito_pct + '% (mediana do dia, mesmo vendedor)' + (R.efeito_pos_pct != null ? ' e positiva ' + (R.efeito_pos_pct > 0 ? '+' : '') + R.efeito_pos_pct + '% clientes' : '') + ' · ' + R.efeito_n + ' dias acompanhados.' + (R.efeito_n < 8 ? ' Poucos dias: indicativo.' : ''), a: R.efeito_pct > 5 ? 'O RET dele gera venda.' : 'O dia com ele não vende mais: rever o que faz na visita.' });
      { const E2 = efetividade.depois; if (E2.n >= 3) D.push({ k: 'depois', n: E2.pct > 5 ? 'ok' : E2.pct < -5 ? 'ruim' : 'med', t: 'Depois do RET o vendedor melhora?', x: 'Em ' + E2.melhorou + ' de ' + E2.n + ' RETs o vendedor positivou mais nos 5 dias seguintes (' + String(E2.antes_c).replace('.', ',') + ' → ' + String(E2.depois_c).replace('.', ',') + ' clientes/dia, ' + (E2.pct > 0 ? '+' : '') + E2.pct + '%).', a: E2.pct > 5 ? 'O RET deixa efeito.' : 'O RET não deixa efeito depois: falta plano de ação combinado e cobrado.' }); }
      { const E3 = efetividade.entre; if (E3.n) D.push({ k: 'entre', n: E3.delta > 2 ? 'ok' : E3.delta < -2 ? 'ruim' : 'med', t: 'De um RET para o outro, evolui?', x: E3.subiu + ' de ' + E3.n + ' vendedores subiram a nota do 1º para o último RET (média ' + (E3.delta > 0 ? '+' : '') + String(E3.delta).replace('.', ',') + ' ponto' + (Math.abs(E3.delta) === 1 ? '' : 's') + '); ' + E3.passou + ' itens passaram a ser feitos e ' + E3.continua + ' continuam sem fazer.', a: E3.continua > E3.passou ? 'A orientação não está pegando: cobrar os itens que continuam sem fazer.' : 'Manter e cobrar o que falta.' }); }
      { const E4 = efetividade.durante; if (E4.n >= 3) D.push({ k: 'durante', n: E4.delta > 2 ? 'ok' : E4.delta < -2 ? 'ruim' : 'med', t: 'No mesmo dia, aplica o que foi orientado?', x: 'Em ' + E4.subiu + ' de ' + E4.n + ' dias a última visita teve nota maior que a primeira (média ' + (E4.delta > 0 ? '+' : '') + String(E4.delta).replace('.', ',') + '); caiu em ' + E4.caiu + '.', a: E4.delta > 2 ? 'O vendedor aplica a orientação no mesmo dia.' : 'A orientação da 1ª visita não aparece nas seguintes: dar o feedback entre as visitas.' }); }
      if (cAna.com_ret.n >= 3 && cAna.sem_ret.n >= 3) D.push({ k: 'comp', n: cAna.com_ret.pct > cAna.sem_ret.pct ? 'ok' : 'med', t: 'Compromisso com ele junto', x: 'Com o supervisor junto cumprem ' + cAna.com_ret.pct + '% (' + cAna.com_ret.ok + ' de ' + cAna.com_ret.n + '); sem ele ' + cAna.sem_ret.pct + '% (' + cAna.sem_ret.ok + ' de ' + cAna.sem_ret.n + '). 1ª metade do período ' + (cAna.h1.pct ?? '—') + '% → 2ª metade ' + (cAna.h2.pct ?? '—') + '%.', a: cAna.com_ret.pct > cAna.sem_ret.pct ? 'A presença dele ajuda a cumprir.' : 'Mesmo junto, o compromisso não é cumprido: rever o combinado.' });
      if (propria.length) D.push({ k: 'propria', n: 'med', t: 'Vende na própria carteira', x: 'Digitou ' + rs(propria.reduce((a, p) => a + p.v, 0)) + ' em ' + propria.length + ' dias no código dele (' + rcaP + '), ' + propria.reduce((a, p) => a + p.c, 0) + ' clientes.', a: 'Conferir se a venda própria tira tempo do RET.' });
      if (R.meta_pct != null) { const abaixo = metas.filter((m) => Number(m.meta) > 0 && ((Number(m.fat) || 0) + (Number(m.cart) || 0)) / Number(m.meta) < 0.9); D.push({ k: 'meta', n: R.meta_pct >= 100 ? 'ok' : R.meta_pct >= 90 ? 'med' : 'ruim', t: 'Meta da equipe', x: String(R.meta_pct).replace('.', ',') + '% (faturado + carteira, GEROT)' + (abaixo.length ? '; abaixo de 90%: ' + abaixo.slice(0, 4).map((m) => m.rca + ' ' + String(m.vendedor || '').split(' ')[0] + ' ' + Math.round(((Number(m.fat) || 0) + (Number(m.cart) || 0)) / Number(m.meta) * 100) + '%').join(', ') : '') + '.', a: abaixo.length ? 'RET nos vendedores abaixo da meta.' : 'Manter.' }); }
      // 9) DESTAQUES PARA PARABENIZAR (Vitorio 22/12/2026: "as analises precisam me ajudar a tratar os desvios e ver os melhores... para parabenizar")
      const DEST = [];
      const LM = (meses[meses.length - 1] || {}), NOMEK = { ret_pct: 'frequência do RET', ret_cobertura: 'equipe acompanhada', ret_nota: 'nota do RET', ret_checklist: 'checklist feito', ret_conv: 'cliente do RET que comprou', efeito_pct: 'venda com ele junto', comp_fat_ok: 'compromisso cumprido', meta_pct: 'meta da equipe' };
      if (LM.eu && LM.n_sup > 1) { const top = Object.keys(NOMEK).filter((k) => LM.eu[k] != null && LM.melhor[k] != null && LM.eu[k] >= LM.melhor[k]); if (top.length) DEST.push({ k: 'freq', t: 'Melhor da filial', x: 'Em ' + MESES_PT[Number(LM.mes.slice(5)) - 1] + ' ele é o melhor supervisor da filial em: ' + top.map((k) => NOMEK[k]).join(', ') + '.', a: 'Parabenizar o supervisor.' }); }
      for (const x of entre.filter((y) => y.delta >= 5).sort((a, b) => b.delta - a.delta).slice(0, 3)) DEST.push({ k: 'v:' + x.rca, t: 'Evoluiu entre os RETs', x: pn(x) + ': nota ' + x.rets[0].nota + ' → ' + x.rets[x.rets.length - 1].nota + (x.passou.length ? '; passou a fazer ' + x.passou.slice(0, 3).join(', ') : '') + '.', a: 'Parabenizar o vendedor e o supervisor.' });
      const depV = new Map(); for (const x of depois) { const g = depV.get(x.rca) || { rca: x.rca, nome: x.nome, a: 0, b: 0, n: 0 }; g.a += x.antes_c; g.b += x.depois_c; g.n++; depV.set(x.rca, g); }
      for (const g of [...depV.values()].filter((g) => g.a > 0 && g.b / g.a >= 1.2).sort((a, b) => b.b / b.a - a.b / a.a).slice(0, 3)) DEST.push({ k: 'v:' + g.rca, t: 'Positivou mais depois do RET', x: pn(g) + ': ' + (g.a / g.n).toFixed(1).replace('.', ',') + ' → ' + (g.b / g.n).toFixed(1).replace('.', ',') + ' clientes/dia nos 5 dias seguintes (' + g.n + ' RET' + (g.n > 1 ? 's' : '') + ').', a: 'O RET funcionou com ele: parabenizar.' });
      for (const v of vend.filter((y) => y.efeito_pct != null && y.efeito_pct >= 20 && y.dias_acomp >= 2).sort((a, b) => b.efeito_pct - a.efeito_pct).slice(0, 2)) DEST.push({ k: 'v:' + v.rca, t: 'Vende mais com o supervisor junto', x: pn(v) + ': ' + rs(v.media_acomp) + '/dia com ele x ' + rs(v.media_normal) + ' sem (+' + v.efeito_pct + '%, ' + v.dias_acomp + ' dias).', a: 'Parabenizar a dupla.' });
      for (const c of calib.filter((y) => y.leitura === 'calibrado' && y.ok_pct >= 60).sort((a, b) => b.ok_pct - a.ok_pct).slice(0, 2)) DEST.push({ k: 'v:' + c.rca, t: 'Cumpre o compromisso', x: pn(c) + ': cumpriu ' + c.ok + ' de ' + c.dias + ' dias um compromisso que puxa (mediana ' + rs(c.comb) + '/dia).', a: 'Parabenizar o vendedor.' });
      const v100 = visitas.filter((v) => Number(v.nota) >= 95 && (v.v7 > 0 || v.valor > 0));
      if (v100.length) DEST.push({ k: 'conv', t: 'RET nota máxima que virou pedido', x: v100.length + ' visita' + (v100.length > 1 ? 's' : '') + ' com nota ≥ 95 e pedido em até 7 dias: ' + v100.slice(0, 3).map((v) => pn({ rca: v.rca, nome: v.vendedor }) + ' em ' + String(v.nome || v.cliente).split(' ').slice(0, 3).join(' ')).join('; ') + '.', a: 'Usar como exemplo para o time.' });
      for (const x of D.filter((y) => y.n === 'ok')) DEST.push(x);
      const DESV = D.filter((y) => y.n !== 'ok');
      return j({ ok: true, de, ate, resumo: R, diagnostico: D, meses, calib, comp_igual_ant: nAnt ? pc(igualAnt, nAnt) : null, dias_padrao: diasPadrao, mapa, checklist_igual: sigs.length ? { sig: sigTop, n: sigN, de: sigs.length } : null, sugeridos, media_time, visitas, vendedores: vend, itens_pulados, propria: { rca: rcaP, dias: propria }, metas, efetividade, comp_ana: cAna, desvios: DESV, destaques: DEST });

    }
    const filial = /^[A-Z]{3}$/.test(String(u.searchParams.get('filial') || '').toUpperCase()) ? String(u.searchParams.get('filial')).toUpperCase() : '';
    const { S, DU, PED, G } = await base(db, de, ate, filial);
    const L = [...S.values()].map((s) => resumo(s, DU, PED, G)).filter((x) => x.equipe || x.ret_visitas || x.comp_linhas);
    const fontes = await all(db, "SELECT 'ret' t, MAX(dia) ult FROM ceven_api_supervisores_ret UNION ALL SELECT 'comp', MAX(dia) FROM ceven_api_compromisso_vend").catch(() => []);
    return j({ ok: true, de, ate, supervisores: L, ultimo: Object.fromEntries(fontes.map((x) => [x.t, x.ult])) });
  } catch (e) { return j({ erro: String(e.message || e).slice(0, 200) }, 500); }
}
