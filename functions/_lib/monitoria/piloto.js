// =========================================================================
// MONITOR.IA · PILOTO (21/11/2026) · functions/_lib/monitoria/piloto.js
// Decisao do Vitorio (21/11): piloto com os 2 supervisores de cada filial que mais conversam com o JOTA (22), sinais:
//   10h  ABERTURA   — vendedor de varejo com rota e sem visita + positivacao abaixo do ritmo do mes
//   12h  MEIO       — justificativas de nao venda da equipe ate agora + cartoes/penaltis da Liga
//   17h  TARDE      — idem
//   18h30 FECHAMENTO — o dia da equipe
// (hora LOCAL da filial: TCG, MCD e TCA tem 1 h a menos que Brasilia)
// Auditoria de 20-21/11: os alertas antigos (analista.js) saiam por fora do teto antiban, com texto de IA inventando numero, bloqueio de pedido ja
// faturado e 16 mensagens para a mesma pessoa. Aqui:
//   - os numeros saem das MESMAS funcoes do JOTA (carregaEscopo = Gestao de Equipe + GEROT + Clube): o alerta diz o que o JOTA diz;
//   - texto FIXO (a IA so reescreve se a chave monitoria_ia estiver ligada, e a reescrita so vale se TODO numero e TODO codigo ja estiver no texto fixo);
//   - liberacao PROPRIA (config_flags monitoria_liberada_ate) sem mexer na pausa geral; fora dela tudo fica so gravado como SOMBRA;
//   - teto antiban (cotaEnvio) + no maximo 1 por janela e 4 por dia por supervisor; nada em feriado/fim de semana; silencio se o Clube estiver velho (> 40 min).
// =========================================================================
import { carregaEscopo } from '../jota/escopo.js';
import { criaBase } from '../jota/fontes.js';
import { cotaEnvio, hojeSP, R$, N, titulo } from '../jota/base.js';
import { ehFeriado, ehFimDeSemana } from '../feriados.js';
import R from '../../../public/regras.js';

const FUSO1H = ['TCG', 'MCD', 'TCA'];
// 24/11/2026 (Vitorio): MONITOR.IA FASE I (somente supervisores), 4 alertas exatos:
//   09:30 BRT (todas as filiais incl. TCG/MCD/TCA) -> compromisso matinal nao lancado
//   10:00 local (11:00 BRT TCA/MCD/TCG)            -> vendedores de varejo sem check-in
//   12:00 / 16:00 local                             -> visitas em clientes +30 dias sem compra justificados sem venda
//   14:00 local (15:00 BRT TCG/MCD/TCA)            -> vendedores de varejo zerados (sem visita e/ou sem venda)
// 28/11/2026 (Vitorio: "no horario x mando y... depois inverto... vejo qual tem mais efetividade"): TESTE A/B DE HORARIO.
//   'grupo' = A ou B: cada supervisor cai num grupo (hash do celular) e os grupos INVERTEM toda semana (semana ISO par/impar).
//   peso = gravidade base da janela para a NOTA DE PRIORIDADE (quando a cota antiban aperta, so sai o mais critico).
// 29/11/2026: sem check-in e justificativas sairam das janelas fixas — viraram EVENTO (eventos.js), avisados na hora, com nivel por dias seguidos
export const JANELAS = [
  { id: 'compromisso', ini: '09:30', fuso: 'BRT', peso: 60 },
  { id: 'zerados_14h', ini: '14:00', fuso: 'LOCAL', peso: 90, grupo: 'A' },
  { id: 'zerados_14h', ini: '15:00', fuso: 'LOCAL', peso: 90, grupo: 'B' },
  { id: 'pulso_1130', ini: '11:30', fuso: 'LOCAL', peso: 70 },        // 28/11/2026: o que vai bem e mal + ritmo
  { id: 'bloqueados_1530', ini: '15:30', fuso: 'LOCAL', peso: 85 },   // 28/11/2026: bloqueados que destravam fat + positivacao
];
// grupo A/B do supervisor nesta semana (inverte a cada semana ISO)
export function grupoAB(celular, quando = new Date()) {
  let h = 0; for (const ch of String(celular || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const d = new Date(Date.UTC(quando.getUTCFullYear(), quando.getUTCMonth(), quando.getUTCDate())); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const semana = Math.ceil(((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 1))) / 864e5 + 1) / 7);
  return ((h + semana) % 2) ? 'A' : 'B';
}
// NOTA DE PRIORIDADE (0-100): gravidade da janela + tamanho do problema (cada item listado no alerta soma)
export function notaPrioridade(jan, texto) {
  const itens = (String(texto || '').match(/^\s*[•\-]\s/gm) || []).length;
  return Math.min(100, (jan.peso || 50) + itens * 3);
}
const MAX_DIA = 7,   // 28/11/2026: +pulso 11h30 e bloqueados 15h30 (a nota de prioridade segura quando a cota aperta)
  CLUBE_MAX_MIN = 40, NL = String.fromCharCode(10);
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const nomeCurto = (s) => titulo(String(s || '').replace(/^(CLT|PJ)\s*-?\s*/i, '').toLowerCase()).split(' ').filter((w) => !/^(De|Da|Do|Dos|Das|E)$/.test(w)).slice(0, 2).join(' ');
const vn = (v) => `${v.rca} - ${nomeCurto(v.nome)}`;

