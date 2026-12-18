// =========================================================================
// FICHA DO ARQUIVO: public/regras.js — BIBLIOTECA ÚNICA DE REGRAS (Vitório, 25/10/2026: "tudo único!!!!")
// O QUE É: o ÚNICO lugar onde ficam as regras que TV, Matriz, JOTA, Liga e o motor do WhatsApp precisam
//          aplicar igual. Ninguém reescreve isso em outro arquivo: o teste testes/regra_unica.mjs FALHA se
//          aparecer a lista de canais, a data de Brasília ou o envio da Evolution escritos à mão em outro lugar.
// QUEM USA:  telas (<script src="/regras.js"> -> window.REGRAS), Functions (import R from '.../public/regras.js'),
//            motor/scripts Node (require('../public/regras.js')).
// NÃO PÕE AQUI: senha, chave ou token (este arquivo é público no site).
// =========================================================================
(function (raiz) {
  // CANAIS (CEVEN area_atuacao). Rota/visita/eficácia = só VAREJO. AS = grandes contas. GER/SUP = contas de gestão.
  const CANAIS_VAREJO = ['VJ', 'PET VJ', 'FARMA', 'ESP'];
  const CANAIS_AS = ['AS', 'PET AS'];
  const CANAIS_GESTAO = ['GER', 'SUP'];
  const SKU_IGNORADO = '12229'; // sempre fora (REGRAS_DE_NEGOCIO_CEVEN.md)
  const up = (c) => String(c == null ? '' : c).trim().toUpperCase();
  const ehVarejo = (c) => CANAIS_VAREJO.includes(up(c));
  const ehAS = (c) => CANAIS_AS.includes(up(c));
  const ehGestao = (c) => CANAIS_GESTAO.includes(up(c));
  const canalCurto = (c) => (ehVarejo(c) ? 'varejo' : ehAS(c) ? 'AS' : up(c) ? up(c).toLowerCase() : '');

  // RELÓGIO DE BRASÍLIA — a virada do dia é a mesma em toda tela e no motor.
  const FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hour12: false });
  const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  function relogioSP(d) {
    const p = {};
    FMT.formatToParts(d || new Date()).forEach((x) => (p[x.type] = x.value));
    const h = (+p.hour) % 24, m = +p.minute, s = +p.second;
    const hh = String(h).padStart(2, '0');
    return { dia: `${p.year}-${p.month}-${p.day}`, h, m, s, min: h * 60 + m, hm: `${hh}:${p.minute}`, hms: `${hh}:${p.minute}:${p.second}`, dow: DOW[p.weekday] };
  }
  const hojeSP = (d) => relogioSP(d).dia;
  const horaSP = (d) => relogioSP(d).h;

  // DINHEIRO — "R$ 1.234" (inteiro, padrão das mensagens e telas)
  const brl = (v) => (v == null || !isFinite(v) ? 'sem dado' : 'R$ ' + Math.round(Number(v)).toLocaleString('pt-BR'));

  // EVOLUTION (WhatsApp) — único jeito de chamar. cfg = { url, key, instancia }. caminho ex.: '/message/sendText'.
  // PLACAR SECRETO DA CHAMPIONS (Vitorio, 11/12/2026: "na segunda amanhece tudo oculto para supervisores e vendedores... nenhuma mensagem
  // pode sair com pontuacao, colocacao"). Lances continuam (sem pontos); o ranking ENTRE FILIAIS (Serie A) continua aberto.
  // Liga: config_flags 'champions_oculta' = 'AAAA-MM-DD' (a partir desse dia); vazio/'off' = placar aberto.
  // PLACAR SECRETO DA CHAMPIONS (11/12/2026) + ACELERADORES DA SEMANA FINAL (14/12/2026):
  // vendedor e supervisor nao veem pontos, colocacao ou placar na reta final, mas veem os multiplicadores oficiais e o chamado para continuar no jogo.
  const SUSPENSE_PLACAR =
    '🤫 *Placar secreto nesta Semana Final (14 a 18/12)!*\n' +
    'Os pontos e as posições da Champions estão escondidos de propósito: ninguém sabe quem está na frente, então *cada lance conta* e qualquer um pode virar o jogo até sexta! ⚽🔥\n\n' +
    '🚀 *Aceleradores da Semana Final* _(pontos positivos e da tabela multiplicados)_:\n' +
    '• *Seg 14/12:* 2x\n' +
    '• *Ter 15/12:* 2x\n' +
    '• *Qua 16/12:* 3x\n' +
    '• *Qui 17/12:* 4x\n' +
    '• *Sex 18/12 (Grande Final):* 5x 🏆\n\n' +
    '👉 Bora pra cima, positivar a rota e garantir cada pedido com check-in: quem acelerar agora decide o campeonato na última semana! 💪\n\n' +
    '_As regras não mudam: só vale o que está no sistema._';
  const RX_PLACAR = /(\bpts\b|\bpontos\b(?!\s+(de\s+(ataque|aten[çc][ãa]o|venda|melhoria|apoio|contato)|fortes?|fracos?|percentuais))|\b\d+\s*ponto\b|\bponto\s+(na|da|no)\s+(liga|champions|tabela)|\bponto\(s\)|pontua[çc][ãa]o|coloca[çc][ãa]o|posi[çc][ãa]o\s+(na|da|no)\s+(liga|champions|tabela|artilharia)|\bl[íi]der\b|lideran[çc]a\s+da\s+liga|ranking\s+da\s+(liga|champions)|artilharia|placar(\s+acum\.)?|\d+\s*[ºª]\s*(lugar|de\s+\d+|colocad|na\s+liga|na\s+champions|na\s+filial|no\s+ranking|no\s+brasil)|\(\s*\d+\s*V\s+\d+\s*E\s+\d+\s*D\s*\)|\bG4\b|zona\s+de\s+rebaixamento|^🏆\s*\*Champions\b)/i;
  const RX_BOILERPLATE_LIGA = /^(📌\s*\*Quer detalhar\?|\*[012]\*\s+(Meus lances|Regras da Liga|Voltar ao menu)|_Liga:\s*lances com prova|_🟢\s*Hoje\s*\(|_Essa resposta ajudou\?)/i;
  function placarOcultoAtivo(desde, hoje) { const d = String(desde || '').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(d) && String(hoje || '') >= d; }
  function ocultaPlacar(texto) {
    const t = String(texto || ''); if (!t) return t;
    if (t.includes('Placar secreto nesta Semana Final') || /📜 \*Regras d[ao] (Liga|Champions)/.test(t)) return t;
    const L = t.split('\n'), fica = [];
    let tirou = 0;
    for (let l of L) {
      // lance fica, o valor sai: "Super Pedido (+5 pts)" -> "Super Pedido"
      const l2 = l.replace(/\s*[(·•-]?\s*[+\-−]\s*\d+\s*(pts|pontos?|ponto\(s\))(\s+na\s+(liga|champions))?(\s+cada)?\s*\)?/gi, '');
      if (l2 !== l) { tirou += 0; l = l2; }
      if (RX_PLACAR.test(l.replace(/​/g, ''))) tirou++; else fica.push(l);
    }
    if (fica.join('\n') !== t && !tirou) return fica.join('\n');
    if (!tirou) return t;
    const conteudoRestante = fica.filter((l) => l.trim() && !RX_BOILERPLATE_LIGA.test(l.replace(/​/g, '').trim()));
    const sobra = conteudoRestante.join('\n').replace(/​/g, '').replace(/[_*~\s]+/g, ' ').trim();
    if (sobra.length < 60 || tirou >= fica.filter((l) => l.trim()).length) return SUSPENSE_PLACAR;   // a mensagem era sobre a Liga
    return fica.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  async function evolution(cfg, caminho, corpo, ms) {
    const base = String(cfg && cfg.url || '').replace(/\/$/, '');
    if (!base || !cfg.key) return { ok: false, status: 0, erro: 'Evolution não configurada' };
    // PLACAR SECRETO: mensagem para vendedor/supervisor sai sem ponto, posicao ou placar (ver ocultaPlacar). Sem ler a flag: segue normal.
    if (cfg.db && corpo && (corpo.text || corpo.caption) && /^\/message\/send(Text|Media)/.test(caminho)) {
      try {
        const fl = await cfg.db.prepare("SELECT valor FROM config_flags WHERE chave = 'champions_oculta'").first();
        if (fl && placarOcultoAtivo(fl.valor, hojeSP())) {
          const fim = String(corpo.number || '').replace(/\D/g, '').slice(-8);
          const ct = fim.length === 8 ? await cfg.db.prepare("SELECT papel FROM bot_contatos WHERE substr(celular, -8) = ? AND ativo = 1 LIMIT 1").bind(fim).first() : null;
          if (ct && /^(vendedor|supervisor)$/i.test(String(ct.papel || ''))) {
            corpo = { ...corpo };
            if (corpo.text) corpo.text = ocultaPlacar(corpo.text);
            if (corpo.caption) corpo.caption = ocultaPlacar(corpo.caption);
          }
        }
      } catch (e) { /* sem a flag: nao bloqueia o envio */ }
    }
    // TRAVA TOTAL (10/12/2026: WhatsApp restringiu o numero do JOTA por excesso de mensagens automaticas; Vitorio: 'precisamos respeitar os envios automaticos').
    // Ponto unico por onde TODO envio passa: com config_flags 'wa_trava_total' = 'on', so sai mensagem para quem escreveu ao JOTA nas ultimas 24 h (resposta)
    // ou para o Vitorio. Sem conseguir ler a trava: na duvida, nao envia.
    // MODO 'cota' (Vitorio, 10/12/2026: 'usar a cota 80 15 5... inteligencia e nao quantidade'): resposta a quem escreveu em 24 h passa sempre;
    // mensagem que o JOTA INICIA passa so se: (a) a pessoa ainda nao recebeu nenhuma proativa hoje; (b) o papel dela (bot_contatos) cabe na cota
    // do dia = wa_teto.pessoas x 80% vendedor / 15% supervisor / 5% gerente (outros papeis = 0); (c) a ultima proativa do numero saiu ha 90 s ou mais.
    // Registro: tabela wa_proativo. Modos: 'on' = so resposta; 'cota' = regras acima; 'off' = sem trava.
    if (cfg.db && /^\/message\//.test(caminho) && !/sendReaction|sendPresence/.test(caminho)) {
      try {
        const db = cfg.db, num = String((corpo && corpo.number) || '').replace(/\D/g, ''), fim = num.slice(-8);
        const tv = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'wa_trava_total'").first();
        const modo = String((tv && tv.valor) || 'on').toLowerCase();
        // 17/12/2026 (21 de 30 vagas do dia gastas sem sair nada): a cota do dia (wa_cota, reservada antes em cotaEnvio) volta quando esta trava recusa o envio
        const devolve = async (erro) => { try { const d0 = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); await db.prepare('UPDATE wa_cota SET n = n - 1 WHERE dia = ? AND substr(celular, -8) = ? AND n > 0').bind(d0, fim).run(); await db.prepare('DELETE FROM wa_cota WHERE dia = ? AND substr(celular, -8) = ? AND n <= 0').bind(d0, fim).run(); } catch (e) {} return { ok: false, status: 0, erro }; };
        // cfg.excecaoTrava: envio unico autorizado pelo Vitorio (sprint de 19/12/2026, _lib/monitoria/curva_sup_sprint.js); vale so para aquela mensagem, a trava geral nao muda
        if (modo !== 'off' && fim !== '87525605' && !cfg.excecaoTrava) {
          const escreveu = fim.length === 8 ? await db.prepare("SELECT 1 x FROM bot_msgs WHERE direcao = 'in' AND quando > datetime('now', '-24 hours') AND substr(celular, -8) = ? LIMIT 1").bind(fim).first() : null;
          if (!escreveu) {
            if (modo !== 'cota') return devolve('trava total: so resposta (restricao do WhatsApp)');
            await db.prepare('CREATE TABLE IF NOT EXISTS wa_proativo (dia TEXT, fim TEXT, papel TEXT, quando TEXT, PRIMARY KEY (dia, fim))').run();
            const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
            const ja = await db.prepare('SELECT quando FROM wa_proativo WHERE dia = ? AND fim = ?').bind(dia, fim).first();
            if (ja && Date.now() - Date.parse(ja.quando) < 120e3) { /* continuacao da mesma mensagem (texto + figurinha/partes): passa */ }
            else if (ja) return devolve('trava: ja recebeu uma proativa hoje');
            else {
            const ult = await db.prepare('SELECT MAX(quando) q FROM wa_proativo WHERE dia = ?').bind(dia).first();
            if (ult && ult.q && Date.now() - Date.parse(ult.q) < 90e3) return devolve('trava: intervalo minimo de 90 s entre proativas');
            const ct = await db.prepare("SELECT papel FROM bot_contatos WHERE substr(celular, -8) = ? AND ativo = 1 LIMIT 1").bind(fim).first();
            const papel = String((ct && ct.papel) || '').toLowerCase();
            const P = { vendedor: 0.80, supervisor: 0.15, gerente: 0.05 }[papel] || 0;
            let teto = {}; try { teto = JSON.parse(((await db.prepare("SELECT valor FROM config_flags WHERE chave = 'wa_teto'").first()) || {}).valor || '{}'); } catch (e) {}
            const cap = Math.floor(Number(teto.pessoas || 30) * P);
            const usados = await db.prepare('SELECT COUNT(*) n FROM wa_proativo WHERE dia = ? AND papel = ?').bind(dia, papel).first();
            if (!cap || Number((usados && usados.n) || 0) >= cap) return devolve(`trava: cota de ${papel || 'sem papel'} esgotada (${cap}/dia)`);
            await db.prepare('INSERT INTO wa_proativo (dia, fim, papel, quando) VALUES (?, ?, ?, ?)').bind(dia, fim, papel, new Date().toISOString()).run();
            }
          }
        }
      } catch (e) { return { ok: false, status: 0, erro: 'trava total: sem ler a trava, nao envia' }; }
    }
    try {
      const r = await fetch(`${base}${caminho}/${cfg.instancia || 'ceven-noc'}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.key }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(ms || 20000) });
      let j = null; try { j = await r.json(); } catch (e) {}
      return { ok: r.ok, status: r.status, resposta: j };
    } catch (e) { return { ok: false, status: 0, erro: String(e && e.message || e) }; }
  }
  async function evolutionGet(cfg, caminho, query, ms) {
    const base = String(cfg && cfg.url || '').replace(/\/$/, '');
    if (!base || !cfg.key) return { ok: false, status: 0, erro: 'Evolution não configurada' };
    try {
      const qs = query ? '?' + new URLSearchParams(query).toString() : '';
      const r = await fetch(`${base}${caminho}/${cfg.instancia || 'ceven-noc'}${qs}`, { method: 'GET', headers: { apikey: cfg.key }, signal: AbortSignal.timeout(ms || 20000) });
      let j = null; try { j = await r.json(); } catch (e) {}
      return { ok: r.ok, status: r.status, resposta: j };
    } catch (e) { return { ok: false, status: 0, erro: String(e && e.message || e) }; }
  }
  const evoCfg = (env) => ({ url: env.EVO_URL, key: env.EVO_KEY, instancia: env.EVO_INSTANCE || 'ceven-noc', db: env.DB || null });

  // ANTIBAN: Spintax simples — resolve {Olá|Oi|Bom dia}
  function resolverSpintax(t) {
    let s = String(t || '');
    const rx = /\{([^{}]+)\}/g;
    while (rx.test(s)) {
      s = s.replace(rx, (_, opcoes) => {
        const arr = opcoes.split('|');
        return arr[Math.floor(Math.random() * arr.length)];
      });
    }
    return s;
  }

  // ANTIBAN: Injeção de caractere invisível (\u200B) entre palavras para gerar hash único por envio
  function injetarZeroWidth(t) {
    const palavras = String(t || '').split(' ');
    return palavras.map((p) => (Math.random() < 0.25 ? '\u200B' + p : p)).join(' ');
  }

  // ANTIBAN: Prepara o texto com Spintax e hash dinâmico
  function textoAntiban(t) {
    return injetarZeroWidth(resolverSpintax(t));
  }

  // ANTIBAN: delay de digitação humano proporcional ao tamanho do texto.
  // 11/11/2026 (Vitorio: 'simular uma pessoa digitando pensando no PACE real'): 3 a 12 s (era 2 a 6 s; uma mensagem de 10 linhas saia em 6 s),
  // com variacao de +-20% para nunca repetir o mesmo tempo.
  function delayDigitacao(t) {
    const tam = String(t || '').length;
    const base = Math.min(12000, Math.max(3000, 1500 + tam * 18));
    return Math.round(base * (0.8 + Math.random() * 0.4));
  }

  // ANTIBAN: Gaussian Jitter para intervalos entre mensagens (Box-Muller)
  function gaussianJitterMs(mediaSeg = 25, desvioSeg = 6, minimoSeg = 15) {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    const seg = Math.max(minimoSeg, mediaSeg + z * desvioSeg);
    return Math.round(seg * 1000);
  }

  // ANTIBAN: Envio seguro com presença nativa (composing), delay humano e linkPreview desativado
  const enviarTexto = (cfg, numero, texto, opcoes = {}) => {
    const numLimpo = String(numero).includes('@g.us') ? String(numero).trim() : String(numero).replace(/\D/g, '');
    const tFinal = opcoes.puro ? texto : textoAntiban(texto);
    const delay = opcoes.delayMs || delayDigitacao(tFinal);
    const corpo = {
      number: numLimpo,
      text: tFinal,
      delay: delay,
      presence: 'composing',
      linkPreview: false
    };
    return evolution(cfg, '/message/sendText', corpo, (opcoes.timeoutMs || 25000) + delay);
  };

  // ANTIBAN (09/11/2026): porta unica para figurinha, imagem, documento e audio — mesmo "digitando/gravando" humano do texto,
  // legenda com hash unico e sem previa de link. Nenhum arquivo chama '/message/sendMedia|sendSticker|sendWhatsAppAudio' direto (teste 16).
  const ROTAS_MIDIA = ['/message/sendMedia', '/message/sendSticker', '/message/sendWhatsAppAudio'];
  const enviarMidia = (cfg, caminho, corpo, opcoes = {}) => {
    if (!ROTAS_MIDIA.includes(caminho)) return Promise.resolve({ ok: false, status: 0, erro: 'rota de midia invalida: ' + caminho });
    const c = { ...corpo };
    if (c.number && !String(c.number).includes('@g.us')) c.number = String(c.number).replace(/\D/g, '');
    if (c.caption) c.caption = opcoes.puro ? c.caption : textoAntiban(c.caption);
    const delay = opcoes.delayMs || (caminho === '/message/sendSticker' ? 1500 + Math.round(Math.random() * 1500) : delayDigitacao(c.caption || 'x'.repeat(120)));
    c.delay = delay;
    c.presence = caminho === '/message/sendWhatsAppAudio' ? 'recording' : 'composing';
    c.linkPreview = false;
    return evolution(cfg, caminho, c, (opcoes.timeoutMs || 35000) + delay);
  };

  // ANTIBAN (09/11/2026): pausa entre envios em LOTE (pessoas diferentes ou varias partes seguidas). Nunca sleep fixo.
  // 21/11/2026: REACAO numa mensagem recebida (o JOTA da 👍 em 'ok/valeu/obrigado', como uma pessoa faz)
  const enviarReacao = (cfg, remoteJid, msgId, emoji = '👍') => evolution(cfg, '/message/sendReaction', { key: { remoteJid, fromMe: false, id: msgId }, reaction: emoji });
  const pausaEntreEnvios = (mediaSeg = 24, desvioSeg = 5, minimoSeg = 18) => new Promise((ok) => setTimeout(ok, gaussianJitterMs(mediaSeg, desvioSeg, minimoSeg)));

  const R = { ocultaPlacar, placarOcultoAtivo, SUSPENSE_PLACAR, CANAIS_VAREJO, CANAIS_AS, CANAIS_GESTAO, SKU_IGNORADO, ehVarejo, ehAS, ehGestao, canalCurto, relogioSP, hojeSP, horaSP, brl, evolution, evolutionGet, evoCfg, enviarTexto, enviarMidia, enviarReacao, pausaEntreEnvios, resolverSpintax, injetarZeroWidth, textoAntiban, delayDigitacao, gaussianJitterMs };
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
  raiz.REGRAS = R;
})(typeof globalThis !== 'undefined' ? globalThis : this);
