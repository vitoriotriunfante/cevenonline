// =========================================================================
// FICHA DO ARQUIVO: functions/api/jota-seco.js   (POST /api/jota-seco?chave=...)
// O QUE É: pergunta SECA ao JOTA de producao — mesma resposta que a pessoa receberia (respostaPronta, com o perfil dela), SEM ENVIAR NADA e sem gravar
//   historico. Para a auditoria por papel e a bateria do plano (docs/PLANO_EXECUCAO_JOTA.md, blocos 4 e 8). Vitorio, 17/11/2026: "faca uma ultra mega
//   auditoria em tudo... vendedor / supervisor / gerente / diretor".
// ENTRADA: { contato: { nome, papel, filial, rca, grupo, celular }, perguntas: ["...", ...] } (ate 6 por chamada)
// SAIDA: [{ pergunta, resposta, ms }]. Chave: jota_admin_token (?chave=). Nao envia WhatsApp, nao grava bot_msgs.
// =========================================================================
import { respostaPronta } from '../_lib/jota/entende.js';
import { criaBase } from '../_lib/jota/fontes.js';
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { chaveEvoValida } from '../_lib/chave_evo.js';

export async function onRequestPost({ request, env }) {
  if (!(await chaveAdminOk(env, request)) && !(await chaveEvoValida(request, env))) return new Response(JSON.stringify({ erro: 'nao autorizado' }), { status: 401 });
  const b = await request.json().catch(() => ({}));
  // 28/11/2026: teste do MODO COMANDO (o mesmo codigo do WhatsApp) — { comando_admin: { celular, textos: [...] } }; so com a chave admin
  if (b && b.comando_admin && (await chaveAdminOk(env, request))) {
    const CA = await import('../_lib/jota/comando_admin.js'), cel = String(b.comando_admin.celular || ''), res = [];
    for (const t of (b.comando_admin.textos || []).slice(0, 6)) res.push({ texto: t, admin: await CA.ehAdmin(env.DB, cel), comando: await CA.ehComando(env.DB, cel, t), resposta: (await CA.ehAdmin(env.DB, cel)) && (await CA.ehComando(env.DB, cel, t)) ? await CA.respComandoAdmin(env, new URL(request.url).origin, cel, t) : null });
    return new Response(JSON.stringify({ respostas: res }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }
  const c = b && b.contato; if (!c || !c.papel) return new Response(JSON.stringify({ erro: 'contato com papel obrigatorio' }), { status: 400 });
  const out = [];
  const feitas = [];   // conversa: true = cada pergunta leva as anteriores (a mais recente primeiro), como no WhatsApp
  let ultOut = null;
  for (const q of (Array.isArray(b.perguntas) ? b.perguntas : []).slice(0, 6)) {
    const B = criaBase(new URL(request.url).origin, env), t0 = Date.now(); B.seco = true;   /* 21/11/2026: auditoria nao grava sugestao/contestacao (a bateria real repetia as contestacoes antigas como novas) */
    if (b.conversa && ultOut != null) B.ultOut = ultOut;
    let r = null; try { if (b.so_ia) { const { respondeIA } = await import('../_lib/jota/entende.js'); r = await respondeIA(env, B, { ...c }, String(q), []); } else r = await respostaPronta(B, { ...c }, String(q), b.conversa ? feitas.slice().reverse() : []); if (r == null && b.com_ia) { const { respondeIA } = await import('../_lib/jota/entende.js'); r = await respondeIA(env, B, { ...c }, String(q), []); } feitas.push(String(q)); if (typeof r === 'string') { const { acabamento } = await import('../_lib/jota/acabamento.js'); r = await acabamento(B, env, r); } } catch (e) { r = 'ERRO: ' + String(e && e.message || e).slice(0, 200); }
    if (b.conversa && r != null) ultOut = String(r);
    out.push({ pergunta: q, resposta: r == null ? null : String(r), ms: Date.now() - t0 });
  }
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
