// =========================================================================
// API: GET/POST /api/monitoria
// Painel e motor do MONITOR.IA (regras declarativas, eventos e simulacao segura).
// =========================================================================
import { chaveEvoValida } from '../_lib/chave_evo.js';
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { atualizarRegra, listarRegras, simularOnda1 } from '../_lib/monitoria/motor.js';
import { detectarEventos } from '../_lib/monitoria/detector.js';
import { executarCicloSupervisores } from '../_lib/monitoria/supervisores.js';
import { executarAnalistaComercial } from '../_lib/monitoria/analista.js';
import { resumoRoiMonitoria } from '../_lib/monitoria/roi.js';

const J = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const resp = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: J });

export async function onRequestGet({ env }) {
  const db = env.DB;
  const [regras, envios, eventos, roi] = await Promise.all([
    listarRegras(db),
    db.prepare('SELECT id, regra_id, data, destino_real, papel, filial, rca, modo, bonequinho, status, acao_pos_alerta, enviado_em, texto_preview preview FROM monitoria_envios ORDER BY id DESC LIMIT 30').all().catch(() => ({ results: [] })),
    db.prepare('SELECT event_type, COUNT(*) total, SUM(CASE WHEN processed_at IS NULL THEN 1 ELSE 0 END) pendentes FROM domain_events GROUP BY event_type').all().catch(() => ({ results: [] })),
    resumoRoiMonitoria(db),
  ]);
  // 28/11/2026 (Vitorio: "pq só 9? onde estão todas as regras?"): o que SAI de verdade e o PILOTO (janelas), nao as regras antigas (simulacao)
  let piloto = null;
  try {
    const { JANELAS } = await import('../_lib/monitoria/piloto.js');
    const fl = async (k) => { const r = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(k).first().catch(() => null); return r ? r.valor : null; };
    const { results: est } = await db.prepare("SELECT substr(regra_id, 8) janela, status, COUNT(*) n, SUM(CASE WHEN acao_pos_alerta IS NOT NULL THEN 1 ELSE 0 END) acao FROM monitoria_envios WHERE regra_id LIKE 'PILOTO:%' AND data >= date('now', '-30 days') GROUP BY 1, 2").all();
    piloto = { janelas: JANELAS, publico: await fl('monitoria_publico'), rampa: await fl('monitoria_rampa'), liberada_ate: await fl('monitoria_liberada_ate'), envios_30d: est || [] };
  } catch (e) { piloto = { erro: String(e && e.message || e).slice(0, 120) }; }
  const cerebro_envio = ((await db.prepare("SELECT valor FROM config_flags WHERE chave = 'cerebro_envio'").first().catch(() => null)) || {}).valor || null;   // 09/12/2026: selo da tela
  return resp({ ok: true, regras, envios: envios.results || [], eventos: eventos.results || [], roi, piloto, cerebro_envio });
}

export async function onRequestPost({ request, env }) {
  try {
    const evoOk = await chaveEvoValida(request, env);
    const admOk = !evoOk && await chaveAdminOk(env, request);
    // 28/11/2026: dentro da Central do JOTA vale a mesma senha da Gestao de Equipe (X-Equipe-Senha) — sem pedir outra chave
    let senhaOk = false; if (!evoOk && !admOk && request.headers.get('X-Equipe-Senha')) { const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js'); senhaOk = !(await exigeSenhaEquipe(request, env, { 'Content-Type': 'application/json' })); }
    if (!evoOk && !admOk && !senhaOk) return resp({ erro: 'nao autorizado' }, 401);
    let body = {};
    try { body = await request.json(); } catch { return resp({ erro: 'json invalido' }, 400); }
    if (body.acao === 'config') return resp(await atualizarRegra(env.DB, body));
    if (body.acao === 'simular') {
      const origin = new URL(request.url).origin;
      return resp(await simularOnda1(origin, env, body));
    }
    if (body.acao === 'detectar') {
      const origin = new URL(request.url).origin;
      return resp(await detectarEventos(origin, env, body));
    }
    if (body.acao === 'ciclo_supervisores') {
      const origin = new URL(request.url).origin;
      return resp(await executarCicloSupervisores(origin, env, body));
    }
    if (body.acao === 'analista') {
      const origin = new URL(request.url).origin;
      return resp(await executarAnalistaComercial(origin, env, body));
    }
    return resp({ erro: 'acao invalida (use config, simular, detectar, ciclo_supervisores ou analista)' }, 400);
  } catch (e) {
    return resp({ ok: false, erro: String((e && e.message) || e) }, 500);
  }
}

