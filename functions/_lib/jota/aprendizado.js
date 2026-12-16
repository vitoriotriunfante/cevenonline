// =========================================================================
// JOTA · functions/_lib/jota/aprendizado.js
// Agente 1 — Curador & Aprendizado Contínuo:
//   Lê conversas (bot_msgs), avaliações 👎 (ajudou=0), sugestões e perguntas
//   sem resposta (bot_sugestoes), diagnostica lacunas via Gemini/Workers AI,
//   grava em `jota_aprendizados` e envia resumo diário ao Vitório (whitelist).
// =========================================================================
import { hojeSP } from './base.js';
import { NUMEROS_VITORIO } from '../monitoria/motor.js';
import R from '../../../public/regras.js';

const MODELO_WORKERS_AI = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

export async function garantirTabelaAprendizados(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS jota_aprendizados (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dia TEXT NOT NULL,
    categoria TEXT NOT NULL,
    pergunta_exemplo TEXT NOT NULL,
    ocorrencias INTEGER DEFAULT 1,
    diagnostico TEXT NOT NULL,
    acao_sugerida TEXT NOT NULL,
    sinonimo_chave TEXT DEFAULT '',
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP
  )`).run();
}

export async function carregarContextoAprendido(db, limite = 12) {
  if (!db) return '';
  try {
    await garantirTabelaAprendizados(db);
    const { results } = await db.prepare(
      'SELECT dia, categoria, pergunta_exemplo, diagnostico, sinonimo_chave FROM jota_aprendizados ORDER BY id DESC LIMIT ?'
    ).bind(limite).all();
    if (!results || !results.length) return '';
    return results.map((r) => `- [${r.dia} · ${r.categoria}] "${r.pergunta_exemplo}" -> ${r.diagnostico}${r.sinonimo_chave ? ' (sinônimo/regra: ' + r.sinonimo_chave + ')' : ''}`).join('\n');
  } catch {
    return '';
  }
}

async function resolveGeminiKey(env) {
  let k = env?.GEMINI_API_KEY || env?.GOOGLE_AI_KEY || '';
  if (!k && env?.DB) {
    try {
      const r = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'gemini_api_key'").first();
      if (r && r.valor) k = String(r.valor);
    } catch {}
  }
  return k;
}

async function sintetizarAprendizadosIA(env, amostra) {
  const prompt = `Você é o Agente Curador de Aprendizado do JOTA (assistente comercial de WhatsApp do Grupo Triunfante).
Analise as interações reais abaixo (sugestões do time, respostas marcadas com 👎 e perguntas sem resposta) e devolva EXCLUSIVAMENTE um JSON válido (array de objetos, máximo 6 itens) com os aprendizados mais acionáveis para melhorar o JOTA.

Formato exato de cada objeto:
{
  "categoria": "LACUNA_INTENCAO | SINONIMO_CAMPO | NOVO_DADO | MELHORIA_UX",
  "pergunta_exemplo": "texto curto real que o usuário mandou",
  "ocorrencias": 1,
  "diagnostico": "por que o Jota falhou ou o que o time pediu (1 frase objetiva)",
  "acao_sugerida": "ajuste técnico/regra prática no Jota (1 frase objetiva)",
  "sinonimo_chave": "termo -> intenção (opcional)"
}

DADOS REAIS DAS ÚLTIMAS 24H:
${JSON.stringify(amostra, null, 2)}`;

  const apiKey = await resolveGeminiKey(env);
  if (apiKey) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(22000),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 2500, responseMimeType: 'application/json' }
        })
      });
      if (res.ok) {
        const data = await res.json();
        const txt = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
        const parsed = JSON.parse(txt.replace(/^```json\s*|\s*```$/g, ''));
        if (Array.isArray(parsed)) return parsed.slice(0, 6);
      }
    } catch {}
  }

  if (env?.AI) {
    try {
      const r = await env.AI.run(MODELO_WORKERS_AI, {
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 1800,
        temperature: 0.2
      });
      const txt = String(r?.response || '').trim();
      const m = txt.match(/\[[\s\S]*\]/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (Array.isArray(parsed)) return parsed.slice(0, 6);
      }
    } catch {}
  }
  return [];
}

export async function executarCuradoriaAprendizado(env, opcoes = {}) {
  const db = env?.DB;
  if (!db) return { ok: false, erro: 'DB indisponivel' };
  await garantirTabelaAprendizados(db);
  const hoje = hojeSP();
  await relatorioCerebro(env, hoje, opcoes);

  const [negativos, sugestoes, semResp] = await Promise.all([
    db.prepare(
      "SELECT id, quando, nome, celular, texto, ajudou FROM bot_msgs WHERE ajudou = 0 AND quando >= datetime('now', '-24 hours') ORDER BY id DESC LIMIT 20"
    ).all().catch(() => ({ results: [] })),
    db.prepare(
      "SELECT id, quando, nome, papel, filial, texto, sobre FROM bot_sugestoes WHERE quando >= datetime('now', '-24 hours') ORDER BY id DESC LIMIT 25"
    ).all().catch(() => ({ results: [] })),
    db.prepare(
      "SELECT id, quando, nome, celular, texto, tipo FROM bot_msgs WHERE direcao = 'in' AND quando >= datetime('now', '-24 hours') AND EXISTS (SELECT 1 FROM bot_msgs o WHERE o.celular = bot_msgs.celular AND o.direcao = 'out' AND o.tipo = 'ajuda' AND o.id > bot_msgs.id AND o.id <= bot_msgs.id + 3) ORDER BY id DESC LIMIT 20"
    ).all().catch(() => ({ results: [] }))
  ]);

  const amostra = {
    negativos: (negativos.results || []).map((r) => ({ nome: r.nome, texto: String(r.texto || '').slice(0, 180) })),
    sugestoes: (sugestoes.results || []).map((r) => ({ nome: r.nome, papel: r.papel, filial: r.filial, texto: String(r.texto || '').slice(0, 220), sobre: String(r.sobre || '').slice(0, 120) })),
    semResposta: (semResp.results || []).map((r) => ({ nome: r.nome, pergunta: String(r.texto || '').slice(0, 180) }))
  };

  const totalSinais = amostra.negativos.length + amostra.sugestoes.length + amostra.semResposta.length;
  if (!totalSinais) {
    return { ok: true, hoje, totalSinais: 0, gravados: 0, enviados: 0, motivo: 'nenhuma lacuna ou sugestao nas ultimas 24h' };
  }

  let itens = await sintetizarAprendizadosIA(env, amostra);
  if (!itens.length) {
    itens = [
      ...amostra.sugestoes.slice(0, 3).map((s) => ({
        categoria: 'MELHORIA_UX',
        pergunta_exemplo: s.texto,
        ocorrencias: 1,
        diagnostico: `Sugestão/ocorrência enviada por ${s.nome || 'usuário'} (${s.papel || ''} ${s.filial || ''})`,
        acao_sugerida: 'Revisar sugestão para incluir no fluxo do Jota.',
        sinonimo_chave: ''
      })),
      ...amostra.semResposta.slice(0, 3).map((q) => ({
        categoria: 'LACUNA_INTENCAO',
        pergunta_exemplo: q.pergunta,
        ocorrencias: 1,
        diagnostico: 'Pergunta caiu no menu de ajuda sem resposta direta.',
        acao_sugerida: 'Mapear intenção ou sinônimo no entende.js.',
        sinonimo_chave: ''
      }))
    ];
  }

  // Idempotencia diaria: remove registros anteriores do mesmo dia apenas se estiver reprocessando manualmente
  const jaTemHoje = await db.prepare('SELECT COUNT(*) qtd FROM jota_aprendizados WHERE dia = ?').bind(hoje).first().catch(() => ({ qtd: 0 }));
  let gravados = 0;
  if (!(jaTemHoje && jaTemHoje.qtd > 0) || opcoes.forcar) {
    if (opcoes.forcar) await db.prepare('DELETE FROM jota_aprendizados WHERE dia = ?').bind(hoje).run();
    for (const it of itens) {
      await db.prepare(
        'INSERT INTO jota_aprendizados (dia, categoria, pergunta_exemplo, ocorrencias, diagnostico, acao_sugerida, sinonimo_chave) VALUES (?,?,?,?,?,?,?)'
      ).bind(
        hoje,
        String(it.categoria || 'LACUNA_INTENCAO').slice(0, 40),
        String(it.pergunta_exemplo || '').slice(0, 300),
        Number(it.ocorrencias) || 1,
        String(it.diagnostico || '').slice(0, 400),
        String(it.acao_sugerida || '').slice(0, 400),
        String(it.sinonimo_chave || '').slice(0, 200)
      ).run();
      gravados++;
    }
  }

  let enviados = 0;
  // 21/11/2026 (Vitorio: '159 sugestoes sem tratamento... o robozinho se perdeu'): o resumo diario diz quantas estao paradas no painel
  const pend = await db.prepare("SELECT COUNT(*) n, MIN(quando) desde FROM bot_sugestoes WHERE situacao IS NULL OR situacao = 'nova'").first().catch(() => null);
  if (opcoes.enviar !== false && gravados > 0) {
    const linhas = [
      ...(pend && pend.n ? [`📥 *Sugestões sem tratamento no painel: ${pend.n}* (desde ${String(pend.desde || '').slice(8, 10)}/${String(pend.desde || '').slice(5, 7)}) — /contatos › Sugestões`, ''] : []),
      `🧠 *CURADOR JOTA — Aprendizado Diário (${hoje.split('-').reverse().join('/')})*`,
      `Sinais nas últimas 24h: *${amostra.sugestoes.length}* sugestões/falhas · *${amostra.negativos.length}* 👎 · *${amostra.semResposta.length}* sem resposta.`,
      '',
      // 28/11/2026 (Vitorio: "já precisa me dar as ideias de como resolver... e eu comando direto por aqui"): cada item com a SOLUCAO e o comando
      ...(await db.prepare('SELECT * FROM jota_aprendizados WHERE dia = ? ORDER BY id').bind(hoje).all().then((r) => r.results || []).catch(() => [])).map((it) => {
        const solucao = it.categoria === 'SINONIMO_CAMPO' && it.sinonimo_chave
          ? `ensinar ao Jota que "${String(it.pergunta_exemplo).slice(0, 40)}" = "${it.sinonimo_chave}" (entra na hora)`
          : it.categoria === 'NOVO_DADO' ? `buscar o dado na fonte (CEVEN/GEROT/Clube) e criar a resposta — vira tarefa de desenvolvimento`
          : it.categoria === 'MELHORIA_UX' ? `revisar o texto da resposta e conferir os números com o gabarito — vira tarefa de desenvolvimento`
          : `criar a resposta para essa pergunta (intenção nova) — vira tarefa de desenvolvimento`;
        return `*#${it.id}* [${it.categoria}] "${String(it.pergunta_exemplo || '').slice(0, 80)}"\n   • Diagnóstico: ${it.diagnostico}\n   • Solução: ${solucao}${it.acao_sugerida ? `\n   • Detalhe: ${String(it.acao_sugerida).slice(0, 200)}` : ''}`;
      }),
      '',
      '👉 Para resolver, responda aqui: *APROVAR 12* (ou *APROVAR 12 13 15*) · *DESCARTAR 14*. Eu confirmo antes de executar.',
    ].join('\n');
    const cfg = R.evoCfg(env);
    for (const num of NUMEROS_VITORIO) {
      const r = await R.enviarTexto(cfg, num, linhas);
      if (r && r.ok) enviados++;
    }
  }

  return { ok: true, hoje, totalSinais, gravados, enviados, sugestoes_sem_tratamento: pend ? pend.n : null, itens };
}

