// =========================================================================
// FICHA: functions/_lib/jota/respostas/industria_exec.js  (28/11/2026)
// JOTA INDÚSTRIA — executivo de UMA indústria (1º caso: Paula Brandalise, GEF Ferrero, TCA).
// Vitorio, 28/11/2026: "criar relatórios específicos para ela com tudo apenas com a indústria Ferrero: fat, positivação,
//   produtos... tudo aberto por filial, supervisor, vendedor, cliente, sku".
// ESCOPO: bot_contatos.escopo_json = { industria: { cod: '19950', nome: 'FERRERO' }, filiais: ['TCA'] }.
// REGRA DE OURO: NUNCA mostrar dado de outra indústria nem total da filial. Toda consulta filtra pela indústria do escopo.
// Fontes: GEROT (gerot_vendas por vendedor, gerot_cliente_forn_mes por cliente, gerot_jbp_sku por SKU) + Clube/Partner (hoje).
// Só lê o D1. Sem dado = diz que não tem (nunca estima).
// =========================================================================
import { hojeSP } from '../base.js';
import { diasUteis } from '../../fatos/dias.js';

const R$ = (v) => 'R$ ' + Math.round(Number(v) || 0).toLocaleString('pt-BR');
const N = (v) => Math.round(Number(v) || 0).toLocaleString('pt-BR');
const pct = (a, b) => (Number(b) > 0 ? ((Number(a) || 0) / Number(b) * 100).toFixed(1).replace('.', ',') + '%' : '—');
const tit = (s) => String(s || '').toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()).trim();
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const farol = (a, b) => { const p = Number(b) > 0 ? (Number(a) || 0) / Number(b) : null; return p == null ? '⚪' : p >= 1 ? '🟢' : p >= 0.85 ? '🟡' : '🔴'; };

async function todos(db, sql, ...b) { try { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; } catch { return []; } }

export function escopoIndustria(c) {
  let e = null; try { e = c && c.escopo_json ? JSON.parse(c.escopo_json) : null; } catch { e = null; }
  if (!e || !e.industria || !e.industria.cod) return null;
  const filiais = (e.filiais && e.filiais.length ? e.filiais : [c.filial]).filter(Boolean).map((f) => String(f).toUpperCase().slice(0, 3));
  return { cod: String(e.industria.cod), nome: String(e.industria.nome || 'INDÚSTRIA').toUpperCase(), filiais };
}

const MENU = [
  ['Visão geral do mês (faturado, meta, ritmo, positivação)', 'geral'],
  ['Por supervisor', 'sup'],
  ['Por vendedor (ranking da meta)', 'vend'],
  ['Positivação por vendedor', 'pos'],
  ['Clientes que mais compraram no mês', 'cli'],
  ['Clientes que compravam e pararam (oportunidade)', 'parou'],
  ['Produtos (SKU): mais vendidos e quem caiu', 'sku'],
  ['Hoje: pedidos digitados da indústria', 'hoje'],
];

