// =========================================================================
// API: GET /api/monitoria-piloto   (functions/_lib/monitoria/piloto.js)   — 21/11/2026
// O agendador (worker-cron, de 15 em 15 min) chama UMA filial por vez: ?filial=TCV  -> roda a janela da hora local, se houver.
// Conferencia (sem enviar): ?filial=TCV&janela=meio&sombra=1&ver=1&forcar=1  ·  Lista do dia: ?hoje=1
// Chave: x-chave / ?chave= (admin do JOTA) ou X-Evo-Key. Envio real so com config_flags monitoria_liberada_ate no futuro.
// =========================================================================
import { chaveEvoValida } from '../_lib/chave_evo.js';
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { executarPiloto, horaBRT } from '../_lib/monitoria/piloto.js';
import { executarEventos, resumoDoDia } from '../_lib/monitoria/eventos.js';

const J = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const resp = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: J });

export async function onRequestGet({ request, env, waitUntil }) {
  const kc = request.headers.get('x-chave') || '';
  const ok = (env.MONITORIA_CRON_KEY && kc && kc === env.MONITORIA_CRON_KEY) || (await chaveAdminOk(env, request)) || (await chaveEvoValida(request, env));
  if (!ok) return resp({ erro: 'nao autorizado' }, 401);
  const u = new URL(request.url), p = (k) => u.searchParams.get(k);
  if (p('hoje') === '1') {
    const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
    const { results } = await env.DB.prepare("SELECT regra_id, celular, destino_real, filial, modo, status, bonequinho motor, enviado_em, acao_pos_alerta, texto_preview FROM monitoria_envios WHERE data = ? AND regra_id LIKE 'PILOTO:%' ORDER BY filial, enviado_em").bind(dia).all();
    return resp({ dia, total: (results || []).length, envios: results || [] });
  }
  // 08/12/2026: CEREBRO do MONITOR.IA (so monitora, nao envia) — a cada ciclo do agendador (15 min) le a filial e grava cerebro_dia, em segundo plano
  if (p('filial') && waitUntil && p('hoje') !== '1') {
    try {
      const hb0 = horaBRT();
      if (hb0 >= '07:00' && hb0 <= '20:30') waitUntil(import('../_lib/monitoria/cerebro.js').then((m) => m.rodaCerebro(env, { filial: p('filial') })).then(async (r) => { const E = await import('../_lib/monitoria/cerebro_envio.js'); return E.enviaCerebro(env, r); }).catch(() => null));
      if (String(p('filial')).toUpperCase() === 'ABC' && hb0 >= '08:00' && hb0 < '09:00') waitUntil(import('./estudo-vendedores.js').then((m) => m.escalarPlanosVencidos(env)).catch(() => null));
    } catch (e) { /* nunca derruba o piloto */ }
  }
  try {
    // 29/11/2026: resumo do dia aos gerentes e ao Vitorio (?resumo=1 forca; no agendador sai 18h30 BRT na chamada da ABC, a primeira do laco)
    if (p('resumo') === '1') return resp(await resumoDoDia(env, { forcar: p('forcar') === '1', sombra: p('sombra') === '1', ver: p('ver') === '1', dia: p('dia') }));
    // 29/11/2026: MONITOR.IA por EVENTO (sem check-in com nivel, justificativa de 0 min, devolucao nao pediu) — roda em todo ciclo
    let eventos = null; try { eventos = await executarEventos(u.origin, env, { filial: p('filial'), forcar: p('forcar') === '1', sombra: p('sombra') === '1', dia: p('dia'), hl: p('hl') }); } catch (e) { eventos = { erro: String(e && e.message || e).slice(0, 200) }; }
    let resumo = null; const hb = horaBRT(); if (String(p('filial') || '').toUpperCase() === 'ABC' && hb >= '18:30' && hb < '18:45') { try { resumo = await resumoDoDia(env, {}); } catch (e) { resumo = { erro: String(e && e.message || e).slice(0, 200) }; } }
    if (p('so_eventos') === '1') return resp({ eventos, resumo });
    const r = await executarPiloto(u.origin, env, { filial: p('filial'), janela: p('janela') || null, sombra: p('sombra') === '1', teste: p('teste') === '1', ver: p('ver') === '1', forcar: p('forcar') === '1' });
    return resp({ ...r, eventos, resumo });
  } catch (e) { return resp({ erro: String(e && e.message || e).slice(0, 300) }, 500); }
}
