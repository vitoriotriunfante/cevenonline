// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/jota/intencao.js
// O QUE É: ROTEADOR POR INTENCAO (docs/CATALOGO_RESPOSTAS_JOTA.md; plano docs/PLANO_EXECUCAO_JOTA.md, bloco 1). Roda ANTES do roteamento antigo do entende.js.
//   Reconhece a intencao, decide o alvo (eu / um vendedor / um supervisor / filial / Brasil) e chama UMA resposta. O que nao reconhece devolve null
//   e segue o caminho antigo. Chave: config_flags 'jota_intencao' = 'off' desliga.
// POR QUE (Vitorio, 17/11/2026: 15 de 25 perguntas da manha erradas): "bom dia da Brenda" virava ficha, "matinal Yasmin" virava filial, "Gonçalves em TBL"
//   virava card geral, "pare" e "sugestao" viravam listas, contestacao virava card, "tendencia das filiais" ficava presa na filial anterior.
// =========================================================================
import { FILIAIS, N, R$, hojeSP, nome2, sem, titulo, vn } from './base.js';
import { achaPessoa, carregaEscopo } from './escopo.js';

const HORA = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false }).format(new Date()));
const FIL_RX = /\b(TBL|TPH|TCV|ABC|TCA|MCD|TCG|API|TBE|TPA|TSJ)\b/;
const lev = (a, b) => { const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
const PALAVRAS_COMANDO = /^(MATINAL|BOM|DIA|BOA|TARDE|NOITE|DA|DE|DO|DOS|DAS|EQUIPE|SUPERVISOR|SUPERVISORA|VENDEDOR|VENDEDORA|COMO|ESTA|ESTAMOS|FILIAL|HOJE|O|A|E|EM|NO|NA|PARA|PRA)$/;

// pessoa citada por NOME com tolerancia a 1 letra ("Yasmin" = "Yasmim"); devolve { tipo: 'sup'|'vend', alvo, filial } ou { erro }
async function achaPessoaTolerante(B, t, filCit) {
  const escBr = filCit ? { nome: filCit, filiais: [filCit], grupo: null, nacional: false } : { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true };
  const E = await carregaEscopo(B, escBr);
  const p = achaPessoa(E, t);
  if (p && (p.tipo === 'vend' || p.tipo === 'sup')) return { ...p, E };
  const toks = t.split(/\s+/).filter((w) => w.length >= 4 && !PALAVRAS_COMANDO.test(w) && !FIL_RX.test(w));
  if (!toks.length) return null;
  const sups = new Map(); for (const v of E.vend) if (v.supervisor) sups.set(sem(v.supervisor) + '|' + v.filial, { nome: v.supervisor, filial: v.filial });
  const cand = [];
  for (const s of sups.values()) { const ws = sem(s.nome).split(/\s+/); if (toks.every((tk) => ws.some((w) => w === tk || (w.length >= 4 && lev(w, tk) <= 1)))) cand.push({ tipo: 'sup', alvo: s.nome, filial: s.filial }); }
  for (const v of E.vend) { const ws = sem(v.nome).split(/\s+/); if (toks.every((tk) => ws.some((w) => w === tk || (w.length >= 4 && lev(w, tk) <= 1)))) cand.push({ tipo: 'vend', alvo: v, filial: v.filial }); }
  if (cand.length === 1) return { ...cand[0], E };
  if (cand.length > 1) return { varios: cand.slice(0, 6), E };
  // citou filial errada? procura no Brasil
  if (filCit) { const r = await achaPessoaTolerante(B, t, null); if (r && !r.varios && r.filial && r.filial !== filCit) return { ...r, outraFilial: filCit }; }
  return null;
}

// PROSPECTS DE UM VENDEDOR (prospects_mapa): quantos por tipo + os 10 mais perto da rota, numa resposta so (sem depender do numero digitado depois)
async function prospectsDoVendedor(B, v) {
  const cab = `📍 *Prospects — ${vn(v)}* (${v.filial})`;
  if (!B.env || !B.env.DB) return `${cab}: a base de prospecção não está disponível agora.`;
  let P = [];
  try { P = ((await B.env.DB.prepare('SELECT cnpj, json FROM prospects_mapa WHERE filial = ? AND rca = ?').bind(String(v.filial), String(v.rca)).all()).results || []).map((r) => { try { return { cnpj: r.cnpj, ...JSON.parse(r.json) }; } catch (e) { return null; } }).filter(Boolean); } catch (e) { return `${cab}: falha ao ler a base; não vou afirmar que está sem pontos.`; }
  if (!P.length) return `${cab}: ainda não há nenhum ponto coletado para esse vendedor.`;
  const tipo = (p) => titulo(String(p.cnae || 'Sem CNAE').replace(/^[\d.\-/ ]+/, '').replace(/^COM[EÉ]RCIO VAREJISTA DE /i, '').replace(/^Com[eé]rcio Varejista De /i, '').toLowerCase());
  const G = new Map(); for (const p of P) G.set(tipo(p), (G.get(tipo(p)) || 0) + 1);
  const perto = P.slice().sort((a, b) => (a.km ?? 999) - (b.km ?? 999)).slice(0, 10);
  return [cab, `*${N(P.length)}* pontos para prospectar perto da rota.`, '', '*Por tipo:*', ...[...G.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `• ${k.slice(0, 60)}: ${N(n)}`),
    '', '*Os 10 mais perto da rota:*', ...perto.map((p, i) => `${i + 1}. *${titulo(String(p.fantasia || p.razao || 'Sem nome').toLowerCase())}* · ${tipo(p).slice(0, 40)}\n   ${[p.end, p.bairro].filter(Boolean).map((s) => titulo(String(s).toLowerCase())).join(', ')}${p.km != null ? ` · ${String(p.km).replace('.', ',')} km da rota` : ''}${p.tel ? ` · 📞 ${p.tel}` : ''}`),
    '', `_O vendedor vê os mesmos pontos no item 10 do menu dele (por tipo, com mapa)._`].join('\n');
}

async function escopoSupervisor(B, nomeSup, filial) {
  return carregaEscopo(B, { nome: 'Equipe ' + titulo(String(nomeSup).split(' ').slice(0, 2).join(' ')) + ' (' + filial + ')', filiais: [filial], grupo: null, supervisor: nomeSup, nacional: false });
}

export async function rotearIntencao(B, c, t, info) {
  if (!B || !c || !t) return null;
  try { if (B.env && B.env.DB) { const f = await B.env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'jota_intencao'").first(); if (f && String(f.valor).toLowerCase() === 'off') return null; } } catch (e) { /* sem flag: ligado */ }
  const { esc, rcaV } = info || {};
  const papel = c.papel || '', acima = papel === 'diretoria' || papel === 'ceo' || papel === 'gerente' || papel === 'supervisor';
  const filCit = (t.match(FIL_RX) || [])[1] || null;
  const MO = () => import('./respostas/momentos.js');
  // 01/12/2026 (Jorge Boni, Alex, Alessandro: 'fechamento por vendedor de novembro', 'fechamento do mes passado', 'meta de novembro' respondiam DEZEMBRO):
  //   resultado de um MES QUE JA FECHOU vai direto para o fechamento do mes (entende.js), sem passar pelas rotas do mes atual
  { const NMx = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'], hjx = hojeSP(), ix = NMx.findIndex((n) => new RegExp('\\b' + n + '\\b').test(t));
    const passadoX = /MES (PASSADO|ANTERIOR)/.test(t) || (ix >= 0 && ((ix + 1 > Number(hjx.slice(5, 7)) ? String(Number(hjx.slice(0, 4)) - 1) : hjx.slice(0, 4)) + '-' + String(ix + 1).padStart(2, '0')) < hjx.slice(0, 7));
    if (passadoX && /FECH|RESULTADO|\bMETAS?\b|FATUR|VEND[AIE]|PERFORMANCE|DESEMPENHO/.test(t) && !/INDUSTRI|FORNECED|CURVA|JUSTIFIC|POSITIV|RECORR|CORTE|DEVOLU|\bMIX\b|COMISS|\bRV\b|PREMIA|CLIENTE|MOTIVO|VISITA|LIGA|CHAMPI|EFICIEN|EFICAC|CADASTRO/.test(t)) return null; }

  // A · PARE
  if (/^\W*(PARE|PARA|CHEGA|STOP|CANCELA|CANCELAR|PARE DE MANDAR)\W*$/.test(t)) return 'Ok, parei. Quando quiser, é só perguntar.';
  // A0 · STATUS DE ATUALIZACAO DAS FONTES ("GEROT atualizou?", "Clube atualizou?", "ultima atualizacao")
  if ((/\b(GEROT|CLUBE|BASE|DADOS?)\b.*\b(ATUALIZ\w*|CARREG\w*|HORA|ULTIMA)\b|\bATUALIZOU\b.*\b(GEROT|CLUBE|BASE)\b|^\W*GEROT ATUALIZOU\W*$/.test(t)) && B.env && B.env.DB) {
    try {
      const [g, cl, pt] = await Promise.all([
        B.env.DB.prepare('SELECT mes, posicao, atualizado_em FROM gerot_coleta_status ORDER BY id DESC LIMIT 1').first().catch(() => null),
        B.env.DB.prepare('SELECT dia, MAX(lido_em) em FROM cv_rodada WHERE dia = ?').bind(hojeSP()).first().catch(() => null),
        B.env.DB.prepare("SELECT MAX(ultimo_sync_em) em FROM ceven_api_cursor WHERE status = 'ok'").first().catch(() => null),
      ]);
      const fmtH = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'sem leitura hoje';
      return [
        '⏱️ *Última atualização das bases:*',
        `• *Clube da Venda (rota e pedidos do dia):* ${cl && cl.em ? fmtH(cl.em) : 'sem leitura hoje'}`,
        `• *Pedidos e faturamento do dia:* ${pt && pt.em ? fmtH(pt.em) : 'sem leitura hoje'}`,
        `• *Fechamento mensal (${papel === 'diretoria' || papel === 'ceo' ? 'GEROT' : 'acumulado'}):* ${g && g.posicao ? g.posicao : fmtH(g && g.atualizado_em)}`,
      ].join('\n');
    } catch (e) { /* segue */ }
  }
  // B4 · VESPERTINA (03/12/2026): 2 piores desempenhos do dia e o que atacar (supervisor ou gerente/diretoria)
  if (acima && /\bVESPERTIN/.test(t)) {
    const clean = t.replace(/\b(VESPERTINA|DA|DE|DO|EQUIPE|SUPERVISOR|SUPERVISORA)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (clean.length >= 3) {
      const p = await achaPessoaTolerante(B, clean, filCit).catch(() => null);
      if (p && p.tipo === 'sup') {
        const nomeSup = typeof p.alvo === 'object' ? (p.alvo.nome || '') : p.alvo, fl = p.filial || filCit || c.filial;
        return (await MO()).respVespertinaSupervisor(B, { ...c, filial: fl, supervisor: nomeSup }, await escopoSupervisor(B, nomeSup, fl));
      }
    }
    const escV = papel === 'supervisor' ? esc : filCit ? { nome: filCit, filiais: [filCit], grupo: null, nacional: false } : esc;
    return (await MO()).respVespertinaSupervisor(B, c, await carregaEscopo(B, escV));
  }
  // B5 · RANKING EFICIENCIA E EFICACIA (#677)
  if (/\bEFICIEN\w*\b.*\bEFICAC\w*|\bEFICAC\w*\b.*\bEFICIEN\w*|RANKING.*\b(EFICIEN|EFICAC)\w*/.test(t)) {
    const OT = () => import('./respostas/otimizacoes.js');
    const escO = (papel === 'diretoria' || papel === 'ceo') && filCit ? { nome: filCit, filiais: [filCit], grupo: null, nacional: false } : esc;
    return (await OT()).respRankingEficienciaEficacia(B, c, await carregaEscopo(B, escO), t, filCit);
  }
  // B6 · CADASTROS NOVOS NO MES (#676)
  if (/\bCADASTROS?\s+NOVOS?\b|\bNOVOS?\s+CADASTROS?\b|\bQUANTOS?\s+CADASTROS?\b|\bCADASTROS?\b.*\b(FEITOS?|REALIZADOS?|BASE|NO MES|MES PASSADO|JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)\b/.test(t)) {
    const OT = () => import('./respostas/otimizacoes.js');
    const escO = (papel === 'diretoria' || papel === 'ceo') && filCit ? { nome: filCit, filiais: [filCit], grupo: null, nacional: false } : esc;
    return (await OT()).respCadastrosNovos(B, c, await carregaEscopo(B, escO), t, filCit);
  }
  // B7 · PEDIDOS NA INTEGRADORA (#649)
  if (/\bINTEGRADORA\b|\bNAO SINCRONIZAD|\bFILA\s+(DO\s+)?WINTHOR\b/.test(t)) {
    const OT = () => import('./respostas/otimizacoes.js');
    const escO = (papel === 'diretoria' || papel === 'ceo') && filCit ? { nome: filCit, filiais: [filCit], grupo: null, nacional: false } : esc;
    return (await OT()).respPedidosIntegradora(B, c, await carregaEscopo(B, escO), t, filCit);
  }
  // R · ROTEAMENTO DO CONTRATO (gabarito 23/11/2026): cada pergunta no item certo do menu
  // R1 · recorrencia do vendedor ('como estou indo com as recorrencias') = item 8, nunca o cartao geral
  if (papel === 'vendedor' && /RECORREN/.test(t) && !/O QUE (E|EH)|REGRA|COMO FUNCIONA|ESCOLHID|JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|MES PASSADO|MES ANTERIOR|EQUIPE/.test(t) && info && info.interno && !/CLIENTES DE RECORRENCIA/.test(t)) return info.interno('quais sao meus clientes de recorrencia');
  // R2 · 'carteira de clientes' do vendedor (o numero citado e o proprio codigo) = item 14
  if (papel === 'vendedor' && rcaV && /CARTEIRA DE CLIENTES?\b|MINHA CARTEIRA\W*$/.test(t) && !(t.match(/\b\d{3,}\b/g) || []).some((n) => String(Number(n)) !== String(Number(rcaV)))) {
    const Ev = await carregaEscopo(B, esc), v = ((Ev && Ev.vend) || []).concat((Ev && Ev.ocultos) || []).find((x) => String(Number(x.rca)) === String(Number(rcaV)));
    if (v) { const { respCarteiraVendedor } = await import('./respostas/rota.js'); const r = await respCarteiraVendedor(B, v).catch(() => null); if (r) return r; }
  }
  // R5 · 'resultado por vendedor, faturado, pendentes e positivacao' = o resumo da equipe aberto por vendedor (nao a carteira)
  if ((papel === 'supervisor' || papel === 'gerente') && /RESULTADO|DESEMPENHO/.test(t) && /POR VENDEDOR/.test(t) && /FATURAD|POSITIVA/.test(t)) { const { respResumo } = await import('./respostas/resumo.js'); const r = await respResumo(B, await carregaEscopo(B, esc)).catch(() => null); if (r) return r; }
  // R3 · compromisso do supervisor (lancamento de hoje) = respCompromisso (CEVEN admin)
  if (acima && /COMPROMISSO/.test(t) && !/SEMANA|RANKING|POR FILIAL|PERCENT|%/.test(t)) { const { respCompromisso } = await import('./respostas/liga_mix.js'); const r = await respCompromisso(B, await carregaEscopo(B, esc)).catch(() => null); if (r) return r; }
  // R4 · 'resultado por industria' (gerente/diretoria) = painel das industrias da filial, nunca uma industria adivinhada
  if ((papel === 'gerente' || papel === 'diretoria' || papel === 'ceo') && /(RESULTADO|COMO ESTA|COMO ESTAMOS|VENDAS?)\W.*\bPOR INDUSTRIAS?\b|^\W*POR INDUSTRIAS?\W*$/.test(t) && (c.filial || filCit)) { const PI = await import('./respostas/painel_industrias.js'); const r = await PI.respPainelIndustrias(B.env, B, { mes: hojeSP().slice(0, 7), fil: filCit || c.filial }).catch(() => null); if (r) return r; }
  // A6 · SUGESTAO (com ou sem dois pontos) — registra e agradece; nunca vira consulta
  if (/^\W*SUGEST(AO|OES)?\b/.test(t) && t.replace(/^\W*SUGEST(AO|OES)?\W*/, '').length > 3) {
    if (!B.seco) try { await B.env.DB.prepare('INSERT INTO bot_sugestoes (celular, nome, papel, filial, texto, sobre) VALUES (?,?,?,?,?,?)').bind(c.celular || '', c.nome || '', papel, c.filial || '', t.slice(0, 1000), 'sugestao').run(); } catch (e) { /* segue */ }
    return `Anotado, ${nome2(c.nome || '').split(' ')[0] || ''}! Sua sugestão foi registrada e vai para quem cuida do Jota. 🙏`;
  }
  // 29/11/2026 (gabarito V057): domingo + 'ontem' = sabado. Avisa no topo e segue a resposta normal (B._prefixo e colado em respostaPronta)
  try { const hj0 = hojeSP(); if (new Date(hj0 + 'T12:00:00Z').getUTCDay() === 0 && /\bONTEM\b/.test(t)) B._prefixo = `📅 Hoje é *domingo*: "ontem" foi *sábado* (${new Date(Date.parse(hj0 + 'T12:00:00Z') - 864e5).toISOString().slice(8, 10)}/${hj0.slice(5, 7)}). Sábado tem pouca rota; a semana fechou na sexta.\n\n`; } catch (e) {}
  // A8 · SEM ROTA REGULAR (21/12/2026 a 04/01/2027, ver feriados.js): pergunta de rota, visitas ou zerados = avisa; venda/pedido/meta seguem normais
  if (/\b(ZERAD\w*|VISITA\w*|ROTA|ROTEIRO|CHECK ?IN|EFICACIA|EFICIENCIA|A VISITAR)\b/.test(t) && !/\b(PEDIDO\w*|VENDA\w*|VENDI|VENDEU|FATUR\w*|META|CARTEIRA|DEVOLU\w*|POSITIV\w*|MIX|PROSPEC\w*|JUSTIFICATIV\w*|MOTIVO\w*)\b/.test(t)) {
    try { const { semRotaRegular, MSG_SEM_ROTA } = await import('../feriados.js'); if (semRotaRegular(hojeSP())) return MSG_SEM_ROTA; } catch (e) { /* segue */ }
  }
  // A9 · FERIADO (auditoria 21/11: em 20/11 o JOTA mostrou 0% vermelho e '42 zerados' num dia sem rota): pergunta do DIA em feriado nacional = avisa, sem cobrar
  if (/\b(HOJE|ZERAD\w*|ROTA|VISITA\w*|BOM DIA|MATINAL|FECHAMENTO DO DIA|QUANTO VENDI)\b/.test(t) && !/\b(MES|ONTEM|SEMANA)\b/.test(t)) {
    try { const { FERIADOS } = await import('../feriados.js'); const hj = hojeSP();
      // 22/11/2026 (regua de domingo: 'R$ 0', '0 de 0', 'sem rota gravada'): domingo nao tem rota (Vitorio: 'domingo sem rota') — avisa como no feriado
      if (new Date(hj + 'T12:00:00Z').getUTCDay() === 0 && !/^\W*(BOM DIA|BOA TARDE|BOA NOITE)( JOTA)?\W*$/.test(t) /* 29/11 V061 */ && !/\b(ULTIMO DIA|SEXTA|SABADO|MATINAL)\b/.test(t) && !(/COMO (ESTOU|EU ESTOU|TO|EU TO|Q EU TO|QUE EU TO|TA MEU|ESTA MEU)/.test(t) && !/\bHOJE\b/.test(t)) /* 29/11 S074 */ && !/AMANHA|PLANEJ|LIGA|CHAMPIONS|PONTUA|CARTAO|CARTOES|MIX|RECORR|META|DEVOLU|PENDENT|FATURA|CARTEIRA|BLOQUE|POSITIVA|INDUSTRI|SEM COMPRA|CURVA|NO MES|DO MES|MES PASSADO|OUTUBRO|NOVEMBRO|SETEMBRO|ULTIMOS? \d+ DIAS/.test(t))   /* 22/11/2026 (bateria real): domingo so barra pergunta do DIA; assunto do mes/liga/mix segue para a resposta normal */ return `📅 Hoje (${hj.slice(8, 10)}/${hj.slice(5, 7)}) é *domingo*: sem rota e sem cobrança do dia.\n\nPergunte do *mês* (ex.: "como estou no mês") ou de *sábado* (ex.: "como foi sábado").`;
      // 21/12/2026 (Vitorio: 'nao teremos rota... mas tem vendedor na rua, tem gerente perguntando da venda... volte a responder'): so FERIADO NACIONAL barra a
      // pergunta do dia; os dias SEM_EXPEDIENTE (19-31/12) continuam fora da conta de dias uteis, mas a venda de hoje e respondida normalmente.
      if (FERIADOS.has(hj)) return `📅 Hoje (${hj.slice(8, 10)}/${hj.slice(5, 7)}) é *feriado nacional*: sem rota e sem cobrança do dia. Os dias úteis do mês já não contam hoje.\n\nPergunte do *mês* (ex.: "como estou no mês") ou de *ontem*.`; } catch (e) { /* segue */ }
  }
  // A8 · RESPOSTA A UM ALERTA DO MONITOR.IA (piloto 21/11/2026): "ok/feito" ou "nao procede" ate 4 h depois do alerta = registra no alerta e confirma
  if (c.celular && B.env && B.env.DB && /^\W*(OK|OKAY|FEITO|JA TRATEI|TRATADO|NAO PROCEDE|NAO PROCEDENTE|ESTA ERRADO|TA ERRADO|ERRADO)\W*$/.test(t)) {
    try {
      const a = await B.env.DB.prepare("SELECT id, regra_id FROM monitoria_envios WHERE celular = ? AND regra_id LIKE 'PILOTO:%' AND status = 'ENVIADO' AND enviado_em > ? ORDER BY id DESC LIMIT 1").bind(String(c.celular), new Date(Date.now() - 4 * 3600e3).toISOString()).first();
      if (a) {
        const ok = /^\W*(OK|OKAY|FEITO|JA TRATEI|TRATADO)\W*$/.test(t);
        await B.env.DB.prepare('UPDATE monitoria_envios SET acao_pos_alerta = ? WHERE id = ?').bind(ok ? 'FEITO' : 'NAO_PROCEDE', a.id).run();
        return ok ? '✅ Anotado: alerta tratado. Obrigado!' : '📝 Anotado como *não procede*. Vou conferir esse alerta com a diretoria. Se quiser, me diga em uma frase o que estava errado.';
      }
    } catch (e) { /* segue o roteamento normal */ }
  }
  // A5 · MIX DE PRODUTO = KPI do GEROT "SKU / Cliente (mix)" (bateria real 21/11: "mix do vendedor Jaime", "meta mix", "mix atual e do mes anterior",
  //   "como esta minha rota e mix?" caiam na rota ou no fechamento). O +MIX (o que oferecer) continua no caminho dele.
  if (/\bMIX\b/.test(t) && !(papel === 'vendedor' && /RECORR|META FINANC|POSITIVA/.test(t)) && !/\+ ?MIX|MAIS ?MIX|OFERECER|OFERTA|SUGEST|QUEM COMPRA|LIGA|CHAMPIONS|DOBROU|INCENTIVO|PREMIA/.test(t) && !/\b\d{7,}\b/.test(t) && B.env && B.env.DB) {
    try {
      const { respMixGerot } = await import('./respostas/gestao_gerot.js');
      const mR = t.match(/\b(?:VENDEDORA?|RCA|SETOR|COD(?:IGO)?)\s*(\d{1,5})\b/);
      let e = null;
      if (papel === 'vendedor' && c.rca && !mR) e = { filiais: [c.filial], rca: String(c.rca), nome: `${c.rca} - ${nome2(c.nome || '')}` };
      else if (mR) e = { filiais: filCit ? [filCit] : (papel === 'diretoria' || papel === 'ceo') ? FILIAIS : [c.filial], rca: mR[1], nome: `vendedor ${mR[1]}` };
      else if (acima) {
        const p = await achaPessoaTolerante(B, t.replace(/\b(MIX|META|DE|DO|DA|ATUAL|MES|ANTERIOR|PASSADO|PRODUTO|VENDEDORA?|COMO|ESTA|QUAL|O|A|E|EQUIPE|FILIAL|SUPERVISOR)\b/g, ' ').replace(/\s+/g, ' ').trim(), filCit).catch(() => null);
        if (p && !p.varios && p.tipo === 'vend') e = { filiais: [p.alvo.filial], rca: String(p.alvo.rca), nome: `${p.alvo.rca} - ${nome2(p.alvo.nome || '')}` };
        else if ((papel === 'diretoria' || papel === 'ceo' || papel === 'gerente') && /\bSUPERVISORA?\s*(\d{1,4})\b/.test(t)) {   /* 22/11/2026: 'curva negativa bonobon supervisor 16' respondia o Brasil */
          const sc = t.match(/\bSUPERVISORA?\s*(\d{1,4})\b/)[1], Fx = papel === 'gerente' ? [c.filial] : filCit ? [filCit] : FILIAIS;
          const { results: SV } = await B.env.DB.prepare(`SELECT DISTINCT filial, rca, supervisor FROM gerot_vendedor_mes WHERE mes = ? AND cod_sup = ? AND filial IN (${Fx.map(() => '?').join(',')})`).bind(hojeSP().slice(0, 7), sc, ...Fx).all();
          const Fs = [...new Set((SV || []).map((x) => x.filial))];
          e = (SV || []).length ? { filiais: Fs, rcas: SV.map((x) => String(x.rca)), nome: `Equipe ${sc} - ${nome2(String(SV[0].supervisor || '').replace(/^\s*\d+\s*-\s*/, ''))}${Fs.length === 1 ? ' (' + Fs[0] + ')' : ''}` } : { filiais: Fx, nome: 'Brasil', nacional: true };
        }
        else if (papel === 'diretoria' || papel === 'ceo') e = { filiais: filCit ? [filCit] : FILIAIS, nome: filCit || 'Brasil', nacional: !filCit };
        else { const Ev = await carregaEscopo(B, esc), V = (Ev && Ev.vend) || []; e = papel === 'gerente' && !c.grupo ? { filiais: [c.filial], nome: c.filial } : { filiais: [c.filial], nome: (Ev && Ev.nome) || 'Equipe', rcas: V.map((v) => String(v.rca)) }; }
      }
      const MESES = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
      const iM = MESES.findIndex((m) => new RegExp('\\b' + m + '\\b').test(t)), hj = hojeSP();
      let mesQ = null;
      if (iM >= 0) mesQ = `${iM + 1 > Number(hj.slice(5, 7)) ? Number(hj.slice(0, 4)) - 1 : hj.slice(0, 4)}-${String(iM + 1).padStart(2, '0')}`;
      else if (/MES (PASSADO|ANTERIOR)|ULTIMO MES/.test(t) && !/ATUAL/.test(t)) { const d = new Date(hj.slice(0, 7) + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); mesQ = d.toISOString().slice(0, 7); }
      if (e) { const r = await respMixGerot(B, e, mesQ, /\bMETA\b/.test(t)); if (r) return /\bROTA\b/.test(t) ? r + '\n_Para a rota de hoje, peça *minha rota*._' : r; }
    } catch (err) { /* segue o roteamento normal */ }
  }
  // A1 · PLANEJAMENTO / ROTA DE AMANHA (23/11/2026, Tamara/TCV no domingo: 'meu planejamento para amanha', 'minha rota amanha', 'meu dia amanha'):
  //   rota planejada do CEVEN dos gerentes (rota_planejada, hoje a +7 dias). Vendedor: os clientes; supervisor: por vendedor; gerente/diretoria: por filial.
  if (/PLANEJAMENTO|PLANEJAD|(ROTA|ROTEIRO|VISITAS?|AGENDA|MEU DIA|CLIENTES?) (DE |PARA |PRA |DO DIA DE )?(AMANHA|SEGUNDA|TERCA|QUARTA|QUINTA|SEXTA)/.test(t) && B.env && B.env.DB) {
    try {
      const { ehFeriado } = await import('../feriados.js');
      const hj = hojeSP(); let alvo = hj; const DIAS = { SEGUNDA: 1, TERCA: 2, QUARTA: 3, QUINTA: 4, SEXTA: 5 }, dS = Object.keys(DIAS).find((d) => t.includes(d));
      const prox = (d) => { const x = new Date(d + 'T12:00:00Z'); do { x.setUTCDate(x.getUTCDate() + 1); } while ([0, 6].includes(x.getUTCDay()) || ehFeriado(x.toISOString().slice(0, 10))); return x.toISOString().slice(0, 10); };
      if (/AMANHA/.test(t) || new Date(hj + 'T12:00:00Z').getUTCDay() === 0 || new Date(hj + 'T12:00:00Z').getUTCDay() === 6) alvo = prox(hj);
      if (dS) { let x = hj; for (let i = 0; i < 7 && new Date(x + 'T12:00:00Z').getUTCDay() !== DIAS[dS]; i++) x = prox(x); alvo = x; }
      const pp = papel === 'ceo' ? 'diretoria' : papel; let F = [], rc = null, nome = '';
      if (pp === 'vendedor' && rcaV) { F = [c.filial]; rc = [String(rcaV)]; nome = `${rcaV} - ${nome2(c.nome || '')}`; }
      else if (pp === 'diretoria') { F = filCit ? [filCit] : FILIAIS; nome = filCit || 'Brasil'; }
      else { const Ev = await carregaEscopo(B, esc), V = (Ev && Ev.vend) || []; F = [c.filial]; nome = (Ev && Ev.nome) || c.filial; if (pp === 'supervisor' || c.grupo) rc = V.map((v) => String(v.rca)); }
      const q = `SELECT r.filial, r.rca, r.cliente, r.nome, r.ult_compra, (SELECT 1 FROM cliente_focos f WHERE f.filial = r.filial AND f.id_cliente = r.cnpj AND f.tag LIKE '%RECORR%' LIMIT 1) rec FROM rota_planejada r WHERE r.dia = ? AND r.filial IN (${F.map(() => '?').join(',')})${rc ? ` AND r.rca IN (${rc.map(() => '?').join(',')})` : ''}`;
      const R0 = (await B.env.DB.prepare(q).bind(alvo, ...F, ...(rc || [])).all()).results || [];
      const dd = `${alvo.slice(8, 10)}/${alvo.slice(5, 7)}`, sem = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(alvo + 'T12:00:00Z').getUTCDay()];
      if (!R0.length) { const lidas = await B.env.DB.prepare(`SELECT COUNT(*) n FROM rota_planejada WHERE filial IN (${F.map(() => '?').join(',')}) AND dia >= ?`).bind(...F, hj).first().catch(() => null); return `🗓️ *Planejamento de ${sem} ${dd} — ${nome}*: ${lidas && lidas.n ? 'nenhuma visita planejada para esse dia no roteiro do CEVEN.' : 'a rota planejada desta filial ainda está sendo lida do CEVEN (em rodízio, a cada 15 min). Tente de novo em instantes.'}`; }
      const recN = R0.filter((x) => x.rec).length, L = [`🗓️ *Planejamento de ${sem} ${dd} — ${nome}*: *${N(R0.length)}* visitas · 🔄 *${N(recN)}* com TAG de recorrência`];
      if (pp === 'vendedor') { const hd = Date.parse(hj + 'T12:00:00Z'); L.push(''); R0.sort((a, b) => (b.rec || 0) - (a.rec || 0) || String(a.ult_compra || '').localeCompare(String(b.ult_compra || ''))).slice(0, 40).forEach((x, i) => { const dias = x.ult_compra ? Math.round((hd - Date.parse(x.ult_compra + 'T12:00:00Z')) / 864e5) : null; L.push(`${i + 1}. ${x.rec ? '🔄 ' : ''}${titulo(String(x.nome || '').toLowerCase()) || 'Cliente'} (#${x.cliente})${x.ult_compra ? ` · última compra ${x.ult_compra.slice(8, 10)}/${x.ult_compra.slice(5, 7)} (${dias} dias)` : ' · sem compra registrada'}`); }); if (R0.length > 40) L.push(`… e mais ${R0.length - 40}`); }
      else { const g = new Map(); for (const x of R0) { const k = pp === 'diretoria' && !filCit ? x.filial : x.rca; const o = g.get(k) || { n: 0, rec: 0 }; o.n++; if (x.rec) o.rec++; g.set(k, o); } L.push('', pp === 'diretoria' && !filCit ? '*Por filial:*' : '*Por vendedor (menos visitas primeiro):*'); [...g].sort((a, b) => (pp === 'diretoria' && !filCit ? b[1].n - a[1].n : a[1].n - b[1].n)).slice(0, 40).forEach(([k, o]) => L.push(`• ${k}: ${N(o.n)} visitas · 🔄 ${N(o.rec)}${!(pp === 'diretoria' && !filCit) && o.n < 20 ? ' · ⚠️ menos de 20' : ''}`)); }
      L.push('', '_Roteiro planejado do CEVEN (via gerentes) · 🔄 = TAG de recorrência do admin._');
      return L.join('\n');
    } catch (err) { /* segue */ }
  }
  // A2 · RECORRENCIA DE MES QUE JA FECHOU (22/11/2026, Vanessa/TCV 'recorrencias resgatadas em outubro' recebia a de HOJE): o GEROT so tem a lista do mes atual gravada
  { const mR0 = t.match(/\b(JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO)\b/);
    if (/RECORR/.test(t) && mR0) return `🔄 A *recorrência de ${titulo(mR0[1].toLowerCase())}* não está gravada: o GEROT guarda a lista da recorrência só do mês atual (novembro, desde a carga de 10/11).\n\nDe novembro eu tenho: peça *recorrência* (quem falta comprar e a meta de 80%).`; }
  // A3b · CLIENTES/PEDIDOS TRAVADOS DE UMA INDUSTRIA (22/11/2026, Maicon/TPH 'clientes travados por pendencia industria Leao' recebia o painel das industrias)
  if ((acima || (papel === 'vendedor' && rcaV)) && /TRAVAD|PENDENCIA|BLOQUEAD|CARTEIRA|PENDENTES?/.test(t) && /INDUSTRIA|FORNECEDOR|MARCA|\bDA [A-Z]{4,}\b|\bDE [A-Z]{4,}\b/.test(t) && !/\b\d{7,}\b/.test(t)) {
    try {
      const ind = await industriasCitadas(B, t);
      if (ind.length) {
        const pp = papel === 'ceo' ? 'diretoria' : papel; let e;
        if (pp === 'diretoria') e = { filiais: filCit ? [filCit] : FILIAIS, nome: filCit || 'Brasil', nacional: !filCit };
        else if (pp === 'vendedor') e = { filiais: [c.filial], nome: `${rcaV} - ${nome2(c.nome || '')}`, rcas: [String(rcaV)] };
        else { const Ev = await carregaEscopo(B, esc), V = (Ev && Ev.vend) || []; e = pp === 'gerente' ? { filiais: [c.filial], nome: (Ev && Ev.nome) || c.filial, rcas: c.grupo ? V.map((v) => String(v.rca)) : null } : { filiais: [c.filial], nome: (Ev && Ev.nome) || 'Equipe', rcas: V.map((v) => String(v.rca)) }; }
        const forn = ind.map((f) => String(f).replace(/^[A-Z]\s*-\s*/, '').replace(/#\d+/, '').trim());
        const r = await (await import('./respostas/gestao_gerot.js')).respCarteiraNivel(B, e, { papel: pp, modo: /BLOQUEAD/.test(t) ? 'bloq' : 'total', abrir: pp === 'diretoria' && !!filCit, forn });
        if (r) return r;
      }
    } catch (err) { /* segue */ }
  }
  // A3 · CARTEIRA E BLOQUEADOS POR NIVEL (Vitorio, 22/11/2026: 'carteira total' caia na industria 'Total Quimica' e 'carteira API' no resumo antigo)
  if ((acima || (papel === 'vendedor' && rcaV)) && (/\bCARTEIRA\b/.test(t) || /\bBLOQUEAD|BLOQUEIO (FINANCEIRO|COMERCIAL)/.test(t) || (papel === 'vendedor' && /TRAVAD|STATUS DOS PEDIDOS|MEUS PEDIDOS|PEDIDOS? (PENDENTES?|A FATURAR|LIBERADOS?|MONTADOS?)/.test(t))) && !/CARTEIRA DE CLIENTES?|QUANTOS CLIENTES|CLIENTES? (DA|NA) CARTEIRA|CLIENTES? BLOQUEAD|\b\d{7,}\b|POSITIVA|VISITAD|SEM COMPRA/.test(t)) {
    try {
      const pp = papel === 'ceo' ? 'diretoria' : papel;
      let e;
      if (pp === 'diretoria') e = { filiais: filCit ? [filCit] : FILIAIS, nome: filCit || 'Brasil', nacional: !filCit };
      else if (pp === 'vendedor') e = { filiais: [c.filial], nome: `${rcaV} - ${nome2(c.nome || '')}`, rcas: [String(rcaV)] };
      else { const Ev = await carregaEscopo(B, esc), V = (Ev && Ev.vend) || []; if (pp === 'supervisor' && !V.length) return '👥 Não encontrei vendedores na sua equipe na Gestão de Equipe, então não mostro a carteira da filial. Peça ao gerente para conferir a sua equipe.'; e = pp === 'gerente' ? { filiais: [c.filial], nome: (Ev && Ev.nome) || c.filial, rcas: c.grupo ? V.map((v) => String(v.rca)) : null } : { filiais: [c.filial], nome: (Ev && Ev.nome) || 'Equipe', rcas: V.map((v) => String(v.rca)) }; }
      const soB = /BLOQUEAD|BLOQUEIO/.test(t) && !/CARTEIRA TOTAL|STATUS|SITUAC/.test(t);
      const gg = await import('./respostas/gestao_gerot.js');
      let r = await gg.respCarteiraNivel(B, e, { papel: pp, modo: soB ? 'bloq' : 'total', tipo: /COMERCIA/.test(t) && !/FINANCEIR/.test(t) ? 'COMERC' : /FINANCEIR/.test(t) && !/COMERCIA/.test(t) ? 'FINANC' : null, abrir: pp === 'diretoria' && !!filCit }).catch(() => null);
      if (!r) r = await gg.respCarteiraNivel(B, e, { papel: pp, modo: soB ? 'bloq' : 'total', tipo: /COMERCIA/.test(t) && !/FINANCEIR/.test(t) ? 'COMERC' : /FINANCEIR/.test(t) && !/COMERCIA/.test(t) ? 'FINANC' : null, abrir: pp === 'diretoria' && !!filCit }).catch(() => null);
      return r || '⏳ Não consegui ler a Carteira Total do GEROT agora. Pergunte de novo em 1 minuto.';
    } catch (err) { /* segue */ }
  }
  // A4 · CURVA NEGATIVA DE UMA INDUSTRIA (bateria real 21/11: Gessandro 'curva negativa de Bonobon do setor 336', 'curva negativa da industria Leao'):
  //   GEROT Cliente x Industria: comprou a industria no mes passado e ainda nao comprou neste (sem faturado e sem carteira dela)
  if (/CURVA NEGATIVA|NAO COMPRARAM|NAO COMPROU|SEM COMPRA|FALTA(M)? POSITIVAR|QUEM FALTA|PARARAM DE COMPRAR/.test(t) && !/MARGE[MN]/.test(t) && !/\b\d{7,}\b/.test(t) && B.env && B.env.DB) {
    try {
      const ind = await industriasCitadas(B, t);
      if (ind.length) {
        const { respCurvaIndustria } = await import('./respostas/gestao_gerot.js');
        const mR = t.match(/\b(?:VENDEDORA?|RCA|SETOR|COD(?:IGO)?)\s*(\d{1,5})\b/);
        let e;
        if (papel === 'vendedor' && c.rca) e = { filiais: [c.filial], rca: String(c.rca), nome: `${c.rca} - ${nome2(c.nome || '')}` };
        else if (mR) e = { filiais: filCit ? [filCit] : (papel === 'diretoria' || papel === 'ceo') ? FILIAIS : [c.filial], rca: mR[1], nome: `setor ${mR[1]}` };
        else if ((papel === 'diretoria' || papel === 'ceo' || papel === 'gerente') && /\bSUPERVISORA?\s*(\d{1,4})\b/.test(t)) {   /* 22/11/2026: 'curva negativa bonobon supervisor 16' respondia o Brasil */
          const sc = t.match(/\bSUPERVISORA?\s*(\d{1,4})\b/)[1], Fx = papel === 'gerente' ? [c.filial] : filCit ? [filCit] : FILIAIS;
          const { results: SV } = await B.env.DB.prepare(`SELECT DISTINCT filial, rca, supervisor FROM gerot_vendedor_mes WHERE mes = ? AND cod_sup = ? AND filial IN (${Fx.map(() => '?').join(',')})`).bind(hojeSP().slice(0, 7), sc, ...Fx).all();
          const Fs = [...new Set((SV || []).map((x) => x.filial))];
          e = (SV || []).length ? { filiais: Fs, rcas: SV.map((x) => String(x.rca)), nome: `Equipe ${sc} - ${nome2(String(SV[0].supervisor || '').replace(/^\s*\d+\s*-\s*/, ''))}${Fs.length === 1 ? ' (' + Fs[0] + ')' : ''}` } : { filiais: Fx, nome: 'Brasil', nacional: true };
        }
        else if (papel === 'diretoria' || papel === 'ceo') e = { filiais: filCit ? [filCit] : FILIAIS, nome: filCit || 'Brasil', nacional: !filCit };
        else { const Ev = await carregaEscopo(B, esc), V = (Ev && Ev.vend) || []; e = papel === 'gerente' && !c.grupo ? { filiais: [c.filial], nome: c.filial } : { filiais: [c.filial], nome: (Ev && Ev.nome) || 'Equipe', rcas: V.map((v) => String(v.rca)) }; }
        // 01/12/2026 (Vitorio: 'compraram Mondelez em outubro e nao compraram em novembro'): mes citado manda; com dois meses, vale o mais recente (base = o anterior a ele)
        { const NMc = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'], ano = hojeSP().slice(0, 4), mesH = hojeSP().slice(0, 7);
          const ms = NMc.map((n, i) => new RegExp('\\b' + n + '\\b').test(t) ? (i + 1 > Number(mesH.slice(5)) ? String(Number(ano) - 1) : ano) + '-' + String(i + 1).padStart(2, '0') : null).filter(Boolean).sort();
          if (ms.length) e = { ...e, mes: ms[ms.length - 1] }; }
        const r = await respCurvaIndustria(B, e, ind); if (r) return r;
      }
    } catch (err) { /* segue o roteamento normal */ }
  }
  // A7 · CONTESTACAO do dado (sem pedir outro dado) — confirma, registra e pergunta o que esperava; nunca devolve card
  if (/\b(ESTAO ERRAD[OA]S|NAO TEM (O )?(PQ|PORQUE|POR QUE)|E DO CANAL|NAO TEM O KPI|COMPRA E CENTRALIZADA|INFORMACAO .{0,30}INCORRET[OA]|ESTA INCORRET[OA]|TA DE BRINCADEIRA|DE BRINCADEIRA|NAO PROCEDE|NAO CONFERE|NAO E ISSO|NAO FOI ISSO( QUE)?( EU)? (PERGUNTEI|PEDI)|ESTA ERRAD[OA]|TA ERRAD[OA]|DADO ERRADO|NUMERO ERRADO|INFORMACAO ERRADA|UMA MERDA|CAGADA|RESPONDEU (PRA|PARA) .{1,40} DE UM JEITO|RESPONDEU ERRADO|NAO BATE)\b/.test(t) && !/\?\s*$/.test(t)) {
    if (!B.seco) try { await B.env.DB.prepare('INSERT INTO bot_sugestoes (celular, nome, papel, filial, texto, sobre) VALUES (?,?,?,?,?,?)').bind(c.celular || '', c.nome || '', papel, c.filial || '', t.slice(0, 1000), 'contestacao').run(); } catch (e) { /* segue */ }
    return `Entendi, ${nome2(c.nome || '').split(' ')[0] || ''}. Registrei para conferir. Me diz em uma linha o que você esperava ver (ex.: "quero os clientes sem compra da rota de hoje") que eu respondo certo.`;
  }
  // A2 · MENU de outro papel (diretoria pedindo "menu do supervisor")
  if (/^\W*(MENU|MENU DO JOTA|MENU JOTA|JOTA MENU|O MENU)\W*$/.test(t)) {   // 17/11/2026 (bateria real: 'Menu do jota' vinha vazio ou com card)
    const LM = await import('./respostas/liga_mix.js');
    if (papel === 'vendedor' && LM.respMenuVendedor) return LM.respMenuVendedor(c);
    if (papel === 'supervisor' && LM.respMenuSupervisor) return LM.respMenuSupervisor(c);
  }
  if (acima && /^\W*MENU\s+(DO|DA|DE)\s+(SUPERVISOR|SUPERVISORA)\W*$/.test(t)) { const { respMenuSupervisor } = await import('./respostas/liga_mix.js'); return respMenuSupervisor({ ...c, papel: 'supervisor' }); }
  if (acima && /^\W*MENU\s+(DO|DA|DE)\s+(VENDEDOR|VENDEDORA)\W*$/.test(t)) { const { respMenuVendedor } = await import('./respostas/liga_mix.js'); return respMenuVendedor({ ...c, papel: 'vendedor' }); }

  // B1/A1 · MATINAL ou BOM DIA DE ALGUEM (diretoria/gerente: "matinal Yasmin de TCA", "bom dia da Brenda de TPA")
  const mPess = t.match(/^\W*(MATINAL|BOM DIA|BOA TARDE|BOA NOITE)\s+(D[AOE]S?\s+)?(.+?)\W*$/);
  if (acima && mPess && !/^(EQUIPE|TIME|FILIAL|BRASIL|HOJE|JOTA)\b/.test(mPess[3]) && mPess[3].replace(FIL_RX, '').trim().length >= 3) {
    const r = await achaPessoaTolerante(B, mPess[3], filCit);
    if (r && r.varios) return `Encontrei mais de uma pessoa com esse nome: ${r.varios.map((x) => x.tipo === 'sup' ? `supervisor *${titulo(x.alvo)}* (${x.filial})` : `*${vn(x.alvo)}* (${x.filial})`).join(' · ')}. Repita com a filial.`;
    if (r && r.outraFilial) { /* citou a filial errada: responde a pessoa certa e avisa */ }
    if (r && (r.tipo === 'sup')) {
      const nomeSup = typeof r.alvo === 'object' ? (r.alvo.nome || '') : r.alvo, fl = r.filial || filCit || (r.E.vend.find((v) => sem(v.supervisor) === sem(nomeSup)) || {}).filial;
      const Es = await escopoSupervisor(B, nomeSup, fl);
      // 18/11/2026: "bom dia do <supervisor>" = o mesmo bom dia consolidado que ele recebe; "matinal do <supervisor>" = os cards da reuniao
      if (/BOM DIA|BOA TARDE|BOA NOITE/.test(mPess[1])) { const V = (Es && Es.vend) || []; const r2 = await (await import('./respostas/bomdia_gestao.js')).respBomDiaGestao(B, 'supervisor', { nome: Es.nome, filiais: [fl], supCod: (V.find((v) => v.supCod) || {}).supCod || null, rcas: V.map((v) => String(v.rca)), primeiro: '' }).catch(() => null); if (r2) return (r.outraFilial ? `_${titulo(nomeSup)} é da ${fl}, não da ${r.outraFilial}._\n\n` : '') + `👤 *Como ${titulo(nomeSup)} vê:*\n\n` + r2; }
      const { respMatinal } = await import('./respostas/gestao.js');
      const txt = await respMatinal(B, Es);
      if (txt) return (r.outraFilial ? `_${titulo(nomeSup)} é da ${fl}, não da ${r.outraFilial}._\n\n` : '') + txt;
    }
    if (r && r.tipo === 'vend') {
      const v = r.alvo, cv = { nome: v.nome, papel: 'vendedor', filial: v.filial, rca: String(v.rca), celular: c.celular };
      const Ev = await carregaEscopo(B, { nome: v.nome, filiais: [v.filial], grupo: null, supervisor: null, rca: String(v.rca), nacional: false });
      const h = HORA(), mo = /MATINAL|BOM DIA/.test(mPess[1]) && h < 11 ? 'plano' : h < 15 ? 'meio' : 'fechamento';
      const m = await (await MO()).respMomento(B, cv, Ev, mo);
      if (m && m.texto) return (r.outraFilial ? `_${vn(v)} é da ${v.filial}, não da ${r.outraFilial}._\n\n` : '') + `👤 *Como ${vn(v)} vê:*\n\n` + m.texto.replace(/\n〔M:\w+〕/, '');
    }
    if (!r && /^MATINAL/.test(mPess[1])) return `🔎 Não achei *${titulo(mPess[3].replace(FIL_RX, '').trim().toLowerCase())}*${filCit ? ` na ${filCit}` : ''}. Confere o nome (ex.: "matinal Yasmim de TCA") ou mande o código do supervisor.`;
  }
  // G2 · PROSPECCAO DE ALGUEM (Vitorio, 17/11/2026: "por que nao ta buscando os prospects / prospeccao do Vinicius de TCA?" — virava o card do vendedor)
  const mPro = t.match(/^\W*(?:PROSPEC\w*|PROSPECT\w*|CADASTROS? NOVOS?|PONTOS? (?:PARA|PRA) PROSPECTAR)\s+(?:D[AOE]S?\s+)?(.+?)\W*$/);
  if (acima && mPro && mPro[1].replace(FIL_RX, '').replace(/\b(DE|DA|DO|EM|NA|NO)\b/g, '').trim().length >= 3) {
    const r = await achaPessoaTolerante(B, mPro[1], filCit);
    if (r && r.varios) return `Encontrei mais de uma pessoa com esse nome: ${r.varios.map((x) => x.tipo === 'sup' ? `supervisor *${titulo(x.alvo)}* (${x.filial})` : `*${vn(x.alvo)}* (${x.filial})`).join(' · ')}. Repita com a filial (ex.: "prospecção Vinicius de TCA").`;
    if (r && r.tipo === 'vend') return (r.outraFilial ? `_${vn(r.alvo)} é da ${r.alvo.filial}, não da ${r.outraFilial}._\n\n` : '') + await prospectsDoVendedor(B, r.alvo);
    if (r && r.tipo === 'sup') {
      const nomeSup = typeof r.alvo === 'object' ? (r.alvo.nome || '') : r.alvo, fl = r.filial || filCit;
      const { respProspectsEquipe } = await import('./respostas/segmentos_pastas.js'); return respProspectsEquipe(B, await escopoSupervisor(B, nomeSup, fl));
    }
    if (!r) return `🔎 Não achei *${titulo(mPro[1].replace(FIL_RX, '').trim().toLowerCase())}*${filCit ? ` na ${filCit}` : ''}. Confere o nome (ex.: "prospecção Vinicius de TCA").`;
  }
  // B2 · "BOM DIA" DE QUEM ESCREVE = o comeco do dia dele, o MESMO que a diretoria recebe em "bom dia da Tamara" (17/11/2026, auditoria por papel:
  // a Tamara mandava "bom dia" e recebia o menu). O menu continua a um "menu" de distancia.
  if (/^\W*(BOM DIA|BOA TARDE|BOA NOITE|OI|OLA|E AI)(\s+JOTA)?\W*$/.test(t)) {
    const h = HORA(), mo = h < 11 ? 'plano' : h < 15 ? 'meio' : 'fechamento', rodMenu = '\n\n📋 Digite *menu* para ver tudo o que eu respondo.';
    if (papel === 'vendedor' && rcaV) { const Ev = await carregaEscopo(B, esc); const m = await (await MO()).respMomento(B, c, Ev, mo).catch(() => null); if (m && m.texto) return m.texto + rodMenu; }
    // 18/11/2026 (Vitorio: "pq nao temos o mesmo bom dia cascateado? supervisor / gerente / diretoria... o que um CEO diria?"): bom dia consolidado
    // do nivel de quem pergunta (matinal continua sendo os cards da reuniao)
    if (papel === 'supervisor' || papel === 'gerente' || papel === 'diretoria' || papel === 'ceo') {
      const { respBomDiaGestao } = await import('./respostas/bomdia_gestao.js');
      let r = null;
      if (papel === 'supervisor') { const Ev = await carregaEscopo(B, esc), V = (Ev && Ev.vend) || []; r = await respBomDiaGestao(B, 'supervisor', { nome: Ev && Ev.nome || 'Equipe', filiais: [c.filial], supCod: (V.find((v) => v.supCod) || {}).supCod || null, rcas: V.map((v) => String(v.rca)), primeiro: c.nome }).catch(() => null); }
      else if (papel === 'gerente') r = await respBomDiaGestao(B, 'gerente', { nome: c.filial + (c.grupo ? ' · ' + titulo(String(c.grupo).toLowerCase()) : ''), filiais: [c.filial], grupo: c.grupo || null, primeiro: c.nome }).catch(() => null);   /* 23/11/2026: gerente de grupo (MCD/TPH) ve o grupo dele */
      else r = await respBomDiaGestao(B, 'diretoria', { nome: 'Brasil — 11 filiais', filiais: FILIAIS, primeiro: c.nome }).catch(() => null);
      if (r) return r;
    }
  }
  // D1 · "QUANTO VENDI HOJE" do proprio vendedor = o dia dele (Clube), nunca o card do mes (auditoria 17/11/2026: R05 periodo trocado)
  if (papel === 'vendedor' && rcaV && /\b(QUANTO|O QUE)\b.*\bVENDI\b.*\bHOJE\b|\bMINHAS? VENDAS? (DE |DO )?(HOJE|DIA)\b|\bVENDAS? (DE |DO )?(HOJE|DIA)\b|\bVENDAS?\b.*\bHOJE\b|\bMEU DIA\b|^\W*HOJE\W*$/.test(t)) {
    const Ev = await carregaEscopo(B, esc), v = Ev && Ev.vend && Ev.vend[0];
    if (v) { const { respDiaVendedor } = await import('./respostas/resumo.js'); const r = await respDiaVendedor(B, Ev, v).catch(() => null); if (r) return r; }
  }
  // G4 · ONDE ESTA / ROTA DE HOJE / VISITAS DE ALGUEM (Vitorio, 17/11/2026: "onde esta a Fernanda de TSJ" veio o card do mes e "rota dela hoje" virou a filial;
  // "gostei muito mais da resposta" do Cleverson = visitas com horario e motivo). "dela/dele" = a pessoa da pergunta anterior.
  if (acima && /\b(ONDE (ESTA|TA|ANDA|FICA|SE ENCONTRA)|LOCALIZA\w*|ROTA (DE HOJE )?(D[AOE]|DELA|DELE)|VISITAS? (DE HOJE )?(D[AOE]|DELA|DELE)|QUEM (ELA|ELE) VISITOU)\b/.test(t) && !/\b(EQUIPE|FILIAL|TIME|BRASIL)\b/.test(t)) {
    let v = null;
    if (/\b(ELA|ELE|DELA|DELE)\b/.test(t)) {
      const { pessoaVendedoraAnterior } = await import('./entende.js');
      const Eb = await carregaEscopo(B, (papel === 'diretoria' || papel === 'ceo') ? { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true } : esc);
      const pa = pessoaVendedoraAnterior(Eb, info.anteriores || []); if (pa) v = pa.alvo;
    }
    if (!v) { const r = await achaPessoaTolerante(B, t.replace(/\b(ONDE|ESTA|TA|ANDA|FICA|SE|ENCONTRA|AGORA|LOCALIZACAO|LOCALIZA|ROTA|VISITAS?|DE|DA|DO|HOJE|QUEM|VISITOU)\b/g, ' ').replace(/\s+/g, ' ').trim(), filCit).catch(() => null);
      if (r && r.varios) return `Encontrei mais de uma pessoa: ${r.varios.map((x) => x.tipo === 'sup' ? `supervisor *${titulo(x.alvo)}* (${x.filial})` : `*${vn(x.alvo)}* (${x.filial})`).join(' · ')}. Repita com a filial.`;
      if (r && r.tipo === 'vend') v = r.alvo; }
    if (v) { const { respOndeEsta } = await MO(); return respOndeEsta(B, v); }
  }
  // D2b · VARIOS ASSUNTOS NUMA MENSAGEM SO (17/11/2026, Sebastian TPA 315: "faturamento, a faturar, positivando, devolucao, rota do mes" virou a lista de pedidos):
  // 2 ou mais indicadores do mes = o card "como estou" (o item 1 do menu), que traz todos eles
  if (papel === 'vendedor' && rcaV && info.interno) {
    const temas = [/FATURAMENTO|FATURADO\b/, /A FATURAR|PENDENTE|CARTEIRA/, /POSITIVA/, /DEVOLU/, /ROTA DO MES|VISITAS DO MES/, /\bMETAS?\b/].filter((re) => re.test(t)).length;
    if (temas >= 2 && !/\b\d{7,}\b/.test(t)) return info.interno('como estou');
  }
  // B1 · MATINAL do proprio vendedor = o plano do dia dele (o mesmo do "bom dia"), nunca a matinal antiga do "ontem 13/11"
  if (papel === 'vendedor' && rcaV && /^\W*(MINHA\s+)?MATINAL\W*$/.test(t)) {
    const Ev = await carregaEscopo(B, esc); const m = await (await MO()).respMomento(B, c, Ev, HORA() < 11 ? 'plano' : HORA() < 15 ? 'meio' : 'fechamento');
    if (m && m.texto) return m.texto;
  }

  // E5 · VISITADOS HOJE E 30+ DIAS SEM COMPRAR (Vitorio, 17/11/2026: "o cara visitou o cliente, nao compra a 30 dias e vamos fazer o que com isso?")
  if (acima && /VISITAD\w* SEM COMPRA|VISITOU E NAO COMPR|30\+? DIAS SEM COMPRA/.test(t)) {
    const fil = filCit || (papel === 'gerente' ? c.filial : null);
    const E = await carregaEscopo(B, fil ? { nome: fil, filiais: [fil], grupo: null } : (papel === 'diretoria' || papel === 'ceo') ? { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true } : esc);
    const { respVisitadosSemCompra } = await import('./respostas/rota.js'); const r = await respVisitadosSemCompra(E, B); if (r) return r;
  }
  // H3 · FILIAL x INDUSTRIA (Rudinei, 12-13/11/2026)
  if ((papel === 'diretoria' || papel === 'ceo') && /FILIAL\s*(X|×|POR|E)\s*INDUSTRIA|INDUSTRIAS?\s*(X|×|POR|DE)\s*(CADA\s+)?FILIA|POR INDUSTRIA (DE|EM) CADA FILIAL|INDUSTRIA DE CADA FILIAL|CADA FILIAL POR INDUSTRIA/.test(t)) {
    const { respFilialXIndustria } = await import('./respostas/gestao_gerot.js'); const r = await respFilialXIndustria(B, null).catch(() => null); if (r) return r;
  }
  // H2 · GRUPO DE GERENTE (21/11/2026, Rudinei: "me passe a venda do Vagner de TPH" devolvia a filial inteira): TPH e MCD sao divididas por gerente no
  // campo 'grupo' da Gestao de Equipe. Citou o grupo = a MESMA resposta que o gerente daquele grupo recebe (base unica).
  if ((papel === 'diretoria' || papel === 'ceo') && !info.dentroGrupo) {
    try {
      const M = await B.mostra(); const grupos = new Map();
      for (const [k, L] of Object.entries((M && M.filiais) || {})) for (const v of L || []) if (v.grupo) grupos.set(sem(v.grupo), { fil: k.split('_')[0], g: v.grupo });
      // grupo so com 'grupo'/'gerente' na frase ou colado na filial ('do Vagner de TPH'): 'Fabio' tambem e nome de vendedor
      const gk = [...grupos.keys()].find((g) => g.length >= 4 && (!filCit || grupos.get(g).fil === filCit) && (new RegExp('\\b(GRUPO|GERENTE)\\s+(D[OAE]\\s+)?' + g + '\\b').test(t) || new RegExp('\\b' + g + '\\s+(DE|DA|DO|EM|NA|NO)\\s+' + grupos.get(g).fil + '\\b').test(t) || new RegExp('\\b' + g + '\\s+' + grupos.get(g).fil + '\\b').test(t) || new RegExp('\\b' + grupos.get(g).fil + '\\s+(D[OAE]|DO GERENTE|DO GRUPO)\\s+' + g + '\\b').test(t)));   // 21/11: 'TPA do Radke'
      if (gk) {
        const { fil, g } = grupos.get(gk); const { respostaPronta } = await import('./entende.js');
        const q = t.replace(new RegExp('\\b(D[OAE]\\s+)?(GRUPO\\s+)?(GERENTE\\s+)?' + gk + '\\b', 'g'), ' ').replace(FIL_RX, ' ').replace(/\s+/g, ' ').trim();
        const r = await respostaPronta({ ...B, _semIntencaoGrupo: true }, { ...c, papel: 'gerente', filial: fil, grupo: g }, /VENDEDOR|SUPERVISOR|INDUSTRI|POSITIV|ZERAD|DEVOLU|CORTE|JUSTIFIC/.test(q) ? q : 'como está a filial', []);
        if (r) return `👔 *Grupo ${titulo(String(g).toLowerCase())} — ${fil}* _(o que o gerente do grupo vê)_\n\n` + String(r);
      }
    } catch (e) { /* segue */ }
  }
  // H1 · VENDEDOR PELO NOME QUE NAO ESTA NA GESTAO DE EQUIPE (21/11/2026, Rudinei: "venda do Paulo Cholet vendedor de TPA" abriu o 163 - Paulo Brites;
  // o Cholet e o 1194, que esta no GEROT e nao na Gestao). So quando NENHUM vendedor da Gestao tem todos os nomes citados e o GEROT tem exatamente um.
  if (acima && B.env && B.env.DB) {
    const mN = t.match(/\b(?:VENDA|VENDAS|RESULTADO|COMO ESTA|COMO TA|META|NUMEROS?)\s+(?:D[OAE]S?\s+)?(?:VENDEDORA?\s+)?([A-Z]{3,}(?:\s+[A-Z]{3,}){1,3})/);
    const toks = mN ? mN[1].split(/\s+/).filter((w) => w.length >= 4 && !/^(VENDEDORA?|FILIAL|HOJE|MES|BRASIL|TODOS?|EQUIPE|GRUPO|SUPERVISOR|GERENTE|INDUSTRIAS?)$/.test(w) && !FIL_RX.test(w)) : [];
    if (toks.length >= 2) {
      const filN = filCit || ((papel === 'gerente' || papel === 'supervisor') ? String(c.filial || '') : '');
      const Eg = await carregaEscopo(B, filN ? { nome: filN, filiais: [filN], grupo: null } : { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true }).catch(() => null);
      const naGestao = Eg && [...(Eg.vend || []), ...(Eg.ocultos || [])].some((v) => toks.every((tk) => sem(v.nome).includes(tk)));
      if (Eg && !naGestao) {
        let G = []; try { G = (await B.env.DB.prepare(`SELECT filial, rca, MAX(vendedor) nome, SUM(json_extract(dados, '$."Meta (R$)"')) m, SUM(json_extract(dados, '$."Faturado líquido (R$)"')) f, SUM(json_extract(dados, '$."Carteira pendente (R$)"')) p, SUM(json_extract(dados, '$."Positivação (filial + CNPJ)"')) pos, SUM(json_extract(dados, '$."Meta de positivação"')) mp FROM gerot_vendedor_mes WHERE mes = ?${filN ? ' AND filial = ?' : ''} AND ${toks.map(() => 'UPPER(vendedor) LIKE ?').join(' AND ')} GROUP BY filial, rca`).bind(hojeSP().slice(0, 7), ...(filN ? [filN] : []), ...toks.map((tk) => '%' + tk + '%')).all()).results || []; } catch (e) { G = []; }
        if (G.length === 1) {
          const x = G[0], m = Number(x.m) || 0, f = Number(x.f) || 0, p = Number(x.p) || 0;
          return [`🧑‍💼 *${x.rca} - ${titulo(String(x.nome || '').replace(/^\s*\d+\s*-\s*/, '').toLowerCase())}* — ${x.filial}`,
            `💰 Faturado *${R$(f)}*${p ? ` + pendente ${R$(p)}` : ''}${m ? ` de ${R$(m)} → *${((f + p) / m * 100).toFixed(1).replace('.', ',')}%* da meta (faturado + carteira)` : ' · sem meta no GEROT'}`,
            ...(Number(x.mp) ? [`👥 Positivação: ${N(x.pos)} de ${N(Math.ceil(Number(x.mp)))}`] : []),
            '', '⚠️ _Este vendedor está no GEROT mas não está na Gestão de Equipe: por isso não aparece nas listas, na TV nem na Liga. Se ele é da equipe, inclua-o na Gestão de Equipe._'].join(String.fromCharCode(10));
        }
      }
    }
  }
  // H00 · QUANTO FALTA PARA A META, SIMPLES (Vitorio, 22/12/2026, print do Rudinei: 'tem hora que precisamos ser mais simples'):
  // diretoria = uma linha por filial; gerente (ou diretoria citando a filial) = uma linha por supervisor. Falta e % (faturado + carteira). So isso.
  if ((papel === 'diretoria' || papel === 'ceo' || papel === 'gerente') && /QUANTO FALTA|O QUE FALTA|FALTA (PARA|PRA) (A |BATER |CHEGAR |CHEGARMOS )?(A |NA )?META|FALTA DA META|DELTA DA META/.test(t) && !/POR DIA|VENDEDOR|\bRCA\b|POSITIV|RECORR|INDUSTRI|\bMIX\b|CLIENTE|HOJE|ONTEM/.test(t)) {
    try {
      const { respFaltaMeta } = await import('./respostas/simples.js');
      const fil0 = papel === 'gerente' ? String(c.filial || '') : filCit;
      let rcas = null; if (papel === 'gerente' && c.grupo) { const E0 = await carregaEscopo(B, esc); rcas = [...(E0.vend || []), ...(E0.ocultos || [])].map((v) => String(v.rca)); }
      const r = await respFaltaMeta(B, fil0 ? { filial: fil0, rcas, nome: papel === 'gerente' && esc ? esc.nome : fil0 } : { nacional: true });
      if (r) return r;
    } catch (e) { /* segue a cadeia */ }
  }
  // H0 · VENDEDORES DE UMA FILIAL / DA EQUIPE (21/11/2026, Rudinei: "me passe a venda dos vendedores de TPA" e "TPA por vendedor" devolviam o card da filial)
  if (acima && /\b(POR VENDEDOR|VENDEDORES|CADA VENDEDOR|TODOS OS VENDEDORES)\b/.test(t) && !/JUSTIFICATIV|DEVOLU|CORTE|POSITIV|ADERENCIA|VISITA|ZERAD|RANKING|LIGA|CARTEIRA|MOTIVO|QUANTOS|INDUSTRI|MARGEM|SEM COMPRA|NAO COMPR|PEDI|BLOQUE/.test(t) && (filCit || papel === 'gerente' || papel === 'supervisor')) {
    // 21/11/2026 (Vitorio: "quem te disse para fazer isso?"): TODOS os vendedores do GEROT no escopo, com e sem meta — a soma e o total da filial/equipe
    const fil0 = filCit || String(c.filial || '');
    if (fil0 && B.env && B.env.DB) {
      let sup0 = null, rcas0 = null;
      if (papel === 'supervisor' || (papel === 'gerente' && c.grupo)) { const E0 = await carregaEscopo(B, esc); if (papel === 'supervisor') sup0 = ((E0.vend || []).find((v) => v.supCod) || {}).supCod || null; if (!sup0) rcas0 = [...(E0.vend || []), ...(E0.ocultos || [])].map((v) => String(v.rca)); }
      const mes0 = hojeSP().slice(0, 7), K = (k) => `SUM(json_extract(dados, '$."${k}"'))`;
      let W = 'mes = ? AND filial = ?', bnd = [mes0, fil0];
      if (sup0) { W += ' AND cod_sup = ?'; bnd.push(String(sup0)); } else if (rcas0 && rcas0.length) { W += ` AND rca IN (${rcas0.map(() => '?').join(',')})`; bnd.push(...rcas0); }
      let G0 = []; try { G0 = (await B.env.DB.prepare(`SELECT rca, MAX(vendedor) nome, ${K('Meta (R$)')} m, ${K('Faturado líquido (R$)')} f, ${K('Carteira pendente (R$)')} p FROM gerot_vendedor_mes WHERE ${W} GROUP BY rca`).bind(...bnd).all()).results || []; } catch (e) { G0 = []; }
      G0 = G0.filter((x) => Number(x.m) || Number(x.f) || Number(x.p));
      if (G0.length) {
        // 21/12/2026 (Vitorio: 'ja falei 500 x para pegar o fat + cart'): % da meta = (faturado + carteira) / meta; 'piores' = do menor para o maior; 'N piores/melhores' corta em N
        const pc0 = (x) => (Number(x.m) > 0 ? ((Number(x.f) || 0) + (Number(x.p) || 0)) / Number(x.m) * 100 : null);
        const piores0 = /PIOR|MENOR|ABAIXO|MAIS ATRAS/.test(t), qN0 = Number((t.match(/\bTOP (\d{1,2})\b|\b(\d{1,2}) (?:MELHORES|PIORES|MAIORES|MENORES)\b/) || []).slice(1).find(Boolean)) || 0;
        G0.sort((a, b) => piores0 ? ((pc0(a) ?? 1e9) - (pc0(b) ?? 1e9) || (Number(a.f) || 0) - (Number(b.f) || 0)) : ((pc0(b) ?? -1) - (pc0(a) ?? -1) || (Number(b.f) || 0) - (Number(a.f) || 0)));
        const fat = G0.reduce((a, x) => a + (Number(x.f) || 0), 0), meta = G0.reduce((a, x) => a + (Number(x.m) || 0), 0), pend = G0.reduce((a, x) => a + (Number(x.p) || 0), 0);
        // 08/12/2026 (Vitorio): oculto na Gestao sai da lista, mas a venda dele fica no total acima
        let ocu0 = new Set(); try { const Eo = await carregaEscopo(B, esc); ocu0 = new Set((Eo.ocultos || []).map((v) => String(v.rca))); } catch (e) { ocu0 = new Set(); }
        G0 = G0.filter((x) => !ocu0.has(String(x.rca)));
        const nomeE = sup0 || (rcas0 && rcas0.length) ? `Equipe ${titulo(String(c.supervisor || c.nome || '').toLowerCase()).split(' ').slice(0, 2).join(' ')} (${fil0})` : fil0;
        const L = [`👥 *Vendedores — ${nomeE}* · ${N(G0.length)}${piores0 ? ' — piores primeiro' : ''}`, `Total: faturado *${R$(fat)}* + carteira ${R$(pend)} de ${R$(meta)} → *${meta ? ((fat + pend) / meta * 100).toFixed(1).replace('.', ',') : '—'}%*`, '_% da meta = faturado + carteira (GEROT)_', ''];
        if (qN0) G0 = G0.slice(0, qN0);
        G0.forEach((x, i) => { const pp = pc0(x); L.push(`${i + 1}. ${x.rca} - ${titulo(String(x.nome || '').replace(/^\s*\d+\s*-\s*/, '').toLowerCase()).split(' ').slice(0, 2).join(' ')} — ${pp == null ? '_sem meta_' : '*' + pp.toFixed(1).replace('.', ',') + '%*'} · ${R$(x.f)}${Number(x.m) ? ' de ' + R$(x.m) : ''}${Number(x.p) ? ` · pend. ${R$(x.p)}` : ''}`); });
        L.push('', '_Peça "vendedor <nome>" para abrir um deles._');
        return L.join(String.fromCharCode(10));
      }
    }
  }
  // H · GESTAO PELO GEROT E PELO CLUBE (18/11/2026: perguntas de Vitorio, Evandro Servat e Paulo Micheleto) — escopo de quem pergunta
  if (acima) {
    const G = () => import('./respostas/gestao_gerot.js');
    const escG = async () => {
      if (papel === 'diretoria' || papel === 'ceo') return { filiais: filCit ? [filCit] : FILIAIS, nome: filCit || 'Brasil', nacional: !filCit };
      const Ev = await carregaEscopo(B, esc), V = (Ev && Ev.vend) || [];
      // 23/11/2026: grupo/equipe = Gestao de Equipe (config_equipe_soberana), inclusive quem nao esta na leitura do CEVEN
      const { rcasGrupoGestao, rcasEquipeGestao } = await import('./escopo.js'), un = (L) => [...new Set(L.map((r) => String(Number(r))))];
      if (papel === 'gerente') return { filiais: [c.filial], nome: Ev && Ev.nome || c.filial, grupo: c.grupo || null, rcas: c.grupo ? un(V.map((v) => v.rca).concat(await rcasGrupoGestao(B, c.filial, c.grupo))) : null };
      return { filiais: [c.filial], nome: Ev && Ev.nome || 'Equipe', rcas: un(V.map((v) => v.rca).concat(V[0] ? await rcasEquipeGestao(B, c.filial, V[0].supervisor) : [])), supCod: (V.find((v) => v.supCod) || {}).supCod || null };
    };
    // margem: so diretoria e gerente (Evandro, 18/11: "disponibilizar apenas para diretoria e gerentes")
    if (/\bMARGE[MN]/.test(t) && !/CURVA NEGATIVA|MARGE[MN] NEGATIVA|HISTOGRAMA|\bDRE\b/.test(t) && (papel === 'diretoria' || papel === 'ceo' || papel === 'gerente')) { const e = await escG(); const r = await (await G()).respMargemGerot(B, e.filiais, e.nome, e.rcas).catch(() => null); if (r) return r; }
    // percentual de atingimento por filial (Micheleto, 17/11: virava texto generico da IA)
    if ((papel === 'diretoria' || papel === 'ceo') && /ATINGIMENTO|PERCENTUAL (DA META|DE META|DE ATINGIMENTO)|% DA META/.test(t) && !filCit) { const { respBrasilGerot } = await import('./respostas/gerot_painel.js'); const r = await respBrasilGerot(B, null).catch(() => null); if (r) return r; }
    // carteira por status / motivo (Micheleto, 18/11: "bloqueio financeiro, bloqueio comercial e todos os outros motivos")
    // 22/11/2026 (Vitorio: "Pedidos pendentes" caiu na lista velha do CEVEN, parada em 13/11): pendente/liberado/em aberto/a faturar tambem vem da Carteira Total do GEROT
    if (((/CARTEIRA|PEDIDOS? (EM CARTEIRA|PENDENTES?|BLOQUEAD)|BLOQUEIO (FINANCEIRO|COMERCIAL)/.test(t) && /STATUS|MOTIVO|BLOQUE|ABERT|SITUACAO/.test(t)) || /PEDIDOS? (PENDENTES?|LIBERADOS?|MONTADOS?|EM ABERTO|ABERTOS|A FATURAR|NAO FATURADOS?)|\bBLOQUEADOS?\b/.test(t)) && !/\b\d{7,}\b/.test(t) && !/CLIENTES? BLOQUEAD/.test(t)) { const e = await escG(); const soB = /BLOQUEAD|BLOQUEIO/.test(t) && !/STATUS|CARTEIRA|TODOS OS (STATUS|MOTIVOS)|OUTROS MOTIVOS|SITUACAO/.test(t); /* 22/11/2026 (Vitorio): carteira e bloqueados por nivel, sempre R$ + quantidade */ const pp = papel === 'ceo' ? 'diretoria' : papel; const gg = await G(); const opts = { papel: pp, modo: soB ? 'bloq' : 'total', tipo: /COMERCIA/.test(t) && !/FINANCEIR/.test(t) ? 'COMERC' : /FINANCEIR/.test(t) && !/COMERCIA/.test(t) ? 'FINANC' : null, abrir: pp === 'diretoria' && !!filCit }; let r = await gg.respCarteiraNivel(B, e, opts).catch(() => null); if (!r) r = await gg.respCarteiraNivel(B, e, opts).catch(() => null); return r || '⏳ Não consegui ler a Carteira Total do GEROT agora. Pergunte de novo em 1 minuto.'; }
    // quem pediu / pedidos por vendedor (Clube: pedido colocado) — 22/11/2026
    if (/QUEM (PEDIU|VENDEU|FEZ PEDIDO|TIROU PEDIDO|COLOCOU PEDIDO)|PEDIDOS? (DE HOJE |DE ONTEM |DO DIA )?POR VENDEDOR/.test(t)) { const e = await escG(); const r = await (await G()).respQuemPediu(B, e).catch(() => null); if (r) return r; }
    // justificativas de nao venda pelo Clube (Vitorio, 18/11: "pq ate dia 16?" e "aberto por vendedor x justificativa e justificativa x vendedor")
    if (/JUSTIFICATIVA|MOTIVOS? DE NAO VENDA|NAO VENDA/.test(t)) {
      // 18/11/2026: a ORDEM das palavras decide: "vendedor x justificativa"/"por vendedor" = cada vendedor com os motivos dele; "justificativa x vendedor"/"por motivo" = cada motivo com quem mais usa
      const iV = t.search(/VENDEDOR/), iJ = t.search(/JUSTIFICATIVA|MOTIVO/), cruz = /\b(X|×|POR)\b/.test(t);
      const modo = /POR (MOTIVO|JUSTIFICATIVA)/.test(t) ? 'just' : /POR VENDEDOR/.test(t) ? 'vendedor' : cruz && iV >= 0 && iJ >= 0 ? (iJ < iV ? 'just' : 'vendedor') : iV >= 0 ? 'vendedor' : 'motivo';
      // leitura do Clube falhou (D1 ocupado): tenta de novo; se falhar outra vez avisa — nunca cai na resposta antiga do CEVEN ("ate 16/11"), que e outro numero
      const e = await escG();
      // 01/12/2026: mes citado ('justificativas de nao venda em novembro') e vendedor citado ('vendedor 183 de TBL') mandam
      { const NMj = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'], hjj = hojeSP(), iMj = NMj.findIndex((n) => new RegExp('\\b' + n + '\\b').test(t));
        if (iMj >= 0) { const ym = (iMj + 1 > Number(hjj.slice(5, 7)) ? String(Number(hjj.slice(0, 4)) - 1) : hjj.slice(0, 4)) + '-' + String(iMj + 1).padStart(2, '0'); if (ym < hjj.slice(0, 7)) e.mes = ym; }
        const mV = t.match(/\b(?:VENDEDORA?|RCA|SETOR|CODIGO|COD)\s*(\d{1,5})\b/); if (mV && e.filiais && e.filiais.length === 1) { e.rcas = [String(Number(mV[1]))]; e.nome = e.filiais[0] + ' · vendedor ' + mV[1]; } }
      let r = await (await G()).respJustificativas(B, e, modo).catch(() => null);
      if (!r) r = await (await G()).respJustificativas(B, e, modo).catch(() => null);
      return r || '⏳ Não consegui ler as justificativas do Clube da Venda agora. Pergunte de novo em 1 minuto.';
    }
    // visitas / plano de visitas / aderencia pelo Clube (Evandro, 18/11: "abrir por filial, supervisor ou vendedor; rota do dia e acumulado do mes")
    // 24/11/2026: "Visitas Tamara de TCV hoje" nao cai na filial se um vendedor do escopo foi citado
    if (/\bVISITAS?\b|PLANO DE VISITA|ADERENCIA/.test(t) && !/\b(ONDE|ELA|ELE|DELA|DELE)\b/.test(t) && !/SEM COMPRA|SEM VENDA|VISITADOS/.test(t)) {
      if (!/POR VENDEDOR|POR SUPERVISOR|VENDEDORES|SUPERVISORES|TODAS|BRASIL|RANKING/.test(t)) {
        const escVis = (papel === 'diretoria' || papel === 'ceo') && filCit ? { nome: filCit, filiais: [filCit], grupo: null, supervisor: null, nacional: false } : esc;
        const Ev = await carregaEscopo(B, escVis).catch(() => null);
        if (Ev) {
          const { achaPessoa } = await import('./escopo.js');
          const pVis = achaPessoa(Ev, t);
          if (pVis && pVis.tipo === 'vend') {
            const { respOndeEsta } = await import('./respostas/momentos.js');
            const rv = await respOndeEsta(B, pVis.alvo).catch(() => null);
            if (rv) return rv;
          }
        }
      }
      const e = await escG();
      const por = /POR VENDEDOR|VENDEDORES/.test(t) ? 'vendedor' : /POR SUPERVISOR|SUPERVISORES/.test(t) ? 'supervisor' : e.nacional ? 'filial' : papel === 'supervisor' ? 'vendedor' : 'supervisor';
      const r = await (await G()).respVisitasClube(B, e, por).catch(() => null); if (r) return r;
    }
    // devolucao por motivo (tela do GEROT; Vitorio 18/11: "vc nao abriu por motivo quando eu pedi!!!")
    if (/DEVOLU/.test(t) && /MOTIVO|NAO PEDIU/.test(t)) {
      // 18/11/2026: supervisor/grupo ou "por vendedor" (filial) = aberto por vendedor (Motivo > Filial > Supervisor > Vendedor do GEROT); sem a carga por vendedor, cai no motivo x filial
      const e = await escG(), gg = await G();
      if ((e.rcas && e.rcas.length) || (/VENDEDOR/.test(t) && e.filiais.length === 1)) { let rv = await gg.respDevolucaoMotivoVend(B, e).catch(() => null); if (!rv) rv = await gg.respDevolucaoMotivoVend(B, e).catch(() => null); if (rv) return rv; }
      let r = await gg.respDevolucaoMotivo(B, e.filiais, e.nome).catch(() => null);
      if (!r) r = await gg.respDevolucaoMotivo(B, e.filiais, e.nome).catch(() => null);
      return r || '⏳ Não consegui ler as devoluções por motivo no GEROT agora. Pergunte de novo em 1 minuto.';
    }
    // devolucao com o numero do GEROT (Vitorio, 18/11: "devolucoes tambem vc esta pegando o numero correto?"); codigo de vendedor citado soma as filiais
    if (/DEVOLU/.test(t) && !/MOTIVO|NAO PEDIU|\b(HOJE|HJ)\b/.test(t)) {
      const e = await escG(), gg = await G(); const mR = t.match(/\b(?:VENDEDOR|RCA|COD(?:IGO)?(?: DE VENDEDOR)?)\s*(?:COD\.?\s*)?(\d{1,5})\b/);
      const alvoD = mR ? { filiais: e.filiais, rca: mR[1], nome: `vendedor ${mR[1]}${filCit ? ' (' + filCit + ')' : ''}` } : { ...e, supCod: papel === 'supervisor' ? e.supCod : null };
      let r = await gg.respDevolucaoGerot(B, alvoD).catch(() => null);
      if (!r) r = await gg.respDevolucaoGerot(B, alvoD).catch(() => null);
      return r || '⏳ Não consegui ler as devoluções no GEROT agora. Pergunte de novo em 1 minuto.';
    }
    // faturado ate a data x mes passado ate a mesma data (Vitorio e Evandro, 18/11)
    // 18/11 (Vitorio: "cortes tambem tem por motivo"): cortes da gestao pelo GEROT, comercial x logistico, aberto por filial/supervisor/vendedor
    if (/\bCORTES?\b|CORTAD/.test(t) && !/\d{7,}|DEVOL|\bHOJE\b|\bHJ\b|INDUSTRIA|FORNECEDOR|PEDIDOS?\b|CLIENTE/.test(t)) { const e = await escG(); const r = await (await G()).respCortesGestao(B, e).catch(() => null); if (r) return r; }
    // 18/11 (Evandro): gap de cada cliente contra a media dos 3 meses (GEROT por cliente)
    if ((/\bGAP\b/.test(t) || (/CLIENTE/.test(t) && /ABAIXO DA MEDIA|MEDIA (DOS )?(ULTIMOS )?(3|TRES) MESES|MEDIA (DE )?3 ?M\b|\b3 ?M\b/.test(t))) && !/POSITIVA/.test(t)) { const e = await escG(); const r = await (await G()).respGapClientes(B, e).catch(() => null); if (r) return r; }
    if (/ATE A DATA|ATE HOJE|ATE O DIA|MESMO DIA|MESMA DATA/.test(t) || (/COMPARA/.test(t) && /MES (ANTERIOR|PASSADO)|OUTUBRO/.test(t) && /FATURA|VENDA/.test(t))) { const e = await escG(); const r = await (await G()).respAteData(B, e.filiais, e.nome).catch(() => null); if (r) return r; }   // 18/11: pelo faturado por FILIAL x DIA do GEROT (gerot_filial_dia; out = R$ 80,48 mi igual a tela)
  }
  // C11 · TENDENCIA DAS FILIAIS / DO BRASIL (nunca presa na filial da pergunta anterior)
  if (acima && (papel === 'diretoria' || papel === 'ceo') && /TENDENCIA/.test(t) && /\b(FILIAIS|BRASIL|TODAS|REDE|GERAL)\b/.test(t) && !filCit) {
    const { respTendencia } = await import('./respostas/gestao.js');
    const E = await carregaEscopo(B, { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true }); const r = await respTendencia(B, E); if (r) return r;
  }
  // C3b · VENDEDORES COM POSITIVACAO ABAIXO DE N (01/12/2026, Servat: 'vendedores com menos de 50 positivacoes, abrir por vendedor'): GEROT, mes citado ou,
  //   nos 5 primeiros dias, o mes que acabou de fechar (o atual ainda esta zerado). Positivacao = clientes com faturado (regra do GEROT).
  { const mN = t.match(/\b(?:MENOS DE|ABAIXO DE|INFERIOR A|MENOR QUE|ABAIXO)\s*(\d{1,4})\b/);
    if (mN && /POSITIV/.test(t) && /VENDEDOR/.test(t) && (papel === 'diretoria' || papel === 'ceo' || papel === 'gerente') && B.env && B.env.DB) {
      try {
        const lim = Number(mN[1]), hjv = hojeSP(), NMv = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'], iv = NMv.findIndex((n) => new RegExp('\b' + n + '\b').test(t));
        const mesV = iv >= 0 ? (iv + 1 > Number(hjv.slice(5, 7)) ? String(Number(hjv.slice(0, 4)) - 1) : hjv.slice(0, 4)) + '-' + String(iv + 1).padStart(2, '0') : Number(hjv.slice(8, 10)) <= 5 ? new Date(Date.parse(hjv.slice(0, 7) + '-15T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 7) : hjv.slice(0, 7);
        const Fv = filCit ? [filCit] : papel === 'gerente' ? [c.filial] : FILIAIS;
        const { results: RV } = await B.env.DB.prepare('SELECT filial, rca, MAX(vendedor) vendedor, MAX(supervisor) sup, SUM(COALESCE(pos, json_extract(dados, \'$."Positivação (filial + CNPJ)"\'), 0)) p, MAX(COALESCE(meta_pos, json_extract(dados, \'$."Meta positivação"\'), 0)) m FROM gerot_vendedor_mes WHERE mes = ? AND rca NOT LIKE \'%|%\' AND filial IN (' + Fv.map(() => '?').join(',') + ') GROUP BY filial, rca HAVING p < ? ORDER BY p').bind(mesV, ...Fv, lim).all();
        const L0 = (RV || []).filter((x) => Number(x.p) > 0 || Number(x.m) > 0);
        const nomeMv = NMv[Number(mesV.slice(5)) - 1].toLowerCase().replace('marco', 'março');
        if (!L0.length) return '👥 Nenhum vendedor com menos de *' + lim + '* positivações em ' + nomeMv + (filCit ? ' na ' + filCit : '') + '.';
        const pf = new Map(); for (const x of L0) pf.set(x.filial, (pf.get(x.filial) || 0) + 1);
        return ['👥 *Vendedores com menos de ' + lim + ' positivações — ' + (Fv.length === 1 ? Fv[0] : 'Brasil') + '* · ' + nomeMv + (mesV < hjv.slice(0, 7) ? ' (mês fechado)' : ''), '*' + N(L0.length) + '* vendedores' + (Fv.length > 1 ? ' · ' + [...pf].sort((a1, b1) => b1[1] - a1[1]).map(([f0, n0]) => f0 + ' ' + n0).join(' · ') : ''), '',
          ...L0.slice(0, 60).map((x) => '• *' + x.rca + ' - ' + titulo(String(x.vendedor || '').toLowerCase()).split(' ').slice(0, 2).join(' ') + '*' + (Fv.length > 1 ? ' (' + x.filial + ')' : '') + ': ' + N(x.p) + (Number(x.m) ? ' de ' + N(x.m) : '')),
          ...(L0.length > 60 ? ['_… e mais ' + (L0.length - 60) + '. Peça por filial (ex.: "vendedores com menos de ' + lim + ' positivações TPH")._'] : []), '', '_GEROT · positivação = clientes com faturado no mês (inclui AS, PJ e quem saiu no meio do mês)._'].join('\n');
      } catch (e) { /* segue */ }
    }
  }
  // C4a · POSITIVACAO DE UM MES QUE JA FECHOU (01/12/2026, Vitorio: 'fechamento de positivacao de novembro do Brasil' respondia dezembro): GEROT daquele mes, por filial
  if (/POSITIVA/.test(t) && (papel === 'diretoria' || papel === 'ceo' || papel === 'gerente') && !/\bVENDEDOR(ES|A|AS)?\b|\bSUPERVISOR(ES|A|AS)?\b|INDUSTRI|FORNECED/.test(t) && B.env && B.env.DB) {
    const NMp = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'], hjp = hojeSP(), iM = NMp.findIndex((n) => new RegExp('\\b' + n + '\\b').test(t));
    const ymP = iM >= 0 ? (iM + 1 > Number(hjp.slice(5, 7)) ? String(Number(hjp.slice(0, 4)) - 1) : hjp.slice(0, 4)) + '-' + String(iM + 1).padStart(2, '0') : (/MES (PASSADO|ANTERIOR)/.test(t) ? new Date(Date.parse(hjp.slice(0, 7) + '-15T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 7) : null);
    if (ymP && ymP < hjp.slice(0, 7)) {
      try {
        const Fp = filCit ? [filCit] : papel === 'gerente' ? [c.filial] : FILIAIS;
        const { results: RP } = await B.env.DB.prepare(`SELECT filial, pos, meta_pos, dados FROM gerot_filial_mes WHERE mes = ? AND filial IN (${Fp.map(() => '?').join(',')})`).bind(ymP, ...Fp).all();
        const L0 = (RP || []).map((x) => { let d = {}; try { d = JSON.parse(x.dados || '{}'); } catch (e) {} const p = Number(x.pos ?? d['Positivação (filial + CNPJ)']) || 0, m = Number(x.meta_pos ?? d['Meta positivação']) || 0; return { f: x.filial, p, m }; }).sort((a1, b1) => (b1.m ? b1.p / b1.m : 0) - (a1.m ? a1.p / a1.m : 0));
        if (L0.length) {
          const st = await B.env.DB.prepare('SELECT posicao FROM gerot_coleta_status WHERE mes = ? ORDER BY id DESC LIMIT 1').bind(ymP).first().catch(() => null);
          const pc2 = (p, m) => m ? (Math.round(p / m * 1000) / 10).toString().replace('.', ',') + '%' : 'sem meta';
          const Tp = L0.reduce((a1, x) => a1 + x.p, 0), Tm = L0.reduce((a1, x) => a1 + x.m, 0), nomeM = titulo(NMp[Number(ymP.slice(5)) - 1].toLowerCase()).replace('Marco', 'Março');
          return [`👥 *Positivação de ${nomeM} — ${L0.length === 1 ? L0[0].f : 'Brasil'}* (mês fechado)`, `Positivação: *${N(Tp)}* de ${N(Tm)} (${pc2(Tp, Tm)})`, ...(L0.length > 1 ? ['', '*Por filial:*', ...L0.map((x) => `• *${x.f}*: ${N(x.p)} de ${N(x.m)} (${pc2(x.p, x.m)})`)] : []), '', `_GEROT${st && st.posicao ? ' · ' + st.posicao : ''} · mês fechado ${ymP.slice(5)}/${ymP.slice(0, 4)}_`].join('\n');
        }
      } catch (e) { /* segue */ }
    }
  }
  // C4 · POSITIVACAO COMPARADA (Brasil/filial): faturado + carteira e o mes anterior, pelo GEROT (nunca a base de vendas parada)
  if (/POSITIVA/.test(t) && /(COMPARA|MES(ES)? ANTERIOR|MES PASSADO|MELHOR|PIOR|OUTUBRO|CARTEIRA|BRASIL|FILIAIS|COMO ESTA|COMO ESTAMOS|\bA-?1\b|BENCH|\b3M\b|\bM-?1\b)/.test(t) && !/\bVENDEDOR(ES|A|AS)?\b|\bSUPERVISOR(ES|A|AS)?\b/.test(t) && (papel === 'diretoria' || papel === 'ceo' || papel === 'gerente')) {
    if (papel === 'gerente' && c.grupo && !filCit) { const { respPositivacao } = await import('./respostas/rota.js'); const r0 = await respPositivacao(B, await carregaEscopo(B, esc)).catch(() => null); if (r0) return r0; }   /* 23/11/2026: grupo ve o grupo (regra 4), nunca a filial inteira */
    const r = await respPositivacaoComparada(B, filCit || (papel === 'gerente' ? c.filial : null)); if (r) return r;
  }
  // F2 · METAS DAS INDUSTRIAS do vendedor / da equipe = painel do GEROT (17/11/2026, auditoria: liam a Premiacao/RV, fora do ar, com 'apuracao ate 20/11')
  if ((papel === 'vendedor' || papel === 'supervisor') && /^\W*(METAS? DAS? INDUSTRIAS?( DA EQUIPE)?|MINHAS INDUSTRIAS|INDUSTRIAS( DA EQUIPE)?)\W*$/.test(t)) {
    const Ev = await carregaEscopo(B, esc), v0 = Ev && Ev.vend && Ev.vend[0];
    const PI = await import('./respostas/painel_industrias.js');
    if (papel === 'vendedor' && v0) { const r = await PI.respPainelIndustrias(B.env, B, { fil: v0.filial, rca: String(v0.rca) }).catch(() => null); if (r) return r; }
    if (papel === 'supervisor' && v0 && v0.supCod) { const r = await PI.respPainelIndustrias(B.env, B, { fil: v0.filial, sup: String(v0.supCod) }).catch(() => null); if (r) return r; }
  }
  // F1 · UMA INDUSTRIA ("como estamos de Gonçalves em TBL", "meta da Arcor") — pelo GEROT, no escopo de quem pergunta
  if (/\b(COMO ESTAMOS|COMO ESTA|COMO TA|META|VENDEMOS|VENDA|RESULTADO)\b/.test(t) && !/CLIENTE|PEDIDO|\bLIGA\b/.test(t)) {
    const r = await respUmaIndustria(B, c, t, filCit, esc); if (r) return r;
  }

  // D2/D3 · VENDEDOR: a rota de hoje (quantos clientes, quantos ja compraram, os sem compra com visita hoje)
  if (papel === 'vendedor' && rcaV) {
    const Ev = await carregaEscopo(B, esc), v = Ev.vend[0];
    if (v && /SEM COMPRA|NAO COMPR|AINDA NAO/.test(t) && /\b(HOJE|HJ|ROTA|VISITA)\b/.test(t)) { const { respRotaHojeCompleta } = await import('./respostas/rota.js'); const r = await respRotaHojeCompleta(B, v, true); if (r) return r; }
    // 18/11/2026: "minhas justificativas" do vendedor = hoje e no mes por motivo + hoje cliente a cliente (Clube), a mesma conta do supervisor/gerente/diretoria
    if (v && /JUSTIFICATIV|NAO VENDA|MOTIVOS? DE NAO/.test(t)) { const { respJustificativas } = await import('./respostas/gestao_gerot.js'); const { titulo: tt } = await import('./base.js'); const r = await respJustificativas(B, { filiais: [v.filial], rcas: [String(v.rca)], nome: `${v.rca} - ${tt(String(v.nome || '').toLowerCase())}` }, 'motivo').catch(() => null); if (r) return r; }
    // 18/11/2026: "minhas devolucoes por motivo" do vendedor = o motivo de cada devolucao dele (GEROT)
    if (v && /DEVOLU/.test(t) && /MOTIVO|NAO PEDIU|POR QUE|PORQUE/.test(t)) { const { respDevolucaoMotivoVend } = await import('./respostas/gestao_gerot.js'); const r = await respDevolucaoMotivoVend(B, { filiais: [v.filial], rcas: [String(v.rca)], nome: `${v.rca} - ${v.nome}` }).catch(() => null); if (r) return r; }
    // 18/11/2026: "quem falta visitar hoje" do vendedor = so os que faltam (rota do Clube + check-in do Clube), nao a rota inteira
    if (v && /FALTA(M)? (SER )?VISITA|QUEM FALTA|A VISITAR|NAO VISITEI|AINDA NAO VISITEI/.test(t) && !/SUPERVISOR|EQUIPE|TIME/.test(t)) { const { respFaltaVisitar } = await import('./respostas/rota.js'); const r = await respFaltaVisitar(B, v); if (r) return r; }
    if (v && /QUANTOS CLIENTES/.test(t) && /\b(HOJE|HJ|ROTA)\b/.test(t)) { const { respMinhaRota } = await import('./respostas/rota.js'); const r = await respMinhaRota(B, v); if (r) return r; }
    // 17/11/2026 (auditoria ampla: 13 vendedores receberam a ficha de um cliente): direto na resposta de cortes do GEROT (o '16' fora do menu abria outra coisa)
    if (v && /^\W*(MEUS?\s+)?CORTES?( DO MES)?\W*$/.test(t)) { const { vn: vnf } = await import('./base.js'); const r = await (await import('./respostas/pedidos_gerot.js')).respCortesGerot(B, v.filial, [v.rca], vnf(v)).catch(() => null); if (r) return r; }
  }
  return null;
}

// POSITIVACAO: Brasil ou filial, com a carteira e o mes anterior (GEROT gerot_filial_mes)
async function respPositivacaoComparada(B, filial) {
  if (!B.env || !B.env.DB) return null;
  // 17/11/2026: a positivacao com todos os comparativos do GEROT (A-1, 3M, M-1, Bench, do dia) sai do modulo unico gerot_painel.js
  { const { respPositivacaoGerot } = await import('./respostas/gerot_painel.js'); const r = await respPositivacaoGerot(B, filial ? [filial] : null).catch(() => null); if (r) return r; }
  const mes = hojeSP().slice(0, 7);
  let R = []; try { R = (await B.env.DB.prepare('SELECT filial, dados FROM gerot_filial_mes WHERE mes = ?').bind(mes).all()).results || []; } catch (e) { return null; }
  if (filial) R = R.filter((x) => x.filial === filial);
  if (!R.length) return null;
  const L = R.map((x) => { let d = {}; try { d = JSON.parse(x.dados || '{}'); } catch (e) { d = {}; } return { f: x.filial, pos: Number(d['Positivação (filial + CNPJ)']) || 0, pc: Number(d['Positivação + Carteira']) || 0, m1: Number(d['Positivação M-1']) || 0, meta: Number(d['Meta de positivação']) || 0 }; });
  const s = (k) => L.reduce((a, x) => a + x[k], 0), pos = s('pos'), pc = s('pc'), m1 = s('m1'), meta = s('meta');
  const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '—'), seta = (a, b) => (!b ? '' : a >= b ? ' ▲' : ' ▼');
  const out = [`👥 *Positivação — ${filial || 'Brasil'}* · ${mes.slice(5)}/${mes.slice(0, 4)}`,
    `✅ Faturado: *${N(pos)}* clientes${meta ? ` de ${N(meta)} (${pct(pos, meta)})` : ''}`,
    `⏳ Com carteira (faturado + a faturar): *${N(pc)}*${meta ? ` (${pct(pc, meta)})` : ''}`,
    m1 ? `📅 Mês passado (fechado): ${N(m1)} clientes → hoje com carteira estamos em *${pct(pc, m1)}* do mês passado${seta(pc, m1)}` : ''];
  if (!filial && L.length > 1) { out.push('', '*Por filial (faturado + carteira · mês passado):*'); for (const x of L.sort((a, b) => (b.pc / (b.m1 || 1)) - (a.pc / (a.m1 || 1)))) out.push(`• *${x.f}*: ${N(x.pc)}${x.meta ? ` de ${N(x.meta)}` : ''} · mês passado ${N(x.m1)} (${pct(x.pc, x.m1)})`); }
  out.push('_GEROT_');
  return out.filter((x) => x !== '').join('\n');
}

// 21/11/2026: industria(s) citada(s) por marca (planilha de marcas) ou palavra do nome do fornecedor no GEROT -> ['NOME #cod', ...] (mesma regra de respUmaIndustria)
async function industriasCitadas(B, t) {
  // 01/12/2026 (Servat: 'venda total Brasil por filial' virou a industria Total Quimica): TOTAL com Brasil/filial/geral e o total, nao a marca
  if (/\bTOTA(L|IS)\b/.test(t) && /BRASIL|FILIA|GERAL|EMPRESA|TRIUNFANTE/.test(t)) t = t.replace(/\bTOTA(L|IS)\b/g, ' ');
  const mes = hojeSP().slice(0, 7);
  let F = []; try { F = (await B.env.DB.prepare('SELECT DISTINCT fornecedor FROM gerot_vendas WHERE mes = ?').bind(mes).all()).results || []; } catch (e) { return []; }
  const STOP = /^(LTDA|LTD|S\/?A|SA|DO|DA|DE|DOS|BRASIL|INDUSTRIA|IND|COMERCIO|COM|DIST|DISTRIBUIDORA|ALIMENTOS|ALIM|PRODUTOS|E|EIRELI|ME|GRUPO)$/;
  const toks = t.split(/\s+/).filter((w) => w.length >= 4 && !PALAVRAS_COMANDO.test(w) && !FIL_RX.test(w) && !/^(CURVA|NEGATIVA|CLIENTES?|COMPRARAM|COMPROU|POSITIVAR|POSITIVADOS?|FALTA|FALTAM|SETOR|VENDEDORA?|EQUIPE|INDUSTRIAS?|MARCA|QUAIS|QUEM|AINDA|PRECISO|TRAVADO|TRAVADOS|PENDENCIA|ESTAO|DESSE|DESTE|MINHA|MINHAS|MEUS?|PASSADO|ANTERIOR|MESES|TRIUNFANTE|GRUPO|SUPERVISOR|GERENTE|FILIAL|BRASIL|LISTA|HOJE|ROTA)$/.test(w));
  let cods = new Set();
  try { const { MARCAS } = await import('./marcas.js'); const tt = (' ' + t.replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ').replace(/ QUERO (?=(OS|AS|O|A|UM|UMA|SABER|VER|MEUS?|MINHAS?|LISTA|QUE|SAB|TODOS?|TODAS?|OS CLIENTES)\b)/g, ' ').replace(/^ QUERO /, ' ');   /* 22/11/2026: 'Quero os clientes...' virava a marca Quero (Food Brands) */
    cods = new Set(MARCAS.filter(([m]) => m.length >= 3 && tt.includes(' ' + m.replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ')).map(([, cod]) => String(cod))); } catch (e) { /* sem marcas */ }
  if (cods.size) return F.map((x) => x.fornecedor).filter((f) => [...cods].some((cod) => String(f).includes('#' + cod)));
  if (!toks.length) return [];
  const achou = F.map((x) => x.fornecedor).filter((f) => { const ws = sem(String(f).replace(/^[A-Z]\s*-\s*/, '').replace(/#\d+/, '')).split(/[\s.]+/).filter((w) => w.length >= 4 && !STOP.test(w)); return toks.some((tk) => ws.some((w) => w === tk || (w.length >= 5 && (tk.startsWith(w) || w.startsWith(tk))) || (tk.length >= 6 && lev(w, tk) <= 1))); });
  return achou.length <= 4 ? achou : [];
}

// UMA INDUSTRIA: acha o fornecedor no GEROT por palavra do nome (tolerante: "Gonçalves" = "GONCALV"); soma no escopo (Brasil, filial, equipe ou vendedor)
async function respUmaIndustria(B, c, t, filCit, esc) {
  // 01/12/2026 (Servat: 'venda total Brasil por filial' virou a industria Total Quimica): TOTAL com Brasil/filial/geral e o total, nao a marca
  if (/\bTOTA(L|IS)\b/.test(t) && /BRASIL|FILIA|GERAL|EMPRESA|TRIUNFANTE/.test(t)) t = t.replace(/\bTOTA(L|IS)\b/g, ' ');
  if (!B.env || !B.env.DB) return null;
  const mes = hojeSP().slice(0, 7);
  let F = []; try { F = (await B.env.DB.prepare('SELECT DISTINCT fornecedor FROM gerot_vendas WHERE mes = ?').bind(mes).all()).results || []; } catch (e) { return null; }
  const STOP = /^(LTDA|LTD|S\/?A|SA|DO|DA|DE|DOS|BRASIL|INDUSTRIA|IND|COMERCIO|COM|DIST|DISTRIBUIDORA|ALIMENTOS|ALIM|PRODUTOS|E|EIRELI|ME|GRUPO)$/;
  const toks = t.split(/\s+/).filter((w) => w.length >= 5 && !PALAVRAS_COMANDO.test(w) && !FIL_RX.test(w) && !/^(TRIUNFANTE|TRIUNFANTES|GRUPO|ESTAMOS|RESULTADO|VENDEMOS|QUANTO|META|METAS|BRASIL|BRASILEIRO|AGORA|HOJE|ONTEM|VENDA|VENDAS|VENDIDO|GERAL|TODAS|TODOS|FILIAIS|FILIAL|SEMANA|POSITIVACAO|CLIENTES|CLIENTE|TENDENCIA|FATURAMENTO|FATURADO|CARTEIRA|PEDIDOS|PEDIDO|RITMO|NUMEROS|COMPARADA|COMPARADO|ANTERIOR|ANTERIORES|PASSADO|MESES|ATUAL|EQUIPE|SUPERVISOR|VENDEDOR|VENDEDORES|GERENTE|DIRETORIA|INDUSTRIAS|INDUSTRIA)$/.test(w));
  // 21/11/2026 (planilha "Industrias - Marcas Comerciais" do Vitorio): MARCA citada (Baly, Ype, Scotch-Brite, Leao...) -> industria pelo codigo do fornecedor
  let porMarca = [];
  try { const { MARCAS } = await import('./marcas.js'); const tt = (' ' + t.replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ').replace(/ QUERO (?=(OS|AS|O|A|UM|UMA|SABER|VER|MEUS?|MINHAS?|LISTA|QUE|SAB|TODOS?|TODAS?|OS CLIENTES)\b)/g, ' ').replace(/^ QUERO /, ' ');   /* 22/11/2026: 'Quero os clientes...' virava a marca Quero (Food Brands) */
    const cods = new Set(MARCAS.filter(([m]) => m.length >= 3 && tt.includes(' ' + m.replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ')).map(([, cod]) => cod));
    if (cods.size) porMarca = F.map((x) => x.fornecedor).filter((f) => [...cods].some((cod) => String(f).includes('#' + cod))); } catch (e) { porMarca = []; }
  // 17/11/2026 ("Venda do Brasil agora" virou 'Fvo Brasilia'): palavra geral nunca vira nome de industria; parecido (1 letra) so com 6+ letras
  if (!toks.length && !porMarca.length) return null;
  const achou = porMarca.length ? porMarca : F.map((x) => x.fornecedor).filter((f) => { const ws = sem(String(f).replace(/^[A-Z]\s*-\s*/, '').replace(/#\d+/, '')).split(/[\s.]+/).filter((w) => w.length >= 4 && !STOP.test(w)); return toks.some((tk) => ws.some((w) => w === tk || (w.length >= 5 && (tk.startsWith(w) || w.startsWith(tk))) || (tk.length >= 6 && lev(w, tk) <= 1))); });
  if (!achou.length || achou.length > 4) return null;
  // 21/11/2026 (Rudinei: 'venda de Baly de TPH, TBL, TCV e TCA' so mostrava TPH): todas as filiais citadas
  const filsCit = [...new Set(t.match(new RegExp(FIL_RX.source, 'g')) || [])];
  const fil = filsCit.length > 1 ? filsCit : filCit ? [filCit] : (esc && esc.filiais) || FILIAIS;
  const qs = fil.map(() => '?').join(','), qf = achou.map(() => '?').join(',');
  let R = []; try { R = (await B.env.DB.prepare(`SELECT filial, rca, supervisor, json_extract(dados, '$."Meta (R$)"') m, json_extract(dados, '$."Faturado líquido (R$)"') fa, json_extract(dados, '$."Carteira pendente (R$)"') ca, json_extract(dados, '$."Positivação (filial + CNPJ)"') p FROM gerot_vendas WHERE mes = ? AND filial IN (${qs}) AND fornecedor IN (${qf})`).bind(mes, ...fil, ...achou).all()).results || []; } catch (e) { return null; }
  const cfgS = new Map(), grpRcas = new Set();
  try {
    const cc = JSON.parse(((await B.env.DB.prepare('SELECT conteudo_json FROM config_equipe_soberana LIMIT 1').first()) || {}).conteudo_json || '{}');
    const alvoGrp = esc && esc.grupo ? sem(esc.grupo) : '';
    for (const [k, Lc] of Object.entries(cc.filiais || {})) {
      const sigK = k.split('_')[0];
      for (const v of Lc || []) {
        if (!v || v.rca == null) continue;
        if (v.supervisor) cfgS.set(sigK + '|' + String(Number(v.rca)), String(v.supervisor));
        if (alvoGrp && fil.includes(sigK) && sem(v.grupo || '') === alvoGrp) grpRcas.add(sigK + '|' + String(Number(v.rca)));
      }
    }
  } catch (e) { /* sem Gestao */ }
  if (esc && esc.grupo) R = R.filter((x) => grpRcas.has(x.filial + '|' + String(Number(x.rca))));
  if (esc && esc.supervisor) { const sa = sem(esc.supervisor); R = R.filter((x) => sem(x.supervisor || '').includes(sa.split(' ')[0])); }
  if (esc && esc.rca) R = R.filter((x) => String(x.rca) === String(esc.rca));
  // 21/11/2026: marca citada sem venda no escopo = dizer onde ela vende (antes caia em outra resposta ou mostrava zero)
  if (!R.length && porMarca.length) { let onde = []; try { onde = ((await B.env.DB.prepare(`SELECT filial FROM gerot_vendas WHERE mes = ? AND fornecedor IN (${qf}) GROUP BY filial HAVING SUM(json_extract(dados, '$."Faturado líquido (R$)"')) > 0`).bind(mes, ...achou).all()).results || []).map((x) => x.filial); } catch (e) { onde = []; } const nmF = titulo(String(achou[0]).replace(/^[A-Z]\s*-\s*/, '').replace(/#\d+/, '').toLowerCase()).trim(); return `🏭 *${nmF}* não tem venda nem meta em ${fil.length === 1 ? fil[0] : 'este escopo'} neste mês.${onde.length ? ` Vende em: *${onde.join(', ')}*. Pergunte, por exemplo, "como estamos de ${nmF.split(' ')[0]} em ${onde[0]}".` : ''}`; }
  if (!R.length && esc && (esc.grupo || esc.supervisor)) { const nmF = titulo(String(achou[0]).replace(/^[A-Z]\s*-\s*/, '').replace(/\s*#\d+.*$/, '').toLowerCase()).trim(); return `🏭 *${nmF}* não tem venda nem meta em *${esc.nome || fil[0]}* neste mês.`; }
  // INDUSTRIA QUE A FILIAL NAO VENDE (29/11/2026, Vitorio: 'TCG nao tem Condor', 'retire MCD, nao vende Mondelez'): config_flags industria_fora_filial = {FIL:[TRECHO DO NOME]}
  { let FX = {}; try { FX = JSON.parse(((await B.env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'industria_fora_filial'").first()) || {}).valor || '{}'); } catch (e) {}
    const nmI = sem(String(achou[0] || '')), antes = R.length; R = R.filter((x) => !(FX[x.filial] || []).some((t) => nmI.includes(sem(t))));
    if (antes && !R.length) return `🏭 *${titulo(String(achou[0]).replace(/^[A-Z]\s*-\s*/, '').replace(/\s*#\d+.*$/, '').toLowerCase()).trim()}* não é vendida em ${filsCit.length ? filsCit.join(', ') : (filCit || (esc && esc.nome) || 'nesta filial')}.`; }
  if (!R.length) return null;
  const tot = R.reduce((a, x) => ({ m: a.m + (Number(x.m) || 0), fa: a.fa + (Number(x.fa) || 0), ca: a.ca + (Number(x.ca) || 0), p: a.p + (Number(x.p) || 0) }), { m: 0, fa: 0, ca: 0, p: 0 });
  // Positivação real (clientes distintos com faturado > 0 na gerot_cliente_forn_mes), nunca soma de vendedores
  let posRealInd = R.length === 1 ? Math.round(tot.p) : null;
  if (R.length > 1) {
    try {
      const cods = [...new Set(achou.map((f) => (String(f).match(/#(\d+)/) || [])[1]).filter(Boolean))];
      if (cods.length) {
        const rcasEsc = esc && (esc.rca || esc.supervisor || esc.grupo) ? [...new Set(R.map((x) => Number(x.rca)).filter((n) => !Number.isNaN(n)))] : null;
        const temCf = await B.env.DB.prepare('SELECT 1 ok FROM gerot_cliente_forn_mes WHERE mes = ? LIMIT 1').bind(mes).first();
        if (temCf && (!rcasEsc || rcasEsc.length)) {
          const rf = rcasEsc ? ` AND CAST(f.rca AS INTEGER) IN (${rcasEsc.join(',')})` : '';
          const pr = await B.env.DB.prepare(`SELECT COUNT(*) n FROM (SELECT f.filial || '|' || COALESCE(m.cnpj, f.cliente) ck, SUM(COALESCE(json_extract(f.dados, '$."Faturado líquido (R$)"'), 0)) s FROM gerot_cliente_forn_mes f LEFT JOIN gerot_cliente_mes m ON m.mes = f.mes AND m.filial = f.filial AND m.rca = f.rca AND m.cliente = f.cliente WHERE f.mes = ? AND f.filial IN (${qs}) AND f.forn_cod IN (${cods.map(() => '?').join(',')})${rf} GROUP BY ck) WHERE s > 0`).bind(mes, ...fil, ...cods).first();
          if (pr && pr.n != null) posRealInd = Number(pr.n) || 0;
        }
      }
    } catch (e) { /* fallback para tot.p */ }
  }
  const nome = titulo(String(achou[0]).replace(/^[A-Z]\s*-\s*/, '').replace(/\s*#\d+.*$/, '').toLowerCase());
  const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '—');
  const out = [`🏭 *${nome} — ${filsCit.length > 1 ? filsCit.join(', ') : filCit || (esc && esc.nome) || 'Brasil'}* · ${mes.slice(5)}/${mes.slice(0, 4)}`,
    tot.m ? `💰 Faturado *${R$(tot.fa)}* + a faturar ${R$(tot.ca)} = *${R$(tot.fa + tot.ca)}* de ${R$(tot.m)} (*${pct(tot.fa + tot.ca, tot.m)}*)` : `💰 Faturado *${R$(tot.fa)}* + a faturar ${R$(tot.ca)} · _sem meta no GEROT_`,
    `👥 Clientes que compraram: *${N(posRealInd != null ? posRealInd : tot.p)}*${posRealInd == null && R.length > 1 ? ' _(soma dos vendedores)_' : ''}`];
  if ((!filCit || filsCit.length > 1) && !(esc && (esc.supervisor || esc.rca)) && fil.length > 1) { const pf = new Map(); for (const x of R) { const y = pf.get(x.filial) || { m: 0, v: 0 }; y.m += Number(x.m) || 0; y.v += (Number(x.fa) || 0) + (Number(x.ca) || 0); pf.set(x.filial, y); } out.push('', '*Por filial:*', ...[...pf.entries()].filter(([, y]) => y.m > 0 || Math.abs(y.v) > 1)   /* 29/11 (Vitorio: 'retire MCD, nao vende Mondelez'): filial sem meta e sem venda da industria sai */.sort((a, b) => (a[1].v / (a[1].m || 1)) - (b[1].v / (b[1].m || 1))).map(([f, y]) => `• *${f}*: ${R$(y.v)}${y.m ? ` de ${R$(y.m)} (${pct(y.v, y.m)})` : ''}`)); }
  else {
    // 23/11/2026 (Vitorio: 'Heinz TPH' listava quem nao vende a industria, 'Venda (interno)', 'Gerente Tph', '(historico)' e supervisor de outra filial):
    // supervisor = o da Gestao de Equipe DA FILIAL; so aparece quem ATENDE a industria (meta > 0 ou venda relevante); interno/historico/gerente/negativo
    // e quem nao esta na Gestao vao numa linha so ('fora das equipes / ajustes') para o total fechar.
    const ps = new Map(), FORA = 'fora das equipes / ajustes';
    for (const x of R) { const sg = cfgS.get(x.filial + '|' + String(Number(x.rca))); const k = sg && !/^(GERENTE|VAGO|SUPERVISOR \d)/i.test(sg) ? titulo(nome2(sg)) : FORA; const y = ps.get(k) || { m: 0, v: 0 }; y.m += Number(x.m) || 0; y.v += (Number(x.fa) || 0) + (Number(x.ca) || 0); ps.set(k, y); }
    const totV = Math.abs(tot.fa + tot.ca) || 1, fora = ps.get(FORA) || { m: 0, v: 0 };
    for (const [k, y] of [...ps]) if (k !== FORA && !(y.m > 0) && !(y.v > 0 && y.v >= totV * 0.01)) { fora.m += y.m; fora.v += y.v; ps.delete(k); }   /* nao atende a industria: soma no 'fora' */
    ps.delete(FORA);
    const linhas = [...ps.entries()].sort((a, b) => (a[1].v / (a[1].m || 1)) - (b[1].v / (b[1].m || 1))).map(([k, y]) => `• *${k}*: ${R$(y.v)}` + (y.m ? ` de ${R$(y.m)} (${pct(y.v, y.m)})` : ' · sem meta'));
    if (Math.abs(fora.v) > 1 || fora.m > 0) linhas.push(`• _${FORA}_: ${R$(fora.v)}` + (fora.m ? ` de ${R$(fora.m)}` : ''));
    if (linhas.length > 1) out.push('', '*Por supervisor (quem atende a indústria; fat. + a faturar):*', ...linhas);
  }
  out.push('_GEROT_');
  return out.join('\n');
}