async function carga(db) { const r = await todos(db, 'SELECT MAX(em) em FROM gerot_coleta_status'); const em = r[0] && r[0].em; return em ? new Date(em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null; }
const rod = (E, em) => `_GEROT${em ? ' · carga ' + em : ''} · só ${tit(E.nome)} (${E.filiais.join(', ')})_`;
const qs = (a) => a.map(() => '?').join(',');

function menu(E, nome) {
  return [`👋 Olá${nome ? ', ' + tit(String(nome).split(' ')[0]) : ''}! Aqui é o *Jota* da *${tit(E.nome)}* (${E.filiais.join(', ')}).`, '', ...MENU.map(([t], i) => `*${i + 1}* · ${t}`), '', '_Digite o número ou pergunte do seu jeito (ex.: "supervisor Yasmim", "vendedor 367", "cliente 239486", "Nutella"). Mande *bom dia*, *boa tarde* ou *boa noite* para o resumo do momento._'].join('\n');
}

async function vendasPorVendedor(db, E, mes) {
  return todos(db, `SELECT filial, rca, cod_sup, supervisor, vendedor, SUM(fat_liq) fat, SUM(meta) meta, SUM(carteira) cart, SUM(pos) pos, SUM(meta_pos) meta_pos
     FROM gerot_vendas WHERE mes = ? AND filial IN (${qs(E.filiais)}) AND UPPER(fornecedor) LIKE ? GROUP BY filial, rca`, mes, ...E.filiais, `%${E.nome}%`);
}

async function geral(db, E, mes) {
  const V = await vendasPorVendedor(db, E, mes);
  if (!V.length) return `Sem dado da *${tit(E.nome)}* no GEROT para ${mes}.`;
  const s = (k) => V.reduce((t, x) => t + (Number(x[k]) || 0), 0);
  const fat = s('fat'), meta = s('meta'), cart = s('cart');
  const [cli] = await todos(db, `SELECT COUNT(DISTINCT filial || '|' || cliente) n FROM gerot_cliente_forn_mes WHERE mes = ? AND filial IN (${qs(E.filiais)}) AND forn_cod = ? AND json_extract(dados, '$."Faturado líquido (R$)"') > 0`, mes, ...E.filiais, E.cod);
  const [m1] = await todos(db, `SELECT COUNT(DISTINCT filial || '|' || cliente) n FROM gerot_cliente_forn_mes WHERE mes = ? AND filial IN (${qs(E.filiais)}) AND forn_cod = ? AND json_extract(dados, '$."Positivação M-1"') > 0`, mes, ...E.filiais, E.cod);
  const du = diasUteis(hojeSP()), ideal = du.total ? meta * du.decorridos / du.total : null;
  const falta = Math.max(0, meta - fat - cart), porDia = du.restantes > 0 ? falta / du.restantes : null;
  return [
    `📊 *${tit(E.nome)} — ${E.filiais.join(', ')}* · mês ${mes.slice(5)}/${mes.slice(2, 4)}`,
    `💰 Faturado *${R$(fat)}* + carteira ${R$(cart)} = *${R$(fat + cart)}* → *${pct(fat + cart, meta)}* da meta de ${R$(meta)} ${farol(fat + cart, meta)}`,
    ideal != null ? `📈 Ideal para hoje (${du.decorridos} de ${du.total} dias úteis): ${R$(ideal)} → ritmo *${pct(fat + cart, ideal)}*` : null,
    falta > 0 ? (porDia != null ? `🎯 Falta *${R$(falta)}* · precisa *${R$(porDia)}* por dia útil (${du.restantes} restantes)` : `🎯 Falta *${R$(falta)}* (último dia útil do mês)`) : '✅ Meta do mês coberta (faturado + carteira).',   // 30/11: com 95,1% dizia 'coberta' no ultimo dia
    `👥 Clientes positivados na ${tit(E.nome)}: *${N(cli && cli.n)}*${m1 && m1.n ? ` (mês passado: ${N(m1.n)})` : ''}`,
    `🧑‍💼 ${V.filter((x) => Number(x.meta) > 0).length} vendedores com meta`,
    '', rod(E, await carga(db)),
  ].filter((x) => x != null).join('\n');
}

async function porSupervisor(db, E, mes) {
  const V = await vendasPorVendedor(db, E, mes);
  const m = new Map();
  for (const x of V) { const k = x.filial + '|' + x.cod_sup; const o = m.get(k) || { f: x.filial, cod: x.cod_sup, nome: x.supervisor, fat: 0, meta: 0, cart: 0, pos: 0, mp: 0 }; o.fat += Number(x.fat) || 0; o.meta += Number(x.meta) || 0; o.cart += Number(x.cart) || 0; o.pos += Number(x.pos) || 0; o.mp += Number(x.meta_pos) || 0; m.set(k, o); }
  const L = [...m.values()].filter((o) => o.meta > 0 || o.fat > 0).sort((a, b) => (b.fat + b.cart) / (b.meta || 1) - (a.fat + a.cart) / (a.meta || 1));
  if (!L.length) return `Sem dado por supervisor da *${tit(E.nome)}*.`;
  return [`👔 *${tit(E.nome)} por supervisor* (fat. + carteira · % da meta · positivação)`, '',
    ...L.map((o) => `${farol(o.fat + o.cart, o.meta)} *${o.cod} - ${tit(o.nome)}*${E.filiais.length > 1 ? ' (' + o.f + ')' : ''}\n   ${R$(o.fat + o.cart)} de ${R$(o.meta)} → *${pct(o.fat + o.cart, o.meta)}* · pos. ${N(o.pos)}${o.mp ? '/' + N(o.mp) : ''}`),
    '', '_Positivação somada por vendedor (o mesmo cliente pode contar em dois vendedores)._', rod(E, await carga(db))].join('\n');
}

async function porVendedor(db, E, mes, filtroSup = null) {
  let V = (await vendasPorVendedor(db, E, mes)).filter((x) => Number(x.meta) > 0 || Number(x.fat) > 0);
  if (filtroSup) V = V.filter((x) => String(x.cod_sup) === String(filtroSup.cod));
  // sem meta (ex.: setor sem titular) vai para o fim, nunca no topo do ranking
  V.sort((a, b) => (Number(b.meta) > 0) - (Number(a.meta) > 0) || (Number(b.fat) + Number(b.cart)) / (Number(b.meta) || 1) - (Number(a.fat) + Number(a.cart)) / (Number(a.meta) || 1));
  if (!V.length) return `Sem vendedor com dado da *${tit(E.nome)}*${filtroSup ? ' nessa equipe' : ''}.`;
  return [`🧑‍💼 *${tit(E.nome)} por vendedor*${filtroSup ? ' — equipe ' + filtroSup.cod + ' - ' + tit(filtroSup.nome) : ''} (${V.length})`, '_fat. + carteira · % da meta_', '',
    ...V.map((x, i) => `${i + 1}. ${farol(Number(x.fat) + Number(x.cart), x.meta)} *${x.rca} - ${tit(x.vendedor)}*: ${R$(Number(x.fat) + Number(x.cart))} de ${R$(x.meta)} (*${pct(Number(x.fat) + Number(x.cart), x.meta)}*)`),
    '', rod(E, await carga(db))].join('\n');
}

async function positivacaoTotal(db, E, mes) {
  const V = await vendasPorVendedor(db, E, mes), meta = V.reduce((a, x) => a + (Number(x.meta_pos) || 0), 0);
  const [cli] = await todos(db, `SELECT COUNT(DISTINCT filial || '|' || cliente) n FROM gerot_cliente_forn_mes WHERE mes = ? AND filial IN (${qs(E.filiais)}) AND forn_cod = ? AND COALESCE(json_extract(dados, '$."Faturado líquido (R$)"'), 0) > 0`, mes, ...E.filiais, E.cod);
  const real = cli ? Number(cli.n) : null;
  return [`👥 *Positivação ${tit(E.nome)} — meta × realizado* · ${mes.slice(5)}/${mes.slice(0, 4)}`, '',
    `🎯 Meta: *${N(meta)} clientes*`, `✅ Realizado: *${N(real)} clientes* → *${pct(real, meta)}* da meta`, meta > (real || 0) ? `⏳ Faltam *${N(meta - (real || 0))} clientes*` : '🏁 Meta batida',
    '', '_Realizado = clientes distintos com faturado da indústria no mês. Meta = soma das metas de positivação dos vendedores._', '_Peça "positivação por supervisor" ou "por vendedor" para abrir._', rod(E, await carga(db))].join('\n');
}
async function positivacaoSup(db, E, mes) {
  const V = await vendasPorVendedor(db, E, mes), m = new Map();
  for (const x of V) { const k = x.filial + '|' + x.cod_sup; const o = m.get(k) || { f: x.filial, cod: x.cod_sup, nome: x.supervisor, pos: 0, mp: 0 }; o.pos += Number(x.pos) || 0; o.mp += Number(x.meta_pos) || 0; m.set(k, o); }
  const L = [...m.values()].filter((o) => o.mp > 0 || o.pos > 0).sort((a, b) => b.pos / (b.mp || 1) - a.pos / (a.mp || 1));
  if (!L.length) return `Sem positivação por supervisor da *${tit(E.nome)}*.`;
  return [`👥 *Positivação ${tit(E.nome)} por supervisor* (realizado × meta, clientes)`, '',
    ...L.map((o) => `${farol(o.pos, o.mp)} *${o.cod} - ${tit(o.nome)}*${E.filiais.length > 1 ? ' (' + o.f + ')' : ''}: ${N(o.pos)} de ${N(o.mp)} → *${pct(o.pos, o.mp)}*`),
    '', '_Soma por vendedor (o mesmo cliente pode contar em dois vendedores)._', rod(E, await carga(db))].join('\n');
}
async function positivacao(db, E, mes) {
  const V = (await vendasPorVendedor(db, E, mes)).filter((x) => Number(x.meta_pos) > 0 || Number(x.pos) > 0).sort((a, b) => (Number(b.pos) / (Number(b.meta_pos) || 1)) - (Number(a.pos) / (Number(a.meta_pos) || 1)));
  if (!V.length) return `Sem positivação da *${tit(E.nome)}* no GEROT.`;
  return [`👥 *Positivação ${tit(E.nome)} por vendedor* (clientes · meta)`, '',
    ...V.map((x, i) => `${i + 1}. ${farol(x.pos, x.meta_pos)} *${x.rca} - ${tit(x.vendedor)}*: ${N(x.pos)}${x.meta_pos ? ' de ' + N(x.meta_pos) + ' (' + pct(x.pos, x.meta_pos) + ')' : ''}`),
    '', rod(E, await carga(db))].join('\n');
}

async function clientesTop(db, E, mes) {
  const L = await todos(db, `SELECT f.filial, f.cliente, f.rca, MAX(m.nome) nome, SUM(json_extract(f.dados, '$."Faturado líquido (R$)"')) fat
     FROM gerot_cliente_forn_mes f LEFT JOIN gerot_cliente_mes m ON m.mes = f.mes AND m.filial = f.filial AND m.cliente = f.cliente AND m.rca = f.rca
    WHERE f.mes = ? AND f.filial IN (${qs(E.filiais)}) AND f.forn_cod = ? GROUP BY f.filial, f.cliente HAVING fat > 0 ORDER BY fat DESC LIMIT 20`, mes, ...E.filiais, E.cod);
  if (!L.length) return `Sem cliente com compra da *${tit(E.nome)}* no mês.`;
  return [`🏪 *Top 20 clientes ${tit(E.nome)} no mês*`, '', ...L.map((x, i) => `${i + 1}. *${tit(x.nome || 'Cliente')}* (#${x.cliente}) · vend. ${x.rca} · ${R$(x.fat)}`), '', '_Peça "cliente <código>" para ver o histórico._', rod(E, await carga(db))].join('\n');
}

async function pararam(db, E, mes, filtroRca = null) {
  const L = await todos(db, `SELECT f.filial, f.cliente, f.rca, MAX(m.nome) nome,
       SUM(json_extract(f.dados, '$."Faturado líquido (R$)"')) fat, MAX(json_extract(f.dados, '$."Positivação M-1"')) m1, MAX(json_extract(f.dados, '$."Positivação 3M (média)"')) m3
     FROM gerot_cliente_forn_mes f LEFT JOIN gerot_cliente_mes m ON m.mes = f.mes AND m.filial = f.filial AND m.cliente = f.cliente AND m.rca = f.rca
    WHERE f.mes = ? AND f.filial IN (${qs(E.filiais)}) AND f.forn_cod = ?${filtroRca ? ' AND f.rca = ?' : ''}
    GROUP BY f.filial, f.cliente HAVING COALESCE(fat, 0) <= 0 AND (COALESCE(m1, 0) > 0 OR COALESCE(m3, 0) > 0)
    ORDER BY m1 DESC, m3 DESC LIMIT 40`, mes, ...E.filiais, E.cod, ...(filtroRca ? [String(filtroRca)] : []));
  if (!L.length) return `✅ Nenhum cliente que comprava ${tit(E.nome)} está sem compra neste mês${filtroRca ? ' (vendedor ' + filtroRca + ')' : ''}.`;
  const porV = new Map(); for (const x of L) { if (!porV.has(x.rca)) porV.set(x.rca, []); porV.get(x.rca).push(x); }
  return [`🔁 *Compravam ${tit(E.nome)} e ainda não compraram este mês* (${L.length}${L.length === 40 ? '+' : ''})`, '_comprou no mês passado ou na média dos 3 meses_', '',
    ...[...porV].flatMap(([rca, C]) => [`*Vendedor ${rca}* (${C.length})`, ...C.slice(0, 8).map((x) => `• ${tit(x.nome || 'Cliente')} (#${x.cliente})${Number(x.m1) > 0 ? ' · comprou mês passado' : ''}`)]),
    '', rod(E, await carga(db))].join('\n');
}

async function skus(db, E, mes, termo = null) {
  let L = await todos(db, `SELECT sku, produto, SUM(fat_liq) fat, SUM(fat_m1) m1, SUM(fat_3m) m3, SUM(pos) pos FROM gerot_jbp_sku WHERE mes = ? AND filial IN (${qs(E.filiais)}) AND forn_cod = ? GROUP BY sku ORDER BY fat DESC`, mes, ...E.filiais, E.cod);
  if (termo) L = L.filter((x) => sem(x.produto).includes(sem(termo)) || String(x.sku) === String(termo));
  if (!L.length) return termo ? `Não achei produto da *${tit(E.nome)}* com "${termo}".` : `Sem SKU da *${tit(E.nome)}* no GEROT.`;
  const cairam = L.filter((x) => Number(x.m1) > 0 && Number(x.fat) < Number(x.m1)).sort((a, b) => (Number(a.fat) - Number(a.m1)) - (Number(b.fat) - Number(b.m1))).slice(0, 8);
  const var1 = (x) => Number(x.m1) > 0 ? ` (${Number(x.fat) >= Number(x.m1) ? '▲' : '▼'} ${pct(Math.abs(Number(x.fat) - Number(x.m1)), x.m1)} vs mês passado)` : '';
  return [`📦 *Produtos ${tit(E.nome)}*${termo ? ' — "' + termo + '"' : ' — mais vendidos no mês'}`, '',
    ...L.slice(0, 15).map((x, i) => `${i + 1}. *${tit(x.produto)}* (${x.sku}) · ${R$(x.fat)} · ${N(x.pos)} cli.${var1(x)}`),
    ...(!termo && cairam.length ? ['', '📉 *Mais caíram vs mês passado:*', ...cairam.map((x) => `• ${tit(x.produto)}: ${R$(x.fat)} contra ${R$(x.m1)}`)] : []),
    '', rod(E, await carga(db))].join('\n');
}

async function hoje(db, E) {
  const dia = hojeSP();
  const [cl] = await todos(db, `SELECT SUM(venda) v, SUM(positivacao) p, MAX(lido_em) em FROM clube_fornecedor_dia WHERE dia = ? AND UPPER(filial) IN (${qs(E.filiais)}) AND UPPER(fornecedor) LIKE ?`, dia, ...E.filiais, `%${E.nome}%`);
  const V = await todos(db, `SELECT p.vendedor_id rca, SUM(i.valor) v, COUNT(DISTINCT p.codigo_cliente) cli FROM ceven_api_pedidos_itens i JOIN ceven_api_pedidos p ON p.filial = i.filial AND p.numero = i.numero
     WHERE i.dia = ? AND UPPER(i.filial) IN (${qs(E.filiais)}) AND UPPER(i.fornecedor) LIKE ? GROUP BY p.vendedor_id ORDER BY v DESC`, dia, ...E.filiais, `%${E.nome}%`);
  const nomes = new Map((await vendasPorVendedor(db, E, dia.slice(0, 7))).map((x) => [String(x.rca), tit(x.vendedor)]));
  const totP = V.reduce((t, x) => t + (Number(x.v) || 0), 0);
  const hBr = (s) => { const d = new Date(String(s).replace(' ', 'T') + (/Z|[+-]\d\d:?\d\d$/.test(String(s)) ? '' : 'Z')); return isNaN(d) ? '' : d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }); };
  if (!(cl && cl.v) && !V.length) return `📝 Hoje (${dia.slice(8)}/${dia.slice(5, 7)}) ainda não há pedido da *${tit(E.nome)}* lido.`;
  return [`📝 *${tit(E.nome)} hoje* (${dia.slice(8)}/${dia.slice(5, 7)})`,
    V.length ? `🛒 Pedidos do dia (CEVEN/Winthor): *${R$(totP)}* · ${V.length} vendedores` : null,
    cl && cl.v ? `📲 Clube da Venda (relatório de fornecedores): ${R$(cl.v)} · ${N(cl.p)} clientes${cl.em ? ' · lido às ' + hBr(cl.em) : ''}` : null,
    V.length ? '' : null, ...(V.length ? ['*Por vendedor:*', ...V.slice(0, 20).map((x) => `• *${x.rca} - ${nomes.get(String(x.rca)) || 'vendedor'}*: ${R$(x.v)} · ${N(x.cli)} cli.`)] : []),
    '', `_Clube da Venda + CEVEN · só ${tit(E.nome)}_`].filter((x) => x != null).join('\n');
}

