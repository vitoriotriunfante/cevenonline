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
    // 5) linha de base: conversao das visitas por dia (fato_visita) + frescor da fotografia
    const { results: BA } = await db.prepare(`SELECT dia, SUM(visitou) vis, SUM(CASE WHEN visitou = 1 AND converteu = 1 THEN 1 ELSE 0 END) conv, SUM(justificou) jus, SUM(just_sem_visita) jsv FROM fato_visita WHERE dia >= ? GROUP BY 1 ORDER BY 1`).bind(de).all();
    const fatoAtualizado = await db.prepare('SELECT MAX(dia) dia, MAX(gravado_em) gravado_em FROM fato_visita').first().catch(() => null);
    // 6) placar ao vivo Tratamento x Controle (experimento dez26)
    const { results: EXF } = await db.prepare(`SELECT e.braco, CASE WHEN f.dia >= '2026-12-02' THEN 'pos' ELSE 'pre' END fase,
      COUNT(DISTINCT f.dia) dias, COUNT(DISTINCT f.filial||'|'||f.sup_nome) sups,
      SUM(f.visitou) vis, SUM(CASE WHEN f.visitou = 1 AND f.converteu = 1 THEN 1 ELSE 0 END) conv
      FROM monitoria_experimento e
      JOIN fato_visita f ON f.filial = e.filial AND UPPER(TRIM(f.sup_nome)) = UPPER(TRIM(e.sup_nome))
      WHERE e.periodo = 'dez26' AND f.dia >= '2026-11-26'
      GROUP BY 1, 2`).all().catch(() => ({ results: [] }));
    const fmtExp = (fase, braco) => {
      const x = (EXF || []).find((r) => r.fase === fase && r.braco === braco);
      if (!x) return null;
      return { dias: Number(x.dias) || 0, sups: Number(x.sups) || 0, vis: Number(x.vis) || 0, conv: Number(x.conv) || 0, conv_pct: x.vis ? Math.round(x.conv / x.vis * 1000) / 10 : null };
    };
    const expPreT = fmtExp('pre', 'T'), expPreC = fmtExp('pre', 'C'), expPosT = fmtExp('pos', 'T'), expPosC = fmtExp('pos', 'C');
    const didPp = expPreT?.conv_pct != null && expPreC?.conv_pct != null && expPosT?.conv_pct != null && expPosC?.conv_pct != null
      ? Math.round(((expPosT.conv_pct - expPreT.conv_pct) - (expPosC.conv_pct - expPreC.conv_pct)) * 10) / 10 : null;
    const experimento = { periodo: 'dez26', inicio: '2026-12-02', pre: { T: expPreT, C: expPreC }, pos: { T: expPosT, C: expPosC }, did_pp: didPp };
    const por = new Map();
    for (const x of E || []) { const o = por.get(x.regra) || { regra: x.regra, gerados: 0, enviados: 0, barrados: 0, sombra: 0, controle: 0, so_registro: 0, horas: {} }; o.gerados += x.n; if (x.status === 'ENVIADO') { o.enviados += x.n; o.horas[x.hora] = (o.horas[x.hora] || 0) + x.n; } else if (/BLOQUEADO|ADIADO/.test(x.status)) o.barrados += x.n; else if (x.status === 'SOMBRA') o.sombra += x.n; else if (x.status === 'CONTROLE') o.controle += x.n; else if (x.status === 'SO_REGISTRO') o.so_registro += x.n; por.set(x.regra, o); }
    for (const x of RS || []) { const o = por.get(x.regra); if (o) o.responderam_2h = x.resp; }
    for (const x of AC || []) { const o = por.get(x.regra) || (por.set(x.regra, { regra: x.regra, gerados: x.alertas_vend, enviados: null, barrados: null, sombra: 0, controle: 0, so_registro: 0, horas: {} }), por.get(x.regra)); if (o) Object.assign(o, { alertas_com_vendedor: x.alertas_vend, acao_24h: x.acao_24h, conv_dia_alerta: x.vis_d0 ? Math.round(x.conv_d0 / x.vis_d0 * 1000) / 10 : null, conv_dia_seguinte: x.vis_d1 ? Math.round(x.conv_d1 / x.vis_d1 * 1000) / 10 : null }); }
    // 01/12/2026 (Vitorio: 'que insight eu tiro disso?'): as CONCLUSOES vem antes da tabela, escritas a partir dos numeros
    const R = [...por.values()], baseOk = (BA || []).filter((x) => x.vis > 500), ult = baseOk.slice(-5);
    const convAtual = ult.length ? Math.round(ult.reduce((a1, x) => a1 + x.conv, 0) / ult.reduce((a1, x) => a1 + x.vis, 0) * 1000) / 10 : null;
    const env = R.reduce((a1, x) => a1 + (x.enviados || 0), 0), barr = R.reduce((a1, x) => a1 + (x.barrados || 0), 0), resp = R.reduce((a1, x) => a1 + (x.responderam_2h || 0), 0);
    const comDelta = R.filter((x) => x.conv_dia_alerta != null && x.conv_dia_seguinte != null && (x.alertas_com_vendedor || 0) >= 20).map((x) => ({ ...x, delta: Math.round((x.conv_dia_seguinte - x.conv_dia_alerta) * 10) / 10 })).sort((a1, b1) => b1.delta - a1.delta);
    const nm = (r0) => String(r0).replace('PILOTO:', '').replace('EVENTO:', '').replace(/_/g, ' ');
    const pc = (v) => String(v).replace('.', ',');
    const { results: EXB } = await db.prepare("SELECT braco, COUNT(*) n FROM monitoria_experimento WHERE periodo = 'dez26' GROUP BY 1").all().catch(() => ({ results: [] }));
    const conclusoes = [];
    if (convAtual != null) conclusoes.push({ tipo: 'meta', txt: 'Conversão das visitas nos últimos 5 dias úteis: ' + pc(convAtual) + '% (meta 50%). Faltam ' + pc(Math.round((50 - convAtual) * 10) / 10) + ' pontos.' });
    for (const x of comDelta.filter((y) => y.delta > 0)) conclusoes.push({ tipo: 'funciona', txt: 'O alerta "' + nm(x.regra) + '" é o único com sinal positivo: o vendedor citado passa de ' + pc(x.conv_dia_alerta) + '% para ' + pc(x.conv_dia_seguinte) + '% de conversão no dia seguinte (+' + pc(x.delta) + ' p.p., ' + x.alertas_com_vendedor + ' casos). Candidato a ser o 1º testado contra o grupo de controle.' });
    const neg = comDelta.filter((y) => y.delta <= 0); if (neg.length) conclusoes.push({ tipo: 'nao_funciona', txt: 'Sem efeito ou piora: ' + neg.map((y) => '"' + nm(y.regra) + '" (' + (y.delta > 0 ? '+' : '') + pc(y.delta) + ' p.p.)').join(', ') + '. Justificativas viraram só registro (relatório do gerente).' });
    if (env) conclusoes.push({ tipo: 'cota', txt: 'Dos ' + (env + barr) + ' alertas do piloto, ' + barr + ' (' + Math.round(barr / (env + barr) * 100) + '%) não saíram pela cota do WhatsApp ou prioridade. A cota vai para os de maior prioridade, em rodízio (quem recebeu ontem fica para depois), com reserva para o resumo gerencial.' });
    if (env) conclusoes.push({ tipo: 'resposta', txt: 'Supervisor respondeu em até 2h em ' + Math.round(resp / env * 100) + '% dos alertas, quase sempre "ok". Resposta não prova ação: o que vale é a ação no dado (check-in ou pedido do vendedor citado).' });
    const expTxt = expPosT && expPosC
      ? `Placar T × C (${expPosT.dias}d desde 02/12): Tratamento ${pc(expPosT.conv_pct)}% vs Controle ${pc(expPosC.conv_pct)}%${didPp != null ? ` (efeito líquido DiD: ${didPp >= 0 ? '+' : ''}${pc(didPp)} p.p.)` : ''}.`
      : 'Daqui a ~10 dias úteis o efeito real do alerta aparece como diferença de conversão entre os dois grupos.';
    conclusoes.push({ tipo: 'experimento', txt: (EXB && EXB.length ? 'Grupo de controle sorteado (só varejo): ' + EXB.map((x) => (x.braco === 'T' ? 'recebem ' : 'controle ') + x.n).join(' · ') + '. ' : '') + expTxt });
    const kpis = { conv_atual: convAtual, meta: 50, enviados: env, barrados: barr, resp_pct: env ? Math.round(resp / env * 100) : null, melhor: comDelta[0] ? { regra: nm(comDelta[0].regra), delta: comDelta[0].delta } : null };
    return j({ de, dias, kpis, fato_atualizado: fatoAtualizado, experimento, conclusoes, regras: [...por.values()].filter((r) => r.enviados > 0 || r.alertas_com_vendedor > 0 || r.controle > 0 || r.so_registro > 0).sort((a, b) => (b.enviados || b.gerados) - (a.enviados || a.gerados)), eventos: EV || [], base: (BA || []).map((x) => ({ ...x, conv_pct: x.vis ? Math.round(x.conv / x.vis * 1000) / 10 : null })), aviso: 'Descritivo até completar ~10 dias úteis do experimento T × C.' });
  } catch (e) { return j({ erro: String(e.message || e).slice(0, 200) }, 500); }
}