// 09/12/2026 (Vitorio): relatorio do CEREBRO no fim do dia, sozinho — avisados, quem melhorou depois do aviso, respostas dos vendedores, planos de acao
// 10/12/2026: separado do curador (o curador retornava cedo quando nao havia sugestao e o relatorio nao saia); roda ANTES dele
export async function relatorioCerebro(env, hoje, opcoes = {}) {
  const db = env && env.DB;
  if (db && opcoes.enviar !== false) {
    try {
      const mon = (await db.prepare("SELECT COUNT(*) n, SUM(CASE WHEN nota >= 4 THEN 1 ELSE 0 END) risco, SUM(nivel = 'melhorou') mel_all FROM cerebro_dia WHERE dia = ?").bind(hoje).first().catch(() => null)) || { n: 0, risco: 0, mel_all: 0 };
      const envRows = (await db.prepare("SELECT status, papel, COUNT(*) n, COUNT(DISTINCT filial || '|' || COALESCE(rca, celular)) pess FROM monitoria_envios WHERE data = ? GROUP BY 1, 2").bind(hoje).all().catch(() => ({ results: [] }))).results || [];
      let envTot = 0, envVend = 0, envSup = 0, envGer = 0, sombraTot = 0, regTot = 0, bloqTot = 0;
      for (const r of envRows) {
        const st = String(r.status || '').toUpperCase(), pap = String(r.papel || '').toLowerCase(), n = Number(r.n) || 0;
        if (st === 'ENVIADO') {
          envTot += n;
          if (pap === 'vendedor') envVend += n;
          else if (pap === 'supervisor') envSup += n;
          else if (pap === 'gerente') envGer += n;
        } else if (st === 'SOMBRA') sombraTot += n;
        else if (st === 'SO_REGISTRO') regTot += n;
        else if (st.startsWith('BLOQUEADO') || st === 'ERRO') bloqTot += n;
      }
      const envVendUniq = (await db.prepare("SELECT COUNT(DISTINCT m.filial || '|' || m.rca) av, SUM(CASE WHEN c.nivel = 'melhorou' THEN 1 ELSE 0 END) mel FROM (SELECT DISTINCT filial, rca FROM monitoria_envios WHERE data = ? AND status = 'ENVIADO' AND rca IS NOT NULL AND rca <> '') m LEFT JOIN cerebro_dia c ON c.dia = ? AND c.filial = m.filial AND CAST(c.rca AS INTEGER) = CAST(m.rca AS INTEGER)").bind(hoje, hoje).first().catch(() => null)) || { av: 0, mel: 0 };
      const { results: flagRows } = await db.prepare("SELECT chave, valor FROM config_flags WHERE chave IN ('wa_trava_total','cerebro_envio','jogo_vendedor')").all().catch(() => ({ results: [] }));
      const fl = Object.fromEntries((flagRows || []).map((r) => [r.chave, String(r.valor || '')]));
      let escRes = { total: 0, escalados: 0, detalhes: [] };
      try { const { escalarPlanosVencidos } = await import('../../api/estudo-vendedores.js'); escRes = await escalarPlanosVencidos(env, hoje); } catch (e) {}
      const venc = (await db.prepare("SELECT n, filial, rca, vendedor, prazo, escalado_em FROM estudo_planos WHERE status = 'vencido' ORDER BY n DESC LIMIT 20").all().catch(() => ({ results: [] }))).results || [];
      // 10/12/2026: focos do "Começou o jogo" (3-5 clientes por vendedor) — confere se cada um foi cumprido
      let fo = null, foL = [];
      try { const JG = await import('../monitoria/jogo.js'); await db.prepare(JG.DDL_FOCOS).run();
        const ontemF = (await db.prepare('SELECT MAX(dia) d FROM jogo_focos WHERE dia < ?').bind(hoje).first() || {}).d; if (ontemF) await JG.avaliaFocos(db, ontemF);   // Partner chega depois: reavalia o dia anterior
        await JG.avaliaFocos(db, hoje);
        fo = await db.prepare("SELECT COUNT(*) n, SUM(visitou) vis, SUM(pedido) ped, SUM(cumpriu) ok, SUM(valor) v, SUM(tipo='mix') mx, SUM(tipo='mix' AND vendeu_sug > 0) mxok, SUM(tipo='pedido_a_digitar') pad, SUM(tipo='pedido_a_digitar' AND pedido=1) padok FROM jogo_focos WHERE dia = ?").bind(hoje).first();
        foL = (await db.prepare("SELECT tipo, COUNT(*) n, SUM(visitou) vis, SUM(cumpriu) ok FROM jogo_focos WHERE dia = ? GROUP BY 1 ORDER BY 2 DESC").bind(hoje).all()).results || []; } catch (e) { fo = null; }
      const NOMES = { pedido_a_digitar: '📝 Pedido a digitar não digitado', atraso: '⏳ Atrasado no ciclo', justificativas: '🔁 Justificativas seguidas', mix: '🧺 +MIX (vendeu item sugerido)' };
      const focoTxt = fo && fo.n ? ['', `🎯 *Focos do "Começou o jogo": ${fo.n} clientes enviados*`, `Visitados: ${fo.vis || 0} · com pedido: ${fo.ped || 0} (R$ ${Math.round(fo.v || 0).toLocaleString('pt-BR')}) · *objetivo cumprido: ${fo.ok || 0} (${Math.round(100 * (fo.ok || 0) / fo.n)}%)*`, ...foL.map((x) => `• ${NOMES[x.tipo] || x.tipo}: ${x.ok || 0} de ${x.n} (visitou ${x.vis || 0})`)] : [];
      const fil = envTot > 0
        ? ((await db.prepare("SELECT m.filial, COUNT(DISTINCT m.rca) av, SUM(CASE WHEN c.nivel = 'melhorou' THEN 1 ELSE 0 END) mel FROM (SELECT DISTINCT filial, rca FROM monitoria_envios WHERE data = ? AND status = 'ENVIADO' AND rca IS NOT NULL AND rca <> '') m LEFT JOIN cerebro_dia c ON c.dia = ? AND c.filial = m.filial AND CAST(c.rca AS INTEGER) = CAST(m.rca AS INTEGER) GROUP BY 1 ORDER BY 2 DESC").bind(hoje, hoje).all().catch(() => ({ results: [] }))).results || [])
        : [];
      const ctl = await db.prepare("SELECT COUNT(DISTINCT filial || rca) n FROM monitoria_envios WHERE data = ? AND status = 'CONTROLE'").bind(hoje).first().catch(() => null);
      const rsp = await db.prepare('SELECT COUNT(*) n, SUM(audio) a FROM cerebro_respostas WHERE dia = ?').bind(hoje).first().catch(() => null);
      const pl = await db.prepare("SELECT COUNT(*) n, SUM(status = 'aberto') ab, SUM(status = 'vencido') ve FROM estudo_planos").first().catch(() => null);
      const travasTxt = `Travas: WhatsApp=${fl.wa_trava_total || '?'} · Cérebro=${fl.cerebro_envio || 'off'} · Jogo=${fl.jogo_vendedor || 'off'}`;
      const simParts = [];
      if (sombraTot) simParts.push(`${sombraTot} simulados (sombra)`);
      if (bloqTot) simParts.push(`${bloqTot} bloqueados/erro`);
      if (regTot) simParts.push(`${regTot} só registro`);
      const linhaEnvio = envTot > 0
        ? `Enviados de verdade hoje (WhatsApp): *${envTot}* (${envVend} vendedor, ${envSup} supervisor, ${envGer} gerente)${envVendUniq.av ? ` · melhoraram: *${envVendUniq.mel || 0}* de ${envVendUniq.av} (${Math.round(100 * (envVendUniq.mel || 0) / envVendUniq.av)}%)` : ''}`
        : `Enviados de verdade hoje (WhatsApp): *0*${mon.mel_all ? ` · melhoraram sem aviso: ${mon.mel_all}` : ''}`;
      const txt = [`🧠 *RELATÓRIO 19h15 — JOTA & CÉREBRO (${hoje.split('-').reverse().join('/')})*`, travasTxt, '',
        `Monitorados pelo Cérebro hoje: *${mon.n || 0}* vendedores · *${mon.risco || 0}* em risco (nota ≥ 4)`,
        linhaEnvio,
        ...(simParts.length ? [`Não enviados (bastidor): ${simParts.join(' · ')}`] : []),
        ...(ctl && ctl.n ? [`Grupo de comparação (sem aviso): ${ctl.n} vendedores hoje`] : []),
        `Respostas de vendedores: *${(rsp && rsp.n) || 0}*${rsp && rsp.a ? ` (${rsp.a} por áudio)` : ''}`,
        ...(pl && pl.n ? [`Planos de ação: ${pl.n} total · *${pl.ab || 0}* abertos · *${pl.ve || 0}* vencidos`] : []),
        ...(escRes.total ? [`🔺 Escalados ao gerente agora: ${escRes.escalados}/${escRes.total}`] : []),
        ...(venc.length ? ['', `⏰ *Planos de ação vencidos (${venc.length}):*`, ...venc.slice(0, 10).map((p) => `• ${p.filial} ${p.rca} - ${p.vendedor || ''} (prazo ${String(p.prazo || '').split('-').reverse().join('/')}${p.escalado_em ? ' · escalado ao gerente' : ''})`)] : []),
        ...focoTxt,
        ...(fil.length ? ['', '*Por filial (enviados reais · melhoraram):*', ...fil.map((x) => `• ${x.filial}: ${x.av} · ${x.mel || 0}`)] : []),
        '', '_Detalhe na Central › MONITOR.IA (gráficos) e › Vendedores (estudo)._'].join('\n');
      const cfg = R.evoCfg(env);
      for (const num of NUMEROS_VITORIO) await R.enviarTexto(cfg, num, txt).catch(() => null);
    } catch (e) { /* relatorio do cerebro nao derruba o curador */ }
  }
}