async function fichaCliente(db, E, cod) {
  const L = await todos(db, `SELECT f.mes, f.filial, f.rca, MAX(m.nome) nome, SUM(json_extract(f.dados, '$."Faturado líquido (R$)"')) fat FROM gerot_cliente_forn_mes f LEFT JOIN gerot_cliente_mes m ON m.mes = f.mes AND m.filial = f.filial AND m.cliente = f.cliente AND m.rca = f.rca
    WHERE f.cliente = ? AND f.filial IN (${qs(E.filiais)}) AND f.forn_cod = ? GROUP BY f.mes ORDER BY f.mes DESC LIMIT 6`, String(cod), ...E.filiais, E.cod);
  if (!L.length) return `Não achei o cliente #${cod} com histórico da *${tit(E.nome)}* (${E.filiais.join(', ')}).`;
  return [`🏪 *${tit(L[0].nome || 'Cliente')}* (#${cod}) · vendedor ${L[0].rca}`, `*${tit(E.nome)} por mês:*`, ...L.map((x) => `• ${x.mes.slice(5)}/${x.mes.slice(2, 4)}: ${Number(x.fat) > 0 ? R$(x.fat) : 'sem compra'}`), '', rod(E, await carga(db))].join('\n');
}

// MOMENTOS DO DIA (28/11/2026, Vitorio: "visões igual vendedor bom dia, boa tarde, boa noite... consolidado, contexto e dicas").
// Lente de key account manager: (1) onde estou no mês, (2) o que mudou desde a última conversa, (3) onde agir hoje (maior gap, clientes que pararam, SKU em queda).
async function pedidosDiaPorVendedor(db, E, dia) {
  return todos(db, `SELECT p.vendedor_id rca, SUM(i.valor) v, COUNT(DISTINCT p.codigo_cliente) cli FROM ceven_api_pedidos_itens i JOIN ceven_api_pedidos p ON p.filial = i.filial AND p.numero = i.numero
     WHERE i.dia = ? AND UPPER(i.filial) IN (${qs(E.filiais)}) AND UPPER(i.fornecedor) LIKE ? GROUP BY p.vendedor_id ORDER BY v DESC`, dia, ...E.filiais, `%${E.nome}%`);
}
function diaUtilAnterior(iso) { const d = new Date(iso + 'T12:00:00Z'); do { d.setUTCDate(d.getUTCDate() - 1); } while ([0, 6].includes(d.getUTCDay())); return d.toISOString().slice(0, 10); }

