// =========================================================================
// FICHA: functions/_lib/jota/comando_admin.js  (28/11/2026)
// MODO COMANDO DO JOTA (Vitorio: "quando eu começar a frase com JOTA FAZER..."; "falando contigo no modo desenvolvimento pelo Jota";
//   Curador: "já precisa me dar as ideias de como resolver... e eu comando direto por aqui").
// Só para os números em config_flags 'jota_admins' (padrão: o Vitório). Tudo que muda algo pede "SIM" antes.
//   JOTA FAZER bloquear|liberar|padrao <assunto> para <rca|nome>     -> permissão por assunto (mesma regra do painel /liberacoes)
//   JOTA FAZER liberar acesso <nome|celular>                         -> aprova pedido de acesso pendente (aviso sai pela fila antiban)
//   JOTA FAZER acao <id> <dd/mm>-<dd/mm> vendedor <N> = <P> supervisor <M> = <Q>   -> ação especial "sem compra no mês"
//   JOTA FAZER tarefas                                               -> fila de desenvolvimento
//   JOTA FAZER <qualquer outra coisa>                                -> vira tarefa de desenvolvimento (jota_dev_tarefas)
//   APROVAR <n> / DESCARTAR <n>                                      -> itens do Curador (sinônimo entra no dicionário; o resto vira tarefa)
//   SIM / NÃO                                                        -> confirma ou cancela o comando pendente
// =========================================================================
import { ASSUNTOS } from './permissoes.js';
import { achaSupervisor, analiseSupervisor } from './respostas/analise_supervisor.js';   // analise na hora (29/11/2026)

const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const tit = (s) => String(s || '').toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());

