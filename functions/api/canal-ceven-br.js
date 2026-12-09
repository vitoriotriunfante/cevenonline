// =========================================================================
// FICHA: functions/api/canal-ceven-br.js   (09/12/2026, Vitorio: "OK... resolve!!!!")
// O CEVEN recusa (503) a consulta do canal /api/filiais/X1/representante/N vinda das Functions, que rodam nos EUA (colo ATL);
// de dentro do Brasil responde 200. Por isso o canal e lido pela maquina da Oracle em Sao Paulo (a mesma do WhatsApp),
// por um agendamento (infra/canal-ceven-br/canal.sh, cron a cada 3 h), e devolvido aqui:
//   GET  ?pendentes=1           -> [{filial, rca}] com canal velho (> 20 h) ou sem conferencia de "existe" (ate 600)
//   POST {itens:[{filial, rca, status, corpo}]} -> grava canal_ceven igual ao atualizaCanais (corpo vazio = codigo sem representante)
// A sincronizacao da Gestao (sincronizaGestao) continua no cron-arvore e passa a usar o canal fresco.
// Acesso: header x-bot-key = BOT_WEBHOOK_KEY (o mesmo segredo que a maquina ja usa no webhook) ou chave admin.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });

export async function onRequest({ request, env }) {
  const k = request.headers.get('x-bot-key') || '';
  if (!((env.BOT_WEBHOOK_KEY && k === env.BOT_WEBHOOK_KEY) || (await chaveAdminOk(env, request).catch(() => false)))) return j({ erro: 'nao autorizado' }, 401);
  const db = env.DB;
  if (request.method === 'GET') {
    const { results } = await db.prepare("SELECT a.filial AS filial, a.rca AS rca FROM arvore_supervisores a LEFT JOIN canal_ceven c ON c.filial = a.filial AND c.rca = a.rca WHERE c.em IS NULL OR c.existe IS NULL OR c.em < ? ORDER BY COALESCE(c.em, 0) LIMIT 600")
      .bind(Date.now() - 20 * 3600e3).all();
    return j({ pendentes: (results || []).filter((r) => /^[A-Z]{3}$/.test(r.filial) && /^\d+$/.test(String(r.rca))) });
  }
  let b = {}; try { b = await request.json(); } catch (e) {}
  const itens = Array.isArray(b.itens) ? b.itens.slice(0, 600) : [];
  const diag = { recebidos: itens.length, gravados: 0, status: {}, em: new Date().toISOString(), origem: 'oracle-sp' };
  const st = [];
  for (const it of itens) {
    const s = Number(it.status) || 0; diag.status[s] = (diag.status[s] || 0) + 1;
    if (s !== 200 || !/^[A-Z]{3}$/.test(String(it.filial)) || !/^\d+$/.test(String(it.rca))) continue;
    let canal = '', existe = 0;
    try { const x = JSON.parse(String(it.corpo || '')); if (x && (x.id != null || x.nome || x.name || x.area_atuacao)) existe = 1; canal = String((x && x.area_atuacao) || '').toUpperCase(); } catch (e) { /* corpo vazio = codigo sem representante */ }
    st.push(db.prepare('INSERT OR REPLACE INTO canal_ceven (filial, rca, canal, em, existe) VALUES (?, ?, ?, ?, ?)').bind(it.filial, String(it.rca), canal, Date.now(), existe));
  }
  for (let i = 0; i < st.length; i += 50) { await db.batch(st.slice(i, i + 50)); diag.gravados += Math.min(50, st.length - i); }
  await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('canal_ceven_ultima', ?)").bind(JSON.stringify(diag)).run().catch(() => {});
  return j({ ok: true, ...diag });
}