async function dicas(db, E, mes, V) {
  const out = [];
  // equipe com maior gap em R$
  const m = new Map(); for (const x of V) { const o = m.get(x.cod_sup) || { cod: x.cod_sup, nome: x.supervisor, fat: 0, meta: 0 }; o.fat += (Number(x.fat) || 0) + (Number(x.cart) || 0); o.meta += Number(x.meta) || 0; m.set(x.cod_sup, o); }
  const gap = [...m.values()].filter((o) => o.meta > o.fat).sort((a, b) => (b.meta - b.fat) - (a.meta - a.fat))[0];
  if (gap) out.push(`🎯 Maior buraco: equipe *${gap.cod} - ${tit(gap.nome)}* faltam *${R$(gap.meta - gap.fat)}* (${pct(gap.fat, gap.meta)}). Peça "supervisor ${tit(String(gap.nome).split(' ')[0])}".`);
  // SKU que mais caiu em R$
  const S = await todos(db, `SELECT produto, SUM(fat_liq) fat, SUM(fat_m1) m1 FROM gerot_jbp_sku WHERE mes = ? AND filial IN (${qs(E.filiais)}) AND forn_cod = ? GROUP BY sku HAVING m1 > 0 ORDER BY (fat - m1) ASC LIMIT 1`, mes, ...E.filiais, E.cod);
  if (S[0] && Number(S[0].fat) < Number(S[0].m1)) out.push(`📉 Produto em queda: *${tit(S[0].produto)}* ${R$(S[0].fat)} contra ${R$(S[0].m1)} no mês passado.`);
  // clientes que pararam
  const [p] = await todos(db, `SELECT COUNT(*) n FROM (SELECT f.cliente, SUM(json_extract(f.dados, '$."Faturado líquido (R$)"')) fat, MAX(json_extract(f.dados, '$."Positivação M-1"')) m1 FROM gerot_cliente_forn_mes f
     WHERE f.mes = ? AND f.filial IN (${qs(E.filiais)}) AND f.forn_cod = ? GROUP BY f.filial, f.cliente HAVING COALESCE(fat, 0) <= 0 AND COALESCE(m1, 0) > 0)`, mes, ...E.filiais, E.cod);
  if (p && p.n) out.push(`🔁 *${N(p.n)}* clientes compraram ${tit(E.nome)} no mês passado e ainda não compraram este mês. Peça *6*.`);
  return out;
}

