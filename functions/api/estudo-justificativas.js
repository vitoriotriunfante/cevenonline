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
  // rota por vendedor (denominador)
  const rota = await all(db, `SELECT filial, CAST(rca AS INTEGER) rca, COUNT(*) n, SUM(checkin) ci, SUM(COALESCE(comprou_dia,0)) cp, SUM(justificou) ju,
    SUM(CASE WHEN justificou = 1 AND COALESCE(checkin,0) = 0 THEN 1 ELSE 0 END) jsc FROM analise_cliente_visita WHERE dia >= ? GROUP BY 1, 2`, d0);
  // justificativas por vendedor x motivo
  const mot = await all(db, `SELECT filial, CAST(rca AS INTEGER) rca, COALESCE(NULLIF(TRIM(motivo), ''), '(sem motivo)') motivo, COUNT(*) n,
    SUM(CASE WHEN COALESCE(checkin,0) = 0 THEN 1 ELSE 0 END) sci, SUM(COALESCE(comprou_prox7,0)) c7, SUM(COALESCE(comprou_outro_vend,0)) outro,
    SUM(CASE WHEN min_visita IS NOT NULL THEN min_visita ELSE 0 END) mv, SUM(CASE WHEN min_visita IS NOT NULL THEN 1 ELSE 0 END) mvn,
    SUM(CASE WHEN min_visita IS NOT NULL AND min_visita < 5 THEN 1 ELSE 0 END) curta
    FROM analise_cliente_visita WHERE dia >= ? AND justificou = 1 GROUP BY 1, 2, 3`, d0);
  // dia da semana e hora (Brasil por filial)
  const dow = await all(db, `SELECT filial, dow, COUNT(*) n, SUM(justificou) ju FROM analise_cliente_visita WHERE dia >= ? GROUP BY 1, 2`, d0);
  const hora = await all(db, `SELECT filial, CAST(substr(hora_justif, 12, 2) AS INTEGER) h, COUNT(*) n FROM analise_cliente_visita WHERE dia >= ? AND justificou = 1 AND hora_justif IS NOT NULL GROUP BY 1, 2`, d0);
  const dia = await all(db, `SELECT filial, dia, COUNT(*) n, SUM(justificou) ju, SUM(CASE WHEN justificou = 1 AND COALESCE(checkin,0) = 0 THEN 1 ELSE 0 END) jsc FROM analise_cliente_visita WHERE dia >= ? GROUP BY 1, 2`, d0);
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
      FROM clube_justificativa WHERE UPPER(TRIM(motivo)) LIKE '%PEDIDO A DIGITAR%' AND dia >= ? AND TRIM(COALESCE(cliente, '')) <> ''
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

  return { dia: hoje, desde: d0, dias, rota, mot, dow, hora, diario: dia, vend: V, sup: S, grupo, gerentes: gers, pedido_digitar };
}

export async function onRequest({ request, env }) {
  if (!(await autoriza(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const db = env.DB, u = new URL(request.url);
  const dias = [7, 15, 30, 60].includes(Number(u.searchParams.get('dias'))) ? Number(u.searchParams.get('dias')) : 30;
  const k = 'cache_estudo_justif_' + dias;
  if (!u.searchParams.get('recalcula')) {
    try { const c = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(k).first(); if (c && c.valor) { const o = JSON.parse(c.valor); if (o.dia === hojeSP() && o.pedido_digitar) return j({ ...o, cache: true }); } } catch (e) {}
  }
  let o; try { o = await calcula(db, dias); } catch (e) { return j({ erro: 'calculo: ' + String(e && e.message || e).slice(0, 300) }, 500); }
  await db.prepare('INSERT OR REPLACE INTO config_flags (chave, valor) VALUES (?, ?)').bind(k, JSON.stringify(o)).run().catch(() => {});
  return j(o);
}
