// =========================================================================
// FICHA DO ARQUIVO: functions/api/whatsapp/bot.js   (POST /api/whatsapp/bot?k=<BOT_WEBHOOK_KEY>)
// O QUE É: o JOTA, assistente do +MIX no WhatsApp (Vitorio, 22/10/2026: "o pessoal interagir com o +MIX: o gerente de TPH manda msg e interage com os dados da filial dele;
//          conversa natural e fluida, e alem do que perguntam nos tambem sugerimos coisas").
// FLUXO:   Evolution (numero Mais Mix Triunfante) -> webhook MESSAGES_UPSERT -> aqui.
//          1) confere a chave do webhook; ignora grupo, status e mensagem enviada pelo proprio numero
//          2) identifica QUEM mandou pelo celular (tabela bot_contatos no D1: nome, papel, filial, grupo). Numero desconhecido: nao responde nada.
//          3) entende a pergunta (respostas MONTADAS PELO CODIGO com os numeros da base = sem erro de conta); so a pergunta livre vai para a IA gratuita (Workers AI).
// ESCOPO (Vitorio, 22/10/2026: "eu sou nacional! se eu nao pergunto de uma filial especifica, vc precisa me dar todas"):
//          gerente = sempre a filial dele (e so o grupo dele em TPH/MCD); diretoria = a filial citada NA MENSAGEM, senao o BRASIL inteiro (11 filiais).
// ROTA = VAREJO (Vitorio, 22/10/2026): "vendedores de rota", visitas, eficacia e zerados contam so o varejo de campo (VJ, PET VJ, FARMA, ESP).
//          Totais de dinheiro (faturado, pendente, digitado, pedidos) somam todos.
// FONTES (mesma base da TV, nunca o CEVEN direto): /api/saude, /api/central-snapshot, /api/tv-mostra (Gestao de Equipe), /api/brasileirao-lances,
//          /api/tv-supervisores, dados_brasileirao.json (Liga), dados_mix.json (+MIX). Conhecimento: MAIS_MIX/JOTA/CONHECIMENTO.md.
// SEGREDOS (Cloudflare Pages, nunca no codigo): EVO_URL, EVO_KEY, EVO_INSTANCE, BOT_WEBHOOK_KEY.
// REGRA: nunca inventar nem estimar. Sem dado = "sem dado". Pertence ao Projeto B (WhatsApp), autorizado pelo Vitorio em 22/10/2026.
// =========================================================================
// DIVIDIDO EM 25/10/2026 (Vitório: "o arquivo do JOTA está grande demais... qual a solução?"): este arquivo só recebe a mensagem;
//   entender e responder ficam em functions/_lib/jota/ (um arquivo por assunto). Prova de que nada mudou: testes/jota_igualdade.mjs.
// =========================================================================
import R from '../../../public/regras.js'; // antiban: pausa humana entre envios
import { FILIAIS, enviar, enviarImagem, hojeSP, sem, so, tabelas, titulo, variantes } from '../../_lib/jota/base.js';
import { respondeIA, respostaPronta } from '../../_lib/jota/entende.js';
import { entendePorIA } from '../../_lib/jota/entende_ia.js';
import { fichaPorIA, perguntaPadrao } from '../../_lib/jota/motor_ficha.js';
import { aceitaTraducao } from '../../_lib/jota/base.js';
import { criaBase } from '../../_lib/jota/fontes.js';
import { RECLAMACAO, cadastraPorCodigo, ehSaudacao, enviarFigurinha, figurinhaPara, humaniza, primeiroNome, respSaudacao, TODAS_FIGURINHAS, transcreveAudio, varia } from '../../_lib/jota/persona.js';
import { respAjuda } from '../../_lib/jota/respostas/liga_mix.js';
import { respClientesDia } from '../../_lib/jota/respostas/rota.js';

function podeUsarIAPraEstrategia(papel, texto) {
  const papelOk = ['diretoria', 'ceo', 'gerente', 'supervisor', 'vendedor', 'admin'].includes(String(papel || '').toLowerCase());
  return papelOk && /\b(ESTRATEG(IA|ICO|ICA|IAS)|PLANO DE ACAO|PLANO COMERCIAL|COMO (PODEMOS|DEVEMOS|VAMOS|EU POSSO|FAZER PARA) (MELHORAR|RECUPERAR|VIRAR|AUMENTAR|CRESCER|ACELERAR|DESTRAVAR|REVERTER|BATER)|ONDE (DEVEMOS|PODEMOS|PRECISAMOS) (FOCAR|ATACAR|ATUAR|MELHORAR)|QUAL (A MELHOR|SUA) (ESTRATEGIA|SUGESTAO|RECOMENDACAO|IDEIA|OPINIAO|ANALISE)|ME D[AE] UMA (SUGESTAO|IDEIA|ESTRATEGIA|ANALISE|ORIENTACAO)|O QUE VOCE (ACHA|SUGERE|RECOMENDA|PENSA|INDICARIA|FARIA)|POR QUE (CAIU|ESTAMOS ABAIXO|NAO ESTAMOS BATENDO)|DIAGNOSTICO|CONSULTORIA|GARGALO|PONTOS? FRACOS?|PONTOS? FORTES?|ANALISE (EXECUTIVA|ESTRATEGICA|CRITICA))\b/i.test(sem(texto));   // 21/11/2026 (auditoria): MARGEM, DESCONTO, BONIFICACAO e CORTES sairam daqui — tem resposta pronta pelo GEROT; a IA respondia 'nao disponivel'
}

import { respGerotIndustria } from '../../_lib/jota/respostas/gerot_industria.js';   // industria = GEROT (09/11/2026; o antigo gerot_inteligencia.js casava a industria errada)

