// =========================================================================
// JOTA · functions/_lib/jota/entende.js
// O QUE É: ENTENDER a pergunta e escolher a resposta (roteamento) + IA de reserva.
// Parte do JOTA (functions/api/whatsapp/bot.js), dividido por assunto em 25/10/2026. Mesmas regras: nunca inventar nem estimar.
// =========================================================================
import { sn } from './escopo.js';
import { ehFeriado as ehFeriadoJ } from '../feriados.js';
import { FILIAIS, FRX, N, R$, SUGESTAO, VAREJO, fraca, hojeSP, nome2, sem, titulo, vn } from './base.js';
const x0 = (V) => (V[0] ? V[0].v.rca : '');
import { PAL, achaPessoa, agrupa, carregaEscopo, pctTxt, supChave, supNome, supReal } from './escopo.js';
import { confereIA } from './confere_ia.js';
import { respondeAnalistaSenior } from './analista_senior.js';
import { SEM_HISTORICO, respBloqueioComercial, respCarteira, respComparar, respDobradinha, respFaseamentoSemana, respInfoEquipe, respMaiorAtrasoMeta, respMaiorGap, respMatinal, respMetaBatida, respPontosPerdidos, respRankingGerentes, respRankingSupervisores, respRitmo, respTendencia } from './respostas/gestao.js';
import { respBola, respDevMotivos, respDivergencias, respIncentivoOficial, respLigaAs, respSemana } from './respostas/indicadores.js';
import { respAjuda, respCompromisso, respGlossario, respLances, respLiga, respMix } from './respostas/liga_mix.js';
import { respKpisPremiacao, respMetasIndustria } from './respostas/metas_industria.js';
import { respGestaoCampo, respOperacao, respRecorrenciaLances, respRelatorio } from './respostas/operacao.js';
import { respJustificativas, respOferecer, respSemDado } from './respostas/oportunidades.js';
import { pedePeriodo, respClientesSemComprar, respComparaMes, respDiasSemPedido, respPeriodoDias, respPositivadosMesAnterior } from './respostas/periodos.js';
import { respHojeEquipe, respPreDia, respDiaVendedor, respFalta, respHoje, respMensagensPorVendedor, respTodosVendedores, totaisOficiais, respPorSupervisor, respResumo, respSupervisor, respVendedor } from './respostas/resumo.js';
import { respAVisitar, respCheckinEquipe, respClientesVend, respDiaEquipe, respRotaFiltro, respSemVisita, respMixRotaHoje, respMinhaRota, respCampanhasVendedor, respCarteiraVendedor, respRecorrenciaClientes, respTagSeparadoPorSupervisor, respRotaHojeCompleta, respRotaHojeResumo, respClientesDia, respDevolucao, respPositivacao, respRanking, respVisitas, respZerados } from './respostas/rota.js';
import { SEM_VENDAS, naoVende, respCliente, respIndustria, respMarcaPropriaVivo, respPreco, respPedidoNumero, respPedidosStatus, respProduto, respRecuperacao, respTopProdutos } from './respostas/vendas.js';
import { respSegmentoCnae, respPastas, respEstrategiaFabio, respProspeccaoMapas } from './respostas/segmentos_pastas.js';

// CONTINUACAO (Vitorio, 27/10/2026: "precisa ir salvando a mensagem anterior para que vc continue a conversa... pergunto como foi o dia do vendedor X, dai
// pergunto e o mes, vc responde outra coisa"). Mensagem que so MODIFICA a anterior ("e o mes?", "do mes", "apenas em TPA", "por vendedor", "sim, ...faturou o pedido")
// vira a pergunta anterior + o modificador. Comandos completos ("liga", "hoje", "+mix") seguem sozinhos.
export function juntaComAnterior(texto, anteriores) {
  const t = sem(texto).trim(), ant = (anteriores || []).length ? String(anteriores[0] || '') : '';
  if (!ant || /^\d{1,5}\W*$/.test(t) || (/〔M:/.test(ant) && /^\W*(ESCREVA |VER |QUERO )?MAIS\W*$/i.test(t))) return texto;
  // pergunta nova e completa (cliente pelo codigo, frase longa com assunto proprio) nao gruda na anterior (27/10/2026: "quero saber APENAS se o cliente codigo 1891
  // comprou" virou a carteira da Nilva)
  if (/\bCLIENTE\b.{0,25}\d{3,}|\bPEDIDO\b.{0,15}\d{7,}/.test(t) || (t.split(/\s+/).length > 9 && !/^(DESSES|DESTES|DELES|DESSAS|DESTAS|DELAS)\b/.test(t))) return texto;
  const modificador = /^(DESSES|DESTES|DELES|DESSAS|DESTAS|DELAS)\b|^(E|E O|E A|E NO|E NA|E DO|E DA|E OS|E AS)\b|^(APENAS|SO|SOMENTE|AGORA)\b|^(QUERO|QUERIA|PRECISO)( SABER)? (APENAS|SO|SOMENTE)\b|^(DO|DA|NO|NA) (MES|SEMANA|DIA)\W*$|^(DE |EM )?(ONTEM|HOJE)\W*$|^(POR|ABERTO POR|ABERTA POR) (VENDEDOR|SUPERVISOR|FILIAL|CLIENTE|INDUSTRIA)|^SIM\b|^(QUAIS|QUEM) SAO( ELES| ELAS)?\W*$|^(EM|DE) (TPH|ABC|API|TBL|TCV|TSJ|TCA|TBE|TPA|MCD|TCG)\W*$|^\W*(VER MAIS|MAIS|MOSTRA(R)? MAIS|ABRIR( A)? LISTA|ABRE( A)? LISTA|LISTA COMPLETA|QUERO VER (TODOS|MAIS|A LISTA)|RESTANTE|RESTO|OUTROS? \d+|MAIS \d+|CONTINUA(CAO)?|PROXIMOS?)\W*$|^\W*(E\s+)?(DE\s+)?CADA\s+UM(\s+DELES|\s+DELAS)?\W*$/i.test(t);
  if (!modificador) return texto;
  const ta = sem(ant);
  if (/^SIM\b/.test(t) && !/\d{7,}/.test(t) && /\d{7,}/.test(ta)) return texto + ' ' + (ta.match(/\d{7,}/) || [''])[0];   /* "sim, ...faturou o pedido" + numero anterior */
  // periodo novo ("e o mes?") substitui o da pergunta anterior ("como foi o DIA da Luciana")
  const PER = /\b(HOJE|HJ|ONTEM|DIA|SEMANA|MES|OUTUBRO)\b/g;
  let antSemPer = PER.test(t) ? ta.replace(PER, ' ').replace(/\s+/g, ' ') : ant;
  // lugar novo ("e no Brasil?", "e em TPH?") substitui a filial da pergunta anterior
  if (/\bBRASIL\b|\b(TPH|ABC|API|TBL|TCV|TSJ|TCA|TBE|TPA|MCD|TCG)\b/.test(t)) antSemPer = sem(antSemPer).replace(/\b(TPH|ABC|API|TBL|TCV|TSJ|TCA|TBE|TPA|MCD|TCG|BRASIL)\b/g, ' ').replace(/\s+/g, ' ');
  return antSemPer + ' ' + texto;
}
export function pessoaVendedoraAnterior(E, anteriores) {
  for (const pergunta of anteriores || []) {
    const pessoa = achaPessoa(E, sem(String(pergunta)));
    if (pessoa && pessoa.tipo === 'vend') return pessoa;
  }
  return null;
}
// ABRIR UM VENDEDOR PELO CODIGO (Vitorio, 11/11/2026: 'o cara digitou o numero do vendedor e a resposta foi a do Menu'): mostra o 'como estou' dele
// (o item 1 do menu do vendedor, exatamente o que ele ve) e embaixo os itens para aprofundar; o marcador 〔V:〕 segue a navegacao no menu dele.
async function abreVendedorComoEle(B, c, v) {
  const { respMenuVendedor } = await import('./respostas/liga_mix.js');
  const cv = { nome: v.nome, papel: 'vendedor', filial: v.filial, rca: String(v.rca), celular: c && c.celular };
  const o = B.ultOut; B.ultOut = ''; let r; try { r = await respostaPronta(B, cv, '1', []); } finally { B.ultOut = o; }
  const sem1 = String(r || '').replace(/\n?📌 \*Quer detalhar\?\*[\s\S]*$/, '').trim();
  return `${sem1}\n\n${respMenuVendedor({ nome: v.nome }).replace(/^📋 \*MENU DO JOTA\* —[^\n]*/, `📋 *Para aprofundar em ${vn(v)}, digite o número:*`)}\n_👤 Vendedor ${vn(v)} · mande *menu* para voltar ao seu 〔V:${v.filial}:${v.rca}〕_`;
}
// COMISSAO/RV (29/11/2026, Vitorio): nunca o R$ da RV no Jota; mostra as metas como estao (o mesmo 'como estou') e manda ao CEVEN
async function rvComMetas(B, c) {
  const ceven = '💰 *Comissão (RV) em R$:* o valor oficial está no app do *CEVEN*: toque nos *três pontinhos* (⋮) no canto de cima e escolha *Premiação*.';
  if (!c || c.papel !== 'vendedor') return ceven + '\n\nAqui no Jota eu mostro as metas e como cada um está.';
  let m = null; try { m = await respostaInterna(B, c, 'como estou', []); } catch (e) { m = null; }
  m = m && typeof m === 'object' && m.toString ? String(m) : m;
  return m ? ceven + '\n\n🎯 *Suas metas como estão agora* (é o que conta para a RV):\n\n' + m : ceven + '\n\nPeça *"como estou"* para ver as suas metas.';
}
// VENDEDOR PJ (30/11/2026, advogado): filtro final de TODA resposta para PJ: sai qualquer trecho de rota, visita, check-in, prospeccao ou remuneracao
const PJ_TRECHO = /\s*·\s*(visitas?|com venda|sem visita|na rota|fora da rota|check-?in)[^·\n]*/gi;
const PJ_LINHA = /\b(LANCES|ROTA|ROTEIRO|VISITA|CHECK.?IN|CHECK.?OUT|PROSPEC|COMISS|REMUNERA|PREMIA[CÇ]|\bRV\b|EFIC[AÁ]CIA|JUSTIFICATIV)/i;
export function filtraPJ(r) {
  if (typeof r !== 'string') return r;
  return String(r).split('\n').map((l) => l.replace(/(do seu|no seu|seu) roteiro do m[eê]s/gi, 'da sua lista do mês').replace(PJ_TRECHO, '').replace(/📍\s*na rota hoje\s*·\s*/gi, '').replace(/\s*·\s*📍[^·\n]*/g, '')).filter((l) => !PJ_LINHA.test(l)).join('\n').replace(/\n{3,}/g, '\n\n');
}
export async function respostaPronta(B, c, texto0, anteriores) {
  const r = await respostaPronta0(B, c, texto0, anteriores);
  return c && c.pj ? filtraPJ(r) : r;
}
async function respostaPronta0(B, c, texto0, anteriores) {
  // CHAMPIONS ENCERRADA (Vitorio, 18/12/2026): o JOTA nao responde mais nada da Champions (functions/_lib/champions_encerrada.js)
  if (B && B.env && B.env.DB && c && c.papel !== 'industria') { try { const CE = await import('../champions_encerrada.js'); if (CE.RE_CHAMPIONS.test(String(texto0 || '').toUpperCase()) && await CE.championsEncerrada(B.env.DB)) return CE.MSG_ENCERRADA; } catch (e) {} }
  // JOTA INDUSTRIA (28/11/2026): executivo de uma industria so ve a propria industria (functions/_lib/jota/respostas/industria_exec.js)
  // SINONIMOS APROVADOS PELO VITORIO (Curador, "APROVAR n"; 28/11/2026): termo do campo -> o que o Jota entende
  if (B && B.env && B.env.DB) texto0 = await (await import('./comando_admin.js')).aplicaSinonimos(B.env.DB, texto0);
  if (c && c.papel === 'industria') return (await import('./respostas/industria_exec.js')).respIndustria(B, c, texto0);
  // VENDEDOR PJ (30/11/2026, advogado): marca o contato e barra os assuntos proibidos ANTES de qualquer resposta (perguntas internas do proprio Jota passam)
  if (c && c.papel === 'vendedor' && c.pj === undefined) { c.pj = false; try { if (B && B.env && B.env.DB && c.rca) c.pj = !!(await B.env.DB.prepare('SELECT 1 FROM vendedor_pj WHERE ativo = 1 AND filial = ? AND rca = ?').bind(String(c.filial || ''), Number(String(c.rca).replace(/\D/g, ''))).first()); } catch (e) { c.pj = false; } }
  if (c && c.pj && B) B.pjAtivo = true;
  // VENDEDOR PJ (Vitorio, 30/11/2026): antes da 1a resposta, pede o OK de sigilo dos dados (uma vez; gravado em vendedor_pj.aceite_em). So quando ELE escreve.
  if (c && c.pj && B && !B.semIndice && B.env && B.env.DB) {
    try {
      const rk = Number(String(c.rca).replace(/\D/g, '')), fk = String(c.filial || '');
      const ac = await B.env.DB.prepare('SELECT aceite_em FROM vendedor_pj WHERE filial = ? AND rca = ?').bind(fk, rk).first();
      if (ac && !ac.aceite_em) {
        const tq = sem(String(texto0 || '')).trim();
        if (/^\W*(OK|OKAY|ACEITO|CONCORDO|DE ACORDO|SIM|LI E ACEITO|ESTOU DE ACORDO)\b/.test(tq)) {
          await B.env.DB.prepare("UPDATE vendedor_pj SET aceite_em = datetime('now') WHERE filial = ? AND rca = ?").bind(fk, rk).run();
          const { respMenuVendedor } = await import('./respostas/liga_mix.js');
          return '✅ Obrigado! Registrado.\n\n' + respMenuVendedor(c);
        }
        return ['🔒 *Antes de começar* — ' + String(c.nome || '').split(' ')[0].toLowerCase().replace(/^./, (x) => x.toUpperCase()) + ', o *Jota* mostra informações *confidenciais* da Triunfante (vendas, clientes, metas, indústrias e a Liga).', '',
          '• Os dados são *sigilosos* e de uso *exclusivo* para o seu trabalho com a Triunfante.', '• *Não* podem ser repassados, copiados, encaminhados ou usados para outra empresa ou finalidade.', '• O acesso é pessoal, por este número.', '',
          'Responda *ACEITO* para concordar e ver o menu.'].join('\n');
      }
    } catch (e) { /* sem a coluna/tabela: segue */ }
  }
  if (c && c.pj && !(B && B.semIndice)) { const { PJ_TEXTO_BLOQ, PJ_MSG, PJ_BLOQ_ITENS } = await import('./respostas/liga_mix.js'); const tp = sem(String(texto0 || '')); const nP = tp.match(/^\W*(\d{1,2})(?:[.,]\d{1,2})?\W*$/); if (PJ_TEXTO_BLOQ.test(tp) || (nP && PJ_BLOQ_ITENS.has(Number(nP[1])) && !/\(#\d+\)|Quer detalhar|〔/.test(String(B.ultOut || '')))) return PJ_MSG; }
  // FRASES CURTAS QUE FICAVAM SEM RESPOSTA (sugestoes 591, 592, 582, 571; 29/11/2026): a frase SOZINHA vira a pergunta que a pessoa quis fazer
  { const ts = sem(String(texto0 || '')).replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(), MAPA = [[/^(MINHA VENDA|MINHAS VENDAS|MEU RESULTADO|MEUS NUMEROS)$/, 'como estou'], [/^(ATUALIZACAO|ATUALIZAR|ATUALIZA)( DA| DE)?( FILIAL| EQUIPE| TIME)?$/, 'como estamos hoje'], [/^(DIARIA|DIARIO|RESUMO DIARIO|RESUMO DO DIA)$/, 'como estamos hoje'], [/^(QUEM PEDIU POR VENDEDOR)$/, 'quem pediu hoje por vendedor']];
    for (const [re, nova] of MAPA) if (re.test(ts)) { texto0 = nova; break; } }
  // PERMISSOES POR ASSUNTO (28/11/2026): margem so diretoria/gerencia + bloqueios/liberacoes por pessoa do painel /liberacoes
  { const { permissao, msgNaoLiberado } = await import('./permissoes.js'); const p = permissao(c, texto0); if (!p.ok) return msgNaoLiberado(p.assunto); }
  // VOLUME EM CAIXAS E TONELADAS (29/11/2026, sugestao 576 do Vitorio)
  if (B && B.env && B.env.DB && c && c.papel !== 'industria') { const V = await import('./respostas/volume.js'), tv = sem(String(texto0 || '')); if (V.ehPerguntaVolume(tv)) { const r = await V.respVolume(B.env.DB, c, tv); if (r) return r; } }
  // ANALISE DE EQUIPE DE SUPERVISOR (29/11/2026, Vitorio: "Analise da positivação da Priscila supervisora de tph" vinha so a lista de numeros): gerente/diretoria/admin
  if (c && /^(gerente|diretoria|admin|diretor)/.test(String(c.papel || '')) && /^\W*ANALIS/.test(sem(texto0)) && B && B.env && B.env.DB) {
    const A = await import('./respostas/analise_supervisor.js'), al = await A.achaSupervisor(B.env.DB, texto0);
    if (al && !al.varios && (!c.filial || String(c.papel).startsWith('dir') || c.papel === 'admin' || al.filial === c.filial)) return A.analiseSupervisor(B.env.DB, al);
  }
  // ESTADO DA CONVERSA (dialogue state tracking / slot carryover, 27/10/2026): cada campo (filial, vendedor) e HERDADO da conversa ate a pessoa citar outro ou
  // abrir o escopo (Brasil, "minha equipe", "por filial"). Vale 2 h. Brasil zera filial e vendedor; filial nova zera vendedor de outra filial.
  const ctx = (c && c.celular && B.ctxLer ? await B.ctxLer(c.celular) : null) || {};
  let texto = juntaComAnterior(String(texto0 || '').replace(/\bvendedores gerados\b/gi, 'vendedores zerados'), anteriores);   /* audio: "gerados" = zerados (27/10/2026) */
  const t0 = sem(texto), filCit = (t0.match(FRX) || [])[1] || null;
  B._t0 = sem(String(texto0 || '')).trim();   // 17/11/2026: a pergunta ORIGINAL (sem a filial da conversa colada no fim) para o roteador por intencao
  const abre = /\bBRASIL\b|TODAS AS FILIAIS|NACIONAL|GRUPO TODO|\bREDE\b|POR FILIAL/.test(t0);
  const ehPerguntaRotaGeral = /^(ROTA|VISITAS?|VENDAS?(\s*X\s*ROTA)?)\s*(HOJE|HJ)?$/i.test(t0) || /\b(VENDAS?\s*X\s*ROTA|ROTA\s*HOJE|ROTA\s*HJ|VISITAS?\s*HOJE)\b/i.test(t0);
  const equipe = ehPerguntaRotaGeral || /\bEQUIPE\b|\bTIME\b|\bFILIAL\b|DOS VENDEDORES|TODOS (OS )?VENDEDORES|POR SUPERVISOR|POR VENDEDOR|UM POR UM|ZERADOS|RANKING|SEM VISITA|SEM NENHUMA VISITA/.test(t0);
  const ehRecT0 = (/\b(SERIO QUE|CAGAD\w*|DIVAGOU|UMA BOSTA|UMA MERDA|PORCARIA|HORRIVEL)\b|^\W*(VOCE|VC|MAS VOCE|MAS VC) (SO |NAO |RESPONDEU|DIVAGOU|MOSTROU)|FOI ISSO QUE PERGUNTEI|NAO E ISSO QUE|DE NOVO VOCE|PRECISA AJ?USTAR AS RESPOSTAS/.test(t0)) && !/\b\d{2,}\b/.test(t0) && !/ROTA|META|POSITIVA|LIGA|CURVA|MIX|RECORR|DEVOLU/.test(t0);
  if ((c.papel === 'diretoria' || c.papel === 'ceo') && !filCit && !abre && !ehRecT0 && ctx.filial) texto += ' ' + ctx.filial;   /* filial da conversa */
  const ehSobreOutroTema = ehRecT0 || /CLIENTE|LOJA|REDE|#\d+|HIST[OÓ]RI|FIGURINHA|STICKER|TODAS?|TODOS?|TAG|P10|P11|CAMPANHA|RECORRENCIA|PEDIDO|NOTA|SUGEST|BOM DIA|BOA TARDE|GERENTE|SUPERVISOR/.test(t0);
  const ehContinuacaoVend = !ehPerguntaRotaGeral && /^(E\b|E O\b|E A\b|E DELE|E DELA|E HOJE|E ONTEM|E NO MES|FALTA|QUANTO FALTA|COMO FOI|COMO ESTA|DETALHE|VER MAIS|MOSTRA(R)? MAIS|RESTANTE|RESTO|OUTROS|\+ ?MIX|MAIS ?MIX)/.test(t0);
  B._ctxVend = !abre && !equipe && !ehSobreOutroTema && ehContinuacaoVend && (!filCit || !ctx.vend || ctx.vend.filial === filCit) ? ctx.vend || null : null;   /* vendedor da conversa só herdado em continuação direta */
  B._ctxAssunto = ctx.assunto || null;
  B._ctxUltCli = ctx.ultimoCliente || null;
  B._ctxClientes = Array.isArray(ctx.clientesLista) ? ctx.clientesLista : null;
  B._ultPessoa = null;
  if (B._ctxVend && c.papel !== 'diretoria' && c.papel !== 'ceo') {   /* diretoria/ceo nunca fica amarrada a vendedor de conversa anterior */
    try {
      const ec = escopoDoContato(c, sem(texto).match(FRX));
      const escX = ec.rcaV ? null : ec.fil ? { nome: ec.fil, filiais: [ec.fil], grupo: ec.supervisor ? null : ec.grupo, supervisor: ec.supervisor, nacional: false } : { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true };
      if (escX) {
        const Ex = await carregaEscopo(B, escX); const vOk = Ex.vend.concat(Ex.ocultos || []).find((v) => v.filial === B._ctxVend.filial && String(v.rca) === String(B._ctxVend.rca));
        if (vOk && !achaPessoa(Ex, sem(texto))) texto += ` vendedor ${vOk.rca} ${vOk.filial}`;
      }
    } catch (e) { /* segue sem */ }
  }
  const fm = sem(texto).match(FRX);
  const outra = (c.papel === 'gerente' || c.papel === 'supervisor' || c.papel === 'vendedor') && c.filial && fm && fm[1] !== c.filial ? `_Você vê só ${c.filial}${c.grupo ? ' · ' + titulo(c.grupo) : ''}; outras filiais são com a diretoria._\n\n` : '';
  const r0 = await respostaInterna(B, c, texto, anteriores);
  const bd = B.baseDe && B.baseDe();   /* base de hoje ainda vazia: avisa de que dia sao os numeros (nunca mostrar ontem como se fosse hoje) */
  const r = r0 && bd ? (r0.fraca ? fraca(`_⏳ A base de hoje ainda não carregou (a coleta começa cedo). Números de ${bd.split('-').reverse().slice(0, 2).join('/')}._\n\n` + r0, r0.fraca, r0.termo) : `_⏳ A base de hoje ainda não carregou (a coleta começa cedo). Números de ${bd.split('-').reverse().slice(0, 2).join('/')}._\n\n` + r0) : r0;
  // pergunta composta (Vitorio, 25/10/2026: "nao tem positivacao aberta por vendedor? ranking? e o ranking da champions?" -> so a 1a parte foi respondida)
  const tc = sem(texto);
  if (r && /Champions Triunfante/.test(r) && /PENALTI|IMPEDIMENTO|CARTAO|LANCE/.test(tc)) { const l = await respostaInterna(B, c, /IMPEDIMENTO/.test(tc) ? 'impedimentos' : /CARTAO/.test(tc) ? 'cartoes' : 'penaltis', anteriores); if (l) return outra + r + '\n\n' + l; }
  if (r && /CHAMPION|CHMAPION|CHAMPIOS|CAMPIONS|CHAMPI|\bLIGA\b/.test(tc) && !/Champions Triunfante|Liga AS/.test(r) && /\bE (O|A)\b|\?.*\?|\bTAMBEM\b/.test(tc)) { const l = await respostaInterna(B, c, 'liga', anteriores); if (l) return outra + r + '\n\n' + l; }
  // grava o novo estado da conversa (vendedor = o citado nesta pergunta, ou o da conversa)
  try {
    let up = null;
    try {
      const ec = escopoDoContato(c, sem(texto).match(FRX)); const escX = ec.rcaV ? null : ec.fil ? { nome: ec.fil, filiais: [ec.fil], grupo: ec.supervisor ? null : ec.grupo, supervisor: ec.supervisor, nacional: false } : { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true };
      if (escX) { const Ex = await carregaEscopo(B, escX); const p = achaPessoa(Ex, sem(texto)); if (p && p.tipo === 'vend' && !/^(GERENTE|VAGO|RCA\b|VENDA )/i.test(String(p.alvo.nome || ''))) up = p.alvo; }
    } catch (e) { up = null; }
    const listaCli = [];
    if (typeof r0 === 'string') {
      for (const m of r0.matchAll(/^(\d{1,2})\.\s+\*?([^(\n]+?)\*?\s+\(#(\d+)\)/gm)) {
        listaCli.push({ n: Number(m[1]), nome: m[2].trim(), id: m[3] });
      }
    }
    const novo = {
      filial: abre ? null : filCit || (up && up.filial) || ctx.filial || null,
      vend: abre || equipe ? null : up ? { rca: String(up.rca), filial: up.filial, nome: up.nome } : (filCit && ctx.vend && ctx.vend.filial !== filCit ? null : ctx.vend || null),
      assunto: t0.slice(0, 200),
      ultimoCliente: B._ctxUltCli || null,
      clientesLista: listaCli.length ? listaCli : (ctx.clientesLista || null)
    };
    if (c && c.celular && B.ctxGravar) await B.ctxGravar(c.celular, novo);
  } catch (e) { /* sem estado */ }
  const prefixo = outra && !/Você vê só|alçada|Olá/i.test(r || '') ? outra : '';
  const pre0 = (B && B._prefixo) || ''; if (B) B._prefixo = '';
  return r && (r.fraca ? fraca(pre0 + prefixo + r, r.fraca, r.termo) : pre0 + prefixo + r);
}

// AVALIAÇÃO DE ALÇADA (Vitório, 29/10/2026):
// Quando um supervisor perguntar algo que não esteja na alçada dele (filial inteira, outra filial, Brasil, gerência),
// responder de forma educada, profissional e solícita, explicando que a filial é com a gerência/diretoria
// e oferecendo proativamente os dados da equipe dele.
export function foraDoEscopoContato(c, texto) {
  if (!c || !c.papel) return null;
  const t = sem(texto).trim().replace(/\bCOTAS?\b/g, 'META');   // COTA = META (09/11/2026)
  const fm = t.match(FRX);

  // Coisas universais abertas a todos: Champions/Liga, ajuda, glossário, sugestão, horários, regras/regulamento
  if (/CHAMPION|CHMAPION|CHAMPIOS|CAMPIONS|CHAMPI|\bLIGA\b|\bAJUDA\b|\bGLOSSARIO\b|\bSUGEST(AO|OES)?\b|\bREGRAS?\b|\bPREMIA(CAO)?\b|\bHORARIOS?\b/i.test(t)) {
    return null;
  }

  // 1. SE FOR SUPERVISOR:
  if (c.papel === 'supervisor') {
    const nome = nome2(c.nome);
    const equipe = c.supervisor ? `Equipe ${nome2(c.supervisor)}` : 'sua equipe';
    const fil = c.filial || '';

    // Se fala explicitamente de sua equipe / time / vendedor / meus:
    const ehEquipe = /\b(EQUIPE|TIME|MEU TIME|MINHA EQUIPE|MEUS VENDEDORES|MEU VENDEDOR|MINHA META|MEUS NUMEROS|MEU FATURAMENTO|DA EQUIPE|DO MEU TIME|MEUS ZERADOS)\b/i.test(t);

    // 1a. Brasil / Nacional / Todas as filiais / Grupo todo / Rede
    if (/\b(BRASIL|NACIONAL|REDE|GRUPO TODO|TODAS AS FILIAIS)\b/i.test(t) && !ehEquipe) {
      return [
        `Olá, ${nome}! 👋`,
        '',
        `Como supervisor, seu acesso no Jota é exclusivo para acompanhar os números e os vendedores da sua equipe (*${equipe}*).`,
        '',
        `A visão consolidada do *Brasil todo* (todas as 11 filiais) é de alçada restrita à diretoria. _Você vê só a sua equipe na filial ${fil}; outras filiais são com a diretoria._`,
        '',
        `Mas estou à disposição para te apoiar com tudo do seu time na ${fil}! Você pode me perguntar:`,
        `• *"Como está meu time"* ou *"resumo da equipe"*`,
        `• *"Quanto falta para a meta"* (ritmo diário da equipe)`,
        `• *"Zerados hoje"* ou *"rota hoje"*`,
        `• *"Vendedor <código ou nome>"* para ver o detalhe de alguém do seu time.`,
        '',
        `🎯 *Sugestão do Jota:* quer ver os números da sua equipe agora? É só me pedir *"quanto falta pra meta da equipe"* ou *"como está meu time"*.`
      ].join('\n');
    }

    // 1b. Pergunta sobre OUTRA filial (ex.: supervisor de TCA perguntando de TPH)
    if (fm && fil && fm[1] !== fil && !ehEquipe) {
      return [
        `Olá, ${nome}! 👋`,
        '',
        `Como supervisor na filial ${fil}, você tem acesso exclusivo para acompanhar a sua equipe (*${equipe}*). Informações e números consolidados de outras filiais (${fm[1]}) são de alçada da diretoria e dos respectivos gerentes. _Você vê só ${fil}; outras filiais são com a diretoria._`,
        '',
        `Estou à disposição para te apoiar com todos os dados do seu time na ${fil}! Peça *"como está meu time"* ou *"quanto falta"* quando quiser.`
      ].join('\n');
    }

    // 1c. Pergunta sobre a FILIAL (seja a dele ou filial no geral)
    // Ex.: "como está a meta da filial tca", "meta da filial", "como está a filial", "faturamento da filial tca", "como está tca", etc.
    const querVend = /\b(VENDEDOR|VENDEDORA|RCA|SETOR)\b/i.test(t) || /\b\d{2,5}\b/.test(t);
    const temPalavraFilial = /\bFILIAL\b|\bFILIAIS\b/i.test(t);
    const pedeFilialDireta = fm && new RegExp(`^(COMO (ESTA|TA|VAI)|META|FATURAMENTO|FATURADO|POSITIVACAO|RESUMO|HOJE|NUMEROS?|SITUACAO)\\s+(DE |DA |EM )?${fm[1]}$`, 'i').test(t);
    const pedeFilialGenerica = /^(COMO (ESTA|TA|VAI)|META|FATURAMENTO|FATURADO|POSITIVACAO|RESUMO|HOJE|NUMEROS?|SITUACAO)\\s+(DE |DA |EM |NA )?FILIAL/i.test(t);

    if ((temPalavraFilial || pedeFilialDireta || pedeFilialGenerica) && !ehEquipe && !querVend) {
      return [
        `Olá, ${nome}! 👋`,
        '',
        `Como supervisor, seu acesso no Jota é exclusivo para acompanhar os números e os vendedores da sua equipe (*${equipe}*).`,
        '',
        `Os dados consolidados da *filial ${fil}* (faturamento total da filial, meta da filial e fechamento geral) são de alçada do gerente da filial e da diretoria. _Você vê só a sua equipe na filial ${fil}; outras filiais são com a diretoria._`,
        '',
        `Mas estou à disposição para te apoiar com tudo do seu time! Você pode me perguntar:`,
        `• *"Como está meu time"* ou *"resumo da equipe"* (faturamento e positivação)`,
        `• *"Quanto falta para a meta"* (ritmo diário da sua equipe)`,
        `• *"Zerados hoje"* ou *"rota hoje"*`,
        `• *"Vendedor <código ou nome>"* para ver o detalhe de alguém do seu time.`,
        '',
        `🎯 *Sugestão do Jota:* quer ver os números da sua equipe agora? É só me pedir *"quanto falta pra meta da equipe"* ou *"como está meu time"*.`
      ].join('\n');
    }

    // 1d. Pergunta sobre a Gerência / Geral
    if (/\b(GERENTE|GERENCIA|DO GERENTE|DA GERENCIA)\b/i.test(t) && !ehEquipe && !/SUPERVISOR/i.test(t)) {
      return [
        `Olá, ${nome}! 👋`,
        '',
        `Como supervisor, seu acesso no Jota é focado no acompanhamento da sua equipe (*${equipe}*). Os números consolidados da gerência são de alçada do gerente da filial e da diretoria. _Você vê só a sua equipe na filial ${fil}; outras filiais são com a diretoria._`,
        '',
        `Estou aqui para te apoiar com todos os dados do seu time! Peça *"como está meu time"* ou *"quanto falta"* quando quiser.`
      ].join('\n');
    }

    // 1e. Ranking de supervisores da filial
    if (/\bPOR SUPERVISOR\b|\bRANKING (DOS? )?SUPERVISORES?\b/i.test(t) && !ehEquipe) {
      return [
        `Olá, ${nome}! 👋`,
        '',
        `Como supervisor, seu acesso no Jota é exclusivo para acompanhar a sua equipe (*${equipe}*). O comparativo consolidado entre supervisores da filial é restrito à gerência e à diretoria. _Você vê só a sua equipe na filial ${fil}; outras filiais são com a diretoria._`,
        '',
        `Você pode consultar qualquer informação do seu time: faturamento, zerados, quem falta bater a meta e os vendedores da sua equipe!`
      ].join('\n');
    }
  }

  // 2. SE FOR VENDEDOR:
  if (c.papel === 'vendedor') {
    const nome = nome2(c.nome);
    const rca = c.rca ? `RCA ${c.rca}` : '';
    if (/\b(FILIAL|EQUIPE|TIME|SUPERVISOR|GERENTE|BRASIL|TODOS OS VENDEDORES|RANKING GERAL)\b/i.test(t) && !/\b(MEUS?|MINHA?|EU)\b/i.test(t)) {
      return [
        `Olá, ${nome}! 👋`,
        '',
        `Como vendedor, seu acesso no Jota é exclusivo para acompanhar a sua carteira, sua rota e as suas metas individuais (${rca}).`,
        '',
        `Os números consolidados da equipe e da filial são de alçada do seu supervisor e da gerência.`,
        '',
        `Mas posso te ajudar com tudo sobre o seu resultado! Você pode me perguntar:`,
        `• *"Quanto falta para a minha meta"*`,
        `• *"Minha rota de hoje"* ou *"clientes a visitar"`,
        `• *"Meus clientes positivados"`,
        `• *"O que oferecer"* ou *"+mix"*`,
        '',
        `🎯 *Sugestão do Jota:* quer ver como está o seu ritmo hoje? Me peça *"quanto falta para a minha meta"*!`
      ].join('\n');
    }
  }

  return null;
}

// FICHA DO CLIENTE NA CONVERSA (Vitorio, 31/10/2026: "ele pergunta a curva negativa... aparece um cliente... vai querer saber o que vendeu e o que oferecer"): acha o cliente
// na carteira de quem pergunta, pelo nome ou codigo, e segue com ele nas perguntas seguintes. Le UMA linha de historico_cliente pela chave primaria (filial, id_cliente).
function clienteNaCarteira(E, txt) {
  const t = sem(String(txt || '')).trim(), cod = (t.match(/\bCLIENTE\s*#?\s*(\d{3,7})\b|^#(\d{3,7})\b/) || []).slice(1).find(Boolean);
  if (!t) return null;
  let achou = null;
  for (const v of E.vend || []) for (const x of v.roteiroMes || []) {
    if (cod && String(x.id_cliente) === cod) return { c: x, v };
    for (const nome of [x.nome_cliente, x.razao_social]) { const n = sem(String(nome || '')).trim(); if (n.length >= 5 && (t === n || (n.length >= 10 && n.includes(' ') && ` ${t} `.includes(` ${n} `))) && (!achou || n.length > achou.n))   /* nome curto so se a mensagem for so ele: "na rota hoje" casava com o cliente NA ROTA (31/10/2026) */ achou = { c: x, v, n }; }
  }
  return achou;
}
const FICHA_ITENS = /O QUE (ELE |ELA |ESSE CLIENTE |O CLIENTE )?(COMPROU|COMPRA|LEVOU)|QUE (ELE |ELA )?(COMPROU|LEVOU)|QUANTO (ELE |ELA )?COMPROU|PRODUTOS? (DELE|DELA)|SKUS?\b/;
const FICHA_OFERTA = /OFERECER|OFERTA|SUGESTAO DE (PRODUTO|VENDA)|\+ ?MIX (DELE|DELA|DESSE)|O QUE (POSSO |DA PRA |DEVO )?(VENDER|LEVAR)/;
const FICHA_PEDIDOS = /(ULTIMOS?|ULTIMAS?) (PEDIDOS?|COMPRAS?|VISITAS?)|PEDIDOS? (DELE|DELA|DESSE)|HISTORICO/;
async function respResumoVendedores(B, E, V, modo, t) {
  const db = B.env && B.env.DB; if (!db || !V.length) return null;
  const linhas = await Promise.all(V.slice(0, 150).map((v) => db.prepare('SELECT json FROM ficha_cliente WHERE filial = ? AND id_cliente = ?').bind(String(v.filial), '_VEND_' + v.rca).first().then((r) => (r ? { v, j: JSON.parse(r.json) } : null)).catch(() => null)));
  const ok = linhas.filter(Boolean); if (!ok.length) return null;
  const nomeEsc = V.length === 1 ? vn(V[0]) : E.nome;
  if (modo === 'gap') {
    // PEDIDOS DE HOJE ENTRAM NO GAP (31/10/2026): a carga e da madrugada; pedido_status, gravado pelo coletor durante o dia, soma o que veio hoje
    const dHoje = hojeSP(), hojeCli = new Map();
    await Promise.all(ok.map(async ({ v }) => { try { const { results } = await db.prepare("SELECT id_cliente c, SUM(valor) s FROM pedido_status WHERE filial = ? AND rca = ? AND data_pedido = ? AND status <> 'CANCELADO' GROUP BY 1").bind(String(v.filial), String(v.rca), dHoje).all(); for (const x of results || []) hojeCli.set(v.filial + '|' + v.rca + '|' + x.c, Number(x.s) || 0); } catch (e) { /* fica sem o dia */ } }));
    const L = ok.flatMap(({ v, j }) => (j && j.gaps ? j.gaps : []).map((g) => { const h = (v && hojeCli.get(v.filial + '|' + v.rca + '|' + g.id)) || 0; return { ...g, v, mes: (g.mes || 0) + h, gap: (g.gap || 0) - h }; })).filter((g) => g && g.gap > 0).sort((a, b) => b.gap - a.gap);
    if (!L.length) return `📉 *Gap por cliente — ${nomeEsc}*: nenhum cliente abaixo da média dos 3 meses.`;
    return [`📉 *Maiores gaps de clientes — ${nomeEsc}*`, `_Mês atual x média dos 3 meses anteriores (${ok[0].j.meses || ''}), pelos pedidos não cancelados_`, '', ...L.slice(0, 20).map((g, i) => `${i + 1}. *${titulo(g.nome)}* (#${g.id})${V.length > 1 ? ' · ' + vn(g.v) : ''}\n   Média ${R$(g.media)} · mês ${R$(g.mes)} · gap *${R$(g.gap)}*`), ...(L.length > 20 ? [`… e mais ${L.length - 20}`] : []), '', SUGESTAO + `começar por ${titulo(L[0].nome)}; peça o nome do cliente para ver o que ele comprou e parou.`].join('\n');
  }
  const P = ok.flatMap(({ v, j }) => (j.cortes || []).map((c) => ({ ...c, v }))).sort((a, b) => String(b.data).localeCompare(String(a.data)));
  if (!P.length) return `✂️ *Cortes do mês — ${nomeEsc}*: nenhum pedido com corte nos dados de ontem para trás.`;
  const prod = new Map(); for (const c of P) for (const i of c.itens || []) { const x = prod.get(i.d) || { q: 0, n: 0 }; x.q += Number(i.q) || 0; x.n++; prod.set(i.d, x); }
  const top = [...prod].sort((a, b) => b[1].n - a[1].n);
  if (/PRODUTO|\bMIX\b|\bSKU|ITENS|QUAIS/.test(t) || V.length > 1) return [`✂️ *Cortes do mês — ${nomeEsc}*: *${P.length}* pedidos · ${prod.size} produtos`, '', '*Produtos mais cortados:*', ...top.slice(0, 15).map(([d, x]) => `• ${titulo(d)}: ${x.n} pedido(s)`),   /* sem unidades: o extrator grava 1 quando o CEVEN nao manda a quantidade cortada */ '', SUGESTAO + 'cite o setor para ver pedido a pedido.'].join('\n');
  return [`✂️ *Cortes do mês — ${nomeEsc}*: *${P.length}* pedidos`, '', ...P.slice(0, 15).map((c) => `• ${String(c.data).slice(8, 10)}/${String(c.data).slice(5, 7)} · nº ${c.num} · ${titulo(c.cli)} · ${titulo(c.cat || '')}\n   ${(c.itens || []).slice(0, 6).map((i) => titulo(i.d)).join(', ')}`), ...(P.length > 15 ? [`… e mais ${P.length - 15}`] : []), '', SUGESTAO + 'conferir com o cliente o que precisa voltar no próximo pedido.'].join('\n');
}
async function respFichaCliente(B, E, t, achado) {
  const { c: x, v } = achado, nome = titulo(x.nome_cliente || x.razao_social || 'cliente');
  B._ctxUltCli = { id: String(x.id_cliente), filial: String(v.filial), nome, cnpj: String(x.cnpj || '') };
  let fic = null;
  try { const r = B.env && B.env.DB ? await B.env.DB.prepare('SELECT json FROM ficha_cliente WHERE filial = ? AND id_cliente = ?').bind(String(v.filial), String(x.id_cliente)).first() : null; if (r) fic = JSON.parse(r.json); } catch (e) { fic = null; }
  const cnpjCli = String(x.cnpj || (fic && fic.cnpj) || '').replace(/\D/g, '');
  if (cnpjCli) B._ctxUltCli.cnpj = cnpjCli;
  const oferta = () => respOferecer(B, E, `OFERECER ${cnpjCli || String(x.id_cliente)}`).catch(() => null);
  if (FICHA_OFERTA.test(t)) return (await oferta()) || `🧺 *${nome}*: o +MIX não tem lista para este cliente agora.`;
  // FICHA DO DATA LAKE (31/10/2026): pedidos, itens e o que parou de TODO cliente, 1 linha pela chave primaria; quem pergunta sendo vendedor ve so os pedidos dele
  if (fic) {
    const dBr2 = (d) => d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) + '/' + String(d).slice(0, 4) : 'sem data';
    const Ps = (fic.ped || []).filter((p) => !E.rca || String(p.rca) === String(E.rca));
    const cab2 = `🏪 *Histórico do cliente — ${nome}* (#${x.id_cliente} · ${v.filial} · ${vn(v)})`;
    if (!Ps.length) return [cab2, E.rca ? 'Não tenho pedido deste cliente com o seu código no histórico.' : 'Não tenho pedido deste cliente no histórico.', '', SUGESTAO + 'peça "o que oferecer".'].join('\n');
    const ult2 = `Última compra: *${dBr2(Ps[0].data)}* · ${R$(Ps[0].valor)}`, itens2 = (Ps[0].itens || []).map((s) => `• ${titulo(s.d)}: ${N(s.q)} un. · ${R$(s.v)}`), parou2 = (fic.parou || []).filter((s) => !E.rca || String(s.rca) === String(E.rca)).map((s) => `• ${titulo(s.d)} · última: ${dBr2(s.ult)}`);
    if (FICHA_PEDIDOS.test(t)) return [cab2, '', '*Últimos pedidos:*', ...Ps.map((p) => `• ${dBr2(p.data)} · nº ${p.num} · ${R$(p.valor)} · ${titulo(String(p.status || 'sem status'))}${p.cortado > 0 ? ` · cortado ${R$(p.cortado)}` : ''}${(p.cortes || []).length ? `\n   ✂️ ${titulo(p.cat || 'Corte')}: ${p.cortes.slice(0, 6).map((i) => titulo(i.d)).join(', ')}` : ''}${E.rca ? '' : ` · ${p.rca}`}`), '', SUGESTAO + 'peça "o que oferecer" para a próxima visita.'].join('\n');
    return [cab2, ult2, ...(itens2.length ? ['', '*O que comprou na última compra:*', ...itens2.slice(0, FICHA_ITENS.test(t) ? 25 : 8)] : []), ...(parou2.length ? ['', '*Comprava e não compra há mais de 60 dias:*', ...parou2.slice(0, 8)] : []), '', SUGESTAO + 'peça "o que oferecer" ou "últimos pedidos dele".'].join('\n');
  }
  let h = null;
  try { const r = B.env && B.env.DB ? await B.env.DB.prepare('SELECT json, atualizado_em FROM historico_cliente WHERE filial = ? AND id_cliente = ?').bind(String(v.filial).toLowerCase() + '1', String(x.id_cliente)).first() : null; if (r) { h = JSON.parse(r.json); h.lido = r.atualizado_em; } } catch (e) { h = null; }
  const dBr = (d) => d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) + '/' + String(d).slice(0, 4) : 'sem data';
  const cab = `🏪 *${nome}* (#${x.id_cliente} · ${v.filial} · ${vn(v)})`;
  // Sem pedido no historico (Fora de Hora/TPA, 31/10/2026: o app do CEVEN tambem vem vazio): diz isso e mostra as visitas do mes, com a justificativa
  if (!h) {
    const vis = (v.roteiroMes || []).filter((y) => String(y.id_cliente) === String(x.id_cliente) && (y.motivo_nao_visita || y.checkin_horario || /VISITADO|EFETIVADO|JUSTIFICADO/.test(String(y.status || '')))).sort((a, b) => String(b.data_visita).localeCompare(String(a.data_visita)));
    return [cab, 'Não há pedidos deste cliente no histórico.', ...(vis.length ? ['', '*Visitas do mês:*', ...vis.slice(0, 6).map((y) => `• ${dBr(y.data_visita)} · ${titulo(String(y.status || 'sem status'))}${y.motivo_nao_visita ? ' · ' + y.motivo_nao_visita : ''}`)] : ['Sem visita registrada no mês.']), '', SUGESTAO + 'peça "o que oferecer" para ver a lista do +MIX dele.'].join('\n');
  }
  const itens = (h.skus_ultima_venda || []).map((s) => `• ${titulo(s.descricao)}: ${N(s.quantidade)} un. · ${R$(s.total)}`);
  const parou = (h.skus_parou || []).map((s) => `• ${titulo(s.descricao)}`);
  const ultima = `Última compra: *${dBr(h.ultima_compra_data)}* · ${R$(h.ultima_compra_valor)}`;
  if (FICHA_PEDIDOS.test(t)) {
    const P = (h.ultimas_visitas || []).filter((p) => p.num_pedido);
    return [cab, ultima, '', P.length ? '*Últimos pedidos:*' : 'Sem pedidos nas últimas visitas gravadas.', ...P.map((p) => `• ${dBr(p.data_visita)} · nº ${p.num_pedido} · ${R$(p.total_clube)} · ${titulo(String(p.status_pedido || 'sem status'))}${(p.itens_cortados || []).length ? ` · ${p.itens_cortados.length} item(ns) cortado(s)` : ''}`), '', SUGESTAO + 'peça "o que oferecer" para a próxima visita.'].join('\n');
  }
  if (FICHA_ITENS.test(t)) return [cab, ultima, '', itens.length ? '*O que comprou na última compra:*' : 'Sem itens gravados da última compra.', ...itens.slice(0, 15), ...(parou.length ? ['', '*Comprava e parou:*', ...parou.slice(0, 8)] : []), '', SUGESTAO + 'peça "o que oferecer" para a próxima visita.'].join('\n');
  return [cab, ultima, ...(itens.length ? ['', '*Última compra:*', ...itens.slice(0, 8)] : []), ...(parou.length ? ['', '*Comprava e parou:*', ...parou.slice(0, 5)] : []), '', SUGESTAO + 'peça "o que oferecer" ou "últimos pedidos dele".'].join('\n');
}
export async function respostaInterna(B, c, texto, anteriores) {
  let t = sem(texto).replace(/\bCOTAS?\b/g, 'META').replace(/\bMETAS? DE POSITIVACAO (DE|DA|DO) /g, 'POSITIVACAO $1 ').replace(/\bMETAS? FINANCEIRAS?\b/g, 'META');   /* 22/11/2026: 'meta de positivacao de Arcor' = 'positivacao de Arcor' (item 13 do menu) */   // COTA = META (Vitorio, 09/11/2026: 'quando usam a palavra COTA querem saber da META')
  // CLIENTE POR 'COD' OU CNPJ (sugestoes do Vitorio 06/11/2026: 'historico cliente cod 250900' e o CNPJ viravam '#4000162'):
  // 'cliente cod/codigo/n 250900' = 'cliente 250900'; CNPJ (14 digitos, com ou sem ponto/barra) acha o codigo na ficha do D1
  if (/\bCLIENTE\s+(COD(IGO)?|N[UO]M(ERO)?|N)\.?\s*#?\d/.test(t)) t = t.replace(/\bCLIENTE\s+(COD(IGO)?|N[UO]M(ERO)?|N)\.?\s*#?(?=\d)/, 'CLIENTE #');
  { // 18/11/2026 (Fernando/TPH: "077327225000113 tudo que foi vendido" caiu na IA generica): CNPJ com um zero a mais na frente (15 digitos) vale;
    // "esse cliente" sem codigo = o CNPJ da mensagem anterior; procura tambem nos clientes do GEROT (ago em diante), nao so na ficha
    const doTexto = (s) => { const m = String(s || '').replace(/[.\-\/]/g, '').match(/\b0?\d{14}\b/); return m ? (m[0].length === 15 ? m[0].slice(1) : m[0]) : null; };
    let cn = doTexto(texto);
    if (!cn && /\b(ESSE|DESSE|ESTE|DESTE|MESMO|NESSE|NESTE) CLIENTE\b/.test(t) && anteriores && anteriores.length) for (const a of anteriores.slice(0, 3)) { cn = doTexto(a); if (cn) break; }
    const cnpjPuro = /^\s*0?\d{14}\s*$/.test(String(texto || '').replace(/[.\-\/\s]/g, ''));
    if (cn && B.env && B.env.DB && (cnpjPuro || /CLIENTE|CNPJ|HIST|FICHA|COMPR|VEND/.test(t))) {
      try {
        let r = await B.env.DB.prepare('SELECT id_cliente FROM ficha_cliente WHERE json LIKE ? LIMIT 1').bind('%"cnpj":"' + cn + '"%').first();
        if (!(r && r.id_cliente)) { const g = await B.env.DB.prepare('SELECT cliente FROM gerot_cliente_mes WHERE cnpj = ? ORDER BY mes DESC LIMIT 1').bind(cn).first().catch(() => null); if (g && g.cliente) r = { id_cliente: g.cliente }; }
        if (r && r.id_cliente) t = 'CLIENTE #' + r.id_cliente; else return `🔎 Não achei nenhum cliente com o CNPJ *${cn}* nas vendas de agosto para cá (GEROT) nem na ficha. Confere os números ou me manda o código do cliente.`;
      } catch (e) { /* segue */ }
    }
  }
  // "Sugestao" sozinha (27/10/2026, Thiago/Sueli/Rodrigo: a IA inventava uma resposta): pede a sugestao
  if (/^\W*SUGEST(AO|OES|AO DO JOTA)?\W*$/.test(t)) return '💡 Pode mandar! Escreva *"sugestão:"* e o que você quer que eu faça diferente (ex.: "sugestão: mandar a meta de cada vendedor"). Vai direto para o time que me treina.';
  // escopo: gerente = a filial dele; diretoria = a filial citada, senao o Brasil
  const fm = t.match(FRX);
  if (c.papel === 'vendedor' && !(c.filial && c.rca)) return 'Seu cadastro no Jota está sem filial ou código RCA. Peça para a diretoria completar na tela de contatos.';
  const { fil, grupo, supervisor, rcaV, preso } = escopoDoContato(c, fm);
  const esc = rcaV ? { nome: nome2(c.nome) + ' (RCA ' + rcaV + ')', filiais: [fil], grupo: null, supervisor: null, rca: rcaV, nacional: false }
    : fil ? { nome: supervisor ? 'Equipe ' + nome2(supervisor) + ' (' + fil + ')' : fil + (grupo ? ' · ' + titulo(grupo) : ''), filiais: [fil], grupo: supervisor ? null : grupo, supervisor, nacional: false } : { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true };
  // 16/11/2026 (Allison/TPH 20:02: "Como foi a venda da minha equipe hj?" -> painel do MES): 'hj' = hoje; supervisor/gerente perguntando do DIA da equipe
  // (sem citar vendedor nem mes) = o dia da equipe pelo Clube, com meta do dia, pior vendedor primeiro e quem ficou na mesa.
  t = t.replace(/\bHJ\b/g, 'HOJE');
  const tOrig = (B._t0 || t).replace(/\bHJ\b/g, 'HOJE');
  const ehReclamacaoMsg = (/\b(SERIO QUE|CAGAD\w*|DIVAGOU|UMA BOSTA|UMA MERDA|PORCARIA|HORRIVEL)\b|^\W*(VOCE|VC|MAS VOCE|MAS VC) (SO |NAO |RESPONDEU|DIVAGOU|MOSTROU)|FOI ISSO QUE PERGUNTEI|NAO E ISSO QUE|DE NOVO VOCE|PRECISA AJ?USTAR AS RESPOSTAS/.test(tOrig)) && !/\b\d{2,}\b/.test(tOrig) && !/ROTA|META|POSITIVA|LIGA|CURVA|MIX|RECORR|DEVOLU/.test(tOrig);
  if (ehReclamacaoMsg) return 'Entendi, a resposta anterior não atendeu, e registrei isso. Me diga em uma linha o que você quer ver: quem (filial, supervisor ou vendedor), qual indicador e qual período.';
  const ehAnaliticaExec = Boolean(c && /^(diretoria|ceo|gerente|admin)$/i.test(String(c.papel || '')) && /INDUSTRI|FORNECEDOR/.test(t) && (/SEM VEND|NAO VEND|ZERAD/.test(t) || (/\b(QUANTAS|QUAIS|POR QUE|PORQUE|QUAL O MOTIVO|ANALISE|DIAGNOSTIC|ESTRATEG)\b/.test(t) && /HOJE|META/.test(t))));
  // ROTEADOR POR INTENCAO (17/11/2026, plano bloco 1): reconhece a intencao e chama UMA resposta; o que nao reconhece segue o roteamento antigo
  if (!ehAnaliticaExec) { const { rotearIntencao } = await import('./intencao.js'); const ri = await rotearIntencao(B, c, (B._t0 && t.startsWith(B._t0) ? B._t0 : t).replace(/\bHJ\b/g, 'HOJE'), { esc, rcaV, fil, anteriores, interno: (q) => { B._t0 = null; return respostaInterna(B, c, q, anteriores); } }).catch(() => null); if (ri) return ri; }
  // 01/12/2026 (Jorge Boni, Alex, Alessandro: 'fechamento por vendedor de novembro', 'fechamento do mes passado', 'meta de novembro' respondiam DEZEMBRO):
  //   supervisor/gerente com MES QUE JA FECHOU = fechamento da equipe naquele mes, vendedor a vendedor (GEROT do mes fechado)
  if (!rcaV && (c.papel === 'supervisor' || c.papel === 'gerente') && B.env && B.env.DB) {
    const NMf = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'], hjf = hojeSP(), ifm = NMf.findIndex((n) => new RegExp('\\b' + n + '\\b').test(t));
    const ymf = /MES (PASSADO|ANTERIOR)/.test(t) ? new Date(Date.parse(hjf.slice(0, 7) + '-15T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 7) : ifm >= 0 ? (ifm + 1 > Number(hjf.slice(5, 7)) ? String(Number(hjf.slice(0, 4)) - 1) : hjf.slice(0, 4)) + '-' + String(ifm + 1).padStart(2, '0') : null;
    if (ymf && ymf < hjf.slice(0, 7) && ymf >= '2026-08' && /FECH|RESULTADO|\bMETAS?\b|FATUR|VEND[AIE]|PERFORMANCE|DESEMPENHO/.test(t) && !/INDUSTRI|FORNECED|CURVA|JUSTIFIC|POSITIVA|RECORR|CORTE|DEVOLU|\bMIX\b|COMISS|\bRV\b|PREMIA|CLIENTE|MOTIVO|VISITA|LIGA|CHAMPI/.test(t)) {
      try {
        const Ef = await carregaEscopo(B, esc), V = (Ef.vend || []).concat(Ef.ocultos || []), rc = [...new Set(V.map((v) => Number(v.rca)).filter((x) => x > 0))], ff = Ef.filiais[0];
        if (rc.length) {
          const { results: RF } = await B.env.DB.prepare('SELECT rca, MAX(vendedor) nome, SUM(COALESCE(fat_liq, 0)) f, SUM(COALESCE(meta, 0)) m, SUM(COALESCE(carteira, 0)) ca, SUM(COALESCE(pos, 0)) p, MAX(COALESCE(meta_pos, 0)) mp FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? AND CAST(COALESCE(rca_int, rca) AS INTEGER) IN (' + rc.map(() => '?').join(',') + ') GROUP BY CAST(COALESCE(rca_int, rca) AS INTEGER)').bind(ymf, ff, ...rc).all();
          const Lf = (RF || []).filter((x) => Number(x.f) || Number(x.m)).sort((a1, b1) => (Number(b1.m) ? b1.f / b1.m : 0) - (Number(a1.m) ? a1.f / a1.m : 0));
          if (Lf.length) {
            const nomeMf = titulo(NMf[Number(ymf.slice(5)) - 1].toLowerCase()).replace('Marco', 'Março'), pc1 = (a1, b1) => b1 ? (Math.round(a1 / b1 * 1000) / 10).toString().replace('.', ',') + '%' : '—';
            const Tf = Lf.reduce((a1, x) => ({ f: a1.f + Number(x.f), m: a1.m + Number(x.m) }), { f: 0, m: 0 }), bat = Lf.filter((x) => Number(x.m) && Number(x.f) >= Number(x.m)).length;
            const st = await B.env.DB.prepare('SELECT posicao FROM gerot_coleta_status WHERE mes = ? ORDER BY id DESC LIMIT 1').bind(ymf).first().catch(() => null);
            return [`🏁 *Fechamento de ${nomeMf} — ${Ef.nome}* (mês fechado)`, `💰 Faturado líquido: *${R$(Tf.f)}* de ${R$(Tf.m)} → *${pc1(Tf.f, Tf.m)}*`, `🏆 Bateram a meta: *${bat} de ${Lf.length}* vendedores`, '', '*Por vendedor (maior % primeiro):*',
              ...Lf.map((x, i) => `${i + 1}. *${x.rca} - ${titulo(String(x.nome || '').toLowerCase()).split(' ').slice(0, 2).join(' ')}*: ${R$(Number(x.f))} de ${R$(Number(x.m))} (*${pc1(Number(x.f), Number(x.m))}*)${Number(x.m) && Number(x.f) >= Number(x.m) ? ' ✅' : ''} · positivação ${N(Number(x.p))}${Number(x.mp) ? ' de ' + N(Number(x.mp)) : ''}`),
              '', `_GEROT${st && st.posicao ? ' · ' + st.posicao : ''} · mês fechado ${ymf.slice(5)}/${ymf.slice(0, 4)}_`].join('\n');
          }
        }
      } catch (e) { /* segue o roteamento normal */ }
    }
  }
  // 17/11/2026: antes de o dia comecar (antes das 7h, ou sem visita nem venda), pergunta do DIA da equipe = rota planejada + ultimo dia util
  if (!rcaV && (c.papel === 'supervisor' || c.papel === 'gerente') && /\b(HOJE|ZERAD\w*|ROTA|VISITAS?|SEM PEDIDO|FECHAMENTO DO DIA)\b/.test(t) && !/\bMES\b|CURVA|LIGA|CHAMPI|DEVOLU|RECORR|INDUSTRIA|PEDIDO\D{0,6}\d/.test(t)) {
    try { const E0 = await carregaEscopo(B, esc), ps = achaPessoa(E0, t); if (!(ps && ps.tipo === 'vend')) { const pd = await respPreDia(B, E0); if (pd) return pd; } } catch (e) { /* segue */ }
  }
  if (!rcaV && (c.papel === 'supervisor' || c.papel === 'gerente') && /\bHOJE\b/.test(t) && /EQUIPE|TIME|MEU|MINHA|VENDA|VENDEU|VENDEMOS|NUMEROS|RESULTADO|DIGITAD|COMO (ESTA|FOI|TA)|ATUALIZ/.test(t) && !/\bMES\b|CURVA|LIGA|CHAMPI|ROTA DE HOJE|ZERAD|DEVOLU|BLOQUEAD|RECORR|INDUSTRIA|PEDIDO\D{0,6}\d/.test(t)) {
    try { const E0 = await carregaEscopo(B, esc), ps = achaPessoa(E0, t); if (!(ps && ps.tipo === 'vend')) { const r = await respHojeEquipe(B, E0); if (r) return r; } } catch (e) { /* segue o caminho de antes */ }
  }
  if (/^\W*(OI+|OLA+|E AI|AJUDA|MENUS?|INICIO|COMECAR|BOM DIA+|BOA TA?RDE+|BOA RA+RDE+|BOA NOITE+|FALA+(?: PRA MIM)?)\b(?:\W+JOTA\b)?[ !?.,]*$|O QUE (VOCE|VC) (SABE|FAZ|RESPONDE)|^AJUDA/.test(tOrig)) return respAjuda(c);
  if (/O QUE (E|EH|SIGNIFICA)|COMO FUNCIONA|COMO (E|EH) CALCULAD|QUE QUER DIZER|DEFINICAO/.test(t)) { const g = respGlossario(t); if (g) return g; }
  // POSICAO DO SUPERVISOR NO BRASIL (Washington/API, 01/11/2026: "Fechamento time nivel Brasil", "minha posicao ranking nivel Brasil supervisor"): a posicao e dele; os numeros dos outros nao aparecem.
  if (c.papel === 'supervisor' && c.supervisor && B.env && B.env.DB && ((/RANKING|POSICAO|COLOCACAO|\bLUGAR\b/.test(t) && /BRASIL|SUPERVISOR/.test(t)) || (/FECHAMENTO/.test(t) && /BRASIL/.test(t)))) {
    const hj = hojeSP(), NMs = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'], fechado = Number(hj.slice(8)) <= 5 || /FECHAMENTO/.test(t) && Number(hj.slice(8)) <= 5;
    const ym = fechado ? new Date(Date.parse(hj.slice(0, 7) + '-15T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 7) : hj.slice(0, 7);
    const u = await B.env.DB.prepare('SELECT MAX(data_ref) d FROM varredura_central_rca WHERE data_ref >= ? AND data_ref <= ?').bind(ym + '-01', ym + '-31').first();
    if (u && u.d) {
      const { results: L } = await B.env.DB.prepare("SELECT a.sup_nome s, cc.canal c, v.filial_sigla f, json_extract(v.dashboard_json,'$.financeiro.faturado_bruto') b, json_extract(v.dashboard_json,'$.financeiro.devolucao') dv, json_extract(v.dashboard_json,'$.financeiro.meta') m, json_extract(v.dashboard_json,'$.positivacao.realizado') pr, json_extract(v.dashboard_json,'$.positivacao.meta') pm FROM varredura_central_rca v JOIN arvore_supervisores a ON a.filial = v.filial_sigla AND a.rca = CAST(v.rca_codigo AS TEXT) LEFT JOIN canal_ceven cc ON cc.filial = v.filial_sigla AND cc.rca = CAST(v.rca_codigo AS TEXT) WHERE v.data_ref = ? AND v.dashboard_json IS NOT NULL").bind(u.d).all();
      const soAS = /\bAS\b/.test(t), soVj = /\bVAREJO\b/.test(t), cls = soAS ? ' (só AS)' : soVj ? ' (só varejo)' : '';
      const G = new Map(); for (const x of L || []) { if (!x.s || /^(VAGO|GERENTE|SEM SUPERVISOR)/i.test(x.s)) continue; const ehAS = /\bAS\b/.test(String(x.c || '').toUpperCase()); if ((soAS && !ehAS) || (soVj && !/VJ/.test(String(x.c || '').toUpperCase()))) continue; const k = x.f + '|' + sem(x.s), o = G.get(k) || { liq: 0, m: 0, pr: 0, pm: 0 }; o.liq += (Number(x.b) || 0) - (Number(x.dv) || 0); o.m += Number(x.m) || 0; o.pr += Number(x.pr) || 0; o.pm += Number(x.pm) || 0; G.set(k, o); }
      const R1 = [...G].filter(([, o]) => o.m > 0).sort((a, b) => b[1].liq / b[1].m - a[1].liq / a[1].m), R2 = [...G].filter(([, o]) => o.pm > 0).sort((a, b) => b[1].pr / b[1].pm - a[1].pr / a[1].pm), eu = String(c.filial).toUpperCase() + '|' + sem(c.supervisor), i1 = R1.findIndex(([k]) => k === eu), i2 = R2.findIndex(([k]) => k === eu), me = G.get(eu);
      if (me && i1 >= 0 && me.liq > 0) return [`🏁 *${fechado ? 'Fechamento de ' + NMs[Number(ym.slice(5)) - 1] : 'Mês até agora'} — Equipe ${nome2(c.supervisor)} (${c.filial})* (CEVEN, foto do mês)`, `💰 Faturado líquido: *${R$(me.liq)}* de ${R$(me.m)} → *${pctTxt(me.liq / me.m * 100)}*`, `👥 Positivação: *${me.pr}* de ${Math.round(me.pm)} (${pctTxt(me.pr / me.pm * 100)})`, '', `🏆 *Sua posição entre os supervisores do Brasil${cls}:*`, `• Meta de faturamento: *${i1 + 1}º de ${R1.length}*`, i2 >= 0 ? `• Positivação: *${i2 + 1}º de ${R2.length}*` : ''].filter(Boolean).join('\n');
      return `Não tenho o fechamento da sua equipe${cls} na foto de ${u.d.split('-').reverse().join('/')}, então não vou passar posição.`;
    }
  }
  const foraEscopo = foraDoEscopoContato(c, texto);
  if (foraEscopo) return foraEscopo;
  // ENTRADA DIRETA (auditoria 01/11/2026): perguntas reais que a cadeia de regras abaixo mandava para a resposta errada. Prova: testes/jota_falhas_reais.mjs
  {
    // pergunta interna (o Jota se perguntando) nunca volta para o indice do vendedor
    const reenvia = async (q) => { const o = B.semIndice; B.semIndice = true; try { return await respostaPronta(B, c, q, []); } finally { B.semIndice = o; } };
    // INDICE LIMITADO DO VENDEDOR (Vitorio, 09/11/2026: "vai ter um indice quando ele falar alguma coisa... se selecionar o 1 a resposta vai estar pronta...
    // tudo vai ter indice limitado para o vendedor"). Qualquer texto do vendedor = o indice (com o assunto sugerido); a resposta sai so pelo numero.
    // Passam direto so o que precisa de dado digitado: codigo/CNPJ do cliente, "tem <produto>", SIM de confirmacao, numero de cliente de uma lista.
    if (rcaV && !B.semIndice) {
      const { MENU_VENDEDOR, SUB_VENDEDOR, temaDoTexto, respMenuVendedor } = await import('./respostas/liga_mix.js');
      const eu = `VENDEDOR ${rcaV}`, ult = String(B.ultOut || '');
      if (/〔M:/.test(ult) && /^\W*(ESCREVA |VER |QUERO )?MAIS\W*$/.test(t)) return respMenuVendedor(c);
      const interno = async (q) => { const o = B.semIndice; B.semIndice = true; try { return await respostaPronta(B, c, q, []); } finally { B.semIndice = o; } };
      const nm = t.match(/^\W*(\d{1,2})(?:[.,](\d{1,2}))?\W*$/);
      const emSubmenu = /MENU DO JOTA/.test(ult) || /📌 \*Quer detalhar\?\*/.test(ult) || /〔\d{1,2}〕/.test(ult);   // 21/12/2026: depois da resposta de um item do menu, o numero e do menu (nao um cliente de uma lista antiga da conversa)
      const idListaUlt = nm && !nm[2] ? (ult.match(new RegExp('^' + nm[1] + '\\.\\s+.*?\\(#(\\d+)\\)', 'm')) || [])[1] : null;
      const idListaCtx = !idListaUlt && nm && !nm[2] && !emSubmenu && B._ctxClientes ? (B._ctxClientes.find((x) => x.n === Number(nm[1])) || {}).id || null : null;
      const clienteDaLista = Boolean(idListaUlt || idListaCtx);
      const ehMatinalOuLance = /\b(MATINAL|RESUMO MATINAL|PAINEL MATINAL|MINHA MATINAL)\b|\b(CARD|CARDS) (DA EQUIPE|DO TIME|DA FILIAL|DO SUPERVISOR|DA SUPERVISORA|DE VENDAS|DO BRASIL|MATINAL|INDUSTRIA\w*)|\b(MEU|MANDA|ENVIA|GERA|VER|MOSTRA) (O )?CARD\b|^\W*CARD\W*$/.test(t) || /\b(PENALTI|PENALTIS|PENALIDADE|IMPEDIMENTO|CARTAO|CARTOES|VERMELHO|AMARELO|GOL CONTRA|HAT ?TRICK|DEFESA|LANCE|LANCES)\b/.test(t);
      const ehContCliente = Boolean(B._ctxUltCli && (FICHA_ITENS.test(t) || FICHA_OFERTA.test(t) || FICHA_PEDIDOS.test(t) || /\bHISTORIC\w*\b/.test(t)));
      const ehEstrategico = /\b(FEFO|ESTOQUE WINTHOR|PCEST|RUPTURA|ESTOQUE PARADO|DRE|MARGEM DE CONTRIBUICAO|HISTOGRAMA|CURVA NEGATIVA DE MARGEM|MARGEM NEGATIVA|RFV|PMI|CLIVEN|CADASTRO DE CLIENTES|VISAO CAMPO|JBP|TMF)\b|DESVIO DO MES|DESVIO MES|ARVORE DE DESVIO|DECOMPOSICAO DA META|BATALHA NAVAL|CARRINHO IDEAL|POR REDE|REDES DE CLIENTES|RANKING DE REDES|FATURAMENTO POR REDE/.test(t);
      const passa = ehEstrategico || (/FECHAMENTO/.test(t) && !/PASSADO|ANTERIOR/.test(t)) /* 29/11/2026: 'meu fechamento do mes (11/2026)' virava o menu 'fechamento do mes passado' (outubro) */ || /\b\d{7,11}\b/.test(t) /* 16/11/2026: numero de pedido nunca e opcao de menu */ || /\b(JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)\b/.test(t) /* 22/11/2026: 'meta de setembro' virava o menu 'fechamento do mes passado' (outubro) */ || clienteDaLista || ehMatinalOuLance || ehContCliente || /^\W*(SIM|OK|SALVEI|SALVO|CONFIRMADO)\W*$/.test(t) || /CLIENTE\s*#?\s*\d{3,}|#\d{3,}|\b\d{11,14}\b/.test(t) || /^\W*(JOTA\W+)?(TEM|TEMOS|VENDE|VENDEMOS)\s+\S/.test(t) || /^\W*CAMPANHA\s+[A-Z]{3,}/.test(t) || /CODIGO DO CLIENTE/i.test(ult) && /\d{3,}/.test(t);
      // 10/11/2026 (Vitorio): opcoes do tema numeradas 1, 2, 3 (nao 1.1); o marcador 〔k〕 guarda o tema para o proximo numero e para o "ver mais"
      const rodape = (k) => (SUB_VENDEDOR[k] ? ['', `📌 *Quer detalhar?* Digite o número 〔${k}〕`, ...SUB_VENDEDOR[k].map(([rot], i) => `*${i + 1}* ${rot}`), '*0* Voltar ao menu'] : ['', `*0* Voltar ao menu 〔${k}〕`]).join('\n');
      const abre = async (k, s) => {
        const item = MENU_VENDEDOR[k - 1];
        if (!item) return `Esse número não está no menu. Escolha de 1 a ${MENU_VENDEDOR.length}.\n\n` + respMenuVendedor(c);
        let chave = item[1];
        if (s != null) { const sub = (SUB_VENDEDOR[k] || [])[s - 1]; if (!sub) return `A opção ${k}.${s} não existe.` + rodape(k); chave = sub[1]; }
        let r;
        if (chave === '__curva__') r = await interno(`curva negativa do ${eu}`);
        else if (chave === '__rv__') r = await interno('meu rv');
        else if (chave === '__devol__') {
          // 21/11/2026 (auditoria dos analistas): as notas do CEVEN pararam em 11/11 e o menu dizia 'nenhuma' com R$ 1.418 a R$ 7.514 no GEROT.
          // Agora = GEROT: por motivo (Motivo > Filial > Supervisor > Vendedor) e, sem a abertura, o total do vendedor no mes (o mesmo numero do 'como estou').
          const Ev = await carregaEscopo(B, esc), v = Ev.vend[0];
          if (!v) r = 'Não achei os seus dados na base agora.';
          else { const G = await import('./respostas/gestao_gerot.js'); r = await G.respDevolucaoMotivoVend(B, { filiais: [v.filial], rcas: [String(v.rca)], nome: vn(v) }).catch(() => null) || await G.respDevolucaoGerot(B, { filiais: [v.filial], rca: String(v.rca), nome: vn(v) }).catch(() => null) || `↩️ *Devoluções no mês — ${vn(v)}*: nenhuma devolução no GEROT neste mês.`; }
        }
        else if (chave === 'fechamento do mes passado') {
          // FECHAMENTO COM AS INDUSTRIAS (Vitorio, 10/11/2026: 'so tem isso de KPIs? e as industrias? positivacao por industrias?'): GEROT do mes passado, do proprio vendedor
          { const u0 = B.ultOut; B.ultOut = ''; try { r = await interno(chave); } finally { B.ultOut = u0; } }   // o texto do menu desviava para o historico de pedidos
          try {
            const Ev = await carregaEscopo(B, esc), v = Ev.vend[0], d0 = new Date(hojeSP() + 'T12:00:00Z'); d0.setUTCDate(1); d0.setUTCMonth(d0.getUTCMonth() - 1);
            const mesA = d0.toISOString().slice(0, 7), { nomeForn } = await import('./respostas/metas_industria.js');
            const { results: G } = v && B.env && B.env.DB ? await B.env.DB.prepare('SELECT dados FROM gerot_vendas WHERE mes = ? AND filial = ? AND rca = ?').bind(mesA, String(v.filial), String(v.rca)).all() : { results: [] };
            const I = new Map();
            for (const g of G || []) { let d = {}; try { d = JSON.parse(g.dados || '{}'); } catch (e) { continue; } const nm = nomeForn(d.Fornecedor), x = I.get(nm) || { meta: 0, fat: 0, pos: 0 }; x.meta += Number(d['Meta (R$)']) || 0; x.fat += Number(d['Faturado líquido (R$)']) || 0; x.pos += Number(d['Positivação (filial + CNPJ)']) || 0; I.set(nm, x); }
            const com = [...I].filter(([, x]) => x.meta > 0).sort((a, b) => b[1].meta - a[1].meta), sem = [...I].filter(([, x]) => !(x.meta > 0) && x.fat > 0).sort((a, b) => b[1].fat - a[1].fat);
            if (com.length || sem.length) r = String(r) + '\n\n' + [`🏭 *Indústrias em ${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][d0.getUTCMonth()]}* (GEROT)`,
            ...com.map(([nm, x]) => `${x.fat >= x.meta ? '✅' : x.fat >= 0.8 * x.meta ? '🟡' : '🔴'} *${nm}*: ${R$(x.fat)} de ${R$(x.meta)} (${(x.fat / x.meta * 100).toFixed(1).replace('.', ',')}%) · positivação *${N(x.pos)}* clientes`),
            ...(sem.length ? ['_Sem meta:_ ' + sem.slice(0, 6).map(([nm, x]) => `${nm} ${R$(x.fat)} (${N(x.pos)} cli.)`).join(' · ')] : [])].join('\n');
          } catch (e) { /* sem GEROT: fica o fechamento do CEVEN */ }
        }
        else if (chave === '__cortes__') {
          // CORTES DO MES (Vitorio, 10/11/2026: 'quer saber o que cortou, o que mais cortou, de quem cortou, quanto cortou... subsidios para atuar')
          // pedido_status do proprio vendedor; itens = lista itens_cortados do CEVEN (itens_cortados_json, gravada desde 10/11/2026). Sem item lido = so o valor do pedido.
          const Ev = await carregaEscopo(B, esc), v = Ev.vend[0], mes = hojeSP().slice(0, 7);
          // 17/11/2026: cortes pelo GEROT (comercial x logistico por pedido e por industria); a linha do tempo do CEVEN so se o GEROT nao responder
          if (v) { const rg = await (await import('./respostas/pedidos_gerot.js')).respCortesGerot(B, v.filial, [v.rca], vn(v)).catch(() => null); if (rg) { r = rg; } }
          let P = [];
          if (v && B.env && B.env.DB) {
            const q = (col) => B.env.DB.prepare("SELECT num, id_cliente, data_pedido, valor, valor_winthor, categoria_corte" + col + " FROM pedido_status WHERE filial = ? AND rca = ? AND substr(data_pedido, 1, 7) = ? AND categoria_corte IN ('COMERCIAL', 'LOGISTICA', 'AMBOS') ORDER BY data_pedido DESC").bind(String(v.filial), String(v.rca), mes).all();
            try { P = (await q(', itens_cortados_json')).results || []; } catch (e) { P = (await q('')).results || []; }
          }
          const tipo = { COMERCIAL: 'Comercial', LOGISTICA: 'Logística', AMBOS: 'Comercial + Logística' };
          const corte = (p) => Math.max(0, (Number(p.valor) || 0) - (Number(p.valor_winthor) || 0));
          const nomeCli = new Map((v && Array.isArray(v.roteiroMes) ? v.roteiroMes : []).map((c) => [String(c.id_cliente), titulo(c.nome_cliente || c.razao_social || '')]));
          const cli = (id) => (nomeCli.get(String(id)) || 'Cliente') + ' (#' + id + ')';
          if (r && /Cortes do mês/.test(String(r))) { /* ja respondido pelo GEROT */ }
          else if (!v) r = 'Não achei os seus dados na base agora.';
          else if (!P.length) r = '✂️ *Cortes no mês — ' + vn(v) + '*: nenhum pedido com corte em ' + mes.slice(5, 7) + '/' + mes.slice(0, 4) + '. 👏';
          else {
            const tot = P.reduce((s, p) => s + corte(p), 0), porTipo = new Map(), porCli = new Map(), porProd = new Map(); let comItens = 0;
            for (const p of P) {
              porTipo.set(p.categoria_corte, (porTipo.get(p.categoria_corte) || { n: 0, v: 0 })); const t = porTipo.get(p.categoria_corte); t.n++; t.v += corte(p);
              const c = porCli.get(p.id_cliente) || { n: 0, v: 0 }; c.n++; c.v += corte(p); porCli.set(p.id_cliente, c);
              let it = []; try { it = JSON.parse(p.itens_cortados_json || '[]'); } catch (e) { /* sem itens */ }
              if (it.length) comItens++;
              for (const x of it) { const k = x.c || x.d, o = porProd.get(k) || { d: x.d, q: 0, v: 0, ped: 0, semValor: false }; o.q += Number(x.q) || 0; if (x.v != null) o.v += Number(x.v) || 0; else o.semValor = true; o.ped++; porProd.set(k, o); }
            }
            const totV = (P.reduce((s, p) => s + (Number(p.valor) || 0), 0)) || 1, pct = (x) => (x / totV * 100).toFixed(1).replace('.', ',') + '%';
            const prods = [...porProd.values()].sort((a, b) => b.v - a.v || b.q - a.q), clis = [...porCli.entries()].sort((a, b) => b[1].v - a[1].v);
            const L = ['✂️ *Cortes no mês — ' + vn(v) + '*', '💸 *' + R$(tot) + '* cortados em *' + N(P.length) + '* pedido(s) · ' + pct(tot) + ' do valor desses pedidos', '',
              '*Por tipo:*', ...[...porTipo.entries()].sort((a, b) => b[1].v - a[1].v).map(([k, x]) => '• ' + tipo[k] + ': ' + R$(x.v) + ' em ' + N(x.n) + ' pedido(s)'), ''];
            if (prods.length) L.push('*Produtos mais cortados:*', ...prods.slice(0, 8).map((x, i) => (i + 1) + '. ' + titulo(x.d || '') + ' · ' + N(x.q) + ' un' + (x.v > 0 ? ' · ' + R$(x.v) : '') + (x.ped > 1 ? ' · em ' + x.ped + ' pedidos' : '')), '');
            L.push('*Clientes com mais corte:*', ...clis.slice(0, 5).map(([id, x], i) => (i + 1) + '. ' + cli(id) + ' · ' + R$(x.v) + (x.n > 1 ? ' em ' + x.n + ' pedidos' : '')), '');
            L.push('*Pedidos:*', ...P.slice(0, 10).map((p) => {
              const d = String(p.data_pedido); let it = []; try { it = JSON.parse(p.itens_cortados_json || '[]'); } catch (e) { /* */ }
              return '• ' + d.slice(8, 10) + '/' + d.slice(5, 7) + ' · nº ' + p.num + ' · ' + cli(p.id_cliente) + ' · ' + tipo[p.categoria_corte] + ' · ' + R$(Number(p.valor) || 0) + ' → *' + R$(Number(p.valor_winthor) || 0) + '* (−' + R$(corte(p)) + ')' + (it.length ? '\n   ✂️ ' + it.slice(0, 6).map((x) => titulo(x.d || x.c) + ' ' + N(Number(x.q) || 0) + 'un').join(' · ') + (it.length > 6 ? ' …' : '') : '');
            }),
              ...(P.length > 10 ? ['_… e mais ' + (P.length - 10) + ' pedido(s)._'] : []));
            if (comItens < P.length) L.push('', '_Produtos cortados lidos em ' + comItens + ' de ' + P.length + ' pedidos._');
            const lg = (porTipo.get('LOGISTICA') || { v: 0 }).v + (porTipo.get('AMBOS') || { v: 0 }).v / 2, cm = tot - lg;
            L.push('', SUGESTAO + (lg >= cm ? 'a maior parte é *logística* (falta no estoque): antes de fechar, confira o item no estoque e ofereça um substituto; avise o cliente do que não vai chegar.' : 'a maior parte é *comercial* (preço, limite ou bloqueio): fale com o supervisor antes de repetir o pedido e confira condição e limite do cliente.') + (clis[0] ? ' Comece por *' + cli(clis[0][0]) + '*.' : ''));
            r = L.join('\n');
          }
        }
        else if (chave === '__fase__') {
          // FASEAMENTO DO AS (Vitorio, 10/11/2026): bater 60% da meta ate o dia 20. Dias uteis seg-sex sem feriado (11/11: 20/11 nao conta).
          const Ev = await carregaEscopo(B, esc), v = Ev.vend[0];
          if (!v) r = 'Não achei os seus dados na base agora.';
          else if (!/AS/i.test(v.canal || '')) r = `📐 *Faseamento — ${vn(v)}*: o faseamento (60% da meta até o dia 20) é regra do *AS*. No varejo, veja o *1.2* (quanto falta por dia útil).`;
          else if (!(v.meta > 0)) r = `📐 *Faseamento — ${vn(v)}*: sem meta do mês na base agora.`;
          else {
            const [y, m, d] = hojeSP().split('-').map(Number); let du = 0; for (let i = d; i <= 20; i++) { const w = new Date(Date.UTC(y, m - 1, i)).getUTCDay(); if (w > 0 && w < 6 && !ehFeriadoJ(`${y}-${String(m).padStart(2, '0')}-${String(i).padStart(2, '0')}`)) du++; }
            const alvo = v.meta * 0.6, fat = v.fat || 0, comPend = fat + (v.pend || 0), falta = Math.max(0, alvo - fat), pc = (x) => (x / v.meta * 100).toFixed(1).replace('.', ',');
            r = [`📐 *Faseamento — ${vn(v)}*`, `🎯 Meta do mês: ${R$(v.meta)} · alvo até dia 20 (60%): *${R$(alvo)}*`,
            `💰 Faturado: *${R$(fat)}* (${pc(fat)}%) · com pendente: ${R$(comPend)} (${pc(comPend)}%)`,
            d > 20 ? (fat >= alvo ? '✅ Faseamento do dia 20 batido.' : `🔴 Faseamento do dia 20 não batido: faltaram ${R$(falta)}.`) : fat >= alvo ? '✅ Faseamento já batido.' : `⏳ Falta *${R$(falta)}* até o dia 20 · *${R$(falta / Math.max(1, du))}* por dia útil (${du} dias, feriado não descontado)`].join('\n');
          }
        }
        else if (chave === '__prospect__') { const Ev = await carregaEscopo(B, esc), v = Ev.vend[0]; const { respProspectsPorCnae } = await import('./respostas/segmentos_pastas.js'); r = v ? await respProspectsPorCnae(B, v, null) : 'Não achei os seus dados na base agora.'; }
        else if (chave === '__liga__' && await (await import('../champions_encerrada.js')).championsEncerrada(B.env.DB)) r = (await import('../champions_encerrada.js')).MSG_ENCERRADA;
        else if (chave === '__liga__') { const Ev = await carregaEscopo(B, esc), v = Ev.vend[0]; r = v ? await respLiga(B, Ev, v, t, c.papel) : 'Não achei os seus dados na base agora.'; }
        else if (chave === '__regras__') { const { respRegrasLiga } = await import('./respostas/liga_mix.js'); r = await respRegrasLiga(B, c.papel); }
        else if (chave === '__produto__') {
          let rInd = null;
          try {
            const Ev = await carregaEscopo(B, esc), v0 = Ev && Ev.vend && Ev.vend[0];
            if (v0) {
              const PI = await import('./respostas/painel_industrias.js');
              rInd = await PI.respPainelIndustrias(B.env, B, { fil: v0.filial, rca: String(v0.rca) }).catch(() => null);
            }
          } catch (e) { rInd = null; }
          if (!rInd) rInd = await interno('metas das industrias');
          r = String(rInd || '🏭 Não encontrei metas por indústria cadastradas no GEROT neste mês.') + '\n\n👉 Para um produto, mande *tem <produto>* (ex.: *tem Toblerone*).';
        }
        else if (chave === '__ficha__') r = 'Mande o *código*, *CNPJ* ou *nome do cliente* (ex.: *cliente #12345* ou *cliente Mercado Costa*) que eu abro a ficha com o histórico e o que oferecer.';
        else if (['__carteira__', '__campanhas__', '__mixrota__', '__rota__'].includes(chave)) {
          const Ev = await carregaEscopo(B, esc), v = Ev.vend[0];
          r = !v ? 'Não achei os seus dados na base agora.' : chave === '__carteira__' ? await respCarteiraVendedor(B, v) : chave === '__campanhas__' ? await respCampanhasVendedor(B, v) : chave === '__mixrota__' ? await respMixRotaHoje(B, v) : await respMinhaRota(B, v);
        } else r = await interno(chave.replace('VENDEDOR', eu));
        // META DE RECORRENCIA = GEROT (Vitorio, 10/11/2026: 'a meta de recorrencia tem no GEROT'): lista do dia 1 (recuperacao), meta 80%; a lista da TAG abaixo mostra quem falta
        if (/recorrencia/i.test(chave) && B.env && B.env.DB && !String(r).includes('Meta de recorrência') && !/x^/.test(String(r))) {
          try {
            const g = await B.env.DB.prepare(/* 23/11/2026 (conflito 13): so a pasta atual */ "SELECT r.objetivo, r.meta, r.positivados, r.faturado, r.em, 1 pastas FROM gerot_recorrencia_pasta r WHERE r.mes = ? AND r.filial = ? AND r.nivel = 'vendedor' AND r.cod = ? ORDER BY (r.sup = (SELECT g.cod_sup FROM gerot_vendedor_mes g WHERE g.mes = r.mes AND g.filial = r.filial AND CAST(g.rca AS INTEGER) = CAST(r.cod AS INTEGER) ORDER BY coalesce(json_extract(g.dados, '$.\"Faturado líquido (R$)\"'), 0) DESC LIMIT 1)) DESC, r.em DESC LIMIT 1").bind(hojeSP().slice(0, 7), String(c.filial || ''), String(rcaV)).first();
            if (g && g.objetivo != null) r = [`🎯 *Meta de recorrência*: objetivo *${N(g.objetivo)}* clientes · meta 80% = *${N(g.meta || 0)}* · positivados *${N(g.positivados || 0)}*` + (g.meta ? ` (${(g.positivados / g.meta * 100).toFixed(1).replace('.', ',')}% da meta · faltam *${N(Math.max(0, g.meta - g.positivados))}*)` : '') + (g.faturado != null ? ` · ${R$(g.faturado)}` : ''),
              '_Lista do dia 1º (meta 80% da premiação): clientes com compra de 31 a 90 dias e nenhuma nos 30 dias antes do dia 1º. Abaixo ficam os clientes com a *TAG Recorrência* no roteiro._', '', String(r)].join('\n');
          } catch (e) { /* sem GEROT: fica a TAG */ }
        }
        // vendedor nao tem equipe: tira os blocos de equipe vazios (auditoria 10/11/2026, devolucoes)
        r = String(r == null ? 'Sem dado agora.' : r).split('\n').filter((l, i, a) => !(/^\*(Por supervisor|Vendedores com mais devolu[cç][aã]o):\*$/.test(l) && !/^(•|\d)/.test(a[i + 1] || '')) && !/^_Fonte: painel do CEVEN, só vendedores ativos/.test(l)).join('\n');
        return r + '\n' + rodape(k);
      };
      // 3 MOMENTOS (11/11/2026): 'mais' depois do plano/meio/fechamento do dia = o menu completo
      if (/〔M:/.test(ult) && /^\W*(ESCREVA |VER |QUERO )?MAIS\W*$/.test(tOrig)) return respMenuVendedor(c);
      // VER MAIS (10/11/2026: o resumo manda pedir "ver mais" e o indice devolvia o menu): abre a lista que a ultima resposta prometeu
      if (/^\W*(VER MAIS|MAIS|MOSTRA(R)? MAIS|LISTA COMPLETA|VER (A )?LISTA|VER (O )?RESTANTE|VER (OS )?OUTROS)\W*$/.test(tOrig)) {
        const Ev = await carregaEscopo(B, esc), v = (Ev.vend || []).find((x) => String(x.rca) === String(rcaV)) || Ev.vend[0], mk = ult.match(/〔(\d{1,2})〕/);
        const abreListaPos = async (kFallback) => {
          const out = String(await respVendedor(B, Ev, v, { tudo: true }));
          if (/sem o roteiro do mês na base/.test(out)) return String(await interno(`curva negativa do ${eu} ver mais`)) + '\n' + rodape(5);
          return out + '\n' + rodape(mk ? Number(mk[1]) : kFallback);
        };
        if (v && /para ver a lista de clientes/i.test(ult)) return await abreListaPos(1);
        // curva negativa (5): "ver mais" / "mais" abre o resto da lista (auditoria Giovana / Graciela: funcionava so via menu)
        if ((mk && MENU_VENDEDOR[Number(mk[1]) - 1] && MENU_VENDEDOR[Number(mk[1]) - 1][1] === '__curva__') || /Curva negativa\s*[—-]/i.test(ult)) return String(await interno(`curva negativa do ${eu} ver mais`)) + '\n' + rodape(mk ? Number(mk[1]) : 5);
        // campanha aberta pelo numero (15): 'ver mais' = todos os clientes sem compra daquela campanha
        { const tg = ult.match(/^🏷️ \*(.+?) — .+\*\n\*\d+ de \d+\* clientes já compraram/m); if (v && tg && mk && MENU_VENDEDOR[Number(mk[1]) - 1] && MENU_VENDEDOR[Number(mk[1]) - 1][1] === '__campanhas__') return String(await respCampanhasVendedor(B, v, tg[1], true)) + '\n' + rodape(Number(mk[1])); }
        if (mk) { const item = MENU_VENDEDOR[Number(mk[1]) - 1]; if (item && !/^__/.test(item[1])) return String(await interno(item[1].replace('VENDEDOR', eu) + ' ver mais')) + '\n' + rodape(Number(mk[1])); }
        const ant0 = sem(String((anteriores || [])[0] || ''));
        if (ant0) {
          if (/CURVA|SEM COMPRA|NAO COMPR|NAO FORAM POSITIV|NAO POSITIV|INATIV/.test(ant0)) return String(await interno(`curva negativa do ${eu} ver mais`)) + '\n' + rodape(5);
          if (v && /POSITIV|COMO ESTOU|META|FALTA/.test(ant0) && !/\bINDUSTRI|\bMARCA|\bRECORR/.test(ant0)) return await abreListaPos(1);
          const kAnt = temaDoTexto(ant0), itemAnt = kAnt ? MENU_VENDEDOR[kAnt - 1] : null;
          if (itemAnt && !/^__/.test(itemAnt[1])) return String(await interno(itemAnt[1].replace('VENDEDOR', eu) + ' ver mais')) + '\n' + rodape(kAnt);
        }
      }
      // NUMERO DE UMA LISTA DO TEMA (Vitorio, 10/11/2026): no 15 o numero abre a campanha; no 10 abre o tipo (CNAE) de prospect
      if (nm && !nm[2] && Number(nm[1]) > 0) {
        const mk = ult.match(/〔(\d{1,2})〕/), chv = mk && !/MENU DO JOTA/.test(ult) && MENU_VENDEDOR[Number(mk[1]) - 1] ? MENU_VENDEDOR[Number(mk[1]) - 1][1] : '';
        const linha = (ult.match(new RegExp('^' + nm[1] + '\\. \\*(.+?)\\*', 'm')) || [])[1];
        if (linha && chv === '__campanhas__' && /Digite o número da campanha/.test(ult)) { const Ev = await carregaEscopo(B, esc), v = Ev.vend[0]; return (v ? await respCampanhasVendedor(B, v, linha) : 'Não achei os seus dados na base agora.') + '\n\n👉 Digite *15* para voltar às campanhas.\n' + rodape(Number(mk[1])); }
        if (linha && chv === '__prospect__' && /pontos para prospectar, por tipo/.test(ult)) { const Ev = await carregaEscopo(B, esc), v = Ev.vend[0]; const { respProspectsPorCnae } = await import('./respostas/segmentos_pastas.js'); return (v ? await respProspectsPorCnae(B, v, linha) : 'Não achei os seus dados na base agora.') + '\n\n👉 Digite *10* para voltar aos tipos.\n' + rodape(Number(mk[1])); }
        if (!linha && chv === '__prospect__' && /pontos para prospectar, por tipo/.test(ult)) { const qtd = (ult.match(/^\d+\. \*/gm) || []).length; return `🔢 Só há *${qtd}* tipo(s) nessa lista. Digite um número de *1* a *${qtd}*, ou *0* para ver o menu.\n\n👉 Digite *10* para voltar aos tipos.\n` + rodape(Number(mk[1])); }
      }
      if (clienteDaLista) {
        const idCli = idListaUlt || idListaCtx;
        const ev = await carregaEscopo(B, esc);
        const ach = clienteNaCarteira(ev, 'CLIENTE #' + idCli);
        if (ach) return respFichaCliente(B, ev, 'CLIENTE #' + idCli, ach);
      }
      if (nm && !clienteDaLista) {
        let k = Number(nm[1]), s = nm[2] != null ? Number(nm[2]) : null;
        if (k === 0) return respMenuVendedor(c);
        const mSub = ult.match(/〔(\d{1,2})〕/);
        // numero logo depois das opcoes de um tema = opcao do tema; maior que as opcoes (ou tema sem opcoes) = menu principal
        if (s == null && mSub && !/MENU DO JOTA/.test(ult) && k <= (SUB_VENDEDOR[Number(mSub[1])] || []).length) { s = k; k = Number(mSub[1]); }
        return abre(k, s);
      }
      if (!passa) {
        // 22/11/2026 (bateria real): mensagem com 2 ou 3 assuntos do menu ('meta, positivacao, mix e recorrencia') = cada item do menu, em sequencia
        {
          const { temasDoTexto } = await import('./respostas/liga_mix.js'); const ks = temasDoTexto(t).filter((x) => x !== 6 || /OFERECER|SUGEST|QUE VENDER/.test(t));
          const querMix = /\bMIX\b/.test(t) && !/OFERECER|SUGEST|QUE VENDER/.test(t);
          if (ks.length + (querMix ? 1 : 0) >= 2 && ks.length <= 3) {
            const partes = []; for (const k2 of ks) { const r2 = await abre(k2, null); if (r2) partes.push(String(r2).replace(/\n*📌 \*Quer detalhar\?\*[\s\S]*$/, '').replace(/\n*\*0\* Voltar ao menu.*$/s, '')); }
            if (querMix) { try { const { respMixGerot } = await import('./respostas/gestao_gerot.js'); const r3 = await respMixGerot(B, { filiais: [String(c.filial)], rca: String(rcaV), nome: `${rcaV} - ${nome2(c.nome || '')}` }, null, /\bMETA\b/.test(t)); if (r3) partes.push(r3); } catch (e) { /* sem mix */ } }
            if (partes.length >= 2) return partes.join('\n\n━━━━━━━━━━\n\n') + '\n\n*0* Voltar ao menu';
          }
        }
        // 28/11/2026 (Vitorio): RV/comissao/premiacao saiu do menu -> Premiacao no app do CEVEN (antes do tema, senao 'como estou' pega)
        if (/COMISS|SALARI|\bRMV\b|\bRV\b|\bGANHOS?\b|REMUNERA|HOLERITE|PREMIACAO/.test(t)) return rvComMetas(B, c);   // 29/11/2026 Vitorio: 'grana e complicado... coloca as metas como estao e recomenda olhar no CEVEN'
        if (/\b(ACELERADOR(ES)?|MULTIPLICADOR(ES)?|PLACAR\s+SECRETO|SEMANA\s+FINAL)\b/.test(t) && !/POSITIVAC|INDUSTRIA|MARCA/.test(t)) { const { respAceleradoresChampions } = await import('./respostas/liga_mix.js'); return (await respAceleradoresChampions(B, c.papel)) + '\n' + rodape(2); }
        // 09/12/2026 (Joseanne TCA 408: "como esta as minha positivacoes?" recebia o resumo inteiro; Vitorio: "foi isso que a vendedora perguntou?"):
        // so positivacao = a linha da positivacao + quem falta positivar (curva), sem faturamento, liga, mix etc.
        if (/POSITIV/.test(t) && !/META|COTA|FATUR|VENDI|VENDA|RESULTADO|NUMEROS|DESEMPENHO|COMO ESTOU|INDUSTRI|MARCA|RECORR|MES PASSADO|ANTERIOR|\bMIX\b/.test(t)) {
          const res = String(await interno('como esta o ' + eu)), lp = (res.match(/^👥 .*$/m) || [])[0];
          const cv = String(await interno(`curva negativa do ${eu}`)).replace(/\n*📌 \*Quer detalhar\?\*[\s\S]*$/, '').replace(/\n*\*0\* Voltar ao menu.*$/s, '');
          return [lp ? `${lp.replace(/^👥 Positivação:/, '👥 *Sua positivação no mês:*')}` : null, cv].filter(Boolean).join('\n\n') + rodape(4);
        }
        const k = temaDoTexto(t);
        if (k) return abre(k, null);
        if (!t || /^\W*(?:(?:\d+|MEN\d+)[.\s-]+)?(MENUS?|OPCOES|OPCAO|AJUDA|HELP|OI|OLA|BOM DIA+|BOA TA?RD[ER]+|BOA RA+RDE+|BOA NOITE+|E AI|FALA+(?: PRA MIM)?)\W*(JOTA)?\W*$/.test(tOrig)) return respMenuVendedor(c);
      }
    }
    // MENU DO GERENTE E DA DIRETORIA (Vitorio, 21/12/2026): 'menu' / '0' = o menu; numero = o item (a mesma pergunta do texto livre); 'k FIL' = o item
    // numa filial (diretoria). So quando a ultima resposta nao numerou outra coisa (painel 〔G:〕, cascata 〔MG:〕/〔MS:〕, menu de vendedor 〔V:〕, lista 'digite o numero').
    if (c && !B.semIndice && !rcaV && (/^(diretoria|ceo)$/i.test(String(c.papel || '')) || (/^gerente$/i.test(String(c.papel || '')) && /^[A-Z]{3}$/.test(String(c.filial || ''))))) {
      const LMG = await import('./respostas/liga_mix.js'), dirM = !/^gerente$/i.test(String(c.papel || '')), MM = dirM ? LMG.MENU_DIRETORIA : LMG.MENU_GERENTE;
      const ultM = String(B.ultOut || ''), outroM = /〔(G|MG|MS|V):/.test(ultM), listaM = /digite o número/i.test(ultM.replace(/📌 \*Quer detalhar\?\*[^\n]*/g, '')) && !/MENU DO JOTA/.test(ultM);   // o rodape 'Quer detalhar? Digite o numero' e do proprio menu
      if (/^\W*(MENUS?|MENU DO JOTA|INDICE|OPCOES|OPCAO|AJUDA|HELP)\W*(JOTA)?\W*$/.test(tOrig) || (/^\W*0\W*$/.test(tOrig) && !outroM)) return LMG.respMenuGestao(c, dirM);
      const nmM = tOrig.match(/^\W*(\d{1,2})(?:[.,](\d{1,2}))?(?:\s+(TBE|TSJ|TPH|ABC|TBL|API|MCD|TCV|TCA|TPA|TCG))?\W*$/);
      if (nmM && !outroM && !listaM) {
        let k = Number(nmM[1]), s2 = nmM[2] != null ? Number(nmM[2]) : null; const filM = dirM ? (nmM[3] || null) : null;
        const mkM = ultM.match(/〔D(\d{1,2})〕/);
        if (s2 == null && mkM && !/MENU DO JOTA/.test(ultM) && MM[Number(mkM[1]) - 1] && k <= ((MM[Number(mkM[1]) - 1].sub) || []).length) { s2 = k; k = Number(mkM[1]); }
        const it = MM[k - 1];
        if (!it) return `Esse número não está no menu. Escolha de 1 a ${MM.length}.\n\n` + LMG.respMenuGestao(c, dirM);
        const subs = it.sub || [];
        const rodM = (subs.length ? ['', `📌 *Quer detalhar?* Digite o número 〔D${k}〕`, ...subs.map(([rot], i) => `*${i + 1}* ${rot}`), '*0* Voltar ao menu'] : ['', `*0* Voltar ao menu 〔D${k}〕`]).join('\n');
        let q = s2 != null ? (subs[s2 - 1] || [])[1] : (dirM ? (filM ? it.f.replace('FIL', filM) : it.b) : it.q);
        if (!q) return `A opção ${k}.${s2} não existe.` + rodM;
        let r;
        if (q === '__vend__') r = '🧑‍💼 Mande *vendedor* e o código ou o nome (ex.: *vendedor 1068* ou *vendedor Tamara*) que eu abro o menu dele, com os números que ele vê.';
        else if (q === '__sup__') {
          const Eg = await carregaEscopo(B, esc), MO = await import('./respostas/momentos.js'), S = MO.supervisoresDaEquipe((Eg.vend || []).filter((v) => v.ehVendedorReal !== false));
          const h = Number(new Date(Date.now() - 3 * 3600000).toISOString().slice(11, 13)), mom = h < 12 ? 'abertura' : h < 17 ? 'meio' : 'fechamento';
          r = !S.length ? 'Não achei os supervisores da sua equipe na base agora.' : [`👥 *Supervisores — ${Eg.nome || c.filial}* (${S.length})`, '', ...S.map(([s3, V], i) => `*${i + 1}.* ${titulo(String(s3).toLowerCase()).split(' ').slice(0, 2).join(' ')} · ${V.length} vendedores`), '', `👉 *Digite o número* do supervisor para ver a equipe dele como ele vê. 〔MG:${mom}〕`].join('\n');
          return r + '\n*0* Voltar ao menu';
        } else {
          const o = B.ultOut; B.ultOut = '';
          try { r = await respostaPronta(B, c, q === '__zerados__' ? 'vendedores zerados brasil' : q, []); } finally { B.ultOut = o; }
          // zerados do Brasil: a lista nominal passa de 16 mil caracteres; no menu vai so o resumo por filial e o caminho para os nomes
          if (q === '__zerados__' && r && /Zerados hoje/.test(String(r))) r = String(r).split(/\n\n🚨 \*SEM NENHUMA VISITA|\n\n🟡 \*VISITOU E NÃO VENDEU/)[0] + '\n\n👉 Para os nomes, digite *5* e a sigla da filial (ex.: *5 TPH*).';
        }
        return String(r == null || r === '' ? 'Sem dado agora.' : r) + '\n' + rodM;
      }
    }
    // PAINEL DAS INDUSTRIAS DA DIRETORIA (Rudinei, 09/11/2026; Vitorio 10/11/2026 'monta'): 'industrias', 'painel das industrias [de outubro]', 'industrias TPH'
    // abre o painel; o numero desce Brasil -> Filial -> Industria -> Supervisor -> Vendedor e o 0 sobe. Pergunta com industria citada segue no GEROT de antes.
    // GERENTE EM CASCATA (Vitorio, 11/11/2026: 'gerente ve resumo dos supervisores... abre por supervisor... depois abre por vendedor'):
    // 〔MG:〕 numero = o momento do supervisor (igual ao que o supervisor ve); 〔MS:〕 numero = o menu do vendedor; 〔V:〕 = navegando no menu do vendedor
    if (c && /^gerente$/i.test(String(c.papel || '')) && !B.semIndice) {
      const ultG = String(B.ultOut || ''), nmG = t.match(/^\W*(\d{1,2})\W*$/), MO = await import('./respostas/momentos.js'), LMg = await import('./respostas/liga_mix.js');
      const mvG = ultG.match(/〔V:([A-Z]{3}):(\d+)〕/);
      if (mvG && (nmG || /^\W*(VER MAIS|MAIS|LISTA COMPLETA)\W*$/.test(tOrig)) && mvG[1] === String(c.filial)) {
        const Eg = await carregaEscopo(B, esc), v = (Eg.vend || []).find((x) => String(x.rca) === mvG[2]);
        if (v) { const cv = { nome: v.nome, papel: 'vendedor', filial: v.filial, rca: String(v.rca), celular: c.celular }; const o = B.ultOut; B.ultOut = ultG.replace(/\n?_👤 Menu do vendedor[^\n]*〕_?/, ''); let r; try { r = await respostaPronta(B, cv, t, []); } finally { B.ultOut = o; } return String(r) + `\n_👤 Menu do vendedor ${vn(v)} · mande *menu* para voltar 〔V:${v.filial}:${v.rca}〕_`; }
      }
      // 11/11/2026 (Cristiano digitou 06 = Jair e recebeu o item 6): o numero e o CODIGO do vendedor da lista ('06', '6', 'vendedor 6')
      const codG = /〔MS:/.test(ultG) ? (t.match(/^\W*(?:VENDEDORA?\s*|RCA\s*|COD\w*\s*)?0*(\d{1,5})\W*$/) || [])[1] : null;
      if (codG) {
        const rcaL = new RegExp('^• \\*' + codG + ' - ', 'm').test(ultG) ? codG : null, Eg = await carregaEscopo(B, esc), v = rcaL && (Eg.vend || []).find((x) => String(x.rca) === rcaL);
        if (v) return abreVendedorComoEle(B, c, v);
        // nunca devolver vazio (parecer do analista, 11/11/2026: a cascata do gerente respondia 'null')
        return `🔎 Não achei o vendedor *${codG}* nesta equipe. Digite um dos códigos da lista (ex.: *${(ultG.match(/^• \*(\d+) - /m) || [])[1] || ''}*) ou mande *menu*.`;
      }
      const mg = ultG.match(/〔MG:(\w+)〕/);
      if (mg && nmG) {
        const Eg = await carregaEscopo(B, esc), S = MO.supervisoresDaEquipe((Eg.vend || []).filter((v) => v.ehVendedorReal !== false)), sel = S[Number(nmG[1]) - 1];
        if (sel) {
          const s = sel[0], cs = { nome: s, papel: 'supervisor', filial: String(c.filial), supervisor: s };
          const Es = await carregaEscopo(B, { nome: 'Equipe ' + titulo(s.split(' ').slice(0, 2).join(' ')) + ' (' + c.filial + ')', filiais: [String(c.filial)], grupo: null, supervisor: s, nacional: false });
          const m = await MO.respMomentoSupervisor(B, cs, Es, mg[1] === 'abertura' ? 'abertura' : mg[1]);
          if (m) return m.texto.replace(/^[^\n]*\n/, `👥 *Equipe ${titulo(s.split(' ').slice(0, 2).join(' '))}* (como o supervisor vê)\n`);
        }
      }
      if (/〔M[GS]:/.test(ultG) && /^\W*(ESCREVA |VER |QUERO )?MAIS\W*$/.test(tOrig)) return LMg.respAjuda(c);
    }
    // +MIX SOZINHO PARA GERENTE E DIRETORIA (Vitorio, 11/11/2026: Cleverson MCD mandou '+ mix' e recebeu 1 cliente herdado da conversa): explica que o +MIX
    // e personalizado por cliente x vendedor, pede o codigo e ja mostra o consolidado da equipe (produtos que mais aparecem e uso real)
    if (c && /^(gerente|diretoria|ceo)$/i.test(String(c.papel || '')) && !B.semIndice && /^\W*(\+\s*)?(MAIS\s*)?MIX\W*$/.test(t)) {
      const LMx = await import('./respostas/liga_mix.js'), Ex = await carregaEscopo(B, esc);
      const cons = await LMx.respMix(B, Ex, 'MIX').catch(() => null);
      return [`🧺 *${titulo(String(c.nome || '').split(' ')[0])}, o +MIX é personalizado por cliente e vendedor.*`, 'Para ver o de um deles, me mande o *código do vendedor* (ex.: *vendedor 1068*) ou do *cliente* (ex.: *cliente #12345*).', '', cons ? '*Consolidado da ' + (Ex.nome || 'equipe') + ':*\n' + String(cons) : '_O consolidado do +MIX não respondeu agora._'].join('\n');
    }
    // GERENTE (Vitorio, 10/11/2026: 'do Rudinei, da diretoria e dos gerentes'): o mesmo painel travado na filial dele; nunca o Brasil
    if (c && /^(diretoria|ceo)$/i.test(String(c.papel || '')) && !B.semIndice) {
      const ultV = String(B.ultOut || ''), mvD = ultV.match(/〔V:([A-Z]{3}):(\d+)〕/), tOrigD = tOrig.replace(/\s+(?:TBE|TSJ|TPH|ABC|TBL|API|MCD|TCV|TCA|TPA|TCG)\s*$/, ''), nmD0 = tOrigD.match(/^\W*(\d{1,2})\W*$/);
      if (mvD && (nmD0 || /^\W*(VER MAIS|MAIS|LISTA COMPLETA)\W*$/.test(tOrigD))) {
        const Ev = await carregaEscopo(B, { nome: mvD[1], filiais: [mvD[1]], grupo: null, supervisor: null, nacional: false });
        const v = (Ev.vend || []).find((x) => String(x.rca) === mvD[2]);
        if (v) {
          const cv = { nome: v.nome, papel: 'vendedor', filial: v.filial, rca: String(v.rca), celular: c.celular };
          const o = B.ultOut; B.ultOut = ultV.replace(/\n?_👤 [^\n]*〕_?/, '');
          let r; try { r = await respostaPronta(B, cv, nmD0 ? nmD0[1] : tOrigD, []); } finally { B.ultOut = o; }
          return String(r) + `\n_👤 Menu do vendedor ${vn(v)} · mande *menu* para voltar 〔V:${v.filial}:${v.rca}〕_`;
        }
      }
    }
    const ehGerP = c && /^gerente$/i.test(String(c.papel || '')) && /^[A-Z]{3}$/.test(String(c.filial || ''));
    if (c && (/^(diretoria|ceo)$/i.test(String(c.papel || '')) || ehGerP) && !B.semIndice && !ehAnaliticaExec) {
      const ultD = String(B.ultOut || ''), mg = ultD.match(/〔G:([^〕]*)〕/), nmD = t.match(/^\W*(\d{1,2})\W*$/);
      const PI0 = await import('./respostas/painel_industrias.js');
      const grpGer = ehGerP ? (c.grupo || null) : null;
      const trava = (cam) => (ehGerP ? { ...cam, fil: String(c.filial), grupo: grpGer } : cam);
      const PI = {
        respPainelIndustrias: (env, b, cam) => PI0.respPainelIndustrias(env, b, trava(cam)),
        respPainelNumero: async (env, b, m, k) => {
          const p = m.split('|');
          if (ehGerP && p[1] && p[1] !== String(c.filial)) return null;
          if (ehGerP && grpGer && k === 0 && !p[2] && !p[3] && !p[4]) return null;
          const mNorm = ehGerP ? [p[0] || '', String(c.filial), p[2] || '', p[3] || '', p[4] || '', p[5] || '', grpGer || ''].join('|') : m;
          const r = await PI0.respPainelNumero(env, b, mNorm, k);
          if (ehGerP && r && /〔G:[^|]*\|\|/.test(r)) return PI0.respPainelIndustrias(env, b, { mes: p[0], fil: String(c.filial), grupo: grpGer });
          return r;
        }
      };
      if (mg && nmD) { const r = await PI.respPainelNumero(B.env, B, mg[1], Number(nmD[1])); if (r) return r; }
      const MESES_P = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
      const ws = t.split(/[^A-Z0-9]+/).filter(Boolean), LIVRE = new Set(['PAINEL', 'DAS', 'DA', 'DE', 'DO', 'DOS', 'AS', 'A', 'O', 'OS', 'E', 'INDUSTRIA', 'INDUSTRIAS', 'PERFORMANCE', 'FILIAL', 'FILIAIS', 'TODAS', 'BRASIL', 'POR', 'COMO', 'ESTA', 'ESTAO', 'MES', 'PASSADO', 'ANTERIOR', 'VENDA', 'VENDAS', 'RESULTADO', 'GEROT', 'JOTA', 'ME', 'MANDA', 'MOSTRA', 'QUERO', 'VER', 'NO', 'NA', 'EM', ...MESES_P, ...FILIAIS]);
      if (/INDUSTRI|\bPAINEL\b/.test(t) && ws.every((w) => LIVRE.has(w))) {
        const filP = FILIAIS.find((f) => ws.includes(f)) || null, [ay, am] = hojeSP().split('-').map(Number);
        let mesP = null; const mi = MESES_P.findIndex((m) => ws.includes(m));
        if (mi >= 0) mesP = `${mi + 1 > am ? ay - 1 : ay}-${String(mi + 1).padStart(2, '0')}`; else if (/MES PASSADO|MES ANTERIOR/.test(t)) mesP = new Date(Date.UTC(ay, am - 2, 1)).toISOString().slice(0, 7);
        const r = await PI.respPainelIndustrias(B.env, B, { mes: mesP, fil: filP }); if (r) return r;
      }
      // INDUSTRIA CITADA (Condor, Condor da API, Condor de outubro...): mesmo entendimento do GEROT (palavra inteira), aberta no painel
      if (B.env && B.env.DB) {
        try {
          const { entendeGerot } = await import('./respostas/gerot_industria.js'), { nomeForn } = await import('./respostas/metas_industria.js');
          const nomesNF = await (await import('./fornecedores_cache.js')).nomesFornecedores(B.env.DB, hojeSP().slice(0, 4) + '-01');   // 28/11/2026: em memoria 10 min (D1 insights)
          // so o nome da industria ('condor', 'mars choco') = a industria no painel (11/11/2026)
          const q = (/\bTOTA(L|IS)\b/.test(t) && /BRASIL|FILIA|GERAL|EMPRESA/.test(t) && !/INDUSTRI/.test(t)) ? null : entendeGerot(texto, nomesNF) || (t.split(/\s+/).filter(Boolean).length <= 3 ? entendeGerot('venda ' + texto, nomesNF) : null);
          // 11/11/2026 (Rudinei): qualquer jeito de pedir industria ('me fale da venda por industria de TCV', varias industrias de uma vez) vai para o painel
          if (q && (q.industrias.length || q.porIndustria)) { const inds = [...new Set(q.industrias.map((x) => nomeForn(x)))]; const r = await PI.respPainelIndustrias(B.env, B, { mes: q.mes, fil: q.filiais.length === 1 ? q.filiais[0] : null, ind: inds.length === 1 ? inds[0] : null, inds: inds.length > 1 ? inds : null }); if (r) return r; }
        } catch (e) { /* segue a cadeia normal */ }
      }
    }
    // INDICE DO SUPERVISOR (Vitorio, 10/11/2026: 'para os supervisores tambem vamos liberar um menu... focado na equipe dele e com indices para acessar detalhes').
    // Igual ao do vendedor: o numero abre a resposta pronta; texto livre vira o indice com o assunto sugerido. Passam direto: cliente/CNPJ, 'tem <produto>',
    // pergunta com codigo de vendedor/setor, e o numero de uma lista que a ultima resposta numerou ('digite o numero').
    // O 15 abre o menu de um vendedor da equipe dele (modo vendedor, marcador 〔V:FIL:RCA〕); 'menu' volta ao menu do supervisor.
    if (!rcaV && c && c.papel === 'supervisor' && supervisor && !B.semIndice) {
      const LM = await import('./respostas/liga_mix.js');
      const { MENU_SUPERVISOR, SUB_SUPERVISOR, temaDoTextoSup, respMenuSupervisor, respMenuVendedor } = LM;
      const ult = String(B.ultOut || '');
      const internoS = async (q) => { const o = B.semIndice; B.semIndice = true; try { return await respostaPronta(B, c, q, []); } finally { B.semIndice = o; } };
      const nmS = t.match(/^\W*(\d{1,2})(?:[.,](\d{1,2}))?\W*$/);
      const ehMenu = /^\W*(?:(?:\d+|MEN\d+)[.\s-]+)?(MENUS?|INICIO|INDICE|OPCOES|AJUDA|OI|OLA|BOM DIA+|BOA TA?RD[ER]+|BOA RA+RDE+|BOA NOITE+|FALA+(?: PRA MIM)?)\W*(JOTA)?\W*$/.test(tOrig);
      const rodapeS = (k) => (SUB_SUPERVISOR[k] ? ['', `📌 *Quer detalhar?* Digite o número 〔S${k}〕`, ...SUB_SUPERVISOR[k].map(([rot], i) => `*${i + 1}* ${rot}`), '*0* Voltar ao menu'] : ['', `*0* Voltar ao menu 〔S${k}〕`]).join('\n');
      const equipe = async () => { const Ev = await carregaEscopo(B, esc); return (Ev.vend || []).filter((v) => v.ehVendedorReal !== false).sort((a, b) => Number(a.rca) - Number(b.rca)); };
      // MODO VENDEDOR: o supervisor navega no menu do vendedor escolhido (so vendedor da equipe dele)
      const mv = ult.match(/〔V:([A-Z]{3}):(\d+)〕/);
      if (mv && !ehMenu && (nmS || /^\W*(VER MAIS|MAIS|LISTA COMPLETA)\W*$/.test(tOrig))) {
        const eq = await equipe(), v = eq.find((x) => x.filial === mv[1] && String(x.rca) === mv[2]);
        if (v) {
          const cv = { nome: v.nome, papel: 'vendedor', filial: v.filial, rca: String(v.rca), celular: c.celular };
          const o = B.ultOut; B.ultOut = ult.replace(/\n?_👤 Menu do vendedor[^\n]*〕_?/, '');
          let r; try { r = await respostaPronta(B, cv, tOrig, []); } finally { B.ultOut = o; }
          return String(r) + `\n_👤 Menu do vendedor ${vn(v)} · mande *menu* para voltar ao seu 〔V:${v.filial}:${v.rca}〕_`;
        }
      }
      // 3 MOMENTOS DO SUPERVISOR (11/11/2026): 'mais' = menu do supervisor; numero de um vendedor da lista = o menu daquele vendedor
      if (/〔MS:/.test(ult) && /^\W*(ESCREVA |VER |QUERO )?MAIS\W*$/.test(tOrig)) return respMenuSupervisor(c);
      // 11/11/2026 (Cristiano TSJ digitou 06 = Jair e recebeu o item 6 do menu): o numero depois do momento e o CODIGO do vendedor ('06', '6', 'vendedor 6')
      const codMS = /〔MS:/.test(ult) ? (tOrig.match(/^\W*(?:VENDEDORA?\s*|RCA\s*|COD\w*\s*)?0*(\d{1,5})\W*$/) || [])[1] : null;
      if (codMS) {
        const eqS = await equipe();
        const lin = new RegExp('^• \\*' + codMS + ' - ', 'm').test(ult) ? codMS : null;
        const v = eqS.find((x) => String(x.rca) === codMS && (lin || Number(codMS) > MENU_SUPERVISOR.length));
        if (v) return abreVendedorComoEle(B, c, v);
      }
      if (ehMenu || (nmS && Number(nmS[1]) === 0 && !nmS[2])) return respMenuSupervisor(c);
      const abreS = async (k, s) => {
        const item = MENU_SUPERVISOR[k - 1];
        if (!item) {
          if (s == null) { const vCod = (await equipe()).find((x) => String(x.rca) === String(k)); if (vCod) return abreVendedorComoEle(B, c, vCod); }
          return `Esse número não está no menu. Escolha de 1 a ${MENU_SUPERVISOR.length}.\n\n` + respMenuSupervisor(c);
        }
        let chave = item[1];
        if (s != null) { const sub = (SUB_SUPERVISOR[k] || [])[s - 1]; if (!sub) return `A opção ${k}.${s} não existe.` + rodapeS(k); chave = sub[1]; }
        let r;
        if (chave === '__regras__') { const { respRegrasLiga } = await import('./respostas/liga_mix.js'); r = await respRegrasLiga(B, c.papel); }
        else if (chave === '__ficha__') r = 'Mande o *código do cliente* assim: *cliente #12345* (ou o CNPJ) que eu abro a ficha com o histórico e o que oferecer.';
        else if (chave === '__vendedor__') {
          const eq = await equipe();
          r = !eq.length ? 'Não achei os vendedores da sua equipe na base agora.' : [`👥 *Sua equipe* (${eq.length} vendedores)`, '', ...eq.map((v, i) => `${i + 1}. *${vn(v)}*`), '', '👉 *Digite o número do vendedor* para abrir o menu dele.'].join('\n');
        } else if (chave === '__campeq__') { const { respCampanhasEquipe } = await import('./respostas/rota.js'); r = await respCampanhasEquipe(B, await carregaEscopo(B, esc)); }
        else if (chave === '__fechdia__') {
          const MOs = await import('./respostas/momentos.js'), sup = c.supervisor || c.nome;
          const Es = await carregaEscopo(B, { nome: 'Equipe ' + titulo(String(sup).split(' ').slice(0, 2).join(' ')) + ' (' + c.filial + ')', filiais: [String(c.filial)], grupo: null, supervisor: sup, nacional: false });
          const pd = await respPreDia(B, Es);   // 17/11/2026: fechamento do dia antes de o dia comecar = o dia ainda nao comecou
          const m = pd ? null : await MOs.respMomentoSupervisor(B, c, Es, 'fechamento'); r = pd || (m && m.texto ? m.texto : null);
        }
        else if (chave === '__prospeq__') { const { respProspectsEquipe } = await import('./respostas/segmentos_pastas.js'); r = await respProspectsEquipe(B, await carregaEscopo(B, esc)); }
        else if (chave === '__vespertina__') {
          const MOs = await import('./respostas/momentos.js'), sup = c.supervisor || c.nome;
          const Es = await carregaEscopo(B, { nome: 'Equipe ' + titulo(String(sup).split(' ').slice(0, 2).join(' ')) + ' (' + c.filial + ')', filiais: [String(c.filial)], grupo: null, supervisor: sup, nacional: false });
          r = await MOs.respVespertinaSupervisor(B, c, Es);
        }
        else r = await internoS(chave);
        // META DE RECORRENCIA DO GEROT da equipe do supervisor (o vendedor ve a dele no 8)
        if (/recorrencia/i.test(chave) && B.env && B.env.DB && !String(r).includes('Meta de recorrência (GEROT)') && !/x^/.test(String(r))) {
          try {
            const g = await B.env.DB.prepare("SELECT objetivo, meta, positivados FROM gerot_recorrencia_pasta WHERE mes = ? AND filial = ? AND nivel = 'supervisor' AND upper(nome) LIKE ? ORDER BY em DESC LIMIT 1").bind(hojeSP().slice(0, 7), String(fil || ''), '%' + sem(String(supervisor)).toUpperCase() + '%').first();
            if (g && g.objetivo != null) r = `🎯 *Meta de recorrência da equipe (GEROT)*: objetivo *${N(g.objetivo)}* · meta 80% = *${N(g.meta || 0)}* · positivados *${N(g.positivados || 0)}*` + (g.meta ? ` (${(g.positivados / g.meta * 100).toFixed(1).replace('.', ',')}% · faltam *${N(Math.max(0, g.meta - g.positivados))}*)` : '') + '\n\n' + String(r);
          } catch (e) { /* sem GEROT */ }
        }
        return String(r == null ? 'Sem dado agora.' : r) + '\n' + rodapeS(k);
      };
      if (nmS) {
        let k = Number(nmS[1]), s = nmS[2] != null ? Number(nmS[2]) : null;
        const mk = ult.match(/〔S(\d{1,2})〕/);
        // numero depois da lista da equipe (15) = abre o menu daquele vendedor
        if (s == null && mk && Number(mk[1]) === 15 && /Digite o número do vendedor/.test(ult) && /Sua equipe/.test(ult)) {
          const eq = await equipe(), v = eq[k - 1];
          if (v) return abreVendedorComoEle(B, c, v);
        }
        // 5 e 6 (auditoria Victor Hugo 10/11/2026): o numero da lista 'por vendedor' abre aquele vendedor (antes: 5->1 caia no aviso de antispam e 6->1 na rota da equipe)
        if (s == null && mk && [5, 6].includes(Number(mk[1]))) {
          const emo = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'], marca = emo[k - 1] || `${k}.`;
          const lin = ult.split('\n').find((l) => l.startsWith(marca + ' *')), rcaL = lin && (lin.match(/^\S+ \*(\d+) - /) || [])[1];
          if (rcaL) {
            const v = (await equipe()).find((x) => String(x.rca) === rcaL);
            if (v) {
              const cv = { nome: v.nome, papel: 'vendedor', filial: v.filial, rca: String(v.rca), celular: c.celular }; const o = B.ultOut; B.ultOut = ''; let rr; try { rr = await respostaPronta(B, cv, Number(mk[1]) === 5 ? '5' : '8', []); } finally { B.ultOut = o; }
              return String(rr) + `\n_👤 Menu do vendedor ${vn(v)} · mande *menu* para voltar ao seu 〔V:${v.filial}:${v.rca}〕_`;
            }
          }
        }
        // 12: numero da campanha = a TAG por vendedor; 13: numero do vendedor = os prospects dele por tipo (entra no menu do vendedor, item 10)
        if (s == null && mk && Number(mk[1]) === 12 && /Digite o número da campanha/.test(ult)) { const tg = (ult.match(new RegExp('^' + k + '\\. \\*(.+?)\\*', 'm')) || [])[1]; if (tg) { const { respCampanhasEquipe } = await import('./respostas/rota.js'); return (await respCampanhasEquipe(B, await carregaEscopo(B, esc), tg)) + '\n\n👉 Digite *12* para voltar às campanhas.\n' + rodapeS(12); } }
        if (s == null && mk && Number(mk[1]) === 13 && /Digite o número do vendedor/.test(ult)) {
          const eq = await equipe(), v = eq[k - 1];
          if (v) { const cv = { nome: v.nome, papel: 'vendedor', filial: v.filial, rca: String(v.rca), celular: c.celular }; const o = B.ultOut; B.ultOut = ''; let rr; try { rr = await respostaPronta(B, cv, '10', []); } finally { B.ultOut = o; } return String(rr) + `\n_👤 Menu do vendedor ${vn(v)} · mande *menu* para voltar ao seu 〔V:${v.filial}:${v.rca}〕_`; }
        }
        // numero depois das opcoes de um tema = opcao do tema
        if (s == null && mk && !/MENU DO JOTA/.test(ult) && k <= (SUB_SUPERVISOR[Number(mk[1])] || []).length) { s = k; k = Number(mk[1]); return abreS(k, s); }
        // numero de uma lista que a ultima resposta numerou (curva/recorrencia/tag por vendedor: 'digite o numero (ex: *1*...)'): segue para a resposta de sempre
        if (!(s == null && !/MENU DO JOTA/.test(ult) && /digite o número \(ex/i.test(ult))) return abreS(k, s);
      } else {
        const ehEstrategicoS = /\b(FEFO|ESTOQUE WINTHOR|PCEST|RUPTURA|ESTOQUE PARADO|DRE|MARGEM DE CONTRIBUICAO|HISTOGRAMA|CURVA NEGATIVA DE MARGEM|MARGEM NEGATIVA|RFV|PMI|CLIVEN|CADASTRO DE CLIENTES|VISAO CAMPO|JBP|TMF)\b|DESVIO DO MES|DESVIO MES|ARVORE DE DESVIO|DECOMPOSICAO DA META|BATALHA NAVAL|CARRINHO IDEAL|POR REDE|REDES DE CLIENTES|RANKING DE REDES|FATURAMENTO POR REDE/.test(t);
        const ehMatinalOuLanceS = /\b(MATINAL|RESUMO MATINAL|PAINEL MATINAL|MINHA MATINAL)\b|\b(CARD|CARDS) (DA EQUIPE|DO TIME|DA FILIAL|DO SUPERVISOR|DA SUPERVISORA|DE VENDAS|DO BRASIL|MATINAL|INDUSTRIA\w*)|\b(MEU|MANDA|ENVIA|GERA|VER|MOSTRA) (O )?CARD\b|^\W*CARD\W*$/.test(t) || /\b(PENALTI|PENALTIS|PENALIDADE|IMPEDIMENTO|CARTAO|CARTOES|VERMELHO|AMARELO|GOL CONTRA|HAT ?TRICK|DEFESA|LANCE|LANCES)\b/.test(t);
        const ehContCliS = Boolean(B._ctxUltCli && (FICHA_ITENS.test(t) || FICHA_OFERTA.test(t) || FICHA_PEDIDOS.test(t) || /\bHISTORIC\w*\b/.test(t)));
        const passaS = ehEstrategicoS || /\b\d{7,11}\b/.test(t) /* 16/11/2026: numero de pedido */ || ehMatinalOuLanceS || ehContCliS || /^\W*(ZERAD\w*|SEM PEDIDO|QUEM (ESTA |TA )?ZERAD\w*)\W*$/.test(t) || /CLIENTE\s*#?\s*\d{3,}|#\d{3,}|\b\d{11,14}\b/.test(t) || /^\W*(JOTA\W+)?(TEM|TEMOS|VENDE|VENDEMOS)\s+\S/.test(t) || /^\W*CAMPANHA\s+[A-Z]{3,}/.test(t) || /\b(VENDEDOR|VENDEDORA|RCA|SETOR|COD\w*)\W*\d{2,5}\b|\b\d{2,5}\b/.test(t) || /CODIGO DO CLIENTE/i.test(ult) && /\d{3,}/.test(t);
        let citaVend = false; if (!passaS && /[A-Z]{4,}/.test(t)) { try { const ps = achaPessoa(await carregaEscopo(B, esc), t); citaVend = !!(ps && ps.tipo === 'vend'); } catch (e) { citaVend = false; } }   // 16/11/2026 (Sueli: 'Karina ja vendeu hoje' -> equipe inteira)
        if (!passaS && !citaVend) { const k = temaDoTextoSup(t); if (k) return abreS(k, null); if (!t || /^\W*(?:(?:\d+|MEN\d+)[.\s-]+)?(MENUS?|OPCOES|OPCAO|AJUDA|HELP|OI|OLA|BOM DIA+|BOA TA?RD[ER]+|BOA RA+RDE+|BOA NOITE+|E AI|FALA+(?: PRA MIM)?)\W*(JOTA)?\W*$/.test(tOrig)) return respMenuSupervisor(c); }
      }
    }
    // RESPOSTA OFICIAL DO VENDEDOR PARA QUEM ESTA ACIMA (Vitorio, 11/11/2026: 'cada tipo de pergunta para o vendedor tem que ser a mesma para o andar de cima...
    // se ele abre o vendedor, tem que ver o que a vendedora ve'): pergunta de supervisor/gerente/diretoria que cita UM vendedor e um assunto do menu do vendedor
    // = a mesma resposta que o vendedor recebe pelo menu (o mesmo codigo, os mesmos numeros). Ex.: 'prospeccao Tamara TCV 352' = item 10 da Tamara.
    if (!rcaV && c && c.papel && c.papel !== 'vendedor' && !B.semIndice && /\b(VENDEDORA?|RCA|SETOR|COD)\b|\b\d{2,5}\b|[A-Z]{3,} [A-Z]{3,}/.test(t)) {
      const E0 = await carregaEscopo(B, esc), pessoa = achaPessoa(E0, t);
      if (pessoa && pessoa.tipo === 'outro_grupo') {
        return `🔒 *${pessoa.nomeAlvo}* pertence a outra gerência da filial ${esc.filiais[0] || c.filial || ''}. Você tem acesso apenas à carteira de *${esc.nome}*.`;
      }
      if (pessoa && pessoa.tipo === 'vend' && !(pessoa.outroSupervisor && c.papel === 'supervisor')) {
        const { temaDoTexto, MENU_VENDEDOR } = await import('./respostas/liga_mix.js');
        const sT = String(t).replace(new RegExp('\\b(' + sem(String(pessoa.alvo.nome || '')).split(/\s+/).filter((w) => w.length > 2).join('|') + ')\\b', 'g'), ' ');
        if (/\b(MENUS?|INDICE|OPCOES)\b/.test(sT) && !/POSITIV|META|ROTA|DEVOLU|CURVA|LIGA|PROSPEC|CAMPANHA|PEDIDO|MIX|CORTES|CARTEIRA|FASEAMENTO/.test(sT)) return abreVendedorComoEle(B, c, pessoa.alvo);
        // 16/11/2026 (Vitorio: 'Venda Tamara TCV hoje' / 'Quanto a Tamara vendeu hoje' -> caia no item 1 = ficha do MES): pergunta do DIA = o dia cliente a cliente
        if (/\b(HOJE|HJ)\b/.test(sT) && /VEND|DIGIT|PEDID|POSITIV|FEZ|FOI O DIA/.test(sT) && !/\bMES\b|SEMANA|CURVA|ROTA DE HOJE|QUAIS CLIENTES|LIGA|CHAMPI/.test(sT)) return respDiaVendedor(B, E0, pessoa.alvo);
        const k = temaDoTexto(sT);
        if (k && MENU_VENDEDOR[k - 1]) {
          const v = pessoa.alvo, cv = { nome: v.nome, papel: 'vendedor', filial: v.filial, rca: String(v.rca), celular: c.celular };
          const o = B.ultOut; B.ultOut = '';
          let r; try { r = await respostaPronta(B, cv, MENU_VENDEDOR[k - 1][1] === '__curva__' ? `curva negativa do VENDEDOR ${v.rca}` : String(k), []); } finally { B.ultOut = o; }   // 16/11/2026: o '5' solto caia na ficha
          if (r) return String(r) + `\n_👤 Igual ao que ${vn(v)} vê no item ${k} do menu dele · mande *menu* para voltar ao seu 〔V:${v.filial}:${v.rca}〕_`;
        }
      }
    }
    // RV / COMISSAO / SALARIO DO VENDEDOR (Vitorio, 09/11/2026): 'quando perguntar sobre o RV responde que nao tem os dados, mas da as metas e como esta ate agora'.
    // Antes da regra do mes passado: 'meu RMV do mes passado' recebe o fechamento + o aviso.
    // 28/11/2026 (Vitorio): comissao/RV/premiacao em R$ -> Premiacao no menu do CEVEN (saiu do menu do Jota)
    if (/COMISS|SALARI|\bRMV\b|\bRV\b|\bGANHOS?\b|REMUNERA|HOLERITE|PREMIACAO DE VENDAS|MINHA PREMIACAO\b/.test(t)) return rvComMetas(B, c);   // 29/11/2026 Vitorio: 'grana e complicado... coloca as metas como estao e recomenda olhar no CEVEN'
    if (/\bBALLY\b/.test(t)) return reenvia(t.replace(/\bBALLY\b/g, 'BALY'));   // o catalogo escreve BALY (energetico da Bebidas Grassi); o time escreve Bally
    // MES QUE JA FECHOU, em qualquer jeito de perguntar ("como foi outubro", "bati a meta em outubro?", "quanto vendi mes passado", "fechei a meta?"): o fechamento gravado, nunca o mes que comecou (02/11/2026)
    {
      const mMes = t.match(/\b(JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)\b|\bMES (PASSADO|ANTERIOR)\b/), mesesN = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
      const hjM = Number(hojeSP().slice(5, 7)), nomeMes = mMes && mMes[1], jaFechou = mMes && (!nomeMes || mesesN.indexOf(nomeMes) + 1 < hjM);
      const geral = !/CLIENTE|INDUSTRIA|FORNECEDOR|PRODUTO|MARCA|LIGA|CHAMPI|COMPARA|RELACAO|\bX\b/.test(t) && (rcaV || !/VENDEDOR/.test(t));
      if (jaFechou && geral && (/COMO FOI|BATI|BATEU|BATEMOS|VENDI|VENDEMOS|\bFIZ\b|FIZEMOS|POSITIV|\bMETA\b/.test(t) || new RegExp('^\\W*(E )?(' + nomeMes + ')\\W*$').test(t))) return reenvia(nomeMes ? `fechamento de ${nomeMes}` : 'fechamento do mes passado');
      if (/^\W*(FECHEI|FECHAMOS|BATI|BATEMOS) A META\W*$/.test(t) && Number(hojeSP().slice(8)) <= 5) return reenvia('fechamento do mes passado');
    }
    if (rcaV) {
      const eu = `VENDEDOR ${rcaV}`;
      // PEDIDOS REAIS DOS VENDEDORES (cadastro, 01/11/2026): varios assuntos na mesma mensagem nao podem virar um so; comissao + clientes sem compra responde os dois
      if ((t.match(/,/g) || []).length >= 3) return 'Consigo te ajudar com tudo isso, um assunto por vez. Mande por exemplo:\n• *minha rota*\n• *clientes sem compra*\n• *meus pedidos*\n• *quanto falta*\n• *minhas devoluções*\n• *metas das indústrias*\n• *liga*';
      // sem roteiro do mes (AS, Marcos/TCV) nao ha lista de clientes sem compra: dizer, nunca devolver visitas no lugar
      const curvaOuDirecao = async () => { const r = await reenvia(`curva negativa do ${eu}`); return /Curva negativa/.test(String(r)) ? r : 'A lista de *clientes sem compra* depende do roteiro do mês, que ainda não está na base hoje para a sua carteira (é lido ao longo do dia). Tente de novo mais tarde.'; };
      // PEDIDOS DO CADASTRO (02/11/2026): assunto que nao temos recebe direcao, nunca o painel geral no lugar; acelerador da Champions/semana final segue para a Champions
      if (/ACELERADOR/.test(t) && /POSITIVAC|MARCA|INDUSTRIA/.test(t) && !/CHAMPION|LIGA|BRASILEIR|SEMANA|FINAL|MULTIPLIC|PLACAR|PONT/.test(t)) return 'A *positivação dos aceleradores* ainda não está separada aqui no Jota. O que tenho por marca: *metas das indústrias*. Sua positivação geral: *quantos clientes falta positivar*.';
      if ((/PENDENTE/.test(t) && /DIGIT|\bDIG\b/.test(t)) || /O QUE DIG(ITEI)?\b/.test(t)) { const st = await reenvia('status dos pedidos'); return `Os seus pedidos e o status de cada um na última conferência:\n\n${st}`; }
      if (/PEDIDOS? CANCELAD/.test(t) && B.env && B.env.DB) {
        const { results: Pc } = await B.env.DB.prepare("SELECT num, data_pedido, valor FROM pedido_status WHERE filial = ? AND rca = ? AND status = 'CANCELADO' AND data_pedido >= date('now', '-3 hours', '-30 days') ORDER BY data_pedido DESC, num DESC LIMIT 30").bind(fil, String(rcaV)).all();
        if (!Pc || !Pc.length) return 'Não tenho pedido seu cancelado nos últimos 30 dias na base.';
        return ['❌ *Seus pedidos cancelados, últimos 30 dias*', ...Pc.map((p) => `• ${String(p.data_pedido).slice(8, 10)}/${String(p.data_pedido).slice(5, 7)} · nº ${p.num} · ${R$(p.valor || 0)}`)].join('\n');
      }
      if (/^\W*(MEU )?TICKET( MEDIO)?\W*$/.test(t)) { const Ev = await carregaEscopo(B, esc), v = Ev.vend[0]; if (v) return v.ped ? `🧾 *Ticket médio de hoje — ${vn(v)}*: *${R$(v.dig / v.ped)}* (${R$(v.dig)} ÷ ${N(v.ped)} pedidos)` : `🧾 *Ticket médio de hoje — ${vn(v)}*: ainda sem pedido hoje.`; }
      if (/COMISS/.test(t) && /SELL.?OUT|POSITIVA|RESULTADO|VENDAS?\b/.test(t) && !/SEM (COMPRA|VENDA)|NAO COMPR/.test(t)) { const r = await reenvia(`como esta o ${eu}`); return `💰 A *comissão em R$* ainda não está no ar aqui no Jota. O resto:\n\n${r}`; }
      if (/COMISS/.test(t) && /SEM (COMPRA|VENDA)|NAO COMPR/.test(t)) { const cn = await curvaOuDirecao(); return `💰 A *comissão em R$* ainda não está no ar aqui no Jota.\n\n${cn}`; }
      if (/^\W*(SIM|OK|SALVEI|SALVO|CONFIRMADO)\W*$/i.test(t)) return reenvia(`como esta o ${eu}`);
      if (/^\W*(CLIENTES? )?SEM (COMPRAS?|VENDAS?)\W*$/.test(t)) return curvaOuDirecao();
      if (/(QUANTO VENDI|MINHAS? VENDAS?).*\b(MES|ACUMULADO)\b/.test(t)) return reenvia(`como esta o ${eu}`);   // "no mes" nao e o digitado de hoje (teste com vendas de outubro, 01/11/2026)
      if (/QUANTO VENDI|VENDI HOJE|MINHAS? VENDAS? (DE )?HOJE/.test(t)) { const Ev = await carregaEscopo(B, esc), v = Ev.vend[0]; if (v) return respDiaVendedor(B, Ev, v); }
      if (/MINHA ROTA|^\W*ROTA( DE)? HOJE\W*$/.test(t)) { const Ev = await carregaEscopo(B, esc), v = Ev.vend[0]; if (v) return respMinhaRota(B, v); }
      // INDICES 13-15 DO MENU (09/11/2026)
      { const mP = t.match(/^\W*(?:JOTA\W+)?(?:VOCE |VC )?(?:TEM|TEMOS|VENDE|VENDEMOS)\s+(?:O |A |OS |AS )?([A-Z0-9][A-Z0-9 &]{2,40}?)\W*$/); if (mP && !/CLIENTE|ROTA|META|PEDIDO|LIGA/.test(mP[1])) return reenvia(`quem compra ${mP[1].trim()}`); }
      if (/QUANTOS CLIENTES (EU )?TENHO|MINHA CARTEIRA|TAMANHO DA (MINHA )?CARTEIRA|MEUS CLIENTES\W*$/.test(t)) { const Ev = await carregaEscopo(B, esc), v = Ev.vend[0]; if (v) return respCarteiraVendedor(B, v); }
      if (/^\W*(ACOMPANHAMENTO D[AO]S? |MINHAS? |AS )?(CAMPANHAS?|COMBOS?|PROMOCO?E?S?)( DO MES| DE NOVEMBRO)?\W*$/.test(t) || /ACOMPANHAMENTO DA CAMPANHA/.test(t)) { const Ev = await carregaEscopo(B, esc), v = Ev.vend[0]; if (v) return respCampanhasVendedor(B, v); }
      // numero da lista da "minha rota": abre a ficha daquele cliente (o numero e o #codigo vem da ultima mensagem enviada)
      if (/^\s*\d{1,3}\s*$/.test(t) && B.ultOut && /Digite o número/i.test(B.ultOut)) {
        const mL = String(B.ultOut).match(new RegExp('^' + t.trim() + '\\. .*\\(#(\\d+)\\)', 'm'));
        if (!mL) return 'Esse número não está na lista. Peça *minha rota* de novo.';
        const Ev = await carregaEscopo(B, esc), achado = clienteNaCarteira(Ev, '#' + mL[1]);
        if (achado) return respFichaCliente(B, Ev, t, achado);
        return `Não achei o cliente #${mL[1]} na sua carteira do mês.`;
      }
      // status dos pedidos do proprio vendedor, da linha do tempo gravada no D1, com a hora da ultima conferencia no CEVEN
      if (/STATUS D[EO]S? (MEUS )?PEDIDOS?|^\W*MEUS (ULTIMOS )?PEDIDOS\W*$|PEDIDOS? (JA )?(LIBERAD|BLOQUEAD|FATURAD)\w*\W*$/.test(t) && B.env && B.env.DB) {
        // PEDIDOS PELO GEROT (Vitorio, 17/11/2026: "mostrando pedidos do dia 12? ja nao mostrei que tem todos os pedidos no GEROT?"): pedido x NF do GEROT
        // (faturado ou na carteira) + o dia de hoje pelo Clube. A linha do tempo antiga (pedido_status, do CEVEN) so entra se o GEROT nao tiver nada do vendedor.
        if (!/BLOQUEAD|LIBERAD/.test(t)) { const rg = await (await import('./respostas/pedidos_gerot.js')).respPedidosGerot(B, fil, String(rcaV), /FATURAD/.test(t)).catch(() => null); if (rg) return rg; }
        const { results: Pd } = await B.env.DB.prepare("SELECT num, id_cliente, data_pedido, status, valor, confirmado_em FROM pedido_status WHERE filial = ? AND rca = ? AND data_pedido >= date('now', '-3 hours', '-7 days') AND data_pedido <= date('now', '-3 hours') ORDER BY data_pedido DESC, num DESC LIMIT 30").bind(fil, String(rcaV)).all();
        if (!Pd || !Pd.length) return 'Não tenho pedido seu dos últimos 7 dias na base.';
        // "pedidos bloqueados" traz so os bloqueados (a mensagem de liberacao promete isso; 02/11/2026)
        const stPed = (t.match(/LIBERAD|BLOQUEAD|FATURAD/) || [])[0];
        if (stPed) { const Pf = Pd.filter((p) => String(p.status).toUpperCase().includes(stPed)); const rot = stPed.toLowerCase() + 'o'; if (!Pf.length) return `Nenhum pedido seu ${rot} nos últimos 7 dias, na última conferência.`; Pd.length = 0; Pd.push(...Pf); }
        const ic = (s) => /FATURAD/.test(s) ? '✅' : /BLOQUEAD/.test(s) ? '🚫' : /LIBERAD/.test(s) ? '🟢' : /CANCELAD/.test(s) ? '❌' : '⏳';
        return ['📦 *Seus pedidos, últimos 7 dias*', ...Pd.map((p) => `${ic(String(p.status))} ${String(p.data_pedido).slice(8, 10)}/${String(p.data_pedido).slice(5, 7)} · nº ${p.num} · ${R$(p.valor || 0)} · ${titulo(String(p.status).replace(/_/g, ' '))}`), '', '_Status da última conferência; pode ter mudado depois dela._'].join('\n');
      }
      if (/NAO POSITIVEI|QUE FALTA(M)? POSITIVAR|MINHA CURVA|^\W*CURVA NEGATIVA\W*$/.test(t)) return curvaOuDirecao();
      { const mCl = t.match(/^\W*(?:CLIENTE\s*)?#?\s*(\d{3,})\W*$/); if (mCl && /CLIENTE|#/.test(t)) { const Ev = await carregaEscopo(B, esc), achado = clienteNaCarteira(Ev, '#' + mCl[1]); return achado ? respFichaCliente(B, Ev, t, achado) : `Não achei o cliente #${mCl[1]} na sua carteira do mês.`; } }
      if (/^\W*MEUS CORTES\W*$/.test(t)) return reenvia(`cortes do ${eu}`);
    }
    if (/BRASILEIRAO|\bLIGA\b/.test(t) && /CONTABIL/.test(t)) return respGlossario('LIGA') || null;
    // 30/11/2026 (Alyfer MCD sup 35 escreveu 'Regras' depois da Liga): regras/regulamento da Liga + Aceleradores da Semana Final (14/12/2026)
    if (/\b(ACELERADOR(ES)?|MULTIPLICADOR(ES)?|PLACAR\s+SECRETO|SEMANA\s+FINAL)\b/.test(t) && !/POSITIVAC|INDUSTRIA|MARCA/.test(t)) { const { respAceleradoresChampions } = await import('./respostas/liga_mix.js'); return respAceleradoresChampions(B, c.papel); }
    if (/^\W*(AS )?(REGRAS?|REGULAMENTO)( D[AO] (LIGA|CHAMPIONS?|PONTUACAO))?\W*$|(REGRAS?|REGULAMENTO|PONTUACAO|COMO FUNCIONA).*(LIGA|CHAMPION)|(LIGA|CHAMPION).*(REGRAS?|REGULAMENTO|PONTUA|COMO FUNCIONA|ACELERADOR|MULTIPLIC)/.test(t) && !/RECORR/.test(t)) { const { respRegrasLiga } = await import('./respostas/liga_mix.js'); return respRegrasLiga(B, c.papel); }
    if (/\bCHAMPIONS?\b|\bLIGA\b|BRASILEIRAO|DIFERENCA.*PONTOS?.*CONCORRENT|PONTOS.*CONCORRENT/.test(t) && !/CLIENTE|CONTABIL|REGRA|COMO FUNCIONA|O QUE E|ATACADO/.test(t)) return respLiga(B, await carregaEscopo(B, esc), null, t, c.papel);
    {
      const mPed = t.match(/\bPEDIDO\s*(?:N[UOº°.]?|NUMERO)?\s*#?\s*(\d{5,12})\b/);
      if (mPed && B.env && B.env.DB) {
        const Ep = await carregaEscopo(B, esc), fil = (Ep.filiais || []).length ? Ep.filiais : FILIAIS, qs = fil.map(() => '?').join(',');
        // 17/11/2026 (auditoria por papel: "pedido 352001310" dava 'nao achei'): a mesma resposta do pedido pelo numero = GEROT (Carteira Total + Pedidos)
        { const r = await (await import('./respostas/pedidos_gerot.js')).respPedidoGerot(B, Ep, mPed[1]).catch(() => null); if (r) return r; }
        let sql = `SELECT filial, rca, num, id_cliente, data_pedido, status, valor, confirmado_em FROM pedido_status WHERE num = ? AND filial IN (${qs})`;
        const bind = [mPed[1], ...fil];
        if (Ep.rca) { sql += ' AND rca = ?'; bind.push(String(Ep.rca)); }
        const p = await B.env.DB.prepare(sql + ' LIMIT 1').bind(...bind).first().catch(() => null);
        if (p) {
          const ic = /FATURAD/.test(String(p.status)) ? '✅' : /BLOQUEAD/.test(String(p.status)) ? '🚫' : /LIBERAD/.test(String(p.status)) ? '🟢' : /CANCELAD/.test(String(p.status)) ? '❌' : '⏳';
          return `${ic} *Pedido ${p.num}* (${p.filial} · RCA ${p.rca} · cli. #${p.id_cliente})\n• Status: *${titulo(String(p.status || '').replace(/_/g, ' '))}*\n• Data do pedido: ${String(p.data_pedido).split('-').reverse().join('/')}\n• Valor: *${R$(p.valor || 0)}*\n${p.confirmado_em ? `• Última conferência: ${p.confirmado_em}` : ''}\n\n_Status da última conferência registrada._`;
        }
        return (await import('./respostas/pedidos_gerot.js')).msgPedidoNaoEncontrado(B, mPed[1]);
      }
    }
    if (/MAIOR ATRASO|MAIS ATRASAD[OA]S?|PIOR(ES)? ATRASO|ATRASO PARA A META|ATRASADOS? NA META/.test(t)) { const r = await respMaiorAtrasoMeta(B, await carregaEscopo(B, esc)); if (r) return r; }
    if (/BLOQUEIO COMERCIAL|BLOQUEAD[OA]S? COMERCIAL|QUANTO.*BLOQUEIO/.test(t)) { const r = await respBloqueioComercial(B, await carregaEscopo(B, esc)); if (r) return r; }
    if (/FASEAMENTO.*SEMANA|SEMANA.*FASEAMENTO|\b[1-4][OA°º]?\s*SEMANA\b/.test(t)) return respFaseamentoSemana(B, await carregaEscopo(B, esc), t);
    // SABATINA 01/11/2026 (perguntas reais, respostas de outro assunto): sem "hoje", "nao vendeu" e a carteira do mes, nunca a rota do dia
    {
      const mNv = t.match(/^\W*(?:QUAIS )?(?:CLIENTES?|LOJAS?)(?: QUE)?(.*?)\b(?:AINDA NAO (?:FORAM )?POSITIVAD\w*|NAO VENDEU|NAO TEM VENDA|SEM VENDA|SEM COMPRA)\b(.*)$/);
      if (mNv && !/\bHOJE\b|\bHJ\b|\bROTA\b/.test(t)) { const quem = (mNv[1] + ' ' + mNv[2]).replace(/\b(DA|DO|DE|VENDEDORA?|NO|ESSE|ESTE|MES)\b/g, ' ').replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); if (quem) return reenvia('curva negativa do vendedor ' + quem); if (rcaV) return reenvia('curva negativa do vendedor ' + rcaV); }
    }
    // CONTINUACAO DA CONVERSA (sabatina 01/11/2026): "Do mes", "Mes todo" repetem a ultima pergunta no mes; "Mas so da Josiane?" abre a pessoa citada
    {
      const ultQ = (anteriores || []).length ? sem(String(anteriores[0] || '')).replace(/\b(HOJE|HJ|ONTEM)\b/g, ' ').trim() : '';
      // "Mes passado" sozinho (Sueli/API, 01/11/2026): e o fechamento gravado, aberto por vendedor se a conversa vinha nos vendedores; nunca a comparacao com o mes que acabou de comecar
      if (/^\W*(E )?((O|DO|NO) )?MES (PASSADO|ANTERIOR)\W*$/.test(t)) return reenvia((anteriores || []).slice(0, 2).some((a) => /VENDEDOR|RANKING/.test(sem(String(a)))) ? 'fechamento do mes passado por vendedores' : 'fechamento do mes passado');
      if (/^\W*(DO MES|MES TODO|NO MES)\W*$/.test(t)) return ultQ && ultQ !== t.trim() ? respostaPronta(B, c, ultQ + ' no mes', []) : respResumo(B, await carregaEscopo(B, esc));
      // "sim, gostaria de saber se faturou o pedido": continua pedindo o numero; "desses clientes, algum na rota de hoje?" usa a ultima pergunta
      if (/^\W*(SIM\W+)?.*(FATUROU|FATURADO) O PEDIDO\W*$/.test(t)) return rcaV ? reenvia('status dos pedidos') : 'Me passa o número do pedido que eu confiro. Exemplo: *pedido 59000514*.';
      if (/^\W*DESSES? CLIENTES\b.*ROTA/.test(t) && ultQ) return respostaPronta(B, c, ultQ + ' na rota de hoje', []);
      const mSo = t.match(/^\W*(?:MAS )?(?:E )?(?:SO|APENAS) D[AOE] (?:VENDEDORA? )?([A-Z0-9 ]{3,40}?)\W*$/); if (mSo) { const Es = await carregaEscopo(B, esc); if (!achaPessoa(Es, mSo[1])) return `Não achei *${titulo(mSo[1])}* entre os vendedores de ${Es.nome}. Me passa o código ou a filial.`; return reenvia('como esta o vendedor ' + mSo[1]); }
    }
    // EQUIPE CITADA + POSITIVACAO: o indicador da pergunta manda (Priscila/TPH recebia o digitado do dia)
    { const mEq = t.match(/EQUIPE D[AOE] ([A-Z]{3,})/); if (mEq && /POSITIVA/.test(t)) { const Eq = await carregaEscopo(B, esc), L = Eq.vend.filter((v) => sem(v.supervisor || '').includes(mEq[1])); if (L.length) { const r = L.reduce((a, v) => ({ p: a.p + (Number(v.pos) || 0), m: a.m + (Number(v.metaPos) || 0) }), { p: 0, m: 0 }); return [`👥 *Positivação — Equipe ${titulo(mEq[1])}* (${[...new Set(L.map((v) => v.filial))].join(', ')})`, `*${N(r.p)} de ${N(Math.round(r.m))}*${r.m > 0 ? ` (${pctTxt(r.p / r.m * 100)})` : ''} · faltam ${N(Math.max(0, Math.round(r.m - r.p)))}`, ...L.slice().sort((x, y) => (Number(x.pos) || 0) / (Number(x.metaPos) || 1) - (Number(y.pos) || 0) / (Number(y.metaPos) || 1)).slice(0, 15).map((v) => `• ${vn(v)}: ${N(v.pos || 0)} de ${N(Math.round(v.metaPos || 0))}`)].join('\n'); } } }
    // MARCA NA META: "meta da colgate", "meta condor do setor 18" vao para as metas por industria, nunca para a meta geral
    {
      const mMt = t.match(/\bMETA (?:DA |DE |DO )?([A-Z]{4,})\b/), ger = /^(DIARIAMENTE|DIARIA|DIARIO|SEMANAL|FILIAL|EQUIPE|GERAL|FATURAMENTO|POSITIVACAO|RECORRENCIA|PREMIACAO|MENSAL|TOTAL|VENDEDOR|SUPERVISOR|BRASIL|HOJE|ESTA|ESSA|DESTE|CADA|PARA|AINDA|NOVEMBRO|OUTUBRO|ESTE|ESSE|DESSE|DESTA|DESSA|NESTE|NESSE|NESTA|NESSA|ATUAL|ATUALIZAD[AO]S?|MINHA|MINHAS|NOSSA|SUA|DELE|DELA|PROXIMO|PASSADO|ANTERIOR|JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|DEZEMBRO|SEMANA|SEMANAL|DIAS|QUANTO|QUAL|COMO|AGORA|FATURADA|BATIDA|BATEU|ATINGIDA|ESTOU|ESTAMOS)$/;   /* 09/11/2026: 'minha meta este mes' leu ESTE como industria */
      if (mMt && !/TENDENCIA|PROJE|PREVISAO/.test(t) && !ger.test(mMt[1]) && !FILIAIS.includes(mMt[1])) { const Em = await carregaEscopo(B, esc), rm = await respMetasIndustria(B, Em, t, achaPessoa(Em, t)); if (rm && !/Nenhuma meta/.test(rm) && sem(rm).includes(mMt[1])) return rm; return `Não tenho meta de *${titulo(mMt[1])}* cadastrada na Premiação para ${Em.nome} neste mês.`; }
    }
    // POSITIVOU COM MARCA: quantos clientes do vendedor compraram a marca
    { const mPc = t.match(/POSITIVOU COM ([A-Z]{3,})/); if (mPc) { const Ep = await carregaEscopo(B, esc), r = await respIndustria(B, Ep, mPc[1] + ' POR VENDEDOR ' + t, achaPessoa(Ep, t)); if (r) return r; } }
    // SABATINA 01/11/2026: reclamacao sobre a resposta anterior nao recebe outro numero; pedido sem o nome de quem pede o nome; origem da meta tem resposta propria
    if (/^\W*(VOCE|VC|MAS VOCE|MAS VC) (SO |NAO |RESPONDEU|DIVAGOU|MOSTROU)|FOI ISSO QUE PERGUNTEI|NAO E ISSO QUE|DE NOVO VOCE|PRECISA AJ?USTAR AS RESPOSTAS/.test(t) && !/\b\d{2,}\b/.test(t)) return 'Entendi, a resposta anterior não atendeu, e registrei isso. Me diga em uma linha o que você quer ver: quem (filial, supervisor ou vendedor), qual indicador e qual período.';
    if (/^\W*CLIENTES?\s+(X\s+)?VENDEDORA?(\s+X)?(\s+HOJE)?\W*$|VENDEDORA?\s+X\b/.test(t)) return 'Qual vendedor? Troque o X pelo código ou nome. Exemplo: *clientes vendedor 228 hoje*.';
    if (/DE ONDE .*(PUXOU|TIROU|VEIO|VEM).*META/.test(t)) return 'A meta vem do GEROT: a meta do mês cadastrada para cada vendedor; a do supervisor, do gerente e da filial é a soma dos vendedores.';
    if (/^\W*TOP JOTA\W*$|^\W*JA GASTAMOS TUDO ISSO\W*$/.test(t)) return 'Não entendi essa. Me diga quem (filial, supervisor ou vendedor) e o que quer ver, como *ranking da minha equipe*.';
    // +MIX com vendedor ou equipe: o relatorio do +MIX, nunca as metas da Premiacao
    if (/\bMIX\b/.test(t) && /DESEMPENHO/.test(t)) { const Ex = await carregaEscopo(B, esc), mx = await respMix(B, Ex, t); if (mx) return mx; }
    // MARCA: "quem nao comprou Mars" e recuperacao; "item mais vendido de Mondelez" e a venda da marca, nunca a meta
    {
      const mN = t.match(/QUEM NAO COMPROU ([A-Z0-9]{3,})/); if (mN) { const Er = await carregaEscopo(B, esc), rr = await respRecuperacao(B, Er, t); if (rr) return rr; }
      const mI = t.match(/(?:ITEM|ITENS|PRODUTOS?) MAIS VENDID\w* (?:DE|DA|DO) ([A-Z0-9]{3,})/); if (mI) { const Ei = await carregaEscopo(B, esc), ri = await respIndustria(B, Ei, t, null); if (ri) return ri; const rp = await respProduto(B, Ei, t, null); if (rp) return rp; }
    }
    // DEVOLUCAO "CLIENTE NAO PEDIU": so as notas com esse motivo oficial lido do CEVEN (devolucao_nota_motivo). Nota sem motivo lido fica de fora e a resposta avisa.
    if (/DEVOLU/.test(t) && /NAO PEDIU/.test(t) && B.env && B.env.DB) {
      const Ed = await carregaEscopo(B, esc), { results: Mo } = await B.env.DB.prepare('SELECT rca, nota, nao_pediu FROM devolucao_nota_motivo').all(), mot = new Map((Mo || []).map((x) => [x.rca + '|' + x.nota, x.nao_pediu]));
      const porV = [], porG = new Map(); let tot = 0, semMotivo = 0;
      for (const v of Ed.vend) { let s = 0; for (const n of v.devolucoes || []) { const k = v.rca + '|' + n.numnota, val = Number(n.vl_devolvido) || 0; if (!mot.has(k)) { if (val > 0) semMotivo++; continue; } if (mot.get(k) === 1) s += val; } if (s > 0) { tot += s; porV.push([v, s]); const g = Ed.nacional ? v.filial : supChave(v, false); porG.set(g, (porG.get(g) || 0) + s); } }
      return [`↩️ *Devolução "cliente não pediu" no mês — ${Ed.nome}*: *${R$(tot)}*`, `*Por ${Ed.nacional ? 'filial' : 'supervisor'}:*`, ...[...porG].sort((a, b) => b[1] - a[1]).slice(0, 11).map(([k, x]) => `• ${Ed.nacional ? k : nome2(k)}: ${R$(x)}`), '*Vendedores:*', ...porV.sort((a, b) => b[1] - a[1]).slice(0, 10).map(([v, x]) => `• ${vn(v)}${Ed.nacional ? ' ' + v.filial : ''}: ${R$(x)}`), semMotivo ? `_${N(semMotivo)} nota(s) ainda sem motivo lido não entram nesta conta._` : ''].filter(Boolean).join('\n');
    }
    if (/ROTEIRO DA (MINHA )?EQUIPE/.test(t)) return reenvia('faltam visitar');
    if (/CLOUDFLARE|CLOUDFARE/.test(t)) return 'Custo de sistema não é dado de vendas, então não tenho aqui. Posso te passar vendas, metas, rota e clientes.';
    const semAlvo = !/\b(VENDEDOR|RCA|SUPERVISOR|CLIENTE|INDUSTRIA|PRODUTO|HOJE)\b|\bDE [A-Z]{4,}\b/.test(t);
    if (semAlvo && /BATE(MOS|U|RAM) A META|^\W*FATUROU\W*$|^\W*(QUANTO )?(ESTA )?FATURADO\W*$|QUANTO FATURAMOS/.test(t)) return respResumo(B, await carregaEscopo(B, esc));
    if (/VENDEDORA? X\b/.test(t)) return 'Qual vendedor? Troque o X pelo código ou nome. Exemplo: *clientes vendedor 228 hoje*.';
    // FECHAMENTO DE UM MES: a ultima foto gravada daquele mes no D1, com a meta vigente naquele dia. Nada calculado por fora (Alex, Vitorio, 31/10 e 01/11/2026)
    {
      const NM = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'], hj = hojeSP(), iNm = NM.findIndex((n) => new RegExp('\\b' + n + '\\b').test(t));
      const passado = new Date(Date.parse(hj.slice(0, 7) + '-15T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 7), mmA = t.match(/\b(0?[1-9]|1[0-2])\/(20\d\d)\b/), mesPedido = iNm >= 0 ? hj.slice(0, 4) + '-' + String(iNm + 1).padStart(2, '0') : mmA ? mmA[2] + '-' + mmA[1].padStart(2, '0') : null;   // 29/11: 'mes 11/2026' = novembro
      // 29/11/2026: 'como esta meu fechamento do mes 11/2026' dava OUTUBRO. Regra explicita: mes anterior so com 'mes anterior/passado' ou, sem mes citado, ate o dia 5
      const pedePassado = /MES (ANTERIOR|PASSADO)/.test(t) || (!mesPedido && Number(hj.slice(8)) <= 5 && (/COMO FECH(AMOS|EI|OU (O MES|O TIME|A EQUIPE|MEU TIME|MINHA EQUIPE))/.test(t) || (/\bFECHAMENTO\b/.test(t) && !/COMO ESTAMOS|ACUMULAD|\bHOJE\b/.test(t))));
      const ym = pedePassado ? passado : mesPedido;
      if (ym && ym < '2026-08' && /FECH|META/.test(t)) return `Só tenho o fechamento do GEROT a partir de agosto/2026. De ${titulo(NM[Number(ym.slice(5)) - 1])} não tenho a foto do mês, então não vou passar número.`;
      const porVend = /\bVENDEDORES\b|\bRANKING\b|POR VENDEDOR|CADA VENDEDOR/.test(t) && !/LIGA|CHAMPI/.test(t);   // 01/12: 'fechamento por vendedor de novembro' (Jorge Boni, Alex) dava dezembro
      const semMes = t.replace(/\b(DE |DO |EM |NO )?(MES (ANTERIOR|PASSADO)|JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)\b/g, ' ');
      // vendas/rendimento de um mes fechado = o fechamento oficial, um numero so (Laura e Alex, cadastro 02/11/2026)
      const pedeMes = /VEND[AI]|RENDIMENTO|DESEMPENHO/.test(t) && !/COMPARA|\bX\b|RELACAO|ESTE MES|ESSE MES/.test(t) && !/\b(DE|DA|DO) [A-Z]{4,}/.test(semMes) && (rcaV || !/VENDEDOR/.test(t));
      if (ym && ym >= '2026-08' && ym < hj.slice(0, 7) && (/FECH|RESULTADO|FATUR|ACUMUL|\bMETAS?\b/.test(t) || porVend || pedeMes) && !/INDUSTRIA|FORNECEDOR|PRODUTO|CLIENTE/.test(t) && B.env && B.env.DB) {
        const Em = await carregaEscopo(B, esc), chaves = new Set(Em.vend.concat(Em.ocultos || []).flatMap((v) => { const rn = /^\d+$/.test(String(v.rca)) ? String(Number(v.rca)) : String(v.rca); return [v.filial + '|' + v.rca, v.filial + '|' + rn]; }));
        // 21/11/2026 (auditoria dos analistas: a positivacao de outubro saia com 3 numeros): fechamento do mes = GEROT do mes fechado (antes: foto do CEVEN)
        const u = { d: ym + '-' + String(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0)).getUTCDate()).padStart(2, '0') };
        if (u && u.d) {
          const { CAMPO, vendedoresGerot, filiaisGerot } = await import('../fatos/index.js');
          const vgRows = await vendedoresGerot(B.env.DB, null, ym).catch(() => []);
          const agrVend = new Map();
          for (const x of vgRows || []) {
            if (x.rcaRaw && String(x.rcaRaw).includes('|')) continue;
            const kv = x.filial + '|' + x.rca;
            const cur = agrVend.get(kv) || { f: x.filial, r: x.rca, b: 0, dv: 0, p: 0, m: 0, pr: 0, pm: 0 };
            cur.b += Number(x.d && x.d[CAMPO.bruto]) || 0;
            cur.dv += Number(x.d && x.d[CAMPO.dev]) || 0;
            cur.p += Number(x.cart != null ? x.cart : (x.d && x.d[CAMPO.cart])) || 0;
            cur.m += Number(x.meta != null ? x.meta : (x.d && x.d[CAMPO.meta])) || 0;
            cur.pr = Math.max(cur.pr, Number(x.pos != null ? x.pos : (x.d && x.d[CAMPO.pos])) || 0);
            cur.pm = Math.max(cur.pm, Number(x.metaPos != null ? x.metaPos : (x.d && x.d[CAMPO.metaPos])) || 0);
            agrVend.set(kv, cur);
          }
          const fm2 = [...agrVend.values()];
          const L = fm2.filter((x) => esc.nacional || chaves.has(x.f + '|' + x.r)), s = (k) => L.reduce((a, x) => a + (Number(x[k]) || 0), 0);
          let liq = s('b') - s('dv'), meta = s('m'), pos = s('pr'), mp = s('pm'), brT = s('b'), dvT = s('dv');
          // 23/11/2026 (dicionario 3.9/3.26, conflito 7): equipe/grupo = clientes distintos com faturado > 0 no mes fechado (regra 4), nunca a soma dos vendedores
          if (!esc.nacional && !esc.rca && (esc.supervisor || esc.grupo) && L.length) { try { const { positivacaoRegra4 } = await import('../fatos/index.js'); const r4 = await positivacaoRegra4(B.env.DB, L[0].f, L.map((x) => x.r), ym); if (r4 && r4.pos != null) { pos = r4.pos; mp = 0; } } catch (e) { /* fica a do GEROT */ } }
          // 22/11/2026 (Vitorio: TBE setembro em 189%): a FILIAL INTEIRA usa o total da filial no GEROT (a meta de setembro por vendedor esta incompleta no GEROT;
          //   a da filial bate com o PNA). Equipe/vendedor continua pela soma dos vendedores.
          const filRows = await filiaisGerot(B.env.DB, ym).catch(() => []);
          if (esc.nacional || (/^(gerente|diretoria|ceo)$/i.test(String(c && c.papel || '')) && !(c && c.grupo) && !esc.supervisor && !esc.rca && !esc.grupo)) {
            const Fs = esc.nacional ? null : new Set((Em.vend || []).map((v) => String(v.filial)));
            const subF = (filRows || []).filter((x) => !Fs || Fs.has(x.filial));
            const sumF = (fn) => subF.reduce((a, x) => a + (Number(fn(x)) || 0), 0);
            const mf = sumF((x) => x.meta != null ? x.meta : x.d && x.d[CAMPO.meta]);
            if (mf > 0) {
              liq = sumF((x) => x.fat != null ? x.fat : x.d && x.d[CAMPO.fat]) || liq;
              meta = mf;
              brT = sumF((x) => x.d && x.d[CAMPO.bruto]) || brT;
              dvT = sumF((x) => x.d && x.d[CAMPO.dev]) || 0;
              pos = sumF((x) => x.pos != null ? x.pos : x.d && x.d[CAMPO.pos]) || pos;
              mp = sumF((x) => x.metaPos != null ? x.metaPos : x.d && x.d[CAMPO.metaPos]) || mp;
            }
          }
          const liqV = (x) => (Number(x.b) || 0) - (Number(x.dv) || 0);
          const cab = [`🏁 *Fechamento de ${titulo(NM[Number(ym.slice(5)) - 1])} — ${esc.nome}* (foto de ${u.d.split('-').reverse().join('/')})`, `💰 Faturado líquido: *${R$(liq)}* de ${R$(meta)}${meta > 0 ? ` → *${pctTxt(liq / meta * 100)}*` : ''}`, `(bruto ${R$(brT)} − devolução ${R$(dvT)})`, `⏳ Ficou pendente: ${R$(s('p'))}`, `👥 Positivação: *${Math.round(pos)}*${mp > 0 ? ` de ${Math.round(mp)} (${pctTxt(pos / mp * 100)})` : ' clientes (distintos, sem repetir)'}`];
          if (L.length && s('b') > 0 && porVend && !esc.nacional && !esc.rca) {   // por vendedor, da mesma foto (Sueli/API, 01/11/2026: "e os vendedores" veio 0,0% de novembro)
            const pv = new Map(Em.vend.concat(Em.ocultos || []).map((v) => [v.filial + '|' + v.rca, v])), nomeV = (x) => { const v = pv.get(x.f + '|' + x.r); return v ? vn(v) : 'RCA ' + x.r; }, ehSup = (x) => /^SUP/i.test(String((pv.get(x.f + '|' + x.r) || {}).canal || ''));
            const cm = L.filter((x) => Number(x.m) > 0).sort((a, b) => liqV(b) / b.m - liqV(a) / a.m), sm = L.filter((x) => !(Number(x.m) > 0)).sort((a, b) => liqV(b) - liqV(a));
            return [...cab, '', ...cm.map((x, i) => `${i + 1}. ${nomeV(x)} — *${pctTxt(liqV(x) / x.m * 100)}* · ${R$(liqV(x))} de ${R$(x.m)} · 👥 ${Math.round(Number(x.pr) || 0)} de ${Math.round(Number(x.pm) || 0)}${ehSup(x) ? ' · _meta cadastrada para o supervisor_' : ''}`), ...sm.map((x) => `• ${nomeV(x)} — sem meta cadastrada · ${R$(liqV(x))} · 👥 ${Math.round(Number(x.pr) || 0)}`)].join('\n');
          }
          if (L.length && s('b') > 0) {
            // 23/11/2026 (dicionario 3.26, total = linhas): Brasil abre por filial (gerot_filial_mes do mes fechado, a mesma base do total) + rodape com a fonte
            if (esc.nacional && filRows && filRows.length > 1) {
              const PF = filRows.map((x) => ({ f: x.filial, l: Number(x.fat != null ? x.fat : x.d && x.d[CAMPO.fat]) || 0, m: Number(x.meta != null ? x.meta : x.d && x.d[CAMPO.meta]) || 0 })).sort((a, b) => b.l - a.l);
              cab.push('', '*Por filial:*', ...PF.map((x) => `• *${x.f}*: ${R$(x.l)} de ${R$(x.m)}${x.m > 0 ? ` (${pctTxt(x.l / x.m * 100)})` : ''}`));
            }
            cab.push('', `_GEROT · mês fechado ${ym.slice(5)}/${ym.slice(0, 4)} (foto de ${u.d.split('-').reverse().join('/')})_`);
            return cab.join('\n');
          }
        }
      }
    }
    if (/COMO FECHAMOS|COMO FECHOU O MES/.test(t) && !/\b(HOJE|DIA)\b/.test(t) && Number(hojeSP().slice(8)) <= 5) return reenvia('resultado do mes passado');
    // "qual supervisor esta pior em positivacao/devolucao": o criterio e o da pergunta, nunca % de faturamento
    if (/SUPERVIS/.test(t) && /PIOR|MAIS ATRAS/.test(t) && /POSITIVA|DEVOLU/.test(t)) {
      const Es = await carregaEscopo(B, esc), dev = /DEVOLU/.test(t);
      const S = [...agrupa(Es.vend, (v) => supChave(v, Es.nacional))].filter(([k]) => supReal(k) && !/^VAGO/.test(k)).filter(([, x]) => dev || x.metaPos > 0)
        .sort((a, b) => dev ? b[1].dev - a[1].dev : a[1].pos / a[1].metaPos - b[1].pos / b[1].metaPos).slice(0, 10);
      // 23/11/2026 (dicionario 3.9, conflito 7): positivacao de cada equipe = clientes distintos (regra 4), ranking pela % da meta do supervisor no GEROT quando houver
      if (!dev && !Es.nacional && S.length && B.env && B.env.DB) { try { const { positivacaoPorGrupos } = await import('../fatos/index.js'); const G0 = [...agrupa(Es.vend, (v) => supChave(v, false))].filter(([k]) => supReal(k) && !/^VAGO/.test(k)); const PG = await positivacaoPorGrupos(B.env.DB, Es.filiais[0], new Map(G0.map(([k, y]) => [k, y.V.map((v) => v.rca)]))); if (PG) { const S2 = G0.map(([k, y]) => [k, { ...y, pos: (PG.get(k) || {}).pos || 0 }]).sort((x, y) => x[1].pos - y[1].pos).slice(0, 10); return [`🔻 *Supervisores — menor positivação · ${Es.nome}* _(clientes distintos com faturado no mês, GEROT)_`, ...S2.map(([k, x], i) => `${i + 1}. ${supNome(k)} — ${N(x.pos)} clientes`)].join(String.fromCharCode(10)); } } catch (e) { /* segue */ } }
      if (S.length) return [`🔻 *Supervisores — ${dev ? 'maior devolução no mês' : 'menor positivação'} · ${Es.nome}*`, ...S.map(([k, x], i) => `${i + 1}. ${supNome(k)} — ${dev ? R$(x.dev) : `${x.pos} de ${Math.round(x.metaPos)} (${pctTxt(x.pos / x.metaPos * 100)})`}`)].join('\n');
    }
    // MARCA OU INDUSTRIA CITADA: "venda de bally por supervisor", "resumo de grassi", "quanto falta de panasonic". Antes caia no total geral, como se a marca nao tivesse sido pedida (auditoria 01/11/2026)
    {
      const mq = t.match(/\b(?:VENDAS?|RESUMO|FALTA|FATURAMENTO|FATURADO)\b.*?\bDE ([A-Z0-9]{4,})\b/), termo = mq && mq[1];
      if (termo && !FILIAIS.includes(termo) && !/^(HOJE|ONTEM|META|METAS|VENDAS?|CLIENTES?|VENDEDOR(ES)?|SUPERVISOR(ES)?|POSITIVACAO|DEVOLUCAO|PEDIDOS?|ROTA|JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO|SEMANA|CADA|TODAS?|TODOS?|FILIAIS?|EQUIPE|VALOR|FINANCEIRO)$/.test(termo)) {
        const Em = await carregaEscopo(B, esc), { vendasEscopo, achaIndustria, achaProdutos } = await import('./respostas/vendas.js'), Vm = await vendasEscopo(B, Em).catch(() => null);
        if (Vm && /\bFALTA\b/.test(t)) { const rm = await respMetasIndustria(B, Em, t, null); if (rm && !/Nenhuma meta/.test(rm)) return rm; }
        if (Vm && achaIndustria(termo, Vm)) { const r = await respIndustria(B, Em, t, null); if (r) return r; }
        if (Vm && achaProdutos(termo, Vm, Em)) { const r = await respProduto(B, Em, t, null); if (r) return r; }
        if (Vm) return `🔎 Não achei *${titulo(termo)}* nas vendas de ${Em.nome} neste mês. O mês acabou de começar, ou o nome no catálogo é outro. Tente pelo código do produto.`;
      }
    }
    // produto ou marca em VARIAS filiais: uma resposta por filial, nunca so a primeira (Rudinei, 31/10/2026)
    const fsCit = [...new Set([...t.matchAll(new RegExp(FRX.source, 'g'))].map((m) => m[1]))], prod = (t.match(/\b(?:VENDA|VENDEU|VENDAS)\b.*?\bDE ([A-Z0-9]{3,})\b/) || [])[1];
    if (fsCit.length > 1 && prod && !FILIAIS.includes(prod)) { const R = []; for (const f of fsCit) R.push(await reenvia(`quem compra ${prod} ${f}`)); return R.join('\n\n'); }
  }
  if (/DIVERGENC/.test(t) && (c.papel === 'diretoria' || c.papel === 'ceo')) return respDivergencias(B);
  if (/BOLA CHEIA/.test(t)) return respBola(B, esc);
  if (/SEMANA/.test(t) && /COMPROMISSO|\bRETS?\b|SUPERVISOR/.test(t)) return respSemana(B, await carregaEscopo(B, esc));
  if (/ATESTADO|DEMITID|DESLIGAD|FERIAS|AFASTAD|LICENCA|DESCONSIDER|SAIU DA EMPRESA|PEDIU DEMISSAO/.test(t) && c.papel !== 'vendedor') return respInfoEquipe(B.env, c, texto);
  if (/DOBRADINHA|DUAS QUINZENAS/.test(t)) return respDobradinha(B, await carregaEscopo(B, esc));
  if (/HISTORICO DIARIO/.test(t)) return SEM_HISTORICO;
  if (/HORARIOS? DAS? ATUALIZA|QUANDO (VOCE|VC) ATUALIZA|DE QUANTO EM QUANTO/.test(t)) return '⏱️ *Atualizações:* o dia (pedidos, visitas, check-in e justificativas) vem do *Clube da Venda*, lido a cada 30 min (de madrugada, de hora em hora); o mês (faturado, carteira, metas, positivação, pedidos) vem do *GEROT*, carregado a cada ~2 h (07h15 às 19h15).';
  const ehMP = /MARCAS? PROPRIAS?|NOSSAS MARCAS|ZIPOCA|CALIRA|MITBIT|BELLARONE|SKIVE/.test(t);
  // RELATORIO AUTOMATICO so para diretoria/gerente pedindo O RELATORIO (27/10/2026: supervisor com "relatorio de positivacao por industria do Fabio" e
  // "como foi a venda do vendedor 60 ontem" recebia "os relatorios automaticos sao da gerencia"). "Ontem" com equipe/vendedor = pedidos de ontem (abaixo).
  const pedeRelatorio = /RELATORIO (DAS|DE HOJE|DO DIA|DA MANHA|DA TARDE|DE ONTEM|AUTOMATIC)|BOLETIM|DISPARO|MENSAGEM DAS|COMO FECHOU/.test(t) && !/VENDEDOR|EQUIPE|INDUSTRIA|POSITIVA|CLIENTE|CHE?C?K.?IN|CHE?C?K.?OUT|PRODUTO|COMPR/.test(t);
  if ((pedeRelatorio && (c.papel === 'diretoria' || c.papel === 'ceo' || c.papel === 'gerente')) || (ehMP && /RELATORIO|10[:H ]?00|\b10H\b/.test(t))) return respRelatorio(B, c, t);
  if (/GESTAO DE CAMPO|SUPERVISORES EM CAMPO|EM ROTA \(RET\)|RANKING DE ATIVIDADE/.test(t) || (/COMPROMISSO|\bRET\b/.test(t) && /POR FILIAL|RANKING|PERCENT|%/.test(t))) return respGestaoCampo(B, await carregaEscopo(B, esc));
  // LISTA de pedidos por status do escopo (bloqueados, liberados sem faturar, com corte): antes da Operacao, que so da o total (26/10/2026)
  // + pendentes/nao faturados (Jefferson: "pedidos pendentes do vendedor 128, de quais clientes"; Andrey COD 103: "quais sao os clientes que estao no pendente?")
  // MESES ANTERIORES (31/10/2026: "fechamento de setembro", "venda do mes anterior"): totais dos pedidos do Data Lake por vendedor, 1 linha por vendedor
  {
    const nomesMes = { JANEIRO: '01', FEVEREIRO: '02', MARCO: '03', ABRIL: '04', MAIO: '05', JUNHO: '06', JULHO: '07', AGOSTO: '08', SETEMBRO: '09', OUTUBRO: '10', NOVEMBRO: '11', DEZEMBRO: '12' };
    const mN = (t.match(/\b(JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)\b/) || [])[1], antes = /MES (ANTERIOR|PASSADO)/.test(t), hj = hojeSP();
    if ((mN || antes) && /FECHAMENTO|VENDA|VENDI|VENDEU|FATUR|RESULTADO|TOTAL/.test(t) && !/INDUSTRIA|FORNECEDOR|PRODUTO|CLIENTE/.test(t) && B.env && B.env.DB) {
      const ant = new Date(Date.parse(hj.slice(0, 7) + '-15T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 7);
      const alvoM = antes ? ant : hj.slice(0, 4) + '-' + nomesMes[mN];
      if (alvoM < hj.slice(0, 7)) {
        const Eh = await carregaEscopo(B, esc), ph = achaPessoa(Eh, t), Vh = ph && ph.tipo === 'vend' ? [ph.alvo] : Eh.vend;
        const Lh = (await Promise.all(Vh.slice(0, 150).map((v) => B.env.DB.prepare('SELECT json FROM ficha_cliente WHERE filial = ? AND id_cliente = ?').bind(String(v.filial), '_VEND_' + v.rca).first().then((r) => { const x = r && JSON.parse(r.json).hist_meses; return x && x[alvoM] ? { v, ...x[alvoM] } : null; }).catch(() => null)))).filter(Boolean).sort((a, b) => b.valor - a.valor);
        if (Lh.length) {
          const soma = (k) => Lh.reduce((a, x) => a + x[k], 0); const nm = Vh.length === 1 ? vn(Vh[0]) : Eh.nome;
          return [`📅 *${alvoM.slice(5)}/${alvoM.slice(0, 4)} — ${nm}*`, `Pedidos: *${R$(soma('valor'))}* em *${N(soma('pedidos'))}* · faturado ${R$(soma('faturado'))}`, ...(Lh.length > 1 ? ['', ...Lh.slice(0, 25).map((x) => `• ${vn(x.v)}: ${R$(x.valor)} · ${x.pedidos} ped. · ${x.clientes} cli.`)] : [`Clientes: ${N(Lh[0].clientes)}`]), '', '_Soma dos pedidos do histórico do CEVEN, não é o fechamento oficial da meta._'].join('\n');
        }
      }
    }
  }
  // CORTES E GAP POR CLIENTE (31/10/2026): vem dos pedidos do Data Lake, 1 linha por vendedor em ficha_cliente (id _VEND_<rca>). Jorge/TCV "corte do setor 363"; Rudinei/diretoria "clientes com maior gap x media dos ultimos 3 meses"
  {
    const ehCorte = /\bCORTES?\b|CORTAD/.test(t) && !/\d{7,}|DEVOL/.test(t) && !/\bHOJE\b|\bHJ\b/.test(t);
    const ehGapCli = /\bGAPS?\b|MAIOR(ES)? QUEDAS?|CAIU MAIS|CAIRAM MAIS/.test(t) && /CLIENTE|MEDIA|\d MESES/.test(t);
    if (ehCorte || ehGapCli) {
      const Ec = await carregaEscopo(B, esc); let pc = achaPessoa(Ec, t);
      if (!pc && ehGapCli) for (const a of anteriores || []) { pc = achaPessoa(Ec, sem(String(a))); if (pc) break; }
      const r = await respResumoVendedores(B, Ec, pc && pc.tipo === 'vend' ? [pc.alvo] : Ec.vend, ehGapCli ? 'gap' : 'corte', t); if (r) return r;
    }
  }
  if (/PEDIDOS? CANCELAD/.test(t) && !/[0-9]{7,}/.test(t) && B.env && B.env.DB) {
    const Ep = await carregaEscopo(B, esc), pp = achaPessoa(Ep, t);
    const alvos = pp && pp.tipo === 'vend' ? [pp.alvo] : (Ep.vend || []);
    const fils = [...new Set(alvos.map((v) => String(v.filial)).filter(Boolean))];
    const rcas = new Set(alvos.map((v) => v.filial + '|' + v.rca));
    const vnMap = new Map(alvos.map((v) => [v.filial + '|' + v.rca, vn(v)]));
    if (fils.length) {
      const { results: Pc } = await B.env.DB.prepare(`SELECT filial, rca, num, data_pedido, valor FROM pedido_status WHERE filial IN (${fils.map(() => '?').join(',')}) AND status = 'CANCELADO' AND data_pedido >= date('now', '-3 hours', '-30 days') ORDER BY data_pedido DESC, num DESC LIMIT 80`).bind(...fils).all().catch(() => ({ results: [] }));
      const meus = (Pc || []).filter((p) => rcas.has(p.filial + '|' + p.rca));
      const nmEsc = pp && pp.tipo === 'vend' ? vn(pp.alvo) : Ep.nome;
      if (!meus.length) return `❌ *Pedidos cancelados (últimos 30 dias) — ${nmEsc}*: nenhum pedido cancelado na base.`;
      const tot = meus.reduce((s, p) => s + (Number(p.valor) || 0), 0);
      return [`❌ *Pedidos cancelados (últimos 30 dias) — ${nmEsc}*`, `Total: *${meus.length} pedido(s)* · *${R$(tot)}*`, '',
      ...meus.slice(0, 25).map((p) => `• ${String(p.data_pedido).slice(8, 10)}/${String(p.data_pedido).slice(5, 7)} · nº ${p.num} · ${R$(p.valor || 0)}${alvos.length > 1 ? ' · ' + (vnMap.get(p.filial + '|' + p.rca) || p.rca) : ''}`),
      ...(meus.length > 25 ? [`_… e mais ${meus.length - 25} pedido(s)._`] : [])].join('\n');
    }
  }
  if (/\bBLOQUEIO\b|\bBLOQUEAD/.test(t) && !/PEDIDO/.test(t)) t = t + ' PEDIDOS BLOQUEADOS';   // 'quanto com bloqueio comercial?' (Marcelo/API, 10/11/2026)
  const ehPerguntaStatusPedidos = ((/PEDIDOS?/.test(t) && /BLOQUEAD|LIBERAD|CORTAD|COM CORTE|SEM FATURAR|NAO FATUR|PENDENTE/.test(t))
    || /(DETALHE|QUAIS|LISTA).{0,25}CORTE/.test(t) || /CLIENTES? (QUE ESTAO |NO |EM |COM )?PENDENTES?|QUAIS (SAO OS )?CLIENTES?.*PENDENTE|CLIENTES PENDENTES|QUEM (ESTA|TA) NO PENDENTE|QUEM (ESTA|TA) PENDENTE/i.test(t)
    || (/QUAIS (SAO )?(OS )?(PEDIDOS|CLIENTES)/.test(t) && /PENDENTE|LIBERAD|BLOQUEAD/.test(t))) && !/[0-9]{7,}/.test(t);

  if (ehPerguntaStatusPedidos) {
    const Ep = await carregaEscopo(B, esc), pp = achaPessoa(Ep, t) || (/\b(ELA|ELE|DELA|DELE)\b/.test(t) ? pessoaVendedoraAnterior(Ep, anteriores) : null);
    const tipoAlvo = /CORTE/.test(t) ? 'CORTE' : (/BLOQUEAD/.test(t) && /LIBERAD/.test(t)) ? 'BLOQUEADOS_E_LIBERADOS' : /BLOQUEAD/.test(t) ? 'BLOQUEADO' : (/PENDENTE|LIBERAD|NAO FATUR|SEM FATURAR/.test(t) && !/BLOQUEAD/.test(t)) ? 'LIBERADO' : t;
    return respPedidosStatus(B, pp && pp.tipo === 'vend' ? { ...Ep, nacional: false, nome: vn(pp.alvo), vend: [pp.alvo], ocultos: [] } : Ep, tipoAlvo);
  }
  if (/CORTE|CORTAD|BLOQUEAD|RETID|PERDAS|OPERACAO|RANKING DE VENDAS|RANKING FINAL|FECHAMENTO DO DIA/.test(t) && !/DEVOL/.test(t)) return respOperacao(B, await carregaEscopo(B, esc), t);
  // DIGITE 1 (Opção de ver bloqueados após consultar pendentes/liberados, OU Tags por supervisor, OU Mensagens por vendedor):
  const antPendente = (B.ultOut && /pendentes de faturamento|liberados|clientes com pedidos pendentes|pedidos pendentes|pedidos do dia ainda nao estao na base|quer ver tambem os pedidos bloqueados/i.test(B.ultOut))
    || (anteriores || []).some((a) => /pendentes de faturamento|liberados|clientes com pedidos pendentes|pedidos pendentes|quer ver tambem os pedidos bloqueados|clientes que estao no pendente|clientes pendentes|pedidos pendentes/i.test(String(a)));
  if (/^\W*1\W*$|^1\b|OPCAO 1|OPÇÃO 1|BLOQUEAD/i.test(t) && antPendente) {
    const Ep = await carregaEscopo(B, esc);
    return respPedidosStatus(B, Ep, 'BLOQUEADO');
  }
  const antTag = (B.ultOut && /Tag:|SEM COMPRAS|P11|P10|RECORRENCIA/i.test(B.ultOut) ? B.ultOut : null) || (anteriores || []).find((a) => /Tag:|SEM COMPRAS|P11|P10|RECORRENCIA/i.test(String(a))) || ((B._ctxAssunto || '').match(/SEM COMPRAS|P11|P10|RECORRENCIA/i) ? B._ctxAssunto : null);
  if (/^\W*1\W*$|^1\b|OPCAO 1|MANDA POR SUPERVISOR|SEPARADO POR SUPERVISOR|MANDA PRA CADA SUPERVISOR|ABERTO POR SUPERVISOR/.test(t) && antTag) {
    const Er = await carregaEscopo(B, esc);
    return respTagSeparadoPorSupervisor(B, Er, sem(antTag));
  }
  // DIGITE NÚMERO (1, 2, 3...) para abrir a equipe do supervisor do ranking/falta anterior:
  const antRankingSup = (B.ultOut && /Quem mais falta \(supervisor\)|Supervisores que mais venderam|ranking.*supervisor/i.test(B.ultOut)) ? B.ultOut : (anteriores || []).find((a) => /Quem mais falta \(supervisor\)|Supervisores que mais venderam/i.test(String(a)));
  if (/^\W*([1-9]|10)\W*$/.test(t) && antRankingSup && !antTag) {
    const num = parseInt(t.match(/\b([1-9]|10)\b/)[1], 10);
    const linhas = String(antRankingSup).split('\n').filter((l) => new RegExp(`^${num}\\.\\s+`).test(l.trim()));
    if (linhas.length) {
      const nomeSup = linhas[0].replace(new RegExp(`^${num}\\.\\s+`), '').split(':')[0].trim();
      const toksSup = sem(nomeSup).split(/\s+/).filter((w) => w.length > 2);
      const Es = await carregaEscopo(B, esc);
      const vendsSup = Es.vend.filter((v) => toksSup.every((tok) => sem(v.supervisor).includes(tok)));
      if (vendsSup.length) {
        return await respDiaEquipe(B, { ...Es, nome: 'Equipe ' + titulo(nomeSup), supervisor: vendsSup[0].supervisor, vend: vendsSup, ocultos: [] });
      }
    }
  }
  const antVend = (anteriores || []).some((a) => /VENDEDOR|EQUIPE|TIME|PANORAMA|TODOS|RESUMO/i.test(String(a)));
  const querMsgVend = /1 POR VENDEDOR|UM POR UM|UMA MENSAGEM POR VENDEDOR|SEPARADO POR VENDEDOR|MANDAR? (AS )?MENSAGENS?|MANDAR? POR VENDEDOR|MENSAGENS? (POR VENDEDOR|PRO TIME|PARA O TIME|PRA ENCAMINHAR|PARA ENCAMINHAR)/i.test(t)
    || (/^\W*1\W*$|^1\b|OPCAO 1|OPÇÃO 1/i.test(t) && !antTag && (antVend || c.papel === 'supervisor'));
  if (querMsgVend) {
    const Er = await carregaEscopo(B, esc);
    if (Er.vend.length > 1) {
      return respMensagensPorVendedor(B, Er);
    }
  }
  // REGRAS E CONCEITO DE RECORRÊNCIA (Jonathan TPH, 28/10/2026)
  if (/RECORRENCIA/.test(t) && (/O QUE (E|EH)|COMO (E|EH|O CLIENTE E) ESCOLHID|QUAL (E |EH )?(A )?REGRA|COMO FUNCIONA/.test(t))) {
    return [
      '🔄 *Regra da Meta de Recorrência (Premiação e Liga)*',
      '',
      '• *Como o cliente é escolhido:* são os clientes com a tag RECORRÊNCIA nos Clientes Foco — clientes chave que compraram com frequência nos últimos meses e têm histórico de compra recorrente.',
      '• *Meta da Premiação:* o vendedor e a equipe precisam positivar no mínimo *80%* dos clientes com a tag RECORRÊNCIA até o fechamento do mês (vale 10% da pontuação total da premiação).',
      '• *Na Liga:* cada venda faturada em cliente de recorrência conta como lance de *DEFESA* (+3 pontos para o seu time na rodada).',
      '',
      '💡 Peça *"recorrência equipe"* para ver a situação de todos os vendedores ou *"recorrência vendedor <código>"* para a lista de clientes.'
    ].join('\n');
  }
  // TODAS AS TAGS / CAMPANHAS (Vitorio, 28/10/2026: recorrencia, P10, P11, Sem compras Leao, Snickers Core, Borges, etc.)
  const ehPerguntaTag = /RECORRENCIA|RESGAT|REATIVAD|INATIVOS? (RECUPERAD|REATIVAD)|\bTAGS?\b|SEM COMPRAS? P1[01]|\bP10\b|\bP11\b|SEM COMPRAS? LEAO|CAMPANHA BORGES|CHOCO INDEP|SNICKERS CORE|SNICKERS BRANCO|CHAMP KITEKAT|\bSKITTLES\b|\bTOFFEES\b|\bTORT\b|\bBISCUIT\b|\bBLOCK\b|\bFLOW\b/.test(t);
  if (ehPerguntaTag && !/O QUE (E|EH)/.test(t) && (!/\bMETAS?\b|KPI|PREMIA/.test(t) || (/RECORRENCIA/.test(t) && !/KPI|PREMIA/.test(t)))) {   /* "meta de recorrencia" vinha sem resposta (Andrey/TPH) */
    const Er = await carregaEscopo(B, esc), pr = achaPessoa(Er, t);
    if (!/DEFESA|PONTO|LANCE|LIGA|REATIVAD|RESGAT/.test(t) || /TAG|P11|P10|LEAO|BORGES|SNICKERS|KITEKAT/.test(t)) return respRecorrenciaClientes(B, Er, pr && pr.tipo === 'vend' ? pr.alvo : null, t, c);
    return respRecorrenciaLances(B, pr && pr.tipo === 'vend' ? { ...Er, nome: vn(pr.alvo), vend: [pr.alvo] } : Er);
  }
  // PEDIDOS ENTREGUES / CANHOTO / STATUS DE ENTREGA FISICA (Vitório, 30/10/2026: acionar o app NEXUS)
  if (/(FOI|JA) ENTREGUE|STATUS (DA )?ENTREGA|PREVISAO D[AE] ENTREGA|RECEBER A MERCADORIA|COMPROVANTE (DE )?ENTREGA|CANHOTO|ENTREGOU O PEDIDO|O PEDIDO JA CHEGOU|ENTREGA DO PEDIDO/.test(t) || /PEDIDO \d+.*ENTREGUE/.test(t)) {
    return [
      '📦 *Status de Entrega e Canhoto*',
      '',
      'Para conferir se um pedido já foi entregue ao cliente ou visualizar a foto do canhoto assinado, consulte diretamente o *aplicativo NEXUS* da equipe de logística/entregas.',
      '',
      '💡 O Jota acompanha pedidos faturados, carteira e positivação no GEROT e o dia no Clube da Venda; a confirmação de rota física e canhotos de entrega ficam disponíveis em tempo real diretamente no NEXUS.'
    ].join('\n');
  }
  // PASTAS DE INDÚSTRIAS POR GERENTE / SUPERVISOR / VENDEDOR (Vitório, 30/10/2026: Cleverson MCD / Allison TPH)
  if (/MINHAS? PASTAS?|PASTA D[OE] |PASTAS D[OE] |QUAIS INDUSTRIAS (EU VENDO|DA MINHA PASTA)|O QUE (A MINHA EQUIPE|EU) VEND(E|O)|CADASTRO.*MP.*ADRIANO/.test(t)) {
    return respPastas(c, t, achaPessoa(await carregaEscopo(B, esc), t));
  }
  // SEGMENTOS / CNAE / RAMO DE ATIVIDADE DOS CLIENTES (Vitório, 30/10/2026: onde mais vende, perfil)
  if (/SEGMENT(OS?|ACAO)|CNAE|RAMO (DE ATIVIDADE|DE NEGOCIO)|QUAL SEGMENTO|MAIS VENDE POR SEGMENTO|PERFIL D[OE] (CLIENTE|CLIENTES)/.test(t)) {
    const Es = await carregaEscopo(B, esc);
    return respSegmentoCnae(B, Es, t, achaPessoa(Es, t));
  }
  // ESTRATÉGIA COMERCIAL EXECUTIVA / RECUPERAÇÃO / PLANO DE FECHAMENTO (Vitório, 30/10/2026: IA Generativa / Gemini)
  if (/500 ?(MIL|K)|ATINGIR (ESSES|OS) 500|MAIORES DE COMPRA DA CARTEIRA|QUAIS CLIENTES ELES TEM QUE BUSCAR/.test(t)) {
    const fCit = (t.match(new RegExp('\\b(' + FILIAIS.join('|') + ')\\b')) || [])[1];
    const escE = fCit ? { nome: fCit, filiais: [fCit], grupo: null, nacional: false } : esc;
    const Ef = await carregaEscopo(B, escE);
    return respEstrategiaFabio(B.env || {}, B, c, texto, Ef);
  }
  // PROSPECÇÃO DE CLIENTES NO MAPA DO CEVEN (Vitório, 30/10/2026: CEVEN Mapas / Rota de hoje)
  if (/PROSPEC(CAO|TAR)|PROSPECTS?|NOVOS CLIENTES (NO |DO )?MAPA|CLIENTES PARA PROSPEC|MAPA(S)? DO CEVEN/.test(t)) {
    const Ep = await carregaEscopo(B, esc);
    return respProspeccaoMapas(B, Ep, t, achaPessoa(Ep, t));
  }
  if (/MOTIVO|POR ?QUE/.test(t) && /DEVOLU|DEVOLVID|VOLTOU DE MERCADORIA/.test(t)) return respDevMotivos(B);
  if (/COMPROMISSO|\bRET\b|\bRETS\b|ROTA DO SUPERVISOR/.test(t)) return respCompromisso(B, await carregaEscopo(B, esc));
  if (/PENALTI|PENALIDADE|IMPEDIMENTO|CARTA|VERMELHO|AMARELO|GOL CONTRA|\bGOLS?\b|LANCES?\b|HAT ?TRICK|DEFESAS?\b|CHECK.?IN FORA|FORA DO CLIENTE|00:00|CARTO(ES|ESS)?\b/.test(t) && !/LIGA|CHAMPIONS|CLASSIFICA|PONTOS? (FOMOS|PERDID|PENALIZ)|PENALIZAD/.test(t)) return respLances(B, await carregaEscopo(B, esc), t);
  // "VER MAIS" logo depois de uma lista truncada: re-executa a pergunta anterior completa (28/10/2026)
  if (/^\W*(VER MAIS|MAIS|MOSTRA(R)? MAIS|ABRIR( A)? LISTA|ABRE( A)? LISTA|LISTA COMPLETA|QUERO VER (TODOS|MAIS|A LISTA)|VER (O )?RESTANTE|VER (OS )?OUTROS|OUTROS \d+|MAIS \d+|CONTINUA(CAO)?|PROXIMOS?)\W*$/i.test(tOrig)) {
    if ((anteriores || []).length) {
      return respostaPronta(B, c, anteriores[0] + (/^\W*MAIS\W*$/i.test(tOrig) ? ' ver mais' : ' ' + texto), anteriores.slice(1));
    }
    const Ev = await carregaEscopo(B, esc);
    const p = achaPessoa(Ev, t);
    if (p && p.tipo === 'vend') return respostaPronta(B, c, `curva negativa vendedor ${p.alvo.rca} ver mais`, []);
    if (Ev.vend && Ev.vend.length === 1) return respVendedor(B, Ev, Ev.vend[0], { tudo: true });
    if (antTag) return respTagSeparadoPorSupervisor(B, Ev, sem(antTag));
    return `📋 Para eu abrir a lista completa certinho, me diz o que você quer ver (ex: "curva negativa vendedor 125").`;
  }
  const E = await carregaEscopo(B, esc);
  const clienteOfertaContexto = async () => {
    const fontes = [t, ...(anteriores || []), ...(B.ultOut ? [B.ultOut] : [])];
    for (const fonte of fontes) {
      const raw = String(fonte || '').trim();
      if (!raw) continue;
      const candidatos = [];
      const textoCliente = raw
        .replace(/^\s*(?:CLIENTE|LOJA|MERCADO|SUPERMERCADO|POSTO)\s+/i, '')
        .replace(/^\s*(?:O QUE|QUERO|ME PASSA|ME MOSTRA|ME MOSTRE|ME DIZ)\s+/i, '')
        .replace(/\b(?:\+\s*MIX|MAIS\s*MIX|O QUE (?:EU )?(?:POSSO |DEVO )?OFERECER|OFERECER)\b.*$/i, '')
        .replace(/\b(?:CLIENTE|LOJA|MERCADO|SUPERMERCADO|POSTO)\b\s*/gi, ' ')
        .replace(/\s+#?\d{3,7}\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (textoCliente && textoCliente.length >= 4 && !/^\b(?:COMO|QUEM|QUAL|ONDE|PARA|POR|PORQUE|SE|E|ENQUANTO|ROTA|HOJE|VISITA|META|VENDEDOR|SUPERVISOR|CLIENTES?)\b/i.test(textoCliente)) {
        candidatos.push(textoCliente);
      }
      const rawBase = raw.replace(/[.!?]+$/g, '').trim();
      if (rawBase && rawBase.length >= 4 && !/^\b(?:COMO|QUEM|QUAL|ONDE|PARA|POR|PORQUE|SE|E|ENQUANTO|ROTA|HOJE|VISITA|META|VENDEDOR|SUPERVISOR|CLIENTES?|MIX|MAIS MIX|OFERECER|O QUE)\b/i.test(rawBase)) {
        candidatos.push(rawBase);
      }
      for (const candidato of [...new Set(candidatos)]) {
        const r = await respOferecer(B, E, `OFERECER ${candidato}`);
        if (r && !/^Para qual cliente\?/i.test(r)) return r;
      }
      const achado = clienteNaCarteira(E, fonte);
      if (achado) return respFichaCliente(B, E, `OFERECER ${String(achado.c.cnpj || achado.c.id_cliente || '').replace(/\D/g, '')}`, achado);
    }
    return null;
  };
  if (/^\W*(\+ ?MIX|MAIS ?MIX|O QUE (EU )?(POSSO |DEVO )?OFERECER)\W*$/.test(t)) {
    const r = await clienteOfertaContexto();
    if (r) return r;
    return 'Para qual cliente? Mande assim: *o que oferecer para* e o nome ou o código do cliente.';
  }
  // "+MIX" logo depois de "rota de hoje": o que oferecer aos clientes da rota que ainda nao compraram no mes (Vitorio, 27/10/2026: 'ele pergunta apenas mais mix e vc ja entende')
  // "+ mix" chega como "MIX" depois da normalizacao (27/10/2026: foi para o Brasil todo); "dos 3", "desses clientes" tambem
  // "+mix" + vendedor da conversa (o estado completa o texto com "vendedor 352 TCV"): mix da rota de hoje dele
  if (/^\W*(\+ ?)?(MIX|MAIS ?MIX)\b/.test(t) && !/METAS?\b|PREMIA|INDUSTRIA|EQUIPE|FILIAL|BRASIL/.test(t)) { const Ea = await carregaEscopo(B, esc), pa = achaPessoa(Ea, t); if (pa && pa.tipo === 'vend') return respMixRotaHoje(B, pa.alvo); }
  if (/^\W*(\+ ?)?(MIX|MAIS ?MIX)\W*(DELES|DESSES|DESTES|PARA ELES|DESSES CLIENTES|DOS \d+|DELA|DELE)?(?:\s+(TBL|TCV|TCA|MCD|TCG|API|TBE|TPA|TSJ|ABC|TPH))?\W*$|^(E )?O MIX (DELES|DESSES|DOS \d+)/.test(t) && (anteriores || []).length) { const ant = sem(String(anteriores[0] || '')); if (/ROTA|CLIENTES?|HOJE|VISITA|VENDEDOR|COMO ESTA/.test(ant)) {   /* 27/10/2026: "clientes giovana tlb hoje" -> "+mix" ia para o Brasil (so aceitava "rota") */ const Ea = await carregaEscopo(B, esc); const pa = achaPessoa(Ea, ant) || pessoaVendedoraAnterior(Ea, anteriores) || (Ea.rca && Ea.vend[0] ? { tipo: 'vend', alvo: Ea.vend[0] } : null); if (pa && pa.tipo === 'vend') return respMixRotaHoje(B, pa.alvo); } }
  // META DE MIX / FASEAMENTO / TICKET = KPIs da Premiacao, do vendedor citado ou da equipe (31/10/2026: "qual a meta de faseamento?" ficava sem resposta; "meta do mix da minha equipe" caia no ticket do dia)
  if (/\bMETAS?\b/.test(t) && /\bMIX\b|FASEAMENTO|FASIAMENTO|FASAMENTO|TICKET/.test(t) && !/\+ ?MIX|MAIS ?MIX/.test(t)) {
    const Ek = await carregaEscopo(B, esc); const rk = await respKpisPremiacao(B, Ek, t, achaPessoa(Ek, t)); if (rk) return rk;
  }
  if (/\+ ?MIX|MAIS ?MIX|\bMIX\b/.test(t) && !/COMPROU|COMPRARAM|PRECO/.test(t) && !(/\bMETAS?\b|KPI|PREMIA/.test(t) && !/\+ ?MIX|MAIS ?MIX/.test(t))) {
    // 26/10/2026 (Cristiano, equipe AS: 'foco em mix' -> '0 de 0 clientes'): o +MIX (lista de recomendacao) cobre o varejo; sem dado de uso no escopo, mostra o
    // MIX DA PREMIACAO por vendedor (itens por cliente, todos os canais), nunca uma resposta vazia
    const Em = await carregaEscopo(B, esc), rm = await respMix(B, Em, t);
    if (rm && !/de \*0\* clientes com lista/.test(String(rm))) return rm;
    return respKpisPremiacao(B, Em, 'META MIX', null);
  }
  // FIGURINHAS DO JOTA (Vitorio, 28/10/2026: "ontem eu pedi para ele me mandar todas as figurinhas disponiveis... ele nao me mandou")
  if (/OLHA|TANTO DE FIGURINHA|MONTE DE FIGURINHA|NOVAS FIGURINHAS|FIGURINHA NOVA/.test(t) && /FIGURINHA|STICKER/.test(t)) {
    return '🤩 *Que show essas figurinhas!* Já guardei a referência aqui com o time que me treina. Em breve teremos novidades com mais figurinhas em campo! ⚽🚀';
  }
  const ehPedidoTodasFigurinhas = /QUERO TODAS|MANDA TODAS|MANDA AS TODAS|ENVIA TODAS|TODAS AS FIGURINHAS|ME MANDA TODAS/.test(t) || (/TODAS\b/.test(t) && (anteriores || []).some((a) => /FIGURINHA|STICKER/.test(sem(String(a)))));
  if (ehPedidoTodasFigurinhas) {
    return '⚽ *Mandando o pacote oficial com todas as 26 figurinhas exclusivas do Jota!* 🔥\n_Salve nos seus favoritos para usar com o time no WhatsApp!_';
  }
  if (/FIGURINHA|STICKER|QUAIS FIGURINHAS|ME MANDA AS FIGURINHAS|MANDA UMA FIGURINHA/.test(t)) {
    return [
      '⚽ *Figurinhas Oficiais do Jota!*',
      'Eu tenho 26 figurinhas exclusivas para animar o nosso dia de jogo! Olha os temas:',
      '',
      '• ⚽ *Entrada e boas-vindas:* "Oi, eu sou o Jota", "Bom dia time", "Bola rolando"',
      '• 🏆 *Conquistas:* "Golaço!", "Meta batida!", "DNA Triunfante"',
      '• 💪 *Motivação e campo:* "Conta comigo", "Bora positivar!", "Bora destravar", "Zerado não!"',
      '• 🚀 *Aceleração e jogo:* "Acelera Triunfante", "Bora pra cima!", "Bora vender", "Chutando pro gol"',
      '• 🚶 *Rota, clientes e novos cadastros:* "Próximo cliente", "Bora cadastrar!", "Olha o +MIX", "Tô de olho"',
      '• 🛑 *Arbitragem:* "Cartão Amarelo", "Cartão Vermelho"',
      '• 🏁 *Fechamento:* "Fechou o dia!", "Valeu time!"',
      '',
      '_Estou te enviando o pacote de figurinhas agora mesmo pra você salvar nos seus favoritos!_'
    ].join('\n');
  }
  { const sd = respSemDado(t); if (sd) return sd; }
  const ppCheck = achaPessoa(E, t);
  if (ppCheck && ppCheck.outroSupervisor && c.papel === 'supervisor') {
    const nome = nome2(c.nome);
    const equipe = c.supervisor ? `Equipe ${nome2(c.supervisor)}` : 'sua equipe';
    const supDono = ppCheck.alvo.supervisor ? `à equipe de ${nome2(ppCheck.alvo.supervisor)}${ppCheck.alvo.supCod ? ' (sup. ' + ppCheck.alvo.supCod + ')' : ''}` : (ppCheck.alvo.supCod ? `ao supervisor ${ppCheck.alvo.supCod}` : 'a outro supervisor');
    return [
      `Olá, ${nome}! 👋`,
      '',
      `O vendedor *${ppCheck.alvo.rca} - ${ppCheck.alvo.nome}* pertence ${supDono} e não faz parte da sua equipe (*${equipe}*). Como supervisor, seu acesso no Jota é focado nos vendedores do seu time. _Você vê só a sua equipe na filial ${c.filial || ''}; outras filiais são com a diretoria._`,
      '',
      `Posso te mostrar qualquer vendedor da sua equipe! Peça *"vendedores"* para ver a sua lista completa ou o nome/código de alguém do seu time.`
    ].join('\n');
  }
  // PEDIDOS QUE O JOTA NAO EXECUTA (26/10/2026): "247 nao trabalha mais", "retirar a Claudete dos controles" (a IA respondia "vou considerar que nao esta mais na
  // equipe" e nada acontecia) e "mande 3 vezes ao dia o acompanhamento". O JOTA registra para a diretoria e diz a verdade: quem muda e a Gestao de Equipe / a diretoria.
  // AUDITORIA 26/10/2026 (Priscila, Leandro, Vitorio): "digitados/citados do mes" = pedidos do mes dia a dia; faturamento do mes / faturamento e positivacao /
  // faturamento atualizado = resumo completo; "como esta a rota hoje" = hoje so varejo de rota.
  if (/DIGITAD|CITAD/.test(t) && /\bMES\b|OUTUBRO|NOVEMBRO|DEZEMBRO/.test(t) && !pedePeriodo(t)) return respPeriodoDias(B, E, t, { de: 1, ate: null });
  // Vitorio, 31/10/2026: "sell-out = venda... ele quer saber o que ele vendeu"; comissao/holerite: ainda em organizacao, aponta para a Liga
  if (/\bSELL.?OUT\b/.test(t) && !achaPessoa(E, t)) return respResumo(B, E);
  t = t.replace(/\bSELL.?OUT\b/g, 'VENDAS');
  if (/COMISS|HOLERITE/.test(t)) return rvComMetas(B, c);   // 29/11/2026 Vitorio: 'grana e complicado... coloca as metas como estao e recomenda olhar no CEVEN'   // 28/11/2026: Premiacao (RV) do CEVEN
  // POSITIVACAO/VENDA DE HOJE (Diego/TBE, 31/10/2026: "positivacao e venda TBE hoje" respondeu o mes): "hoje" manda; o mes vai numa linha so
  if (/POSITIV/.test(t) && /\b(HOJE|HJ)\b/.test(t) && !/\bMES\b|QUEM|QUAIS|FALTA|ROTA|SEM COMPRA/.test(t) && !achaPessoa(E, t)) {
    let posHoje = 0, tem = false;
    // 01/12/2026 (Servat: 'positivacao hoje' = 'sem dado agora'): a leitura antiga do CEVEN por vendedor esta desligada; hoje = clientes distintos com pedido no Clube da Venda
    try {
      const Fh = E.filiais, rc = E.nacional ? null : [...new Set(E.vend.map((v) => String(v.rca)))];
      // CEVEN primeiro (Vitorio, 01/12: 'mudar tudo para o CEVEN se estiver funcionando'): pedidos da Partner API (lidos a cada 5 min); Clube so se o CEVEN nao tiver o dia
      const fl = ' AND filial IN (' + Fh.map(() => '?').join(',') + ')';
      const r = await B.env.DB.prepare('SELECT COUNT(DISTINCT filial || \'|\' || codigo_cliente) n FROM ceven_api_pedidos WHERE dia = ? AND status <> \'CANCELADO\'' + fl + (rc && rc.length ? ' AND CAST(vendedor_id AS TEXT) IN (' + rc.map(() => '?').join(',') + ')' : '')).bind(hojeSP(), ...Fh, ...(rc || [])).first();
      if (r && Number(r.n) > 0) { posHoje = Number(r.n); tem = true; B._fontePosHoje = 'CEVEN'; }
      else { const r2 = await B.env.DB.prepare('SELECT COUNT(DISTINCT filial || \'|\' || cliente) n FROM cv_pedido WHERE dia = ?' + fl + (rc && rc.length ? ' AND rca IN (' + rc.map(() => '?').join(',') + ')' : '')).bind(hojeSP(), ...Fh, ...(rc || [])).first(); if (r2) { posHoje = Number(r2.n) || 0; tem = true; B._fontePosHoje = 'Clube da Venda'; } }
    } catch (e) { tem = false; }
    const mes = E.vend.concat(E.ocultos || []).reduce((a, v) => ({ p: a.p + (v.pos || 0), m: a.m + (v.metaPos || 0) }), { p: 0, m: 0 });
    return [`👥 *Positivação hoje — ${E.nome}:* ${tem ? `*${N(posHoje)}* clientes com pedido hoje _(${B._fontePosHoje || 'CEVEN'})_` : 'sem dado agora'}`, `_No mês: ${N(mes.p)} de ${N(Math.round(mes.m))}._`, '', await respHoje(B, E, 'HOJE')].join('\n');
  }
  // "MEUS ULTIMOS PEDIDOS" do vendedor: pedido_status (indice por filial) so com o codigo dele
  if (E.rca && E.vend[0] && /\bMEUS?\b.{0,20}PEDIDOS?|^(ULTIMOS? )?PEDIDOS\W*$/.test(t) && !/PENDENT|BLOQUEAD|LIBERAD|HOJE|CORT/.test(t) && B.env && B.env.DB) {
    try {
      const { results: mp } = await B.env.DB.prepare('SELECT num, data_pedido, status, valor FROM pedido_status WHERE filial = ? AND rca = ? ORDER BY data_pedido DESC LIMIT 10').bind(String(E.vend[0].filial), String(E.rca)).all();
      if (mp && mp.length) return ['📦 *Seus últimos pedidos*', ...mp.map((p) => `• ${String(p.data_pedido).slice(8, 10)}/${String(p.data_pedido).slice(5, 7)} · nº ${p.num} · ${p.valor != null ? R$(p.valor) : 'sem valor'} · ${titulo(String(p.status || ''))}`)].join('\n');
    } catch (e) { /* segue */ }
  }
  // CLIENTE CITADO OU DA CONVERSA: nome/codigo na carteira de quem pergunta; "o que comprou", "o que oferecer", "ultimos pedidos" seguem com ele. "Meus pedidos" e do proprio vendedor.
  if (!/\bMEUS?\b|\bMINHAS?\b/.test(t)) {
    let fichaCli = clienteNaCarteira(E, t);
    if (!fichaCli && (FICHA_ITENS.test(t) || FICHA_OFERTA.test(t) || FICHA_PEDIDOS.test(t) || /\bHISTORIC\w*\b/.test(t))) {
      for (const a of anteriores || []) { fichaCli = clienteNaCarteira(E, a); if (fichaCli) break; }
      if (!fichaCli && B._ctxUltCli && B._ctxUltCli.id) {
        fichaCli = clienteNaCarteira(E, 'CLIENTE #' + B._ctxUltCli.id);
        if (!fichaCli && E.vend && E.vend.length) {
          const vCli = E.vend.find((x) => String(x.filial) === String(B._ctxUltCli.filial)) || E.vend[0];
          fichaCli = { v: vCli, c: { id_cliente: B._ctxUltCli.id, nome_cliente: B._ctxUltCli.nome || ('Cliente #' + B._ctxUltCli.id), cnpj: B._ctxUltCli.cnpj || '' } };
        }
      }
    }
    if (!fichaCli && /\bCLIENTE\s*#(\d{3,7})\b/.test(t) && B.env && B.env.DB) {
      const idDir = (t.match(/\bCLIENTE\s*#(\d{3,7})\b/) || [])[1];
      const fil = (E.filiais && E.filiais[0]) || '';
      try {
        const rf = await B.env.DB.prepare('SELECT filial, json FROM ficha_cliente WHERE id_cliente = ? AND (? = "" OR filial = ?) LIMIT 1').bind(String(idDir), fil, fil).first();
        if (rf) {
          let j = {}; try { j = JSON.parse(rf.json || '{}'); } catch { }
          const vCli = (E.vend || []).find((x) => x.filial === rf.filial) || (E.vend && E.vend[0]) || { filial: rf.filial, rca: '', nome: E.nome };
          fichaCli = { v: vCli, c: { id_cliente: String(idDir), nome_cliente: j.nome || ('Cliente #' + idDir), cnpj: j.cnpj || '' } };
        }
      } catch { }
    }
    if (fichaCli) return respFichaCliente(B, E, t, fichaCli);
  }
  // PRIMEIRA PESSOA = ELE MESMO (Gabriel/TCV, 31/10/2026: "como estou no mes" depois de falar do setor 342 abriu a Marines; "geral do mes" tambem): nunca herda vendedor
  if (!/\d/.test(t) && !E.rca && /^(BOM DIA |BOA TARDE |BOA NOITE )?(JOTA )?(COMO )?(EU )?(ESTOU|ESTAMOS|TO)\b(?! (COM|VENDO))|\bGERAL DO MES\b|RESULTADO DA MINHA EQUIPE NO MES|MINHA EQUIPE (NO |DO )?(MES|GERAL)|EQUIPE GERAL/.test(t)) return respResumo(B, E);
  if (/FATURAMENTO|FATURADO/.test(t) && (/POSITIVA/.test(t) || /\bMES\b|OUTUBRO|COMO (EU )?(ESTOU|TO|ESTAMOS)|ATUALIZAD/.test(t)) && !/PREMIA|KPI|INDUSTRIA|SEMANA|PASSADO|ANTERIOR/.test(t) && !pedePeriodo(t)) return respResumo(B, E);
  // PERGUNTA DIRETA SOBRE FILIAL OU BRASIL HOJE (Vitório, 29/10/2026: "venda brasil atualizada agora", "Venda Brasil Hoje", "TBe hoje"):
  // Se perguntar por filial específica ou Brasil de forma direta, responde o resumo do dia daquele escopo
  const mFilialOuBrasil = t.match(/^\W*(?:VENDAS?|DIGITAD[OA]|PEDIDOS?)?\s*(?:DO |NO |EM |NA )?(ABC|API|MCD|TBE|TBL|TCA|TCG|TCV|TPA|TPH|TSJ|BRASIL|NACIONAL)\s*(?:VENDAS?|DIGITAD[OA]|PEDIDOS?)?\s*(?:HOJE|HJ|DO DIA|AGORA|ATUALIZAD[OA]|DE AGORA)?\s*(?:HOJE|HJ|AGORA|ATUALIZAD[OA])?\W*$/i) ||
    t.match(/^\W*(?:COMO (?:ESTA|TA|FOI|VAI)|STATUS|RESUMO|SITUACAO)\s+(?:A\s+|DA\s+|NA\s+|NO\s+|O\s+)?(ABC|API|MCD|TBE|TBL|TCA|TCG|TCV|TPA|TPH|TSJ|BRASIL|NACIONAL)\s*(?:HOJE|HJ|DO DIA|AGORA|ATUALIZAD[OA])?\W*$/i);
  if (mFilialOuBrasil) {
    const siglaAlvo = mFilialOuBrasil[1].toUpperCase();
    if (siglaAlvo === 'BRASIL' || siglaAlvo === 'NACIONAL') {
      if (E.nacional || (c && (c.papel === 'diretoria' || c.papel === 'ceo'))) {
        const Ebr = E.nacional ? E : await carregaEscopo(B, { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true });
        const querMesGeral = /COMO (ESTA|TA)|RESUMO|PANORAMA|GERAL|SITUACAO/.test(t) && !/HOJE|HJ|AGORA|ATUALIZAD|VENDAS?|DIGITAD/.test(t);
        return querMesGeral ? respResumo(B, Ebr) : respHoje(B, Ebr, t);
      }
    } else if (E.nacional || E.filiais.includes(siglaAlvo) || (c && c.filial === siglaAlvo) || (c && (c.papel === 'diretoria' || c.papel === 'ceo'))) {
      const Efil = (E.filiais.length === 1 && E.filiais[0] === siglaAlvo) ? E : await carregaEscopo(B, { nome: siglaAlvo, filiais: [siglaAlvo], grupo: null, nacional: false });
      const querMesGeral = /COMO (ESTA|TA)|RESUMO|PANORAMA|GERAL|SITUACAO/.test(t) && !/HOJE|HJ|AGORA|ATUALIZAD|VENDAS?|DIGITAD/.test(t);
      return querMesGeral ? respResumo(B, Efil) : respHoje(B, Efil, t);
    }
  }
  // ROTA / VENDAS X ROTA / VISITAS DE HOJE (Vitório, 29/10/2026: "o que o cara quer saber quando pergunta rota...? quer saber de visitas, pedidos e etc..."):
  // Perguntas sobre rota, visitas e vendas do dia sem citar vendedor individual retornam o resumo completo do dia (respHoje).
  const ehRotaHojeGeral = (
    /\b(VENDAS?(\s*X\s*|\s*E\s*|\s+)ROTA|ROTA(\s*X\s*|\s*E\s*)VENDAS?)\b/.test(t) ||
    /^(ROTA|VISITAS?|VENDAS?)\s*(DE\s+)?(HOJE|HJ|DO DIA)\W*$/.test(t) ||
    /^(ROTA|VISITAS?)\W*$/.test(t) ||
    (/\bROTA\b/.test(t) && /HOJE|\bHJ\b|\bDIA\b/.test(t) && !/CLIENTES?|QUANTOS?|QUAIS|CURVA|MOTIVO|JUSTIF|NAO (COMPR|POSITIV)/.test(t)) ||
    (/COMO (ESTA|TA|VAI|ANDA).*(ROTA|VISITAS?)/.test(t) && !/CLIENTES?/.test(t)) ||
    (/\b(STATUS|RESUMO|SITUACAO)\s+(DA\s+)?(ROTA|VISITAS?)\b/.test(t))
  );
  if (ehRotaHojeGeral && !achaPessoa(E, t)) return respHoje(B, E, t);
  // AUDITORIA 27/10 e 04/11 (Evandro Servat: "Quais vendedores nao visitaram clientes até 10h, por filial"): sem visita na hierarquia
  if (/SEM (NENHUMA )?VISITA|NENHUMA VISITA|NAO (FEZ|FIZERAM|VISITOU|VISITARAM) (NENHUMA )?VISITA|NAO VISITARAM CLIENTES/i.test(t) && /VENDEDOR|LISTA|QUEM|QUAIS|POR FILIAL/i.test(t)) return respSemVisita(E);
  if (/CLIENTES (DOS VENDEDORES|DA FILIAL|DA EQUIPE|DA MINHA EQUIPE)/.test(t) && !/ROTA DE HOJE.{0,40}VISITOU|PAROU|COMPRAVA/.test(t)) return respRotaHojeResumo(B, E, null);
  if (/ROTA/.test(t) && /\bHOJE\b|\bHJ\b/.test(t) && /\d{1,3}\s*DIAS|VISITOU E NAO VENDEU|VISITADO E NAO VENDEU|JA VISITOU/.test(t) && !/VENDEDORA?\s+\d|VENDEDORA?\s+[A-Z]{3,}/.test(t)) return respRotaFiltro(B, E, t);
  // RESULTADO / RESUMO DA EQUIPE (Sueli API, 29/10/2026: "Resultado da equipe")
  if ((/(RESULTADO|RESUMO|FATURAMENTO|FATURADO|SITUACAO|STATUS|NUMEROS?)\s+(D[OA]\s+)?(MINHA\s+)?(EQUIPE|TIME)\b/i.test(t) ||
    /(EM RELACAO|SOBRE|SABER)\s+(A |DA )?(MINHA )?(EQUIPE|TIME)/i.test(t) ||
    /^(MINHA |A )?EQUIPE( AGORA| JA)?\W*$/i.test(t) ||
    /^(E )?(A )?(MINHA )?(EQUIPE|TIME)\W*$/i.test(t)) && !/POR VENDEDOR|CADA UM|VENDEDOR POR VENDEDOR|UM POR UM/i.test(t)) {
    return respResumo(B, E);
  }
  // EQUIPE HOJE (Alex Sandro TBE, 28/10/2026: "Oi , como está o meu time hoje?"): o que a equipe fez HOJE (rota, visitas, digitado)
  if (/(EQUIPE|TIME).*(HOJE|HJ|NO DIA DE HOJE)|(HOJE|HJ).*(EQUIPE|TIME)|COMO (ESTA|FOI|TA|VAI).*(EQUIPE|TIME)|DIA D[OA] (EQUIPE|TIME)/.test(t) && !/LIGA|CHAMPION|BRASILEIRAO|COLOCA|TABELA|PONTOS|MIX|ZERAD|POSITIVA|META|FATUR|RANKING|HISTORIC|POR VENDEDOR|ONTEM/.test(t)) return respDiaEquipe(B, E);
  // EQUIPE POR VENDEDOR / CONSOLIDADO DOS VENDEDORES / CADA UM (Vitorio, 29/10/2026: "quando o supervisor falar por vendedor ou cada um a gente manda um consolidado e dá a opção para ele digitar 1")
  const ehEquipePorVendedor = (
    /(EQUIPE|TIME).*(POR VENDEDOR|VENDEDOR POR VENDEDOR|CADA UM)|(POR VENDEDOR|VENDEDOR POR VENDEDOR|CADA UM).*(EQUIPE|TIME)/i.test(t) ||
    /^\W*(E )?(A )?(MINHA )?(EQUIPE|TIME)?\s*(POR|ABERTO POR|ABERTA POR) VENDEDOR\W*$/i.test(t) ||
    /^\W*(E\s+)?(DE\s+)?CADA\s+UM(\s+DELES|\s+DELAS|\s+DA\s+EQUIPE|\s+DO\s+TIME|\s+DOS\s+VENDEDORES)?\W*$/i.test(t) ||
    /^\W*VENDEDOR POR VENDEDOR\W*$/i.test(t) ||
    /PANORAMA (DA (MINHA )?EQUIPE|POR VENDEDOR|DOS VENDEDORES)/i.test(t) ||
    /TODOS (OS )?(MEUS )?VENDEDORES/i.test(t) ||
    /\bCADA UM\b|CADA (UM DOS )?VENDEDOR(ES)?\b/i.test(t) ||
    /CONSOLIDADO (POR VENDEDOR|DOS VENDEDORES)/i.test(t) ||
    /SITUA(C|Ç)(A|Ã)O (POR VENDEDOR|DOS VENDEDORES)/i.test(t)
  ) && !/POSITIVA|RECORRENCIA|MIX|LIGA|ZERAD|ROTA|VISITA|PREMIA|META DE |INDUSTRIA|DEVOLU|PEDIDO|HISTORIC/.test(t);
  if (ehEquipePorVendedor) return respTodosVendedores(E);
  // CLIENTES POSITIVADOS EM SETEMBRO / MÊS PASSADO (Washington API, 28/10/2026: "Clientes positivados em setembro, vendedora Ana, todos")
  if (/POSITIVAD.*(SETEMBRO|MES PASSADO|MES ANTERIOR)|(CLIENTES?|QUEM|QUAIS).*(COMPROU|COMPRARAM|POSITIVOU|POSITIVARAM).*(SETEMBRO|MES PASSADO|MES ANTERIOR)|(SETEMBRO|MES PASSADO|MES ANTERIOR).*(POSITIVAD|COMPRARAM|COMPROU)/.test(t) && !/E NAO (COMPR|POSITIV)|NAO (COMPROU|COMPRARAM|POSITIVOU|POSITIVARAM) (ESTE|NESTE|ESSE|NESSE)|AINDA NAO/.test(t)) {   /* 21/11: 'comprou mes passado e nao este' = curva negativa (abaixo) */
    const pr = achaPessoa(E, t);
    return respPositivadosMesAnterior(B, E, t, pr);
  }
  // "NAO BATE / DIVERGENTE DO CEVEN" (27/10/2026, Andrey e Leandro: a IA pedia desculpas e dizia que nao tem o CEVEN): de onde vem cada numero + registra para auditoria
  if (/DIVERGENTE|DIFERENTE(S)? D[OA] (CEVEN|ANALISTA|ACOMPANHAMENTO)|NAO BATE|NAO ESTA BATENDO|NUMEROS? ERRAD|ESTA ERRAD/.test(t)) {
    try { await B.registraPedido('divergencia', texto, c.nome, c); } catch (e) { }
    const x = await totaisOficiais(B, E);
    return [`🔎 *Anotei a divergência para conferir hoje, ${titulo(String(c.nome || '').split(' ')[0])}.* De onde vêm os meus números (${E.nome}):`,
    `• *Faturado e pendente:* GEROT (carga a cada ~2 h): ${R$(x.fat)} + ${R$(x.pend)}`,
    `• *Meta:* a cadastrada no GEROT para cada vendedor (a mesma do supervisor e do gerente): ${R$(x.meta)}`,
    `• *Positivação:* clientes com faturamento no mês, do GEROT: ${N(x.pos)} de ${N(x.metaPos)}`,
      '', 'Me diga *qual número* e *qual valor* você vê (ou mande o print) que eu comparo vendedor a vendedor.'].join('\n');
  }
  // EQUIPE (Vitorio, 27/10/2026): "como esta o dia da minha equipe" = 1 mensagem, 1 linha por vendedor (rota) + sugestao do que pedir; "panorama da minha equipe" =
  // 1 linha por vendedor com o mes; "um por um" = uma mensagem por vendedor (o bot separa no ⟪⟫)
  if (/UM POR UM|UMA MENSAGEM POR VENDEDOR|SEPARADO POR VENDEDOR/.test(t) && E.vend.length > 1) {
    return respMensagensPorVendedor(B, E);
  }
  if (/(DIA D[OA]|COMO (ESTA|FOI|TA|VAI) (O DIA|A ROTA) D[OA]|ROTA D[OA]|COMO (ESTA|TA) [OA]|PANORAMA D[OA]) (MINHA |MEU )?(EQUIPE|TIME)( HOJE| NO DIA DE HOJE)?|(MINHA EQUIPE|MEU TIME) (HOJE|NO DIA DE HOJE)|COMO ESTA MEU TIME/.test(t) && !/LIGA|CHAMPION|BRASILEIRAO|COLOCA|TABELA|PONTOS|MIX|ZERAD|POSITIVA|META|FATUR|ONTEM/.test(t)) return respDiaEquipe(B, E);
  if (/PANORAMA DA (MINHA )?EQUIPE|TODOS (OS )?(MEUS )?VENDEDORES|\bCADA UM\b|CADA (UM DOS )?VENDEDOR(ES)?\b|VENDEDOR POR VENDEDOR/.test(t) && !/POSITIVA|RECORRENCIA|MIX|LIGA|ZERAD|ROTA|VISITA|PREMIA|META DE |INDUSTRIA|DEVOLU|PEDIDO/.test(t)) return respTodosVendedores(E);
  // ONTEM (27/10/2026: Allison "como foi a venda do vendedor 60 ontem?", Cristiano "desempenho da equipe ontem"): pedidos de ontem do escopo ou do vendedor citado
  if (/\bONTEM\b/.test(t) && !/LIGA|CHAMPIONS|BRASILEIRAO|DEVOLU|COMO FECHOU|RELATORIO DE ONTEM|^(OS )?CLIENTES?\b|\bCLIENTES (D[AOE]|DA VENDEDORA|DO VENDEDOR)\b/.test(t)) {   /* "clientes X ontem" = lista de clientes (abaixo) */ const po = achaPessoa(E, t); const Eo = po && po.tipo === 'vend' ? { ...E, nome: vn(po.alvo), vend: [po.alvo], rca: po.alvo.rca, filiais: [po.alvo.filial] } : E; return respPeriodoDias(B, Eo, t, { de: 1, ate: 1, ontem: true }); }
  // "minha meta (de faturamento)?" (Priscila, 26/10/2026, caiu na IA com numero da filial): meta, faturado, pendente e falta DO ESCOPO, sempre resposta pronta
  if (/\bMETAS?\b/.test(t) && !/TENDENCIA|PROJE|PREVISAO|ESTIMATIVA|PREMIA|KPI|\bMIX\b|TICKET|FASEAMENTO|RECORRENCIA|INDUSTRIA|FORNECEDOR|BATER(AM)?\b|BATEU|BATIDA|QUEM|QUAIS|POSITIVA/.test(t) && !pessoa0(E, t)) { const ri = await respMetasIndustria(B, E, t, achaPessoa(E, t)); if (ri) return ri; return respFalta(B, E); }   /* industria citada (Condor, Colgate) = meta da industria (27/10/2026, Jorge/Anderson) */
  if (/CHE?C?K.?IN|CHE?C?K.?OUT/.test(t) && !/FORA DO CLIENTE|CHE?C?K.?IN FORA/.test(t)) { const pc = achaPessoa(E, t); return pc && pc.tipo === 'vend' ? respClientesDia(pc.alvo, t) : respCheckinEquipe(E); }
  if (/NAO TRABALHA MAIS|SAIU DA EMPRESA|FOI DESLIGAD|DESLIGAD[OA]|FOI DEMITID|PEDIU (AS )?CONTAS?|PEDIU DEMISSAO|RETIRAR .{0,40}(EQUIPE|CONTROLE|LISTA|RELATORIO)|TIRAR .{0,40}(DA EQUIPE|DOS CONTROLES|DA LISTA)|NAO E MAIS (DA|DO) (EQUIPE|TIME)/.test(t)) {
    const p = achaPessoa(E, t) || null; const quem = p && p.tipo === 'vend' ? `${nome2(p.alvo.nome)} (${p.alvo.rca} · ${p.alvo.filial})` : 'o vendedor citado';
    await B.registraPedido('equipe', t, quem, c);
    return `📝 Anotado: *${quem}* não está mais na equipe. Mandei para a *Gestão de Equipe*; quem tira dos controles é a diretoria, e até ela confirmar ele continua aparecendo nos números (eu não mexo na equipe sozinho).`;
  }
  if (/(MANDE|MANDA|ENVIE|ENVIA|QUERO RECEBER|PRECISO (QUE|RECEBER)).{0,60}(VEZES? (AO|POR) DIA|TODO DIA|TODOS OS DIAS|DIARIAMENTE|DE HORA EM HORA|AS \d{1,2}H?)/.test(t)) {
    await B.registraPedido('envio', t, null, c);
    return `📝 Anotado o seu pedido de envio automático. Isso precisa ser ligado pela diretoria; já mandei o pedido. Enquanto isso, é só me perguntar a qualquer hora ("como está minha equipe?", "hoje", "zerados").`;
  }
  // DEVOLUCAO TEM RESPOSTA PROPRIA (26/10/2026: "como esta a devolucao hoje?" caia na operacao do dia e listava o DIGITADO; "o Brasil estava com 3 milhoes de devolucao"
  // virava comparacao de produto). Hoje = devolucao entrada hoje; sem "hoje" = mes. Motivos: a lista de motivos.
  if (/\b(MATINAL|RESUMO MATINAL|PAINEL MATINAL|MINHA MATINAL)\b|\b(CARD|CARDS) (DA EQUIPE|DO TIME|DA FILIAL|DO SUPERVISOR|DA SUPERVISORA|DE VENDAS|DO BRASIL|MATINAL|INDUSTRIA\w*)|\b(MEU|MANDA|ENVIA|GERA|VER|MOSTRA) (O )?CARD\b|^\W*CARD\W*$/.test(t)) {
    const p = !E.supervisor && !E.rca ? achaPessoa(E, t) : null;
    const sNome = p && p.tipo === 'sup' ? (p.alvo && p.alvo.nome ? p.alvo.nome : String(p.alvo || '')) : '';
    const Em = sNome ? { ...E, supervisor: sNome, nome: `${titulo(sNome)} (${E.nome})` } : (p && p.tipo === 'vend' ? { ...E, rca: p.alvo.rca, nome: vn(p.alvo) } : E);
    const r = await respMatinal(B, Em);
    if (r) return r;
  }
  if (/DEVOL/.test(t)) {
    if (/MOTIVO|POR QUE|PORQUE/.test(t) && !/DEVOLU\w*\s+(DE\s+)?(HOJE|HJ)\b/.test(t)) {
      const m = await respDevMotivos(B); if (m) {
        const tot = E.vend.concat(E.ocultos || []).reduce((s, v) => s + (v.dev || 0), 0); return m + `
_Devolução do mês no GEROT (${E.nome}): *${R$(tot)}*. Os motivos acima cobrem só as notas cujo motivo já foi lido; o resto ainda não tem motivo na base._`;
      }
    }
    // devolucao do VENDEDOR citado (ou da conversa) e do GERENTE citado (grupo) (27/10/2026: "devolucao do vendedor 1067", "apenas da MCD do gerente Adriano" -> Brasil)
    const gd = (t.match(/GERENTE\s+([A-Z]{3,})/) || [])[1], pd = gd ? null : achaPessoa(E, t) || (/\b(ELA|ELE|DELA|DELE)\b/.test(t) ? pessoaVendedoraAnterior(E, anteriores) : null);   // gerente citado nao vira o vendedor de mesmo nome
    if (pd && pd.tipo === 'vend') return respDevolucao({ ...E, nome: vn(pd.alvo), vend: [pd.alvo], nacional: false, filiais: [pd.alvo.filial] }, t);
    if (gd && E.vend.some((v) => sem(v.grupo || '') === gd)) return respDevolucao({ ...E, nome: `${E.vend.find((v) => sem(v.grupo || '') === gd).filial} · ${titulo(gd)}`, vend: E.vend.filter((v) => sem(v.grupo || '') === gd), nacional: false }, t);
    // TOTAL INCLUI QUEM NAO E MONITORADO (31/10/2026): codigo 2 sai da lista de vendedores (a linha dele na base mistura filiais) e entra pela tabela com filial certa
    {
      const Em = { ...E, vend: E.vend.filter((v) => String(v.rca) !== '2') }; const base = respDevolucao(Em, t); let extra = '';
      if (!E.supervisor && !E.rca && B.env && B.env.DB) {
        try {
          const mes = hojeSP().slice(0, 7), hoje = hojeSP(), { results: mf } = await B.env.DB.prepare('SELECT filial, rca, dev_mes, notas_json FROM macro_fora_arvore WHERE mes = ?').bind(mes).all();
          const X = (mf || []).filter((x) => E.filiais.includes(x.filial) && !Em.vend.some((v) => v.filial === x.filial && String(v.rca) === String(x.rca))); const devH = X.reduce((a, x) => a + JSON.parse(x.notas_json || '[]').filter((n) => n.d === hoje).reduce((s, n) => s + (Number(n.v) || 0), 0), 0), devM = X.reduce((a, x) => a + (Number(x.dev_mes) || 0), 0);
          const ehHoje = /HOJE|\bHJ\b/.test(t), v = ehHoje ? devH : devM;
          const vs = Em.vend.reduce((a, x) => a + (Number(ehHoje ? x.devHoje : x.dev) || 0), 0);
          if (v > 0) extra = `\n\n🧮 *TOTAL ${ehHoje ? 'de hoje' : 'do mês'}: ${R$(vs + v)}* (vendedores ${R$(vs)} + códigos não monitorados, ex.: código 2 de cada filial, ${R$(v)}).`;
        } catch (e) { /* tabela ainda sem dado */ }
      }
      return base + extra;
    }
  }
  // VENDEDORES BATENDO A META DE POSITIVACAO (26/10/2026: listava filiais)
  if (/POSITIVA/.test(t) && /VENDEDOR|QUEM|QUAIS/.test(t) && /BAT|ATING|ACIMA DA META|CUMPRI/.test(t)) {
    const n = Math.min(Number((t.match(/\b(\d{1,3})\b/) || [])[1]) || 30, 100);
    const V = E.vend.filter((v) => (v.metaPos || 0) > 0 && (v.pos || 0) >= v.metaPos).sort((a, b) => b.pos / b.metaPos - a.pos / a.metaPos);
    if (!V.length) return `👥 *Positivação — ${E.nome}*: nenhum vendedor bateu a meta de positivação ainda.`;
    return [`👥 *Vendedores que já bateram a meta de positivação — ${E.nome}*: *${V.length}*`, `_Mostrando ${Math.min(n, V.length)} (ordem: % da meta)._`, '',
    ...V.slice(0, n).map((v, i) => `${i + 1}. ${nome2(v.nome)} (${v.rca}) ${E.nacional ? v.filial : ''} — *${Math.round(v.pos / v.metaPos * 100)}%* · ${v.pos} de ${Math.round(v.metaPos)} clientes`)].join('\n');
  }
  // PROJECAO (regra do Vitorio: nunca estimar/projetar): diz que nao projeta e mostra quanto precisa por dia
  // TENDENCIA liberada (Vitorio, 26/10/2026: "e matematica pura... so deixa claro que isso e tendencia"): ritmo de faturado+pendente x dias uteis, sempre rotulado
  if (/PROJE|PREVISAO|TENDENCIA|VAMOS FECHAR|VAI FECHAR|QUANTO (VAMOS|VAI|IREMOS) FECHAR|FECHAMENTO DO MES|ESTIMATIVA/.test(t) && !/ACUMULAD/.test(t)) return respTendencia(B, E);
  if (/PERDENDO VENDA|PERDEMOS VENDA|ONDE (ESTAMOS )?PERDE|OPORTUNIDADES?\b/.test(t) && !/\+ ?MIX|MAIS ?MIX/.test(t)) return '🔎 *Onde estamos perdendo venda* (o que mais caiu contra o mês passado até o mesmo dia):\n\n' + await respComparaMes(B, E, 'MES PASSADO', null);
  if (/OFERECER|O QUE (EU )?(POSSO |DEVO )?(VENDER|LEVAR) (PRO|PARA|NO|NA)|SUGESTAO PARA O CLIENTE|(LEVAR|SUGERIR) (PRO|PARA O|PARA A|NO|NA) |PRODUTOS? (LEVAR|OFERECER|SUGERIR)/.test(t)) { const r = await respOferecer(B, E, t); if (r) return r; }
  // ATALHOS NUMÉRICOS 1, 2, 3... (Vitório, 29/10/2026: "para ver do vendedor X digite 1, do vendedor Y digite 2... bora ajudar"):
  // Quando o usuário responde apenas com um número (ex: "1", "2", "10") e a última resposta listou vendedores numerados
  // "6" e "(6)" em seguida contam como um so numero (Rogerio/TPA, 31/10/2026)
  const mNumOpcao = t.match(/^\W*([1-9]|1[0-9]|20)(?:\W+\1)*\W*$/);
  if (mNumOpcao && B.ultOut) {
    const nEsc = Number(mNumOpcao[1]);
    const regexLinha = /(?:[1-9]️⃣|10️⃣|\b(?:[1-9]|1[0-9]|20)\.)\s*\*([^*]+)\*/g;
    const itens = [];
    let mat;
    while ((mat = regexLinha.exec(B.ultOut)) !== null) {
      itens.push(mat[1].trim());
    }
    if (itens.length >= nEsc) {
      const nomeAlvo = itens[nEsc - 1];
      const tagMatch = B.ultOut.match(/Tag:\s*([^\n—*]+)/i);
      if (tagMatch) {
        t = `tag ${tagMatch[1].trim()} do vendedor ${nomeAlvo}`;
      } else if (/Quem falta positivar|Curva negativa/i.test(B.ultOut)) {
        t = `curva negativa vendedor ${nomeAlvo}`;
      } else if (/vendedor por vendedor|equipe/i.test(B.ultOut)) {
        t = `como foi o dia do vendedor ${nomeAlvo}`;
      } else {
        t = `vendedor ${nomeAlvo}`;
      }
      t = sem(t);   // as regras abaixo so reconhecem maiuscula sem acento: em minuscula a curva negativa virava o resumo do vendedor
    }
  }
  let pessoa = achaPessoa(E, t);
  if (E.rca && E.vend[0]) pessoa = { tipo: 'vend', alvo: E.vend[0], empate: [E.vend[0]] };   /* vendedor: toda pergunta e sobre ele mesmo */
  if (!pessoa && /\b(ELA|ELE|DELA|DELE|DESSA|DESSE|ESSA|ESSE|NELA|NELE|PRA ELA|PRA ELE|MESMA|MESMO)\b/.test(t)) for (const h of anteriores || []) { pessoa = achaPessoa(E, sem(h)); if (pessoa) break; }
  // VENDEDOR CITADO PELO CODIGO E FORA DO ESCOPO (27/10/2026, Cristiano/TSJ "meta de mix do vendedor 59" -> recebia a equipe inteira): diz que nao e da equipe
  { const mc = t.match(/(VENDEDORA?|RCA|SETOR|COD(?:IGO)?)\s*(\d{1,5})\b/); if (!pessoa && mc && !/CLIENTE.{0,15}(COD(IGO)?|#)?\s*\d/.test(t) && (E.supervisor || E.grupo || E.rca || !E.nacional) && !/TOP|ULTIMOS|DIAS/.test(t)) return `🔎 O código *${mc[2]}* não está ${E.supervisor ? 'na sua equipe' : 'em ' + E.nome}. Confere o número? Se for de outra equipe, quem vê é o supervisor dela ou a diretoria.`; }
  // CONTINUACAO DA CONVERSA (Vitorio, 27/10/2026: "pergunto como foi o dia do vendedor X... dai pergunto e o mes, vc respondeu outra coisa totalmente diferente"):
  // pergunta curta ou que comeca com "e ..." sem pessoa citada herda o vendedor/supervisor da ultima pergunta (a mais recente primeiro).
  if (!pessoa && (/^E\b/.test(t) || t.split(/\s+/).filter(Boolean).length <= 4) && !/\bEQUIPE\b|\bTIME\b|\bFILIAL\b|\bBRASIL\b|TODAS|VENDEDORES|ZERADOS|RANKING|\b(TBE|TSJ|TPH|ABC|TBL|API|MCD|TCV|TCA|TPA|TCG)\b|\bCLIENTE\b.{0,20}\d|\bROTA\b|\bVISITAS?\b|^(VENDAS?|VENDA)\s*(HOJE|HJ)?$/i.test(t))   /* "equipe agora" depois do vendedor 32 = a equipe (27/10/2026) */ for (const h of (anteriores || [])) { pessoa = achaPessoa(E, sem(h)); if (pessoa) break; }
  if (pessoa && pessoa.tipo === 'outro_grupo') {
    return `🔒 *${pessoa.nomeAlvo}* pertence a outra gerência da filial ${esc.filiais[0] || c.filial || ''}. Você tem acesso apenas à carteira de *${esc.nome}*.`;
  }
  if (pessoa && pessoa.outroSupervisor && c.papel === 'supervisor') {
    const nome = nome2(c.nome);
    const equipe = c.supervisor ? `Equipe ${nome2(c.supervisor)}` : 'sua equipe';
    const supDono = pessoa.alvo.supervisor ? `à equipe de ${nome2(pessoa.alvo.supervisor)}${pessoa.alvo.supCod ? ' (sup. ' + pessoa.alvo.supCod + ')' : ''}` : (pessoa.alvo.supCod ? `ao supervisor ${pessoa.alvo.supCod}` : 'a outro supervisor');
    return [
      `Olá, ${nome}! 👋`,
      '',
      `O vendedor *${pessoa.alvo.rca} - ${pessoa.alvo.nome}* pertence ${supDono} e não faz parte da sua equipe (*${equipe}*). Como supervisor, seu acesso no Jota é focado nos vendedores do seu time. _Você vê só a sua equipe na filial ${c.filial || ''}; outras filiais são com a diretoria._`,
      '',
      `Posso te mostrar qualquer vendedor da sua equipe! Peça *"vendedores"* para ver a sua lista completa ou me diga o nome/código de alguém do seu time.`
    ].join('\n');
  }
  // ROTEAMENTO GEROT ESTRATEGICO (Sprint 1.3 — antes das regras difusas e antes da curva negativa de clientes)
  if (/CURVA NEGATIVA DE MARGEM|PEDIDOS? COM MARGEM NEGATIVA|MARGEM NEGATIVA/.test(t)) { const { respCurvaNegMargem } = await import('./respostas/gerot_estrategico.js'); return respCurvaNegMargem(B, E, c, t); }
  if (/\bFEFO\b|VALIDADE DO ESTOQUE|VENCIMENTO DE ESTOQUE|LOTE(S)? VENC|QUARENTENA WMS/.test(t)) { const { respFefo } = await import('./respostas/gerot_estrategico.js'); return respFefo(B, E, c, t); }
  if (/ESTOQUE WINTHOR|\bPCEST\b|RUPTURA DE ESTOQUE|\bRUPTURA\b|ESTOQUE PARADO|CURVA ABC DE ESTOQUE/.test(t)) { const { respEstWinthor } = await import('./respostas/gerot_estrategico.js'); return respEstWinthor(B, E, c, t); }
  if (/\bDRE\b|MARGEM DE CONTRIBUICAO|HISTOGRAMA DE (MARGEM|DESCONTO)|\bHISTOGRAMA\b/.test(t)) { const { respDreMargem } = await import('./respostas/gerot_estrategico.js'); return respDreMargem(B, E, c, t); }
  if (/\bRFV\b|SEGMENTACAO DE CLIENTES|CLIENTES CAMPEOES|EM RISCO ALTO VALOR/.test(t)) { const { respRfv } = await import('./respostas/gerot_estrategico.js'); return respRfv(B, E, c, t); }
  if (/\bPMI\b|POTENCIAL DE MERCADO/.test(t)) { const { respPmi } = await import('./respostas/gerot_estrategico.js'); return respPmi(B, E, c, t); }
  if (/CADASTRO DE CLIENTES|NOVOS CADASTROS|SALDO DE CADASTRO/.test(t)) { const { respCadastroClientes } = await import('./respostas/gerot_estrategico.js'); return respCadastroClientes(B, E, c, t); }
  if (/\bCLIVEN\b|APROVEITAMENTO DE CARTEIRA/.test(t)) { const { respCliven } = await import('./respostas/gerot_estrategico.js'); return respCliven(B, E, c, t); }
  if (/VISAO CAMPO|EFICIENCIA DE CAMPO|EFICACIA DE CAMPO|TEMPO DE VISITA|TEMPO DE ROTA|PEDIDOS? APOS 18H|PRIMEIRO CHECK.?IN|1.? CHECK.?IN|VENDA SEM VISITA|COBERTURA DE PDV|CARTEIRA VISITADA/.test(t)) { const { respCampoGerot } = await import('./respostas/gerot_estrategico.js'); return respCampoGerot(B, E, c, t); }
  if (/\bJBP\b/.test(t)) { const { respJbpSku } = await import('./respostas/gerot_estrategico.js'); return respJbpSku(B, E, c, t); }
  if (/\bTMF\b|TEMPO MEDIO DE FATURAMENTO/.test(t)) { const { respTmf } = await import('./respostas/gerot_estrategico.js'); return respTmf(B, E, c, t); }
  if (/DESVIO DO MES|DESVIO MES|ARVORE DE DESVIO|DECOMPOSICAO DA META/.test(t)) { const { respDesvioMes } = await import('./respostas/gerot_estrategico.js'); return respDesvioMes(B, E, c, t); }
  if (/BATALHA NAVAL|CARRINHO IDEAL/.test(t)) { const { respBatalhaCarrinho } = await import('./respostas/gerot_estrategico.js'); return respBatalhaCarrinho(B, E, c, t); }
  if (/POR REDE|REDES DE CLIENTES|RANKING DE REDES|FATURAMENTO POR REDE/.test(t)) { const { respRede } = await import('./respostas/gerot_estrategico.js'); return respRede(B, E, c, t); }
  // "CLIENTES <VENDEDOR> [hoje|ontem|acumulado/mes]" (27/10/2026): quem comprou, quem nao (e ha quantos dias), quem foi visitado, quantos ja compraram
  if (pessoa && pessoa.tipo === 'vend' && /^(OS )?CLIENTES?\b|\bCLIENTES (D[AOE]|DA VENDEDORA|DO VENDEDOR)\b/.test(t) && !/PRODUTO|SKU|\bMIX\b|RECORRENCIA|PAROU|COMPRAVA|INDUSTRIA|CHE?C?K|JUSTIF|MOTIVO|QUANTOS CLIENTES.{0,70}ROTA|SEM COMPRA|NAO COMPR|NAO VEND|NAO POSITIV|CURVA|POSITIV\w*\b.{0,50}\bFALTAM?\b/.test(t)) {
    const per = /\bONTEM\b/.test(t) ? 'ontem' : /ACUMULAD|\bMES\b|OUTUBRO|CARTEIRA/.test(t) ? 'mes' : 'hoje';
    return respClientesVend(B, pessoa.alvo, per);
  }
  // ROTA DE HOJE x MES (27/10/2026, Marcio/ABC: "dos clientes que a Nilva vai visitar HOJE, quais ainda nao positivou esse mes" ia para a curva do mes inteiro;
  // Vitorio: "misturando mes com dia"). Hoje/visitar/rota + nao comprou = so a rota de hoje; "quais clientes vai visitar hoje" = rota completa com compra e tags.
  {
    const hojeRota = /(VISITAR|VISITA|ROTA|PASSAR).{0,30}\b(HOJE|HJ)\b|\b(HOJE|HJ)\b.{0,40}(VISITAR|ROTA)|VAI VISITAR|IRA VISITAR|VAO SER VISITAD|^CLIENTES? .{0,40}\b(HOJE|HJ)\b|^\W*(ROTA|CLIENTES DA ROTA)\b/i.test(t);   /* "cliente da Luciana de API hoje" (27/10/2026) */
    if (pessoa && pessoa.tipo === 'vend' && hojeRota && /NAO (COMPR|POSITIV|VEND)|SEM COMPRA|AINDA NAO/.test(t)) return respRotaHojeCompleta(B, pessoa.alvo, true);
    if (pessoa && pessoa.tipo === 'vend' && hojeRota && (/QUA(L|IS)|QUE CLIENTES|LISTA|^CLIENTES?\b|^(A )?ROTA\b|COMO (ESTA|TA|ANDA|VAI).{0,30}\bROTA\b/.test(t)) && !/VISITOU|VISITADOS|JUSTIF|CHE?C?K|HORARIO|MOTIVO/.test(t)) return respRotaHojeCompleta(B, pessoa.alvo, false);
  }
  // DIA x MES DO VENDEDOR (27/10/2026): "como foi o dia do X" = so hoje; "e o mes?" / "como foi o mes" = resumo do mes dele (respVendedor)
  if (pessoa && pessoa.tipo === 'vend' && /\bE (O |NO )?MES\W*$|^(E )?(O |NO |DO )?MES\W*$|COMO (FOI|ESTA|TA|VAI) O MES/.test(t) && !/NAO VEND|NAO COMPR|CURVA|SEM VENDA/.test(t)) return respVendedor(B, E, pessoa.alvo);
  // 16/11/2026 (Vitorio: 'Quanto a Tamara de TCV vendeu hoje' -> veio a ficha do MES): pergunta do dia de um vendedor = so o dia, cliente a cliente
  if (pessoa && pessoa.tipo === 'vend' && (/COMO FOI O DIA|O DIA D[AOE]\b|COMO FOI (HOJE|O DIA)/.test(t) || (/\bHOJE\b/.test(t) && /VENDEU|VENDIDO|VENDA|DIGITOU|DIGITADO|PEDIDOS?|POSITIVOU|FEZ/.test(t) && !/\bMES\b|SEMANA|QUAIS CLIENTES|ROTA DE HOJE/.test(t))) && !/LIGA|BRASILEIRAO|CHAMPIONS/.test(t)) return respDiaVendedor(B, E, pessoa.alvo);
  // MES DO VENDEDOR (26/10/2026, Missaid: "desde o dia 1 ate hoje, quantos clientes o setor 1108 nao vendeu, a curva negativa" -> respondia so o dia)
  // POSITIVACAO DOS SEM COMPRA / QUEM FALTA POSITIVAR (Gessandro Sperotto: "Como está a positivação dos sem compra de hoje")
  if (/POSITIVACAO DOS SEM COMPRA|SEM COMPRA(S)? (DE )?HOJE|CLIENTES SEM COMPRA DE HOJE/.test(t)) {
    const hojeRota = E.vend.flatMap(v => (v.rotaHoje || []).map(c => ({ c, v })));
    const ini = hojeSP().slice(0, 7) + '-01';
    const semCompraHoje = hojeRota.filter(({ c }) => {
      const u = String(c.data_ultima_compra || '').slice(0, 10);
      return !u || u < ini;
    });
    const positivadosHoje = semCompraHoje.filter(({ c }) => /POSITIVADO|EFETIVADO/i.test(String(c.status || '')));
    return [
      `📋 *Positivação dos Sem Compra na Rota de Hoje — ${E.nome}*`,
      `Clientes sem compra no mês na rota de hoje: *${semCompraHoje.length}*`,
      `Já positivados hoje: *${positivadosHoje.length}* (${semCompraHoje.length ? Math.round(positivadosHoje.length / semCompraHoje.length * 100) : 0}%)`,
      `Ainda em aberto: *${semCompraHoje.length - positivadosHoje.length}*`,
      '',
      SUGESTAO + 'peça "rota de hoje do vendedor <nome>" para ver os clientes da rota dele.'
    ].join('\n');
  }
  if (E.rca && !pessoa && E.vend.length === 1 && /FALTA(M)? (SER )?POSITIV|FALTA POSITIVAR|AINDA NAO (COMPROU|COMPRARAM|POSITIV)|NAO POSITIVAD|CURVA NEGATIVA|\bINATIV(OS?|AS?)?\b/.test(t)) {
    pessoa = { tipo: 'vend', alvo: E.vend[0] };
  }
  if (/FALTA(M)? (SER )?POSITIV|FALTA POSITIVAR|AINDA NAO (COMPROU|COMPRARAM|POSITIV)|NAO POSITIVAD|CURVA NEGATIVA|E NAO (COMPROU|COMPRARAM|POSITIV)|\bINATIV(OS?|AS?)?\b/.test(t) && !(pessoa && pessoa.tipo === 'vend')) {
    const ini = hojeSP().slice(0, 7) + '-01';
    const numE = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
    const numL = (i) => numE[i] || `${i + 1}.`;
    // CURVA DA EQUIPE PELO GEROT (17/11/2026, regua: supervisor API via 964 clientes pelo roteiro antigo): carteira por cliente do GEROT, mesma conta da curva do
    // vendedor (5): sem compra no mes e sem pedido a faturar. Por vendedor, do maior para o menor, com os 3 primeiros clientes a recuperar (os que compraram no mes passado).
    if (B.env && B.env.DB) {
      try {
        const VV = E.vend.filter((v) => v.ehVendedorReal !== false && (!pessoa || (v.supervisor === pessoa.alvo.nome && v.filial === pessoa.alvo.filial)));
        const fls = [...new Set(VV.map((v) => v.filial))];
        if (VV.length && fls.length) {
          const { results: GC } = await B.env.DB.prepare(`SELECT filial, rca, cliente, nome, dados FROM gerot_cliente_mes WHERE mes = ? AND filial IN (${fls.map(() => '?').join(',')})`).bind(hojeSP().slice(0, 7), ...fls).all();
          const por = new Map(); for (const x of GC || []) { const k = x.filial + '|' + x.rca; if (!por.has(k)) por.set(k, []); let d = {}; try { d = JSON.parse(x.dados || '{}'); } catch (e) { d = {}; } por.get(k).push({ id: x.cliente, nome: titulo(String(x.nome || 'Cliente').toLowerCase()), pos: Number(d['Positivação (filial + CNPJ)']) || 0, pc: Number(d['Positivação + Carteira']) || 0, m1: Number(d['Positivação M-1']) || 0 }); }
          // 21/11/2026 (Diego/TBE: 'vc disse 400 e na lista dele tem mais de 900'): quem comprou no MES PASSADO e nao tem nenhum movimento neste mes nao tinha
          // linha no GEROT do mes e ficava de fora (460 x 1.068 do GEROT). Entra com a linha do mes passado, no vendedor que vendeu para ele.
          try {
            const [yy, mm] = hojeSP().slice(0, 7).split('-').map(Number), mAnt = new Date(Date.UTC(yy, mm - 2, 1)).toISOString().slice(0, 7);
            const ja = new Set((GC || []).map((x) => x.filial + '|' + x.cliente));
            const { results: GA } = await B.env.DB.prepare(`SELECT filial, rca, cliente, nome, json_extract(dados, '$."Faturado líquido (R$)"') f FROM gerot_cliente_mes WHERE mes = ? AND filial IN (${fls.map(() => '?').join(',')})`).bind(mAnt, ...fls).all();
            // 'comprou no mes passado' = o MES PASSADO INTEIRO (o campo 'Positivacao M-1' do GEROT e so ate a mesma data: 516 x 911 em TBE)
            const comprouAnt = new Set((GA || []).filter((x) => Number(x.f) > 0).map((x) => x.filial + '|' + x.cliente));
            for (const [k0, L0x] of por) { const f0 = k0.split('|')[0]; for (const c0 of L0x) c0.m1 = comprouAnt.has(f0 + '|' + c0.id) ? 1 : 0; }
            for (const x of GA || []) { if (!(Number(x.f) > 0) || ja.has(x.filial + '|' + x.cliente)) continue; ja.add(x.filial + '|' + x.cliente); const k = x.filial + '|' + x.rca; if (!por.has(k)) por.set(k, []); por.get(k).push({ id: x.cliente, nome: titulo(String(x.nome || 'Cliente').toLowerCase()), pos: 0, pc: 0, m1: 1 }); }
          } catch (e) { /* sem o mes passado: fica a carteira do mes */ }
          // 21/11/2026 (Diego/TBE de novo: 3.357 sem compra x 911 da lista dele): o GEROT tem o MESMO cliente em varios codigos (o vendedor atual, 'H|' de quem saiu,
          // vago...). Cliente que comprou em QUALQUER codigo da filial esta positivado; e cada cliente conta UMA vez, num vendedor so
          // (quem vendeu; senao o codigo atual, nunca o 'H|'). TBE 21/11: 3.289 clientes, 1.144 positivados (= GEROT da filial), 911 de outubro sem compra.
          {
            const dono = new Map();
            for (const [k, L] of por) for (const c of L) {
              const kc = k.slice(0, 3) + '|' + c.id, d0 = dono.get(kc), comp = c.pos > 0 || c.pc > 0, hist = /^[A-Z]{3}\|H\|/.test(k);
              if (!d0) { dono.set(kc, { k, c, comp, hist, m1: c.m1 }); continue; }
              d0.m1 = Math.max(d0.m1, c.m1);
              if ((comp && !d0.comp) || (!comp && !d0.comp && d0.hist && !hist)) Object.assign(d0, { k, c, comp, hist });
            }
            for (const L of por.values()) L.length = 0;
            for (const d0 of dono.values()) { d0.c.m1 = d0.m1; if (d0.comp) { d0.c.pos = Math.max(d0.c.pos, 1); } por.get(d0.k).push(d0.c); }
            for (const [k, L] of [...por]) if (!L.length) por.delete(k);
          }
          // 21/11/2026 (Vitorio: 'numero e numero'): filial/Brasil = TODOS os codigos do GEROT (inclusive quem nao tem leitura no Clube nem esta na Gestao); equipe = os vendedores dela
          const VVx = VV.slice(); if (!pessoa && !E.supervisor && !E.rca && !E.grupo) { const tem = new Set(VV.map((v) => v.filial + '|' + v.rca)); for (const k of por.keys()) if (!tem.has(k)) { const f0 = k.slice(0, 3), r0 = k.slice(4); VVx.push({ filial: f0, rca: r0.startsWith('H|') ? 'hist.' : r0, nome: r0.startsWith('H|') ? r0.slice(2) + ' (saiu)' : 'RCA ' + r0, foraGestao: true, _k: k }); } }
          const L0 = VVx.map((v) => { const C = por.get(v._k || (v.filial + '|' + v.rca)) || []; const nao = C.filter((c) => !(c.pos > 0) && !(c.pc > 0)).sort((a, b) => b.m1 - a.m1); return { v, tot: C.length, nao }; }).filter((x) => x.tot > 0);
          if (L0.length) {
            const ord = L0.filter((x) => x.nao.length).sort((a, b) => b.nao.length - a.nao.length);
            const tot = L0.reduce((a, x) => a + x.tot, 0), falta = L0.reduce((a, x) => a + x.nao.length, 0), voltaM1 = L0.reduce((a, x) => a + x.nao.filter((c) => c.m1 > 0).length, 0);
            return [`👥 *Quem falta positivar — ${E.nome}*`, `Carteira: *${N(tot)}* clientes · *sem compra e sem pedido no mês: ${N(falta)}*` + (voltaM1 ? ` · ${N(voltaM1)} deles compraram no mês passado (mês inteiro) 🔁` : ''), '',
            // 18/12/2026 (Vitorio, sprint de sabado): B.exMin = no minimo N clientes por vendedor, um por linha (os que compraram no mes passado primeiro)
            ...ord.slice(0, 15).map((x, i) => `${numL(i)} *${vn(x.v)}*: *${x.nao.length}* de ${x.tot}` + (B.exMin ? '\n' + x.nao.slice(0, B.exMin).map((c) => `   • ${c.nome} (#${c.id})${c.m1 > 0 ? ' 🔁' : ''}`).join('\n') : (x.nao[0] && x.nao[0].m1 > 0 ? ` · ex.: ${x.nao.filter((c) => c.m1 > 0).slice(0, 2).map((c) => c.nome).join(', ')}` : ''))),
            ord.length > 15 ? `… e mais ${ord.length - 15} vendedores` : '',
            // 17/11/2026 (auditoria ampla: supervisor pediu "quem falta positivar" e nao veio nenhum cliente): os clientes a recuperar primeiro, da equipe toda
            ...(() => { if (B.exMin) return []; const R = ord.flatMap((x) => x.nao.filter((c) => c.m1 > 0).map((c) => ({ c, v: x.v }))).slice(0, 8); return R.length ? ['', '🔁 *Recuperar primeiro (compraram no mês passado):*', ...R.map((y) => `• ${y.c.nome} (#${y.c.id}) · ${vn(y.v)}`)] : []; })(),
              '', SUGESTAO + `digite o número (ex: *1*) para ver a lista daquele vendedor; comece pelos 🔁 (compraram no mês passado).`].filter((x, i, a) => x !== '' || (a[i + 1] && /^🔁|^🎯/.test(a[i + 1]))).join('\n');
          }
        }
      } catch (e) { /* sem GEROT por cliente: segue o roteiro */ }
    }
    const compEq = new Map(); try {
      const { vendasEscopo } = await import('./respostas/vendas.js'); const VM = await vendasEscopo(B, E).catch(() => null); for (const l of (VM && VM.linhas) || []) { const k = l.f + '|' + l.r; if (!compEq.has(k)) compEq.set(k, new Set()); compEq.get(k).add(String(l.c)); }
      const { clientesComPedidoNoMes } = await import('./respostas/rota.js'); for (const fl of new Set(E.vend.map((x) => x.filial))) for (const v of E.vend.filter((x) => x.filial === fl)) for (const k of await clientesComPedidoNoMes(B, [fl], v.rca)) { const kk = fl + '|' + v.rca; if (!compEq.has(kk)) compEq.set(kk, new Set()); compEq.get(kk).add(k.split('|')[1]); }
    } catch (e) { /* sem vendas: fica a data do roteiro */ }
    const V = E.vend.filter((v) => Array.isArray(v.roteiroMes) && v.roteiroMes.length && (!pessoa || (v.supervisor === pessoa.alvo.nome && v.filial === pessoa.alvo.filial))).map((v) => {
      const cli = new Map(); for (const c of v.roteiroMes) { const k = String(c.id_cliente); const s = String(c.data_ultima_compra || '').slice(0, 10); const u = (/^\d{4}-\d{2}-\d{2}$/.test(s) && s >= '2020-01-01' && s !== '2025-12-05' && s <= hojeSP()) ? s : ''; if (!cli.has(k) || u > cli.get(k)) cli.set(k, u); }
      // MESMA CONTA DA CURVA DO VENDEDOR (auditoria Victor Hugo 10/11/2026: Monica 185 na equipe x 158 na curva dela): faturado dele, pedido do mes e status positivado tambem contam
      const cp = compEq.get(v.filial + '|' + v.rca) || new Set(); for (const c of v.roteiroMes) if (/POSITIVADO|EFETIVADO/.test(String(c.status || ''))) cp.add(String(c.id_cliente));
      return { v, tot: cli.size, falta: [...cli.entries()].filter(([k, u]) => (!u || u < ini) && !cp.has(k)).length };
    }).filter((x) => x.falta > 0).sort((a, b) => b.falta - a.falta);
    if (!V.length) return `👥 *Quem falta positivar — ${E.nome}*: a carteira do mês ainda não está completa na base (ela é lida vendedor a vendedor ao longo do dia). Tente de novo mais tarde ou cite o vendedor.`;
    return [`👥 *Quem falta positivar — ${E.nome}* (clientes da carteira do mês sem compra no mês)`, `Total: *${V.reduce((a, x) => a + x.falta, 0)}* clientes · ${V.length} vendedor(es)`, '',
    ...V.slice(0, 25).map((x, i) => `${numL(i)} *${vn(x.v)}*: *${x.falta}* de ${x.tot} clientes`), '', SUGESTAO + `digite o número (ex: *1* ou *2*) para ver a curva negativa daquele vendedor.`].join('\n');
  }
  const ehCurvaOuInativoVend = (
    (pessoa && pessoa.tipo === 'vend' && /^(E )?(O |NO |DO |E NO )?MES\W*$|COMO (FOI|ESTA|TA|VAI) O MES|^E NO MES|\bE (O |NO )?MES\W*$/.test(t)) ||
    (pessoa && pessoa.tipo === 'vend' && /DESDE O DIA|NO MES|DO MES|ESTE MES|ESSE MES|NESTE MES|CURVA NEGATIVA|ATE HOJE|SEM COMPRA|AINDA NAO (VENDEU|COMPROU)|RELACAO D[OE] (TODOS )?(OS )?CLIENTES|LISTA COMPLETA|\bINATIV(OS?|AS?)?\b/.test(t) && /NAO VEND|NAO COMPR|SEM VENDA|SEM PEDIDO|CURVA|NAO POSITIV|SEM COMPRA|\bINATIV(OS?|AS?)?\b/.test(t)) ||
    (pessoa && pessoa.tipo === 'vend' && /FALTA(M)? (SER )?POSITIV|FALTA POSITIVAR|AINDA NAO (COMPROU|COMPRARAM|POSITIV)|NAO POSITIVAD|CURVA NEGATIVA|\bINATIV(OS?|AS?)?\b/.test(t)) ||
    // Igor/TBL, 31/10/2026: "quais clientes falta para o Isidio positivar", "positivacao quais sao os clientes do Isidio que faltam" caiam na rota de hoje
    (pessoa && pessoa.tipo === 'vend' && /CLIENTES?|QUAIS|QUEM/.test(t) && /\bFALTAM?\b.{0,40}\bPOSITIV|\bPOSITIV\w*\b.{0,50}\bFALTAM?\b/.test(t))
  );
  if (ehCurvaOuInativoVend) {
    const v = pessoa.alvo, m = v.mesV || {};
    // REDUNDANCIA (Vitorio, 16/11/2026: "Curva negativa vendedora Tamara" -> 'sem a produtividade do mes na base'): sem o roteiro do mes na leitura de hoje,
    // usa o ultimo roteiro do mes gravado no D1 (varredura_central_rca), com a data da leitura no rodape. Nunca responde 'sem dado' se existe leitura gravada.
    let rmLidoEm = null;
    if (!(Array.isArray(v.roteiroMes) && v.roteiroMes.length) && B.env && B.env.DB) {
      try {
        const rm = await B.env.DB.prepare("SELECT roteiro_mes_json j, data_ref FROM varredura_central_rca WHERE rca_codigo = ? AND filial_sigla = ? AND roteiro_mes_json IS NOT NULL AND substr(data_ref, 1, 7) = ? ORDER BY data_ref DESC LIMIT 1").bind(String(v.rca), String(v.filial), hojeSP().slice(0, 7)).first();
        const arr = rm && rm.j ? JSON.parse(rm.j) : null, lista = Array.isArray(arr) ? arr : (arr && Object.values(arr).find(Array.isArray)) || [];
        if (lista.length) { v.roteiroMes = lista; rmLidoEm = rm.data_ref; }
      } catch (e) { /* sem roteiro gravado */ }
    }
    // CURVA NEGATIVA PELO GEROT (17/11/2026, Vitorio: "voce tem a carteira do vendedor no GEROT e o cara nao comprou ainda"): carteira por cliente
    // (gerot_cliente_mes) = a mesma conta da positivacao oficial. Sem compra no mes E sem pedido a faturar ('Positivacao + Carteira' = 0).
    // Ordem: quem comprou no mes passado primeiro (mais facil de recuperar), depois pela media dos ultimos 3 meses. O roteiro gravado fica de reserva.
    if (B.env && B.env.DB) {
      try {
        const mesAtual = hojeSP().slice(0, 7), mesAnt = new Date(Date.parse(mesAtual + '-15T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 7);
        const [{ results: GC }, { results: GCAnt }, { results: RT }] = await Promise.all([
          B.env.DB.prepare('SELECT cliente, nome, dados FROM gerot_cliente_mes WHERE mes = ? AND filial = ? AND (rca = ? OR rca_int = ?)').bind(mesAtual, String(v.filial), String(v.rca), Number(v.rca)).all(),
          B.env.DB.prepare('SELECT cliente, nome, dados FROM gerot_cliente_mes WHERE mes = ? AND filial = ? AND (rca = ? OR rca_int = ?)').bind(mesAnt, String(v.filial), String(v.rca), Number(v.rca)).all().catch(() => ({ results: [] })),
          B.env.DB.prepare('SELECT cliente FROM cv_roteiro WHERE dia = ? AND filial = ? AND rca = ?').bind(hojeSP(), String(v.filial), String(v.rca)).all().catch(() => ({ results: [] })),
        ]);
        const naRota = new Set([...(RT || []).map((r) => String(r.cliente)), ...(Array.isArray(v.rotaHoje) ? v.rotaHoje.filter((r) => !/FORA/i.test(String(r.status || ''))).map((r) => String(r.id_cliente)) : [])]);
        const num = (d, k) => Number(d[k]) || 0;
        const cliMap = new Map();
        for (const x of GCAnt || []) {
          let d = {}; try { d = JSON.parse(x.dados || '{}'); } catch (e) { d = {}; }
          const id = String(x.cliente);
          const compAnt = num(d, 'Positivação (filial + CNPJ)') > 0 || num(d, 'Positivação + Carteira') > 0 ? 1 : 0;
          cliMap.set(id, { id, nome: titulo(String(x.nome || 'Cliente').toLowerCase()), pos: 0, posCart: 0, m1: compAnt || num(d, 'Positivação M-1'), m3: num(d, 'Positivação 3M (média)'), cart: 0 });
        }
        for (const x of GC || []) {
          let d = {}; try { d = JSON.parse(x.dados || '{}'); } catch (e) { d = {}; }
          const id = String(x.cliente), prev = cliMap.get(id);
          cliMap.set(id, { id, nome: titulo(String(x.nome || (prev && prev.nome) || 'Cliente').toLowerCase()), pos: num(d, 'Positivação (filial + CNPJ)'), posCart: num(d, 'Positivação + Carteira'), m1: Math.max(prev ? prev.m1 : 0, num(d, 'Positivação M-1')), m3: Math.max(prev ? prev.m3 : 0, num(d, 'Positivação 3M (média)')), cart: num(d, 'Carteira pendente (R$)') });
        }
        if (cliMap.size) {
          const C = [...cliMap.values()];
          const comp = C.filter((x) => x.pos > 0).length, soCart = C.filter((x) => !(x.pos > 0) && x.posCart > 0).length;
          const nao = C.filter((x) => !(x.pos > 0) && !(x.posCart > 0)).sort((a, b) => ((naRota.has(b.id) ? 1 : 0) - (naRota.has(a.id) ? 1 : 0)) || (b.m1 - a.m1) || (b.m3 - a.m3));
          const ult = new Map();
          try { const ids = nao.slice(0, 80).map((x) => x.id); if (ids.length) { const { results } = await B.env.DB.prepare(`SELECT id_cliente, json_extract(json, '$.ult') u FROM ficha_cliente WHERE filial = ? AND id_cliente IN (${ids.map(() => '?').join(',')})`).bind(String(v.filial), ...ids).all(); for (const r of results || []) if (r.u) ult.set(String(r.id_cliente), String(r.u).slice(0, 10)); } } catch (e) { /* sem ficha */ }
          try { const { ultimaCompraGerot } = await import('./respostas/rota.js'); await ultimaCompraGerot(B, v.filial, nao.slice(0, 80).map((x) => x.id), ult); } catch (e) { /* so a ficha */ }   // 18/11: ultima compra tambem pelo GEROT
          // 21/11/2026 (contestacao Jorge TBE 303: 'Tio Patinhas tem compras em novembro'): o cliente teve NOTA no mes com R$ 0 de venda no GEROT
          // (09/11 NF 13710, 16/11 NF 14518) -> nao positiva, mas a lista diz que houve nota, para o vendedor nao achar que o JOTA errou
          const notaSemVenda = new Map();
          try { const ids = nao.slice(0, 80).map((x) => x.id); if (ids.length) { const { results } = await B.env.DB.prepare(`SELECT cliente, MAX(data) d, MAX(nf) nf FROM gerot_pedido WHERE mes = ? AND filial = ? AND cliente IN (${ids.map(() => '?').join(',')}) AND nf IS NOT NULL AND nf <> '' AND COALESCE(json_extract(dados, '$."Faturado líquido (R$)"'), 0) <= 0 GROUP BY cliente`).bind(hojeSP().slice(0, 7), String(v.filial), ...ids).all(); for (const r of results || []) if (r.d) notaSemVenda.set(String(r.cliente), { d: String(r.d), nf: r.nf }); } } catch (e) { /* sem pedidos */ }
          const ehMaisG = /VER MAIS|LISTA COMPLETA|TODOS|COMPLETA|RESTANTE|RESTO|OUTROS|MAIS \d+/.test(t) || /^\W*MAIS\W*$/.test(tOrig) || /\bMAIS\W*$/.test(t);
          const ini = ehMaisG ? 25 : 0, fim = ehMaisG ? nao.length : Math.min(25, nao.length), lista = nao.slice(ini, fim);
          const dd = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`, dias = (s) => Math.round((Date.parse(hojeSP()) - Date.parse(s)) / 864e5);
          return [`📉 *Curva negativa — ${v.rca} - ${titulo(v.nome)}* (${v.filial})` + (ini ? ` _(continuação)_` : ''),
          `Carteira: *${C.length} clientes* · compraram no mês: *${comp}* · com pedido a faturar: *${soCart}* · *sem compra e sem pedido: ${nao.length}*`, '',
          ...(lista.length ? ['_Cliente · na rota hoje? · comprou no mês passado? · última compra_'] : ['✅ Todos os clientes da carteira compraram ou têm pedido a faturar.']),
          ...lista.map((x, i) => { const u = ult.get(x.id), uOk = u && u < hojeSP().slice(0, 7) + '-01'; /* data da ficha so se for antes do mes (o GEROT manda) */ return `${ini + i + 1}. ${x.nome} (#${x.id})${naRota.has(x.id) ? ' · 📍 na rota hoje' : ''}${x.m1 > 0 ? ` · 🔁 comprou em ${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][(Number(hojeSP().slice(5, 7)) + 10) % 12]}` : x.m3 > 0 ? ' · comprou nos últimos 3 meses' : ''}${uOk ? ` · ${dd(u)} (${dias(u)} dias)` : ''}${notaSemVenda.has(x.id) ? ` · 🧾 nota ${dd(notaSemVenda.get(x.id).d)} (NF ${notaSemVenda.get(x.id).nf}) sem valor de venda no GEROT` : ''}`; }),
          !ehMaisG && nao.length > fim ? `… e mais ${nao.length - fim} (peça "ver mais")` : '', '',
          SUGESTAO + (nao.some((x) => naRota.has(x.id)) ? 'começar pelos que estão 📍 *na rota hoje* e compraram no mês passado (🔁).' : nao.some((x) => x.m1 > 0) ? `começar pelos que compraram no mês passado (🔁): é o cliente mais fácil de recuperar.` : 'começar por quem comprou há menos tempo.')].filter((x) => x !== '').join('\n');
        }
      } catch (e) { /* sem GEROT por cliente: segue o roteiro gravado */ }
    }
    // CURVA NEGATIVA = clientes da carteira do mes (roteiro do mes) que ainda NAO compraram neste mes (data da ultima compra antes do dia 1)
    if (Array.isArray(v.roteiroMes) && v.roteiroMes.length) {
      // 27/10/2026: a data_ultima_compra do roteiro vem com valor-padrao do CEVEN (01/01/1900, 05/12/2025) -> "46.320 dias". Agora: comprou no mes = vendas item
      // a item (ate ontem) + positivado no roteiro do mes; ultima compra real = historico do +MIX (60 dias antes do mes); formato limpo Cliente · Ultima compra · Dias.
      const mes = hojeSP().slice(0, 7), cli = new Map();
      const extraiDataValida = (dStr) => {
        if (!dStr) return null;
        const s = String(dStr).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
        if (s < '2020-01-01' || s === '2025-12-05' || s > hojeSP()) return null;
        return s;
      };
      const { vendasEscopo } = await import('./respostas/vendas.js');
      const VM = await vendasEscopo(B, { filiais: [v.filial], rca: v.rca, vend: [v] }).catch(() => null);
      const compraram = new Set(((VM && VM.linhas) || []).filter((l) => String(l.r) === String(v.rca)).map((l) => String(l.c)));
      // POSITIVADO = PEDIDO (auditoria Giovana 10/11/2026: curva dizia 23 e a carteira 27): pedido do mes no D1 tambem conta como comprou
      { const { clientesComPedidoNoMes } = await import('./respostas/rota.js'); for (const k of await clientesComPedidoNoMes(B, [v.filial], v.rca)) compraram.add(k.split('|')[1]); }
      let H = {}; try { H = JSON.parse(await B.raw(`public/mix_hist/${v.filial}.json`) || '{}').c || {}; } catch (e) { H = {}; }
      const ultH = (cnpj) => { const x = H[String(cnpj || '').replace(/\D/g, '')]; if (!x) return null; const m2 = String(x).split(',').map((p) => p.split(':')[1]).filter(Boolean).sort().pop(); return m2 ? `20${m2.slice(0, 2)}-${m2.slice(2, 4)}-${m2.slice(4, 6)}` : null; };
      for (const c of v.roteiroMes) {
        const k = String(c.id_cliente);
        const x = cli.get(k) || { c, comprou: false, ultData: null };
        const uV = extraiDataValida(c.data_ultima_compra);
        if (uV && (!x.ultData || uV > x.ultData)) x.ultData = uV;
        if (/POSITIVADO|EFETIVADO/.test(String(c.status || '')) || (uV && uV >= mes + '-01')) x.comprou = true;
        cli.set(k, x);
      }
      const nao = [...cli.entries()].filter(([k, x]) => !x.comprou && !compraram.has(k)).map(([k, x]) => { const u = x.ultData || ultH(x.c.cnpj); return { c: x.c, u, d: u ? Math.round((Date.parse(hojeSP()) - Date.parse(u)) / 864e5) : null }; }).sort((a, b) => (a.d ?? 999) - (b.d ?? 999));
      // 16/11/2026 (Tamara: 'Auto Posto Pra Frente · 13/11 · 3 dias' na curva negativa): ultima compra da ficha DENTRO do mes = comprou; sai da lista antes de paginar
      if (B.env && B.env.DB && nao.length) {
        try {
          const ids = nao.map((y) => String(y.c.id_cliente)), ult = new Map();
          for (let i = 0; i < ids.length; i += 80) { const p = ids.slice(i, i + 80); const { results } = await B.env.DB.prepare(`SELECT id_cliente, json_extract(json, '$.ult') u FROM ficha_cliente WHERE filial = ? AND id_cliente IN (${p.map(() => '?').join(',')})`).bind(String(v.filial), ...p).all(); for (const r of results || []) if (r.u) ult.set(String(r.id_cliente), String(r.u).slice(0, 10)); }
          try { const { ultimaCompraGerot } = await import('./respostas/rota.js'); await ultimaCompraGerot(B, v.filial, ids, ult); } catch (e) { /* so a ficha */ }   // 18/11: ultima compra tambem pelo GEROT
          for (let i = nao.length - 1; i >= 0; i--) { const u = ult.get(String(nao[i].c.id_cliente)); if (u && u >= mes + '-01') { compraram.add(String(nao[i].c.id_cliente)); nao.splice(i, 1); } else if (u) { nao[i].u = u; nao[i].d = Math.round((Date.parse(hojeSP()) - Date.parse(u)) / 864e5); } }
          nao.sort((a, b) => (a.d ?? 999) - (b.d ?? 999));
        } catch (e) { /* sem ficha: fica a conta do roteiro */ }
      }
      const ehMais = /VER MAIS|LISTA COMPLETA|TODOS|COMPLETA|RESTANTE|RESTO|OUTROS|MAIS \d+/.test(t) || /^\W*MAIS\W*$/.test(tOrig) || /\bMAIS\W*$/.test(t);
      const antJaTinhaMais = (anteriores || []).some((a) => /VER MAIS|LISTA COMPLETA|TODOS|COMPLETA|RESTANTE/.test(sem(String(a))));
      let ini = 0, fim = 25;
      if (ehMais) {
        // o codigo do vendedor ("VENDEDOR 181") nao e posicao da lista (auditoria Giovana 10/11/2026: pulava do 26º para o 81º)
        if (antJaTinhaMais || /RESTANTE|RESTO|OUTROS|PARTE 2|CONTINUA|\b(3[0-9]|4[0-9]|[5-9][0-9]|1[0-9]{2})\b/.test(t.replace(/\b(VENDEDOR|RCA|SETOR)\s*\d+/g, ''))) {
          ini = 80;
          fim = nao.length;
        } else {
          ini = 0;
          fim = nao.length <= 120 ? nao.length : 80;
        }
      }
      const lista = nao.slice(ini, fim);
      const sobra = nao.length - fim;
      // ULTIMA COMPRA VEM DOS PEDIDOS (31/10/2026: a data do roteiro mostrava compra que o historico do CEVEN nao tem): 1 linha da ficha por cliente listado
      if (B.env && B.env.DB) await Promise.all(lista.map(async (y) => { try { const r = await B.env.DB.prepare("SELECT json_extract(json, '$.ult') u FROM ficha_cliente WHERE filial = ? AND id_cliente = ?").bind(String(v.filial), String(y.c.id_cliente)).first(); y.u = r && r.u ? String(r.u).slice(0, 10) : null; try { const { ultimaCompraGerot } = await import('./respostas/rota.js'); const mm = await ultimaCompraGerot(B, v.filial, [String(y.c.id_cliente)], new Map(y.u ? [[String(y.c.id_cliente), y.u]] : [])); y.u = mm.get(String(y.c.id_cliente)) || y.u; } catch (e2) { /* so a ficha */ } y.d = y.u ? Math.round((Date.parse(hojeSP()) - Date.parse(y.u)) / 864e5) : null; y.semPed = !y.u; } catch (e) { /* fica a data do roteiro */ } }));
      return [`📉 *Curva negativa — ${v.rca} - ${titulo(v.nome)}* (${v.filial})` + (ini > 0 ? ` _(continuação: ${ini + 1}º ao ${Math.min(fim, nao.length)}º)_` : ''),
      `Carteira do mês: *${cli.size} clientes* · já compraram: *${cli.size - nao.length}* · *ainda não compraram: ${nao.length}*`,
        // duas bases do CEVEN com contas diferentes (Igor/TBL, 31/10/2026: 49 de 51 no roteiro x 31 de 44 no painel): mostra as duas, nunca uma so
        '', // 16/11/2026 (Vitorio): nada de nota tecnica de fonte na resposta ao time
      ...(lista.length ? ['_Cliente · Última compra · Dias sem compra_'] : []),
      ...lista.map((x, i) => `${i + 1}. ${titulo(x.c.nome_cliente || x.c.razao_social || 'cliente')} (#${x.c.id_cliente}) · ${x.u ? x.u.slice(8, 10) + '/' + x.u.slice(5, 7) + ' · ' + x.d + ' dias' : x.semPed ? 'sem pedido no histórico' : '— · +60 dias'}`),
      sobra > 0 ? `… e mais ${sobra} (peça "ver mais")` : '',
        '',
      SUGESTAO + (sobra > 0 ? 'começar por quem comprou há menos tempo: é mais fácil de recuperar.' : (ini > 0 ? 'lista completa entregue.' : 'começar por quem comprou há menos tempo: é mais fácil de recuperar.'))].filter((x) => x !== '').join('\n');
    }
    if (m.plan == null) return `${v.rca} - ${titulo(v.nome)} (${v.filial}): sem a produtividade do mês na base agora.`;
    const semVenda = m.real != null && m.pedRota != null ? Math.max(0, m.real - m.pedRota) : null;
    return [`📅 *${v.rca} - ${titulo(v.nome)}* (${v.filial} · sup. ${sn(v.supervisor, v.supCod)}) — *mês até hoje*`,
    `Visitas planejadas: *${m.plan}* · realizadas: *${m.real}*` + (m.efic != null ? ` (eficiência ${String(m.efic).replace('.', ',')}%)` : ''),
    `Pedidos na rota: *${m.pedRota}*` + (semVenda != null ? ` → *${semVenda} visitas sem venda* no mês` : ''),
    `Positivação do mês: ${v.pos ?? 'sem dado'} de ${v.metaPos != null ? Math.round(v.metaPos) : 'sem meta'} clientes`,
      '',
      '', SUGESTAO + (semVenda ? `rever com ${nome2(v.nome)} as ${semVenda} visitas sem venda do mês.` : 'manter o ritmo.')].join('\n');
  }
  // motivos de nao venda NO PERIODO (mes, semana, mes passado) ou do grupo: resumo noturno; os de HOJE seguem para a rota do dia
  if (/MOTIVO|JUSTIFICATIV|DESCULPA|POR ?QUE .{0,30}NAO .{0,15}COMPR|POR QUE (OS )?CLIENTES? NAO (COMPRA|COMPRAM)|PORQUE (OS )?CLIENTES? NAO COMPRA|NAO VENDA/.test(t) && !/DEVOLU/.test(t) && (/\bMES\b|SEMANA|PASSAD|NO MES|DO MES|SETEMBRO|OUTUBRO/.test(t) || !pessoa)) return respJustificativas(B, E, t, pessoa);
  // ROTA DE HOJE = QUANTOS + QUEM AINDA NAO COMPROU NO MES (Vitorio, 27/10/2026). Detalhe de visita/justificativa/horario segue para a rota cliente a cliente.
  const querRotaQtd = /QUANTOS CLIENTES.{0,70}ROTA|NA ROTA (DE )?HOJE|ROTA DE HOJE|CLIENTES (DA|NA) ROTA/.test(t) && !/VISITOU|VISITAD|NAO VENDEU|SEM VENDA|JUSTIFIC|MOTIVO|CHE?C?K|HORARIO|FALTA(M)? VISITAR|COMO ESTA/.test(t);
  if (querRotaQtd && pessoa && pessoa.tipo === 'vend') return respRotaHojeResumo(B, E, pessoa.alvo);
  if (querRotaQtd && !pessoa && /QUANTOS|QUAIS/.test(t)) return respRotaHojeResumo(B, E, null);
  if (pessoa && pessoa.tipo === 'vend' && !/COMPR|PRODUTO|SKU/.test(t) && /QUANTOS CLIENTES.{0,70}ROTA|NA ROTA (DE )?HOJE|ROTA DE HOJE|QUA(L|IS) (OS )?CLIENTES?|QUAIS\??$|JUSTIFICATIV|MOTIVO|NAO VENDEU|SEM VENDA|VISITOU|VISITAD|CHECK|ONDE (ELA|ELE) (FOI|ESTA)|POSITIVOU|VENDEU (PARA|PRA)|NENHUMA VISITA|FEZ .{0,20}VISITA|VISITAS? HOJE|NAO VISITOU/.test(t) && !/ROTA DO MES|NO MES|DO MES/.test(t)) return respClientesDia(pessoa.alvo, t);   // 26/10/2026: 'Ronaldo Bica nao fez nenhuma visita?' trazia o resumo
  // PERIODOS (25/10/2026): comparacao com o mes passado, dias sem pedido, clientes sem comprar
  if (/CLIENTE/.test(t) && /SEM COMPRAR|SEM COMPRA|NAO COMPRA|\bN COMPRA|PARADOS?|HA MAIS DE|DIAS SEM/.test(t) && !/COMPRAVA|PAROU|PARARAM|RECUPERACAO|NAO COMPROU|QUEM NAO/.test(t)) return respClientesSemComprar(B, E, t);   /* "quem comprava X e parou... desses" = recuperacao (27/10/2026) */
  if (/DIAS (SEGUIDOS )?SEM (VENDER|PEDIDO|VENDA)|HA \d+ DIAS SEM|HA MAIS DE \d+ DIAS|\d+ DIAS SEM|SEM PEDIDO HA/.test(t)) return respDiasSemPedido(B, E, t);
  { const per = pedePeriodo(t); if (per && /PEDIDO|CAPTA|VEND|DIGITA|FATUR|QUANTO/.test(t)) return respPeriodoDias(B, E, t, per); }
  if (/MES PASSADO|MES ANTERIOR|SETEMBRO|AGOSTO|\bM-1\b|COMPARAD|EM RELACAO AO MES|CAIU|CRESCEU|EVOLUCAO|ESTE MES X|ESSE MES X/.test(t) && !/LIGA|CHAMPI|POSICAO|RANKING DA LIGA/.test(t) && !/SEMANA(L|IS)|POR SEMANA|SEMANA A SEMANA|DIA DA SEMANA|QUE DIA/.test(t) && !(t.match(new RegExp(FRX.source, 'g')) || []).slice(1).length) return respComparaMes(B, E, t, pessoa);
  // METAS E FATURAMENTO POR INDUSTRIA (Premiação RV / Fornecedores)
  // Vitório, 30/10/2026: Ivayr/TCA perguntou faturamento + pendente da Duracell e caía no geral de carteira!
  // Se a pergunta cita indústria ou "referente a indústria", direciona para as metas da indústria!
  // CONSULTA DIRETA DE ATUALIZACAO DO BANCO (16/11/2026: Milena perguntou "Qual foi sua ultima atualizacao do banco de dados?")
  if (/ULTIMA ATUALIZACAO|ATUALIZACAO DO BANCO|QUANDO (FOI )?ATUALIZ|BANCO DE DADOS/.test(t) && B && B.env && B.env.DB) {
    try {
      const [gSt, cSt] = await Promise.all([
        B.env.DB.prepare('SELECT em, linhas, posicao FROM gerot_coleta_status ORDER BY id DESC LIMIT 1').first().catch(() => null),
        B.env.DB.prepare('SELECT lido_em, vendedores, dia FROM clube_coleta_status ORDER BY id DESC LIMIT 1').first().catch(() => null),
      ]);
      const fmtHora = (iso) => {
        if (!iso) return 'sem registro';
        const d = new Date(iso);
        return isNaN(d) ? String(iso) : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      };
      const L = ['🕒 *Última atualização das bases:*'];
      if (gSt) L.push(`• *GEROT (faturamento, carteira, meta):* ${fmtHora(gSt.em)} (${gSt.linhas || 0} linhas · ${gSt.posicao || ''})`);
      if (cSt) L.push(`• *Clube da Venda (pedidos e visitas hoje):* ${fmtHora(cSt.lido_em)} (${cSt.vendedores || 0} vendedores · dia ${cSt.dia || ''})`);
      return L.join('\n');
    } catch { }
  }
  const temCitacaoIndustria = /POR (INDUSTRIA|FORNECEDOR)|INDUSTRIAS\b|DESEMPENHO DAS INDUSTRIAS|PERFORMANCE (DAS |DE )?(VENDAS )?(POR |DAS )?INDUSTRIA|REFERENTE (A|AO)?\s*(A\s+)?(INDUSTRIA|FORNECEDOR)\b|DA INDUSTRIA|NA INDUSTRIA|\b(DURACELL|AMPARO|HEINZ|MARS|ARCOR|MARILAN|MONDELEZ|NESTLE|GAROTO|COLGATE|RED\s*BULL|MAURI|MAGUARY|EBBA|AJINOMOTO|CONDOR|BR\s*SPICE|LEAO|MEDIX|LINDT|FANTONI|STOLFI|SUPER SAUDE)\b/i.test(t);
  const ehPerguntaProdutoOuRecuperacao = /COMPRAVA|PAROU|PARARAM|DEIXOU DE COMPRAR|DEIXARAM DE COMPRAR|QUEM NAO (COMPRA|COMPROU|COMPRARAM)|NAO (COMPROU|COMPRA|COMPRARAM).*EM |PRODUTOS? (QUE )?MAIS VEND|TOP \d* ?PRODUTOS|MAIS VENDIDOS|COMPAR(E|AR)|OPORTUNIDADES?/.test(t);
  if (!ehAnaliticaExec && !ehPerguntaProdutoOuRecuperacao && (temCitacaoIndustria || (/\bMETAS?\b|KPI|PREMIA/.test(t) && /TICKET|\bMIX\b|FASEAMENTO|FASIAMENTO|FASAMENTO|RECORRENCIA|\bKPIS?\b/.test(t)) || /\bMETAS?\b|OBJETIVOS?\b/.test(t))) {
    const r = await respMetasIndustria(B, E, t, pessoa);
    if (r) return r;
  }
  // vendas item a item (produto, industria, cliente, preco, top produtos, marca propria ao vivo)
  if (ehMP) { const r = await respMarcaPropriaVivo(B, E, t); return r || respRelatorio(B, c, t); }
  if (/PRECO|QUANTO SAIU/.test(t)) { const r = await respPreco(B, E, t); if (r) return r; }
  if (/COMPRAVA|PAROU|PARARAM|DEIXOU DE COMPRAR|DEIXARAM DE COMPRAR|RECUPERACAO D|QUEM NAO (COMPRA|COMPROU|COMPRARAM)|NAO (COMPROU|COMPRA|COMPRARAM)|SEM COMPRA D[EAO]|SEM COMPRAR/.test(t)) { const r = await respRecuperacao(B, E, t); if (r) return r; }
  if (/PRODUTOS? (QUE )?MAIS VEND|TOP \d* ?PRODUTOS|\d+ PRODUTOS|QUAL PRODUTO MAIS|MAIS VENDIDOS/.test(t)) return respTopProdutos(B, E, t);
  const codCliDireto = (t.match(/\bCLIENTE\s*#?\s*(\d{3,7})\b/) || t.match(/^#(\d{3,7})\b/) || ((anteriores || []).some((a) => /CLIENTE|#\d+|HIST[OÓ]RI/i.test(String(a))) && t.match(/^\s*#?(\d{4,7})(?:\s+[A-Z]{3})?\s*$/))) ? true : false;
  const ehPerguntaCliente = codCliDireto || ((/CLIENTE|LOJA|REDE\b/.test(t) || /COMPRA D[OA]|COMPRAS D[OA]|QUANTO COMPROU|O QUE COMPROU|PEDIDOS? D[OA]|ULTIMOS? PEDIDOS?|PEDIDOS? (DELE|DELA)|HIST[OÓ]RI/.test(t)) && /COMPROU|COMPRA|ULTIMOS? PEDIDOS?|SEM COMPRAR|OFERECER|PRODUTOS D|HIST[OÓ]RI|DELE|DELA|#\d+/.test(t) && !/CLIENTES QUE|QUAIS (OS )?CLIENTES|QUEM/.test(t));
  if (ehPerguntaCliente) {
    const r = await respCliente(B, E, t, anteriores);
    if (r) return r;
    const numDigitado = (t.match(/#?(\d{3,7})\b/) || [])[1];
    if (numDigitado) {
      // 21/11/2026 (bateria real: Cristiane TBL 'quem e o cliente 07426738000164' -> 'nao encontrei'; o cliente esta no GEROT, so nao comprou no mes): historico do GEROT
      try { const { fichaClienteGerot } = await import('./respostas/gestao_gerot.js'); const fg = await fichaClienteGerot(B, E.filiais && E.filiais.length ? E.filiais : null, numDigitado); if (fg) return fg; } catch (e) { /* segue */ }
      return `🔎 Não encontrei compras para o cliente *#${numDigitado}* nas vendas deste mês em ${E.nome}. Confere se o código é esse mesmo ou me manda a Razão Social / CNPJ por escrito!`;
    }
    if (/\[IMAGEM/i.test(String(texto || ''))) return `🔎 Para eu buscar o histórico certinho desse cliente, me manda o *código dele* (ex.: #252181), *CNPJ* ou a *razão social* por escrito! Como recebi imagem/print, ainda não consigo ler o texto dentro da foto diretamente. Com o código eu puxo todas as compras na hora! 🚀`;
    return `🔎 Não identifiquei qual cliente você quer consultar. Me manda o *código* (ex.: #252181), *CNPJ* ou *nome do cliente* que eu puxo na hora!`;
  }
  if (!ehAnaliticaExec && (/COMPRA|COMPROU|COMPRARAM|VENDEU DE |VENDERAM DE |VENDEU (O|A) |VENDE DE |POSITIVACAO D[OEA]S? |(VENDE MAIS|MAIS VENDE)(?!U)(?!.*(SUPERVISOR|VENDEDOR|FILIAL|GERENTE))|EM QUANTOS CLIENTES|CLIENTES COMPRARAM|PDVS COMPRARAM|SEMANA(L|IS)|MENSA(L|IS)|DIA DA SEMANA|QUAL DIA|QUE DIA|MELHOR DIA|MES A MES|POR SEMANA|SEMANA A SEMANA|POSITIVAND|(SEGUNDA|TERCA|QUARTA|QUINTA|SEXTA|SABADO) OU /.test(t) || /\b(MONDELEZ|MARS|ARCOR|BAGLEY|CONDOR|FERRERO|NESTLE|HERSHEY|FINI|DORI|PEPSICO|KELLOGG|LACTA|DIVERSAO)\b/.test(t))) {
    const ri = await respIndustria(B, E, t, pessoa); if (ri && ri !== SEM_VENDAS) return ri;
    const rp = await respProduto(B, E, t, pessoa);
    if (rp === SEM_VENDAS || (!rp && !ri)) { const m = await respMix(B, E, t); if (m && !/^Não achei|^🧺 \*\+MIX —/.test(m)) return m; }   /* sem vendas item a item ainda: reserva = +MIX */
    if (rp) return rp;
    if (ri) return ri;
    const ind = (t.match(/\b(MONDELEZ|MARS|ARCOR|BAGLEY|CONDOR|FERRERO|NESTLE|HERSHEY|FINI|DORI|PEPSICO|KELLOGG|LACTA|DIVERSAO)\b/) || [])[1];
    if (ind) return naoVende(E, titulo(ind));   /* industria citada que a filial nao vende: dizer, nunca cair em outra resposta */
  }
  if (/CARTEIRA|A FATURAR|FATURAMENTOS?|FATURAD[OA]S? (\+|MAIS|E) (CARTEIRA|PENDENTES?)|SOMANDO|VOLUME FINANCEIRO|\bPENDENTES?\b|BLOQUEAD[OA]S?|LIBERAD[OA]S?|PEDIDOS? PENDENTES?/.test(t)) return respCarteira(B, pessoa && pessoa.tipo === 'vend' ? { ...E, nome: vn(pessoa.alvo), vend: [pessoa.alvo], rca: pessoa.alvo.rca } : E);   /* "carteira do vendedor 59" = so ele (27/10/2026, Allison) */
  if (/RITMO|NO RITMO|VAMOS BATER|DA PRA BATER|PROJECAO/.test(t)) return respRitmo(B, E);
  if (/MAIOR GAP|MAIS LONGE DA META|MAIOR BURACO|\bGAP\b/.test(t) && !pessoa) return respMaiorGap(E);
  if (/PONTOS? (FOMOS |PERDID|PENALIZ)|PENALIZAD|PERDEMOS PONTOS/.test(t)) return respPontosPerdidos(B, E);
  if (/RANKING (DOS |DE )?GERENTES|QUAL GERENTE|GERENTE (ESTA |TA )?MELHOR/.test(t)) return respRankingGerentes(E.nacional ? E : await carregaEscopo(B, { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true }));
  if (/SUPERVISOR/.test(t) && /MAIS VENDEU|MAIS VENDE|VENDEU MAIS/.test(t)) { const S = [...agrupa(E.vend.concat(E.ocultos || []), (v) => supChave(v, E.nacional))].filter(([k]) => supReal(k)).sort((a, b) => b[1].dig - a[1].dig); return [`💰 *Supervisores que mais venderam hoje — ${E.nome}* (digitado)`, ...S.slice(0, 10).map(([k, x], i) => `${i + 1}. ${supNome(k)} — ${R$(x.dig)} · ${x.ped} ped.`)].join('\n'); }
  if (/SUPERVISOR/.test(t) && /RANKING|MELHORES|POR % DA META/.test(t) && E.nacional) return respRankingSupervisores(E);
  { const fs2 = [...new Set((t.match(new RegExp(FRX.source, 'g')) || []))]; if (fs2.length >= 2 && /COMPARA|\bX\b|VERSUS|\bVS\b|CONTRA|COM /.test(t) && (c.papel === 'diretoria' || c.papel === 'ceo')) { const r = await respComparar(B, fs2); if (r) return r; } }
  if (/BATERAM (A )?META|BATEU (A )?META|ATINGIRAM (A )?META|META BATIDA/.test(t) && !pessoa) return respMetaBatida(E);
  // PREMIACAO = holerite simulado do CEVEN (RV: metas por industria, faturamento, positivacao, ticket, faseamento, mix, recorrencia). INCENTIVO = campanha de outubro
  // (110%). CHAMPIONS = Liga/Brasileirao. (Vitorio, 26/10/2026: 'premiacao vem dessa aba aqui... a champions e a liga ou brasileirao, entendeu?')
  if (/PREMIA|SALARIO|HOLERITE|\bRV\b|REMUNERA/.test(t) && !/INCENTIVO|GATILHO|110/.test(t)) return respKpisPremiacao(B, E, t, pessoa);
  if (/\bAS\b/.test(t) && /RANKING|VENCEDOR|LIGA|PONTOS/.test(t)) return respLigaAs(B, E, pessoa);
  if (/LIGA (DO |DOS |DA )?AS\b|LIGA DO ATACADO/.test(t) || (pessoa && pessoa.tipo === 'vend' && /^(AS|PET AS)$/.test(pessoa.alvo.canal) && /LIGA|PONTOS|POSICAO|CHAMPIONS/.test(t))) return respLigaAs(B, E, pessoa);
  if (/LIGA|CHAMPION|CHMAPION|CHAMPIOS|CAMPIONS|CHAMPI|CLASSIFICA|TABELA|POSICAO|PONTOS|PONTUACAO|COLOCAD|COLOCACAO|BRASILEIRAO/.test(t) && !(/POSITIVA|FATURA/.test(t) && /RANKING|POR VENDEDOR|ABERTA/.test(t))) return respLiga(B, E, pessoa && pessoa.tipo === 'vend' ? pessoa.alvo : null, t);
  if (/FALTA(M)? (SER )?VISITA|NAO (FOI |FORAM )?VISITAD|AINDA (NAO )?(FORAM )?VISITAD|CLIENTES? (EM )?ABERTO|PENDENTES? (DE |NA )?(VISITA|ROTA)|SEM VISITA AINDA|CLIENTES? (NA|DA) ROTA|FALTA VISITAR|FALTAM VISITAR|QUEM FALTA VISITAR/.test(t)) return respAVisitar(E, pessoa);
  if (pessoa && pessoa.tipo === 'sup' && /ZERAD|ZEROU|SEM PEDIDO/.test(t)) return respZerados({ ...E, nome: 'Equipe ' + nome2(pessoa.alvo.nome), vend: E.vend.filter((v) => v.supervisor === pessoa.alvo.nome && v.filial === pessoa.alvo.filial) }, B);
  if (pessoa && pessoa.tipo === 'sup' && /MAIS VENDEU|MAIS VENDE/.test(t)) pessoa = null;
  if (pessoa) {
    if (pessoa.outroSupervisor && c.papel === 'supervisor') {
      const nome = nome2(c.nome);
      const equipe = c.supervisor ? `Equipe ${nome2(c.supervisor)}` : 'sua equipe';
      const supDono = pessoa.alvo.supervisor ? `à equipe de ${nome2(pessoa.alvo.supervisor)}${pessoa.alvo.supCod ? ' (sup. ' + pessoa.alvo.supCod + ')' : ''}` : (pessoa.alvo.supCod ? `ao supervisor ${pessoa.alvo.supCod}` : 'a outro supervisor');
      return [
        `Olá, ${nome}! 👋`,
        '',
        `O vendedor *${pessoa.alvo.rca} - ${pessoa.alvo.nome}* pertence ${supDono} e não faz parte da sua equipe (*${equipe}*). Como supervisor, seu acesso no Jota é focado nos vendedores do seu time. _Você vê só a sua equipe na filial ${c.filial || ''}; outras filiais são com a diretoria._`,
        '',
        `Posso te mostrar qualquer vendedor da sua equipe! Peça *"vendedores"* para ver a sua lista completa ou me diga o nome/código de alguém do seu time.`
      ].join('\n');
    }
    const amb = pessoa.empate.length > 1 ? `\n\n_Achei mais de um: ${pessoa.empate.slice(0, 5).map((x) => titulo(x.nome) + ' ' + x.filial).join(' · ')}. Mande o nome completo se não for este._` : '';
    if (pessoa.tipo === 'sup') {
      if (/POR VENDEDOR|ABRE|ABRIR|EQUIPE|TIME|HOJE|DIA/.test(t)) {
        const vendsEq = E.vend.filter((v) => v.supervisor === pessoa.alvo.nome && (!pessoa.alvo.filial || v.filial === pessoa.alvo.filial));
        if (vendsEq.length) {
          return (await respDiaEquipe(B, { ...E, nome: 'Equipe ' + nome2(pessoa.alvo.nome), supervisor: pessoa.alvo.nome, vend: vendsEq, ocultos: [] })) + amb;
        }
      }
      return respSupervisor(E, pessoa.alvo) + amb;
    }
    // 09/12/2026 (Joseanne TCA 408: "como esta as minha positivacoes?" recebia o resumo inteiro): pediu positivacao = so a positivacao dele
    if (/POSITIV/.test(t) && !/INDUSTRI|MARCA|FORNECED|RECORR|MES PASSADO|ANTERIOR|EQUIPE|TIME/.test(t)) { const r = await respPositivacao(B, { ...E, vend: [pessoa.alvo] }); if (r) return r + amb; }
    return (await respVendedor(B, E, pessoa.alvo)) + amb;
  }
  if (/VISITAD\w* SEM COMPRA|VISITOU E NAO COMPR|30 DIAS SEM COMPRA/.test(t)) { const { respVisitadosSemCompra } = await import('./respostas/rota.js'); return respVisitadosSemCompra(E, B); }
  if (!ehAnaliticaExec && /ZERAD|ZEROU|SEM PEDIDO|SEM VENDA|NAO VENDEU|NAO VENDERAM|NINGUEM VENDEU/.test(t)) return respZerados(E, B);
  if (/POSITIV/.test(t) && /QUANTOS|QUANTO/.test(t) && !/110/.test(t)) return respPositivacao(B, E);
  // PEDIDO POR NUMERO (Ivayr/TCA, 26/10/2026: "ja faturou o pedido 1190000030" -> recebeu o resumo da equipe). O numero/status do pedido ainda NAO esta na base (D1);
  // fica no banco do Data Lake, que esta sendo levado para o D1. Ate la: diz a verdade e registra o pedido para a diretoria.
  // 16/11/2026: numero sozinho (ex.: '530001089') = o pedido
  if (/PEDIDO\D{0,12}\d{7,}|\b\d{9,11}\b.{0,20}(FATUROU|FATURADO|STATUS)|^\W*\d{9,11}\W*$/.test(t)) { const rp = await respPedidoNumero(B, E, t); if (rp && rp.includes('não está na base')) { try { await B.registraPedido('pedido_por_numero', texto, c.nome, c); } catch (e) { } } if (rp) return rp; }
  // CEO, 26/10/2026: "quantos clientes a Triunfante ja vendeu esse mes de outubro" caiu no "hoje" -> clientes que compraram no mes = positivacao do mes
  if (/QUANTOS CLIENTES|CLIENTES (JA )?(COMPRARAM|POSITIVAD|ATENDID)|CLIENTES? (QUE )?(A \w+ )?(JA )?(VENDEU|VENDEMOS|VENDERAM)/.test(t) && !/PRODUTO|SKU|INDUSTRIA|PAROU|NAO COMPR|SEM COMPR/.test(t)) return respPositivacao(B, E);
  if (/QUANTO FALTA|FALTA (PARA|PRA|BATER)|\bFALTA\b|POR DIA UTIL|\bMN\b|PRECISA (VENDER|FATURAR)|POR DIA PRA|COMO BATER|BATER A META/.test(t)) return respFalta(B, E);
  if (/RANKING|MELHOR|PIOR|\bTOP\b|DESTAQUE|MAIS ATRAS|QUEM (ESTA|TA) (BEM|MAL)/.test(t)) {
    // "piores vendedores E supervisores" (26/10/2026: so vinham vendedores): junta o ranking de supervisores
    if (/SUPERVIS/.test(t) && /VENDEDOR/.test(t)) return [await respRanking(E, t), respRankingSupervisores(E)].filter(Boolean).join('\n\n');
    return respRanking(E, t);
  }
  if (/VISIT|EFICACIA|EFICIENCIA|ROTEIRO|CHECK.?IN/.test(t) && !/ACUMULADO|DIGITAD/.test(t)) return respVisitas(E);
  if (/POSITIVA/.test(t) && /POR VENDEDOR|RANKING|ABERTA POR|MELHORES|PIORES|TOP/.test(t)) return respRanking(E, t);
  if (/POSITIVA/.test(t)) return respPositivacao(B, E);
  if (/COMO (ESTA|TA|VAI|ESTAMOS|ANDA)|RESUMO|RESULTADO|PANORAMA|STATUS|GERAL|SITUACAO/.test(t) && !/ACUMULADO|DIGITAD/.test(t)) return respResumo(B, E);
  // Alex, 31/10/2026: "atualizacao do meu time pra este fechamento de Outubro" recebeu o digitado do dia; acumulado e fechamento do mes = resumo do mes
  if (/ACUMULAD|FECHAMENTO (D[EO] |DESSE |DESTE )?(MES|JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)/.test(t) && !/HOJE|\bHJ\b|DIGITAD/.test(t)) return respResumo(B, E);
  if (!ehAnaliticaExec && /HOJE|\bHJ\b|ACUMULADO|DIGITAD|PEDIDOS?\b|TICKET|VENDEU|VENDERAM|\bDIA\b|ROTA|VAREJO|\bAGORA\b|\bATUALIZAD/.test(t)) return respHoje(B, E, t);
  if (/QUEM COBRAR|PLANO DO DIA|O QUE (EU )?FACO|ONDE ATACAR/.test(t)) return respFalta(B, E);
  if (/SUPERVIS/.test(t) && /PIOR|PRA BAIXO|PARA BAIXO|ATRAS|PUXANDO|MAL\b/.test(t)) { const S = [...agrupa(E.vend.concat(E.ocultos || []), (v) => supChave(v, E.nacional))].filter(([k]) => supReal(k) && !/^VAGO/.test(k)).filter(([, x]) => x.meta > 0).sort((a, b) => (a[1].pct ?? 999) - (b[1].pct ?? 999)); if (S.length) { const [k, x] = S[0]; return [`🔻 *Quem está puxando ${E.nome} para baixo:* ${supNome(k)} — *${pctTxt(x.pct)}* da meta (fat. ${R$(x.fat)} de ${R$(x.meta)}, pend. ${R$(x.pend)})`, '', '*Os mais atrás:*', ...S.slice(0, 4).map(([k2, y], i) => `${i + 1}. ${supNome(k2)} — ${pctTxt(y.pct)} · gap ${R$(Math.max(0, y.meta - y.fat - y.pend))}`), '', SUGESTAO + `sentar hoje com ${supNome(k)} e abrir vendedor por vendedor (peça "supervisor ${supNome(k).split(' ')[0]}").`].join('\n'); } }
  if (/SUPERVIS|POR EQUIPE|ABERT|POR GERENTE/.test(t)) return respPorSupervisor(E);
  if (!ehAnaliticaExec && !ehReclamacaoMsg && (fm || /BRASIL|TODAS|NACIONAL|REDE|FILIAIS|QUAL FILIAL/.test(t))) { const r = await respResumo(B, E); const resto = t.split(/[^A-Z0-9]+/).filter((w) => w.length > 2 && !PAL.has(w) && !FILIAIS.includes(w) && !/^(BRASIL|TODAS|NACIONAL|REDE|FILIAIS|FILIAL|QUAL)$/.test(w)); return resto.length >= 2 ? fraca(r) : r; }
  return null;
}

// pergunta livre: IA gratuita com o resumo do escopo (nunca inventar)
// ESCOPO DE QUEM PERGUNTA (um lugar so): gerente = filial/grupo; supervisor = equipe; vendedor = ele; diretoria = Brasil ou a filial citada
// pessoa citada (vendedor/supervisor) -> a pergunta de meta e sobre ela, nao sobre o escopo
const pessoa0 = (E, t) => { const p = achaPessoa(E, t); return p && p.tipo === 'vend' ? p : null; };
export function escopoDoContato(c, fm) {
  const preso = (c.papel === 'gerente' || c.papel === 'supervisor' || c.papel === 'vendedor') && c.filial;
  const fil = preso ? c.filial : fm ? fm[1] : null;
  return { preso, fil, grupo: preso ? c.grupo || null : null, supervisor: c.papel === 'supervisor' ? c.supervisor || c.nome : null, rcaV: c.papel === 'vendedor' ? String(c.rca) : null };
}
export async function respondeIA(env, B, c, texto, historico) {
  if (!env.AI && !env.GEMINI_API_KEY && !env.GOOGLE_AI_KEY) return null;
  // VENDEDOR PJ (30/11/2026): a IA tambem nao fala de remuneracao, rota, visita ou prospeccao com ele
  if (c && c.papel === 'vendedor') { try { const pj = c.pj !== undefined ? c.pj : !!(c.rca && await env.DB.prepare('SELECT 1 FROM vendedor_pj WHERE ativo = 1 AND filial = ? AND rca = ?').bind(String(c.filial || ''), Number(String(c.rca).replace(/\D/g, ''))).first()); if (pj) { const { PJ_TEXTO_BLOQ, PJ_MSG } = await import('./respostas/liga_mix.js'); if (PJ_TEXTO_BLOQ.test(sem(String(texto || '')))) return PJ_MSG; } } catch (e) { /* segue */ } }
  const t = sem(texto); const fm = t.match(FRX);
  const ec = escopoDoContato(c, fm);
  const escIA = ec.rcaV ? { nome: nome2(c.nome) + ' (RCA ' + ec.rcaV + ')', filiais: [ec.fil], grupo: null, supervisor: null, rca: ec.rcaV, nacional: false }
    : ec.fil ? { nome: ec.supervisor ? 'Equipe ' + nome2(ec.supervisor) + ' (' + ec.fil + ')' : ec.fil + (ec.grupo ? ' · ' + titulo(ec.grupo) : ''), filiais: [ec.fil], grupo: ec.supervisor ? null : ec.grupo, supervisor: ec.supervisor, nacional: false } : { nome: 'Brasil', filiais: FILIAIS, grupo: null, nacional: true };

  const fonteIA = (base) => [base, texto, ...(historico || []).map((h) => h.content), hojeSP().split('-').reverse().join('/').slice(0, 5)].join('\n');
  let escopoCarregado = null;
  try { escopoCarregado = await carregaEscopo(B, escIA); } catch (e) { }

  let baseResumo = 'sem dado', baseHoje = '', baseFalta = '', baseSup = '', baseLiga = '';
  if (escopoCarregado) {
    try { baseResumo = await respResumo(B, escopoCarregado); } catch (e) { }
    try { baseHoje = await respHoje(B, escopoCarregado, 'HOJE'); } catch (e) { }
    try { baseFalta = await respFalta(B, escopoCarregado); } catch (e) { }
    try { baseSup = await respPorSupervisor(escopoCarregado); } catch (e) { }
    try { baseLiga = await respLiga(B, escopoCarregado, null, 'LIGA'); } catch (e) { }
  }

  const ehExecutivo = c.papel === 'diretoria' || c.papel === 'ceo' || c.papel === 'gerente' || c.papel === 'admin';

  // Analista Sênior (Multi-IA) plugado para todos os cargos, sempre restrito ao escopo (escIA) de quem perguntou
  {
    let baseFaltaPos = '';
    if (ehExecutivo && ec.fil) try { baseFaltaPos = String(await Promise.race([respostaPronta(B, c, `quem falta positivar em ${ec.fil}`, []), new Promise((ok) => setTimeout(() => ok(''), 8000))]) || ''); } catch (e) { }
    const dossieBase = [
      baseFaltaPos ? `=== CLIENTES DA CARTEIRA SEM COMPRA NO MÊS, POR VENDEDOR (roteiro do mês; é outra conta, não é a positivação do painel) ===\n${baseFaltaPos}` : '',
      `=== RESUMO DO MÊS (${escIA.nome}) ===\n${baseResumo}`,
      baseHoje ? `=== RESULTADO DE HOJE / ROTA ===\n${baseHoje}` : '',
      baseFalta ? `=== RITMO E QUANTO FALTA PRA META ===\n${baseFalta}` : '',
      baseSup && !ec.rcaV ? `=== ABERTURA POR SUPERVISOR / EQUIPE ===\n${baseSup}` : '',
      baseLiga ? `=== LIGA / CHAMPIONS TRIUNFANTE ===\n${baseLiga}` : ''
    ].filter(Boolean).join('\n\n').slice(0, 12000);

    const dossieComplementar = [
      baseFaltaPos ? `=== CLIENTES DA CARTEIRA SEM COMPRA NO MÊS, POR VENDEDOR ===\n${baseFaltaPos}` : '',
      baseHoje ? `=== RESULTADO DE HOJE / ROTA ===\n${baseHoje}` : '',
      baseLiga ? `=== LIGA / CHAMPIONS TRIUNFANTE ===\n${baseLiga}` : ''
    ].filter(Boolean).join('\n\n').slice(0, 6000);

    try {
      const senior = await respondeAnalistaSenior({
        env, B, c, texto, historico, escIA, dossieBase, dossieComplementar, fonteIA
      });
      if (senior && senior.texto) return senior.texto;
    } catch (e) { }
  }

  if (ehExecutivo) {
    let baseFaltaPos = '';
    if (ec.fil) try { baseFaltaPos = String(await Promise.race([respostaPronta(B, c, `quem falta positivar em ${ec.fil}`, []), new Promise((ok) => setTimeout(() => ok(''), 8000))]) || ''); } catch (e) { }
    const dossieExecutivo = [
      baseFaltaPos ? `=== CLIENTES DA CARTEIRA SEM COMPRA NO MÊS, POR VENDEDOR (roteiro do mês; é outra conta, não é a positivação do painel) ===\n${baseFaltaPos}` : '',
      `=== RESUMO DO MÊS (${escIA.nome}) ===\n${baseResumo}`,
      baseHoje ? `=== RESULTADO DE HOJE / ROTA ===\n${baseHoje}` : '',
      baseFalta ? `=== RITMO E QUANTO FALTA PRA META ===\n${baseFalta}` : '',
      baseSup ? `=== ABERTURA POR SUPERVISOR / EQUIPE ===\n${baseSup}` : '',
      baseLiga ? `=== LIGA / CHAMPIONS TRIUNFANTE ===\n${baseLiga}` : ''
    ].filter(Boolean).join('\n\n').slice(0, 12000);

    const sysExec = `Você é o JOTA ⚽, Estrategista e Diretor Comercial Inteligente do Grupo Triunfante (+MIX & CEVEN).
Quem está conversando com você agora é um EXECUTIVO: ${titulo(c.nome)} (Cargo: ${c.papel.toUpperCase()}${c.filial ? ' — Filial ' + c.filial : ' — Visão Nacional Brasil 11 Filiais'}${c.grupo ? ' · Grupo ' + c.grupo : ''}).

SUA MISSÃO COM GERENTES, DIRETORIA E CEO:
1. Você é uma IA Generativa REAL, consultiva, analítica e estratégica. Responda a QUALQUER pergunta que o executivo fizer — especialmente sobre estratégia comercial, onde atacar, diagnóstico de queda, plano de ação para bater meta, priorização de equipes/supervisores, positivação, faturamento, mix, rotas ou gestão de vendas.
2. Raciocine em cima do DOSSIÊ DE DADOS REAIS abaixo e responda exatamente o que foi perguntado com inteligência comercial de alto nível. Se um dado necessário não estiver no dossiê, diga claramente qual falta e responda com o que existe; nunca o preencha com suposição.
Agora é ${hojeSP().split('-').reverse().join('/')}, ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false })}h em Brasília: use o cumprimento certo para essa hora. Negrito só em títulos e números-chave, nunca na frase inteira.
3. Use APENAS os números reais presentes no dossiê abaixo (nunca invente números ou clientes fictícios), mas faça diagnósticos, cruzamentos, cálculos de gap, alavancas táticas e recomendações estratégicas profundas para ajudar na tomada de decisão.
4. Faturado e Pendente devem ser analisados com clareza.
5. Formatação para WhatsApp: use *negrito* com UM asterisco, tópicos claros e objetivos (pode usar até 25–35 linhas quando a pergunta pedir estratégia ou análise detalhada). Termine com "🎯 *Plano de Ação Recomendado:*" com ações práticas imediatas.

DOSSIÊ DE DADOS EM TEMPO REAL (${escIA.nome}):
${dossieExecutivo}`;

    // Tenta Gemini se houver chave configurada no ambiente ou D1
    let apiKey = env?.GEMINI_API_KEY || env?.GOOGLE_AI_KEY;
    if (!apiKey && env?.DB) {
      try {
        const row = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'gemini_api_key'").first();
        if (row && row.valor) apiKey = row.valor;
      } catch (e) { }
    }
    if (apiKey) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
        const histTxt = (historico || []).map((h) => `${h.role === 'user' ? 'Executivo' : 'Jota'}: ${h.content}`).join('\n');
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${sysExec}\n\n${histTxt ? '--- HISTÓRICO RECENTE ---\n' + histTxt + '\n\n' : ''}--- PERGUNTA ATUAL DO EXECUTIVO ---\n"${texto}"` }] }],
            // o "pensar" do Gemini 2.5 consome este limite: com 1400 a resposta saiu cortada ("clientes que falt", Vitorio, 31/10/2026)
            generationConfig: { temperature: 0.25, maxOutputTokens: 6000, thinkingConfig: { thinkingBudget: 1024 } }
          })
        });
        if (res.ok) {
          const data = await res.json();
          const cand = data?.candidates?.[0];
          const txtG = (cand?.content?.parts || []).map((p) => p.text || '').join('');
          if (txtG && cand.finishReason !== 'MAX_TOKENS' && confereIA(txtG, fonteIA(dossieExecutivo)).ok) return txtG.trim().replace(/\*\*/g, '*').replace(/^#+\s*/gm, '');
        }
      } catch (e) { }
    }

    if (env?.AI) {
      try {
        const r = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
          messages: [{ role: 'system', content: sysExec }, ...(historico || []), { role: 'user', content: texto }],
          max_tokens: 1300,
          temperature: 0.25
        });
        const s = String((r && (r.response || r.result)) || '').trim().replace(/\*\*/g, '*').replace(/^#+\s*/gm, '');
        if (s && confereIA(s, fonteIA(dossieExecutivo)).ok) return s;
      } catch (e) { }
    }
  }

  const sys = `Você é o JOTA, o assistente do +MIX da Triunfante no WhatsApp: colega de vendas animado e direto, que usa a linguagem do futebol da Champions Triunfante quando cabe. Responde em português do Brasil como um gerente comercial experiente.
Quem fala com você: ${titulo(c.nome)}, ${c.papel}${c.filial ? ' da filial ' + c.filial : ' (diretoria nacional: sem filial citada = Brasil todo)'}${c.grupo ? ', grupo ' + c.grupo : ''}.
REGRAS: use SÓ os números do RESUMO abaixo, exatamente como estão; nunca invente, estime ou projete; sem o dado, diga que não tem e sugira uma pergunta que o Jota responde (ex.: "hoje", "zerados", "por supervisor", "vendedor Nome", "falta", "liga", "+mix", "quem compra Oreo", "compromisso", "devoluções", "pênaltis").
NUNCA prometa o que você não faz: você NÃO é programável, NÃO envia relatório automático, NÃO muda equipe nem cadastro, NÃO "vai considerar" nada; se pedirem isso, diga que anotou e que a diretoria decide. Nunca mostre dado de fora da equipe/filial de quem pergunta. Cobrança (Liga, eficácia, zerados) = só varejo de campo; para mostrar roteiro e clientes, todos os canais. Faturado e pendente sempre separados. Formato WhatsApp: *negrito* com UM asterisco; no máximo 12 linhas; termine com "🎯 *Sugestão do Jota:*" e UMA ação concreta.
RESUMO: ${baseResumo.slice(0, 6000)}`;
  try { const r = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages: [{ role: 'system', content: sys }, ...historico, { role: 'user', content: texto }], max_tokens: 700 }); const s = String((r && (r.response || r.result)) || '').trim().replace(/\*\*/g, '*').replace(/^#+\s*/gm, ''); return s && confereIA(s, fonteIA(baseResumo)).ok ? s : null; } catch (e) { return null; }
}
