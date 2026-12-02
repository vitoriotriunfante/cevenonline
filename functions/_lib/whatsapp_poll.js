// =========================================================================
// FICHA: functions/_lib/whatsapp_poll.js   (02/12/2026: Jota "surdo" de novo - 01/12 13h25-16h30 e 02/12 desde 10h48 BRT)
// O QUE E: PLANO B do webhook. O Evolution segue conectado e recebendo (contador de mensagens sobe), mas para de chamar /api/whatsapp/bot.
//   A cada rodada (tier hot, 5 min) busca as mensagens RECENTES no Evolution (/chat/findMessages) e, para cada mensagem de CONTATO CADASTRADO,
//   direta (nao grupo), de ate 30 min, que ainda NAO esta em bot_msgs (msg_id), entrega ao proprio bot como se fosse o webhook.
//   So le o que o webhook ja entregaria (mensagens recentes de contatos do Jota); nada de historico, nada de grupo, nada de quem nao e contato.
// =========================================================================
export async function pollWhatsApp(env, origin, waitUntil, { ensaio = false, janelaMin = 30, max = 8 } = {}) {
  if (!env.EVO_URL || !env.EVO_KEY || !env.BOT_WEBHOOK_KEY) return { pulado: 'sem configuracao' };
  const base = String(env.EVO_URL).replace(/\/$/, ''), inst = env.EVO_INSTANCE || 'ceven-noc', db = env.DB;
  const r = await fetch(`${base}/chat/findMessages/${inst}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: env.EVO_KEY }, body: JSON.stringify({ where: {}, page: Number(env.__pollPage || 1), offset: 250 }), signal: AbortSignal.timeout(25000) });
  if (!r.ok) return { erro: 'findMessages HTTP ' + r.status };
  const j = await r.json().catch(() => null);
  const recs = (j && (j.messages && (j.messages.records || j.messages)) || j && j.records || (Array.isArray(j) ? j : [])) || [];
  const agoraS = Date.now() / 1000, lim = agoraS - janelaMin * 60;
  const cand = (Array.isArray(recs) ? recs : []).filter((m) => m && m.key && !m.key.fromMe && /@s\.whatsapp\.net$/.test(String(m.key.remoteJid || '')) && Number(m.messageTimestamp || 0) >= lim);
  const out = { lidas: Array.isArray(recs) ? recs.length : 0, recentes_diretas: cand.length, ja_tinha: 0, nao_contato: 0, entregues: 0 };
  if (ensaio && Array.isArray(recs) && recs.length) { const ts = recs.map((m) => Number(m && m.messageTimestamp || 0)); out.diag = { ts_min: Math.min(...ts), ts_max: Math.max(...ts), agora: Math.round(agoraS), diretas: recs.filter((m) => /@s\.whatsapp\.net$/.test(String(m && m.key && m.key.remoteJid || ''))).length, fromMe: recs.filter((m) => m && m.key && m.key.fromMe).length, chaves: Object.keys(j || {}).join(','), pages: j && j.messages && j.messages.pages, dominios: [...new Set(recs.map((m) => String(m && m.key && m.key.remoteJid || '').split('@')[1]))].join(','), chaves_key: Object.keys((recs.find((m) => m && m.key && !m.key.fromMe) || {}).key || {}).join(',') }; }
  let n = 0;
  for (const m of cand.sort((a, b) => Number(a.messageTimestamp) - Number(b.messageTimestamp))) {
    if (n >= max) break;
    const cel = String(m.key.remoteJid).split('@')[0], id = String(m.key.id || '');
    const ja = id ? await db.prepare('SELECT 1 FROM bot_msgs WHERE msg_id = ? LIMIT 1').bind(id).first().catch(() => null) : null;
    if (ja) { out.ja_tinha++; continue; }
    const ct = await db.prepare('SELECT 1 FROM bot_contatos WHERE substr(celular, -8) = substr(?, -8) AND ativo = 1 LIMIT 1').bind(cel).first().catch(() => null);
    if (!ct) { out.nao_contato++; continue; }
    n++; out.entregues++;
    if (ensaio) continue;
    const corpo = { event: 'messages.upsert', data: { key: m.key, pushName: m.pushName || '', message: m.message || {}, messageType: m.messageType, messageTimestamp: m.messageTimestamp } };
    const p = fetch(`${origin}/api/whatsapp/bot?k=${encodeURIComponent(env.BOT_WEBHOOK_KEY)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).catch(() => null);
    if (waitUntil) waitUntil(p); else await p;
  }
  try { await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('wa_poll_ultima', ?)").bind(JSON.stringify({ em: new Date().toISOString(), ensaio, ...out })).run(); } catch (e) {}
  return out;
}
