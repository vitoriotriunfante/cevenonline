// =========================================================================
// FICHA: functions/api/estudo-justificativas.js   (Vitorio, 10/12/2026: "analise de justificativas... todas as possiveis que tem hoje...
//   monitorar por filial, gerente, supervisor e vendedor... por motivo... e quero comecar a entender os padroes")
// Aba "Justificativas" da Central JOTA. Le so o D1: analise_cliente_visita (1 linha por cliente da rota por dia, ate ontem; tem justificou,
//   motivo, check-in, minutos de visita e se comprou nos 7 dias seguintes), arvore_supervisores (supervisor do CEVEN admin) e a Gestao (grupo/gerente).
// GET ?dias=30  -> agregados do Brasil inteiro (o filtro de filial e feito na tela). Calcula 1x por dia e guarda em config_flags (nao pesa o D1).
// Padroes: motivo x (sem check-in, comprou em 7 dias, minutos de visita), dia da semana, hora da justificativa, "pedido a digitar" que virou pedido.
// Acesso: senha da Central (X-Equipe-Senha) ou chave admin.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const all = async (db, q, ...b) => ((await db.prepare(q).bind(...b).all()).results || []);
async function autoriza(request, env) {
  if (await chaveAdminOk(env, request)) return true;
  const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js');
  return !(await exigeSenhaEquipe(request, env, H));
}
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

const somaDias = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

