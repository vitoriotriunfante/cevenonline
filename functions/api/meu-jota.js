// =========================================================================
// FICHA DO ARQUIVO: functions/api/meu-jota.js   (GET /api/meu-jota, header x-senha)
// O QUE E: "MEU JOTA" (Vitorio, 29/11/2026: "um painel so com minhas conversas e uma senha diferente da diretoria... link discreto pois minha
//   analista tambem ve"). So as conversas do Vitorio com o Jota (numeros em jota_admins; padrao 554187525605) + a fila JOTA FAZER.
// SENHA: so o hash fica no D1 (config_flags meu_jota_hash = sha256('meujota|' + senha)). Nunca no codigo. 5 erros seguidos = bloqueio de 15 min por IP.
// =========================================================================
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const todos = async (db, sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (e) { return []; } };
async function sha(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

export async function onRequestGet({ request, env }) {
  const db = env.DB, ip = request.headers.get('cf-connecting-ip') || '?', senha = request.headers.get('x-senha') || '';
  await db.prepare('CREATE TABLE IF NOT EXISTS meu_jota_erros (ip TEXT PRIMARY KEY, n INTEGER, ate TEXT)').run().catch(() => {});
  const bl = await db.prepare('SELECT n, ate FROM meu_jota_erros WHERE ip = ?').bind(ip).first().catch(() => null);
  if (bl && bl.ate && bl.ate > new Date().toISOString()) return J({ erro: 'bloqueado por 15 min' }, 429);
  const alvo = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'meu_jota_hash'").first().catch(() => null);
  // 11/12/2026 (login unico da Central): sessao pessoal do proprio Vitorio dispensa a senha do Meu Jota (a Milena, mesmo master, nao entra)
  let doVitorio = false; try { const { usuarioDaSessao } = await import('../_lib/central_auth.js'); const u = await usuarioDaSessao(request, env); doVitorio = !!(u && String(u.celular || '').slice(-8) === '87525605'); } catch (e) {}
  if (!doVitorio && (!alvo || !senha || (await sha('meujota|' + senha)) !== alvo.valor)) {
    if (senha === 'sessao' || !senha) return J({ erro: 'entre com a sua senha' }, 401); // tentativa automatica da Central nao conta como erro
    const n = ((bl && bl.n) || 0) + 1;
    await db.prepare('INSERT OR REPLACE INTO meu_jota_erros (ip, n, ate) VALUES (?, ?, ?)').bind(ip, n >= 5 ? 0 : n, n >= 5 ? new Date(Date.now() + 15 * 60e3).toISOString() : null).run().catch(() => {});
    return J({ erro: 'senha invalida' }, 401);
  }
  await db.prepare('DELETE FROM meu_jota_erros WHERE ip = ?').bind(ip).run().catch(() => {});
  const adm = String(((await db.prepare("SELECT valor FROM config_flags WHERE chave = 'jota_admins'").first().catch(() => null)) || {}).valor || '554187525605').split(',').map((x) => x.replace(/\D/g, '').slice(-8)).filter(Boolean);
  const dias = Math.min(30, Math.max(1, Number(new URL(request.url).searchParams.get('dias')) || 7));
  const msgs = await todos(db, `SELECT quando, direcao, tipo, texto FROM bot_msgs WHERE substr(celular, -8) IN (${adm.map(() => '?').join(',')}) AND quando >= datetime('now', ?) ORDER BY id DESC LIMIT 400`, ...adm, `-${dias} days`);
  const tarefas = await todos(db, 'SELECT id, criado_em, origem, texto, status, resposta, feito_em FROM jota_dev_tarefas ORDER BY id DESC LIMIT 40');
  return J({ dias, msgs: msgs.reverse(), tarefas });
}