async function momento(db, E, c, qual) {
  const hoje = hojeSP(), mes = hoje.slice(0, 7), V = await vendasPorVendedor(db, E, mes);
  const s = (k) => V.reduce((t, x) => t + (Number(x[k]) || 0), 0), fat = s('fat'), cart = s('cart'), meta = s('meta');
  const du = diasUteis(hoje), falta = Math.max(0, meta - fat - cart), porDia = du.restantes > 0 ? falta / du.restantes : null;
  const nomes = new Map(V.map((x) => [String(x.rca), tit(x.vendedor)]));
  const nome1 = tit(String(c.nome || '').split(' ')[0]);
  const L = [];
  if (qual === 'dia') {
    const ont = diaUtilAnterior(hoje), P = await pedidosDiaPorVendedor(db, E, ont), tot = P.reduce((t, x) => t + (Number(x.v) || 0), 0);
    L.push(`☀️ *Bom dia, ${nome1}!* Seu resumo da *${tit(E.nome)}* (${E.filiais.join(', ')})`, '');
    L.push(P.length ? `📅 *Último dia útil (${ont.slice(8)}/${ont.slice(5, 7)})*: ${R$(tot)} em pedidos · ${P.length} vendedores · destaque *${P[0].rca} - ${nomes.get(String(P[0].rca)) || ''}* (${R$(P[0].v)})` : `📅 Último dia útil (${ont.slice(8)}/${ont.slice(5, 7)}): sem pedido lido da ${tit(E.nome)}.`);
  } else if (qual === 'tarde' || qual === 'noite') {
    const P = await pedidosDiaPorVendedor(db, E, hoje), tot = P.reduce((t, x) => t + (Number(x.v) || 0), 0);
    L.push(qual === 'tarde' ? `🌤️ *Boa tarde, ${nome1}!* Parcial da *${tit(E.nome)}* hoje` : `🌙 *Boa noite, ${nome1}!* Fechamento do dia da *${tit(E.nome)}*`, '');
    L.push(`🛒 Hoje: *${R$(tot)}* em pedidos · ${P.length} vendedores${porDia ? ` · o mês pede ${R$(porDia)}/dia → *${pct(tot, porDia)}* do necessário` : ''}`);
    if (P.length) L.push(`🏅 Puxaram: ${P.slice(0, 3).map((x) => `${x.rca} - ${nomes.get(String(x.rca)) || ''} (${R$(x.v)})`).join(' · ')}`);
    const sem = V.filter((x) => Number(x.meta) > 0 && !P.some((p) => String(p.rca) === String(x.rca))).sort((a, b) => Number(b.meta) - Number(a.meta)).slice(0, 5);
    if (sem.length) L.push(`⚠️ Com meta e sem pedido ${tit(E.nome)} hoje: ${sem.map((x) => `${x.rca} - ${tit(x.vendedor)}`).join(' · ')}`);
  }
  L.push('', `📊 *Mês*: ${R$(fat + cart)} de ${R$(meta)} → *${pct(fat + cart, meta)}* ${farol(fat + cart, meta)}${falta > 0 && porDia != null ? ` · faltam ${R$(falta)} (${R$(porDia)}/dia útil, ${du.restantes} restantes)` : ' · meta coberta ✅'}`);
  const D = await dicas(db, E, mes, V);
  if (D.length) L.push('', qual === 'noite' ? '*Para amanhã:*' : '*Onde agir:*', ...D);
  L.push('', rod(E, await carga(db)));
  return L.join('\n');
}

