// =========================================================================
// FICHA: functions/_lib/acoes_especiais.js  (28/11/2026)
// AÇÕES ESPECIAIS DA CHAMPIONS (Vitorio: "Goleada Relâmpago... sábado e domingo não contam... a partir do dia 01 teremos uns incentivos todo dia").
// Cada ação fica na tabela acoes_especiais (o "JOTA FAZER" cria/ativa sem mexer em código):
//   regra_json = { tipo: 'sem_compra_mes', vend: { bloco: 10, pontos: 3 }, sup: { bloco: 20, pontos_tabela: 1 } }
// tipo 'sem_compra_mes': conta o cliente que COMPROU num dia ÚTIL do período e NÃO tinha nenhuma compra no mês antes do início
//   (Clube pedido, CEVEN Partner pedido, GEROT faturado e entrada de pedido). Cliente vai para o vendedor do 1º pedido no período.
// Vendedor: a cada 'bloco' clientes, 1 lance gol_acao (+pontos) no dia em que o bloco fechou, com a lista de clientes como prova.
// Supervisor: soma da equipe (Gestão de Equipe), +pontos_tabela na tabela a cada 'bloco' clientes (lido pelo gerador da Liga).
// Só lê fontes do D1 (+ /api/tv-mostra para a equipe). Nunca estima.
// =========================================================================
import { ehFeriado, ehFimDeSemana } from './feriados.js';