export function horaBRT(agora = new Date()) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(agora);
}
// hora local da filial (HH:MM)
export function horaLocal(filial, agora = new Date()) {
  const d = new Date(agora.getTime() - (FUSO1H.includes(filial) ? 3600e3 : 0));
  return horaBRT(d);
}
export function janelaAgora(filial, agora = new Date()) {
  return JANELAS.find((j) => {
    const h = j.fuso === 'BRT' ? horaBRT(agora) : horaLocal(filial, agora);
    const [hh, mm] = h.split(':').map(Number), m = hh * 60 + mm;
    const [a, b] = j.ini.split(':').map(Number), ini = a * 60 + b;
    return m >= ini && m < ini + 30;
  }) || null;
}
const flag = async (db, k) => {
  for (const ms of [0, 250, 600]) {
    if (ms) await new Promise((ok) => setTimeout(ok, ms));
    try { const r = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(k).first(); return r ? r.valor : null; } catch (e) {}
  }
  return null;
};

// 1) 09:30 BRT (todas as filiais, incluindo TCG/MCD/TCA): quem ainda nao lancou o compromisso do dia no CEVEN
async function textoCompromisso(ctx) {
  const { db, fil, equipe, hoje, supNome, horaBrt } = ctx;
  const r = await db.prepare("SELECT json, atualizado_em FROM supervisores_dia WHERE data_ref = ? AND tipo = 'compromissos'").bind(hoje).first().catch(() => null);
  if (!r || !r.json) return null;
  const ageMin = r.atualizado_em ? (Date.now() - Date.parse(String(r.atualizado_em).replace(' ', 'T') + 'Z')) / 60000 : 9999;
  if (ageMin > 90) return null;
  let j; try { j = JSON.parse(r.json); } catch { return null; }
  const alvo = sem(supNome);
  const s = (j.supervisores || []).find((x) => String(x.filial || '').toUpperCase().startsWith(fil) && (sem(x.nome) === alvo || sem(x.nome).startsWith(alvo) || alvo.startsWith(sem(x.nome))));
  if (!s || (s.porDia || [])[0] !== false) return null;
  return [
    `⏰ *Compromisso pendente — ${equipe}* · ${horaBrt} BRT`,
    '',
    `O compromisso do dia *ainda não foi lançado* no CEVEN (prazo às 10h00 BRT).`,
    '',
    `👉 Lançar o compromisso agora no painel do CEVEN.`
  ].join(NL);
}

