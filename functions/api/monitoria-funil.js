// =========================================================================
// FICHA DO ARQUIVO: functions/api/monitoria-funil.js   (GET ?chave= [&dias=30])
// O QUE E: o FUNIL de cada alerta do MONITOR.IA (Vitorio, 01/12/2026: "saber o que ja foi enviado, qual problema, quantos receberam, quantos resolveram,
//   qual teve mais exito, em qual horario"). Por regra e por hora: gerado -> enviado -> barrado (cota/prioridade) -> supervisor respondeu (2h) ->
//   ACAO NO DADO (vendedor do alerta com check-in ou pedido nas 24h seguintes, pela fato_visita) e a conversao do vendedor no dia do alerta x dia seguinte.
//   "Resolvido" aqui e pelo dado, nunca pelo "ok". Sem grupo de controle ainda: e descritivo, nao prova causa (camada 2 liga o controle).
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });

export async function onRequestGet({ request, env }) {
  // chave admin ou, dentro da Central, a senha da Gestao de Equipe (X-Equipe-Senha), como o /api/monitoria
  let ok = await chaveAdminOk(env, request);
  if (!ok && request.headers.get('X-Equipe-Senha')) { const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js'); ok = !(await exigeSenhaEquipe(request, env, H)); }
  if (!ok) return j({ erro: 'nao autorizado' }, 401);
  const u = new URL(request.url), dias = Math.min(60, Math.max(1, Number(u.searchParams.get('dias')) || 30));
  const db = env.DB, de = new Date(Date.now() - (dias + 0) * 864e5 - 3 * 3600e3).toISOString().slice(0, 10);
  try {
    // 1) envios por regra x status x hora (hora de Brasilia do envio)
    const { results: E } = await db.prepare(`SELECT regra_id regra, status, CAST(strftime('%H', datetime(enviado_em, '-3 hours')) AS INTEGER) hora, COUNT(*) n, COUNT(DISTINCT celular) pessoas
      FROM monitoria_envios WHERE data >= ? GROUP BY 1, 2, 3`).bind(de).all();
    // 2) resposta do supervisor em ate 2h (qualquer mensagem dele depois do envio)
    const { results: RS } = await db.prepare(`SELECT e.regra_id regra, COUNT(DISTINCT e.id) resp FROM monitoria_envios e
      JOIN bot_msgs m ON substr(m.celular, -8) = substr(e.celular, -8) AND m.direcao = 'in' AND m.quando > datetime(e.enviado_em) AND m.quando <= datetime(e.enviado_em, '+2 hours')
      WHERE e.data >= ? AND e.status = 'ENVIADO' GROUP BY 1`).bind(de).all();
    // 3) acao no dado: vendedor citado (rca) com check-in ou pedido no dia seguinte; conversao do vendedor no dia do alerta e no dia seguinte
    const { results: AC } = await db.prepare(`WITH al AS (SELECT DISTINCT 'EVENTO:' || tipo regra, dia data, filial, CAST(rca AS TEXT) rca FROM monitoria_eventos WHERE dia >= ? AND rca IS NOT NULL AND rca <> ''),
      d0 AS (SELECT dia, filial, rca, SUM(visitou) v, SUM(CASE WHEN visitou = 1 AND converteu = 1 THEN 1 ELSE 0 END) c, SUM(converteu) p FROM fato_visita WHERE dia >= ? GROUP BY 1, 2, 3)
      SELECT al.regra, COUNT(*) alertas_vend, SUM(CASE WHEN COALESCE(d1.v, 0) + COALESCE(d1.p, 0) > 0 THEN 1 ELSE 0 END) acao_24h,
        SUM(COALESCE(x.v, 0)) vis_d0, SUM(COALESCE(x.c, 0)) conv_d0, SUM(COALESCE(d1.v, 0)) vis_d1, SUM(COALESCE(d1.c, 0)) conv_d1
      FROM al LEFT JOIN d0 x ON x.dia = al.data AND x.filial = al.filial AND x.rca = al.rca
      LEFT JOIN d0 d1 ON d1.dia = date(al.data, '+1 day') AND d1.filial = al.filial AND d1.rca = al.rca GROUP BY 1`).bind(de, de).all();
    // 4) eventos (monitoria_eventos) por tipo
    const { results: EV } = await db.prepare(`SELECT tipo, COUNT(*) n, COUNT(DISTINCT sup_nome) sups, SUM(CASE WHEN resolvido_em IS NOT NULL THEN 1 ELSE 0 END) resolvidos, SUM(CASE WHEN tratativa IS NOT NULL THEN 1 ELSE 0 END) tratativa FROM monitoria_eventos WHERE dia >= ? GROUP BY 1`).bind(de).all();
    // 5) linha de base: conversao das visitas por dia (fato_visita)
    const { results: BA } = await db.prepare(`SELECT dia, SUM(visitou) vis, SUM(CASE WHEN visitou = 1 AND converteu = 1 THEN 1 ELSE 0 END) conv, SUM(justificou) jus, SUM(just_sem_visita) jsv FROM fato_visita WHERE dia >= ? GROUP BY 1 ORDER BY 1`).bind(de).all();
    const por = new Map();
    for (const x of E || []) { const o = por.get(x.regra) || { regra: x.regra, gerados: 0, enviados: 0, barrados: 0, sombra: 0, horas: {} }; o.gerados += x.n; if (x.status === 'ENVIADO') { o.enviados += x.n; o.horas[x.hora] = (o.horas[x.hora] || 0) + x.n; } else if (/BLOQUEADO|ADIADO/.test(x.status)) o.barrados += x.n; else if (x.status === 'SOMBRA') o.sombra += x.n; por.set(x.regra, o); }
    for (const x of RS || []) { const o = por.get(x.regra); if (o) o.responderam_2h = x.resp; }
    for (const x of AC || []) { const o = por.get(x.regra) || (por.set(x.regra, { regra: x.regra, gerados: x.alertas_vend, enviados: null, barrados: null, sombra: 0, horas: {} }), por.get(x.regra)); if (o) Object.assign(o, { alertas_com_vendedor: x.alertas_vend, acao_24h: x.acao_24h, conv_dia_alerta: x.vis_d0 ? Math.round(x.conv_d0 / x.vis_d0 * 1000) / 10 : null, conv_dia_seguinte: x.vis_d1 ? Math.round(x.conv_d1 / x.vis_d1 * 1000) / 10 : null }); }
    return j({ de, dias, regras: [...por.values()].filter((r) => r.enviados > 0 || r.alertas_com_vendedor > 0).sort((a, b) => (b.enviados || b.gerados) - (a.enviados || a.gerados)), eventos: EV || [], base: (BA || []).map((x) => ({ ...x, conv_pct: x.vis ? Math.round(x.conv / x.vis * 1000) / 10 : null })), aviso: 'Descritivo: sem grupo de controle ainda, nao prova que o alerta causou a venda.' });
  } catch (e) { return j({ erro: String(e.message || e).slice(0, 200) }, 500); }
}