export async function tabelaAcoes(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS acoes_especiais (id TEXT PRIMARY KEY, nome TEXT NOT NULL, inicio TEXT NOT NULL, fim TEXT NOT NULL,
    regra_json TEXT NOT NULL, ativo INTEGER DEFAULT 1, criado_em TEXT DEFAULT CURRENT_TIMESTAMP, criado_por TEXT)`).run();
}

async function todos(db, sql, ...b) { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; }
const F3 = (f) => String(f || '').toUpperCase().replace(/1$/, '').slice(0, 3);

export function diasUteisPeriodo(inicio, fim, ate) {
  const out = []; const lim = fim < ate ? fim : ate;
  for (let d = new Date(inicio + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= lim; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10); if (!ehFimDeSemana(iso) && !ehFeriado(iso)) out.push(iso);
  }
  return out;
}

export async function calcAcao(env, origin, acao, hoje) {
  const db = env.DB, R = JSON.parse(acao.regra_json || '{}');
  if (R.tipo !== 'sem_compra_mes') return { erro: 'tipo de acao desconhecido: ' + R.tipo };
  const dias = diasUteisPeriodo(acao.inicio, acao.fim, hoje);
  if (!dias.length) return { acao: acao.id, dias, vendedores: [], supervisores: [], aviso: 'nenhum dia util do periodo ainda' };
  const mes = acao.inicio.slice(0, 7), mes01 = mes + '-01', ini = acao.inicio;
  // 1) quem JA comprou no mes antes do inicio (qualquer fonte)
  const ja = new Set(), k = (f, c) => F3(f) + '|' + String(c || '').replace(/^0+/, '');
  for (const r of await todos(db, "SELECT filial f, cliente c FROM clube_pedido WHERE dia >= ? AND dia < ? AND COALESCE(operacao,'VENDA') = 'VENDA' AND COALESCE(excluido,'') NOT LIKE 'S%'", mes01, ini)) ja.add(k(r.f, r.c));
  for (const r of await todos(db, 'SELECT filial f, codigo_cliente c FROM ceven_api_pedidos WHERE dia >= ? AND dia < ?', mes01, ini)) ja.add(k(r.f, r.c));
  for (const r of await todos(db, `SELECT filial f, cliente c FROM gerot_pedido WHERE mes = ? AND data < ? AND COALESCE(json_extract(dados, '$."Faturado líquido (R$)"'), 0) > 0`, mes, ini)) ja.add(k(r.f, r.c));
  const cnpjCod = new Map(); for (const r of await todos(db, 'SELECT filial f, cliente c, cnpj FROM gerot_cliente_mes WHERE mes = ? AND cnpj IS NOT NULL', mes)) cnpjCod.set(F3(r.f) + '|' + String(r.cnpj).replace(/\D/g, ''), r.c);
  for (const r of await todos(db, 'SELECT filial f, cnpj FROM gerot_pedido_entrada WHERE entrada >= ? AND entrada < ?', mes01, ini)) { const c = cnpjCod.get(F3(r.f) + '|' + String(r.cnpj || '').replace(/\D/g, '')); if (c) ja.add(k(r.f, c)); }
  // 2) compras nos dias uteis do periodo (Clube + Partner), 1o pedido de cada cliente
  const prim = new Map();   // filial|cliente -> { rca, dia }
  for (const dia of dias) {
    const P = [
      ...(await todos(db, "SELECT filial f, rca, cliente c FROM clube_pedido WHERE dia = ? AND COALESCE(operacao,'VENDA') = 'VENDA' AND COALESCE(excluido,'') NOT LIKE 'S%' AND total > 0", dia)),
      ...(await todos(db, "SELECT filial f, vendedor_id rca, codigo_cliente c FROM ceven_api_pedidos WHERE dia = ? AND COALESCE(valor_digitado, 0) > 0 AND COALESCE(UPPER(status),'') NOT LIKE '%CANCEL%'", dia)),
    ];
    for (const p of P) { const kk = k(p.f, p.c); if (!p.rca || !p.c || ja.has(kk) || prim.has(kk)) continue; prim.set(kk, { f: F3(p.f), rca: String(p.rca), c: String(p.c), dia }); }
  }
  // 3) equipe (Gestao de Equipe): nome, supervisor; quem nao participa da Liga fica fora
  const eq = new Map();
  const mo = await (await fetch(`${origin}/api/tv-mostra`, { signal: AbortSignal.timeout(20000) })).json();
  for (const [fil, lista] of Object.entries(mo.filiais || {})) for (const v of lista || []) { if (!v || v.rca == null || (v.participa && v.participa.lances === false)) continue; eq.set(F3(fil) + '|' + v.rca, { nome: v.nome, sup: v.supervisor || '' }); }
  // 4) vendedor: blocos na ordem dos dias
  const porV = new Map();
  for (const x of [...prim.values()].sort((a, b) => a.dia.localeCompare(b.dia))) { const kv = x.f + '|' + x.rca; if (!eq.has(kv)) continue; if (!porV.has(kv)) porV.set(kv, []); porV.get(kv).push(x); }
  const vb = Number(R.vend && R.vend.bloco) || 10, vp = Number(R.vend && R.vend.pontos) || 3;
  const vendedores = [...porV].map(([kv, C]) => {
    const e = eq.get(kv), blocos = [];
    for (let n = vb; n <= C.length; n += vb) blocos.push({ bloco: n / vb, dia: C[n - 1].dia, clientes: C.slice(n - vb, n).map((x) => x.c) });
    return { filial: kv.slice(0, 3), rca: kv.slice(4), nome: e.nome, supervisor: e.sup, clientes: C.length, por_dia: Object.fromEntries(dias.map((d) => [d, C.filter((x) => x.dia === d).length])), blocos, pontos: blocos.length * vp };
  }).sort((a, b) => b.clientes - a.clientes);
  // 5) supervisor: soma da equipe
  const sb = Number(R.sup && R.sup.bloco) || 20, sp = Number(R.sup && R.sup.pontos_tabela) || 1, ps = new Map();
  for (const v of vendedores) { if (!v.supervisor) continue; const ks = v.filial + '|' + v.supervisor; ps.set(ks, (ps.get(ks) || 0) + v.clientes); }
  const supervisores = [...ps].map(([ks, n]) => ({ filial: ks.slice(0, 3), supervisor: ks.slice(4), clientes: n, pontos_tabela: Math.floor(n / sb) * sp })).sort((a, b) => b.clientes - a.clientes);
  return { acao: acao.id, nome: acao.nome, dias, regra: R, total_clientes: vendedores.reduce((t, v) => t + v.clientes, 0), vendedores, supervisores };
}

// lances do vendedor (gol_acao), um por bloco, no dia em que o bloco fechou
export function lancesDaAcao(acao, calc) {
  const R = JSON.parse(acao.regra_json || '{}'), vb = Number(R.vend && R.vend.bloco) || 10;
  const L = [];
  for (const v of calc.vendedores) for (const b of v.blocos) L.push({
    dia: b.dia, filial: v.filial, rca: v.rca, vendedor: v.nome, supervisor: v.supervisor, nivel: 'gol',
    chave: `gol_acao|${acao.id}|${v.rca}|${b.bloco}`,
    obs: `Ação Especial ${acao.nome}: ${b.bloco * vb} clientes sem compra no mês até ${b.dia.slice(8)}/${b.dia.slice(5, 7)} (bloco ${b.bloco}) | clientes: ${b.clientes.map((c) => '#' + c).join(', ')} | FONTE: Clube da Venda + CEVEN + GEROT`,
    hora_sp: '19:00:00',
  });
  return L;
}
