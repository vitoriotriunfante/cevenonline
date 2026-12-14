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
  if (!ok) { const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js'); ok = !(await exigeSenhaEquipe(request, env, H)); }
  if (!ok) return j({ erro: 'nao autorizado' }, 401);
  const u = new URL(request.url), dias = Math.min(60, Math.max(1, Number(u.searchParams.get('dias')) || 30));
  const db = env.DB, de = new Date(Date.now() - (dias + 0) * 864e5 - 3 * 3600e3).toISOString().slice(0, 10);
  const ckKey = 'cache_monitoria_funil_' + dias;
  if (!u.searchParams.get('recalcula')) {
    try {
      const c = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(ckKey).first();
      if (c && c.valor) {
        const o = JSON.parse(c.valor);
        if (o && o.gerado_ms && (Date.now() - o.gerado_ms) < 15 * 60 * 1000) return j({ ...o, cache: true });
      }
    } catch (e) {}
  }
  try {
    // 1) envios por regra x status x hora (hora de Brasilia do envio)
    const { results: E } = await db.prepare(`SELECT regra_id regra, status, CAST(strftime('%H', datetime(enviado_em, '-3 hours')) AS INTEGER) hora, COUNT(*) n, COUNT(DISTINCT celular) pessoas
      FROM monitoria_envios WHERE data >= ? GROUP BY 1, 2, 3`).bind(de).all();
    // 2) resposta do supervisor em ate 2h (casado em memoria por ultimos 8 digitos, evitando full-scan JOIN com substr)
    let RS = [];
    try {
      const { results: envRows } = await db.prepare(`SELECT id, regra_id, celular, enviado_em FROM monitoria_envios WHERE data >= ? AND status = 'ENVIADO' AND celular IS NOT NULL AND enviado_em IS NOT NULL`).bind(de).all();
      const { results: msgRows } = await db.prepare(`SELECT celular, quando FROM bot_msgs WHERE direcao = 'in' AND quando >= ? AND celular IS NOT NULL`).bind(de + ' 00:00:00').all();
      const msgPorFim = new Map();
      for (const m of msgRows || []) {
        const fim = String(m.celular).replace(/\D/g, '').slice(-8); if (fim.length < 8) continue;
        const ts = Date.parse(String(m.quando).includes('T') ? m.quando : String(m.quando).replace(' ', 'T') + 'Z');
        if (!Number.isFinite(ts)) continue;
        if (!msgPorFim.has(fim)) msgPorFim.set(fim, []);
        msgPorFim.get(fim).push(ts);
      }
      const respCont = new Map();
      for (const e of envRows || []) {
        const fim = String(e.celular).replace(/\D/g, '').slice(-8); if (fim.length < 8) continue;
        const tEnv = Date.parse(String(e.enviado_em).includes('T') ? e.enviado_em : String(e.enviado_em).replace(' ', 'T') + 'Z');
        if (!Number.isFinite(tEnv)) continue;
        const lista = msgPorFim.get(fim) || [];
        if (lista.some((tm) => tm > tEnv && tm <= tEnv + 2 * 3600e3)) respCont.set(e.regra_id, (respCont.get(e.regra_id) || 0) + 1);
      }
      RS = [...respCont.entries()].map(([regra, resp]) => ({ regra, resp }));
    } catch (e) { RS = []; }
    // 3) acao no dado: inclui EVENTO:* e CEREBRO:* (vendedor citado com check-in ou pedido nas 24h seguintes, pela fato_visita)
    const { results: AC } = await db.prepare(`WITH al AS (
        SELECT DISTINCT 'EVENTO:' || tipo regra, dia data, filial, CAST(rca AS TEXT) rca FROM monitoria_eventos WHERE dia >= ? AND rca IS NOT NULL AND rca <> ''
        UNION ALL
        SELECT DISTINCT regra_id regra, data, filial, CAST(rca AS TEXT) rca FROM monitoria_envios WHERE data >= ? AND regra_id LIKE 'CEREBRO:%' AND status = 'ENVIADO' AND rca IS NOT NULL AND rca <> ''
      ),
      d0 AS (SELECT dia, filial, rca, SUM(visitou) v, SUM(CASE WHEN visitou = 1 AND converteu = 1 THEN 1 ELSE 0 END) c, SUM(converteu) p FROM fato_visita WHERE dia >= ? GROUP BY 1, 2, 3)
      SELECT al.regra, COUNT(*) alertas_vend, SUM(CASE WHEN COALESCE(d1.v, 0) + COALESCE(d1.p, 0) > 0 THEN 1 ELSE 0 END) acao_24h,
        SUM(COALESCE(x.v, 0)) vis_d0, SUM(COALESCE(x.c, 0)) conv_d0, SUM(COALESCE(d1.v, 0)) vis_d1, SUM(COALESCE(d1.c, 0)) conv_d1
      FROM al LEFT JOIN d0 x ON x.dia = al.data AND x.filial = al.filial AND x.rca = al.rca
      LEFT JOIN d0 d1 ON d1.dia = date(al.data, '+1 day') AND d1.filial = al.filial AND d1.rca = al.rca GROUP BY 1`).bind(de, de, de).all().catch(() => ({ results: [] }));
    // 4) eventos (monitoria_eventos) por tipo
    const { results: EV } = await db.prepare(`SELECT tipo, COUNT(*) n, COUNT(DISTINCT sup_nome) sups, SUM(CASE WHEN resolvido_em IS NOT NULL THEN 1 ELSE 0 END) resolvidos, SUM(CASE WHEN tratativa IS NOT NULL THEN 1 ELSE 0 END) tratativa FROM monitoria_eventos WHERE dia >= ? GROUP BY 1`).bind(de).all().catch(() => ({ results: [] }));
    // 5) linha de base: conversao das visitas por dia (fato_visita) + frescor da fotografia
    const { results: BA } = await db.prepare(`SELECT dia, SUM(visitou) vis, SUM(CASE WHEN visitou = 1 AND converteu = 1 THEN 1 ELSE 0 END) conv, SUM(justificou) jus, SUM(just_sem_visita) jsv FROM fato_visita WHERE dia >= ? GROUP BY 1 ORDER BY 1`).bind(de).all().catch(() => ({ results: [] }));
    const fatoAtualizado = await db.prepare('SELECT MAX(dia) dia, MAX(gravado_em) gravado_em FROM fato_visita').first().catch(() => null);
    // 6) placar Tratamento x Controle (experimento dez26) — 08/12/2026: lido do laboratorio (monitoria_lab_dia, atualizado no maximo 1x/h);
    //    antes varria 430 mil linhas da fato_visita a cada abertura, estourava o tempo e o placar voltava vazio
    let experimento = { periodo: 'dez26', inicio: '2026-12-02', pre: { T: null, C: null }, pos: { T: null, C: null }, did_pp: null };
    try {
      const { atualizaLabSeVelho, analiseLab } = await import('../_lib/monitoria/laboratorio.js');
      await atualizaLabSeVelho(db, 60);
      const A = await analiseLab(db);
      const fx = (x) => (x && x.vis ? { sups: x.sups, vis: x.vis, conv: x.conv, conv_pct: x.pct } : null);
      if (!A.sem_dado) experimento = { periodo: A.periodo, inicio: A.inicio, pre: { T: fx(A.T.antes), C: fx(A.C.antes) }, pos: { T: fx(A.T.depois), C: fx(A.C.depois) }, did_pp: A.efeito_pp,
        p_valor: A.p_valor ?? null, ic90_pp: A.ic90_pp || null, veredito: A.veredito || null, dias_uteis_para_provar: A.dias_uteis_para_provar ?? null, metodo: A.metodo || null };
    } catch (e) { experimento.erro = String(e && e.message || e).slice(0, 200); }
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
    const eT = experimento.pos.T, eC = experimento.pos.C, dd = experimento.did_pp;
    const expTxt = eT && eC
      ? `Placar desde 02/12: quem recebe alerta ${pc(eT.conv_pct)}% x controle ${pc(eC.conv_pct)}%${dd != null ? ` · efeito do alerta ${dd >= 0 ? '+' : ''}${pc(dd)} p.p.` : ''}${experimento.ic90_pp ? ` (faixa de 90%: ${pc(experimento.ic90_pp[0])} a ${pc(experimento.ic90_pp[1])}; p=${experimento.p_valor})` : ''}${experimento.veredito ? ' → ' + experimento.veredito : ''}${experimento.dias_uteis_para_provar ? `; no ritmo atual faltam ~${experimento.dias_uteis_para_provar} dias úteis para provar` : ''}.`
      : 'Daqui a ~10 dias úteis o efeito real do alerta aparece como diferença de conversão entre os dois grupos.';
    conclusoes.push({ tipo: 'experimento', txt: (EXB && EXB.length ? 'Grupo de controle sorteado (só varejo): ' + EXB.map((x) => (x.braco === 'T' ? 'recebem ' : 'controle ') + x.n).join(' · ') + '. ' : '') + expTxt });
    // 09/12/2026 (Vitorio): o CEREBRO no funil — vendedores avisados e quantos melhoraram no mesmo dia (cerebro_dia.nivel = 'melhorou'), por dia
    let cerebro = [];
    try {
      cerebro = (await db.prepare("SELECT dia, COUNT(*) avisados, SUM(nivel = 'melhorou') melhorou FROM cerebro_dia WHERE dia >= ? AND COALESCE(toques_vend,0)+COALESCE(toques_sup,0)+COALESCE(toques_ger,0) > 0 GROUP BY 1 ORDER BY 1").bind(de).all()).results || [];
      const tA = cerebro.reduce((a1, x) => a1 + x.avisados, 0), tM = cerebro.reduce((a1, x) => a1 + (x.melhorou || 0), 0);
      if (tA) conclusoes.unshift({ tipo: 'cerebro', txt: `Cérebro: ${tA} vendedores avisados (${cerebro.map((x) => x.dia.slice(8) + '/' + x.dia.slice(5, 7) + ' ' + x.avisados).join(' · ')}); ${tM} (${Math.round(tM / tA * 100)}%) melhoraram no mesmo dia depois do aviso. Grupo de comparação (10% sem aviso) de 10 a 23/12.` });
    } catch (e) { /* sem cerebro_dia */ }
    const kpis = { conv_atual: convAtual, meta: 50, enviados: env, barrados: barr, resp_pct: env ? Math.round(resp / env * 100) : null, melhor: comDelta[0] ? { regra: nm(comDelta[0].regra), delta: comDelta[0].delta } : null };
    const payload = { gerado_ms: Date.now(), de, dias, kpis, cerebro, fato_atualizado: fatoAtualizado, experimento, conclusoes, regras: [...por.values()].filter((r) => r.enviados > 0 || r.alertas_com_vendedor > 0 || r.controle > 0 || r.so_registro > 0).sort((a, b) => (b.enviados || b.gerados) - (a.enviados || a.gerados)), eventos: EV || [], base: (BA || []).map((x) => ({ ...x, conv_pct: x.vis ? Math.round(x.conv / x.vis * 1000) / 10 : null })), aviso: 'Descritivo até completar ~10 dias úteis do experimento T × C.' };
    await db.prepare('INSERT OR REPLACE INTO config_flags (chave, valor) VALUES (?, ?)').bind(ckKey, JSON.stringify(payload)).run().catch(() => {});
    return j(payload);
  } catch (e) { return j({ erro: String(e.message || e).slice(0, 200) }, 500); }
}
