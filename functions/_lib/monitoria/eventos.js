// =========================================================================
// MONITOR.IA · EVENTOS (29/11/2026) · functions/_lib/monitoria/eventos.js
// Vitorio (29/11): "temos um monte de problema na rota e vc quer monitorar de tempos em tempos e bem resumido... tem que ser mais ativo.
//   O vendedor nao fez check-in ontem, hoje, amanha: o alerta tem que ser diferente. Justificativa com check-in/check-out zerado em cliente
//   que o vendedor tem historico: na hora. Devolucao 'nao pediu': na hora, cobrando tratativa do supervisor."
//   "Comeca notificando os supervisores e no final do dia da um resumo para cada gerente do que notificou os supervisores dele... e um pra mim geral."
// COMO: roda junto com o piloto (worker-cron chama /api/monitoria-piloto?filial=X de 15 em 15 min, seg-sex 09h-20h BRT).
//   Cada evento tem chave unica (monitoria_eventos): sai UMA vez, no primeiro ciclo em que aparece. Uma mensagem por supervisor por ciclo junta os novos.
//   E1 SEM CHECK-IN (a partir das 10h local): vendedor com rota no Clube, sem visita, sem check-in e sem pedido. Nivel = dias uteis seguidos assim.
//   E2 JUSTIFICATIVA 0 MIN: justificativa de nao venda em cliente com check-in e check-out no MESMO minuto e que compra (ate 120 dias sem comprar).
//   E3 DEVOLUCAO "CLIENTE NAO PEDIU": nota vista pelo CEVEN admin nas ultimas 24h. Pede tratativa.
//   RESUMO 18h30 BRT: cada gerente recebe o que foi notificado aos supervisores dele (grupo em TPH/MCD), com o que se resolveu; o Vitorio recebe o geral.
// Fontes: Clube (clube_venda_dia, clube_checkin, clube_justificativa, clube_pedido, clube_acompanhamento_dia) e CEVEN admin (ceven_devolucao_nota).
// =========================================================================
import { cotaEnvio, hojeSP, R$, N, titulo } from '../jota/base.js';
import { ehFeriado, ehFimDeSemana } from '../feriados.js';
import R from '../../../public/regras.js';
import { horaLocal, horaBRT } from './piloto.js';

const NL = String.fromCharCode(10), MAX_MSG_DIA = 8, ADMIN_PADRAO = ['554187525605'];
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const nomeCurto = (s) => titulo(String(s || '').replace(/^(CLT|PJ)\s*-?\s*/i, '').toLowerCase()).split(' ').filter((w) => !/^(De|Da|Do|Dos|Das|E)$/.test(w)).slice(0, 2).join(' ');
const min = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
const todos = async (db, sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (e) { return []; } };
const diaUtil = (iso) => !ehFimDeSemana(iso) && !ehFeriado(iso);
function diasUteisAntes(hoje, n) { const out = []; const d = new Date(hoje + 'T12:00:00Z'); while (out.length < n) { d.setUTCDate(d.getUTCDate() - 1); const iso = d.toISOString().slice(0, 10); if (diaUtil(iso)) out.push(iso); } return out; }
const flag = async (db, k) => { try { const r = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(k).first(); return r ? r.valor : null; } catch (e) { return null; } };
async function liberado(db) {
  const de = String(await flag(db, 'monitoria_liberada_de') || ''), ate = String(await flag(db, 'monitoria_liberada_ate') || ''), agora = new Date().toISOString();
  return ate > agora && (!de || agora >= de);
}
async function enviar(env, db, celular, nome, texto, tipo, optsEnviar = {}) {
  const cota = optsEnviar && optsEnviar.alertaOperacional ? { ok: true } : await cotaEnvio(env, celular, { manual: true });
  if (!cota.ok) return 'BLOQUEADO_COTA';
  const cfg = env.EVO_URL && env.EVO_KEY ? R.evoCfg(env) : null;
  const rt = cfg ? await R.enviarTexto(cfg, celular, texto) : { ok: false };
  if (!(rt && rt.ok)) return 'ERRO';
  await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, ?)").bind(celular, nome, texto.slice(0, 2500), tipo).run().catch(() => {});
  return 'ENVIADO';
}