export async function respIndustria(B, c, texto) {
  const db = B.env && B.env.DB; if (!db) return null;
  const E = escopoIndustria(c);
  if (!E) return '⚙️ Seu acesso ao Jota está sendo configurado. Em breve você recebe os relatórios da sua indústria.';
  const mes = hojeSP().slice(0, 7);
  let t = sem(texto).trim();
  const num = t.match(/^\W*(\d{1,2})\W*$/);
  const chave = num ? (MENU[Number(num[1]) - 1] || [])[1] : null;
  // 28/11/2026 (gabarito I02): pergunta que cita OUTRA industria nao recebe os numeros da propria (enganaria) — avisa e mostra o menu
  try {
    const nomes = await (await import('../fornecedores_cache.js')).nomesFornecedores(db, hojeSP().slice(0, 4) + '-01');
    const outra = nomes.map((n) => sem(n).split(/[^A-Z0-9]+/).find((w) => w.length >= 5 && !/^(BRASIL|INDUSTRIA|COMERCIO|ALIMENTOS|DISTRIBUIDORA|PRODUTOS|LTDA)$/.test(w))).filter(Boolean)
      .find((w) => !sem(E.nome).includes(w) && new RegExp(`\\b${w}\\b`).test(t));
    if (outra) return `🔒 Aqui no seu Jota eu mostro só a *${tit(E.nome)}* (${E.filiais.join(', ')}). Não tenho como abrir *${tit(outra)}* para você.\n\n` + menu(E, c.nome);
  } catch (e) { /* sem a lista: segue */ }
  if (/^\W*BOM DIA\b/.test(t)) return momento(db, E, c, 'dia');
  if (/^\W*BOA TARDE\b/.test(t)) return momento(db, E, c, 'tarde');
  if (/^\W*BOA NOITE\b|FECHAMENTO DO DIA|COMO FECHOU (HOJE|O DIA)/.test(t)) return momento(db, E, c, 'noite');
  // 29/11/2026 (Paula: "Oi jota como está a meta de Ferrero?" recebeu o menu): saudacao na frente nao engole a pergunta
  t = t.replace(/^\W*(OI|OLA|OPA|E AI|EAI)\b\W*/, '').replace(/^JOTA\b\W*/, '').trim();
  if (!t || /^(MENU|AJUDA|0)\b/.test(t) && !chave) return menu(E, c.nome);
  // "venda e positivacao" / "meta e positivacao" = visao geral (ela traz faturado, meta e positivacao)
  // 30/11/2026 (Paula: "Perguntei apenas da meta de POSITIVACAO... quero meta VS realizado" e recebeu o faturamento): geral so com VENDA/FATURADO **e** positivacao
  if (!chave && /VENDA|FATUR/.test(t) && /POSITIV/.test(t) && !/VENDEDOR|SUPERVISOR|RANKING/.test(t)) return geral(db, E, mes);
  // assunto da conversa (30/11/2026, Paula: "Meta por supervisor" logo apos positivacao recebeu faturamento): sem o assunto na frase, vale o da ultima resposta
  let ctxPos = false; try { const u = await db.prepare("SELECT texto FROM bot_msgs WHERE celular = ? AND direcao = 'out' ORDER BY id DESC LIMIT 1").bind(c.celular || '').first(); ctxPos = !!(u && /Positiva[çc][ãa]o/.test(String(u.texto || '').split('\n')[0]) && !/FATUR|VENDA|R\$/.test(t)); } catch (e) {}
  if (/POSITIV/.test(t) || ctxPos) { if (/SUPERVISOR/.test(t)) return positivacaoSup(db, E, mes); if (!/VENDEDOR|RANKING/.test(t)) return positivacaoTotal(db, E, mes); }
  // pessoa / cliente / produto citados
  const mCli = t.match(/CLIENTE\W*#?\s*(\d{3,})|#(\d{3,})/); if (mCli) return fichaCliente(db, E, mCli[1] || mCli[2]);
  const V = await vendasPorVendedor(db, E, mes);
  const mVend = t.match(/VENDEDOR(A)?\W+(\d{1,5})\b/); if (mVend) { const r = await pararam(db, E, mes, mVend[2]); const x = V.find((v) => String(v.rca) === mVend[2]); return (x ? `🧑‍💼 *${x.rca} - ${tit(x.vendedor)}*: ${R$(Number(x.fat) + Number(x.cart))} de ${R$(x.meta)} (*${pct(Number(x.fat) + Number(x.cart), x.meta)}*) · pos. ${N(x.pos)}${x.meta_pos ? '/' + N(x.meta_pos) : ''}\n\n` : '') + r; }
  // 29/11/2026 (Paula: "Venda e positivação" caiu na equipe "VENDA EMPRESA (INTERNO)"): palavra generica do nome nao identifica supervisor,
  //   e "DA/DO" so vale como palavra solta antes do nome ("equipe do Ivayr"), nunca o fim de "venDA"
  const GENERICO = /^(VENDA|VENDAS|EMPRESA|INTERNO|INTERNA|FILIAL|EQUIPE|SILVA|SANTOS|SOUZA|OLIVEIRA|JUNIOR|FILHO)$/;
  const sup = [...new Map(V.map((x) => [x.cod_sup, { cod: x.cod_sup, nome: x.supervisor }])).values()].find((s) => s.nome && sem(s.nome).replace(/[^A-Z ]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !GENERICO.test(w))
    .some((w) => new RegExp(`\\b(SUPERVISOR|SUPERVISORA|EQUIPE|TIME|DA|DO)\\b\\W+(\\w+\\W+)?${w}\\b`).test(t) || new RegExp(`^\\W*${w}\\W*$`).test(t)));
  if (sup) return porVendedor(db, E, mes, sup);
  if (chave === 'geral' || /^(GERAL|COMO ESTA|COMO ESTAMOS|RESULTADO|META|FATURA)/.test(t) && !/SUPERVISOR|VENDEDOR|POSITIV|CLIENTE|SKU|PRODUTO|HOJE/.test(t)) return geral(db, E, mes);
  if (chave === 'sup' || /SUPERVISOR/.test(t)) return porSupervisor(db, E, mes);
  if (chave === 'pos' || /POSITIV/.test(t)) return positivacao(db, E, mes);
  if (chave === 'vend' || /VENDEDOR|RANKING/.test(t)) return porVendedor(db, E, mes);
  if (chave === 'parou' || /PAROU|PARARAM|SEM COMPRA|NAO COMPR|OPORTUNIDADE|INATIV/.test(t)) return pararam(db, E, mes);
  if (chave === 'cli' || /CLIENTE/.test(t)) return clientesTop(db, E, mes);
  if (chave === 'hoje' || /\bHOJE\b|\bHJ\b|DIGITAD/.test(t)) return hoje(db, E);
  if (chave === 'sku' || /SKU|PRODUTO|MAIS VENDID/.test(t)) return skus(db, E, mes);
  // nome de produto citado (ex.: "Nutella", "Kinder Bueno")
  const mP = t.replace(/\b(COMO|ESTA|ESTAO|QUANTO|VENDEU|VENDEMOS|DE|DO|DA|O|A|OS|AS|MES|NO|NA)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (mP.length >= 4) { const r = await skus(db, E, mes, mP); if (!/^Não achei/.test(r)) return r; }
  return menu(E, c.nome);
}
