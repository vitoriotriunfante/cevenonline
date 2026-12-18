// =========================================================================
// FICHA: functions/_lib/monitoria/cerebro_envio.js   (Vitorio, 08/12/2026: "amanha ja comeca cedo com os vendedores" — "todas as filiais obedecendo as prioridades")
// O QUE E: o ENVIO do cerebro do MONITOR.IA. Quem decide quem recebe e o cerebro (cerebro.js: nota, escada e janelas); aqui so se entrega:
//   - VENDEDOR: 1 mensagem por toque (o que caiu, o que fazer e os clientes para priorizar, com o ciclo de compra);
//   - SUPERVISOR: 1 mensagem por toque juntando todos os vendedores dele que subiram para ele nesta rodada;
//   - GERENTE: 1 resumo por filial (ou grupo, em TPH/MCD) com quem ja passou pelo supervisor e nao mudou.
// Prioridade: maior nota primeiro (a cota antiban do dia e dividida com o resto do Jota; quem tem mais problema recebe antes).
// Trava: config_flags 'cerebro_envio' = 'on' (qualquer outro valor = so monitora). Cota: cotaEnvio(manual) — passa pela pausa "so responder",
// mas respeita o teto de pessoas/mensagens do dia (config_flags wa_teto). Registro: monitoria_envios (regra CEREBRO:<nivel>) + bot_msgs.
// =========================================================================
import { cotaEnvio } from '../jota/base.js';
import R from '../../../public/regras.js';
import { podeVendedor } from './regra_proativo.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const mesmoNome = (a, b) => { const A = norm(a).split(' '), B = norm(b).split(' '); if (!A[0] || !B[0]) return false; return norm(a) === norm(b) || (A[0] === B[0] && A.length > 1 && B.length > 1 && A[1] === B[1]); };

const tt = (s) => String(s || '').toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());
// 09/12/2026 (Vitorio: "o importante e vender o que esta na sugestao"): 3 produtos do +MIX do cliente (public/mix_rec/FIL.json)
const mixDe = (c) => (c && c.mix && c.mix.length ? `
   🧺 +MIX: ${c.mix.slice(0, 3).map((p) => `${tt(p[1])} (cód. ${p[0]})`).join(' · ')}` : '');
function linhaCliente(c) {
  if (!c) return '';
  const nm = c.nome ? `${tt(c.nome).slice(0, 32)} ` : '';
  if (c.compra_vence_hoje) return `• ${nm}#${c.cliente}: compra a cada ~${c.ciclo_dias} dias e está há ${c.dias_sem_compra}${c.ticket_medio ? ` (ticket R$ ${c.ticket_medio})` : ''}` + mixDe(c);
  if (c.compra_em_pct_das_visitas != null) return `• ${nm}#${c.cliente}: compra em ${c.compra_em_pct_das_visitas}% das visitas${c.ticket_medio ? ` (ticket R$ ${c.ticket_medio})` : ''}` + mixDe(c);
  return `• ${nm}#${c.cliente}` + mixDe(c);
}

// na mensagem, so o que esta pior que o PROPRIO normal dele (o sinal pode ter pontuado so por colegas + repeticao)
const sinaisDele = (v) => { const S = v.sinais || []; const d = S.filter((s) => s.criterios && s.criterios.normal); return (d.length ? d : S).slice(0, 2); };

function textoVendedor(v) {
  const L = [`🎯 *${v.nome}*, prioridades para destravar seu dia:`];
  for (const s of sinaisDele(v)) L.push(`• *${s.nome}:* ${s.detalhe}`);
  if (v.incentivo) L.push('', `👉 ${v.incentivo.charAt(0).toUpperCase()}${v.incentivo.slice(1)}`);
  const salv = (v.salvar || []).slice(0, 3);
  if (salv.length) {
    L.push('', '*Onde atacar primeiro (com sugestão +MIX):*');
    for (const c of salv) L.push(linhaCliente(c));
  }
  const semVenda = (v.visitas || []).filter((x) => !x.vendeu).sort((a, b) => (b.seguidas || 0) - (a.seguidas || 0));
  if (semVenda.length) {
    L.push('', `*Visitas sem venda hoje (${semVenda.length}):*`);
    for (const x of semVenda.slice(0, 6)) {
      const nm = x.nome ? tt(x.nome).slice(0, 30) : 'Cliente';
      const tempo = x.ci ? `${x.ci}${x.min != null ? ` (${x.min} min)` : ''}` : 'sem check-in';
      const mot = x.motivo ? String(x.motivo).toLowerCase() : 'sem pedido';
      const dsc = x.dias_sem_compra != null ? ` · ${x.dias_sem_compra}d` : '';
      const seg = x.seguidas >= 2 ? ` · ⚠️ ${x.seguidas}ª seguida` : '';
      L.push(`• ${nm} (#${x.cliente}) · ${tempo} · ${mot}${dsc}${seg}`);
    }
    if (semVenda.length > 6) L.push(`… e mais ${semVenda.length - 6} sem venda`);
    L.push('', '🎙️ *Algum bloqueio nesses clientes?* Me diga aqui (texto ou áudio) para eu alinhar com seu supervisor.');
  }
  return L.join('\n');
}

