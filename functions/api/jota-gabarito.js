// =========================================================================
// FICHA DO ARQUIVO: functions/api/jota-gabarito.js
// O QUE É: guarda e mostra o GABARITO DO JOTA que roda de madrugada (.github/workflows/jota-gabarito-noite.yml, 30/11/2026).
//   O relatorio tem nomes e valores: fica no D1 (privado), nunca no log do GitHub (publico).
// POST (X-Evo-Key ou ?chave=): { hoje, passou, casos, aprovados, geral, por_papel, falhas } -> grava em jota_gabarito.
// GET  (?chave=): ultimos 20 (resumo) e as falhas do mais recente; &id=N abre um.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { chaveEvoValida } from '../_lib/chave_evo.js';
const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const tabela = (db) => db.prepare('CREATE TABLE IF NOT EXISTS jota_gabarito (id INTEGER PRIMARY KEY AUTOINCREMENT, quando TEXT DEFAULT CURRENT_TIMESTAMP, hoje TEXT, passou INTEGER, casos INTEGER, aprovados INTEGER, geral TEXT, por_papel TEXT, falhas TEXT)').run();

export async function onRequestPost({ request, env }) {
  if (!(await chaveAdminOk(env, request)) && !(await chaveEvoValida(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const b = await request.json().catch(() => null); if (!b || !b.geral) return j({ erro: 'geral obrigatorio' }, 400);
  await tabela(env.DB);
  await env.DB.prepare('INSERT INTO jota_gabarito (hoje, passou, casos, aprovados, geral, por_papel, falhas) VALUES (?,?,?,?,?,?,?)')
    .bind(String(b.hoje || '').slice(0, 10), b.passou ? 1 : 0, Number(b.casos) || 0, Number(b.aprovados) || 0, JSON.stringify(b.geral), JSON.stringify(b.por_papel || {}), JSON.stringify((b.falhas || []).slice(0, 200)).slice(0, 900000)).run();
  return j({ ok: true });
}

export async function onRequestGet({ request, env }) {
  if (!(await chaveAdminOk(env, request))) return j({ erro: 'nao autorizado' }, 401);
  await tabela(env.DB);
  const id = Number(new URL(request.url).searchParams.get('id')) || null;
  const { results } = await env.DB.prepare('SELECT id, quando, hoje, passou, casos, aprovados, geral, por_papel FROM jota_gabarito ORDER BY id DESC LIMIT 20').all();
  const um = await env.DB.prepare(id ? 'SELECT * FROM jota_gabarito WHERE id = ?' : 'SELECT * FROM jota_gabarito ORDER BY id DESC LIMIT 1').bind(...(id ? [id] : [])).first();
  return j({ ultimos: results || [], atual: um || null });
}
