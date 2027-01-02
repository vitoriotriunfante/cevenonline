import { semRotaRegular } from '../../feriados.js';   // 21/12/2026: menu da gestao marca 'volta em 05/01' no item de zerados
// =========================================================================
// JOTA · functions/_lib/jota/respostas/liga_mix.js
// O QUE É: lances, Liga, compromisso, +MIX, incentivo, glossário, ajuda.
// Parte do JOTA (functions/api/whatsapp/bot.js), dividido por assunto em 25/10/2026. Mesmas regras: nunca inventar nem estimar.
// =========================================================================
import R from '../../../../public/regras.js'; // regras unicas (public/regras.js)
import { P, R$, SUGESTAO, nome2, sem, titulo, vn } from '../base.js';
import { agrupa, listaNomes, pctTxt } from '../escopo.js';

export async function respLances(B, E, t) {
  // 22/11/2026 (bateria real: 'Ja tomei cartao no mes de novembro?' respondia os lances de HOJE): pergunta do MES = lances do mes (base auditada, sem copia MTZ e sem excluido)
  if (/\b(NO|DO|ESTE|NESTE|ESSE|NESSE) MES\b|\bNOVEMBRO\b|\bMES INTEIRO\b/.test(t) && B.env && B.env.DB) {
    const mes = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7), F = E.filiais || [];
    const rc = (E.grupo || E.supervisor || E.rca) ? E.vend.map((v) => String(v.rca)) : null;
    let R0 = [];
    try { R0 = (await B.env.DB.prepare(`SELECT t.dia, t.filial, t.rca, t.vendedor, t.nivel, t.cliente, t.motivo, t.obs FROM tv_lances t WHERE t.dia >= ? AND t.filial IN (${F.map(() => '?').join(',')})${rc ? ` AND t.rca IN (${rc.map(() => '?').join(',')})` : ''} AND t.nivel <> 'marker' AND NOT EXISTS (SELECT 1 FROM lances_excluidos_liga x WHERE x.dia = t.dia AND x.chave = t.chave) ORDER BY t.dia`).bind(mes + '-01', ...F, ...(rc || [])).all()).results || []; } catch (e) { R0 = null; }
    if (R0) {
      const tiposM = [['PENALTI', /^penalti$/], ['IMPEDIMENTO', /^impedimento$/], ['VERMELHO', /^vermelho$/], ['AMARELO', /^amarelo$/], ['CARTAO', /^(vermelho|amarelo)$/], ['CARTOES', /^(vermelho|amarelo)$/], ['GOL CONTRA', /^golcontra$/]];
      const tpm = tiposM.find(([k]) => t.includes(k)), cont = {}; for (const l of R0) cont[l.nivel] = (cont[l.nivel] || 0) + 1;
      const out = [`⚽ *Lances do mês — ${E.nome}*`, Object.entries(cont).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`).join(' · ') || 'nenhum lance no mês'];
      if (tpm) { const S = R0.filter((l) => tpm[1].test(l.nivel)); out.push('', `*${titulo(tpm[0])} no mês (${S.length}):*`); for (const l of S.slice(-20)) out.push(`• ${l.dia.slice(8, 10)}/${l.dia.slice(5, 7)} ${nome2(l.vendedor)}${E.nacional ? ' ' + l.filial : ''} — ${l.nivel}${l.cliente ? ' · ' + titulo(l.cliente) : ''}${l.motivo ? ' · ' + titulo(String(l.motivo).toLowerCase()) : ''}`); if (S.length > 20) out.push(`… e mais ${S.length - 20} (mostrando os mais recentes)`); }
      out.push('', '_Lances auditados da Liga (só com evidência)._');
      return out.join('\n');
    }
  }
  const lc = await B.lances(); if (!lc) return 'Não consegui ler os lances de hoje agora.';
  const rcas = new Set(E.vend.map((v) => v.filial + '|' + v.rca));
  let L = (lc.lances || []).filter((l) => E.filiais.includes(l.filial) && (!(E.grupo || E.supervisor || E.rca) || rcas.has(l.filial + '|' + l.rca)));
  const tipos = [['PENALTI', 'penalti'], ['IMPEDIMENTO', 'impedimento'], ['VERMELHO', 'vermelho'], ['AMARELO', 'amarelo'], ['CARTAO', 'vermelho|amarelo'], ['GOL CONTRA', 'golcontra'], ['HAT', 'hattrick'], ['DEFESA', 'defesa'], ['GOL', 'gol']];
  const tp = tipos.find(([k]) => t.includes(k));
  const cont = {}; for (const l of L) cont[l.nivel] = (cont[l.nivel] || 0) + 1;
  const out = [`⚽ *Lances de hoje — ${E.nome}*`, Object.entries(cont).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`).join(' · ') || 'nenhum lance ainda'];
  if (tp) {
    const re = new RegExp('^(' + tp[1] + ')$'); const S = L.filter((l) => re.test(l.nivel));
    out.push('', `*${titulo(tp[0])} (${S.length}):*`);
    for (const l of S.slice(0, 15)) out.push(`• ${l.hora ? l.hora.slice(0, 5) : ''} ${nome2(l.vendedor)}${E.nacional ? ' ' + l.filial : ''} — ${titulo(l.cliente || '')} · ${l.pontos > 0 ? '+' : ''}${l.pontos} · ${l.pontos_motivo || l.motivo || ''}`);
    if (S.length > 15) out.push(`… e mais ${S.length - 15}`);
    const quem = [...agrupa(S.map((l) => ({ ...l, nome: l.vendedor, fat: 0, pend: 0, meta: 0, dig: 0, ped: 0, dev: 0, visP: 0, visF: 0, comVenda: 0 })), (l) => l.vendedor)].sort((a, b) => b[1].V.length - a[1].V.length)[0];
    if (quem && tp[1] !== 'gol' && tp[1] !== 'defesa' && tp[1] !== 'hattrick') out.push('', SUGESTAO + `conversar com ${nome2(quem[0])} (${quem[1].V.length} lance(s) desse tipo hoje).`);
  } else out.push('', '_Peça "pênaltis", "impedimentos", "cartões", "gols" para ver quem e por quê._');
  return out.join('\n');
}
async function championsOcultaAtiva(B) {
  try {
    const db = B && B.env && B.env.DB; if (!db) return false;
    const fl = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'champions_oculta'").first();
    return !!(fl && R.placarOcultoAtivo(fl.valor, R.hojeSP()));
  } catch (e) { return false; }
}

const SEMANA_FINAL_TXT = [
  '🔥 *Semana Final da Champions (14 a 18/12) — Aceleradores oficiais:*',
  '• *Seg 14/12:* 2x · *Ter 15/12:* 2x · *Qua 16/12:* 3x · *Qui 17/12:* 4x · *Sex 18/12 (Grande Final):* 5x 🏆',
  '_(Multiplicador aplicado aos pontos positivos e à pontuação de tabela de Vitória/Empate; negativos continuam 1x.)_',
];

