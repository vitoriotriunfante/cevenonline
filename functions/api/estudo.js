// =========================================================================
// FICHA: functions/api/estudo.js   (Vitorio, 09/12/2026: "esse estudo tem que estar dentro do jota disponivel para analise e critica")
// Os estudos do MONITOR.IA dentro da Central JOTA (aba Estudos), com comentarios/criticas por secao.
// GET  ?lista=1                 -> estudos publicados (id, titulo, versao, em)
// GET  ?id=influencia_venda     -> markdown + comentarios
// POST {id, secao, texto, autor} -> grava comentario (critica, duvida, sugestao)
// O texto vem do repositorio (docs/*.md) e e gravado no D1 por: node scripts/estudo_publicar.mjs <id> <arquivo.md>
// Acesso: senha da Central (X-Equipe-Senha) ou chave admin.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const DDL = [
  'CREATE TABLE IF NOT EXISTS estudo_docs (id TEXT PRIMARY KEY, titulo TEXT, md TEXT, versao TEXT, em TEXT)',
  'CREATE TABLE IF NOT EXISTS estudo_comentarios (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, secao TEXT, texto TEXT NOT NULL, autor TEXT, status TEXT DEFAULT \'aberto\', resposta TEXT, em TEXT)',
];

const ddlOk = new WeakSet();
async function garantirDdl(db) {
  if (!db || ddlOk.has(db)) return;
  for (const d of DDL) await db.prepare(d).run();
  ddlOk.add(db);
}

async function autoriza(request, env) {
  if (await chaveAdminOk(env, request)) return true;
  const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js');
  return !(await exigeSenhaEquipe(request, env, H));
}

export async function onRequest({ request, env }) {
  if (!(await autoriza(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const db = env.DB;
  try {
    await garantirDdl(db);
    const u = new URL(request.url);
    if (request.method === 'POST') {
      let b = {}; try { b = await request.json(); } catch (e) {}
      const texto = String(b.texto || '').trim().slice(0, 4000);
      if (!b.id || !texto) return j({ erro: 'id e texto obrigatorios' }, 400);
      await db.prepare('INSERT INTO estudo_comentarios (id, secao, texto, autor, em) VALUES (?,?,?,?,?)').bind(String(b.id), String(b.secao || '').slice(0, 200), texto, String(b.autor || 'Diretoria').slice(0, 80), new Date().toISOString()).run();
      return j({ ok: true });
    }
    if (u.searchParams.get('lista')) {
      const { results } = await db.prepare('SELECT id, titulo, versao, em, (SELECT COUNT(*) FROM estudo_comentarios c WHERE c.id = d.id AND c.status = \'aberto\') abertos FROM estudo_docs d ORDER BY em DESC').all();
      return j({ estudos: results || [] });
    }
    const id = u.searchParams.get('id');
    if (!id) return j({ erro: 'use ?lista=1 ou ?id=' }, 400);
    const d = await db.prepare('SELECT id, titulo, md, versao, em FROM estudo_docs WHERE id = ?').bind(id).first();
    if (!d) return j({ erro: 'estudo nao encontrado' }, 404);
    const { results } = await db.prepare('SELECT n, secao, texto, autor, status, resposta, em FROM estudo_comentarios WHERE id = ? ORDER BY n').bind(id).all();
    return j({ ...d, comentarios: results || [] });
  } catch (e) { return j({ erro: 'estudo: ' + String((e && e.message) || e).slice(0, 250) }, 500); }
}
