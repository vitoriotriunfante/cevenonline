// =========================================================================
// API: /api/acao-especial  (28/11/2026) — Ações Especiais da Champions (functions/_lib/acoes_especiais.js)
// GET ?bonus=1            (público)  bônus de tabela dos supervisores por ação (lido pelo gerador da Liga) — só números, sem cliente
// GET ?id=X               (chave)    cálculo completo da ação, com a prova (clientes por vendedor/bloco)
// GET ?rodar=1            (chave)    ações ativas no período: calcula, grava os lances do vendedor (INSERT OR IGNORE) e refecha dias já fechados
// POST {id, nome, inicio, fim, regra, ativo} (chave)  cria/atualiza uma ação (usado pelo "JOTA FAZER")
// Chave: x-chave / ?chave= (admin do JOTA) ou MONITORIA_CRON_KEY.
// =========================================================================
import { ligaPausada } from '../_lib/liga_pausa.js';
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { tabelaAcoes, calcAcao, lancesDaAcao } from '../_lib/acoes_especiais.js';
import R from '../../public/regras.js';

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
async function autorizado(request, env) {
  const k = request.headers.get('x-chave') || new URL(request.url).searchParams.get('chave') || '';
  return (env.MONITORIA_CRON_KEY && k === env.MONITORIA_CRON_KEY) || (await chaveAdminOk(env, request));
}
async function resultados(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS acoes_resultado (id TEXT PRIMARY KEY, calc_json TEXT, em TEXT)').run();
}

export async function onRequestGet({ request, env }) {
  const db = env.DB, u = new URL(request.url), hoje = R.relogioSP().dia;
  await tabelaAcoes(db); await resultados(db);
  if (u.searchParams.get('bonus') === '1') {
    const { results } = await db.prepare('SELECT a.id, a.nome, a.inicio, a.fim, r.calc_json, r.em FROM acoes_especiais a JOIN acoes_resultado r ON r.id = a.id').all();
    const sup = {}, acoes = [];
    for (const x of results || []) {
      let c = null; try { c = JSON.parse(x.calc_json); } catch { c = null; } if (!c) continue;
      acoes.push({ id: x.id, nome: x.nome, inicio: x.inicio, fim: x.fim, calculado_em: x.em });
      for (const s of c.supervisores || []) if (s.pontos_tabela) { const kk = s.filial + '|' + s.supervisor; sup[kk] = (sup[kk] || 0) + s.pontos_tabela; }
    }
    return J({ acoes, supervisores: sup });
  }
  if (!(await autorizado(request, env))) return J({ erro: 'nao autorizado' }, 401);
  if (u.searchParams.get('id')) {
    const a = await db.prepare('SELECT * FROM acoes_especiais WHERE id = ?').bind(u.searchParams.get('id')).first();
    if (!a) return J({ erro: 'acao nao encontrada' }, 404);
    return J(await calcAcao(env, u.origin, a, hoje));
  }
  if (u.searchParams.get('rodar') === '1') {
    if (await ligaPausada(env)) return J({ hoje, status: 'LIGA_PAUSADA' });
    const { results: A } = await db.prepare("SELECT * FROM acoes_especiais WHERE ativo = 1 AND inicio <= ? AND date(fim, '+3 days') >= ?").bind(hoje, hoje).all();
    const out = [];
    for (const a of A || []) {
      try {
        const c = await calcAcao(env, u.origin, a, hoje);
        if (c.erro) { out.push({ id: a.id, erro: c.erro }); continue; }
        await db.prepare('INSERT INTO acoes_resultado (id, calc_json, em) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET calc_json = excluded.calc_json, em = excluded.em').bind(a.id, JSON.stringify(c), new Date().toISOString()).run();
        const L = lancesDaAcao(a, c), iso = new Date().toISOString();
        let novos = 0; const diasNovos = new Set();
        for (let i = 0; i < L.length; i += 60) {
          const rs = await db.batch(L.slice(i, i + 60).map((l) => db.prepare('INSERT OR IGNORE INTO tv_lances (dia, filial, chave, nivel, rca, vendedor, supervisor, obs, hora_sp, visto_em) VALUES (?,?,?,?,?,?,?,?,?,?)')
            .bind(l.dia, l.filial, l.chave, l.nivel, l.rca, l.vendedor, l.supervisor, l.obs.slice(0, 1900), l.hora_sp, iso)));
          rs.forEach((r, j) => { if (r.meta && r.meta.changes === 1) { novos++; diasNovos.add(L[i + j].dia); } });
        }
        // dia ja fechado que recebeu lance novo: refecha (com copia), pelo mesmo caminho da Liga
        const refeitos = [];
        for (const d of [...diasNovos].filter((d) => d < hoje)) {
          const r = await fetch(`${u.origin}/api/liga-clube?dia=${d}&refecha=1`, { headers: { 'x-chave': request.headers.get('x-chave') || u.searchParams.get('chave') || '' }, signal: AbortSignal.timeout(120000) }).then((x) => x.json()).catch(() => null);
          refeitos.push({ dia: d, status: r && r.fechamento ? r.fechamento.status : 'falhou' });
        }
        out.push({ id: a.id, clientes: c.total_clientes, vendedores_com_bloco: c.vendedores.filter((v) => v.blocos.length).length, lances: L.length, novos, refeitos, supervisores_com_ponto: c.supervisores.filter((s) => s.pontos_tabela).length });
      } catch (e) { out.push({ id: a.id, erro: String(e && e.message || e).slice(0, 200) }); }
    }
    return J({ hoje, acoes: out });
  }
  const { results } = await db.prepare('SELECT id, nome, inicio, fim, ativo, regra_json FROM acoes_especiais ORDER BY inicio DESC').all();
  return J({ acoes: results || [] });
}

export async function onRequestPost({ request, env }) {
  if (!(await autorizado(request, env))) return J({ erro: 'nao autorizado' }, 401);
  const db = env.DB; await tabelaAcoes(db);
  let b; try { b = await request.json(); } catch { return J({ erro: 'json invalido' }, 400); }
  if (!/^[a-z0-9_]{3,40}$/.test(String(b.id || '')) || !b.nome || !/^\d{4}-\d{2}-\d{2}$/.test(b.inicio || '') || !/^\d{4}-\d{2}-\d{2}$/.test(b.fim || '') || !b.regra) return J({ erro: 'id, nome, inicio, fim e regra obrigatorios' }, 400);
  await db.prepare('INSERT INTO acoes_especiais (id, nome, inicio, fim, regra_json, ativo, criado_por) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, inicio = excluded.inicio, fim = excluded.fim, regra_json = excluded.regra_json, ativo = excluded.ativo')
    .bind(b.id, String(b.nome), b.inicio, b.fim, JSON.stringify(b.regra), b.ativo === false ? 0 : 1, String(b.criado_por || 'admin')).run();
  return J({ ok: true, id: b.id });
}
