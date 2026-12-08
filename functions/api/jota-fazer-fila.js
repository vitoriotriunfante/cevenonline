// =========================================================================
// FICHA DO ARQUIVO: functions/api/jota-fazer-fila.js
// O QUE E: ponte entre o "JOTA FAZER" (WhatsApp do Vitorio) e o AGENTE de IA que roda no GitHub Actions
//   (.github/workflows/jota-agente.yml). Vitorio, 08/12/2026: "preciso conversar diretamente com a IA... pilotar o JOTA mesmo sem estar num computador".
//   GET  ?pegar=1 (x-chave MONITORIA_CRON_KEY, chamado pelo worker-cron a cada 5 min): marca as tarefas abertas do JOTA FAZER como 'com_agente'
//        e devolve os ids, para o worker disparar um agente por tarefa. Cada tarefa sai uma vez so.
//   GET  ?id=N (x-chave ou X-Evo-Key): o texto da tarefa + as ultimas conversas do Vitorio (contexto para o agente).
//   POST {id, status, resposta} (x-chave ou X-Evo-Key, chamado pelo agente ao terminar): grava a resposta e manda no WhatsApp do Vitorio.
// TRAVAS: so tarefas de origem 'JOTA FAZER'; no maximo 3 por rodada; o agente nunca publica o site sozinho (so com "publica" do Vitorio).
// =========================================================================
import { chaveEvoValida } from '../_lib/chave_evo.js';
import { enviar } from '../_lib/jota/base.js';

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const ok = async (request, env) => (env.MONITORIA_CRON_KEY && request.headers.get('x-chave') === env.MONITORIA_CRON_KEY) || (await chaveEvoValida(request, env));

async function admins(db) {
  const r = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'jota_admins'").first().catch(() => null);
  return String((r && r.valor) || '554187525605').split(',').map((x) => x.replace(/\D/g, '')).filter(Boolean);
}

export async function onRequestGet({ request, env }) {
  if (!(await ok(request, env))) return J({ erro: 'nao autorizado' }, 401);
  const db = env.DB, u = new URL(request.url);
  if (u.searchParams.get('pegar') === '1') {
    const { results } = await db.prepare("UPDATE jota_dev_tarefas SET status = 'com_agente' WHERE id IN (SELECT id FROM jota_dev_tarefas WHERE status = 'aberta' AND origem = 'JOTA FAZER' ORDER BY id LIMIT 3) RETURNING id").all();
    return J({ ids: (results || []).map((x) => x.id) });
  }
  const id = Number(u.searchParams.get('id'));
  if (!id) return J({ erro: 'id obrigatorio' }, 400);
  const t = await db.prepare('SELECT id, criado_em, origem, texto, status, resposta FROM jota_dev_tarefas WHERE id = ?').bind(id).first();
  if (!t) return J({ erro: 'tarefa nao existe' }, 404);
  const adm = await admins(db);
  const { results: conversa } = await db.prepare(`SELECT quando, direcao, substr(texto, 1, 600) texto FROM bot_msgs WHERE substr(celular, -8) IN (${adm.map(() => '?').join(',')}) AND quando >= datetime('now', '-2 days') ORDER BY id DESC LIMIT 30`).bind(...adm.map((x) => x.slice(-8))).all();
  return J({ tarefa: t, conversa: (conversa || []).reverse() });
}

export async function onRequestPost({ request, env }) {
  if (!(await ok(request, env))) return J({ erro: 'nao autorizado' }, 401);
  const db = env.DB, b = await request.json().catch(() => null);
  if (!b || !b.resposta) return J({ erro: 'resposta obrigatoria' }, 400);
  const status = ['feita', 'aberta', 'em_andamento', 'precisa_vitorio'].includes(b.status) ? b.status : 'feita';
  const resposta = String(b.resposta).slice(0, 3500);
  // relatorio do analista do MONITOR.IA (sem tarefa): vira uma linha propria na fila, ja feita
  if (!Number(b.id)) { const r = await db.prepare("INSERT INTO jota_dev_tarefas (origem, texto, categoria, status) VALUES (?, 'relatorio diario do agente', 'monitoria', 'aberta') RETURNING id").bind(String(b.origem || 'MONITOR.IA').slice(0, 30)).first(); b.id = r.id; }
  await db.prepare("UPDATE jota_dev_tarefas SET status = ?, resposta = ?, feito_em = CASE WHEN ? = 'feita' THEN datetime('now') ELSE feito_em END WHERE id = ?").bind(status, resposta, status, Number(b.id)).run();
  const envios = [];
  for (const n of await admins(db)) envios.push(await enviar(env, n, `🤖 *JOTA FAZER T${b.id}* — ${status === 'feita' ? 'feito' : status === 'precisa_vitorio' ? 'preciso de você' : 'em andamento'}\n\n${resposta}`, { alertaOperacional: true }).catch((e) => ({ ok: false, erro: String(e) })));
  return J({ ok: true, envios: envios.map((e) => !!(e && e.ok)) });
}