export async function calcula(db, dias) {
  const hoje = hojeSP();
  const d0 = somaDias(hoje, -dias);
  // 17/12/2026: check-in do CEVEN no D1 (ceven_api_visitas) so existe a partir de VIS0; antes disso 'sem check-in' = sem dado, nunca 100%
  const VIS0 = '2026-11-30';
  // rota por vendedor (denominador)
  const rota = await all(db, `SELECT filial, CAST(rca AS INTEGER) rca, COUNT(*) n, SUM(checkin) ci, SUM(COALESCE(comprou_dia,0)) cp, SUM(justificou) ju,
    SUM(CASE WHEN justificou = 1 AND COALESCE(checkin,0) = 0 AND dia >= '${VIS0}' THEN 1 ELSE 0 END) jsc, SUM(CASE WHEN justificou = 1 AND dia >= '${VIS0}' THEN 1 ELSE 0 END) juv FROM analise_cliente_visita WHERE dia >= ? GROUP BY 1, 2`, d0);
  // justificativas por vendedor x motivo
  const mot = await all(db, `SELECT filial, CAST(rca AS INTEGER) rca, COALESCE(NULLIF(TRIM(motivo), ''), '(sem motivo)') motivo, COUNT(*) n,
    SUM(CASE WHEN COALESCE(checkin,0) = 0 AND dia >= '${VIS0}' THEN 1 ELSE 0 END) sci, SUM(CASE WHEN dia >= '${VIS0}' THEN 1 ELSE 0 END) nv, SUM(COALESCE(comprou_prox7,0)) c7, SUM(COALESCE(comprou_outro_vend,0)) outro,
    SUM(CASE WHEN min_visita IS NOT NULL THEN min_visita ELSE 0 END) mv, SUM(CASE WHEN min_visita IS NOT NULL THEN 1 ELSE 0 END) mvn,
    SUM(CASE WHEN min_visita IS NOT NULL AND min_visita < 5 THEN 1 ELSE 0 END) curta
    FROM analise_cliente_visita WHERE dia >= ? AND justificou = 1 GROUP BY 1, 2, 3`, d0);
  // dia da semana e hora (Brasil por filial)
  const dow = await all(db, `SELECT filial, dow, COUNT(*) n, SUM(justificou) ju FROM analise_cliente_visita WHERE dia >= ? GROUP BY 1, 2`, d0);
  // 17/12/2026: hora_justif e 'HH:MM' (antes lia a posicao 12 = vazio = tudo 0h). Hora real so existe com check-in/out; sem check-in a hora vem do estudo sem_ck abaixo
  const hora = await all(db, `SELECT filial, CAST(substr(hora_justif, 1, 2) AS INTEGER) h, COUNT(*) n FROM analise_cliente_visita WHERE dia >= ? AND dia >= '${VIS0}' AND justificou = 1 AND checkin = 1 AND hora_justif IS NOT NULL GROUP BY 1, 2`, d0);
  const dia = await all(db, `SELECT filial, dia, COUNT(*) n, SUM(justificou) ju, CASE WHEN dia < '${VIS0}' THEN NULL ELSE SUM(CASE WHEN justificou = 1 AND COALESCE(checkin,0) = 0 THEN 1 ELSE 0 END) END jsc FROM analise_cliente_visita WHERE dia >= ? GROUP BY 1, 2`, d0);
  // nomes: vendedor (analise_vendedor_mes), supervisor (arvore do CEVEN admin), gerente (grupo da Gestao + contato gerente)
  const nomes = await all(db, 'SELECT filial, CAST(rca AS INTEGER) rca, MAX(vendedor) v, MAX(canal) canal FROM analise_vendedor_mes WHERE mes >= ? GROUP BY 1, 2', d0.slice(0, 7));
  const arv = await all(db, 'SELECT filial, CAST(rca AS INTEGER) rca, sup_id sup_cod, sup_nome FROM arvore_supervisores');
  let G = {}; try { G = JSON.parse(((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()) || {}).conteudo_json || '{}').filiais || {}; } catch (e) {}
  const grupo = {}; for (const [k, L] of Object.entries(G)) for (const v of L || []) if (v && v.grupo) grupo[k.slice(0, 3).toUpperCase() + '|' + Number(v.rca)] = String(v.grupo).toUpperCase();
  const gers = await all(db, "SELECT filial, nome, grupo FROM bot_contatos WHERE papel = 'gerente' AND ativo = 1 AND COALESCE(situacao, 'ativo') = 'ativo'");
  const V = {}; for (const x of nomes) V[x.filial + '|' + x.rca] = { v: x.v, canal: x.canal };
  const S = {}; for (const a of arv) S[a.filial + '|' + a.rca] = { cod: a.sup_cod, nome: a.sup_nome };

  // Monitor de "PEDIDO A DIGITAR" (conversao em pedido real no CEVEN em ate 2 dias)
  let pedido_digitar = { por_vendedor: [], casos_nao_virou: [], total_casos_nao_virou: 0 };
  try {
    const digRows = await all(db, `SELECT dia, UPPER(filial) filial, CAST(rca AS INTEGER) rca, TRIM(cliente) cliente, MAX(COALESCE(fantasia, razao, '')) fantasia, MAX(data_hora) data_hora
      FROM cv_justificativa WHERE UPPER(TRIM(motivo)) LIKE '%PEDIDO A DIGITAR%' AND dia >= ? AND TRIM(COALESCE(cliente, '')) <> ''
      GROUP BY dia, UPPER(filial), CAST(rca AS INTEGER), TRIM(cliente)`, d0);
    const pedRows = await all(db, `SELECT UPPER(filial) filial, TRIM(codigo_cliente) cliente, dia, MAX(COALESCE(valor_digitado, valor_faturado, 0)) valor
      FROM ceven_api_pedidos WHERE dia >= ? AND COALESCE(UPPER(status), '') NOT LIKE '%CANCEL%' AND TRIM(COALESCE(codigo_cliente, '')) <> ''
      GROUP BY UPPER(filial), TRIM(codigo_cliente), dia`, d0);
    const pedPorCli = new Map();
    for (const p of pedRows) {
      const k = p.filial + '|' + p.cliente;
      if (!pedPorCli.has(k)) pedPorCli.set(k, []);
      pedPorCli.get(k).push({ dia: p.dia, valor: Number(p.valor) || 0 });
    }
    const porVendDig = new Map(), casosNaoVirou = [];
    for (const r of digRows) {
      const prazoFim = somaDias(r.dia, 2), kCli = r.filial + '|' + r.cliente, vk = r.filial + '|' + r.rca;
      const ped = (pedPorCli.get(kCli) || []).find((p) => p.dia >= r.dia && p.dia <= prazoFim);
      if (!porVendDig.has(vk)) porVendDig.set(vk, { filial: r.filial, rca: r.rca, total: 0, virou_2d: 0, nao_virou: 0, em_prazo: 0 });
      const a = porVendDig.get(vk); a.total++;
      if (ped) a.virou_2d++;
      else if (prazoFim < hoje) {
        a.nao_virou++;
        casosNaoVirou.push({ dia: r.dia, prazo_fim: prazoFim, filial: r.filial, rca: r.rca, cliente: r.cliente, fantasia: r.fantasia });
      } else a.em_prazo++;
    }
    casosNaoVirou.sort((a, b) => (b.dia > a.dia ? 1 : b.dia < a.dia ? -1 : a.filial.localeCompare(b.filial)));
    pedido_digitar = {
      por_vendedor: [...porVendDig.values()],
      casos_nao_virou: casosNaoVirou.slice(0, 250),
      total_casos_nao_virou: casosNaoVirou.length
    };
  } catch (e) { pedido_digitar.aviso = 'temporariamente indisponivel'; }

  // ESTUDO: JUSTIFICATIVA SEM CHECK-IN (Vitorio, 17/12/2026: "quero descobrir como fazem isso"). So fatos do CEVEN (ceven_api_visitas):
  //   hora em que a justificativa APARECEU na leitura do CEVEN (sincronizado_em, leitura a cada poucos minutos; o CEVEN nao manda a hora da justificativa sem check-in)
  //   comparada com o 1o check-in e o ultimo check-out do vendedor no dia: antes de sair / durante a rota / depois de encerrar / dia sem nenhum check-in
  //   em lote = 5+ justificativas sem check-in aparecendo no mesmo minuto
  const dS = d0 > VIS0 ? d0 : VIS0;
  const sv = await all(db, `SELECT filial, CAST(vendedor_id AS INTEGER) rca, dia,
      CASE WHEN checkin_horario IS NULL AND COALESCE(motivo_nao_venda, '') <> '' AND UPPER(motivo_nao_venda) NOT LIKE '%PEDIDO A DIGITAR%' THEN substr(datetime(sincronizado_em, '-3 hours'), 12, 5) END hv,
      substr(checkin_horario, 12, 5) ci, substr(COALESCE(checkout_horario, checkin_horario), 12, 5) co
    FROM ceven_api_visitas WHERE dia >= ? AND (checkin_horario IS NOT NULL OR COALESCE(motivo_nao_venda, '') <> '')`, dS);
  const DD = new Map();
  for (const r of sv) { const k = r.filial + '|' + r.rca + '|' + r.dia; let d = DD.get(k); if (!d) DD.set(k, (d = { f: r.filial, rca: r.rca, hv: [], pri: null, ult: null })); if (r.ci) { if (!d.pri || r.ci < d.pri) d.pri = r.ci; if (!d.ult || r.co > d.ult) d.ult = r.co; } if (r.hv) d.hv.push(r.hv); }
  const SC = new Map(), horaSem = {};
  for (const d of DD.values()) {
    if (!d.hv.length) continue;
    const k = d.f + '|' + d.rca; let a = SC.get(k); if (!a) SC.set(k, (a = { filial: d.f, rca: d.rca, js: 0, dias: 0, sem_ck_dia: 0, antes: 0, durante: 0, depois: 0, lote: 0 }));
    a.dias++; a.js += d.hv.length;
    const mins = {}; for (const h of d.hv) mins[h] = (mins[h] || 0) + 1;
    for (const h of d.hv) {
      horaSem[d.f + '|' + h.slice(0, 2)] = (horaSem[d.f + '|' + h.slice(0, 2)] || 0) + 1;
      if (!d.pri) a.sem_ck_dia++; else if (h < d.pri) a.antes++; else if (h > d.ult) a.depois++; else a.durante++;
      if (mins[h] >= 5) a.lote++;
    }
  }
  const sem_ck = { desde: dS, por_vendedor: [...SC.values()], hora: Object.entries(horaSem).map(([k, n]) => { const [filial, h] = k.split('|'); return { filial, h: Number(h), n }; }) };
  return { dia: hoje, desde: d0, vis0: VIS0, dias, rota, mot, dow, hora, diario: dia, vend: V, sup: S, grupo, gerentes: gers, pedido_digitar, sem_ck };
}