export async function respAceleradoresChampions(B, papel = '') {
  const oculta = await championsOcultaAtiva(B);
  if (oculta && /^(vendedor|supervisor)$/i.test(String(papel || ''))) return R.SUSPENSE_PLACAR;
  return [
    oculta ? '🤫 *Placar secreto ativo* _(vendedor/supervisor não veem posição/pontos na reta final)_' : '🏆 *Champions Triunfante — Semana Final (14 a 18/12)*',
    '',
    ...SEMANA_FINAL_TXT,
    '',
    '👉 Bora chamar o time para positivar a rota e garantir cada pedido com check-in: a semana final decide o campeonato! 💪',
  ].join('\n');
}

export async function respLiga(B, E, alvo, t = '', papel = '') {
  if (/^(vendedor|supervisor)$/i.test(String(papel || '')) && await championsOcultaAtiva(B)) {
    return R.SUSPENSE_PLACAR;
  }
  const lg = await B.liga(); if (!lg) return 'Não consegui ler a Liga agora.';
  const gDt = lg.gerado_em ? new Date(lg.gerado_em) : null;
  const dStr = gDt && !isNaN(gDt) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(gDt).replace(',', '') : '';
  const fStr = lg.pos_anterior_de ? `${lg.pos_anterior_de.slice(8, 10)}/${lg.pos_anterior_de.slice(5, 7)}` : '';
  // 30/11/2026 (Tamara TCV: 'fechado ate 26/11' com o dia 27 ja na tabela): o rodape mostra o ULTIMO JOGO da tabela; 26/11 era so a base da seta de posicao
  const ult = (lg.dias_rodada || []).slice(-1)[0], uStr = ult ? `${ult.slice(8, 10)}/${ult.slice(5, 7)}` : fStr;
  const rodLiga = `_Liga: lances com prova${uStr ? ' · jogos até ' + uStr : ''}${fStr && fStr !== uStr ? ' · seta = desde ' + fStr : ''}${dStr ? ' · atualizado ' + dStr : ''}_`;
  const asData = lg.as || {};
  const asVends = Array.isArray(asData.vendedores) ? asData.vendedores : [];
  const asSups = Array.isArray(asData.supervisores) ? asData.supervisores : [];
  const querAS = /\bAS\b|AUTOSSERVIC/.test(t);
  // VENDEDOR PJ (Vitorio, 30/11/2026): Liga = SO a posicao dele na filial e no Brasil (nada de ranking, lances ou pontos de outros)
  if (B && B.pjAtivo) {
    const a = alvo || (E && E.vend && E.vend[0]);
    const p = a && ((lg.vendedores || []).find((x) => String(x.rca) === String(a.rca) && x.filial === a.filial) || asVends.find((x) => String(x.rca) === String(a.rca) && x.filial === a.filial));
    return p ? `🏆 *Champions* — ${titulo(p.nome)} (${p.filial}): *${p.pos_filial}º na filial* · *${p.pos_brasil}º no Brasil*${p.canal === 'AS' ? ' (AS)' : ''}\n\n${rodLiga}` : 'Não achei a sua posição na Liga agora.';
  }
  if (alvo) {
    const ehAlvoAS = /^(AS|PET AS)$/i.test(String(alvo.canal || '')) || querAS;
    const lvAs = asVends.find((x) => String(x.rca) === String(alvo.rca) && x.filial === alvo.filial);
    if ((ehAlvoAS || !((lg.vendedores || []).some((x) => String(x.rca) === String(alvo.rca) && x.filial === alvo.filial))) && lvAs) {
      const mv = (lvAs.pos_brasil_ant || lvAs.pos_brasil) - lvAs.pos_brasil;
      return `🏆 *${titulo(lvAs.nome)}* (${lvAs.filial} · AS): ${lvAs.pos_brasil}º no Brasil AS (${mv > 0 ? '▲' + mv : mv < 0 ? '▼' + -mv : '='}) · ${lvAs.pos_filial}º na filial · *${lvAs.pts_tabela} pts* (${lvAs.vitorias}V ${lvAs.empates}E ${lvAs.derrotas}D) · placar acum. ${lvAs.pontos > 0 ? '+' : ''}${lvAs.pontos} · meta ${lvAs.pct_hoje != null ? String(lvAs.pct_hoje).replace('.', ',') + '%' : '—'} · forma ${(lvAs.forma || []).slice(-6).join('')}\n\n${rodLiga}`;
    }
    const lv = (lg.vendedores || []).find((x) => String(x.rca) === String(alvo.rca) && x.filial === alvo.filial);
    // 29/11/2026 (sugestao 590, Ewerson TBL: 'quero a lista dos 15 melhores colocados e suas pontuacoes'; 566: 'quanto falta para o lider'): ranking do Brasil + a posicao dele
    if (/MELHORES|\bTOP\b|RANKING|CLASSIFICA|COLOCAD|LIDER|PRIMEIROS/.test(t)) {
      const n = Math.min(30, Math.max(5, Number((t.match(/\b(\d{1,2})\b/) || [])[1]) || 15)), L = (lg.vendedores || []).filter((v) => v.canal !== 'AS').sort((a, b) => a.pos_brasil - b.pos_brasil), lid = L[0];
      const eu = lv ? `📍 *Você:* ${lv.pos_brasil}º · ${lv.pts_tabela} pts${lid && lid.pts_tabela > lv.pts_tabela ? ` · faltam *${lid.pts_tabela - lv.pts_tabela} pts* para o líder` : ''}` : null;
      return [`🏆 *Champions — Top ${n} vendedores do Brasil (varejo)*`, ...L.slice(0, n).map((v) => `${v.pos_brasil}º ${vn(v)} ${v.filial} — *${v.pts_tabela} pts*`), '', ...(eu ? [eu, ''] : []), rodLiga].join('\n');
    }
    if (lv) { const mv = (lv.pos_brasil_ant || lv.pos_brasil) - lv.pos_brasil; return `🏆 *${titulo(lv.nome)}* (${lv.filial}): ${lv.pos_brasil}º no Brasil (${mv > 0 ? '▲' + mv : mv < 0 ? '▼' + -mv : '='} desde o último jogo) · ${lv.pos_filial}º na filial · ${lv.pts_tabela} pts · ${lv.vitorias}V ${lv.empates}E ${lv.derrotas}D · forma ${(lv.forma || []).slice(-5).join('')}${(lv.forma || []).slice(-5).includes('J') ? ' _(V vitória · E empate · D derrota · J = jogo de hoje em andamento)_' : ''}\n\n${rodLiga}`; }
  }
  if (E.nacional) {
    if (querAS && asVends.length) {
      if (/SUPERVIS/.test(t) && asSups.length) {
        return ['🏆 *Champions Triunfante (AS) — Supervisores (Brasil)*', ...asSups.slice(0, 20).map((x) => `${x.pos}º ${nome2(x.supervisor)} (${x.filial}) — *${x.pts_tabela} pts* (${x.vitorias}V ${x.empates}E ${x.derrotas}D · ${x.pct_hoje != null ? String(x.pct_hoje).replace('.', ',') + '%' : '—'})`), '', rodLiga].join('\n');
      }
      return ['🏆 *Champions Triunfante (AS) — Brasil*', '*Top vendedores AS:*', ...asVends.slice(0, /VENDEDOR/.test(t) ? 20 : 10).map((v) => `${v.pos_brasil}º ${vn(v)} ${v.filial} — *${v.pts_tabela} pts* (${v.vitorias}V ${v.empates}E ${v.derrotas}D)`), '', rodLiga].join('\n');
    }
    if (/SUPERVIS/.test(t)) {
      const supsBr = (lg.supervisores || []).filter((x) => !/^GERENTE/i.test(x.supervisor || '')).slice().sort((a, b) => (b.pts_tabela || 0) - (a.pts_tabela || 0) || (a.pos || 999) - (b.pos || 999));
      return ['🏆 *Champions Triunfante — Ranking de Supervisores (Brasil)*', ...supsBr.slice(0, 20).map((x, i) => `${i + 1}º ${nome2(x.supervisor)} (${x.filial}) — *${x.pts_tabela} pts*`), '', rodLiga].join('\n');
    }
    return ['🏆 *Champions Triunfante — Brasil*', '*Filiais:*', ...(lg.filiais || []).slice().sort((a, b) => a.pos - b.pos).map((f) => `${f.pos}º ${f.sigla} — ${f.pts_tabela} pts (${f.vitorias}V ${f.empates}E ${f.derrotas}D)`),
      /* 'classificacao por vendedor' (Vitorio, 26/10/2026) -> top 20 */ `*Top ${/VENDEDOR/.test(t) ? 20 : 5} vendedores (varejo):*`, ...(lg.vendedores || []).filter((v) => v.canal !== 'AS').sort((a, b) => a.pos_brasil - b.pos_brasil).slice(0, /VENDEDOR/.test(t) ? 20 : 5).map((v) => `${v.pos_brasil}º ${vn(v)} ${v.filial} — ${v.pts_tabela} pts`), '', rodLiga].join('\n');
  }
  const fil = E.filiais[0]; const lf = (lg.filiais || []).find((x) => x.sigla === fil);
  const sups = new Set(E.vend.map((v) => v.supervisor));
  const vReais = (E.vend || []).filter((v) => v.ehVendedorReal !== false);
  const nAS = vReais.filter((v) => /^(AS|PET AS)$/i.test(String(v.canal || ''))).length;
  const supASMatch = E.supervisor && asSups.some((s) => s.filial === fil && sem(s.supervisor) === sem(E.supervisor));
  const usarAS = asVends.length && (querAS || supASMatch || (vReais.length && nAS > vReais.length / 2));
  if (usarAS) {
    const rcasSet = new Set(E.vend.map((y) => String(y.rca)));
    const supRows = asSups.filter((x) => x.filial === fil && (!(E.grupo || E.supervisor || E.rca) || sups.has(x.supervisor))).sort((a, b) => a.pos - b.pos).slice(0, 10);
    const vendRows = asVends.filter((v) => v.filial === fil && (!(E.grupo || E.supervisor || E.rca) || rcasSet.has(String(v.rca)))).sort((a, b) => a.pos_brasil - b.pos_brasil).slice(0, E.supervisor ? 40 : 10);
    return [`🏆 *Champions Triunfante (AS · temporada out+nov) — ${E.nome}*`,
    ...(supRows.length ? [(E.supervisor ? '*Você entre os supervisores AS:*' : '*Supervisores AS:*'), ...supRows.map((x) => `${x.pos}º ${nome2(x.supervisor)} — *${x.pts_tabela} pts* (${x.vitorias}V ${x.empates}E ${x.derrotas}D · ${x.pct_hoje != null ? String(x.pct_hoje).replace('.', ',') + '% meta' : 'sem meta'})`)] : []),
    (E.supervisor ? '*Sua equipe AS:*' : '*Vendedores AS da filial:*'),
    ...(vendRows.length ? vendRows.map((v) => `${v.pos_filial}º ${vn(v)} — *${v.pts_tabela} pts* (${v.pos_brasil}º Brasil AS · ${v.vitorias}V ${v.empates}E ${v.derrotas}D · placar ${v.pontos > 0 ? '+' : ''}${v.pontos})`) : ['_Sem vendedores AS nessa equipe._']),
      '', rodLiga].join('\n');
  }
  return [`🏆 *Champions Triunfante — ${E.nome}*`, lf ? `Filial: *${lf.pos}º de 11*, ${lf.pts_tabela} pts (${lf.vitorias}V ${lf.empates}E ${lf.derrotas}D)` : 'Filial: sem dado',
  (E.supervisor ? '*Você entre os supervisores:*' : '*Supervisores:*'), ...(lg.supervisores || []).filter((x) => x.filial === fil && (!(E.grupo || E.supervisor || E.rca) || sups.has(x.supervisor))).sort((a, b) => a.pos - b.pos).slice(0, 10).map((x) => `${x.pos}º ${nome2(x.supervisor)} — ${x.pts_tabela} pts`),
  (E.supervisor ? '*Sua equipe:*' : '*Top vendedores da filial:*'), ...(lg.vendedores || []).filter((v) => v.filial === fil && (!(E.grupo || E.supervisor || E.rca) || E.vend.some((y) => y.rca === String(v.rca)))).sort((a, b) => a.pos_filial - b.pos_filial).slice(0, E.supervisor ? 40 : 5).map((v) => `${v.pos_filial}º ${vn(v)} — ${v.pts_tabela} pts (${v.pos_brasil}º Brasil)`),
    '', rodLiga].join('\n');
}
export async function respCompromisso(B, E) {
  // 22/11/2026: domingo nao tem compromisso nem RET (a resposta mandava 'cobrar' todo mundo)
  { const hj = new Date(Date.now() - 3 * 3600000); if (hj.getUTCDay() === 0) return `📅 Hoje é *domingo*: sem compromisso matinal e sem RET. Pergunte na segunda (o admin do CEVEN é lido a cada 15 min, das 6h às 20h).`; }
  const R = await Promise.all(E.filiais.map((f) => B.sups(f).then((j) => ({ f, S: (j && j.supervisores) || null }))));
  const sups = new Set(E.vend.map((v) => v.filial + '|' + v.supervisor));
  const all = R.flatMap(({ f, S }) => (S || []).filter((x) => !/^GERENTE/i.test(x.nome) && (!(E.grupo || E.supervisor || E.rca) || sups.has(f + '|' + x.nome))).map((x) => ({ ...x, filial: f })));
  if (!all.length) return `Não consegui ler o compromisso dos supervisores de ${E.nome} agora.`;
  const semC = all.filter((x) => !x.fez_compromisso), semR = all.filter((x) => !x.iniciou_ret);
  const nm = (x) => nome2(x.nome) + (E.nacional ? ' ' + x.filial : '');
  const L = [`🗓️ *Supervisores — ${E.nome} hoje* (${all.length})`, `Compromisso matinal: *${all.length - semC.length} fizeram* · *${semC.length} não fizeram*`];
  if (semC.length) L.push('Não fizeram: ' + semC.map(nm).join(', '));
  L.push(`Rota com vendedor (RET): *${all.length - semR.length} iniciaram* · *${semR.length} não*`);
  if (semR.length) { if (E.nacional) { const G = {}; for (const x of semR) (G[x.filial] = G[x.filial] || []).push(nome2(x.nome)); for (const [f, n] of Object.entries(G)) L.push(`• *${f}* (${n.length}): ${n.join(', ')}`); } else L.push('Não iniciaram: ' + semR.map(nm).join(', ')); }
  if (!E.nacional) for (const x of all.filter((y) => y.iniciou_ret && y.retDetalhe && y.retDetalhe.pdvs)) L.push(`• ${nm(x)}: ${x.retDetalhe.pdvs} PDV(s) na RET, 1º check-in ${x.retDetalhe.primeiroCheckin || '—'}`);
  const falhou = R.filter((r) => !r.S).map((r) => r.f); if (falhou.length) L.push(`_Sem leitura agora: ${falhou.join(', ')}._`);
  L.push('', SUGESTAO + (semC.length ? `cobrar o compromisso de ${semC.slice(0, 3).map(nm).join(', ')}.` : semR.length ? `${semR.length} supervisor(es) sem RET hoje; cobrar presença em campo.` : 'todos fizeram compromisso e RET.'));
  return L.join('\n');
}
export async function respMix(B, E, t) {
  const mx = await B.mix(); if (!mx) return 'Não consegui ler o +MIX agora.';
  const rcas = new Set(E.vend.map((v) => v.filial + '|' + v.rca));
  const V = (mx.vendedores || []).filter((x) => E.filiais.includes(x.filial) && (!(E.grupo || E.supervisor || E.rca) || rcas.has(x.filial + '|' + x.rca)));
  // produto: "quem compra X", "produto X"
  const m = t.match(/(?:PRODUTO|QUEM COMPRA|QUEM VENDE|VENDE MAIS|SKU)\s+(?:O |A |DE |DO |DA )?([A-Z0-9 ]{3,})/);
  if (m) {
    const q = m[1].trim().split(/\s+/).filter((w) => w.length > 2 && !/^(MAIS|HOJE|MES|NO|NA|EM)$/.test(w));
    const hit = []; for (const v of V) for (const s of v.top_skus || []) if (q.length && q.every((w) => sem(s.n).includes(w))) hit.push({ v, s });
    if (!hit.length) return `Não achei "${titulo(q.join(' '))}" entre os produtos mais vendidos dos vendedores de ${E.nome} neste mês (${mx.mes || ''}). Tente outro nome do produto.`;
    hit.sort((a, b) => b.s.cli - a.s.cli);
    return [`🧺 *${titulo(hit[0].s.n)}* — quem mais vende em ${E.nome} (clientes no mês):`, ...hit.slice(0, 12).map(({ v, s }) => `• ${vn(v)}${E.nacional ? ' ' + v.filial : ''}: ${s.cli} clientes (${String(s.pct).replace('.', ',')}% da carteira atendida) · ${R$(s.val)}`), '', SUGESTAO + 'quem tem pouca penetração nesse produto pode oferecer no próximo cliente do +MIX.'].join('\n');
  }
  const tot = V.reduce((a, v) => ({ cli: a.cli + (v.clientes_com_lista || 0), usou: a.usou + (v.clientes_usou || 0) }), { cli: 0, usou: 0 });
  const S = V.slice().sort((a, b) => (b.mix_medio || 0) - (a.mix_medio || 0));
  const usam = V.filter((v) => v.uso_pct != null).sort((a, b) => b.uso_pct - a.uso_pct);
  return [`🧺 *+MIX — ${E.nome}* (${mx.mes || 'mês'}, dados até ${mx.dados_ate || '—'})`, `Uso real: *${tot.usou}* de *${tot.cli}* clientes com lista compraram produto recomendado (${P(tot.usou, tot.cli)})`,
    '*Mais mix por cliente:*', ...S.slice(0, 5).map((v) => `• ${vn(v)}${E.nacional ? ' ' + v.filial : ''}: ${String(v.mix_medio).replace('.', ',')} produtos/cliente · ${R$(v.faturado_por_cliente)}/cliente`),
    '*Menos mix por cliente:*', ...S.slice(-5).reverse().map((v) => `• ${vn(v)}${E.nacional ? ' ' + v.filial : ''}: ${String(v.mix_medio).replace('.', ',')} produtos/cliente`),
  usam.length ? `*Quem mais usa o +MIX:* ${usam.slice(0, 3).map((v) => `${vn(v)} ${String(v.uso_pct).replace('.', ',')}%`).join(' · ')}` : '',
    '', SUGESTAO + (S.length ? `${nome2(S[S.length - 1].nome)} tem o menor mix: abrir o +MIX em cada cliente antes do pedido.` : 'usar o +MIX antes de cada pedido.'), '_Peça "quem compra NOME DO PRODUTO"._'].filter(Boolean).join('\n');
}
export function respIncentivo(E) {
  const V = E.vend.filter((v) => v.varejo && v.meta && v.metaPos);
  const pf = (v) => v.fat / v.meta * 100, pp = (v) => v.pos / v.metaPos * 100;
  const ok = V.filter((v) => pf(v) >= 110 && pp(v) >= 110), quase = V.filter((v) => !ok.includes(v) && pf(v) >= 95 && pp(v) >= 95).sort((a, b) => Math.min(pf(b), pp(b)) - Math.min(pf(a), pp(a)));
  const g1 = V.filter((v) => pp(v) >= 60);
  return [`🏆 *Incentivo Outubro — ${E.nome}* (varejo)`, 'Regras: R$ 150 se ≥60% da positivação até 15/10 · R$ 350 se ≥110% positivação *e* ≥110% faturado em 31/10 · +R$ 30 por cliente novo do LinkUp com 1ª compra faturada.',
  `Hoje já com ≥110%/110%: *${ok.length} de ${V.length}*` + (ok.length ? ' — ' + listaNomes(ok, 6) : ''), `Perto (≥95% nos dois): ${quase.length}` + (quase.length ? ' — ' + quase.slice(0, 6).map((v) => `${vn(v)} (${pctTxt(pf(v))}/${pctTxt(pp(v))})`).join(', ') : ''),
  `Com ≥60% da positivação hoje: ${g1.length} de ${V.length}`, '_Valor oficial do prêmio = apuração da Premiação RV com faturado; aqui é a leitura de agora._', '', SUGESTAO + (quase.length ? `empurrar ${listaNomes(quase, 3)}: estão perto dos 110%.` : 'focar positivação: é a régua mais difícil.')].join('\n');
}
export const GLOSSARIO = [
  [/POSITIVA/, '*Positivação* = clientes (CNPJs distintos) com faturamento líquido > 0 no mês. Pedido 100% cortado ou devolvido inteiro não conta.'],
  [/\bMN\b|POR DIA UTIL|MEDIA NECESS/, '*MN* = quanto é preciso por dia útil restante para bater a meta (valor ou clientes).'],
  [/EFICACIA/, '*Eficácia* = visitas com venda ÷ visitas planejadas na rota (só varejo de campo).'],
  [/EFICIENCIA/, '*Eficiência* = visitas realizadas ÷ planejadas no mês (só varejo).'],
  [/RECORRENCIA/, '*Recorrência* = clientes com a tag RECORRÊNCIA, que já deveriam comprar. Vender neles é DEFESA na Liga (+3). Na premiação vale 10%.'],
  [/\bMIX\b/, '*Mix* = produtos (SKUs) diferentes por cliente. O *+MIX* recomenda o que os vizinhos do mesmo tipo compram (raio 3 km); comprou há 7–60 dias não recomenda.'],
  [/PENDENTE/, '*Pendente* = pedido digitado e ainda não faturado. O % da meta usa só o faturado.'],
  [/FATURAD/, '*Faturado líquido* = notas faturadas no mês menos devoluções.'],
  [/ZERAD/, '*Zerado* = vendedor do varejo com rota hoje e nenhum pedido digitado.'],
  [/\bRET\b/, '*RET* = rota do supervisor com o vendedor: checklist Preparação (3), Gôndola (4), Negociação (4), Fechamento (3) → score da visita e plano de ação.'],
  [/COMPROMISSO/, '*Compromisso do Dia* = o supervisor lança positivação e faturamento por vendedor até as 10h; a Vespertina compara com o realizado.'],
  [/PREMIA|\bRV\b/, '*Premiação RV* (varejo): Faturamento 40%, Positivação 30%, Recorrência 10%, Mix 20%; gatilho de 85% do faturamento mínimo.'],
  [/IMPEDIMENTO/, '*Impedimento* (−5): check-out fora do local (GPS entre 500 m e 5 km) ou check-in/check-out zerado (00:00).'],
  [/PENALTI/, '*Pênalti* (−6): ver o motivo no lance (regras da Liga).'],
  [/GOL CONTRA/, '*Gol contra* (−4): devolução por motivo comercial.'],
  [/VERMELHO/, '*Cartão vermelho* (−10): nenhuma visita até 10h ou devolução "cliente não pediu".'],
  [/DEFESA/, '*Defesa* (+3): venda em cliente com tag RECORRÊNCIA.'],
  [/LIGA|CHAMPIONS|PONTUA|VITORIA/, '*Liga*: vitória no dia = soma ≥ 11 pontos; lance só vale com prova; fechamento 19h30. Semana invicta +3.'],
];
// REGRAS DA LIGA para o vendedor (10/11/2026): o regulamento oficial (public/pontuacao_brasileirao.json), lance por lance
export async function respRegrasLiga(B, papel = '') {
  const oculta = await championsOcultaAtiva(B);
  const cabFinal = [
    ...SEMANA_FINAL_TXT,
    ...(oculta ? ['🤫 *Placar secreto ativo nesta semana:* pontos e colocação ficam ocultos até a final para manter o suspense!'] : []),
    '',
  ];
  let RJson = null; try { RJson = JSON.parse(await B.raw('public/pontuacao_brasileirao.json') || 'null'); } catch (e) { RJson = null; }
  if (!RJson || !RJson.pontos_por_lance) return 'Não consegui ler o regulamento da Liga agora.';
  const f = RJson.faixas_pontos_liga || {}, L = Object.values(RJson.pontos_por_lance).filter((x) => x && x.nome && x.pontos != null).sort((a, b) => b.pontos - a.pontos);
  // 30/11/2026 (Vitorio: "pq nao tem no menu para os supervisores as regras de pontuacao na Champions"): supervisor/gerente recebem a regra do time
  //   (regras_equipes do regulamento) e o Plus; tudo lido de public/pontuacao_brasileirao.json, nada escrito a mao.
  const E = RJson.regras_equipes || {}, PJson = RJson.plus_lideranca_supervisor || {}, lin = (o) => o ? [`✅ *Vitória* (${(o.vitoria || {}).pontos_tabela ?? 3}): ${(o.vitoria || {}).criterio || ''}`, `➖ *Empate* (${(o.empate || {}).pontos_tabela ?? 1}): ${(o.empate || {}).criterio || ''}`, `❌ *Derrota* (${(o.derrota || {}).pontos_tabela ?? 0}): ${(o.derrota || {}).criterio || ''}`] : [];
  if (/supervisor|gerente|diretoria|ceo/.test(String(papel)) && E.supervisor) {
    const pl = Object.entries(PJson).filter(([, x]) => x && typeof x === 'object' && x.pontos != null).map(([k, x]) => `• +${x.pontos} · ${k.replace(/_/g, ' ')}${x.observacao ? ' — ' + String(x.observacao).split(':')[0] : ''}`);
    const bc = E.bonus_constancia || {};
    return ['📜 *Regras da Champions — Supervisor*', ...cabFinal, E.supervisor.descricao || '', '', ...lin(E.supervisor), '',
      ...(pl.length ? ['🎖️ *Plus de liderança* ' + (PJson.uso ? '(' + String(PJson.uso).split(':')[0].toLowerCase() + ')' : ''), ...pl, ''] : []),
      ...(Object.keys(bc).length ? ['🔥 *Bônus de constância*', ...Object.values(bc).map((x) => '• ' + x.criterio), ''] : []),
      ...((E.criterios_desempate || []).length ? ['⚖️ *Desempate*', ...E.criterios_desempate, ''] : []),
      '👟 *Como o vendedor pontua no dia* (vitória do vendedor = ' + ((f.vitoria || {}).min_pontos ?? 11) + ' pontos ou mais):',
      ...L.map((x) => `${x.pontos > 0 ? '+' : ''}${x.pontos} · ${x.nome}`), '', '_Lance só vale com prova (CEVEN + GEROT). Fechamento do dia às 19h30._'].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
  }
  return ['📜 *Regras da Liga (Champions)*', ...cabFinal, `Cada dia é uma rodada: *vitória* com ${(f.vitoria || {}).min_pontos ?? 11} pontos ou mais (3 na tabela) · *empate* de 1 a ${((f.vitoria || {}).min_pontos ?? 11) - 1} (1) · *derrota* com 0 ou menos (0).`, '',
    ...L.map((x) => `${x.pontos > 0 ? '+' : ''}${x.pontos} · ${x.nome}`), '', '_Lance só vale com prova (CEVEN + GEROT). Fechamento do dia às 19h30._'].join('\n');
}
export function respGlossario(t) { const h = GLOSSARIO.filter(([re]) => re.test(t)).map(([, s]) => s); return h.length ? h.join('\n\n') : null; }
// MENU DO VENDEDOR (Vitorio, 09/11/2026: "respostas prontas para atender 99% das solicitacoes, tudo com indices").
// Itens = o que os vendedores mais perguntam (164 perguntas reais de 82 vendedores) e pedem no passaporte (229 cadastros). Ver docs/JOTA_MENU_VENDEDOR.md.
// O vendedor digita o numero OU escreve do jeito dele; cada numero cai numa resposta pronta (entende.js, MENU_VENDEDOR).
export const MENU_VENDEDOR = [
  ['Como estou: meta x realizado, positivação e quanto falta por dia', 'como esta o VENDEDOR'],
  ['Minha posição na Liga (Champions)', '__liga__'],
  // 28/11/2026 (Vitorio): premiacao/RV saiu do menu; quem perguntar e orientado a usar a Premiacao (RV) no menu do CEVEN
  ['Meus pedidos: status, bloqueados e a faturar', 'status dos pedidos'],
  ['Clientes sem compra no mês', '__curva__'],
  ['O que oferecer (+MIX) aos clientes da rota de hoje', '__mixrota__'],
  ['Fechamento do mês passado', 'fechamento do mes passado'],
  ['Recorrência: quem falta comprar', 'quais sao meus clientes de recorrencia'],
  ['Minha rota de hoje', 'minha rota'],
  ['Prospecção: clientes novos perto da rota', '__prospect__'],
  ['Minhas devoluções', '__devol__'],
  ['Ficha de um cliente', '__ficha__'],
  ['Indústrias e produtos: metas por indústria e "tem <produto>"', '__produto__'],
  ['Minha carteira: quantos clientes tenho', '__carteira__'],
  ['Campanhas e TAGs do mês (combos, foco, P11…)', '__campanhas__'],
  ['Meus cortes: o que cortou e por quê', '__cortes__'],   // 10/11/2026: menu de cortes (Vitorio)
];
// SUB-INDICES (Vitorio, 09/11/2026: "dentro do que ele pode perguntar tudo com indice tambem... limitado"): temas com variacoes.
// O vendedor digita 4.2 ou, logo depois da resposta do tema 4, so o 2. 0 = volta ao menu.
export const SUB_VENDEDOR = {
  // 10/11/2026 (auditoria da Tamara): 'Meta do mes' saiu (repetia o 1); 9 sem opcoes (o numero depois da rota e o cliente da lista)
  1: [['Quanto vendi hoje', 'quanto vendi hoje'], ['Quanto falta da meta', 'quanto falta da meta'], ['Minhas metas por indústria', 'metas das industrias'], ['Faseamento (AS): 60% da meta até o dia 20', '__fase__']],
  2: [['Meus lances de hoje', 'meus lances'], ['Regras da Liga', '__regras__']],   // o 2 ja e a posicao (auditoria Giovana: 2 e 2.1 repetiam)
  3: [['Pedidos bloqueados', 'pedidos bloqueados'], ['Pedidos a faturar', 'pedidos pendentes'], ['Pedidos cancelados', 'pedidos cancelados'], ['Cortes do mês: o que cortou e por quê', '__cortes__']],   // o 4 ja e todos os pedidos
};
// assunto do texto livre -> indice sugerido (o vendedor so recebe o indice; a resposta sai pelo numero)
const TEMAS_VENDEDOR = [
  [11, /FICHA\b|DADOS DO CLIENTE|VER CLIENTE|CONSULTAR CLIENTE/],
  [6, /MES PASSADO|MES ANTERIOR|OUTUBRO|SETEMBRO|FECHAMENTO/],
  [4, /SEM VENDA|SEM COMPRA|CURVA|NAO COMPR|NAO POSITIV|NAO FORAM POSITIV|LOJAS?.*NAO POSITIV|FALTA(M)? POSITIV|INATIV|PARAD|LISTA DE CLIENTES|QUAIS CLIENTES/],   // 22/11/2026 + Curador 24/11: 'lojas ainda nao foram positivada'
  [7, /RECORR/],
  [2, /LIGA|CHAMPION|CHANPION|PONTO|PONTUAC|COLOCAC|LUGAR|RANKING|PENALIDADE|PENALTI|IMPEDIMENTO|CARTAO|CARTOES|LANCE|REGRA/],
  [15, /CORTE|CORTOU|CORTAD/],
  [3, /PEDIDO|BLOQUEAD|FATURAR|ENTREG|CANCELAD/],
  [5, /MIX|OFERECER|SUGESTAO DE|QUE VENDER/],
  [9, /PROSPEC|CLIENTES? NOVOS?|NOVO CLIENTE/],
  [10, /DEVOLU/],
  [13, /QUANTOS CLIENTES|CARTEIRA/],
  [14, /CAMPANHA|COMBO|PROMO|\bTAGS?\b|FOCO/],
  [12, /INDUSTRI|MARCA|PRODUTO|(POSITIVA\w*|\bMETAS?\b|\bCOTAS?\b) (DE|DA|DO|NA|NO) (?!(MES|HOJE|SEMANA|FATURAMENTO|VENDAS?|CLIENTES?|RECORRENCIA|MIX|POSITIVA\w*|JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)\b)[A-Z]{3,}|POSITIVACAO DE [A-Z]{3,}/],   // 22/11/2026: 'positivacao de Arcor' = item 13 (metas das industrias), nao o cartao geral
  [8, /ROTA|ROTEIRO|VISITA/],
  [1, /META|COTA|COMO ESTOU|COMO ESTAMOS|NUMEROS|RESULTADO|FATURA|POSITIV|VENDI|VENDA|DESEMPENHO|PERFORMANCE/]
];
// MENU DO SUPERVISOR (Vitorio, 10/11/2026: 'menu bem parecido com o dos vendedores mas focado na equipe dele e com indices para acessar detalhes').
// Varredura de 1.682 perguntas de 64 supervisores: equipe hoje/mes, um vendedor, curva, fechamento, recorrencia, liga, pedidos, rota.
// Liga: so a equipe dele (Vitorio, 10/11/2026). O 15 abre o menu do vendedor escolhido, com os dados dele.
export const MENU_SUPERVISOR = [
  ['Minha equipe hoje: digitado, visitas e quem zerou', 'como esta minha equipe hoje'],
  ['Minha equipe no mês: meta x realizado e quanto falta', 'como esta minha equipe no mes'],
  ['Liga: minha posição e a da minha equipe', 'liga da minha equipe'],
  ['Pedidos da equipe: a faturar, bloqueados e cancelados', 'pedidos pendentes da equipe'],
  ['Clientes sem compra no mês, por vendedor', 'curva negativa da equipe'],
  ['Recorrência da equipe: meta 80% e quem falta', 'recorrencia da equipe'],
  // 16/11/2026 (Vitorio: 'do dia!!!'): o 7 e o FECHAMENTO DO DIA da equipe; o mes passado segue por texto ('fechamento de outubro', 'mes passado')
  ['Fechamento do dia da equipe: quem vendeu, quem ficou sem pedido e por quê', '__fechdia__'],
  ['Rota de hoje: visitas e quem falta visitar', 'rota de hoje da equipe'],
  ['Indústrias: metas da equipe por indústria', 'metas das industrias da equipe'],
  ['Mix e +MIX da equipe', 'mix da equipe'],
  ['Devoluções da equipe', 'devolucoes da equipe'],
  ['Campanhas e TAGs da equipe', '__campeq__'],
  ['Prospecção da equipe', '__prospeq__'],
  ['Ficha de um cliente', '__ficha__'],
  ['Abrir um vendedor da equipe (menu dele)', '__vendedor__'],
  ['Vespertina: 2 piores desempenhos do dia e o que atacar', '__vespertina__'],
];
export const SUB_SUPERVISOR = {
  3: [['Regras da Champions (supervisor e vendedor)', '__regras__']],   // 30/11/2026 (Vitorio, print do Alyfer MCD)
  4: [['Pedidos a faturar', 'pedidos pendentes da equipe'], ['Pedidos bloqueados', 'pedidos bloqueados da equipe'], ['Pedidos cancelados', 'pedidos cancelados da equipe']],
};
const TEMAS_SUPERVISOR = [
  [16, /\bVESPERTIN/],
  [14, /FICHA\b|DADOS DO CLIENTE|VER CLIENTE|CONSULTAR CLIENTE/],
  [7, /FECHAMENTO( D[OE] (DIA|HOJE))?\W*$|FECHAMENTO D[OE] (DIA|HOJE)|COMO FOI O DIA/],
  [6, /RECORR/],
  [5, /SEM VENDA|SEM COMPRA|CURVA|NAO COMPR|NAO POSITIV|NAO FORAM POSITIV|LOJAS?.*NAO POSITIV|INATIV|FALTA(M)? POSITIV|LISTA DE CLIENTES|QUAIS CLIENTES/],   // 22/11/2026 + Curador 24/11: 'Lista de clientes' / 'lojas nao positivadas'
  [3, /LIGA|CHAMPION|PONTO|COLOCAC|LUGAR|RANKING|GOL|LANCE/],
  [4, /PEDIDO|BLOQUEAD|FATURAR|CANCELAD|PENDENTE/],
  [11, /DEVOLU/],
  [8, /ROTA|ROTEIRO|VISITA|CHECK|EFICI|EFICAC/],
  [10, /\bMIX\b/],
  [12, /CAMPANHA|\bTAGS?\b|COMBO/],
  [13, /PROSPEC/],
  [9, /INDUSTRI|MARCA|FORNECED/],
  [15, /VENDEDOR|RCA|SETOR/],
  [1, /HOJE|AGORA|DIA\b|PARCIAL/],
  [2, /EQUIPE|TIME|MES|META|FATUR|RESULTADO|COMO ESTA/],
];
export function temaDoTextoSup(t) { const x = TEMAS_SUPERVISOR.find(([, re]) => re.test(t)); return x ? x[0] : null; }
export function respMenuSupervisor(c) {
  const n = titulo(String(c.nome || '').split(' ')[0]);
  return [`📋 *MENU DO JOTA* — ${n} (supervisor)`, '', ...MENU_SUPERVISOR.map(([rot], i) => FORA_DO_MENU.supervisor.has(i + 1) ? null : `*${i + 1}.* ${rot}`).filter(Boolean), '', '👉 *Digite o número* (ex.: 1) ou escreva do seu jeito.'].join('\n');
}
// 22/11/2026 (bateria real: 'meta financeira, quanto falta de positivacao, mix e recorrencia?' respondia so o mix): todos os temas citados, na ordem do menu
export function temasDoTexto(t) {
  let ks = [...new Set(TEMAS_VENDEDOR.filter(([, re]) => re.test(t)).map((x) => x[0]))].sort((a, b) => a - b);
  if (ks.includes(1) && (ks.includes(5) || ks.includes(13)) && !/META|COTA|COMO EST|NUMEROS|RESULTADO|FATURA|VENDI|VENDA|DESEMPENHO|PERFORMANCE/.test(t)) ks = ks.filter((k) => k !== 1);
  return ks;
}
export function temaDoTexto(t) { const x = TEMAS_VENDEDOR.find(([, re]) => re.test(t)); return x ? x[0] : null; }
// VENDEDOR PJ (Vitorio + advogado, 30/11/2026): RCA PJ nao tem rota diaria definida e a remuneracao e toda variavel. Para ele: menu basico, so resultados.
//   Fora: 3 pedidos, 5 +MIX da rota, 6 fechamento, 8 rota, 9 prospeccao; e nada de remuneracao/RV/comissao, rota, visita, check-in, prospeccao no texto livre.
//   Os numeros continuam os mesmos do menu normal (o resto do Jota depende deles); os bloqueados nem aparecem.
// 02/01/2027 (Vitorio: 'se ta encerrada a champions, ainda esta nos menus dos supervisores e vendedores?'): sai do menu; os outros numeros nao mudam (quem decorou continua certo)
export const FORA_DO_MENU = { vendedor: new Set([2]), supervisor: new Set([3]) };
export const PJ_BLOQ_ITENS = new Set([3, 5, 6, 8, 9]);
export const PJ_TEXTO_BLOQ = /COMISS|REMUNERA|\bRV\b|PREMIA|SALARI|GANH(O|A|AR|EI)\b|BONUS|ROTA|ROTEIRO|VISITA|CHECK.?IN|CHECK.?OUT|PROSPEC|AGENDA|JUSTIFICATIV|EFICACIA|EFICIENCIA|\bGPS\b|\bKM\b|PEDIDO|JORNADA|HORARIO|PONTO DE|COBRANCA|PLANO DE ACAO|ATRASAD/;
export const PJ_MSG = 'Para você, o *Jota* mostra os *seus resultados*: vendas e meta, clientes, mix, recorrência, devoluções e campanhas. Esse assunto não está disponível aqui.\n\n👉 Digite *menu* para ver as opções.';
export function respMenuVendedor(c) {
  const n = titulo(String(c.nome || '').split(' ')[0]);
  return [`📋 *MENU DO JOTA* — ${n}`, '', ...MENU_VENDEDOR.map(([rot], i) => (FORA_DO_MENU.vendedor.has(i + 1) || (c && c.pj && PJ_BLOQ_ITENS.has(i + 1))) ? null : `*${i + 1}.* ${rot}`).filter(Boolean), '', '👉 *Digite o número* (ex.: 1) ou escreva do seu jeito.'].join('\n');
}
// MENU DO GERENTE E DA DIRETORIA (Vitorio, 21/12/2026: "dos gerentes e diretoria acho que precisamos montar um menu").
// Itens = o que gerentes e diretoria mais perguntaram em 60 dias (1.957 mensagens de 18 pessoas: venda hoje 527, por supervisor/vendedor/ranking 246,
// carteira/pedidos 130, rota/zerados/justificativas 121, positivacao 87, meta 75, industria, devolucao, mix, margem). Cada item chama a MESMA pergunta
// que ja responde por texto livre (uma resposta so, sem codigo novo de calculo). Texto livre continua valendo; o menu so organiza.
// q = gerente (travado na filial/gerencia dele) · b = diretoria no Brasil · f = diretoria numa filial ('2 TPH'; FIL vira a sigla).
export const MENU_GERENTE = [
  { r: 'Hoje: venda digitada, por vendedor', q: 'venda de hoje' },
  { r: 'Mês: quanto falta para a meta, por supervisor', q: 'quanto falta para a meta', sub: [['Visão completa da filial (ritmo, positivação)', 'como esta a filial no mes']] },
  { r: 'Por supervisor: % da meta e venda de hoje', q: 'venda por supervisor' },
  { r: 'Ranking de vendedores (melhores e piores)', q: 'ranking dos vendedores', sub: [['10 piores vendedores (% da meta)', '10 piores vendedores'], ['Todos os vendedores (% da meta)', 'vendedores da filial']] },
  { r: 'Zerados e rota de hoje', q: 'vendedores zerados', sub: [['Plano de visitas por supervisor', 'visitas de hoje por supervisor']] },
  { r: 'Motivos de não venda (justificativas)', q: 'justificativas de hoje' },
  { r: 'Carteira e pedidos bloqueados', q: 'carteira da filial', sub: [['Só os bloqueados, por motivo', 'pedidos bloqueados']] },
  { r: 'Quem falta positivar (por vendedor)', q: 'curva negativa da filial', sub: [['Positivação por supervisor', 'positivacao por supervisor']] },
  { r: 'Indústrias: meta e venda por indústria', q: 'painel das industrias' },
  { r: 'Devoluções por motivo', q: 'devolucoes por motivo' },
  { r: 'Mix por supervisor', q: 'mix da filial' },
  { r: 'Fechamento do mês passado', q: 'fechamento do mes passado' },
  { r: 'Abrir um supervisor (como ele vê)', q: '__sup__' },
  { r: 'Abrir um vendedor (o menu dele)', q: '__vend__' },
];
export const MENU_DIRETORIA = [
  { r: 'Hoje: venda digitada por filial / gerência', b: 'venda brasil hoje', f: 'venda de hoje FIL' },
  { r: 'Mês: quanto falta para a meta, por filial', b: 'quanto falta para a meta brasil', f: 'quanto falta para a meta FIL', sub: [['Visão completa (ritmo, positivação, mês passado)', 'como esta o brasil no mes']] },
  { r: 'Margem de contribuição por filial', b: 'margem por filial', f: 'margem FIL' },
  { r: 'Ranking de vendedores (melhores do Brasil)', b: 'ranking dos vendedores brasil', f: 'ranking dos vendedores FIL' },
  { r: 'Zerados e rota de hoje (por filial)', b: '__zerados__', f: 'vendedores zerados FIL' },
  { r: 'Motivos de não venda (justificativas)', b: 'justificativas brasil', f: 'justificativas FIL' },
  { r: 'Carteira e pedidos bloqueados', b: 'carteira brasil', f: 'carteira FIL' },
  { r: 'Positivação por filial', b: 'positivacao por filial', f: 'positivacao FIL' },
  { r: 'Quem falta positivar (curva negativa)', b: 'curva negativa brasil', f: 'curva negativa FIL' },
  { r: 'Indústrias: meta e venda por indústria', b: 'painel das industrias brasil', f: 'painel das industrias FIL' },
  { r: 'Devoluções por filial', b: 'devolucoes por filial', f: 'devolucoes por motivo FIL' },
  { r: 'Mix por filial', b: 'mix por filial', f: 'mix da filial FIL' },
  { r: 'Fechamento do mês passado', b: 'fechamento do mes passado brasil', f: 'fechamento do mes passado FIL' },
];
export function respMenuGestao(c, dir) {
  const n = titulo(String(c.nome || '').split(' ')[0]), M = dir ? MENU_DIRETORIA : MENU_GERENTE;
  const onde = dir ? 'Brasil' : (String(c.filial || '') + (c.grupo ? ' · ' + titulo(String(c.grupo).toLowerCase()) : ''));
  return [`📋 *MENU DO JOTA* — ${n} (${dir ? 'diretoria' : 'gerente'} · ${onde})`, '', ...M.map((x, i) => `*${i + 1}.* ${x.r}${semRotaRegular(new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)) && /Zerados/.test(x.r) ? ' _(volta em 05/01)_' : ''}`), '',
    '👉 *Digite o número* (ex.: 1) ou escreva do seu jeito.', ...(dir ? ['_Para uma filial, digite o número e a sigla: *2 TPH*._'] : [])].join('\n');
}
export function respAjuda(c) {
  if (c && c.papel === 'vendedor') return respMenuVendedor(c);
  if (c && c.papel === 'supervisor') return respMenuSupervisor(c);   // 10/11/2026: supervisor tambem tem indice
  if (c && /^(diretoria|ceo)$/i.test(String(c.papel || ''))) return respMenuGestao(c, true);   // 21/12/2026: menu da diretoria
  if (c && /^gerente$/i.test(String(c.papel || '')) && /^[A-Z]{3}$/.test(String(c.filial || ''))) return respMenuGestao(c, false);   // 21/12/2026: menu do gerente
  return [`Oi, ${titulo(String(c.nome).split(' ')[0])}! Sou o *Jota* ⚽, do +MIX. Pergunte do seu jeito, por exemplo:`, '• "como está?" / "como está TPH?"' + ((c.papel === 'diretoria' || c.papel === 'ceo') ? ' (sem filial = Brasil todo)' : ''), '• "hoje" / "acumulado de hoje da rota"', '• "por supervisor" · "supervisor Nome" · "vendedor Nome"', '• "zerados" · "visitas" · "eficácia"', '• "quanto falta" · "positivação" · "ranking" · "top 10 hoje"', '• "devoluções" · "pênaltis" · "impedimentos" · "liga"', '• "compromisso" · "quem não fez RET"', '• "+mix" · "quem compra Oreo"', '• "o que é positivação?"'].join('\n');
}