function textoSupervisor(sup, V) {
  const unicos = [...new Map((V || []).map((v) => [String(v.rca), v])).values()];
  const L = [`📋 *${sup}*, ${unicos.length === 1 ? '1 vendedor precisa' : `${unicos.length} vendedores precisam`} de apoio em campo agora:`];
  for (const v of unicos) {
    L.push('', `*${v.nome}*`);
    for (const s of sinaisDele(v)) L.push(`• ${s.nome}: ${s.detalhe}`);
    if (v.salvar && v.salvar[0]) L.push(`Prioridade de venda: ${linhaCliente(v.salvar[0]).slice(2)}`);
    if (v.justif_seguidas && v.justif_seguidas.length) {
      L.push(`Justificativas repetidas: ${v.justif_seguidas.slice(0, 3).map((c) => `#${c.cliente} (${c.vezes}x)`).join(', ')}${v.justif_seguidas.length > 3 ? ` e mais ${v.justif_seguidas.length - 3}` : ''} — acompanhe junto.`);
    }
  }
  return L.join('\n');
}

function textoGerente(fil, V) {
  const L = [`📊 *${fil} — Ação gerencial*: vendedores ainda abaixo do normal após alinhamento em campo:`];
  const porSup = new Map();
  for (const v of V || []) {
    const k = v.sup || 'Sem supervisor';
    if (!porSup.has(k)) porSup.set(k, []);
    porSup.get(k).push(v);
  }
  for (const [sup, Lst] of porSup) {
    L.push('', `*Sup. ${sup}:*`);
    for (const v of Lst) {
      const det = sinaisDele(v).map((s) => `${s.nome} (${s.detalhe})`).join(' · ') || 'nota ' + v.nota;
      L.push(`• *${v.nome}*: ${det}`);
    }
  }
  L.push('', '👉 Alinhe com o supervisor o cliente prioritário para destravar hoje.');
  return L.join('\n');
}

async function entrega(env, db, { dry, regra, papel, celular, nome, filial, rca, texto, nota, hoje }) {
  if (dry) return { previa: true, para: nome, celular: String(celular).slice(0, 4) + '…' + String(celular).slice(-4), texto };
  // DIVISAO DA COTA (Vitorio, 09/12/2026: '80% vendedores 15% supervisor e 5% gerente'): pessoas distintas por papel no dia, sobre o teto de pessoas (wa_teto)
  const P = { vendedor: 0.80, supervisor: 0.15, gerente: 0.05 }[papel] || 0;
  let tf = {}; try { tf = JSON.parse(((await db.prepare("SELECT valor FROM config_flags WHERE chave = 'wa_teto'").first()) || {}).valor || '{}'); } catch (e) {}
  const capPapel = Math.max(1, Math.floor(Number(tf.pessoas || 40) * P));
  const ja = await db.prepare("SELECT COUNT(DISTINCT celular) n, SUM(celular = ?) eu FROM monitoria_envios WHERE data = ? AND regra_id = ? AND status = 'ENVIADO'").bind(celular, hoje, regra).first().catch(() => ({ n: 0 }));
  let status = 'ERRO';
  // 1 POR PESSOA POR DIA (Vitorio, 10/12/2026: 'mandou basicamente a mesma msg as 10 depois as 11... o cara vai bloquear a gente'): parceiro, nao cobrador
  if (ja && Number(ja.eu) > 0) return 'JA_RECEBEU_HOJE';
  // 18/12/2026: vendedor passa pela regra unica (PJ nunca, 1 proativa por dia somando jogo/foco, cobranca de resultado so a partir das 10:30 locais)
  let motivo = null;
  if (papel === 'vendedor') { const pode = await podeVendedor(db, { celular, filial, rca, tipo: 'resultado' }); if (!pode.ok) { if (pode.espera) return 'ESPERA'; motivo = pode.motivo; } }
  // o registro em monitoria_envios ja falhou calado (10/12 11h05): confere tambem a conversa
  const jb = await db.prepare("SELECT 1 x FROM bot_msgs WHERE celular = ? AND direcao = 'out' AND tipo = 'proativo_cerebro' AND quando >= ? LIMIT 1").bind(celular, hoje + ' 03:00:00').first().catch(() => null);
  if (jb) return 'JA_RECEBEU_HOJE';
  if (motivo) status = 'ADIADO';
  else if (ja && Number(ja.n) >= capPapel) { status = 'COTA_PAPEL'; motivo = `cota do papel ${papel} (${capPapel}/dia)`; }
  else try {
    const cota = await cotaEnvio(env, celular, { manual: true });
    if (!cota.ok) { status = 'BLOQUEADO_COTA'; motivo = 'cota do dia (wa_teto) esgotada'; }
    else {
      const rt = await R.enviarTexto(R.evoCfg(env), celular, texto);
      status = rt && rt.ok ? 'ENVIADO' : 'ERRO'; if (status !== 'ENVIADO') motivo = String((rt && rt.erro) || 'falha no envio').slice(0, 160);
      if (status === 'ENVIADO') await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'proativo_cerebro')").bind(celular, nome, texto.slice(0, 2500)).run().catch(() => {});
    }
  } catch (e) { status = 'ERRO'; motivo = String(e && e.message || e).slice(0, 160); }
  await db.prepare('INSERT INTO monitoria_envios (regra_id, data, celular, destino_real, papel, filial, rca, modo, texto_preview, bonequinho, status, enviado_em, motivo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(regra, hoje, celular, nome, papel, filial, rca != null ? String(rca) : null, 'CEREBRO', texto.length > 1800 ? texto.slice(0, 1500) + '\n…\n' + texto.slice(-290) : texto, 'nota:' + nota, status, new Date().toISOString(), motivo).run().catch(() => {});
  return status;
}

export async function enviaCerebro(env, res, { dry = false, todos = false } = {}) {
  const db = env.DB;
  if (!res || !Array.isArray(res.vendedores) || !res.vendedores.length) return { pulado: 'sem leitura' };
  const flag = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'cerebro_envio'").first().catch(() => null);
  if (!dry && (!flag || String(flag.valor || '').toLowerCase() !== 'on')) return { pulado: 'envio desligado (so monitora)' };
  const F = res.filial, hoje = res.hoje || R.hojeSP();
  const T = res.vendedores.filter((v) => (todos ? v.nota >= (res.limiar || 4) && v.escada && v.escada.nivel && v.escada.nivel !== 'melhorou' : v.escada && v.escada.toque_agora && v.destino)).map((v) => (todos && !v.destino ? { ...v, destino: v.escada.nivel } : v)).sort((a, b) => b.nota - a.nota);
  // GRUPO DE COMPARACAO (Vitorio, 09/12/2026: "quero os 6 agora"): 10% dos vendedores, sorteio fixo por filial+rca, ficam SEM aviso
  // (nem para o vendedor, nem no resumo do supervisor/gerente) de 10/12 a 23/12/2026. A leitura (cerebro_dia) continua; o envio vira CONTROLE.
  const hsh = (s) => { let x = 2166136261; for (const ch of s) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619) >>> 0; } return x; };
  const controle = (rca) => hoje >= '2026-12-10' && hoje <= '2026-12-23' && hsh('ctl-dez26|' + F + '|' + Number(rca)) % 10 === 0;
  for (const v of T.filter((x) => controle(x.rca))) {
    if (!dry) await db.prepare('INSERT INTO monitoria_envios (regra_id, data, celular, destino_real, papel, filial, rca, modo, texto_preview, bonequinho, status, enviado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind('CEREBRO:' + (v.destino || 'vendedor'), hoje, '-', v.nome, v.destino || 'vendedor', F, String(v.rca), 'CEREBRO', 'grupo de comparacao: sem aviso', 'nota:' + v.nota, 'CONTROLE', new Date().toISOString()).run().catch(() => {});
  }
  const T0 = T.length; for (let i = T.length - 1; i >= 0; i--) if (controle(T[i].rca)) T.splice(i, 1);
  if (!T.length) return { filial: F, enviados: 0, controle: T0 };
  const { results: C } = await db.prepare("SELECT celular, nome, papel, filial, grupo, rca, supervisor FROM bot_contatos WHERE ativo = 1 AND COALESCE(situacao, 'ativo') = 'ativo' AND papel IN ('vendedor', 'supervisor', 'gerente') AND upper(substr(filial, 1, 3)) = ?").bind(F).all();
  const CT = C || [];
  // +MIX de cada cliente a priorizar (mesma lista do /mix e do JOTA)
  try {
    // mesma fonte do JOTA (respOferecer): GitHub atualizado pelo +MIX; o arquivo publicado no site e so reserva
    const { gh } = await import('../jota/fontes.js');
    let txt = await gh('public/mix_rec/' + F + '.json').catch(() => null);
    if (!txt && env.ASSETS) { const rq = await env.ASSETS.fetch(new Request('https://x/mix_rec/' + F + '.json')); txt = rq.ok ? await rq.text() : null; }
    const MR = txt ? (JSON.parse(txt).clientes || {}) : {};
    for (const v of T) for (const c of v.salvar || []) if (c.cnpj && MR[c.cnpj]) c.mix = MR[c.cnpj].rec || [];
  } catch (e) { /* sem +MIX: segue sem a linha */ }
  const out = [];
  // vendedores
  for (const v of T.filter((x) => x.destino === 'vendedor')) {
    const c = CT.find((x) => x.papel === 'vendedor' && x.rca != null && String(Number(x.rca)) === String(Number(v.rca)));
    if (!c) { out.push({ nivel: 'vendedor', rca: v.rca, status: 'SEM_CONTATO' }); continue; }
    out.push({ nivel: 'vendedor', rca: v.rca, status: await entrega(env, db, { dry, regra: 'CEREBRO:vendedor', papel: 'vendedor', celular: c.celular, nome: c.nome, filial: F, rca: v.rca, texto: textoVendedor(v), nota: v.nota, hoje }) });
  }
  // supervisores: 1 por supervisor
  const porSup = new Map();
  for (const v of T.filter((x) => x.destino === 'supervisor')) { const k = norm(v.sup); if (!porSup.has(k)) porSup.set(k, []); porSup.get(k).push(v); }
  for (const [, V] of porSup) {
    const c = CT.find((x) => x.papel === 'supervisor' && mesmoNome(x.nome, V[0].sup));
    if (!c) { out.push({ nivel: 'supervisor', sup: V[0].sup, status: 'SEM_CONTATO' }); continue; }
    out.push({ nivel: 'supervisor', sup: V[0].sup, vendedores: V.length, status: await entrega(env, db, { dry, regra: 'CEREBRO:supervisor', papel: 'supervisor', celular: c.celular, nome: c.nome, filial: F, rca: null, texto: textoSupervisor(c.nome, V), nota: V[0].nota, hoje }) });
  }
  // gerentes: 1 por filial (ou grupo)
  const porGer = new Map();
  for (const v of T.filter((x) => x.destino === 'gerente')) { const k = norm(v.grupo || ''); if (!porGer.has(k)) porGer.set(k, []); porGer.get(k).push(v); }
  for (const [g, V] of porGer) {
    const gs = CT.filter((x) => x.papel === 'gerente' && (!g || !x.grupo || norm(x.grupo) === g));
    if (!gs.length) { out.push({ nivel: 'gerente', grupo: g || null, status: 'SEM_CONTATO' }); continue; }
    for (const c of gs) out.push({ nivel: 'gerente', grupo: g || null, vendedores: V.length, status: await entrega(env, db, { dry, regra: 'CEREBRO:gerente', papel: 'gerente', celular: c.celular, nome: c.nome, filial: F, rca: null, texto: textoGerente(F + (g ? ' ' + g : ''), V), nota: V[0].nota, hoje }) });
  }
  return { filial: F, enviados: out.filter((x) => x.status === 'ENVIADO').length, out };
}