export async function onRequest({ request, env }) {
  if (!(await autoriza(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const db = env.DB, u = new URL(request.url);
  // 17/12/2026 (Vitorio: "pq eu nao consigo clicar nas justificativas?"): lista das justificativas de um vendedor, cliente a cliente
  const lista = String(u.searchParams.get('lista') || '');
  if (/^[A-Z]{3}\|\d+$/.test(lista)) {
    const [f, rca] = lista.split('|'), dl = Number(u.searchParams.get('dias')) || 30, d0 = somaDias(hojeSP(), -dl);
    const L = await all(db, `SELECT j.dia, j.cliente, COALESCE(j.fantasia, j.razao) nome, j.motivo, j.obs, j.dias_sem_comprar,
        substr(v.checkin_horario, 12, 5) checkin, substr(v.checkout_horario, 12, 5) checkout, substr(datetime(v.sincronizado_em, '-3 hours'), 12, 5) apareceu, v.na_rota
      FROM cv_justificativa j LEFT JOIN ceven_api_visitas v ON v.dia = j.dia AND v.filial = j.filial AND v.vendedor_id = j.rca AND v.codigo_cliente = j.cliente
      WHERE j.filial = ? AND CAST(j.rca AS INTEGER) = ? AND j.dia >= ? ORDER BY j.dia DESC, apareceu DESC LIMIT 400`, f, Number(rca), d0);
    return j({ filial: f, rca: Number(rca), desde: d0, justificativas: L });
  }
  // 21/12/2026 (Vitorio: "quando eu clico no card... depois de encerrar... ou em lote nao consigo ver o que? quem? que hrs foi feita... sair do macro para o micro"):
  // ?casos=semck&cat=todas|semdia|antes|durante|depois|lote&filial=TPH&rca=192&dias=30 -> cada justificativa sem check-in, com a mesma regra do estudo acima
  // (hora em que APARECEU na leitura x 1o check-in / ultimo check-out do dia; lote = 5+ no mesmo minuto), o cliente, o motivo e os contatos para enviar.
  if (u.searchParams.get('casos') === 'semck') {
    const VIS0 = '2026-11-30', dl = [7, 15, 30, 60].includes(Number(u.searchParams.get('dias'))) ? Number(u.searchParams.get('dias')) : 30;
    const d0 = somaDias(hojeSP(), -dl), dS = d0 > VIS0 ? d0 : VIS0;
    const fil = /^[A-Z]{3}$/.test(String(u.searchParams.get('filial') || '')) ? String(u.searchParams.get('filial')) : null;
    const rcaF = /^\d{1,6}$/.test(String(u.searchParams.get('rca') || '')) ? Number(u.searchParams.get('rca')) : null;
    const cat = ['semdia', 'antes', 'durante', 'depois', 'lote'].includes(u.searchParams.get('cat')) ? u.searchParams.get('cat') : null;
    let W = 'dia >= ?', B = [dS]; if (fil) { W += ' AND filial = ?'; B.push(fil); } if (rcaF != null) { W += ' AND CAST(vendedor_id AS INTEGER) = ?'; B.push(rcaF); }
    const sv = await all(db, `SELECT filial, CAST(vendedor_id AS INTEGER) rca, dia, codigo_cliente cli, motivo_nao_venda mot, observacao_nao_venda obs, na_rota,
        substr(checkin_horario, 12, 5) ci, substr(COALESCE(checkout_horario, checkin_horario), 12, 5) co, substr(datetime(sincronizado_em, '-3 hours'), 12, 5) hv
      FROM ceven_api_visitas WHERE ${W} AND (checkin_horario IS NOT NULL OR COALESCE(motivo_nao_venda, '') <> '')`, ...B);
    const DD = new Map();
    for (const r of sv) { const k2 = r.filial + '|' + r.rca + '|' + r.dia; let d = DD.get(k2); if (!d) DD.set(k2, (d = { pri: null, ult: null, J: [] })); if (r.ci) { if (!d.pri || r.ci < d.pri) d.pri = r.ci; if (!d.ult || r.co > d.ult) d.ult = r.co; } if (!r.ci && r.mot && !/PEDIDO A DIGITAR/i.test(r.mot)) d.J.push(r); }
    let L = [];
    for (const d of DD.values()) {
      if (!d.J.length) continue;
      const mins = {}; for (const r of d.J) mins[r.hv] = (mins[r.hv] || 0) + 1;
      for (const r of d.J) { const c2 = !d.pri ? 'semdia' : r.hv < d.pri ? 'antes' : r.hv > d.ult ? 'depois' : 'durante';
        L.push({ dia: r.dia, filial: r.filial, rca: r.rca, cliente: r.cli, motivo: r.mot, obs: r.obs || null, na_rota: r.na_rota, apareceu: r.hv, pri: d.pri, ult: d.ult, cat: c2, lote: mins[r.hv] >= 5 ? mins[r.hv] : 0 }); }
    }
    const total = L.length;
    if (cat) L = L.filter((x) => (cat === 'lote' ? x.lote > 0 : x.cat === cat));
    L.sort((a, b) => (b.dia + b.apareceu).localeCompare(a.dia + a.apareceu));
    const achados = L.length; L = L.slice(0, 3000);
    // nome do cliente (carteira do CEVEN) e contatos de quem recebe (vendedor, supervisor, gerente da filial)
    const nomes = {}; const porFil = new Map(); for (const x of L) { if (!porFil.has(x.filial)) porFil.set(x.filial, new Set()); porFil.get(x.filial).add(String(x.cliente)); }
    for (const [f2, set] of porFil) { const cs = [...set]; for (let i = 0; i < cs.length; i += 90) { const pc = cs.slice(i, i + 90);
      for (const r of await all(db, `SELECT codigo_cliente c, COALESCE(NULLIF(fantasia, ''), razao_social) n FROM ceven_api_carteira WHERE filial = ? AND codigo_cliente IN (${pc.map(() => '?').join(',')})`, f2, ...pc).catch(() => [])) nomes[f2 + '|' + r.c] = r.n;
      // cliente da rota que esta na carteira de outra filial (ex.: TBL x TSJ): o nome vem da rota do CEVEN
      const falta = pc.filter((c) => !nomes[f2 + '|' + c]);
      if (falta.length) for (const r of await all(db, `SELECT codigo_cliente c, MAX(fantasia) n FROM ceven_api_rota WHERE dia >= ? AND filial = ? AND codigo_cliente IN (${falta.map(() => '?').join(',')}) GROUP BY codigo_cliente`, dS, f2, ...falta).catch(() => [])) if (r.n) nomes[f2 + '|' + r.c] = r.n; } }
    for (const x of L) x.nome = nomes[x.filial + '|' + x.cliente] || null;
    const fs2 = [...porFil.keys()];
    const contatos = fs2.length ? await all(db, `SELECT celular, nome, papel, upper(substr(filial, 1, 3)) filial, grupo, supervisor, rca FROM bot_contatos WHERE ativo = 1 AND COALESCE(situacao, 'ativo') = 'ativo' AND papel IN ('vendedor', 'supervisor', 'gerente') AND upper(substr(filial, 1, 3)) IN (${fs2.map(() => '?').join(',')})`, ...fs2).catch(() => []) : [];
    return j({ desde: dS, dias: dl, filial: fil, rca: rcaF, cat, total, achados, casos: L, contatos });
  }
  const dias = [7, 15, 30, 60].includes(Number(u.searchParams.get('dias'))) ? Number(u.searchParams.get('dias')) : 30;
  const k = 'cache_estudo_justif_v2_' + dias;   // v2 (17/12/2026): estudo sem check-in + correcao da hora e do periodo sem dado de check-in
  if (!u.searchParams.get('recalcula')) {
    try { const c = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(k).first(); if (c && c.valor) { const o = JSON.parse(c.valor); if (o.dia === hojeSP() && o.pedido_digitar) return j({ ...o, cache: true }); } } catch (e) {}
  }
  let o; try { o = await calcula(db, dias); } catch (e) { return j({ erro: 'calculo: ' + String(e && e.message || e).slice(0, 300) }, 500); }
  await db.prepare('INSERT OR REPLACE INTO config_flags (chave, valor) VALUES (?, ?)').bind(k, JSON.stringify(o)).run().catch(() => {});
  return j(o);
}