// REPROCESSO (11/11/2026): responde 'ok' na hora para o cron e termina a resposta em segundo plano (waitUntil), para nao ser cortado de novo pelo tempo da conexao
export async function onRequestPost(ctx) {
  const u0 = new URL(ctx.request.url);
  if (u0.searchParams.get('reproc') && ctx.waitUntil && ctx.env.BOT_WEBHOOK_KEY && u0.searchParams.get('k') === ctx.env.BOT_WEBHOOK_KEY) { ctx.waitUntil(trataMensagem(ctx).catch(() => null)); return new Response('ok (reproc em andamento)'); }
  return trataMensagem(ctx);
}
async function trataMensagem({ request, env }) {
  const u = new URL(request.url);
  if (!env.BOT_WEBHOOK_KEY || u.searchParams.get('k') !== env.BOT_WEBHOOK_KEY) return new Response('nao autorizado', { status: 401 });
  let ev; try { ev = await request.json(); } catch { return new Response('ok'); }
  const d = ev && ev.data;
  if (!d || !d.key || d.key.fromMe) return new Response('ok');
  const jid = String(d.key.remoteJid || '');
  const seco = u.searchParams.get('seco') === '1';
  // REPROCESSO (11/11/2026, Rodrigo/API 12h56 e Rudinei 12h13 sem resposta e sem erro): a espera de 20 s + o momento da equipe passavam do tempo da conexao
  // do webhook e a Cloudflare cortava o processamento em silencio. O cron-varredura-central chama ?reproc=<id da mensagem 'in'> para quem ficou sem resposta:
  // usa a mensagem ja gravada (nao grava de novo), sem a espera de 20 s. Continua sendo so RESPOSTA a quem escreveu (cotaEnvio: ultimos 15 min).
  const reprocId = !seco && Number(u.searchParams.get('reproc')) > 0 ? Number(u.searchParams.get('reproc')) : null;

  // 30/10/2026: MONITORAMENTO DE GRUPOS (ex.: Projeto Locomotiva). O Jota registra o histórico de mensagens dos grupos no Inbox (/contatos),
  // mas permanece em modo silencioso (não responde automaticamente dentro do grupo enquanto as regras de envio não forem ativadas).
  if (jid.endsWith('@g.us')) {
    const msgIdGrp = d.key && d.key.id;
    let txtGrp = String((d.message && (d.message.conversation || (d.message.extendedTextMessage && d.message.extendedTextMessage.text) || (d.message.imageMessage && d.message.imageMessage.caption))) || '').trim();
    if (!txtGrp && d.message && (d.message.audioMessage || d.message.pttMessage)) txtGrp = '[🎙️ Áudio enviado no grupo]';
    if (!txtGrp && d.message && d.message.imageMessage) txtGrp = '[📸 Imagem enviada no grupo]';
    if (!txtGrp && d.message && d.message.stickerMessage) txtGrp = '[🎨 Figurinha no grupo]';
    if (!txtGrp) return new Response('ok (grupo sem texto)');
    try {
      await tabelas(env.DB);
      if (msgIdGrp) {
        const dup = await env.DB.prepare("SELECT id FROM bot_msgs WHERE msg_id = ? AND quando >= datetime('now', '-5 minutes') LIMIT 1").bind(msgIdGrp).first();
        if (dup) return new Response('ok (grupo dup)');
      }
      const partRaw = String(d.key.participant || d.key.senderPn || d.participant || '').split('@')[0];
      const partCel = so(partRaw);
      let autorNome = d.pushName || partCel || 'Participante';
      if (partCel && partCel.startsWith('55')) {
        const vsP = variantes(partCel);
        const cPart = await env.DB.prepare(`SELECT nome, papel, filial FROM bot_contatos WHERE celular IN (${vsP.map(() => '?').join(',')}) LIMIT 1`).bind(...vsP).first();
        if (cPart && cPart.nome) autorNome = `${titulo(cPart.nome)}${cPart.papel ? ' (' + cPart.papel + ')' : ''}`;
      }
      const cGrp = await env.DB.prepare('SELECT nome FROM bot_contatos WHERE celular = ? LIMIT 1').bind(jid).first();
      const nomeGrupo = (cGrp && cGrp.nome) || d.groupSubject || d.subject || 'Grupo WhatsApp';
      await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, msg_id, tipo) VALUES (?,?,?,?,?,?)')
        .bind(jid, nomeGrupo, 'in', `👤 ${autorNome}: ${txtGrp}`.slice(0, 2000), msgIdGrp || null, 'grupo_msg').run();
    } catch (e) {}
    return new Response('ok (grupo monitorado)');
  }

  // 25/10/2026: mensagens chegam tambem como "@lid" (identificador anonimo do WhatsApp). Antes eram DESCARTADAS sem gravar (supervisores que escreveram ficaram sem resposta).
  // O telefone real vem em key.senderPn / key.remoteJidAlt (Evolution v2). Status e canal continuam ignorados.
  if (!/@(s\.whatsapp\.net|lid)$/.test(jid)) return new Response('ok');

  // DEDUPLICAÇÃO DE MENSAGENS (28/10/2026): o Evolution envia webhook duplicado (ex.: uma via JID normal e outra via @lid 8s depois).
  // Se o msg_id já foi recebido nos últimos 5 minutos, ignora imediatamente para não responder 2 vezes nem bugar o usuário.
  const msgId = d.key && d.key.id;
  if (msgId && !seco && !reprocId) {
    try {
      const ja = await env.DB.prepare("SELECT id FROM bot_msgs WHERE msg_id = ? AND quando >= datetime('now', '-5 minutes') LIMIT 1").bind(msgId).first();
      if (ja) return new Response('ok (duplicada)');
    } catch (e) {}
  }

  const jidTel = jid.endsWith('@lid') ? String(d.key.senderPn || d.key.remoteJidAlt || d.key.participantPn || d.senderPn || d.participant || '') : jid;
  let destino = jidTel ? jidTel.split('@')[0] : jid;   /* para responder: telefone, ou o proprio @lid se o telefone nao vier */
  let texto = String((d.message && (d.message.conversation || (d.message.extendedTextMessage && d.message.extendedTextMessage.text) || (d.message.imageMessage && d.message.imageMessage.caption))) || '').trim();
  let audio = null;
  const ehSticker = !texto && d.message && d.message.stickerMessage;
  const ehImagem = !texto && d.message && d.message.imageMessage;
  if (!texto && d.message && (d.message.audioMessage || d.message.pttMessage)) { audio = await transcreveAudio(env, d); if (audio && audio.texto) texto = audio.texto; }
  if (ehSticker) texto = '[figurinha recebida]';
  if (ehImagem && !texto) {
    texto = '[imagem recebida sem legenda]';
  }
  if (!texto && !audio && !ehSticker) return new Response('ok');
  let cel = so(seco && u.searchParams.get('como') ? u.searchParams.get('como') : (jidTel || jid).split('@')[0]);

  // Se cel ainda for um @lid anônimo (não tem DDI 55 ou tem > 13 dígitos): tenta mapear pelo histórico recente de msg_id ou perfil
  if (jid.endsWith('@lid') && (!cel.startsWith('55') || cel.length > 13)) {
    try {
      const mapped = await env.DB.prepare("SELECT celular FROM bot_msgs WHERE msg_id = ? AND celular LIKE '55%' LIMIT 1").bind(msgId || '').first();
      if (mapped && mapped.celular) { cel = mapped.celular; destino = mapped.celular; }
    } catch (e) {}
  }

  await tabelas(env.DB);
  const vs = variantes(cel);
  const c = await env.DB.prepare(`SELECT * FROM bot_contatos WHERE ativo = 1 AND celular IN (${vs.map(() => '?').join(',')}) LIMIT 1`).bind(...vs).first();
  if (c && c.celular) { cel = c.celular; destino = c.celular; }
  // SUSPENSO (Vitorio, 09/11/2026): vendedor que nao confirmou SIM (salvar o Jota). SIM reativa na hora; outra mensagem = aviso, no maximo 1x por dia.
  if (!c && !seco) {
    const sus = await env.DB.prepare(`SELECT * FROM bot_contatos WHERE situacao = 'suspenso' AND celular IN (${vs.map(() => '?').join(',')}) LIMIT 1`).bind(...vs).first().catch(() => null);
    if (sus) {
      const t0 = String(texto || '').trim();
      await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, msg_id) VALUES (?,?,?,?,?)').bind(sus.celular, sus.nome, 'in', t0.slice(0, 2000), d.key.id || null).run().catch(() => {});
      if (/^\W*(SIM|SALVEI|SALVO|J[AÁ] SALVEI|SIM,? (J[AÁ] )?SALVEI|CONFIRMADO)\W*$/i.test(t0)) {
        await env.DB.prepare("UPDATE bot_contatos SET ativo = 1, situacao = 'ativo', salvou_jota = COALESCE(salvou_jota, datetime('now')), atualizado_em = CURRENT_TIMESTAMP WHERE celular = ?").bind(sus.celular).run();
        const ok1 = `✅ Obrigado, *${titulo(String(sus.nome || '').split(' ')[0])}*! Contato confirmado e acesso ao *Jota* reativado. Pode me perguntar o que precisar. ⚽`;
        const e1 = await enviar(env, sus.celular, ok1); await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(sus.celular, sus.nome, e1.ok ? 'out' : 'erro', ok1, 'suspenso_reativado').run().catch(() => {});
      } else {
        const ja = await env.DB.prepare("SELECT 1 FROM bot_msgs WHERE celular = ? AND tipo = 'suspenso_aviso' AND quando > datetime('now','-20 hours') LIMIT 1").bind(sus.celular).first().catch(() => null);
        if (!ja) {
          const av = `⚠️ *${titulo(String(sus.nome || '').split(' ')[0])}*, o seu acesso ao *Jota* está *suspenso* até você confirmar o contato.

*OBRIGATÓRIO:* salve este número nos seus contatos como *Jota (+MIX)* e me responda aqui com a palavra *SIM*. Assim que chegar o SIM, o acesso volta na hora.`;
          const e2 = await enviar(env, sus.celular, av); await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(sus.celular, sus.nome, e2.ok ? 'out' : 'erro', av, 'suspenso_aviso').run().catch(() => {});
        }
      }
      return new Response('ok');
    }
  }
  let meuId = null;
  if (reprocId) {   // a mensagem ja esta gravada: confere que e desta pessoa e que ninguem respondeu depois
    const ok = c ? await env.DB.prepare("SELECT id FROM bot_msgs WHERE id = ? AND celular = ? AND direcao = 'in' AND NOT EXISTS (SELECT 1 FROM bot_msgs o WHERE o.celular = bot_msgs.celular AND o.id > bot_msgs.id AND o.direcao IN ('out','erro','figurinha'))").bind(reprocId, cel).first().catch(() => null) : null;
    if (!ok) return new Response('ok (reproc: ja respondida ou nao confere)');
    meuId = reprocId;
  } else if (!seco) meuId = await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, msg_id) VALUES (?,?,?,?,?)').bind(cel, c ? c.nome : null, 'in', (audio ? '[áudio] ' : '') + (texto || '(não transcrito: ' + (audio && audio.erro) + ')').slice(0, 2000), d.key.id || null).run().then((r) => r && r.meta && r.meta.last_row_id).catch(() => null);
  // APROVADO QUE ESCREVEU (Vitorio, 11/11/2026: 'se o cara mandar msg... checa se ja foi aprovado e libera as mensagens'): as boas-vindas guardadas na fila
  // saem agora, como resposta, antes da resposta da pergunta dele (a fila nao manda nada proativo durante a pausa).
  if (!seco && c && meuId) { try {
    const fb = await env.DB.prepare("SELECT id, texto FROM bot_envio_fila WHERE substr(numero,-8) = ? AND tipo = 'boas_vindas_aprovacao' ORDER BY id DESC LIMIT 1").bind(String(c.celular).slice(-8)).first();
    if (fb && fb.texto) { const eb = await enviar(env, c.celular, String(fb.texto)); await env.DB.prepare('DELETE FROM bot_envio_fila WHERE substr(numero,-8) = ? AND tipo = ?').bind(String(c.celular).slice(-8), 'boas_vindas_aprovacao').run(); await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(c.celular, c.nome, eb.ok ? 'out' : 'erro', String(fb.texto), 'boas_vindas_aprovacao').run(); await R.pausaEntreEnvios(8, 2, 6); }
  } catch (e) { /* segue para a resposta */ } }
  // SALVOU O CONTATO DO JOTA (Vitorio, 09/11/2026): 'SIM' / 'salvei' depois do pedido marca o contato (ativo ou pendente); painel /contatos filtra
  if (!seco && /^\W*(SIM|SALVEI|SALVO|J[AÁ] SALVEI|SIM,? (J[AÁ] )?SALVEI|CONFIRMADO)\W*$/i.test(String(texto || '').trim())) { try { await env.DB.prepare(`UPDATE bot_contatos SET salvou_jota = COALESCE(salvou_jota, datetime('now')) WHERE celular IN (${vs.map(() => '?').join(',')})`).bind(...vs).run(); } catch (x) { /* nunca derruba a resposta */ } }
  if (ehImagem && texto === '[imagem recebida sem legenda]') {
    if (!c) return new Response('ok');
    const msg = `Recebi sua imagem, ${primeiroNome(c)}! 📸 Eu ainda não consigo ler o texto dentro de fotos e prints diretamente. Pode me mandar o *código do cliente* (ex.: #322735), *CNPJ* ou a *razão social* por escrito? Assim eu busco tudo pra você na hora! 🚀`;
    if (seco) return new Response(msg);
    await enviar(env, destino, msg);
    await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(c.celular, c.nome, 'out', msg, 'orientacao_imagem').run();
    return new Response('ok');
  }
  if (ehSticker) {
    if (!c) return new Response('ok');
    const msg = varia([
      `Gostei da figurinha, ${primeiroNome(c)}! ⚽ Bora pra cima! 💪`,
      `Show de bola, ${primeiroNome(c)}! 🚀 Tamo junto!`,
      `Essa é boa! 😄 Valeu pelo envio, ${primeiroNome(c)}!`
    ], cel);
    if (seco) return new Response(msg);
    await enviar(env, destino, msg);
    await enviarFigurinha(env, destino, '02_conta_comigo');
    await env.DB.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)").bind(c.celular, c.nome, 'out', msg, 'reacao_figurinha').run();
    return new Response('ok');
  }
  if (audio && !texto) {
    if (!c) return new Response('ok');
    const msg = audio.erro === 'longo' ? `Opa, ${titulo(String(c.nome).split(' ')[0])}! Esse áudio tem ${audio.seg} s; eu consigo ouvir até 2 minutos. Me manda em pedaços menores ou por escrito? 🎙️` : `Não consegui ouvir esse áudio agora 🎙️ Pode mandar de novo ou escrever?`;
    if (seco) return new Response(msg);
    await enviar(env, destino, msg); return new Response('ok');
  }
  // QUEM PODE PEDIR ACESSO PELO WHATSAPP (Vitorio, 09/11/2026): SUPERVISOR sim ("Nome - COD", codigo de supervisor da arvore).
  // VENDEDOR NUNCA: todos, sem excecao, so pelo link do passaporte. Quem decide e o Vitorio em /contatos (Liberar acesso).
  if (!c) {   // so responde quem esta cadastrado — EXCETO o supervisor que se apresenta com "Nome ... COD 123" (codigo da arvore do CEVEN e nome batendo)
    // Se cel não for um número de telefone real válido (não começa com 55 ou tamanho inválido): é um @lid anônimo. Não envia resposta de cadastro.
    const ehCelReal = cel.startsWith('55') && cel.length >= 12 && cel.length <= 13;
    if (!ehCelReal) return new Response('ok (lid sem cel)');
    // SO RESPONDE QUEM PEDIU PELO LINK (Vitorio, 11/11/2026: 'NAO VAMOS RESPONDER ninguem que nao esteja enviado a solicitacao via link... o botao para ele falar com o Jota').
    // Sem cadastro = NENHUMA mensagem (antes: 'ainda nao achei seu cadastro' + aviso ao Vitorio). A mensagem fica gravada para o painel.
    // Pediu pelo link e aguarda liberacao (situacao 'pendente') = no maximo 1 aviso por dia de que o pedido esta em liberacao.
    if (!seco) {
      const pend = await env.DB.prepare(`SELECT * FROM bot_contatos WHERE situacao = 'pendente' AND celular IN (${vs.map(() => '?').join(',')}) LIMIT 1`).bind(...vs).first().catch(() => null);
      await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(pend ? pend.celular : cel, pend ? pend.nome : (d.pushName || null), 'in', String(texto || '').slice(0, 2000), pend ? 'pendente' : 'sem_cadastro').run().catch(() => {});
      // SUPERVISOR SE APRESENTANDO (30/11/2026, Vitorio: Eduardo Cabral TPA 545 mandou "nome / 545 / TPA" e nao apareceu para liberar):
      //   codigo de supervisor da arvore do CEVEN + nome batendo (2 palavras) = vira PEDIDO DE ACESSO na Central (situacao 'pendente'). Continua sem resposta automatica.
      if (!pend) {
        try {
          const T = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(), cods = [...new Set((T.match(/\b\d{1,4}\b/g) || []))];
          if (cods.length) {
            const { results: S } = await env.DB.prepare(`SELECT filial, sup_id, MAX(sup_nome) nome FROM arvore_supervisores WHERE sup_id IN (${cods.map(() => '?').join(',')}) GROUP BY 1, 2`).bind(...cods).all();
            const ok = (S || []).find((x) => { const w = String(x.nome || '').toUpperCase().split(/\s+/).filter((p) => p.length > 2 && !/^(CLT|DOS|DAS|DE|DA|DO)$/.test(p)); return w.length && w.filter((p) => T.includes(p)).length >= Math.min(2, w.length); });
            if (ok) await env.DB.prepare("INSERT OR IGNORE INTO bot_contatos (celular, nome, papel, filial, supervisor, situacao, ativo, rca, atualizado_em) VALUES (?, ?, 'supervisor', ?, ?, 'pendente', 0, ?, datetime('now'))").bind(cel, titulo(String(ok.nome).toLowerCase()), ok.filial, ok.nome, String(ok.sup_id)).run();
          }
        } catch (e) { /* segue sem pedido */ }
        return new Response('ok (sem pedido pelo link: nao responde)');
      }
      const ja = await env.DB.prepare("SELECT 1 FROM bot_msgs WHERE celular = ? AND tipo = 'pendente_aviso' AND quando > datetime('now','-20 hours') LIMIT 1").bind(pend.celular).first().catch(() => null);
      if (!ja) {
        // NAO APROVADO (Vitorio, 11/11/2026: 'se nao [aprovado] manda aquela msg do procure seu supervisor para cadastro'): a mensagem guardada na fila para ele
        // (ex.: linha corporativa suspensa) sai agora como resposta; sem nada na fila, o 'procure o seu supervisor'.
        const fq = await env.DB.prepare(`SELECT id, texto FROM bot_envio_fila WHERE substr(numero,-8) = ? AND tipo IN ('linha_invalida','procure_supervisor') ORDER BY id DESC LIMIT 1`).bind(String(pend.celular).slice(-8)).first().catch(() => null);
        const av = fq && fq.texto ? String(fq.texto) : `Oi, *${titulo(String(pend.nome || '').split(' ')[0])}*! Aqui é o *Jota* ⚽. O seu acesso ainda não foi liberado. *Procure o seu supervisor* para que ele te oriente a fazer o cadastro corretamente.`;
        if (fq) await env.DB.prepare('DELETE FROM bot_envio_fila WHERE id = ?').bind(fq.id).run().catch(() => {});
        const ea = await enviar(env, pend.celular, av);
        await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(pend.celular, pend.nome, ea.ok ? 'out' : 'erro', av, 'pendente_aviso').run().catch(() => {});
      }
      return new Response('ok (pendente)');
    }

    // CADASTRO DE VENDEDOR (Nome Completo / CPF / Setor de Atendimento / Filial / Supervisor):
    const matchCpf = texto.replace(/\D/g, '').match(/\d{11}/);
    const matchFilial = sem(texto).match(/\b(ABC|API|MCD|TBE|TBL|TCA|TCG|TCV|TPA|TPH|TSJ)\b/);
    if (false && matchCpf && (matchFilial ||   /* desligado 09/11/2026: vendedor so pelo link do passaporte */ /CPF|SETOR|VENDEDOR|PASSAPORTE/i.test(texto) || (texto.match(/\//g) || []).length >= 2)) {
      try {
        try { await env.DB.prepare('ALTER TABLE bot_contatos ADD COLUMN cpf TEXT').run(); } catch (e) {}
        const partes = texto.split(/[\/\n|]+/).map((s) => s.trim()).filter(Boolean);
        const nomeVend = (partes[0] || d.pushName || 'VENDEDOR').replace(/^(?:NOME(?:\s+COMPLETO)?\s*[:\-]?\s*)/i, '').trim().toUpperCase();
        const filVend = matchFilial ? matchFilial[1] : null;
        const mSetor = texto.match(/\b(?:SETOR|RCA|COD(?:IGO)?)\s*[:\-]?\s*(\d{1,5})\b/i) || (partes[2] && partes[2].match(/\b(\d{1,5})\b/));
        const rcaVend = mSetor ? mSetor[1] : null;
        const supVend = partes[4] ? partes[4].replace(/^(?:SUPERVISOR(?:A)?\s*[:\-]?\s*)/i, '').trim().toUpperCase() : null;
        await env.DB.prepare(`INSERT OR IGNORE INTO bot_contatos (celular, nome, papel, filial, supervisor, rca, cpf, ativo, situacao) VALUES (?,?, 'vendedor', ?,?,?,?, 0, 'pendente')`)
          .bind(cel, nomeVend, filVend, supVend, rcaVend, matchCpf[0]).run();
        const msgObg = `Olá, *${titulo(nomeVend.split(' ')[0])}*! ⚽\n\nObrigado pelo seu cadastro no *Jota*! Já recebi seus dados corporativos.\n⏳ Assim que aprovarmos o seu acesso, você receberá aqui mesmo no WhatsApp todas as instruções para começar a usar! 🚀`;
        if (seco) return new Response(msgObg);
        const eV = await enviar(env, destino, msgObg);
        await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(cel, nomeVend, eV.ok ? 'out' : 'erro', msgObg, 'cadastro_vendedor').run();
        return new Response('ok');
      } catch (e) {}
    }

    const novo = await cadastraPorCodigo(env, cel, texto, d.pushName);
    if (!novo) {
      // 26/10/2026: supervisor que se apresenta e nao e achado na arvore ficava SEM RESPOSTA. Agora: resposta educada + aviso ao Vitorio (1x por numero por dia).
      if (!seco && /SUPERVIS|SETOR|EQUIPE|AREA|\bCOD|CODIGO|COORDENADOR|GERENTE/.test(sem(texto)) || ehSaudacao(texto)) {   /* 26/10/2026: 'Boa tarde' de numero desconhecido ficava sem resposta */
        // PENDENTE NA TELA DE CONTATOS (27/10/2026, Gabriel Giroto "COD - 543": o aviso chegava no WhatsApp mas nada aparecia em /contatos para liberar).
        // Grava como pendente; filial deduzida pelo nome na equipe (Gestao + arvore do CEVEN) quando 2 palavras do nome batem. Quem libera e o Vitorio.
        let ehVendedorP = false;
        if (!ehSaudacao(texto)) { try {
          const nomeP = String(texto).replace(/\b(COD(IGO)?|SETOR|EQUIPE|AREA|SUPERVISORA?|COORDENADORA?( DE VENDAS)?)\b\.?/gi, ' ').replace(/[\d\-:–]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || d.pushName || null;
          let filP = null; try { const m = await (await fetch(u.origin + '/api/tv-mostra')).json(); const tk = sem(nomeP || '').split(' ').filter((w) => w.length > 2);
            const nums = String(texto).match(/\b\d{1,5}\b/g) || [];
            for (const [k, L] of Object.entries(m.filiais || {})) for (const v of L) { const nv = sem(v.nome).split(' '), bate = tk.filter((w) => nv.includes(w)).length;
              if (bate >= 2) filP = k.split('_')[0];
              if ((bate >= 1 && nums.includes(String(v.rca))) || bate >= 2) ehVendedorP = true;   // e VENDEDOR (codigo = RCA dele, ou nome de vendedor da Gestao; Glacilda mandou o cod do supervisor 27): nao vira pedido
            } } catch (e) {}
          // so vira pedido com telefone de verdade e texto que parece nome (01/11/2026: audio "me mandar a relacao dos clientes..." entrou como nome, com ID interno do WhatsApp no lugar do numero)
          const parecePedido = /^55\d{10,11}$/.test(cel) && nomeP && nomeP.split(' ').length <= 6 && !/\b(ME|MANDAR|MANDA|QUAL|QUAIS|QUANTO|COMO|RELACAO|FALTA|CLIENTES?|PASSA|PRECISO|QUERO)\b/.test(sem(nomeP));
          if (parecePedido && !ehVendedorP) await env.DB.prepare("INSERT OR IGNORE INTO bot_contatos (celular, nome, papel, filial, ativo, situacao) VALUES (?,?,?,?,0,'pendente')").bind(cel, nomeP.toUpperCase(), 'supervisor', filP).run();
        } catch (e) { /* aviso no WhatsApp continua */ } }
        const ja = await env.DB.prepare("SELECT COUNT(*) n FROM bot_msgs WHERE celular = ? AND direcao = 'out' AND date(quando,'-3 hours') = date('now','-3 hours')").bind(cel).first().catch(() => ({ n: 1 }));
        if (!ja || !ja.n) {
          const msg = ehVendedorP
            ? `Oi! Eu sou o *Jota* ⚽, do Comercial da Triunfante. *Procure o seu supervisor* para que ele te oriente a fazer o procedimento corretamente.`
            : `Oi! Eu sou o *Jota* ⚽, do Comercial da Triunfante. Ainda não achei seu cadastro. Me manda seu *nome completo* e o *código* de supervisor do CEVEN (ex.: "Fulano de Tal - COD 65"). Já avisei a diretoria; assim que liberar, eu te aviso aqui.`;
          const e1 = await enviar(env, destino, msg);
          await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto) VALUES (?,?,?,?)').bind(cel, d.pushName || null, e1.ok ? 'out' : 'erro', msg).run();
          for (const tv of ['554187525605']) { try { await enviar(env, tv, `🔔 *Jota — pedido de acesso (não achei na árvore)*\nCelular: ${cel}${d.pushName ? ' (' + d.pushName + ')' : ''}\nMensagem: ${String(texto).slice(0, 300)}`); } catch (e) {} }
        }
      }
      return new Response('ok');
    }
    const boas = `Fala, ${titulo(String(novo.nome).split(' ')[0])}! Eu sou o *Jota* ⚽, o assistente do Comercial da Triunfante.\nRecebi seu pedido de acesso como supervisor *${titulo(novo.nome)}* (${novo.filial}, COD ${novo.cod}).\nAssim que a diretoria liberar, eu te aviso aqui. _Meu DNA é Triunfante!_`;
    if (!seco) { const av = `🔔 *Jota — pedido de acesso*\n${titulo(novo.nome)} (${novo.filial}, COD ${novo.cod})\nCelular: ${cel}\nLiberar na tela de contatos do painel.`; for (const t of ['554187525605']) { try { await enviar(env, t, av); } catch (e) {} } }
    if (seco) return new Response(boas, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const e0 = await enviar(env, destino, boas);
    await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto) VALUES (?,?,?,?)').bind(cel, novo.nome, e0.ok ? 'out' : 'erro', boas).run();
    return new Response('ok');
  }
  // ESPERA A PESSOA TERMINAR (Vitorio, 26/10/2026: "as pessoas as vezes picam as mensagens... espere um pouco antes de sair respondendo tudo"): 20 s (era 9 s; 26/10 o Allison corrigiu "vendedor 6" para "62" 11 s depois e recebeu 2 respostas);
  // se chegou outra mensagem dela nesse tempo, esta nao responde (a ultima responde tudo junto, com os pedados somados).
  const conversaAberta = !seco && await env.DB.prepare("SELECT 1 FROM bot_msgs WHERE celular = ? AND direcao = 'out' AND quando >= datetime('now', '-5 minutes') LIMIT 1").bind(cel).first().catch(() => null);
  if (!seco && meuId && !reprocId) {
    await new Promise((ok) => setTimeout(ok, conversaAberta ? 3500 : 20000));
    const depois = await env.DB.prepare("SELECT id FROM bot_msgs WHERE celular = ? AND direcao = 'in' AND id > ? LIMIT 1").bind(cel, meuId).first().catch(() => null);
    if (depois) return new Response('ok');
    const ehOpcaoMenuNum = /^\s*\d{1,2}(?:[.,]\d{1,2})?\s*$/.test(String(texto || ''));
    if (!ehOpcaoMenuNum) {
      const { results: pend } = await env.DB.prepare("SELECT texto FROM bot_msgs WHERE celular = ? AND direcao = 'in' AND id <= ? AND id > COALESCE((SELECT MAX(id) FROM bot_msgs WHERE celular = ? AND direcao IN ('out','erro','figurinha')), 0) AND quando >= datetime('now', '-25 seconds') ORDER BY id").bind(cel, meuId, cel).all().catch(() => ({ results: [] }));
      const pendLimpo = (pend || []).filter((p, i, a) => i === a.length - 1 || !/^\s*\d{1,2}(?:[.,]\d{1,2})?\s*$/.test(String(p.texto || '')));
      if (pendLimpo.length > 1) texto = pendLimpo.map((p) => String(p.texto || '').replace(/^\[áudio\]\s*/, '')).join('. ');
    }
  }
  const B = criaBase(u.origin, env);
  let resp = null, tipo = 'pronta';
  const tN = sem(texto);
  // JOTA INDUSTRIA (28/11/2026, Vitorio: Paula Brandalise, GEF Ferrero): resposta SO do modulo da industria — sem IA livre, sem saudacao
  //   por papel e sem as reservas abaixo (nenhuma delas pode mostrar outra industria ou o total da filial)
  // MODO COMANDO (28/11/2026, Vitorio: "JOTA FAZER...", "APROVAR n" do Curador, SIM/NAO): so para os numeros de config_flags jota_admins
  try {
    const CA = await import('../../_lib/jota/comando_admin.js');
    if (await CA.ehAdmin(env.DB, cel) && await CA.ehComando(env.DB, cel, texto)) { resp = await CA.respComandoAdmin(env, u.origin, cel, texto); tipo = 'admin'; }
  } catch (e) { resp = '⚠️ Comando não executado: ' + String(e && e.message || e).slice(0, 160); tipo = 'admin'; }
  // 09/12/2026 (Vitorio): resposta do vendedor ao toque do cerebro ("por que nao compraram?") -> grava e repassa ao supervisor
  if (!resp && !seco && c && c.papel === 'vendedor') {
    try { const CR = await import('../../_lib/monitoria/cerebro_resposta.js'); const r = await CR.capturaResposta(env, c, cel, texto, !!audio); if (r) { resp = r; tipo = 'cerebro_resposta'; } } catch (e) { /* segue o fluxo normal */ }
  }
  if (!resp && c && c.papel === 'industria') {
    try { const { respIndustria } = await import('../../_lib/jota/respostas/industria_exec.js'); resp = await respIndustria(B, c, texto); } catch (e) { resp = '⏳ Não consegui ler os dados agora. Pergunte de novo em 1 minuto.'; }
    tipo = 'industria';
  }
  // PERMISSOES POR ASSUNTO (28/11/2026, painel /liberacoes): assunto nao liberado para a pessoa = resposta curta, sem IA e sem reservas
  if (!resp && c) { const { permissao, msgNaoLiberado } = await import('../../_lib/jota/permissoes.js'); const p = permissao(c, texto); if (!p.ok) { resp = msgNaoLiberado(p.assunto); tipo = 'nao_liberado'; } }
  const ehPerguntaEstrategicaOuConsultiva = c.papel !== 'industria' && podeUsarIAPraEstrategia(c.papel, texto);
  // 21/11/2026 (auditoria + Diego/TBE: a IA livre disse '424 clientes' quando o GEROT tem 1.068, e 'meta Mondelez R$ 7,4 mi' = meta da filial): IA escrevendo numero so com jota_ia_livre = on
  let iaLivre = false; try { const f = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'jota_ia_livre'").first(); iaLivre = !!(f && String(f.valor) === 'on'); } catch (e) { iaLivre = false; }
  const jaFalou = await env.DB.prepare("SELECT COUNT(*) n, SUM(CASE WHEN direcao = 'out' AND date(quando, '-3 hours') = date('now', '-3 hours') THEN 1 ELSE 0 END) hoje FROM bot_msgs WHERE celular = ?").bind(cel).first().catch(() => ({ n: 1, hoje: 1 }));
  const primeiraVez = !jaFalou || !(jaFalou.n > 1), primeiraDoDia = !jaFalou || !(jaFalou.hoje > 0);
  // reclamacao / contestacao sem pergunta nova: marca nao ajudou, zera contexto e responde curto sem vomitar card velho
  const ehReclamaForte = RECLAMACAO.test(tN) || /SERIO (DE NOVO )?QUE RESPONDEU|QUE HORAS QUE EU CITEI|CAGAD|QUE BOSTA|UMA BOSTA|INFORMAC(AO|OES) NAO BATE|NAO BATE(M)?|RECORRENCIA DIVERGENTE|LIDO DIA \d+/.test(tN);
  if (ehReclamaForte && !seco) { try { await env.DB.prepare("UPDATE bot_msgs SET ajudou = 0 WHERE id = (SELECT id FROM bot_msgs WHERE celular = ? AND direcao = 'out' ORDER BY id DESC LIMIT 1)").bind(cel).run(); } catch (e) {} }
  const temPerguntaNovaComReclam = /\b(VENDAS?|FATURAMENTO|META|POSITIVACAO|LIG[AA]|CHAMPIONS|ZERADOS|VISITAS?|CLIENTES?|INDUSTRI\w*|CARTEIRA|DEVOLU|CORTES?|BOM DIA)\b/.test(tN) && !/QUE HORAS QUE EU CITEI|SERIO (DE NOVO )?QUE RESPONDEU|NAO PERGUNTEI|NADA A VER|PERGUNTEI OUTRA|CAGAD|UMA BOSTA|RECORRENCIA DIVERGENTE|LIDO DIA \d+/.test(tN);
  // FEEDBACK (Vitorio, 25/10/2026: "no inicio eu gostaria que as pessoas pudessem dar nota e sugestoes... se a resposta foi satisfatoria, trouxe dados corretos")
  // Busca a última resposta OUT real (ignora figurinhas)
  const ultOut = await env.DB.prepare("SELECT id, texto, nota, quando, tipo FROM bot_msgs WHERE celular = ? AND direcao = 'out' ORDER BY id DESC LIMIT 1").bind(cel).first().catch(() => null);
  const ultIn = await env.DB.prepare("SELECT texto FROM bot_msgs WHERE celular = ? AND direcao = 'in' ORDER BY id DESC LIMIT 1 OFFSET 1").bind(cel).first().catch(() => null);
  // 21/11/2026 (auditoria: 9 pessoas, o '2' do menu do Washington virou 'nota 2'): numero so vale como nota com a palavra 'nota', '/5' ou 'estrelas'; o rodape pede 👍/👎
  const notaTxt = (texto.trim().match(/^(?:nota\s*([1-5])|([1-5])\s*(?:\/\s*5|estrelas?))[!. ]*$/i) || []).slice(1).find(Boolean) || (/^\s*(👍|👍🏻|👍🏼|👍🏽)\s*$/.test(texto) ? '5' : /^\s*(👎|👎🏻|👎🏼|👎🏽)\s*$/.test(texto) ? '1' : null);
  // Se a última mensagem que o Jota mandou pediu o motivo ("o que faltou ou veio errado"), a próxima mensagem É O MOTIVO/SUGESTÃO!
  // pedido de dado nao vira "sugestao" (auditoria 01/11/2026: "curva negativa completa do vendedor 123" recebeu "Anotado"); reclamacao continua indo para o time
  const pedeDado = /\b(CURVA|LISTA|CLIENTES?|PEDIDOS?|SETOR|VENDEDORA?|EQUIPE|POSITIV\w*)\b/i.test(sem(texto)) && !/ERRAD|RUIM|NAO ESTA CERT/i.test(sem(texto));
  const ehComandoOuPergunta = pedeDado || /^(AGORA\b|POR FAVOR\b|ME DIZ\b|BOM DIA|BOA TARDE|BOA NOITE|COMO|QUANTO|QUEM|QUAIS|ONDE|VER|MOSTR|LISTA|ROTA|SETOR|EQUIPE|TIME|CLIENTE|VENDEDOR|META|ZERAD|LIGA|MIX|CHAMPIONS|HOJE|ONTEM|RECORRENCIA|TAG|P10|P11|DEVOL|PEDIDO|PRECO|PRODUTO|CARTEIRA|RANKING|SEM COMPRA|ESTRATEG|PLANO)/i.test(texto.trim())
    || /\b(EQUIPES?|TIMES?|VENDEDOR(ES)?|HOJE|ONTEM|METAS?|FATURADOS?|ROTAS?|VISITAS?|PEDIDOS?|PRODUTOS?|CLIENTES?|SETOR(ES)?|SUPERVISOR(ES)?)\b/i.test(texto.trim());
  const pediuMotivo = ultOut && (/o que faltou ou veio errado/i.test(ultOut.texto || '') && !/obrigado pela nota [45]|valeu.*nota [45]/i.test(ultOut.texto || '')) && (Date.now() - Date.parse(ultOut.quando + 'Z') < 5 * 60 * 1000) && !ehComandoOuPergunta;
  const sugMeio = /fica (a|como) (sugest(ã|a)o|dica)|anot(e|a)( a(í|i))?( isso)?( como)? sugest(ã|a)o|como sugest(ã|a)o|dei uma sugest(ã|a)o|minha sugest(ã|a)o (é|e)/i.test(texto) ? texto : null;
  const sugInicio = (texto.match(/^\s*sugest(?:ã|a)o\s*[:\-]?\s*([\s\S]{3,})/i) || [])[1] || (/^\s*sugiro\b/i.test(texto) && texto.trim().length >= 8 ? texto.trim() : null);
  const sug = sugInicio || sugMeio || (pediuMotivo && !notaTxt && !ehComandoOuPergunta ? texto : null);
  const ofereceuOpcao1 = ultOut && /digite \*?1\*?/i.test(ultOut.texto || '');
  const ofereceuOpcoesNum = ultOut && /(?:digite\s+(?:o\s+)?n[uú]mero|\bdigite\s+\*?[1-9]\*?|[1-9]️⃣|10️⃣)/i.test(ultOut.texto || '');
  // 11/11/2026 (Vitorio: 'voltar urgente em todas as msgs para avaliar a resposta e a opcao de sugestao'): 👍/👎 vale sempre (nao briga com o numero do menu); nota 1 a 5 so sem opcoes numeradas
  const ehEmojiNota = /^\s*(👍|👎)/.test(texto);
  if (notaTxt && ultOut && ultOut.nota == null && (ehEmojiNota || (!ofereceuOpcao1 && !ofereceuOpcoesNum)) && Date.now() - Date.parse(ultOut.quando + 'Z') < 6 * 3600 * 1000) {
    const nota = Number(notaTxt);
    await env.DB.prepare('UPDATE bot_msgs SET nota = ?, ajudou = ? WHERE id = ?').bind(nota, nota >= 3 ? 1 : 0, ultOut.id).run();
    resp = nota >= 4 ? varia([`Valeu, ${primeiroNome(c)}! Nota ${nota} anotada. 💪`, `Obrigado pela nota ${nota}, ${primeiroNome(c)}! Isso me ajuda a melhorar.`], cel)
      : nota === 3 ? `Anotado, ${primeiroNome(c)}: nota 3. Se quiser, me conta o que deixaria a resposta nota 5 (escreva "sugestão: ...").`
      : `Poxa, ${primeiroNome(c)}, nota ${nota} anotada. *O que faltou ou veio errado?* Me escreve aqui que eu levo direto para o time que me treina.`;
    tipo = 'nota';
  } else if (/errei a nota/i.test(texto) && ultOut) {
    const mNova = texto.match(/\b([1-5])\b/);
    if (mNova) {
      const nova = Number(mNova[1]);
      await env.DB.prepare('UPDATE bot_msgs SET nota = ?, ajudou = ? WHERE id = ?').bind(nova, nova >= 3 ? 1 : 0, ultOut.id).run();
      resp = `Corrigido, ${primeiroNome(c)}! Nota atualizada para *${nova}*. 🙏`;
    } else {
      resp = `Sem problema, ${primeiroNome(c)}! Me manda a nova nota de *1 a 5* (ou 👍/👎) para corrigir.`;
    }
    tipo = 'nota';
  } else if (sug) {
    await env.DB.prepare('INSERT INTO bot_sugestoes (celular, nome, papel, filial, texto, sobre) VALUES (?,?,?,?,?,?)').bind(cel, c.nome, c.papel, c.filial || '', sug.slice(0, 1500), (ultIn && ultIn.texto ? String(ultIn.texto).slice(0, 300) : '')).run();
    resp = `Anotado, ${primeiroNome(c)}! Já registrei sua sugestão com o time que me treina. 🙏 Obrigado por ajudar a deixar o Jota melhor!`;
    tipo = 'sugestao';
  } else if (notaTxt && ultOut && ultOut.nota != null && !ofereceuOpcao1 && !ofereceuOpcoesNum) {
    // nota repetida (Alex/TBE, 30/10/2026: mandou "5" de novo e recebeu o resumo inteiro da equipe)
    resp = `Nota já anotada, ${primeiroNome(c)}! 💪`;
    tipo = 'nota';
  }
  // FECHAMENTO DO DIA (Vitorio, 16/11/2026: supervisor TBE escreveu 'Fechamento' as 18:16 e recebeu o fechamento de OUTUBRO; 'Fechamento do dia 16/11' veio um painel '0 de 0 (sem dado)'):
  // 'fechamento' sem mes citado, 'fechamento do dia/de hoje' ou 'fechamento do dia DD/MM' = o momento FECHAMENTO do papel de quem pergunta.
  const ehFechDia = /^\W*(O\s+)?FECHAMENTO(\s+(DO\s+DIA|DE\s+HOJE|DO\s+DIA\s+DE\s+HOJE|HOJE))?(\s+(DO\s+DIA\s+)?\d{1,2}\/\d{1,2}(\/\d{2,4})?)?\W*$/.test(tN) && (!/\d{1,2}\/\d{1,2}/.test(tN) || (() => { const m = tN.match(/(\d{1,2})\/(\d{1,2})/); const h = hojeSP(); return m && Number(m[1]) === Number(h.slice(8)) && Number(m[2]) === Number(h.slice(5, 7)); })());
  const momF = ehFechDia ? 'fechamento' : null;
  // 3 MOMENTOS DO DIA DO VENDEDOR (diretor 10/11/2026; Vitorio 11/11: 'comecar com todos'): o vendedor cumprimenta e recebe o plano do dia, o meio do dia ou o fechamento.
  // Chave de desligar: config_flags 'jota_momentos' = 'off' (volta a saudacao de antes). Figurinha so quando ha o que comemorar.
  if (!resp && (ehSaudacao(tN) || ehFechDia) && (!primeiraVez || ehFechDia) && c && c.papel === 'vendedor' && c.rca && /^[A-Z]{3}$/.test(String(c.filial || ''))) {
    try {
      const MO = await import('../../_lib/jota/respostas/momentos.js'), { carregaEscopo } = await import('../../_lib/jota/escopo.js');
      if (await MO.momentosLigados(B)) {
        const Ev = await carregaEscopo(B, { nome: c.nome, filiais: [String(c.filial)], grupo: null, supervisor: null, rca: String(c.rca), nacional: false });
        const m = await MO.respMomento(B, c, Ev, momF);
        if (m && m.texto) { resp = m.texto; tipo = 'momento_' + m.momento + (m.comemora ? '_comemora' : m.incentiva ? '_incentiva' : ''); }
      }
    } catch (e) { resp = null; }   // falhou: cai na saudacao de sempre
  }
  // 3 MOMENTOS DO GERENTE (Vitorio, 11/11/2026: 'falta o do gerente'): filial (ou grupo em TPH/MCD) por supervisor; o numero abre o supervisor e depois o vendedor
  if (!resp && (ehSaudacao(tN) || ehFechDia) && (!primeiraVez || ehFechDia) && c && c.papel === 'gerente' && /^[A-Z]{3}$/.test(String(c.filial || ''))) {
    try {
      const MO = await import('../../_lib/jota/respostas/momentos.js'), { carregaEscopo } = await import('../../_lib/jota/escopo.js');
      if (await MO.momentosLigados(B)) {
        const Ev = await carregaEscopo(B, { nome: String(c.filial) + (c.grupo ? ' · ' + titulo(c.grupo) : ''), filiais: [String(c.filial)], grupo: c.grupo || null, supervisor: null, nacional: false });
        const m = await MO.respMomentoGerente(B, c, Ev, momF);
        if (m && m.texto) { resp = m.texto; tipo = 'momento_' + m.momento + (m.comemora ? '_comemora' : ''); }
      }
    } catch (e) { resp = null; }
  }
  // 3 MOMENTOS DO SUPERVISOR (Vitorio, 11/11/2026: 'manda bala'): abertura da equipe, meio do dia, fechamento; mesma chave de desligar
  if (!resp && (ehSaudacao(tN) || ehFechDia) && (!primeiraVez || ehFechDia) && c && c.papel === 'supervisor' && /^[A-Z]{3}$/.test(String(c.filial || ''))) {
    try {
      const MO = await import('../../_lib/jota/respostas/momentos.js'), { carregaEscopo } = await import('../../_lib/jota/escopo.js');
      if (await MO.momentosLigados(B)) {
        const sup = c.supervisor || c.nome;
        const Ev = await carregaEscopo(B, { nome: 'Equipe ' + titulo(String(sup).split(' ').slice(0, 2).join(' ')) + ' (' + c.filial + ')', filiais: [String(c.filial)], grupo: null, supervisor: sup, nacional: false });
        const m = await MO.respMomentoSupervisor(B, c, Ev, momF);
        if (m && m.texto) { resp = m.texto; tipo = 'momento_' + m.momento + (m.comemora ? '_comemora' : m.incentiva ? '_incentiva' : ''); }
      }
    } catch (e) { resp = null; }
  }
  // 3 MOMENTOS DA DIRETORIA / CEO (Vitorio, 13/11/2026: briefing executivo das 11 filiais ao dar bom dia/tarde/noite)
  if (!resp && (ehSaudacao(tN) || ehFechDia) && (!primeiraVez || ehFechDia) && c && (c.papel === 'diretoria' || c.papel === 'ceo')) {
    try {
      const MO = await import('../../_lib/jota/respostas/momentos.js'), { carregaEscopo } = await import('../../_lib/jota/escopo.js');
      if (await MO.momentosLigados(B)) {
        const Ev = await carregaEscopo(B, { nome: 'Brasil', filiais: FILIAIS, grupo: null, supervisor: null, rca: null, nacional: true });
        const m = await MO.respMomentoDiretoria(B, c, Ev, momF);
        if (m && m.texto) { resp = m.texto; tipo = 'momento_' + m.momento + (m.comemora ? '_comemora' : ''); }
      }
    } catch (e) { resp = null; }
  }
  if (!resp && ehSaudacao(tN)) { resp = await respSaudacao(B, c, primeiraVez); tipo = primeiraVez ? 'saudacao_primeira' : 'saudacao'; }
  // RECLAMACAO SEM PERGUNTA NOVA: acolhe o erro, zera o contexto da conversa para nao repetir erro de filial/assunto anterior e registra no painel
  if (!resp && ehReclamaForte && !temPerguntaNovaComReclam) {
    if (!seco) {
      try { await B.ctxGravar(cel, {}); } catch (e) {}
      try { await env.DB.prepare('INSERT INTO bot_sugestoes (celular, nome, papel, filial, texto, sobre) VALUES (?,?,?,?,?,?)').bind(cel, c.nome, c.papel, c.filial || '', `[RECLAMACAO] ${String(texto).slice(0, 1400)}`, ultOut && ultOut.texto ? String(ultOut.texto).slice(0, 300) : '').run(); } catch (e) {}
    }
    resp = `Desculpa, ${primeiroNome(c)} — errei nessa! Já zerei o contexto da conversa e anotei pro time ajustar. Me manda o que você quer ver agora que eu puxo limpo.`;
    tipo = 'reclamacao';
  }
  // AGRADECIMENTO (Vitorio, 27/10/2026: "o cara falou blz... blz quer dizer obrigado... era ter mandado uma figurinha"): resposta curta + figurinha, sem dado
  const GRATIDAO = /^\W*(BLZ|BELEZA|VALEU|VLW|OBRIGAD[OA]|BRIGAD[OA]|OBG|OK|OKAY|OKS|TOP|SHOW|PERFEITO|OTIMO|LEGAL|TMJ|TAMO JUNTO|JOIA|JOINHA|ENTENDI|CERTO|BOA|SHOW DE BOLA|MUITO BOM)(?:[\s.,!?;:\-]+(JOTA|DEMAIS|MESMO|OBRIGAD[OA]|VALEU|TMJ|TAMO|JUNTO|PARCEIRO|AMIGO|CHEFIA|CAMPEAO))*\W*$/;
  if (!resp && GRATIDAO.test(tN)) { resp = varia([`Tamo junto, ${primeiroNome(c)}! ⚽`, `Valeu, ${primeiroNome(c)}! Bora pra cima! 💪`, `É nóis, ${primeiroNome(c)}! Qualquer coisa, chama. ⚽`], Date.now()); tipo = 'agradecimento'; }
  // 21/11/2026 (Vitorio: "como o humano faz? clica na mensagem e da joinha"): agradecimento ou confirmacao curta ("ok", "valeu", "obrigado") = o JOTA
  // REAGE com 👍 na mensagem da pessoa, sem mandar texto. Se a reacao falhar, segue a resposta em texto de sempre.
  if (!seco && msgId && jid && !(ultOut && ultOut.tipo === 'monitoria_piloto') && GRATIDAO.test(tN)) {
    try {
      const cfgR = env.EVO_URL && env.EVO_KEY ? R.evoCfg(env) : null;
      const rr = cfgR ? await R.enviarReacao(cfgR, jid, msgId, '👍') : null;
      if (rr && rr.ok) { await env.DB.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,'out','[reação 👍]','reacao')").bind(cel, c.nome).run().catch(() => {}); return new Response('ok'); }
    } catch (e) { /* segue com texto */ }
  }
  // CARINHO / CORAÇÃO (Francisco Franco, 28/10/2026: mandou coraçãozinho e o Jota acolhe carinhosamente)
  if (!resp && (/[❤️♥️💕💖💗💓💞💘🥰😍😘]/.test(texto) || (/^[\s\p{Emoji_Presentation}\p{Extended_Pictographic}]*$/u.test(texto) && /[❤️♥️💕💖💗💓💞💘🥰😍😘]/u.test(texto)))) {
    resp = varia([
      `Tamo junto demais, ${primeiroNome(c)}! ❤️ Bora pra cima!`,
      `É nóis, ${primeiroNome(c)}! Sempre por aqui pra somar com o time! 👊❤️`,
      `Valeu pelo carinho, ${primeiroNome(c)}! Conta comigo sempre! 💪`
    ], cel);
    tipo = 'agradecimento';
  }
  const { results: hist } = await env.DB.prepare("SELECT direcao, texto FROM bot_msgs WHERE celular = ? AND direcao IN ('in','out') AND quando >= datetime('now','-6 hours') ORDER BY id DESC LIMIT 7").bind(cel).all();
  const anteriores = (hist || []).filter((h) => h.direcao === 'in').map((h) => h.texto).filter((x) => x !== texto).slice(0, 4);
  // JOTA IA DIRETO (30/11/2026, Vitorio: 'as respostas direto comigo, o JOTA ativo na IA... qual comando?'): admin que comeca com 'IA' fala com a IA
  //   (respondeIA: dossie do escopo + validacao de numeros), sem passar pelas respostas prontas.
  if (!resp && /^\s*(JOTA\s+)?IA\b[\s:,.-]/i.test(texto)) { try { const CA2 = await import('../../_lib/jota/comando_admin.js'); if (await CA2.ehAdmin(env.DB, cel)) { const q = texto.replace(/^\s*(JOTA\s+)?IA\b[\s:,.-]*/i, '').trim(); const historicoIA = (hist || []).slice(1).reverse().map((h) => ({ role: h.direcao === 'in' ? 'user' : 'assistant', content: h.texto })); resp = (q && await respondeIA(env, B, c, q, historicoIA)) || '🤖 A IA não respondeu agora. Tente de novo em 1 minuto.'; tipo = 'ia'; } } catch (e) { resp = '🤖 IA indisponível: ' + String(e && e.message || e).slice(0, 120); tipo = 'ia'; } }
  B.ultOut = ultOut && ultOut.texto ? ultOut.texto : null;
  // CONSULTA OFICIAL GEROT / INDÚSTRIAS / MARCAS / MP
  // DESLIGADA em 09/11/2026: casava a industria errada ("Condor de API" -> AEROFLEX, todos os meses como "Agosto") e passava por cima
  // das respostas certas. Base GEROT no D1 e uma carga unica de 06/11 (feita do PC). Religar so com a coleta online e testes por industria.
  // INDUSTRIA PELO GEROT (Vitorio, 09/11/2026): D1 gerot_vendas (coleta online). Testes: testes/gerot_industria.mjs (perguntas reais do Rudinei).
  // So entra quando a pergunta e de resultado de industria; +MIX, cliente e SKU seguem no caminho deles. Desliga com GEROT_JOTA=0.
  const ehEstrategiaComplexa = ehPerguntaEstrategicaOuConsultiva && /cruzando|diagn[oó]stico|plano de (guerra|a[cç][aã]o)|destravar|onde est[aá] o (maior )?risco|virar o jogo|priorizar|estrat[eé]g|compar(e|ar)|oportunidade|produtos?.*mais vend/i.test(texto);
  let respGerot = null; if (env.GEROT_JOTA !== '0' && !ehEstrategiaComplexa) { try { respGerot = await respGerotIndustria(env, texto, c, anteriores[0] || null); } catch (e) { respGerot = null; } }
  if (respGerot) {
    resp = respGerot;
    tipo = 'gerot_industria';
  } else if (!resp && ehPerguntaEstrategicaOuConsultiva && iaLivre) {
    const historico = (hist || []).slice(1).reverse().map((h) => ({ role: h.direcao === 'in' ? 'user' : 'assistant', content: h.texto }));
    resp = await respondeIA(env, B, c, texto, historico);
    if (resp) tipo = 'ia';
  }
  if (!resp) try { resp = await respostaPronta(B, c, texto, anteriores); } catch (e) { resp = null; if (seco) return new Response('ERRO: ' + String(e && e.stack || e), { status: 500 }); try { await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto) VALUES (?,?,?,?)').bind(cel, c.nome, 'debug', 'erro: ' + String(e && e.stack || e).slice(0, 1500)).run(); } catch (x) {} }
  if (!resp && seco && u.searchParams.get('sem_ia') === '1') return new Response('(sem resposta pronta)', { status: 404 });
  // ENTENDER COM IA (25/10/2026): a IA traduz a pergunta para um formato que o Jota ja responde; o numero sai do codigo, nunca da IA
  if ((!resp || resp.fraca) && ehPerguntaEstrategicaOuConsultiva && !(seco && u.searchParams.get('sem_ia') === '1')) {
    // MOTOR POR FICHA (01/11/2026): so entra onde hoje nao ha resposta boa. A ficha que nao cabe inteira na pergunta padrao segue para o tradutor antigo.
    try { const fi = await fichaPorIA(env, texto, true), pp = fi && perguntaPadrao(fi.ficha, texto); if (pp) { const rf = await respostaPronta(B, c, pp, anteriores); if (aceitaTraducao(resp, rf, pp, fi.ficha)) { resp = `_Entendi: "${pp}"_

` + rf; tipo = 'ficha_ia'; } } } catch (e) { /* segue o caminho antigo */ }
    const ent = tipo === 'ficha_ia' ? null : await entendePorIA(env, c, texto);
    if (ent) { try { const r2 = await respostaPronta(B, c, ent.pergunta, anteriores); if (aceitaTraducao(resp, r2, ent.pergunta, ent.ficha)) { resp = `_Entendi: "${ent.pergunta}"_

` + r2; tipo = 'entendida_ia'; } } catch (e) {} }
  }
  if (resp && resp.fraca) resp = String(resp);
  // Se nenhuma regra pronta atendeu, aciona o Analista IA antes de cair no menu/treinamento
  // sem a IA livre: pergunta aberta = o consolidado do JOTA (bom dia para quem gere, 'como estou' para o vendedor), numeros do GEROT/Clube
  if (!resp && !iaLivre && !/^\s*(MENU|AJUDA|\?|0)\s*$/i.test(tN) && /\b(CENARIO|MEU MES|NOSSO MES|RESUMO|DIAGNOSTICO|PANORAMA|VISAO GERAL|COMO (ESTAMOS|ESTOU|ESTA)|SITUACAO|ANALISE|ESTRATEG\w*|PLANO|GAP|ONDE (FOCAR|ATUAR|ATACAR))\b/.test(tN)) {
    try { const q0 = c.papel === 'vendedor' ? 'como estou' : 'bom dia'; const r0 = await respostaPronta(B, c, q0, []); if (r0) { resp = `_Entendi como: "${q0}"_\n\n` + String(r0); tipo = 'consolidado'; } } catch (e) { /* segue */ }
  }
  if (!resp && iaLivre && !(seco && u.searchParams.get('sem_ia') === '1') && !/^\s*(MENU|AJUDA|\?|0)\s*$/i.test(tN)) {
    try {
      const historico = (hist || []).slice(1).reverse().map((h) => ({ role: h.direcao === 'in' ? 'user' : 'assistant', content: h.texto }));
      const rIA = await respondeIA(env, B, c, texto, historico);
      if (rIA) { resp = rIA; tipo = 'ia'; }
    } catch (e) {}
  }
  // sem resposta: avisa que esta em treinamento e anota a pergunta como sugestao (Vitorio, 02/11/2026)
  if (!resp) {
    resp = '⚽ Estou em treinamento e ainda não sei responder isso. Anotei o seu pedido para aprender.\n\n' + respAjuda(c); tipo = 'ajuda';
    if (!seco) try { await env.DB.prepare('INSERT INTO bot_sugestoes (celular, nome, papel, filial, texto, sobre) VALUES (?,?,?,?,?,?)').bind(cel, c.nome, c.papel, c.filial || '', `[SEM RESPOSTA] ${String(texto).slice(0, 1400)}`, '').run(); } catch (e) {}
  }
  if (tipo === 'pronta' && !/^(📋 \*MENU DO JOTA\*|Entendi que você quer)/i.test(resp)) resp = humaniza(resp, c, primeiraDoDia);
  // 21/11/2026 MODO SEGURO (Vitorio: 'o CEO vai me demitir'): a pergunta pedia vendedor/supervisor/industria/cliente/grupo e a resposta e o card generico da
  // filial ou do Brasil = o JOTA nao entendeu; em vez de entregar outra coisa, oferece as opcoes que ele responde certo
  if (resp && ['diretoria', 'ceo', 'gerente', 'supervisor'].includes(String(c.papel || '')) && /^\s*(_Entendi como:[^\n]*\n+)?📊 \*([A-Z]{3} agora|Brasil — 11 filiais)\*/.test(String(resp)) && /\b(VENDEDOR(ES)?|SUPERVISOR(ES)?|INDUSTRI\w*|CLIENTES?|GRUPO|GERENTE|EQUIPE D[OAE])\b/.test(tN) && !/\b(COMO (ESTA|ESTAMOS)( A)? (FILIAL|VENDA|NOSSA)|RESUMO|BOM DIA)\b/.test(tN)) {
    const fs0 = (tN.match(/\b(ABC|API|MCD|TBE|TBL|TCA|TCG|TCV|TPA|TPH|TSJ)\b/) || [])[1] || (c.papel === 'diretoria' || c.papel === 'ceo' ? '' : String(c.filial || ''));
    const F0 = fs0 || 'TPH';
    resp = `🤔 Quero te responder certo. Você quis dizer:\n\n• *vendedores de ${F0}* (todos, % da meta)\n• *${F0} por supervisor*\n• *indústrias de ${F0}*\n• *${F0}* (resumo da filial)\n\nÉ só mandar uma dessas frases.`;
    tipo = 'modo_seguro';
  }
  // 21/11/2026 (auditoria UI/UX: 'ver mais' devolvia a MESMA mensagem em 23 de 43 pedidos): pediu 'mais' e a resposta e igual a anterior = avisa que ja e tudo
  if (resp && ultOut && /^\W*(ver mais|mais|mostra(r)? mais|lista completa|ver (o )?restante|ver (os )?outros|continua(cao)?|proximos?)\W*$/i.test(String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, ''))) {
    const norm = (s) => String(s || '').replace(/〔[^〕]*〕/g, '').replace(/_🟢 Hoje[^\n]*_/g, '').replace(/_Quer ver mais\?[^\n]*_/g, '').replace(/\s+/g, ' ').trim().slice(0, 600);
    if (norm(resp) && norm(resp) === norm(ultOut.texto)) resp = '📋 Essa resposta já está completa: não tem mais itens para mostrar.\n\nPara outra lista, me diga qual (ex.: *clientes sem compra*, *zerados da equipe*, *justificativas por vendedor*).';
  }
  // 18/11/2026: ACABAMENTO UNICO (rodape do Clube, hora da leitura nos zeros do dia, sem 'Vago', singular) — o mesmo da auditoria seca
  { const { acabamento } = await import('../../_lib/jota/acabamento.js'); resp = await acabamento(B, env, resp); }
  // AVALIACAO EM TODAS AS RESPOSTAS (Vitorio, 11/11/2026): vendedor, supervisor, gerente e diretoria, inclusive menus e os 3 momentos; 👍/👎 nao briga com o numero do menu
  // 21/11/2026 (auditoria UI/UX: 1.175 pedidos de avaliacao, 73 notas): pede avaliacao 1 vez por dia por pessoa
  // 21/11/2026: Vitorio — avaliacao em TODA resposta (no inicio e o que mede a qualidade)
  if (resp && !['nota', 'agradecimento', 'reclamacao', 'saudacao_primeira', 'reacao_figurinha', 'bloqueado'].includes(tipo) && !/o que faltou/.test(resp) && !/⟪⟫/.test(resp) && !/MENU DO JOTA/.test(resp)) resp += '\n\n_Essa resposta ajudou? Responda 👍 ou 👎 · ou escreva *sugestão:* e o que melhorar_';
  if (audio && audio.texto) resp = `🎙️ _Entendi: "${audio.texto.slice(0, 200)}"_\n\n` + resp;
  if (!seco && meuId && !reprocId) { const dep2 = await env.DB.prepare("SELECT id FROM bot_msgs WHERE celular = ? AND direcao = 'in' AND id > ? LIMIT 1").bind(cel, meuId).first().catch(() => null); if (dep2) return new Response('ok (barge-in)'); }
  const limpaTags = (s) => String(s || '').replace(/\s*〔[^〕]+〕/g, '');
  if (seco) return new Response(limpaTags(resp) + (u.searchParams.get('fig') === '1' ? `\n\n[figurinha: ${figurinhaPara(resp, tipo) || 'nenhuma'} · tipo: ${tipo}]` : ''), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  // TRAVA DE ESCOPO (26/10/2026, vazamento do consolidado para um supervisor): nada do consolidado nacional sai para quem nao e diretoria/ceo, venha de onde vier a resposta
  if (c.papel !== 'diretoria' && c.papel !== 'ceo' && /CONSOLIDADO|11 FILIAIS|GRUPO TRIUNFANTE —|RESULTADO GERAL DA COMPANHIA|DESEMPENHO POR FILIAL/i.test(resp)) {
    try { await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto) VALUES (?,?,?,?)').bind(cel, c.nome, 'debug', 'BLOQUEADO (escopo): ' + resp.slice(0, 1500)).run(); } catch (x) {}
    resp = `Essa informação é da visão da diretoria. Para a sua equipe, me pergunte "como está minha equipe?", "hoje" ou "zerados".`; tipo = 'bloqueado';
  }
  // "UM POR UM" (27/10/2026): a resposta pode vir em partes (separador ⟪⟫); cada parte vai numa mensagem, na ordem, com 1,2 s entre elas
  const partes = String(resp).split('\n⟪⟫\n').filter((x) => x.trim());
  // AVISO "UM POR UM" (Vitorio, 09/11/2026): com a pausa antiban de 18 s+, avisa na primeira mensagem quantas vem e quanto demora
  if (partes.length > 1) partes[0] = `📨 *Vou te mandar ${partes.length} mensagens, uma por uma* (uns ${Math.max(1, Math.round(partes.length * 22 / 60))} min no total, por segurança do WhatsApp). Fique atento e espere chegar todas.\n\n` + partes[0];
  let e = { ok: true };
  const numEnvio = (c && c.celular) ? c.celular : (destino && !destino.endsWith('@lid') ? destino.replace(/\D/g, '') : cel);
  // ENVIO HUMANO CADENCIADO (Antiban WhatsApp):
  // Envia cada mensagem como uma pessoa digitando:
  // 1. Intervalo humano entre mensagens (8 a 15 segundos + jitter)
  // 2. Simulação de digitação real proporcional ao tamanho da mensagem
  for (let i = 0; i < partes.length; i++) {
    if (i) {
      // Regra antiban de 03/11 (minimo 18 s, distribuicao humana; 09/11/2026: antes era 8 a 14 s)
      await R.pausaEntreEnvios(22, 3, 18);
    }
    // 21/11/2026 (1a pergunta: 39 s de media): resposta a quem perguntou sai sem o 'digitando' simulado; a pausa antiban fica so para o que o JOTA inicia
    const opEnvio = { delayMs: conversaAberta ? 600 : 1200 };
    let ei = null;
    if (i === 0 && B._midia && B._midia.tipo === 'image' && B._midia.url && partes.length === 1) {
      ei = await enviarImagem(env, numEnvio, B._midia.url, limpaTags(partes[i]), opEnvio);
      if (ei && ei.ok && B._midiaExtra && B._midiaExtra.tipo === 'image' && B._midiaExtra.url) {
        await new Promise((ok) => setTimeout(ok, R.gaussianJitterMs(3.5, 1, 2)));
        await enviarImagem(env, numEnvio, B._midiaExtra.url, B._midiaExtra.caption || '', opEnvio);
      }
    }
    if (!ei || !ei.ok) ei = await enviar(env, numEnvio, limpaTags(partes[i]), opEnvio);
    if (!ei.ok) { e = ei; try { await env.DB.prepare('CREATE TABLE IF NOT EXISTS bot_envio_fila (id INTEGER PRIMARY KEY AUTOINCREMENT, celular TEXT, numero TEXT, nome TEXT, texto TEXT, tipo TEXT, tentativas INTEGER DEFAULT 0, criado_em TEXT DEFAULT CURRENT_TIMESTAMP)').run(); await env.DB.prepare('INSERT INTO bot_envio_fila (celular, numero, nome, texto, tipo) VALUES (?,?,?,?,?)').bind(cel, String(numEnvio), c ? c.nome : null, limpaTags(partes[i]), tipo).run(); } catch (x) { /* fica o registro de erro abaixo */ } } }
  resp = partes.join('\n\n');
  if (!e.ok) { try { await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto) VALUES (?,?,?,?)').bind(cel, c.nome, 'debug', 'falha de envio: ' + String(e.status || '') + ' ' + String(e.erro || JSON.stringify(e.resposta || '')).slice(0, 500)).run(); } catch (x) {} }
  try {
    await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(cel, c.nome, e.ok ? 'out' : 'erro', resp.slice(0, 4000), tipo).run();
  } catch (errLog) {
    await new Promise((ok) => setTimeout(ok, 300));
    await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(cel, c.nome, e.ok ? 'out' : 'erro', resp.slice(0, 4000), tipo).run().catch(() => {});
  }
  // figurinha: pacote quando pedido ou contextual (no maximo 1 a cada 2 h por pessoa)
  const ehLoteFig = /pacote (com as|oficial com as|de) figurinhas|Figurinhas Oficiais do Jota/i.test(resp);
  if (ehLoteFig && e.ok) {
    // Envio do pacote completo de figurinhas (Vitório, 30/10/2026: despachar as 26 figurinhas)
    // Espaçamento de 1.200 ms entre cada envio para estabilidade na Evolution API
    const lote = TODAS_FIGURINHAS;
    for (let fi = 0; fi < lote.length; fi++) {
      if (fi) await new Promise((ok) => setTimeout(ok, R.gaussianJitterMs(4, 1.5, 2.5)));   // antiban 09/11/2026: nunca 1,2 s fixo
      await enviarFigurinha(env, numEnvio, lote[fi]);
    }
    try { await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(cel, c.nome, 'figurinha', 'lote_figurinhas', 'figurinhas_lote').run(); } catch (x) {}
  } else {
    const fig = figurinhaPara(resp, tipo);
    if (fig && e.ok) {
      const ult = await env.DB.prepare("SELECT MAX(quando) q, (SELECT texto FROM bot_msgs WHERE celular = ? AND direcao = 'figurinha' ORDER BY id DESC LIMIT 1) fig_nome, (SELECT COUNT(*) FROM bot_msgs b WHERE b.celular = ? AND b.direcao = 'out' AND b.id > COALESCE((SELECT MAX(id) FROM bot_msgs x WHERE x.celular = ? AND x.direcao = 'figurinha'), 0)) desde FROM bot_msgs WHERE celular = ? AND direcao = 'figurinha'").bind(cel, cel, cel, cel).first().catch(() => null);
      const ruim = /precisando reagir|Abaixo do ritmo|ERRO|devolu/i.test(resp) && !/^(saudacao|momento_)/.test(tipo);
      const ehOutraFigurinha = ult && ult.fig_nome && ult.fig_nome !== fig;
      // 21/11/2026 (auditoria UI/UX): no maximo 1 figurinha por dia por pessoa
      if (!ruim && (!ult || !ult.q || new Date(Date.parse(ult.q + 'Z') - 3 * 3600e3).toISOString().slice(0, 10) !== new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10))) {
        const ok = await enviarFigurinha(env, numEnvio, fig);
        if (ok) await env.DB.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(cel, c.nome, 'figurinha', fig, tipo).run();
      }
    }
  }
  return new Response('ok');
}
export async function onRequestGet() { return new Response('JOTA (+MIX): use POST (webhook da Evolution)', { status: 200 }); }
// exportado so para o simulador de perguntas (testes/t_jota.mjs)
export const _teste = { respostaPronta, criaBase, respClientesDia, aceitaTraducao, podeUsarIAPraEstrategia };