export async function tabelasAdmin(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS jota_dev_tarefas (id INTEGER PRIMARY KEY AUTOINCREMENT, criado_em TEXT DEFAULT CURRENT_TIMESTAMP, origem TEXT, texto TEXT NOT NULL,
      categoria TEXT, exemplo TEXT, status TEXT DEFAULT 'aberta', resposta TEXT, feito_em TEXT)`),
    db.prepare('CREATE TABLE IF NOT EXISTS jota_admin_pendente (celular TEXT PRIMARY KEY, acao_json TEXT NOT NULL, resumo TEXT, criado_em TEXT DEFAULT CURRENT_TIMESTAMP)'),
    db.prepare('CREATE TABLE IF NOT EXISTS jota_sinonimos (termo TEXT PRIMARY KEY, significa TEXT NOT NULL, origem TEXT, criado_em TEXT DEFAULT CURRENT_TIMESTAMP)'),
  ]);
}

export async function ehAdmin(db, celular) {
  let L = ['554187525605'];
  try { const r = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'jota_admins'").first(); if (r && r.valor) L = JSON.parse(r.valor); } catch (e) {}
  const c = String(celular || '').replace(/\D/g, '');
  return L.some((x) => { const a = String(x).replace(/\D/g, ''); return a === c || a.slice(-8) === c.slice(-8); });
}

/** A mensagem é um comando de administrador? (SIM/NÃO só contam se houver comando pendente) */
export async function ehComando(db, celular, texto) {
  const t = sem(texto);
  if (/^JOTA\s+FAZER\b|^(APROVAR|DESCARTAR)\s+\d/.test(t)) return true;
  if (/^(SIM|NAO|NÃO|CONFIRMO|CANCELA)\W*$/.test(t)) { const p = await db.prepare('SELECT 1 FROM jota_admin_pendente WHERE celular = ?').bind(celular).first().catch(() => null); return !!p; }
  return false;
}

async function tokenAdmin(db) { const r = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'jota_admin_token'").first(); return r && r.valor; }
async function api(origin, db, metodo, caminho, corpo) {
  const r = await fetch(origin + caminho, { method: metodo, headers: { 'Content-Type': 'application/json', 'x-chave': await tokenAdmin(db) }, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(60000) });
  return r.json().catch(() => ({ erro: 'resposta invalida' }));
}
async function pendura(db, celular, acao, resumo) {
  await db.prepare('INSERT INTO jota_admin_pendente (celular, acao_json, resumo) VALUES (?, ?, ?) ON CONFLICT(celular) DO UPDATE SET acao_json = excluded.acao_json, resumo = excluded.resumo, criado_em = CURRENT_TIMESTAMP').bind(celular, JSON.stringify(acao), resumo).run();
  return `${resumo}\n\n*Confirma?* Responda *SIM* para executar ou *NÃO* para cancelar.`;
}
async function novaTarefa(db, origem, texto, categoria = null, exemplo = null) {
  const r = await db.prepare('INSERT INTO jota_dev_tarefas (origem, texto, categoria, exemplo) VALUES (?, ?, ?, ?) RETURNING id').bind(origem, String(texto).slice(0, 1500), categoria, exemplo ? String(exemplo).slice(0, 300) : null).first();
  return r && r.id;
}
async function achaContato(db, alvo) {
  const a = String(alvo || '').trim(), dig = a.replace(/\D/g, '');
  if (/^\d{1,5}$/.test(a)) return (await db.prepare("SELECT * FROM bot_contatos WHERE rca = ? AND papel IN ('vendedor','supervisor')").bind(a).all()).results || [];
  if (dig.length >= 8) return (await db.prepare('SELECT * FROM bot_contatos WHERE substr(celular, -8) = ?').bind(dig.slice(-8)).all()).results || [];
  return (await db.prepare('SELECT * FROM bot_contatos WHERE UPPER(nome) LIKE ? LIMIT 6').bind('%' + sem(a) + '%').all()).results || [];
}
const descr = (c) => `${c.rca ? c.rca + ' - ' : ''}${tit(c.nome)} (${c.papel}${c.filial ? ', ' + c.filial : ''})`;

export async function respComandoAdmin(env, origin, celular, texto) {
  const db = env.DB; await tabelasAdmin(db);
  const t = sem(texto);
  // ---------- SIM / NAO
  if (/^(SIM|CONFIRMO)\W*$/.test(t) || /^(NAO|NÃO|CANCELA)\W*$/.test(t)) {
    const p = await db.prepare('SELECT * FROM jota_admin_pendente WHERE celular = ?').bind(celular).first();
    if (!p) return 'Nenhum comando esperando confirmação.';
    await db.prepare('DELETE FROM jota_admin_pendente WHERE celular = ?').bind(celular).run();
    if (/^(NAO|NÃO|CANCELA)/.test(t)) return '❌ Cancelado. Nada foi alterado.';
    const a = JSON.parse(p.acao_json);
    if (a.tipo === 'permissao') {
      const ok = []; for (const cel of a.celulares) { const r = await api(origin, db, 'POST', '/api/jota-contatos', { acao: 'permissoes', celular: cel, assunto: a.assunto, estado: a.estado }); if (r && r.ok) ok.push(cel); }
      return `✅ Feito: *${a.assunto_nome}* → *${a.estado}* para ${ok.length} de ${a.celulares.length} pessoa(s). Registrado no histórico.`;
    }
    if (a.tipo === 'aprovar_acesso') { const r = await api(origin, db, 'POST', '/api/jota-contatos', { acao: 'aprovar', celular: a.celular }); return r && (r.ok || r.aprovado) ? `✅ Acesso liberado: ${a.nome}. A boas-vindas sai pela fila (respeitando o limite do WhatsApp).` : `⚠️ Não consegui liberar: ${JSON.stringify(r).slice(0, 160)}`; }
    if (a.tipo === 'acao') { const r = await api(origin, db, 'POST', '/api/acao-especial', a.corpo); return r && r.ok ? `✅ Ação *${a.corpo.nome}* criada (${a.corpo.inicio} a ${a.corpo.fim}). Entra na Champions de hora em hora, só em dia útil.` : `⚠️ Não criei a ação: ${JSON.stringify(r).slice(0, 160)}`; }
    if (a.tipo === 'aprovar_curador') {
      const out = [];
      for (const it of a.itens) {
        if (it.categoria === 'SINONIMO_CAMPO' && it.termo && it.significa) { await db.prepare('INSERT INTO jota_sinonimos (termo, significa, origem) VALUES (?, ?, ?) ON CONFLICT(termo) DO UPDATE SET significa = excluded.significa').bind(sem(it.termo), it.significa, 'curador #' + it.id).run(); out.push(`#${it.id}: o Jota agora entende "${it.termo}" como "${it.significa}"`); }
        else { const id = await novaTarefa(db, 'curador #' + it.id, it.acao, it.categoria, it.exemplo); out.push(`#${it.id}: virou a tarefa de desenvolvimento *T${id}*`); }
        await db.prepare("UPDATE jota_aprendizados SET acao_sugerida = acao_sugerida || ' [APROVADO]' WHERE id = ?").bind(it.id).run().catch(() => {});
      }
      return '✅ ' + out.join('\n✅ ');
    }
    return 'Comando pendente desconhecido; nada foi feito.';
  }
  // ---------- APROVAR / DESCARTAR itens do Curador
  const mA = t.match(/^(APROVAR|DESCARTAR)\s+([\d ,E]+)/);
  if (mA) {
    const ids = [...new Set((mA[2].match(/\d+/g) || []).map(Number))];
    const { results: I } = await db.prepare(`SELECT * FROM jota_aprendizados WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
    if (!I || !I.length) return `Não achei os itens ${ids.join(', ')} do Curador.`;
    if (mA[1] === 'DESCARTAR') { for (const it of I) await db.prepare("UPDATE jota_aprendizados SET acao_sugerida = acao_sugerida || ' [DESCARTADO]' WHERE id = ?").bind(it.id).run(); return `🗑️ Descartado(s): ${I.map((x) => '#' + x.id).join(', ')}.`; }
    const itens = I.map((it) => ({ id: it.id, categoria: it.categoria, termo: it.categoria === 'SINONIMO_CAMPO' ? it.pergunta_exemplo : null, significa: it.sinonimo_chave || null, acao: it.acao_sugerida, exemplo: it.pergunta_exemplo }));
    const resumo = itens.map((it) => it.categoria === 'SINONIMO_CAMPO' && it.significa ? `• #${it.id}: ensinar que "${it.termo}" = "${it.significa}"` : `• #${it.id}: abrir tarefa de desenvolvimento — ${String(it.acao).slice(0, 120)}`).join('\n');
    return pendura(db, celular, { tipo: 'aprovar_curador', itens }, `🧠 *Aprovar do Curador:*\n${resumo}`);
  }
  // ---------- JOTA FAZER ...
  const cmd = String(texto).replace(/^\s*jota\s+fazer\s*/i, '').trim(), c = sem(cmd);
  if (!c || /^TAREFAS?\W*$/.test(c)) {
    const { results: T } = await db.prepare("SELECT id, texto, status, criado_em FROM jota_dev_tarefas WHERE status IN ('aberta','em_andamento') ORDER BY id DESC LIMIT 15").all();
    return T && T.length ? `🛠️ *Fila de desenvolvimento* (${T.length})\n` + T.map((x) => `• *T${x.id}* [${x.status}] ${String(x.texto).slice(0, 110)}`).join('\n') : '🛠️ Fila de desenvolvimento vazia.';
  }
  // ANALISE NA HORA (29/11/2026, Vitorio: "Eu queria a análise agora... não depois"): "JOTA FAZER análise da supervisora X de TPH"
  if (/^ANALIS/.test(c) || /\bANALISE\b/.test(c)) {
    const al = await achaSupervisor(db, cmd);
    if (al && !al.varios) return await analiseSupervisor(db, al);
    if (al && al.varios) return `Achei mais de um supervisor: ${al.varios.map((s) => `${s.sup_nome} (${s.filial})`).join(', ')}. Diga o nome e a filial.`;
  }
  // permissao por assunto
  const mP = c.match(/^(BLOQUEAR|LIBERAR|PADRAO|PADRÃO)\s+(.+?)\s+(?:PARA|PRO|PRA|DO|DA|DE)\s+(.+)$/);
  if (mP && !/^ACESSO\b/.test(mP[2])) {
    const a = ASSUNTOS.find((x) => x.re.test(mP[2]) || sem(x.nome).includes(mP[2]) || x.id === mP[2].toLowerCase());
    if (!a) return `Não reconheci o assunto "${tit(mP[2])}". Assuntos: ${ASSUNTOS.map((x) => x.id).join(', ')}.`;
    const C = await achaContato(db, mP[3]);
    if (!C.length) return `Não achei ninguém com "${tit(mP[3])}". Use o código (ex.: 367), o nome ou o celular.`;
    if (C.length > 5) return `"${tit(mP[3])}" bate com ${C.length} pessoas. Seja mais específico (código ou nome completo).`;
    const estado = /^BLOQ/.test(mP[1]) ? 'bloqueado' : /^LIB/.test(mP[1]) ? 'liberado' : 'padrao';
    return pendura(db, celular, { tipo: 'permissao', assunto: a.id, assunto_nome: a.nome, estado, celulares: C.map((x) => x.celular) }, `🔐 *${tit(mP[1])} ${a.nome}* para:\n${C.map((x) => '• ' + descr(x)).join('\n')}`);
  }
  // aprovar pedido de acesso
  const mL = c.match(/^LIBERAR\s+ACESSO\s+(?:D[OA]\s+)?(.+)$/);
  if (mL) {
    const C = (await achaContato(db, mL[1])).filter((x) => x.situacao === 'pendente');
    if (!C.length) return `Não achei pedido de acesso pendente para "${tit(mL[1])}".`;
    if (C.length > 1) return `Há ${C.length} pedidos com "${tit(mL[1])}":\n${C.map((x) => '• ' + descr(x) + ' · ' + x.celular).join('\n')}\nMande de novo com o celular.`;
    return pendura(db, celular, { tipo: 'aprovar_acesso', celular: C[0].celular, nome: descr(C[0]) }, `📲 *Liberar acesso ao Jota:* ${descr(C[0])} · ${C[0].celular}`);
  }
  // acao especial no formato fixo
  const mC = c.match(/^ACAO\s+([A-Z0-9_]{3,30})\s+(\d{1,2})\/(\d{1,2})\s*(?:-|A|ATE)\s*(\d{1,2})\/(\d{1,2})\s+VENDEDOR\s+(\d+)\s*=\s*(\d+)\s+SUPERVISOR\s+(\d+)\s*=\s*(\d+)/);
  if (mC) {
    const ano = new Date().getUTCFullYear(), d = (dd, mm) => `${ano}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    const corpo = { id: mC[1].toLowerCase(), nome: tit(mC[1].replace(/_/g, ' ')), inicio: d(mC[2], mC[3]), fim: d(mC[4], mC[5]), regra: { tipo: 'sem_compra_mes', vend: { bloco: +mC[6], pontos: +mC[7] }, sup: { bloco: +mC[8], pontos_tabela: +mC[9] } }, criado_por: 'JOTA FAZER ' + celular };
    return pendura(db, celular, { tipo: 'acao', corpo }, `⚡ *Ação especial ${corpo.nome}* (${mC[2]}/${mC[3]} a ${mC[4]}/${mC[5]}, só dias úteis)\n• Vendedor: a cada ${mC[6]} clientes que não compraram no mês = +${mC[7]} pontos\n• Supervisor: a cada ${mC[8]} clientes da equipe = +${mC[9]} na tabela`);
  }
  if (/^ACAO\b/.test(c)) return '⚡ Para criar uma ação use:\n*JOTA FAZER acao NOME dd/mm-dd/mm vendedor 10 = 3 supervisor 20 = 1*\n(hoje só o tipo "clientes que não compraram no mês"; outro tipo de ação vira tarefa de desenvolvimento: mande o texto livre.)';
  // qualquer outra coisa: tarefa de desenvolvimento
  const id = await novaTarefa(db, 'JOTA FAZER', cmd);
  return `🛠️ Anotado como tarefa de desenvolvimento *T${id}*:\n"${cmd.slice(0, 300)}"\n\nO agente de IA pega em até 5 min e te responde aqui (mudança de código fica commitada; publicar continua com o seu "publica"). Peça *JOTA FAZER tarefas* para ver a fila.`;
}

/** Sinônimos aprovados (Curador): troca o termo pelo significado antes de entender a pergunta. Em memória 5 min. */
let cacheSin = { em: 0, L: [] };
export async function aplicaSinonimos(db, texto) {
  try {
    if (Date.now() - cacheSin.em > 300000) { const { results } = await db.prepare('SELECT termo, significa FROM jota_sinonimos').all(); cacheSin = { em: Date.now(), L: results || [] }; }
    let out = String(texto || '');
    for (const s of cacheSin.L) { const re = new RegExp(`\\b${s.termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'); if (re.test(sem(out))) out = sem(out).replace(re, s.significa); }
    return out;
  } catch (e) { return texto; }
}