// 2) 10:00 local (11:00 BRT TCA/MCD/TCG): vendedores de varejo com rota e sem check-in / pedido
async function textoSemCheckin(ctx) {
  const { db, fil, equipe, V, hoje } = ctx;
  const rcas = V.map((v) => String(Number(v.rca))).filter(Boolean);
  if (!rcas.length) return null;
  const inRca = rcas.join(',');
  const [vdRows, ckRows, pdRows] = await Promise.all([
    db.prepare(`SELECT CAST(rca AS INTEGER) r, roteiros, visitas_rota, ped_total FROM clube_venda_dia WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inRca})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
    db.prepare(`SELECT DISTINCT CAST(rca AS INTEGER) r FROM clube_checkin WHERE dia = ? AND filial = ? AND tipo = 'CHECKIN' AND CAST(rca AS INTEGER) IN (${inRca})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
    db.prepare(`SELECT DISTINCT CAST(rca AS INTEGER) r FROM clube_pedido WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inRca})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
  ]);
  const vdMap = new Map(vdRows.map((x) => [String(x.r), x]));
  const ckSet = new Set(ckRows.map((x) => String(x.r)));
  const pdSet = new Set(pdRows.map((x) => String(x.r)));
  const semCk = V.filter((v) => {
    const r = String(Number(v.rca)), vd = vdMap.get(r);
    if (!vd || !(Number(vd.roteiros) > 0)) return false;
    if (Number(vd.visitas_rota) > 0 || ckSet.has(r)) return false;
    if (Number(vd.ped_total) > 0 || pdSet.has(r)) return false;
    return true;
  }).map((v) => ({ v, rot: Number((vdMap.get(String(Number(v.rca))) || {}).roteiros) || 0 }));
  if (!semCk.length) return null;
  return [
    `📍 *Sem check-in até ${ctx.hl} — ${equipe}*`,
    '',
    `*Vendedores de varejo com rota e sem check-in (${semCk.length}):*`,
    ...semCk.slice(0, 10).map((x) => `• ${vn(x.v)} · rota ${N(x.rot)}`),
    ...(semCk.length > 10 ? [`• e mais ${semCk.length - 10}`] : []),
    '',
    `👉 Ligar agora para *${vn(semCk[0].v)}* para iniciar a rota.`
  ].join(NL);
}

// 3) 14:00 local (15:00 BRT TCG/MCD/TCA): vendedores de varejo zerados (sem visita e/ou sem venda)
async function textoZerados14h(ctx) {
  const { db, fil, equipe, V, hoje } = ctx;
  const rcas = V.map((v) => String(Number(v.rca))).filter(Boolean);
  if (!rcas.length) return null;
  const inRca = rcas.join(',');
  const [vdRows, ckRows, pdRows] = await Promise.all([
    db.prepare(`SELECT CAST(rca AS INTEGER) r, roteiros, visitas_rota, ped_total FROM clube_venda_dia WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inRca})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
    db.prepare(`SELECT DISTINCT CAST(rca AS INTEGER) r FROM clube_checkin WHERE dia = ? AND filial = ? AND tipo = 'CHECKIN' AND CAST(rca AS INTEGER) IN (${inRca})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
    db.prepare(`SELECT DISTINCT CAST(rca AS INTEGER) r FROM clube_pedido WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inRca})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
  ]);
  const vdMap = new Map(vdRows.map((x) => [String(x.r), x]));
  const ckSet = new Set(ckRows.map((x) => String(x.r)));
  const pdSet = new Set(pdRows.map((x) => String(x.r)));
  const semVis = [], visSemVenda = [];
  for (const v of V) {
    const r = String(Number(v.rca)), vd = vdMap.get(r);
    if (!vd || !(Number(vd.roteiros) > 0)) continue;
    const temVenda = Number(vd.ped_total) > 0 || pdSet.has(r);
    if (temVenda) continue;
    const vis = Number(vd.visitas_rota) || (ckSet.has(r) ? 1 : 0);
    if (vis === 0) semVis.push({ v, rot: Number(vd.roteiros) });
    else visSemVenda.push({ v, vis, rot: Number(vd.roteiros) });
  }
  if (!semVis.length && !visSemVenda.length) return null;
  const L = [`🚨 *Zerados às ${ctx.hl} — ${equipe}*`];
  if (semVis.length) L.push('', `*Sem visita e sem venda (${semVis.length}):*`, ...semVis.slice(0, 6).map((x) => `• ${vn(x.v)} · 0 de ${N(x.rot)} visitas`), ...(semVis.length > 6 ? [`• e mais ${semVis.length - 6}`] : []));
  if (visSemVenda.length) L.push('', `*Visitou na rota e ainda sem venda (${visSemVenda.length}):*`, ...visSemVenda.slice(0, 8).map((x) => `• ${vn(x.v)} · ${N(x.vis)}/${N(x.rot)} visitas · R$ 0`), ...(visSemVenda.length > 8 ? [`• e mais ${visSemVenda.length - 8}`] : []));
  const alvo = semVis[0] || visSemVenda[0];
  L.push('', `👉 Cobrar pedido agora com *${vn(alvo.v)}*.`);
  return L.join(NL);
}

