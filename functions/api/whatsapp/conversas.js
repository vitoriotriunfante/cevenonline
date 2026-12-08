// =========================================================================
// FICHA DO ARQUIVO: functions/api/whatsapp/conversas.js   (GET /api/whatsapp/conversas?k=<BOT_WEBHOOK_KEY>)
// O QUE É: SÓ as configurações da instância do WhatsApp na Evolution (quantas mensagens/contatos/conversas ela guarda e as opções da instância).
// 25/10/2026: a primeira versão lia o histórico de mensagens para achar supervisores que escreveram "Nome COD". O histórico guardado na Evolution
// é o do celular antigo (conversas PESSOAIS, fev–jul/2026) e as mensagens novas não estão sendo guardadas. Por privacidade, a leitura de mensagens
// foi REMOVIDA: este endpoint não devolve nenhuma mensagem. Protegido pela chave do webhook do JOTA. Não envia nada.
// =========================================================================
import { chaveAdminOk } from '../../_lib/chave_admin_jota.js';

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  if (!((env.BOT_WEBHOOK_KEY && u.searchParams.get('k') === env.BOT_WEBHOOK_KEY) || (await chaveAdminOk(env, request)))) return new Response('nao autorizado', { status: 401 });
  if (!env.EVO_URL || !env.EVO_KEY) return new Response('EVO nao configurado', { status: 503 });
  const base = String(env.EVO_URL).replace(/\/$/, ''), inst = env.EVO_INSTANCE || 'ceven-noc';
  const g = (rota) => fetch(`${base}${rota}`, { headers: { apikey: env.EVO_KEY }, signal: AbortSignal.timeout(20000) }).then(async (r) => ({ status: r.status, j: await r.json().catch(() => null) }));
  // REINICIAR (08/12/2026, Jota "surdo" de novo as 09h25: conexao 'open' mas sem receber). So com a chave de admin; nao desloga (nao pede QR).
  if (u.searchParams.get('reiniciar') === '1' && (await chaveAdminOk(env, request))) {
    const r = await fetch(`${base}/instance/restart/${inst}`, { method: 'PUT', headers: { apikey: env.EVO_KEY }, signal: AbortSignal.timeout(30000) }).then(async (x) => ({ status: x.status, j: await x.json().catch(() => null) })).catch((e) => ({ status: 0, j: String(e) }));
    const c = await g(`/instance/connectionState/${inst}`);
    return new Response(JSON.stringify({ restart: r.status, resposta: r.j, estado: c.j }), { headers: { 'Content-Type': 'application/json' } });
  }
  if (u.searchParams.get('webhook') === '1') {   /* le a configuracao do webhook; com &base64=1 liga o envio do audio dentro do aviso (25/10/2026) */
    const w = await g(`/webhook/find/${inst}`);
    if (u.searchParams.get('base64') === '1' && w.j && w.j.url) {
      const corpo = { webhook: { enabled: true, url: w.j.url, events: w.j.events || ['MESSAGES_UPSERT'], byEvents: !!w.j.webhookByEvents, base64: true } };
      const r = await fetch(`${base}/webhook/set/${inst}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: env.EVO_KEY }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(20000) }).then(async (x) => ({ status: x.status, j: await x.json().catch(() => null) }));
      const w2 = await g(`/webhook/find/${inst}`);
      return new Response(JSON.stringify({ antes_base64: w.j.webhookBase64, set: r.status, depois_base64: w2.j && w2.j.webhookBase64, eventos: w2.j && w2.j.events }), { headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ enabled: w.j && w.j.enabled, base64: w.j && w.j.webhookBase64, eventos: w.j && w.j.events, url_do_jota: !!(w.j && /whatsapp\/bot/.test(w.j.url || '')), destino: w.j && w.j.url ? String(w.j.url).replace(/([?&](k|key|chave)=)[^&]+/gi, '$1***') : null, por_evento: w.j && w.j.webhookByEvents, atualizado: w.j && w.j.updatedAt }), { headers: { 'Content-Type': 'application/json' } });
  }
  const [st, ins] = await Promise.all([g(`/settings/find/${inst}`), g(`/instance/fetchInstances?instanceName=${inst}`)]);
  const i0 = Array.isArray(ins.j) ? ins.j[0] : ins.j;
  // 02/12/2026: diagnostico do 'conectado mas surdo' — motivo e hora da ultima desconexao, versao, atualizacao (so leitura; sem token nem numero)
  const diag = i0 ? Object.fromEntries(Object.entries(i0).filter(([k, v]) => /disconnect|updated|created|version|integration|status/i.test(k) && (typeof v !== 'object' || v === null))) : null;
  return new Response(JSON.stringify({ instancia: i0 ? { nome: i0.name, conexao: i0.connectionStatus, guardados: i0._count } : null, diag, opcoes: st.j }), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