// supervisor de cada vendedor no dia (Clube) + contato do supervisor no JOTA
async function mapaEquipe(db, fil, hoje) {
  const [VD, SNRows, ARV, C] = await Promise.all([
    todos(db, 'SELECT CAST(rca AS INTEGER) r, nome, sup_cod, roteiros, visitas_rota, ped_total FROM clube_venda_dia WHERE dia = ? AND filial = ?', hoje, fil),
    todos(db, 'SELECT sup_cod, MAX(sup_nome) sup_nome FROM clube_acompanhamento_dia WHERE filial = ? GROUP BY sup_cod', fil),
    todos(db, "SELECT CAST(rca AS INTEGER) r, sup_nome FROM arvore_supervisores WHERE filial = ? AND sup_nome IS NOT NULL AND sup_nome <> ''", fil),
    todos(db, "SELECT celular, nome, supervisor, grupo FROM bot_contatos WHERE papel = 'supervisor' AND filial = ? AND COALESCE(situacao, CASE WHEN ativo = 1 THEN 'ativo' END) = 'ativo'", fil),
  ]);
  const SN = new Map(SNRows.map((x) => [String(x.sup_cod), x.sup_nome]));
  const AR = new Map(ARV.map((x) => [String(x.r), x.sup_nome]));
  const limpaNome = (s) => sem(s).replace(/^(CLT|PJ|\d+)\s*[-–]?\s*/, '').replace(/\b(DE|DA|DO|DOS|DAS)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const contatoDe = (supNome) => {
    const a = limpaNome(supNome);
    if (!a || /GERENTE|VAGO/.test(a)) return null;
    const wa = a.split(' ').filter(Boolean);
    return C.find((c) => {
      const b = limpaNome(c.supervisor || c.nome);
      if (!b) return false;
      if (b === a || b.startsWith(a) || a.startsWith(b)) return true;
      const wb = b.split(' ').filter(Boolean);
      if (wb.slice(0, 2).join(' ') === wa.slice(0, 2).join(' ')) return true;
      return wb.length >= 2 && wa.length >= 2 && wb[0] === wa[0] && wb.at(-1) === wa.at(-1);
    }) || null;
  };
  const vend = new Map(VD.map((v) => [String(v.r), { ...v, sup_nome: SN.get(String(v.sup_cod)) || AR.get(String(v.r)) || '' }]));
  return { VD, vend, contatoDe };
}

async function detectar(db, fil, hoje, hl, E) {
  const ev = [];
  const rcas = [...E.vend.keys()].filter((r) => r && r !== 'NaN'); if (!rcas.length) return ev;
  const inR = rcas.join(',');
  // E1 sem check-in (10h local em diante)
  if (min(hl) >= min('10:00')) {
    const ck = new Set((await todos(db, `SELECT DISTINCT CAST(rca AS INTEGER) r FROM clube_checkin WHERE dia = ? AND CAST(rca AS INTEGER) IN (${inR})`, hoje)).map((x) => String(x.r)));
    const pd = new Set((await todos(db, `SELECT DISTINCT CAST(rca AS INTEGER) r FROM clube_pedido WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${inR})`, hoje, fil)).map((x) => String(x.r)));
    const parados = E.VD.filter((v) => Number(v.roteiros) > 0 && !(Number(v.visitas_rota) > 0) && !(Number(v.ped_total) > 0) && !ck.has(String(v.r)) && !pd.has(String(v.r)));
    if (parados.length) {
      const ant = diasUteisAntes(hoje, 6);
      const H = await todos(db, `SELECT dia, CAST(rca AS INTEGER) r, roteiros, visitas_rota, ped_total FROM clube_venda_dia WHERE filial = ? AND dia >= ? AND dia < ? AND CAST(rca AS INTEGER) IN (${parados.map((v) => Number(v.r)).join(',')})`, fil, ant.at(-1), hoje);
      const hm = new Map(H.map((x) => [`${x.r}|${x.dia}`, x]));
      for (const v of parados) {
        let seguidos = 0;
        for (const d of ant) { const x = hm.get(`${v.r}|${d}`); if (x && Number(x.roteiros) > 0 && !(Number(x.visitas_rota) > 0) && !(Number(x.ped_total) > 0)) seguidos++; else break; }
        const nivel = seguidos + 1;
        // 03/12/2026: 1o dia sem check-in dispara so apos 11h00 local (antes disso 79%-89% iniciam a rota sozinhos); reincidentes (2+ dias) mantem 10h00
        if (nivel === 1 && min(hl) < min('11:00')) continue;
        ev.push({ tipo: 'sem_checkin', chave: `semck|${fil}|${v.r}|${hoje}`, nivel, rca: String(v.r), vendedor: v.nome, detalhe: `rota de ${N(v.roteiros)} clientes, nenhuma visita ate ${hl}` });
      }
    }
  }
  // E2 justificativa com check-in e check-out no mesmo minuto, em cliente que compra
  const J = await todos(db, `SELECT CAST(rca AS INTEGER) r, cliente, fantasia, razao, motivo, data_hora, dias_sem_comprar FROM clube_justificativa WHERE filial = ? AND substr(data_hora, 1, 10) = ? AND CAST(rca AS INTEGER) IN (${inR})`, fil, hoje);
  if (J.length) {
    const K = await todos(db, `SELECT CAST(rca AS INTEGER) r, cliente, tipo, data_hora FROM clube_checkin WHERE dia = ? AND CAST(rca AS INTEGER) IN (${[...new Set(J.map((j) => j.r))].join(',')})`, hoje);
    const par = new Map(); for (const k of K) { const c = `${k.r}|${k.cliente}`; const o = par.get(c) || {}; if (k.tipo === 'CHECKIN' && (!o.ci || k.data_hora < o.ci)) o.ci = k.data_hora; if (k.tipo === 'CHECKOUT' && (!o.co || k.data_hora > o.co)) o.co = k.data_hora; par.set(c, o); }
    for (const j of J) {
      const p = par.get(`${j.r}|${j.cliente}`); const dsc = Number(j.dias_sem_comprar);
      if (!p || !p.ci || !p.co || String(p.ci).slice(0, 16) !== String(p.co).slice(0, 16)) continue;
      if (!(isFinite(dsc) && dsc <= 120)) continue;
      const v = E.vend.get(String(j.r));
      ev.push({ tipo: 'just_zero', chave: `just0|${fil}|${j.r}|${j.cliente}|${hoje}`, nivel: 1, rca: String(j.r), vendedor: v ? v.nome : '', cliente: j.cliente,
        detalhe: `${titulo(String(j.fantasia || j.razao || 'cliente').toLowerCase()).slice(0, 34)} (#${j.cliente}) · compra a cada ${N(dsc)} dias · check-in e check-out às ${String(p.ci).slice(11, 16)} · "${titulo(String(j.motivo || 'sem motivo').toLowerCase())}"` });
    }
  }
  // E3 devolucao "cliente nao pediu" (CEVEN admin, vista nas ultimas 24h)
  const D = await todos(db, "SELECT n.rca, n.nota, n.data, n.valor, n.cliente, n.cliente_id FROM ceven_devolucao_nota n JOIN devolucao_nota_motivo m ON m.rca = n.rca AND m.nota = n.nota WHERE n.filial = ? AND m.nao_pediu = 1 AND n.visto_em >= datetime('now', '-1 day')", fil);
  for (const d of D) {
    const v = E.vend.get(String(Number(d.rca)));
    ev.push({ tipo: 'devolucao', chave: `devnp|${fil}|${d.nota}`, nivel: 1, rca: String(Number(d.rca)), vendedor: v ? v.nome : '', sup_nome: v ? v.sup_nome : null,
      detalhe: `nota ${d.nota} · ${R$(d.valor)} · ${titulo(String(d.cliente || '').toLowerCase()).slice(0, 34)} (#${d.cliente_id})` });
  }
  return ev;
}

const LIMIAR = 50, META_CONVERSAO = 0.70;   // meta de conversao de visita em pedido (Vitorio, 29/11/2026)
// CANAL (regra fixa do projeto: so canais de varejo entram em cobranca de rota/eficacia; AS, G e S fora). Fonte: Gestao de Equipe.
async function canaisGestao(db) { const M = new Map(); try { const g = JSON.parse((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()).conteudo_json); for (const [f, L] of Object.entries(g.filiais || {})) for (const v of L || []) M.set(f + '|' + String(Number(v.rca) || v.rca), String(v.canal || '').toUpperCase()); } catch (e) {} return M; }
const varejo = (M, f, r) => { const c = M.get(f + '|' + String(Number(r) || r)); return c == null ? true : R.ehVarejo(c); };   // fora da Gestao: nao barra (o filtro de meta ja segura)
async function contexto(db, fil, hoje, rcas, E) {
  const CAN = await canaisGestao(db);
  const out = new Map(); if (!rcas.length) return out;
  const mes = hoje.slice(0, 7), [y, m] = mes.split('-').map(Number), fim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let tot = 0, ate = 0, duMes = 0; for (let d = 1; d <= fim; d++) { const iso = `${mes}-${String(d).padStart(2, '0')}`; if (diaUtil(iso)) { tot++; if (iso <= hoje) duMes++; if (iso < hoje) ate++; else if (iso === hoje) ate += 0.5; } }
  const pd = tot ? ate / tot : 1;
  const G = await todos(db, `SELECT CAST(rca AS INTEGER) r, MAX(vendedor) nome, SUM(fat_liq) fat, SUM(carteira) cart, SUM(meta) meta, MAX(pos) pos, MAX(meta_pos) meta_pos FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? AND CAST(rca AS INTEGER) IN (${rcas.map(Number).filter((x) => x).join(',') || 0}) GROUP BY 1`, mes, fil);
  for (const g of G) {
    const v = E.vend.get(String(g.r)), nm = sem(g.nome || (v && v.nome));
    if (!(Number(g.meta) > 0) || /VAGO|SUPERVISOR|GERENTE|SETOR/.test(nm) || (v && sem(v.sup_nome) === nm) || !varejo(CAN, fil, g.r)) continue;   // 29/11: AS fora (TCG contestou)
    const pf = (Number(g.fat) + Number(g.cart || 0)) / Number(g.meta), pp = Number(g.meta_pos) > 0 ? Number(g.pos) / Number(g.meta_pos) : null;
    out.set(String(g.r), { pf, pp, rf: pd ? pf / pd : pf, rp: pp != null && pd ? pp / pd : null, falta: Math.max(0, Number(g.meta) - Number(g.fat) - Number(g.cart || 0)), faltaPos: Number(g.meta_pos) > 0 ? Math.max(0, Number(g.meta_pos) - Number(g.pos)) : null, pd, duMes, inicioMes: duMes <= 3 });
  }
  return out;
}
const BASE = { sem_checkin: 60, devolucao: 55, just_zero: 40, justifica_tudo: 40 };
function notaVendedor(ev, C) {
  const por = new Map(); for (const e of ev) { if (!por.has(e.rca)) por.set(e.rca, []); por.get(e.rca).push(e); }
  const out = new Map();
  for (const [r, L] of por) {
    const c = C.get(r); if (!c) continue;
    const cv = L.find((e) => e.tipo === 'justifica_tudo'); const pesoConv = cv ? Math.round(30 + 30 * Math.min(1, (META_CONVERSAO - cv.conv) / META_CONVERSAO)) : 0;
    let n = Math.max(pesoConv, ...L.filter((e) => e.tipo !== 'justifica_tudo').map((e) => BASE[e.tipo] || 30)) + (L.length - 1) * 10;
    const sc = L.find((e) => e.tipo === 'sem_checkin'); if (sc) n += Math.min(30, (sc.nivel - 1) * 10);
    const zs = L.filter((e) => e.tipo === 'just_zero').length; if (zs >= 3) n += 15;
    if (cv && cv.cliRep >= 3) n += 10;
    if (!c.inicioMes) {
      const atrasF = c.rf < 0.8 ? 20 : c.rf < 0.95 ? 10 : c.rf >= 1.1 ? -15 : 0;
      const atrasP = c.rp == null ? 0 : c.rp < 0.8 ? 15 : c.rp < 0.95 ? 5 : c.rp >= 1.1 ? -10 : 0;
      n += Math.max(atrasF, atrasP) > 0 ? Math.max(atrasF, atrasP) : atrasF + atrasP;
    }
    out.set(r, Math.max(0, Math.min(100, Math.round(n))));
  }
  return out;
}
const pc = (x) => `${Math.round(x * 100)}%`;
function linhaMeta(c) {
  if (c.inicioMes) return `📅 Início do mês (${c.duMes}º dia útil) — foco em execução de rota e conversão`;
  const f = `fat. ${pc(c.pf)} da meta${c.falta > 0 ? ' (faltam ' + R$(c.falta) + ')' : ''}`, p = c.pp != null ? ` · positivação ${pc(c.pp)}${c.faltaPos ? ' (faltam ' + N(c.faltaPos) + ' cli.)' : ''}` : '';
  const t = c.rf < 0.95 || (c.rp != null && c.rp < 0.95) ? ' · 📉 abaixo do ritmo do mês' : ' · 📈 no ritmo';
  return f + p + t;
}
function texto(supNome, L) {
  const por = new Map(); for (const e of L) { if (!por.has(e.rca)) por.set(e.rca, []); por.get(e.rca).push(e); }
  const todosV = [...por.values()].sort((a, b) => b[0].nota - a[0].nota), V = todosV.slice(0, 5);
  const nv = (n) => n >= 3 ? `🔴 ${n}º dia útil seguido sem rodar` : n === 2 ? '🟠 2º dia seguido sem rodar' : '🟡 ainda não rodou hoje';
  const T = [`🚨 *MONITOR.IA — Equipe ${nomeCurto(supNome)}*`, '🎯 _Meta da empresa até 18/12: 50% das visitas virando pedido._', '_Em ordem de prioridade: o mais crítico primeiro._', ''];
  for (let X of V) {
    const e0 = X[0], c = e0.ctx, cor = e0.nota >= 80 ? '🔴' : e0.nota >= 65 ? '🟠' : '🟡';
    T.push(`${cor} *${e0.rca} - ${nomeCurto(e0.vendedor)}*`, `   ${linhaMeta(c)}`);
    const zs = X.filter((e) => e.tipo === 'just_zero'); if (zs.length > 2) X = [...X.filter((e) => e.tipo !== 'just_zero'), { tipo: 'just_zero', detalhe: `*${zs.length} visitas de 0 min* hoje com justificativa, ex.: ${zs[0].detalhe}` }];
    for (const e of X) T.push(e.tipo === 'sem_checkin' ? `   • ${nv(e.nivel)} (${e.detalhe})` : e.tipo === 'just_zero' ? `   • visita de 0 min: ${e.detalhe}` : e.tipo === 'justifica_tudo' ? `   • conversão: ${e.detalhe}` : `   • devolução "não pediu": ${e.detalhe}`);
    const sc = X.find((e) => e.tipo === 'sem_checkin');
    T.push(`   👉 ${sc ? (sc.nivel >= 2 ? 'Ligar agora: ' + sc.nivel + 'º dia parado' + (c.falta > 0 ? ' e faltam ' + R$(c.falta) : '') + '.' : 'Ligar para começar a rota.') : X.some((e) => e.tipo === 'devolucao') ? 'Tratar a devolução com ele e com o cliente hoje.' : c.pp != null && c.pp < c.pf ? 'Conversar: ' + (c.pf >= 1 ? 'faturamento já bateu, ' : '') + 'positivação está atrás — visita tem que virar pedido.' : X.some((e) => e.tipo === 'justifica_tudo' && e.cliRep) ? 'Ir junto nos clientes que ele justifica toda semana: a visita está terminando sem pedido.' : X.some((e) => e.tipo === 'justifica_tudo') ? 'Acompanhar 2 visitas dele hoje: a visita está terminando sem pedido.' : 'Revisitar ou ligar para o cliente hoje.'}`, '');
  }
  if (todosV.length > V.length) T.push(`_e mais ${todosV.length - V.length} vendedor(es) com alerta menor — no resumo do gerente às 18h30._`, '');
  T.push('_Responda com a tratativa (ex.: "tratado: liguei, pedido amanhã"). Seu gerente recebe o resumo do dia às 18h30._');
  return T.join(NL);
}
function textoAntigo(supNome, L) {
  const ini = ['🚨 *MONITOR.IA — ' + 'Equipe ' + nomeCurto(supNome) + '*', ''];
  const sc = L.filter((e) => e.tipo === 'sem_checkin').sort((a, b) => b.nivel - a.nivel), jz = L.filter((e) => e.tipo === 'just_zero'), dv = L.filter((e) => e.tipo === 'devolucao');
  const nv = (n) => n >= 3 ? `🔴 *${n}º dia útil seguido*` : n === 2 ? '🟠 *2º dia seguido*' : '🟡 1º dia';
  if (sc.length) ini.push('📍 *Sem check-in hoje:*', ...sc.map((e) => `• ${e.rca} - ${nomeCurto(e.vendedor)} · ${nv(e.nivel)} · ${e.detalhe}`), '');
  if (jz.length) ini.push('⏱️ *Justificativa com visita de 0 minuto em cliente que compra:*', ...jz.map((e) => `• ${e.rca} - ${nomeCurto(e.vendedor)} · ${e.detalhe}`), '');
  if (dv.length) ini.push('↩️ *Devolução "cliente não pediu" (cartão vermelho na Liga):*', ...dv.map((e) => `• ${e.rca} - ${nomeCurto(e.vendedor)} · ${e.detalhe}`), '');
  const acao = sc.find((e) => e.nivel >= 2) ? `Ligar agora para *${sc[0].rca} - ${nomeCurto(sc[0].vendedor)}*: ${sc[0].nivel}º dia sem rodar.` : jz.length ? `Revisitar ou ligar hoje para o cliente de *${jz[0].rca} - ${nomeCurto(jz[0].vendedor)}*.` : dv.length ? 'Tratar a devolução com o vendedor e o cliente hoje.' : `Falar com *${sc[0].rca} - ${nomeCurto(sc[0].vendedor)}*.`;
  ini.push(`👉 ${acao}`, '', '_Responda com a tratativa (ex.: "tratado: liguei, pedido amanhã"). Seu gerente recebe o resumo do dia às 18h30._');
  return ini.join(NL);
}

export async function executarEventos(origin, env, opts0 = {}) {
  let opts = opts0;
  const db = env.DB, fil = String(opts.filial || '').toUpperCase(), hoje = (opts.sombra && opts.dia) || hojeSP();   // ?dia= so em sombra (conferencia)
  if (!/^[A-Z]{3}$/.test(fil)) return { erro: 'filial obrigatoria' };
  if (!opts.sombra) await gravarTratativas(db, hoje).catch(() => {});   // resposta do supervisor -> painel (29/11)
  if (!opts.forcar && !diaUtil(hoje)) return { silencio: 'fim de semana ou feriado' };
  const hl = (opts.sombra && opts.hl) || horaLocal(fil);
  if (!opts.forcar && (min(hl) < min('08:00') || min(hl) > min('19:00'))) return { silencio: 'fora do expediente', hora_local: hl };
  const E = await mapaEquipe(db, fil, hoje);
  if (!E.VD.length) return { silencio: 'sem Clube do dia' };
  let ev = await detectar(db, fil, hoje, hl, E);
  // PADRAO: justifica quase toda visita nos ultimos 5 dias uteis (Florentino TPH 100: 32 visitas, 32 justificativas)
  { const ini = diasUteisAntes(hoje, 4).at(-1), rr = [...E.vend.keys()].filter((r) => r && r !== 'NaN').join(',');
    if (rr) { const VV = await todos(db, `SELECT CAST(rca AS INTEGER) r, SUM(visitas_rota) v, SUM(ped_rota) p FROM clube_venda_dia WHERE filial = ? AND dia >= ? AND dia <= ? AND CAST(rca AS INTEGER) IN (${rr}) GROUP BY 1`, fil, ini, hoje);
      const JJ = new Map((await todos(db, `SELECT CAST(rca AS INTEGER) r, COUNT(*) n FROM clube_justificativa WHERE filial = ? AND substr(data_hora, 1, 10) >= ? AND substr(data_hora, 1, 10) <= ? AND CAST(rca AS INTEGER) IN (${rr}) GROUP BY 1`, fil, ini, hoje)).map((x) => [String(x.r), Number(x.n)]));
      // motivo mais usado (5 dias uteis) e clientes justificados em 3+ dias diferentes nos ultimos 15 dias
      const MM = new Map(); for (const x of await todos(db, `SELECT CAST(rca AS INTEGER) r, motivo m, COUNT(*) n FROM clube_justificativa WHERE filial = ? AND dia >= ? AND dia <= ? AND CAST(rca AS INTEGER) IN (${rr}) GROUP BY 1, 2`, fil, ini, hoje)) { const k = String(x.r), o = MM.get(k) || { t: 0, m: '', n: 0 }; o.t += Number(x.n); if (Number(x.n) > o.n) { o.n = Number(x.n); o.m = x.m; } MM.set(k, o); }
      const ini15 = diasUteisAntes(hoje, 10).at(-1), RC = new Map();
      for (const x of await todos(db, `SELECT CAST(rca AS INTEGER) r, COALESCE(cliente, cnpj) c, MAX(fantasia) fan, COUNT(DISTINCT dia) d FROM clube_justificativa WHERE filial = ? AND dia >= ? AND dia <= ? AND CAST(rca AS INTEGER) IN (${rr}) GROUP BY 1, 2 HAVING d >= 3 ORDER BY d DESC`, fil, ini15, hoje)) { const k = String(x.r); if (!RC.has(k)) RC.set(k, []); RC.get(k).push(x); }
      const motTxt = (r) => { const o = MM.get(r), L = RC.get(r) || [], a = [];
        if (o && o.t >= 5 && o.n / o.t >= 0.5) a.push(`motivo repetido: "${String(o.m).toLowerCase()}" em ${Math.round(o.n / o.t * 100)}% das justificativas`);
        if (L.length) a.push(`${N(L.length)} cliente(s) justificados 3+ vezes em 15 dias sem pedido (ex.: ${L[0].c} ${String(L[0].fan || '').slice(0, 25)}, ${L[0].d}x)`);
        return a.length ? ' · ' + a.join(' · ') : ''; };
      const tv = VV.reduce((t, x) => t + (Number(x.v) || 0), 0), tp = VV.reduce((t, x) => t + (Number(x.p) || 0), 0), efFil = tv ? tp / tv : 0;
      for (const x of VV) { const j = JJ.get(String(x.r)) || 0, v = Number(x.v) || 0, p = Number(x.p) || 0; if (v >= 10 && p / v < META_CONVERSAO) { const vv = E.vend.get(String(x.r)); ev.push({ tipo: 'justifica_tudo', chave: `justall|${fil}|${x.r}|${hoje}`, nivel: 1, rca: String(x.r), vendedor: vv ? vv.nome : '', detalhe: `converteu *${Math.round(p / v * 100)}%* das visitas (meta 70%): visitou ${N(v)}, vendeu em ${N(p)}, *${N(v - p)} sem venda* nos últimos 5 dias úteis · filial ${Math.round(efFil * 100)}%${motTxt(String(x.r))}`, sv: v - p, conv: p / v, cliRep: (RC.get(String(x.r)) || []).length }); } } } }
  if (!ev.length) return { filial: fil, eventos: 0 };
  // CONTEXTO + NOTA (29/11/2026, Vitorio: "o que e mais critico? e padrao? foi hoje? como esta a meta do cara?"): uma nota 0-100 por vendedor
  const C = await contexto(db, fil, hoje, [...new Set(ev.map((e) => e.rca))], E);
  ev = ev.filter((e) => C.has(e.rca));   // sem meta, supervisor, gerente ou setor vago: fora
  const nota = notaVendedor(ev, C);
  ev = ev.filter((e) => (nota.get(e.rca) || 0) >= LIMIAR).map((e) => ({ ...e, nota: nota.get(e.rca), ctx: C.get(e.rca) }));
  if (!ev.length) return { filial: fil, eventos: 0, abaixo_do_limiar: true };
  const ja = new Set((await todos(db, `SELECT chave FROM monitoria_eventos WHERE chave IN (${ev.map(() => '?').join(',')})`, ...ev.map((e) => e.chave))).map((x) => x.chave));
  const novos = ev.filter((e) => !ja.has(e.chave));
  if (!novos.length) return { filial: fil, eventos: ev.length, novos: 0 };
  // 29/11/2026 (Vitorio: "reflita comigo"): so envia com config_flags monitoria_eventos = on; sem isso, conferencia (nao grava nem envia)
  if (String(await flag(db, 'monitoria_eventos') || '') !== 'on') opts = { ...opts, sombra: true };
  const lib = !opts.sombra && await liberado(db), porSup = new Map();
  for (const e of novos) { const v = E.vend.get(e.rca); const sn = e.sup_nome || (v && v.sup_nome) || ''; const k = sem(sn) || 'SEM SUPERVISOR'; if (!porSup.has(k)) porSup.set(k, { sn, L: [] }); porSup.get(k).L.push(e); }
  const out = [];
  const EXP = await import('./experimento.js');
  for (const { sn, L: L0 } of porSup.values()) {
    const c = E.contatoDe(sn);
    // 01/12/2026 (camada 2): justifica_tudo/just_zero so registro; supervisor do grupo CONTROLE nao recebe (fica gravado para comparar); teto de 3 alertas/dia
    const L = L0.filter((e) => !EXP.SO_REGISTRO.has(e.tipo));
    if (!L.length) { await db.prepare('INSERT INTO monitoria_envios (regra_id, data, celular, destino_real, papel, filial, rca, modo, texto_preview, bonequinho, status, enviado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind('EVENTO', hoje, c ? c.celular : '', c ? c.nome : sn, 'supervisor', fil, '', 'EVENTO', '', L0.map((e) => e.tipo).join(','), 'SO_REGISTRO', new Date().toISOString()).run().catch(() => {}); continue; }
    const braco = await EXP.bracoDe(db, fil, sn);
    let status = !c ? 'SEM_CONTATO' : braco === 'C' ? 'CONTROLE' : lib ? 'ENVIANDO' : 'SOMBRA';
    // reserva de cota: teto de 28 pessoas novas para alertas de supervisores (reserva 12 vagas no teto de 40 para o resumo de gerentes 18h30)
    if (c && lib && status === 'ENVIANDO') {
      let usados = 0, jaHoje = 0;
      try { const q = await db.prepare('SELECT COUNT(DISTINCT celular) n, SUM(CASE WHEN celular = ? THEN 1 ELSE 0 END) ja FROM wa_cota WHERE dia = ?').bind(String(c.celular), hoje).first(); usados = Number(q && q.n) || 0; jaHoje = Number(q && q.ja) || 0; } catch (e) {}
      const TETO_SUP = 28, folga = TETO_SUP - usados;
      if (!jaHoje && folga <= 0) status = 'ADIADO_RODIZIO';
      else if (folga < 10) { const ontem = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10); if ((await EXP.enviadosHoje(db, ontem, c.celular)) > 0) status = 'ADIADO_RODIZIO'; }
    }
    if (c && lib && status === 'ENVIANDO') {
      const n = await db.prepare("SELECT COUNT(*) n FROM monitoria_envios WHERE regra_id = 'EVENTO' AND data = ? AND celular = ? AND status = 'ENVIADO'").bind(hoje, c.celular).first().catch(() => ({ n: 0 }));
      if (Number(n && n.n) >= MAX_MSG_DIA) status = 'TETO_DIA';
      else {
        const t = texto(sn, L);
        status = await enviar(env, db, c.celular, c.nome, t, 'monitoria_evento');
        await db.prepare('INSERT INTO monitoria_envios (regra_id, data, celular, destino_real, papel, filial, rca, modo, texto_preview, bonequinho, status, enviado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .bind('EVENTO', hoje, c.celular, c.nome, 'supervisor', fil, '', 'EVENTO', t.slice(0, 1800), L.map((e) => e.tipo).join(','), status, new Date().toISOString()).run().catch(() => {});
      }
    }
    if (opts.sombra) { out.push({ sup: sn, contato: c ? c.nome : null, eventos: L.length, texto: texto(sn, L) }); continue; }   // conferencia: nao grava nada
    for (const e of L) await db.prepare('INSERT OR IGNORE INTO monitoria_eventos (chave, dia, filial, tipo, nivel, rca, vendedor, sup_nome, sup_celular, sup_grupo, detalhe, status, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(e.chave, hoje, fil, e.tipo, e.nivel, e.rca, e.vendedor || '', sn, c ? c.celular : null, c ? (c.grupo || null) : null, e.detalhe + (e.cliente ? `|cli:${e.cliente}` : ''), status, new Date().toISOString()).run().catch(() => {});
    out.push({ sup: sn, eventos: L.length, status });
  }
  return { filial: fil, hora_local: hl, eventos: ev.length, novos: novos.length, envios: out };
}

// ===== RESUMO DO DIA (18h30 BRT): gerente = o que foi notificado aos supervisores dele; Vitorio = geral =====
async function gravarTratativas(db, hoje) {
  for (const c of ['tratativa TEXT', 'tratativa_em TEXT']) await db.prepare('ALTER TABLE monitoria_eventos ADD COLUMN ' + c).run().catch(() => {});
  const S = await todos(db, "SELECT sup_celular c, MIN(criado_em) ini FROM monitoria_eventos WHERE dia = ? AND sup_celular <> '' AND status = 'ENVIADO' AND tratativa IS NULL GROUP BY 1", hoje);
  for (const x of S) {
    const fim8 = String(x.c).replace(/\D/g, '').slice(-8), ini = String(x.ini || hoje).replace('T', ' ').slice(0, 19);
    const M = await todos(db, "SELECT quando, texto FROM bot_msgs WHERE direcao = 'in' AND substr(celular, -8) = ? AND quando >= ? ORDER BY quando LIMIT 5", fim8, ini);
    if (!M.length) continue;
    const t = M.map((m) => String(m.texto || '').trim()).filter(Boolean).join(' | ').slice(0, 400);
    await db.prepare("UPDATE monitoria_eventos SET tratativa = ?, tratativa_em = ? WHERE dia = ? AND sup_celular = ? AND tratativa IS NULL").bind(t, M[0].quando, hoje, x.c).run().catch(() => {});
  }
}
async function marcarResolvidos(db, hoje) {
  await gravarTratativas(db, hoje).catch(() => {});
  const L = await todos(db, "SELECT chave, filial, tipo, rca, detalhe FROM monitoria_eventos WHERE dia = ? AND resolvido_em IS NULL AND tipo IN ('sem_checkin','just_zero')", hoje);
  for (const e of L) {
    let ok = false;
    if (e.tipo === 'sem_checkin') { const r = await db.prepare('SELECT visitas_rota, ped_total FROM clube_venda_dia WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) = ?').bind(hoje, e.filial, Number(e.rca)).first().catch(() => null); ok = !!(r && (Number(r.visitas_rota) > 0 || Number(r.ped_total) > 0)); }
    else { const cli = (String(e.detalhe).match(/\|cli:(\S+)$/) || [])[1]; if (cli) { const r = await db.prepare('SELECT 1 FROM clube_pedido WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) = ? AND cliente = ?').bind(hoje, e.filial, Number(e.rca), cli).first().catch(() => null); ok = !!r; } }
    if (ok) await db.prepare("UPDATE monitoria_eventos SET resolvido_em = datetime('now') WHERE chave = ?").bind(e.chave).run().catch(() => {});
  }
}
function blocoResumo(E, titulo1) {
  const fs = [...new Set(E.map((e) => e.filial))].sort(), L = [titulo1, ''];
  const cont = (A, t) => A.filter((e) => e.tipo === t).length, res = (A, t) => A.filter((e) => e.tipo === t && e.resolvido_em).length;
  L.push(`📍 Sem check-in: *${N(cont(E, 'sem_checkin'))}* (rodaram depois do aviso: ${N(res(E, 'sem_checkin'))}) · ⏱️ Visita de 0 min: *${N(cont(E, 'just_zero'))}* (viraram pedido: ${N(res(E, 'just_zero'))}) · ↩️ Não pediu: *${N(cont(E, 'devolucao'))}*`, '');
  for (const f of fs) {
    const F = E.filter((e) => e.filial === f), sups = [...new Set(F.map((e) => e.sup_nome || 'Sem supervisor'))];
    if (fs.length > 1) L.push(`*${f}*`);
    for (const s of sups) { const S = F.filter((e) => (e.sup_nome || 'Sem supervisor') === s); // tratativa fica so no painel (Vitorio 29/11: primeiro tratamos com os supervisores)
      L.push(`• ${nomeCurto(s)}: ${N(S.length)} aviso(s)${S.some((e) => !e.sup_celular) ? ' (sem WhatsApp no JOTA, não recebeu)' : ''} · resolvidos ${N(S.filter((e) => e.resolvido_em).length)}`); }
    const graves = F.filter((e) => e.tipo === 'sem_checkin' && e.nivel >= 3);
    if (graves.length) L.push(`  🔴 3+ dias sem rodar: ${graves.map((e) => `${e.rca} - ${nomeCurto(e.vendedor)} (${e.nivel}d)`).join(', ')}`);
    const cvs = F.filter((e) => e.tipo === 'justifica_tudo').sort((a, b) => (Number(String(a.detalhe).match(/(\d+)%/)?.[1]) || 0) - (Number(String(b.detalhe).match(/(\d+)%/)?.[1]) || 0));
    if (cvs.length) L.push(`  🎯 Abaixo de 70% de conversão: *${N(cvs.length)}* · piores: ${cvs.slice(0, 3).map((e) => `${e.rca} - ${nomeCurto(e.vendedor)} (${String(e.detalhe).match(/(\d+)%/)?.[1] || '?'}%)`).join(', ')}`);
    const dv = F.filter((e) => e.tipo === 'devolucao'); if (dv.length) L.push(`  ↩️ ${dv.map((e) => `${e.rca} - ${nomeCurto(e.vendedor)}: ${String(e.detalhe).split('|')[0]}`).join(' · ')}`);
    L.push('');
  }
  L.push('_Fonte: Clube da Venda e CEVEN admin. Resolvido = o vendedor visitou ou fez pedido depois do aviso._');
  return L.join(NL);
}
export async function resumoDoDia(env, opts = {}) {
  const db = env.DB, hoje = (opts.sombra && opts.dia) || hojeSP();
  if (!opts.forcar && !diaUtil(hoje)) return { silencio: 'fim de semana ou feriado' };
  await marcarResolvidos(db, hoje);
  const E = await todos(db, 'SELECT * FROM monitoria_eventos WHERE dia = ?', hoje);
  if (!E.length) return { silencio: 'nenhum evento hoje' };
  const lib = !opts.sombra && await liberado(db), out = [];
  const manda = async (cel, nome, t, papel, optsEnvio = {}) => {
    const ja = await db.prepare("SELECT 1 FROM monitoria_envios WHERE regra_id = 'RESUMO_EVENTOS' AND data = ? AND celular = ?").bind(hoje, cel).first().catch(() => null);
    if (ja && !opts.forcar) return out.push({ nome, status: 'JA_FEITO' });
    const st = lib ? await enviar(env, db, cel, nome, t, 'monitoria_resumo', optsEnvio) : 'SOMBRA';
    await db.prepare('INSERT INTO monitoria_envios (regra_id, data, celular, destino_real, papel, filial, rca, modo, texto_preview, bonequinho, status, enviado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind('RESUMO_EVENTOS', hoje, cel, nome, papel, '', '', 'RESUMO', t.slice(0, 1800), '', st, new Date().toISOString()).run().catch(() => {});
    out.push({ nome, papel, status: st, texto: opts.ver ? t : undefined });
  };
  const G = await todos(db, "SELECT celular, nome, filial, grupo FROM bot_contatos WHERE papel = 'gerente' AND ativo = 1");
  for (const g of G) {
    const M = E.filter((e) => e.filial === g.filial && (!g.grupo || String(e.sup_grupo || '') === String(g.grupo)));
    if (!M.length) continue;
    await manda(g.celular, g.nome, blocoResumo(M, `🌙 *MONITOR.IA — resumo do dia ${hoje.slice(8)}/${hoje.slice(5, 7)} · ${g.filial}${g.grupo ? ' (' + titulo(String(g.grupo).toLowerCase()) + ')' : ''}*${NL}O que foi avisado aos seus supervisores hoje:`), 'gerente');
  }
  let adm = ADMIN_PADRAO; try { const v = await flag(db, 'jota_admins'); if (v) adm = JSON.parse(v).map(String); } catch (e) {}
  for (const cel of adm) await manda(cel, 'Vitorio', blocoResumo(E, `🌙 *MONITOR.IA — resumo geral ${hoje.slice(8)}/${hoje.slice(5, 7)}*${NL}${N(E.length)} aviso(s) aos supervisores nas 11 filiais:`), 'diretoria', { alertaOperacional: true });
  return { dia: hoje, eventos: E.length, resumos: out };
}
export { horaBRT };