// 4) Visitas em clientes com +30 dias sem compra justificados sem venda (12h e 16h local)
async function textoJustificativa30d(ctx) {
  const { db, fil, equipe, V, hoje } = ctx;
  const rcas = V.map((v) => String(Number(v.rca))).filter(Boolean);
  if (!rcas.length) return null;
  const inRca = rcas.join(',');
  const [J, pdRows] = await Promise.all([
    db.prepare(`SELECT CAST(rca AS INTEGER) r, cliente, fantasia, razao, dias_sem_comprar, motivo, data_hora FROM clube_justificativa WHERE filial = ? AND CAST(rca AS INTEGER) IN (${inRca}) AND substr(data_hora, 1, 10) = ? AND dias_sem_comprar > 30 ORDER BY dias_sem_comprar DESC`).bind(fil, hoje).all().then((x) => x.results || []).catch(() => []),
    db.prepare(`SELECT CAST(rca AS INTEGER) r, cliente FROM clube_pedido WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inRca})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
  ]);
  const comprouHoje = new Set(pdRows.map((p) => `${p.r}|${String(p.cliente || '')}`));
  const cand = J.filter((j) => j.cliente && !comprouHoje.has(`${j.r}|${String(j.cliente)}`));
  if (!cand.length) return null;
  let validos = cand;
  try {
    const { ultimaCompraGerot } = await import('../jota/respostas/rota.js');
    const ids = [...new Set(cand.map((j) => String(j.cliente)))];
    const U = await ultimaCompraGerot({ env: { DB: db } }, fil, ids, new Map());
    validos = [];
    for (const j of cand) {
      const u = U.get(String(j.cliente));
      const diasReais = u && u < hoje ? Math.max(0, Math.round((Date.parse(hoje) - Date.parse(u)) / 864e5)) : Number(j.dias_sem_comprar);
      if (diasReais > 30) validos.push({ ...j, dias: diasReais });
    }
  } catch (e) { validos = cand.map((j) => ({ ...j, dias: Math.round(Number(j.dias_sem_comprar) || 0) })); }
  if (!validos.length) return null;
  const nomeDe = (r) => { const v = V.find((x) => String(Number(x.rca)) === String(r)); return v ? vn(v) : String(r); };
  const top = validos.slice(0, 8);
  return [
    `⚠️ *Justificativas +30d sem venda — ${equipe}* · até ${ctx.hl}`,
    `*${N(validos.length)}* cliente(s) com mais de 30 dias sem comprar visitados e justificados sem pedido hoje:`,
    '',
    ...top.map((j) => `• *${titulo(String(j.fantasia || j.razao || 'Cliente #' + j.cliente).toLowerCase())}* (#${j.cliente}) · ${N(j.dias)}d\n   ${nomeDe(j.r)} · _${titulo(String(j.motivo || 'sem motivo').toLowerCase())}_`),
    ...(validos.length > 8 ? ['', `• e mais ${validos.length - 8} cliente(s)`] : []),
    '',
    `👉 Ligar com *${nomeDe(top[0].r)}* para tentar reverter *${titulo(String(top[0].fantasia || top[0].razao || '#' + top[0].cliente).toLowerCase())}*.`
  ].join(NL);
}

// IA so reescreve com conferencia: todo numero e todo codigo 'NNN -' do texto novo tem que existir no texto fixo
export function confereReescrita(fixo, novo) {
  if (!novo || novo.length > fixo.length * 1.4) return false;
  const nums = (s) => (String(s).match(/\d[\d.,]*/g) || []).map((x) => x.replace(/[.,]$/, ''));
  const base = new Set(nums(fixo)); return nums(novo).every((n) => base.has(n));
}
async function talvezIA(env, db, fixo) {
  if (String(await flag(db, 'monitoria_ia') || '') !== 'on' || !env.AI) return { texto: fixo, motor: 'fixo' };
  try {
    const r = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages: [
      { role: 'system', content: 'Você reescreve alertas de WhatsApp para supervisores de vendas em português do Brasil. Mantenha EXATAMENTE os mesmos números, códigos e nomes, na mesma ordem. Não acrescente nenhum número, nome, cliente, valor, data ou porcentagem. Não invente nada. Só deixe o texto mais humano e direto. Devolva só o texto.' },
      { role: 'user', content: fixo }] });
    const novo = String((r && (r.response || r.result)) || '').trim();
    return confereReescrita(fixo, novo) ? { texto: novo, motor: 'ia_conferida' } : { texto: fixo, motor: 'fixo (ia reprovada na conferencia)' };
  } catch (e) { return { texto: fixo, motor: 'fixo (ia falhou)' }; }
}

// ---------- execucao por filial ----------
// ===================== ALERTAS NOVOS (28/11/2026, Vitorio: "insights das coisas boas e ruins da rota sem precisar pedir") =====================
// PULSO 11h30: o que vai BEM (gols da Champions hoje, quem mais vendeu), o que vai MAL (cartoes, rota sem pedido) e o RITMO da equipe x meta do dia.
async function textoPulso(ctx) {
  const { db, fil, equipe, V, hoje } = ctx;
  const rcas = V.map((v) => String(Number(v.rca))).filter((x) => x && x !== 'NaN'); if (!rcas.length) return null;
  const inR = rcas.join(','), mes = hoje.slice(0, 7);
  const [lan, vd, gv] = await Promise.all([
    db.prepare(`SELECT CAST(rca AS INTEGER) r, nivel, chave FROM tv_lances WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inR})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
    db.prepare(`SELECT CAST(rca AS INTEGER) r, roteiros, visitas_rota, ped_total, total_pedido FROM clube_venda_dia WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inR})`).bind(hoje, fil).all().then((x) => x.results || []).catch(() => []),
    db.prepare(`SELECT CAST(rca AS INTEGER) r, SUM(meta) meta FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inR}) GROUP BY 1`).bind(mes, fil).all().then((x) => x.results || []).catch(() => []),
  ]);
  const nome = new Map(V.map((v) => [String(Number(v.rca)), v]));
  const gols = new Map(), cart = new Map();
  for (const l of lan) { const r = String(l.r); if (/^gol|^def|^pedido_rota/.test(String(l.chave))) gols.set(r, (gols.get(r) || 0) + 1); else if (/amarelo|vermelho|penalti|impedimento|golcontra/.test(String(l.nivel)) || /^(ven10|vis11|pen|imp|ver_dev|golcontra)/.test(String(l.chave))) cart.set(r, (cart.get(r) || 0) + 1); }
  const vendido = vd.reduce((t, x) => t + (Number(x.total_pedido) || 0), 0);
  const metaMes = gv.reduce((t, x) => t + (Number(x.meta) || 0), 0);
  let du = 0; { const [y, m] = hoje.split('-').map(Number), fim = new Date(Date.UTC(y, m, 0)).getUTCDate(); for (let d = 1; d <= fim; d++) { const iso = `${mes}-${String(d).padStart(2, '0')}`; if (!ehFimDeSemana(iso) && !ehFeriado(iso)) du++; } }
  const metaDia = du ? metaMes / du : 0;
  const bons = [...gols].sort((a, b) => b[1] - a[1]).slice(0, 3).filter(([r]) => nome.has(r));
  const topVenda = vd.filter((x) => Number(x.total_pedido) > 0).sort((a, b) => Number(b.total_pedido) - Number(a.total_pedido)).slice(0, 2).filter((x) => nome.has(String(x.r)));
  const semPed = vd.filter((x) => Number(x.roteiros) > 0 && !(Number(x.ped_total) > 0)).map((x) => nome.get(String(x.r))).filter(Boolean);
  const cartoes = [...cart].filter(([r]) => nome.has(r)).sort((a, b) => b[1] - a[1]);
  if (!bons.length && !topVenda.length && !semPed.length && !cartoes.length) return null;
  const L = [`📊 *Pulso das ${ctx.hl} — ${equipe}*`];
  if (metaDia > 0) L.push(`🎯 Vendido hoje: *${R$(vendido)}* de ${R$(metaDia)} da meta do dia → *${Math.round(vendido / metaDia * 100)}%* ${vendido >= metaDia ? '🟢' : vendido >= metaDia * 0.5 ? '🟡' : '🔴'}`);
  if (bons.length || topVenda.length) L.push('', '✅ *O que vai bem:*', ...bons.map(([r, n]) => `• ${vn(nome.get(r))} · ${N(n)} gol(s) na Champions hoje`), ...topVenda.map((x) => `• ${vn(nome.get(String(x.r)))} · ${R$(x.total_pedido)} vendidos`));
  if (cartoes.length || semPed.length) L.push('', '⚠️ *O que vai mal:*', ...cartoes.slice(0, 4).map(([r, n]) => `• ${vn(nome.get(r))} · ${N(n)} cartão(ões)/pênalti(s) hoje`), ...semPed.slice(0, 5).map((v) => `• ${vn(v)} · rota sem pedido até agora`), ...(semPed.length > 5 ? [`• e mais ${semPed.length - 5} sem pedido`] : []));
  const alvo = semPed[0] || (cartoes[0] && nome.get(cartoes[0][0]));
  L.push('', alvo ? `👉 Prioridade agora: falar com *${vn(alvo)}*.` : (bons[0] ? `👉 Reconheça *${vn(nome.get(bons[0][0]))}* no grupo: bom exemplo puxa o time.` : '👉 Manter o ritmo.'));
  return L.join(NL);
}
// BLOQUEADOS 15h30: pedidos bloqueados da equipe (carteira do GEROT), maiores primeiro; cliente ainda NAO positivado no mes = destravar rende faturamento + positivacao.
async function textoBloqueados(ctx) {
  const { db, fil, equipe, V } = ctx;
  const rcas = V.map((v) => String(Number(v.rca))).filter((x) => x && x !== 'NaN'); if (!rcas.length) return null;
  const B = await db.prepare(`SELECT pedido, rca_int r, cliente, situacao, motivo, valor, positivado FROM gerot_carteira WHERE filial = ? AND situacao LIKE 'Bloqueado%' AND rca_int IN (${rcas.join(',')}) ORDER BY (COALESCE(positivado, '') <> 'Sim') DESC, valor DESC LIMIT 40`).bind(fil).all().then((x) => x.results || []).catch(() => []);
  if (!B.length) return null;
  const nome = new Map(V.map((v) => [String(Number(v.rca)), v]));
  const tot = B.reduce((t, x) => t + (Number(x.valor) || 0), 0), novos = B.filter((x) => String(x.positivado || '') !== 'Sim');   // GEROT grava 'Sim'/'Não' (texto)
  const L = [`🔓 *Bloqueados que destravam — ${equipe}*`, `${N(B.length)} pedido(s) · ${R$(tot)}${novos.length ? ` · *${N(novos.length)}* de cliente que ainda não comprou no mês` : ''}`, ''];
  for (const x of B.slice(0, 7)) L.push(`• Pedido ${x.pedido} · ${titulo(String(x.cliente || '').toLowerCase()).slice(0, 34)} · ${R$(x.valor)} · ${titulo(String(x.situacao || '').replace(/^Bloqueado\s*/i, '').toLowerCase())}${x.motivo ? ' (' + titulo(String(x.motivo).toLowerCase()).slice(0, 40) + ')' : ''}${nome.has(String(x.r)) ? ' · ' + vn(nome.get(String(x.r))) : ''}${String(x.positivado || '') !== 'Sim' ? ' 🆕' : ''}`);
  if (B.length > 7) L.push(`• e mais ${B.length - 7}`);
  L.push('', '🆕 = cliente ainda não positivado no mês: liberar este pedido conta faturamento *e* positivação.', `👉 Comece pelo maior 🆕 com o financeiro/comercial.`);
  return L.join(NL);
}

export async function executarPiloto(origin, env, opts = {}) {
  const db = env.DB, fil = String(opts.filial || '').toUpperCase(), hoje = hojeSP();
  if (!/^[A-Z]{3}$/.test(fil)) return { erro: 'filial obrigatoria' };
  if (!opts.forcar && (ehFeriado(hoje) || ehFimDeSemana(hoje))) return { filial: fil, silencio: 'feriado ou fim de semana' };
  const jan = opts.janela ? JANELAS.find((j) => j.id === opts.janela) : janelaAgora(fil);
  if (!jan) return { filial: fil, silencio: 'fora das janelas', hora_local: horaLocal(fil), hora_brt: horaBRT() };
  // Fase I: SOMENTE supervisores (22 piloto ou todos os supervisores ativos se flag monitoria_publico = 'todos_supervisores')
  const publico = String(await flag(db, 'monitoria_publico') || 'piloto');
  let C = [];
  if (publico === 'todos_supervisores') {
    C = (await db.prepare("SELECT celular, nome, papel, filial, supervisor FROM bot_contatos WHERE papel = 'supervisor' AND filial = ? AND ativo = 1").bind(fil).all().catch(() => ({ results: [] }))).results || [];
  } else if (publico === 'rampa') {
    // RAMPA (28/11/2026, Vitorio: "vai aumentando por dia"): config_flags monitoria_rampa = {"inicio":"AAAA-MM-DD","base":22,"passo":8}
    //   liberados no dia = base + passo x dias uteis desde o inicio. Ordem: piloto primeiro, depois quem mais conversa com o JOTA (30 dias).
    let rp = {}; try { rp = JSON.parse(await flag(db, 'monitoria_rampa') || '{}'); } catch (e) { rp = {}; }
    let du = 0; for (let d = new Date((rp.inicio || hoje) + 'T12:00:00Z'); d.toISOString().slice(0, 10) < hoje; d.setUTCDate(d.getUTCDate() + 1)) { const iso = d.toISOString().slice(0, 10); if (!ehFimDeSemana(iso) && !ehFeriado(iso)) du++; }
    const limite = (Number(rp.base) || 22) + (Number(rp.passo) || 8) * du;
    let pil = []; try { pil = JSON.parse(await flag(db, 'monitoria_piloto') || '[]').map(String); } catch (e) { pil = []; }
    const { results: T } = await db.prepare("SELECT c.celular, c.nome, c.papel, c.filial, c.supervisor, (SELECT COUNT(*) FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in' AND m.quando >= datetime('now', '-30 days')) uso FROM bot_contatos c WHERE c.papel = 'supervisor' AND c.ativo = 1").all().catch(() => ({ results: [] }));
    const ordem = (T || []).sort((a, b) => (pil.includes(String(b.celular)) - pil.includes(String(a.celular))) || (Number(b.uso) - Number(a.uso)) || String(a.celular).localeCompare(String(b.celular)));
    C = ordem.slice(0, limite).filter((x) => x.filial === fil);
  } else {
    let lista = []; try { lista = JSON.parse(await flag(db, 'monitoria_piloto') || '[]'); } catch (e) { lista = []; }
    const cels = lista.map(String);
    if (!cels.length) return { filial: fil, silencio: 'piloto vazio' };
    C = (await db.prepare(`SELECT celular, nome, papel, filial, supervisor FROM bot_contatos WHERE celular IN (${cels.map(() => '?').join(',')}) AND filial = ? AND papel = 'supervisor' AND ativo = 1`).bind(...cels, fil).all().catch(() => ({ results: [] }))).results || [];
  }
  // teste A/B: janela com grupo so vale para os supervisores daquele grupo nesta semana
  if (jan.grupo && C) C = C.filter((s) => grupoAB(s.celular) === jan.grupo);
  if (!C || !C.length) return { filial: fil, janela: jan.id, grupo: jan.grupo || null, silencio: 'nenhum supervisor desta filial no publico (ou no grupo desta janela)' };
  // Clube fresco para alertas do Clube (compromisso de 09:30 le o CEVEN Admin, nao exige Clube fresco)
  const cl = await db.prepare('SELECT MAX(lido_em) l FROM clube_rodada WHERE dia = ?').bind(hoje).first().catch(() => null);
  const idade = cl && cl.l ? (Date.now() - Date.parse(cl.l)) / 60000 : 9999;
  if (jan.id !== 'compromisso' && idade > CLUBE_MAX_MIN && !opts.forcar) return { filial: fil, janela: jan.id, silencio: `Clube da Venda lido ha ${Math.round(idade)} min` };
  const de = String(await flag(db, 'monitoria_liberada_de') || '');
  const ate = String(await flag(db, 'monitoria_liberada_ate') || '');
  const agoraIso = new Date().toISOString();
  const liberado = ate > agoraIso && (!de || agoraIso >= de) && !opts.sombra;
  const modo = opts.teste ? 'TESTE' : liberado ? 'PILOTO' : 'SOMBRA';
  const B = criaBase(origin, env), hl = horaLocal(fil), horaBrt = horaBRT(), out = [];
  let enviados = 0;
  for (const s of C) {
    const regra = `PILOTO:${jan.id}`;
    try {
      const ja = await db.prepare("SELECT status FROM monitoria_envios WHERE regra_id = ? AND data = ? AND celular = ? AND modo = ?").bind(regra, hoje, s.celular, modo).first();
      if (ja && !opts.teste) { out.push({ sup: s.nome, status: 'JA_FEITO' }); continue; }
      const nDia = await db.prepare("SELECT COUNT(*) n FROM monitoria_envios WHERE regra_id LIKE 'PILOTO:%' AND data = ? AND celular = ? AND status = 'ENVIADO'").bind(hoje, s.celular).first();
      if (modo === 'PILOTO' && Number(nDia && nDia.n) >= MAX_DIA) { out.push({ sup: s.nome, status: 'TETO_DIA' }); continue; }
      const supNome = s.supervisor || s.nome;
      let fixo = null;
      if (jan.id === 'compromisso') {
        fixo = await textoCompromisso({ db, fil, hoje, horaBrt, supNome, equipe: `Equipe ${nomeCurto(supNome)}` });
      } else {
        const Es = await carregaEscopo(B, { nome: 'Equipe ' + nomeCurto(supNome), filiais: [fil], grupo: null, supervisor: supNome });
        const sSup = sem(supNome);
        const V = (Es.vend || []).filter((v) => v.varejo && v.ehVendedorReal !== false && sem(v.nome) !== sSup && !/SUPERVISOR|GERENTE|VAGO|SETOR/.test(sem(v.nome)));
        const ctx = { db, fil, hoje, hl, V, equipe: `Equipe ${nomeCurto(supNome)}` };
        fixo = jan.id === 'sem_checkin' ? await textoSemCheckin(ctx) : jan.id === 'zerados_14h' ? await textoZerados14h(ctx) : jan.id === 'pulso_1130' ? await textoPulso(ctx) : jan.id === 'bloqueados_1530' ? await textoBloqueados(ctx) : await textoJustificativa30d(ctx);
      }
      if (!fixo) { out.push({ sup: s.nome, status: 'NADA_A_DIZER' }); continue; }
      const { texto: t0, motor } = await talvezIA(env, db, fixo);
      const texto = `${t0}${NL}${NL}_Responda *ok* se já tratou ou *não procede* se estiver errado._`;
      // NOTA DE PRIORIDADE + reserva de cota (03/12/2026): teto de 28 pessoas novas p/ supervisores (reserva 12 vagas de 40 p/ resumo 18h30)
      const nota = notaPrioridade(jan, fixo), TETO_SUP = 28;
      let usados = 0, jaHoje = 0; try { const q = await db.prepare('SELECT COUNT(DISTINCT celular) n, SUM(CASE WHEN celular = ? THEN 1 ELSE 0 END) ja FROM wa_cota WHERE dia = ?').bind(String(s.celular), hoje).first(); usados = Number(q && q.n) || 0; jaHoje = Number(q && q.ja) || 0; } catch (e) {}
      const folga = TETO_SUP - usados;
      const adia = modo === 'PILOTO' && folga < 10 && nota < 70;
      // 01/12/2026 (camada 2): grupo CONTROLE nao recebe (gravado); teto de 3 alertas do MONITOR.IA por supervisor por dia
      const EXP = await import('./experimento.js'), braco = await EXP.bracoDe(db, fil, s.nome);
      // rodizio: quem recebeu alerta ontem perde prioridade; com a cota apertando, sai antes quem nao recebeu
      const ontem = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10), recOntem = modo === 'PILOTO' ? await EXP.enviadosHoje(db, ontem, s.celular) : 0;
      const semVagaSup = modo === 'PILOTO' && !jaHoje && folga <= 0;
      const notaR = nota - (recOntem > 0 ? EXP.PENALIDADE_ONTEM : 0), adiaR = modo === 'PILOTO' && folga < 10 && notaR < 70;
      let status = braco === 'C' && modo === 'PILOTO' ? 'CONTROLE' : semVagaSup ? 'ADIADO_RODIZIO' : adiaR ? (adia ? 'ADIADO_PRIORIDADE' : 'ADIADO_RODIZIO') : modo === 'PILOTO' ? 'ENVIANDO' : modo;
      await db.prepare('INSERT OR IGNORE INTO monitoria_envios (regra_id, data, celular, destino_real, papel, filial, rca, modo, texto_preview, bonequinho, status, enviado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(regra, hoje, s.celular, s.nome, 'supervisor', fil, '', modo, texto.slice(0, 1800), `${motor}|AB:${jan.grupo || '-'}|nota:${nota}`, status, new Date().toISOString()).run();
      if (modo === 'PILOTO' && status === 'ENVIANDO') {
        const cota = await cotaEnvio(env, s.celular, { manual: true });
        if (!cota.ok) status = 'BLOQUEADO_COTA';
        else {
          if (enviados > 0) await new Promise((r) => setTimeout(r, 3500 + (enviados % 3) * 1500));
          const cfg = env.EVO_URL && env.EVO_KEY ? R.evoCfg(env) : null;
          const rt = cfg ? await R.enviarTexto(cfg, s.celular, texto) : { ok: false };
          status = rt && rt.ok ? 'ENVIADO' : 'ERRO';
          if (status === 'ENVIADO') enviados++;
        }
        await db.prepare('UPDATE monitoria_envios SET status = ? WHERE regra_id = ? AND data = ? AND celular = ? AND modo = ?').bind(status, regra, hoje, s.celular, modo).run();
        if (status === 'ENVIADO') await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'monitoria_piloto')").bind(s.celular, s.nome, texto.slice(0, 2500)).run().catch(() => {});
      }
      out.push({ sup: s.nome, status, motor, grupo: jan.grupo || null, nota, texto: opts.ver ? texto : undefined });
    } catch (e) { out.push({ sup: s.nome, status: 'ERRO', erro: String(e && e.message || e).slice(0, 160) }); }
  }
  return { filial: fil, janela: jan.id, fuso: jan.fuso, hora_local: hl, hora_brt: horaBrt, publico, modo, clube_min: Math.round(idade), resultados: out };
}
