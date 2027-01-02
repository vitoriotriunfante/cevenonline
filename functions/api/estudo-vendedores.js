// =========================================================================
// FICHA: functions/api/estudo-vendedores.js   (Vitorio, 09/12/2026: "ao clicar em um vendedor vou querer ver o diagnostico completo...
//   vou colocando flag nos que sao prioridade... enviando planos de acao via JOTA para os supervisores e gerentes... e depois mapeamos se ele subiu no CEVEN")
// Aba "Vendedores" do Estudo (Central JOTA). Le so o D1 (analise_vendedor_mes, analise_cliente_visita, cv_justificativa, monitoria_envios).
// GET  ?lista=1&mes=YYYY-MM[&filial=&sup=]   -> ranking do mes (4 metas, flags, plano aberto)
// GET  ?ficha=FIL-RCA                         -> diagnostico completo: meses, visitas 60d, check-in, justificativas seguidas, +30d sem compra, JOTA/+MIX, planos
// POST {acao:'flag', filial, rca, prioridade(0/1), motivo}        -> marca/desmarca prioridade (treino humano)
// POST {acao:'plano', filial, rca, texto, prazo, enviar(bool)}     -> registra plano de acao obrigatorio; enviar=1 manda pelo JOTA ao supervisor e gerente
// POST {acao:'plano_status', n, status, resultado}                 -> fecha/atualiza plano
// Medicao: cada plano guarda pct_fat/pct_pos/pct_rec do mes em que nasceu; a ficha mostra o antes x depois (mes seguinte, mesma pessoa).
// Acesso: senha da Central (X-Equipe-Senha) ou chave admin.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { cotaEnvio } from '../_lib/jota/base.js';
import R from '../../public/regras.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const DDL = [
  'CREATE TABLE IF NOT EXISTS estudo_flags (filial TEXT, rca TEXT, prioridade INTEGER, motivo TEXT, autor TEXT, em TEXT, PRIMARY KEY (filial, rca))',
  'CREATE TABLE IF NOT EXISTS estudo_planos (n INTEGER PRIMARY KEY AUTOINCREMENT, filial TEXT, rca TEXT, vendedor TEXT, texto TEXT, prazo TEXT, autor TEXT, criado_em TEXT, mes_base TEXT, pct_fat_base REAL, pct_pos_base REAL, pct_rec_base REAL, enviado_para TEXT, status TEXT DEFAULT \'aberto\', resultado TEXT, fechado_em TEXT, escalado_em TEXT)',
];
const schemaPronto = new WeakSet();
async function garantirSchema(db) {
  if (!db || schemaPronto.has(db)) return;
  for (const d of DDL) await db.prepare(d).run();
  await db.prepare('ALTER TABLE estudo_planos ADD COLUMN escalado_em TEXT').run().catch(() => {});
  schemaPronto.add(db);
}
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const limpaNome = (s) => norm(String(s || '').replace(/\((VENDA|VENDAS)\)\s*$/i, ''));
const mesmoNome = (a, b) => { const A = norm(a).split(' '), B = norm(b).split(' '); if (!A[0] || !B[0]) return false; return norm(a) === norm(b) || (A[0] === B[0] && A.length > 1 && B.length > 1 && A[1] === B[1]); };
const all = async (db, q, ...b) => ((await db.prepare(q).bind(...b).all()).results || []);
const rcaVars = (r) => [...new Set([String(Number(r)), String(Number(r)).padStart(3, '0'), String(Number(r)).padStart(4, '0')])];
const hmMin = (h) => { const m = /^(\d{2}):(\d{2})/.exec(String(h || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

async function carregaFiltrosEquipe(db) {
  const [eqRow, arv, bots, pjs] = await Promise.all([
    db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first().catch(() => null),
    all(db, "SELECT DISTINCT filial, sup_nome FROM arvore_supervisores WHERE sup_nome IS NOT NULL AND sup_nome <> ''").catch(() => []),
    all(db, "SELECT filial, nome, rca, papel FROM bot_contatos WHERE ativo = 1 AND papel IN ('supervisor', 'gerente')").catch(() => []),
    all(db, 'SELECT filial, rca FROM vendedor_pj WHERE ativo = 1').catch(() => []),
  ]);
  const cfgMap = new Map();
  try {
    const c = JSON.parse((eqRow && eqRow.conteudo_json) || '{}');
    for (const [k, L] of Object.entries(c.filiais || {})) {
      const f = String(k).split('_')[0].toUpperCase().slice(0, 3);
      for (const v of L || []) if (v && v.rca != null) cfgMap.set(`${f}|${Number(v.rca)}`, v);
    }
  } catch (e) {}
  const supNames = new Set();
  const supRcas = new Set();
  for (const a of arv) {
    const f = String(a.filial || '').replace(/\d+$/, '').toUpperCase().slice(0, 3);
    const n = limpaNome(a.sup_nome);
    if (f && n && !/^(GERENTE\b|VENDA EMPRESA|VAGO\b)/.test(n)) supNames.add(`${f}|${n}`);
  }
  for (const b of bots) {
    const f = String(b.filial || '').toUpperCase().slice(0, 3);
    const n = limpaNome(b.nome);
    if (f && n) supNames.add(`${f}|${n}`);
    if (f && b.rca != null && /^\d+$/.test(String(b.rca).trim())) supRcas.add(`${f}|${Number(b.rca)}`);
  }
  const pjSet = new Set();
  for (const p of pjs) {
    const f = String(p.filial || '').toUpperCase().slice(0, 3);
    if (f && p.rca != null) pjSet.add(`${f}|${Number(p.rca)}`);
  }
  return { cfgMap, supNames, supRcas, pjSet };
}

// ---------- SCORE do vendedor (10/12/2026, Vitorio: "temos um score card... combina comportamento e resultados?") ----------
// 0-100. RESULTADO 60 + COMPORTAMENTO 40. Item sem dado sai da conta e o resto e reescalado (nunca preenche com valor inventado).
// Faturamento usa a TENDENCIA do GEROT no mes aberto (captacao / ideal de hoje), nao o faturado parcial.
const SCORE_REGRA = [
  ['Resultado', 'Faturamento (tendência GEROT no mês aberto; % da meta no mês fechado)', 25],
  ['Resultado', 'Positivação (% da meta; com carteira no mês aberto)', 15],
  ['Resultado', 'Recorrência (% da meta da pasta GEROT)', 10],
  ['Resultado', 'Mix SKU/cliente vs mediana da filial', 10],
  ['Comportamento', 'Eficácia (visita que vira pedido; alvo 50%)', 15],
  ['Comportamento', 'Carteira visitada (%)', 10],
  ['Comportamento', 'Justificativa COM check-in (estar no cliente)', 10],
  ['Comportamento', 'Uso de JOTA/+MIX (dias no mês; alvo 10)', 5],
];
const lim = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
function medianaPor(L, k) { const M = {}; for (const v of L) if (v[k] != null) (M[v.filial] = M[v.filial] || []).push(Number(v[k])); const o = {}; for (const [f, a] of Object.entries(M)) { a.sort((x, y) => x - y); o[f] = a[Math.floor(a.length / 2)]; } return o; }
function scoreVend(v, mixMed) {
  const fat = v.mes_fechado ? v.pct_fat : (v.tend_fat != null ? Number(v.tend_fat) : (v.pct_fat_cap != null ? Number(v.pct_fat_cap) : v.pct_fat));
  const metaPos = Number(v.meta_pos_g || v.meta_pos || 0);
  const posUsado = (!v.mes_fechado && v.pos_cart != null && metaPos > 0) ? (Number(v.pos_cart) / metaPos) : v.pct_pos;
  const usaRota = Boolean((v.eh_varejo ?? R.ehVarejo(v.canal)) && !v.eh_pj);
  const it = [
    fat != null ? lim(fat, 0, 1.1) / 1.1 : null,
    posUsado != null ? lim(posUsado) : null,
    v.pct_rec != null ? lim(v.pct_rec) : null,
    v.mix_sku_cli != null && mixMed ? lim(v.mix_sku_cli / mixMed, 0, 1.2) / 1.2 : null,
    usaRota && v.eficacia_pct != null ? lim(v.eficacia_pct / 0.5) : null,
    usaRota && v.carteira_visitada_pct != null ? lim(v.carteira_visitada_pct) : null,
    usaRota && v.jsc_pct != null ? lim(1 - v.jsc_pct) : null,
    v.jota_dias != null || v.mix_app_dias != null ? lim(((v.jota_dias || 0) + (v.mix_app_dias || 0)) / 10) : null,
  ];
  let s = 0, w = 0, sr = 0, wr = 0, sc = 0, wc = 0;
  it.forEach((x, i) => { if (x == null) return; const p = SCORE_REGRA[i][2]; s += x * p; w += p; if (i < 4) { sr += x * p; wr += p; } else { sc += x * p; wc += p; } });
  return { score: w ? Math.round(100 * s / w) : null, score_res: wr ? Math.round(100 * sr / wr) : null, score_comp: wc ? Math.round(100 * sc / wc) : null, score_itens: it.map((x) => x == null ? null : Math.round(100 * x)), fat_usado: fat, pos_usado: posUsado };
}

// % de visitas que compraram por hora do check-in (60 d): por filial, Brasil e o melhor vendedor do Brasil (150+ visitas). 1x por dia.
async function comparaHora(db) {
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  try { const c = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'cache_estudo_hora'").first(); if (c && c.valor) { const o = JSON.parse(c.valor); if (o.dia === hoje) return o; } } catch (e) {}
  const R0 = await all(db, `SELECT filial, CAST(rca AS INTEGER) rca, CAST(substr(hora_checkin, 12, 2) AS INTEGER) h, COUNT(*) n, SUM(COALESCE(comprou_dia,0)) c
    FROM analise_cliente_visita WHERE dia >= date('now', '-3 hours', '-60 days') AND checkin = 1 AND hora_checkin IS NOT NULL GROUP BY 1, 2, 3`).catch(() => []);
  const o = { dia: hoje, filial: {}, brasil: {}, melhor: null }, V = new Map();
  for (const r of R0) { const f = o.filial[r.filial] = o.filial[r.filial] || {}; f[r.h] = [(f[r.h] || [0, 0])[0] + r.n, (f[r.h] || [0, 0])[1] + r.c]; o.brasil[r.h] = [(o.brasil[r.h] || [0, 0])[0] + r.n, (o.brasil[r.h] || [0, 0])[1] + r.c];
    const k = r.filial + '|' + r.rca, v = V.get(k) || { n: 0, c: 0, h: {} }; v.n += r.n; v.c += r.c; v.h[r.h] = [r.n, r.c]; V.set(k, v); }
  let best = null; for (const [k, v] of V) if (v.n >= 150 && (!best || v.c / v.n > best.c / best.n)) best = { k, ...v };
  if (best) { const [f, r] = best.k.split('|'); const nm = await db.prepare('SELECT vendedor FROM analise_vendedor_mes WHERE filial = ? AND CAST(rca AS INTEGER) = ? ORDER BY mes DESC LIMIT 1').bind(f, Number(r)).first().catch(() => null); o.melhor = { quem: `${f} ${r} - ${(nm && nm.vendedor) || ''}`, n: best.n, conv: best.c / best.n, h: best.h }; }
  await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('cache_estudo_hora', ?)").bind(JSON.stringify(o)).run().catch(() => {});
  return o;
}

async function autoriza(request, env) {
  if (await chaveAdminOk(env, request)) return true;
  const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js');
  return !(await exigeSenhaEquipe(request, env, H));
}

// supervisor (nome) e grupo do vendedor pela Gestao de Equipe
async function gestao(db, F, rca) {
  try {
    const c = JSON.parse(((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()) || {}).conteudo_json || '{}');
    for (const [k, L] of Object.entries(c.filiais || {})) if (k.split('_')[0].toUpperCase() === F) for (const v of L || []) if (v && String(Number(v.rca)) === String(Number(rca))) return v;
  } catch (e) {}
  return null;
}

async function enviaPlano(env, db, F, rca, vend, texto, prazo) {
  const g = await gestao(db, F, rca);
  const C = await all(db, "SELECT celular, nome, papel, grupo FROM bot_contatos WHERE ativo = 1 AND COALESCE(situacao, 'ativo') = 'ativo' AND papel IN ('supervisor', 'gerente') AND upper(substr(filial, 1, 3)) = ?", F);
  const sup = g && g.supervisor ? C.find((x) => x.papel === 'supervisor' && mesmoNome(x.nome, g.supervisor)) : null;
  const gers = C.filter((x) => x.papel === 'gerente' && (!g || !g.grupo || !x.grupo || norm(x.grupo) === norm(g.grupo)));
  const msg = `📋 *PLANO DE AÇÃO OBRIGATÓRIO* — ${rca} - ${vend} (${F})\n\n${texto}\n\nPrazo: ${prazo || 'fim do mês'}\nA Diretoria vai medir no CEVEN se ele subiu. Responda aqui o que foi feito.`;
  const hoje = R.hojeSP(), out = [];
  for (const c of [sup, ...gers].filter(Boolean)) {
    let status = 'ERRO';
    try {
      const cota = await cotaEnvio(env, c.celular, { manual: true });
      if (!cota.ok) status = 'BLOQUEADO_COTA';
      else { const rt = await R.enviarTexto(R.evoCfg(env), c.celular, msg); status = rt && rt.ok ? 'ENVIADO' : 'ERRO'; }
      if (status === 'ENVIADO') await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'plano_acao')").bind(c.celular, c.nome, msg.slice(0, 2500)).run().catch(() => {});
    } catch (e) { status = 'ERRO'; }
    await db.prepare('INSERT INTO monitoria_envios (regra_id, data, celular, destino_real, papel, filial, rca, modo, texto_preview, status, enviado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind('PLANO:' + c.papel, hoje, c.celular, c.nome, c.papel, F, String(rca), 'PLANO', msg.slice(0, 1800), status, new Date().toISOString()).run().catch(() => {});
    out.push(`${c.papel} ${c.nome}: ${status}`);
  }
  if (!sup) out.push('supervisor: SEM_CONTATO');
  if (!gers.length) out.push('gerente: SEM_CONTATO');
  return out.join(' | ');
}

export async function escalarPlanosVencidos(env, hoje = R.hojeSP()) {
  const db = env && env.DB; if (!db) return { total: 0, escalados: 0, detalhes: [] };
  await garantirSchema(db);
  const venc = await all(db, "SELECT * FROM estudo_planos WHERE status IN ('aberto', 'vencido') AND prazo IS NOT NULL AND prazo <> '' AND prazo < ? AND (escalado_em IS NULL OR escalado_em = '') ORDER BY prazo ASC, n ASC", hoje).catch(() => []);
  let escalados = 0; const detalhes = [];
  for (const p of venc) {
    await db.prepare("UPDATE estudo_planos SET status = 'vencido' WHERE n = ? AND status = 'aberto'").bind(p.n).run().catch(() => {});
    const jaTentouHoje = await db.prepare("SELECT 1 x FROM monitoria_envios WHERE regra_id = 'PLANO:escalacao_gerente' AND data = ? AND filial = ? AND rca = ? LIMIT 1").bind(hoje, p.filial, String(p.rca)).first().catch(() => null);
    if (jaTentouHoje) { detalhes.push({ n: p.n, filial: p.filial, rca: p.rca, status: 'JA_TENTOU_HOJE' }); continue; }
    const g = await gestao(db, p.filial, p.rca);
    const C = await all(db, "SELECT celular, nome, papel, grupo FROM bot_contatos WHERE ativo = 1 AND COALESCE(situacao, 'ativo') = 'ativo' AND papel = 'gerente' AND upper(substr(filial, 1, 3)) = ?", p.filial).catch(() => []);
    const gers = C.filter((x) => !g || !g.grupo || !x.grupo || norm(x.grupo) === norm(g.grupo));
    if (!gers.length) { detalhes.push({ n: p.n, filial: p.filial, rca: p.rca, status: 'SEM_CONTATO_GERENTE' }); continue; }
    const msg = `⚠️ *PLANO DE AÇÃO VENCIDO — ESCALADO PARA GERÊNCIA*\n• Vendedor: *${p.rca} - ${p.vendedor || ''} (${p.filial})*\n• Prazo vencido: ${String(p.prazo).split('-').reverse().join('/')}\n• Plano combinado: ${p.texto}\n• Situação: sem fechamento registrado até o prazo.\n👉 Alinhe com o supervisor e registre o retorno na Central JOTA.`;
    let enviou = false; const stList = [];
    for (const c of gers) {
      let status = 'ERRO';
      try {
        const cota = await cotaEnvio(env, c.celular, { manual: true });
        if (!cota.ok) status = 'BLOQUEADO_COTA';
        else { const rt = await R.enviarTexto(R.evoCfg(env), c.celular, msg); status = rt && rt.ok ? 'ENVIADO' : 'ERRO'; }
        if (status === 'ENVIADO') {
          enviou = true;
          await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'plano_acao_escalado')").bind(c.celular, c.nome, msg.slice(0, 2500)).run().catch(() => {});
        }
      } catch (e) { status = 'ERRO'; }
      await db.prepare('INSERT INTO monitoria_envios (regra_id, data, celular, destino_real, papel, filial, rca, modo, texto_preview, status, enviado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .bind('PLANO:escalacao_gerente', hoje, c.celular, c.nome, 'gerente', p.filial, String(p.rca), 'PLANO', msg.slice(0, 1800), status, new Date().toISOString()).run().catch(() => {});
      stList.push(`${c.nome}: ${status}`);
    }
    if (enviou) {
      escalados++;
      await db.prepare('UPDATE estudo_planos SET escalado_em = ? WHERE n = ?').bind(new Date().toISOString(), p.n).run().catch(() => {});
    }
    detalhes.push({ n: p.n, filial: p.filial, rca: p.rca, status: stList.join(' | ') });
  }
  return { total: venc.length, escalados, detalhes };
}

export async function onRequest({ request, env }) {
  if (!(await autoriza(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const db = env.DB;
  try {
    await garantirSchema(db);
    const u = new URL(request.url);
    if (u.searchParams.get('escalar')) return j(await escalarPlanosVencidos(env));
  if (request.method === 'POST') {
    let b = {}; try { b = await request.json(); } catch (e) {}
    const F = String(b.filial || '').toUpperCase().slice(0, 3), rca = String(Number(b.rca || 0));
    if (b.acao === 'flag') {
      if (!F || rca === '0') return j({ erro: 'filial e rca' }, 400);
      await db.prepare('INSERT OR REPLACE INTO estudo_flags VALUES (?,?,?,?,?,?)').bind(F, rca, b.prioridade ? 1 : 0, String(b.motivo || '').slice(0, 500), String(b.autor || 'Diretoria').slice(0, 80), new Date().toISOString()).run();
      return j({ ok: true });
    }
    if (b.acao === 'plano') {
      const texto = String(b.texto || '').trim().slice(0, 2000);
      if (!F || rca === '0' || !texto) return j({ erro: 'filial, rca e texto' }, 400);
      const base = await db.prepare('SELECT mes, vendedor, pct_fat, pct_pos, pct_rec FROM analise_vendedor_mes WHERE filial = ? AND CAST(rca AS INTEGER) = ? ORDER BY mes DESC LIMIT 1').bind(F, Number(rca)).first() || {};
      const vend = base.vendedor || b.vendedor || '';
      const para = b.enviar ? await enviaPlano(env, db, F, rca, vend, texto, b.prazo) : 'nao enviado';
      await db.prepare('INSERT INTO estudo_planos (filial, rca, vendedor, texto, prazo, autor, criado_em, mes_base, pct_fat_base, pct_pos_base, pct_rec_base, enviado_para) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(F, rca, vend, texto, String(b.prazo || '').slice(0, 10), String(b.autor || 'Diretoria').slice(0, 80), new Date().toISOString(), base.mes || null, base.pct_fat ?? null, base.pct_pos ?? null, base.pct_rec ?? null, para).run();
      return j({ ok: true, enviado_para: para });
    }
    if (b.acao === 'plano_status') {
      await db.prepare('UPDATE estudo_planos SET status = ?, resultado = ?, fechado_em = ? WHERE n = ?').bind(String(b.status || 'fechado'), String(b.resultado || '').slice(0, 1000), new Date().toISOString(), Number(b.n)).run();
      return j({ ok: true });
    }
    return j({ erro: 'acao desconhecida' }, 400);
  }

  // 10/12/2026: monitor de todos os planos de acao (botao na tela)
  if (u.searchParams.get('planos')) {
    const P = await all(db, 'SELECT * FROM estudo_planos ORDER BY n DESC LIMIT 300');
    for (const p of P) { const dep = await db.prepare('SELECT mes, pct_fat, pct_pos, pct_rec FROM analise_vendedor_mes WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND mes > ? ORDER BY mes DESC LIMIT 1').bind(p.filial, Number(p.rca), p.mes_base || '9999').first().catch(() => null); p.depois = dep; }
    return j({ planos: P });
  }

  if (u.searchParams.get('lista')) {
    const meses = (await all(db, 'SELECT DISTINCT mes FROM analise_vendedor_mes ORDER BY mes DESC')).map((r) => r.mes);
    const mes = u.searchParams.get('mes') || meses[0];
    const F = (u.searchParams.get('filial') || '').toUpperCase(), S = u.searchParams.get('sup') || '';
    let q = `SELECT a.filial, a.rca, a.vendedor, a.canal, a.sup_cod, a.fat_liq, a.meta_fat, a.pct_fat, a.pos, a.meta_pos, a.pct_pos, a.pct_rec, a.mix_sku_cli, a.ticket,
      a.eficacia_pct, a.min_visita, a.justif_n, a.mix_app_dias, a.jota_dias, a.ativo, a.mes_fechado,
      COALESCE(f.prioridade, 0) prioridade, f.motivo,
      a.carteira_visitada_pct,
      COALESCE(json_extract(g.dados, '$."% Tendência Meta"'), json_extract(g.dados, '$."Tendência Meta"')) tend_fat,
      COALESCE(g.captacao, json_extract(g.dados, '$."Faturado + Carteira (R$)"'), (COALESCE(g.fat_liq, 0) + COALESCE(g.carteira, 0))) captacao,
      COALESCE(json_extract(g.dados, '$."% Meta (Fat + Cart)"'), CASE WHEN COALESCE(g.meta, a.meta_fat) > 0 THEN COALESCE(g.captacao, COALESCE(g.fat_liq, 0) + COALESCE(g.carteira, 0)) / COALESCE(g.meta, a.meta_fat) END) pct_fat_cap,
      COALESCE(json_extract(g.dados, '$."Positivação + Carteira"'), json_extract(g.dados, '$."Positivação + Captação"')) pos_cart,
      COALESCE(g.meta_pos, a.meta_pos) meta_pos_g,
      json_extract(g.dados, '$."Meta clientes"') carteira_total,
      (SELECT COUNT(*) FROM estudo_planos p WHERE p.filial = a.filial AND CAST(p.rca AS INTEGER) = CAST(a.rca AS INTEGER) AND p.status = 'aberto') planos
      FROM analise_vendedor_mes a LEFT JOIN estudo_flags f ON f.filial = a.filial AND CAST(f.rca AS INTEGER) = CAST(a.rca AS INTEGER)
      LEFT JOIN gerot_vendedor_mes g ON g.mes = a.mes AND g.filial = a.filial AND g.rca_int = CAST(a.rca AS INTEGER)
      WHERE a.mes = ? AND a.ativo = 1`;
    const bind = [mes];
    if (F) { q += ' AND a.filial = ?'; bind.push(F); }
    if (S) { q += ' AND a.sup_cod = ?'; bind.push(S); }
    q += ' ORDER BY a.pct_fat';
    const [L0, eq] = await Promise.all([all(db, q, ...bind), carregaFiltrosEquipe(db)]);
    const isSupOrOculto = (v) => {
      const fil = String(v.filial || '').toUpperCase().slice(0, 3);
      const rNum = Number(v.rca);
      const k = `${fil}|${rNum}`;
      const cfg = eq.cfgMap.get(k);
      if (cfg && (cfg.mostra === false || /^(SUP|GER)$/i.test(String(cfg.canal || '').trim()) || /^INTERNO$/i.test(String(cfg.vinculo || '').trim()))) return true;
      const nomeRaw = String(v.vendedor || '').trim();
      if (/^(VAGO\b|GERENTE\b|SUPERVISOR\b|VENDA EMPRESA)|\((VENDA|VENDAS)\)\s*$/i.test(nomeRaw)) return true;
      const nomeN = limpaNome(nomeRaw);
      if (nomeN && eq.supNames.has(`${fil}|${nomeN}`)) return true;
      if (cfg && cfg.supervisor && nomeN && limpaNome(cfg.supervisor) === nomeN) return true;
      if (eq.supRcas.has(k)) return true;
      return false;
    };
    const L = L0.filter((v) => !isSupOrOculto(v));
    const excluidos_n = L0.length - L.length;
    for (const v of L) {
      const fil = String(v.filial || '').toUpperCase().slice(0, 3);
      const k = `${fil}|${Number(v.rca)}`;
      const cfg = eq.cfgMap.get(k);
      if (!v.canal && cfg && cfg.canal) v.canal = cfg.canal;
      v.eh_pj = eq.pjSet.has(k) || (cfg && /^REPRESENTANTE$/i.test(String(cfg.vinculo || ''))) || /^PJ\b/i.test(String(v.vendedor || '').trim()) ? 1 : 0;
      v.eh_varejo = R.ehVarejo(v.canal) ? 1 : 0;
    }
    // justificativa sem check-in (30 d) vem do cache diario da aba Justificativas (nao recalcula sincronamente para evitar timeout)
    const JS = new Map(); try {
      const c = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'cache_estudo_justif_30'").first();
      const o = c && c.valor ? JSON.parse(c.valor) : null;
      for (const r of (o && o.rota) || []) JS.set(r.filial + '|' + r.rca, r);
    } catch (e) {}
    const mixMed = medianaPor(L, 'mix_sku_cli');
    for (const v of L) { const r = JS.get(v.filial + '|' + Number(v.rca)); v.jsc_pct = r && r.ju ? r.jsc / r.ju : null; v.ju_pct = r && r.n ? r.ju / r.n : null; Object.assign(v, scoreVend(v, mixMed[v.filial])); }
    // supervisor com nome (arvore do CEVEN admin)
    const supsOk = new Set(L.map((v) => v.filial + '|' + v.sup_cod));
    const supsRaw = await all(db, `SELECT DISTINCT a.filial, a.sup_cod, (SELECT MAX(s.sup_nome) FROM arvore_supervisores s WHERE s.filial = a.filial AND CAST(s.sup_id AS TEXT) = CAST(a.sup_cod AS TEXT)) sup_nome FROM analise_vendedor_mes a WHERE a.mes = ? AND a.sup_cod IS NOT NULL ORDER BY 1, 2`, mes).catch(() => all(db, 'SELECT DISTINCT filial, sup_cod FROM analise_vendedor_mes WHERE mes = ? AND sup_cod IS NOT NULL ORDER BY 1, 2', mes));
    const sups = supsRaw.filter((s) => supsOk.has(s.filial + '|' + s.sup_cod));
    return j({ mes, meses, vendedores: L, supervisores: sups, excluidos_n, score_regra: SCORE_REGRA });
  }

  // 22/12/2026 (Vitorio: 'quando clico em carteira nao vejo os clientes ao clicar no mes'): clientes da carteira (Cliven/GEROT) do vendedor no mes,
  // com o mes anterior ao lado (comprou / deixou de comprar / voltou). Le pela chave (mes, filial, rca): ~100 linhas por clique.
  const cmParam = u.searchParams.get('carteira_mes');
  if (cmParam) {
    const [F0, r0] = cmParam.split('-'); const F = String(F0 || '').toUpperCase().slice(0, 3), rca = Number(r0), mes = String(u.searchParams.get('mes') || '').slice(0, 7);
    if (!/^[A-Z]{3}$/.test(F) || !rca || !/^\d{4}-\d{2}$/.test(mes)) return j({ erro: 'carteira_mes=FIL-RCA e mes=AAAA-MM' }, 400);
    const rv = rcaVars(rca), inR = rv.map(() => '?').join(',');
    const L = await all(db, `SELECT c.cliente, MAX(c.positivado) pos, SUM(COALESCE(c.fat_mes,0)) fat, SUM(COALESCE(c.m1,0)) m1, SUM(COALESCE(c.media_3m,0)) m3, MAX(c.ult_fat) ult,
        SUM(CASE WHEN c.positivado > 0 THEN 1 ELSE 0 END) ind_pos, COUNT(*) ind, MAX(k.nome) nome, MAX(k.municipio) cidade, MAX(k.status) status
      FROM gerot_cliven_carteira c LEFT JOIN gerot_cliven_clientes k ON k.filial = c.filial AND k.cliente = c.cliente
      WHERE c.mes = ? AND c.filial = ? AND c.rca IN (${inR}) GROUP BY c.cliente`, mes, F, ...rv).catch(() => []);
    return j({ ok: true, filial: F, rca, mes, clientes: L });
  }

  const ddParam = u.searchParams.get('dia_a_dia');
  if (ddParam) {
    const [F0, r0] = ddParam.split('-'); const F = String(F0 || '').toUpperCase().slice(0, 3), rca = Number(r0);
    const mes = u.searchParams.get('mes') || new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
    if (!F || !(rca > 0) || !/^\d{4}-\d{2}$/.test(mes)) return j({ erro: 'parametros invalidos' }, 400);
    const dIni = mes + '-01', dFim = mes + '-31';
    const rv = rcaVars(rca), inR = rv.map(() => '?').join(',');
    const [vd, ci, ju, av, mx] = await Promise.all([
      all(db, `SELECT dia, roteiros, visitas_rota, ped_rota, ped_fora, ped_total, total_pedido, media_sku, eficiencia, eficacia FROM cv_venda_dia WHERE dia >= ? AND dia <= ? AND filial = ? AND rca IN (${inR}) ORDER BY dia DESC`, dIni, dFim, F, ...rv).catch(() => []),
      all(db, `SELECT dia, MIN(CASE WHEN UPPER(tipo) = 'CHECKIN' THEN substr(data_hora, 12, 5) END) h_ini, MAX(substr(data_hora, 12, 5)) h_fim, COUNT(DISTINCT CASE WHEN UPPER(tipo) = 'CHECKIN' THEN cliente END) cli_ci FROM cv_checkin WHERE dia >= ? AND dia <= ? AND filial = ? AND rca IN (${inR}) GROUP BY dia`, dIni, dFim, F, ...rv).catch(() => []),
      all(db, `SELECT dia, COUNT(*) just_n, SUM(CASE WHEN UPPER(COALESCE(motivo, '')) LIKE '%PEDIDO A DIGITAR%' THEN 1 ELSE 0 END) ped_dig_n FROM cv_justificativa WHERE filial = ? AND rca IN (${inR}) AND dia >= ? AND dia <= ? GROUP BY dia`, F, ...rv, dIni, dFim).catch(() => []),
      all(db, `SELECT dia, SUM(CASE WHEN COALESCE(checkin, 0) = 0 AND justificou = 1 THEN 1 ELSE 0 END) sci_just, AVG(CASE WHEN checkin = 1 AND min_visita IS NOT NULL THEN min_visita END) min_med FROM analise_cliente_visita WHERE dia >= ? AND dia <= ? AND filial = ? AND rca IN (${inR}) GROUP BY dia`, dIni, dFim, F, ...rv).catch(() => []),
      all(db, `SELECT dia, SUM(COALESCE(qtd_mix, 0)) cliques_mix FROM ceven_admin_acessos_mix_dia WHERE dia >= ? AND dia <= ? AND filial = ? AND rca IN (${inR}) GROUP BY dia`, dIni, dFim, F, ...rv).catch(() => []),
    ]);
    const map = new Map();
    const getD = (d) => { if (!map.has(d)) map.set(d, { dia: d }); return map.get(d); };
    for (const x of vd) Object.assign(getD(x.dia), x);
    for (const x of ci) Object.assign(getD(x.dia), { h_ini: x.h_ini || null, h_fim: x.h_fim || null, cli_ci: Number(x.cli_ci) || 0 });
    for (const x of ju) Object.assign(getD(x.dia), { just_n: Number(x.just_n) || 0, ped_dig_n: Number(x.ped_dig_n) || 0 });
    for (const x of av) Object.assign(getD(x.dia), { sci_just: Number(x.sci_just) || 0, min_med: x.min_med != null ? Number(x.min_med) : null });
    for (const x of mx) Object.assign(getD(x.dia), { cliques_mix: Number(x.cliques_mix) || 0 });
    const dias = [...map.values()].map((d) => {
      const m0 = hmMin(d.h_ini), m1 = hmMin(d.h_fim);
      d.tempo_rota_min = (m0 != null && m1 != null && m1 >= m0) ? (m1 - m0) : null;
      return d;
    }).sort((a, b) => b.dia.localeCompare(a.dia));
    return j({ filial: F, rca, mes, dias });
  }

  const dtParam = u.searchParams.get('dia_detalhe');
  if (dtParam) {
    const [F0, r0] = dtParam.split('-'); const F = String(F0 || '').toUpperCase().slice(0, 3), rca = Number(r0);
    const dia = u.searchParams.get('dia') || '';
    if (!F || !(rca > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return j({ erro: 'parametros invalidos' }, 400);
    const rv = rcaVars(rca), inR = rv.map(() => '?').join(',');
    const [vendaRow, ciRows, pedRows, justRows, rotRows] = await Promise.all([
      all(db, `SELECT dia, roteiros, visitas_rota, ped_rota, ped_fora, ped_total, total_pedido, media_sku, eficiencia, eficacia FROM cv_venda_dia WHERE dia = ? AND filial = ? AND rca IN (${inR}) LIMIT 1`, dia, F, ...rv).catch(() => []),
      all(db, `SELECT tipo, substr(data_hora, 12, 5) hora, data_hora, cliente, COALESCE(NULLIF(fantasia, ''), razao) nome FROM cv_checkin WHERE dia = ? AND filial = ? AND rca IN (${inR}) ORDER BY data_hora`, dia, F, ...rv).catch(() => []),
      all(db, `SELECT pedido, pedido_winthor, cliente, razao nome, total, substr(COALESCE(NULLIF(data_emissao, ''), data_inicial), 12, 5) hora, origem, tipo_bloqueio, sincronizado, excluido FROM cv_pedido WHERE dia = ? AND filial = ? AND rca IN (${inR}) AND COALESCE(UPPER(excluido), '') NOT IN ('S', 'SIM', '1', 'TRUE') ORDER BY COALESCE(NULLIF(data_emissao, ''), data_inicial)`, dia, F, ...rv).catch(() => []),
      all(db, `SELECT cliente, COALESCE(NULLIF(fantasia, ''), razao) nome, motivo, dias_sem_comprar, substr(data_hora, 12, 5) hora FROM cv_justificativa WHERE dia = ? AND filial = ? AND rca IN (${inR}) ORDER BY data_hora`, dia, F, ...rv).catch(() => []),
      all(db, `SELECT cliente, COALESCE(NULLIF(fantasia, ''), NULLIF(nome, ''), razao) nome, cidade, bairro, recorrencia FROM cv_roteiro WHERE dia = ? AND filial = ? AND rca IN (${inR}) ORDER BY nome`, dia, F, ...rv).catch(() => []),
    ]);
    const visitas = [];
    const abertas = new Map();
    const ciSet = new Set();
    for (const ev of ciRows) {
      const cli = String(ev.cliente || '');
      const t = String(ev.tipo || '').toUpperCase();
      if (t === 'CHECKIN') {
        ciSet.add(cli);
        const vObj = { cliente: cli, nome: ev.nome || '', hora_ci: ev.hora || '', hora_co: null, min_visita: null };
        visitas.push(vObj);
        if (!abertas.has(cli)) abertas.set(cli, []);
        abertas.get(cli).push(vObj);
      } else if (t === 'CHECKOUT') {
        const fila = abertas.get(cli);
        const vObj = fila && fila.length ? fila.shift() : null;
        if (vObj) {
          vObj.hora_co = ev.hora || '';
          const m0 = hmMin(vObj.hora_ci), m1 = hmMin(vObj.hora_co);
          if (m0 != null && m1 != null && m1 >= m0) vObj.min_visita = m1 - m0;
        }
      }
    }
    const pedidos = pedRows.map((p) => ({ ...p, com_checkin: ciSet.has(String(p.cliente || '')) }));
    const justificativas = justRows.map((x) => ({ ...x, com_checkin: ciSet.has(String(x.cliente || '')) }));
    const acaoSet = new Set([...ciSet, ...pedidos.map((p) => String(p.cliente || '')), ...justificativas.map((x) => String(x.cliente || ''))]);
    const sem_acao = rotRows.filter((r) => !acaoSet.has(String(r.cliente || '')));
    const timeline = [
      ...visitas.map((v) => ({ tipo: 'visita', hora: v.hora_ci || '', cliente: v.cliente, nome: v.nome, hora_co: v.hora_co, min_visita: v.min_visita })),
      ...pedidos.map((p) => ({ tipo: 'pedido', hora: p.hora || '', cliente: String(p.cliente || ''), nome: p.nome || '', total: Number(p.total) || 0, pedido: p.pedido_winthor || p.pedido, tipo_bloqueio: p.tipo_bloqueio, origem: p.origem, com_checkin: p.com_checkin })),
      ...justificativas.map((x) => ({ tipo: 'justificativa', hora: x.hora || '', cliente: String(x.cliente || ''), nome: x.nome || '', motivo: x.motivo || '', dias_sem_comprar: x.dias_sem_comprar, com_checkin: x.com_checkin })),
    ].sort((a, b) => String(a.hora || '99:99').localeCompare(String(b.hora || '99:99')));
    return j({ filial: F, rca, dia, resumo: vendaRow[0] || null, visitas, pedidos, justificativas, sem_acao, timeline });
  }

  const fi = u.searchParams.get('ficha');
  if (fi) {
    const [F0, r0] = fi.split('-'); const F = String(F0 || '').toUpperCase(), rca = Number(r0);
    const rvF = rcaVars(rca), inRF = rvF.map(() => '?').join(',');
    const meses = await all(db, 'SELECT * FROM analise_vendedor_mes WHERE filial = ? AND CAST(rca AS INTEGER) = ? ORDER BY mes', F, rca);
    { const ul = meses[meses.length - 1]; if (meses.length > 1 && !Number(ul.fat_liq) && !Number(ul.pos)) meses.pop(); }   // 02/01/2027: mes novo ainda sem venda nao vira 'score 12'; a ficha fica no ultimo mes com dado, igual a lista
    const vis = await db.prepare(`SELECT COUNT(*) rota, SUM(COALESCE(comprou_dia,0)) compr, SUM(checkin) visitou, SUM(justificou) justif, AVG(min_visita) min_med,
      SUM(CASE WHEN min_visita < 5 THEN 1 ELSE 0 END) curtas, MIN(dia) d0, MAX(dia) d1
      FROM analise_cliente_visita WHERE filial = ? AND rca IN (${inRF}) AND dia >= date('now', '-3 hours', '-60 days')`).bind(F, ...rvF).first().catch(() => null);
    const hora = await all(db, `SELECT CAST(substr(hora_checkin, 12, 2) AS INTEGER) h, COUNT(*) n, SUM(COALESCE(comprou_dia,0)) c
      FROM analise_cliente_visita WHERE filial = ? AND rca IN (${inRF}) AND dia >= date('now', '-3 hours', '-60 days') AND hora_checkin IS NOT NULL GROUP BY 1 ORDER BY 1`, F, ...rvF).catch(() => []);
    const motivos = await all(db, `SELECT motivo, COUNT(*) n FROM cv_justificativa WHERE filial = ? AND rca IN (${inRF}) AND dia >= date('now', '-3 hours', '-60 days') GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, F, ...rvF).catch(() => []);
    // clientes da carteira com justificativas seguidas e +30 dias sem compra (ultima visita de cada cliente nos 60 dias)
    const cli = await all(db, `SELECT cliente, MAX(dia) ult_rota, MAX(justif_seguidas_antes + justificou) jseg, MIN(dias_desde_ult) dsc, MAX(ped_90d) ped90, MAX(valor_med_90d) vmed
      FROM analise_cliente_visita WHERE filial = ? AND rca IN (${inRF}) AND dia >= date('now', '-3 hours', '-60 days') GROUP BY 1`, F, ...rvF).catch(() => []);
    const ult = new Map();
    for (const c of await all(db, `SELECT cliente, MAX(dia) d FROM analise_cliente_visita WHERE filial = ? AND rca IN (${inRF}) AND comprou_dia = 1 GROUP BY 1`, F, ...rvF).catch(() => [])) ult.set(String(c.cliente), c.d);
    const hojeISO = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);   // dia de Brasilia
    const diasDe = (d) => d ? Math.round((Date.parse(hojeISO) - Date.parse(d)) / 864e5) : null;
    const C = cli.map((c) => { const u2 = ult.get(String(c.cliente)); return { cliente: c.cliente, ult_rota: c.ult_rota, jseg: c.jseg || 0, dias_sem_compra: u2 ? diasDe(u2) : (c.dsc != null ? c.dsc + diasDe(c.ult_rota) : null), ped90: c.ped90, vmed: c.vmed }; });
    // 10/12/2026 (revisao QA): cliente SEM historico de compra nao e '+30 dias' (seria inventar); vai em lista separada
    const semHist = C.filter((c) => c.dias_sem_compra == null);
    const sem30 = C.filter((c) => c.dias_sem_compra != null && c.dias_sem_compra > 30).sort((a, b) => (b.vmed || 0) - (a.vmed || 0));
    const jseg = C.filter((c) => c.jseg >= 2).sort((a, b) => b.jseg - a.jseg);
    const cerebro = await all(db, "SELECT data, papel, status FROM monitoria_envios WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND data >= date('now', '-3 hours', '-30 days') ORDER BY data DESC LIMIT 30", F, rca).catch(() => []);
    const flag = await db.prepare('SELECT * FROM estudo_flags WHERE filial = ? AND CAST(rca AS INTEGER) = ?').bind(F, rca).first();
    const planos = await all(db, 'SELECT * FROM estudo_planos WHERE filial = ? AND CAST(rca AS INTEGER) = ? ORDER BY n DESC', F, rca);
    // medicao: antes (mes_base) x depois (ultimo mes posterior)
    for (const p of planos) { const dep = meses.filter((m) => p.mes_base && m.mes > p.mes_base).pop(); p.depois = dep ? { mes: dep.mes, pct_fat: dep.pct_fat, pct_pos: dep.pct_pos, pct_rec: dep.pct_rec } : null; }
    const g = await gestao(db, F, rca);
    // ---- 10/12/2026: blocos novos ----
    // funil das visitas (o 83% de justificativa inclui justificativa SEM check-in: nao esteve no cliente)
    const fun = await db.prepare(`SELECT SUM(CASE WHEN checkin = 1 AND COALESCE(comprou_dia,0) = 1 THEN 1 ELSE 0 END) ci_comprou, SUM(CASE WHEN checkin = 1 AND COALESCE(comprou_dia,0) = 0 AND justificou = 1 THEN 1 ELSE 0 END) ci_justif,
      SUM(CASE WHEN checkin = 1 AND COALESCE(comprou_dia,0) = 0 AND COALESCE(justificou,0) = 0 THEN 1 ELSE 0 END) ci_nada, SUM(CASE WHEN COALESCE(checkin,0) = 0 AND justificou = 1 THEN 1 ELSE 0 END) sci_justif,
      SUM(CASE WHEN COALESCE(checkin,0) = 0 AND COALESCE(comprou_dia,0) = 1 THEN 1 ELSE 0 END) sci_comprou, SUM(CASE WHEN COALESCE(checkin,0) = 0 AND COALESCE(justificou,0) = 0 AND COALESCE(comprou_dia,0) = 0 THEN 1 ELSE 0 END) nada
      FROM analise_cliente_visita WHERE filial = ? AND rca IN (${inRF}) AND dia >= date('now', '-3 hours', '-60 days')`).bind(F, ...rvF).first().catch(() => null);
    // comparacao por hora: filial, Brasil e o melhor vendedor do Brasil (calculo 1x por dia, guardado em config_flags)
    const comp = await comparaHora(db);
    // tendencia do GEROT no mes aberto (com Faturado + Carteira / Positivacao + Carteira)
    const ultM = meses[meses.length - 1] || null;
    const mesA = ultM ? ultM.mes : null;
    const gt = mesA ? await db.prepare(`SELECT fat_liq, meta, captacao, carteira, pos, meta_pos,
      COALESCE(json_extract(dados, '$."% Tendência Meta"'), json_extract(dados, '$."Tendência Meta"')) tend,
      json_extract(dados, '$."Tendência estatística (R$)"') tend_rs,
      COALESCE(json_extract(dados, '$."Meta Ideal captação (R$)"'), json_extract(dados, '$."Ideal captação (R$)"')) ideal,
      COALESCE(json_extract(dados, '$."Faturado + Carteira (R$)"'), (COALESCE(fat_liq, 0) + COALESCE(carteira, 0))) fat_cart,
      COALESCE(json_extract(dados, '$."% Meta (Fat + Cart)"'), CASE WHEN meta > 0 THEN COALESCE(captacao, COALESCE(fat_liq, 0) + COALESCE(carteira, 0)) / meta END) pct_fat_cart,
      COALESCE(json_extract(dados, '$."Positivação + Carteira"'), json_extract(dados, '$."Positivação + Captação"')) pos_cart,
      json_extract(dados, '$."Meta clientes"') carteira_total
      FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? AND rca_int = ?`).bind(mesA, F, rca).first().catch(() => null) : null;
    if (gt) {
      const mPos = Number((gt.meta_pos ?? (ultM && ultM.meta_pos)) || 0);
      gt.pct_pos_cart = (gt.pos_cart != null && mPos > 0) ? Number(gt.pos_cart) / mPos : null;
    }
    const ms = meses.map((m) => m.mes).filter(Boolean);
    const qs = ms.map(() => '?').join(',');
    const cliven = ms.length ? await all(db, `SELECT mes, SUM(clientes_carteira) clientes_carteira, SUM(clientes_ativos) clientes_ativos, SUM(clientes_bloq) clientes_bloq, SUM(positivados) positivados, SUM(fat_mes) fat_mes FROM gerot_cliven_resumo WHERE mes IN (${qs}) AND filial = ? AND CAST(rca AS INTEGER) = ? GROUP BY mes ORDER BY mes`, ...ms, F, rca).catch(() => []) : [];
    const cadastros = ms.length ? await all(db, `SELECT mes, SUM(cadastrados) cadastrados, SUM(ja_compraram) ja_compraram, SUM(bloqueados) bloqueados, SUM(excluidos) excluidos, SUM(saldo) saldo FROM gerot_cadastro_clientes WHERE mes IN (${qs}) AND filial = ? AND CAST(rca AS INTEGER) = ? GROUP BY mes ORDER BY mes`, ...ms, F, rca).catch(() => []) : [];
    // painel dos IVs (GEROT Visao Campo): o vendedor mes a mes + filial + Brasil + melhor do Brasil no ultimo mes
    const ivV = await all(db, "SELECT * FROM gerot_campo_mes WHERE nivel = 'vendedor' AND filial = ? AND CAST(cod AS INTEGER) = ? ORDER BY mes", F, rca).catch(() => []);
    const ivF = await all(db, "SELECT * FROM gerot_campo_mes WHERE nivel = 'filial' AND filial = ? ORDER BY mes", F).catch(() => []);
    const ivB = await all(db, "SELECT * FROM gerot_campo_mes WHERE nivel = 'brasil' ORDER BY mes").catch(() => []);
    const ultIV = (ivV[ivV.length - 1] || {}).mes;
    const IVK = ['eficiencia_pct', 'eficacia_pct', 'min_visita', 'min_rota', 'pct_ped18', 'pct_sem_visita', 'cobertura_pdv_pct', 'carteira_visitada_pct', 'venda_captada', 'pedidos_captados'];
    const melhor = {};
    if (ultIV) { const T = await all(db, "SELECT filial, cod, nome, " + IVK.join(', ') + " FROM gerot_campo_mes WHERE nivel = 'vendedor' AND mes = ?", ultIV).catch(() => []);
      const menorMelhor = new Set(['pct_ped18', 'pct_sem_visita']);
      for (const k of IVK) { const ok = T.filter((x) => x[k] != null && (k !== 'min_visita' || x[k] < 60)); ok.sort((a, b) => menorMelhor.has(k) ? a[k] - b[k] : b[k] - a[k]); if (ok[0]) melhor[k] = { v: ok[0][k], quem: `${ok[0].filial} ${ok[0].cod} - ${ok[0].nome}` }; } }
    // clientes com nome: justificativas do vendedor (Clube) com cada visita
    const JL = await all(db, `SELECT j.cliente, j.dia, j.motivo, j.fantasia, j.razao, j.dias_sem_comprar, substr(j.data_hora, 12, 5) hora, v.min_visita, v.checkin
      FROM cv_justificativa j LEFT JOIN analise_cliente_visita v ON v.dia = j.dia AND v.filial = j.filial AND CAST(v.cliente AS TEXT) = CAST(j.cliente AS TEXT) AND CAST(v.rca AS INTEGER) = ?
      WHERE j.filial = ? AND CAST(j.rca AS INTEGER) = ? AND j.dia >= date('now', '-3 hours', '-60 days') ORDER BY j.dia DESC`, rca, F, rca).catch(() => []);
    const porCli = new Map(); for (const x of JL) { const k = String(x.cliente); if (!porCli.has(k)) porCli.set(k, { nome: x.fantasia || x.razao, lista: [] }); porCli.get(k).lista.push({ dia: x.dia, motivo: x.motivo, hora: x.hora, min: x.min_visita, ci: x.checkin, dsc: x.dias_sem_comprar }); }
    const nomeCli = new Map(); for (const [k, o] of porCli) nomeCli.set(k, o.nome);
    const RN = await all(db, "SELECT cliente, MAX(nome) nome FROM rota_planejada WHERE dia >= date('now', '-3 hours', '-30 days') AND filial = ? AND CAST(rca AS INTEGER) = ? GROUP BY 1", F, rca).catch(() => []);
    for (const r of RN) if (!nomeCli.get(String(r.cliente))) nomeCli.set(String(r.cliente), r.nome);
    for (const c of jseg) { c.nome = nomeCli.get(String(c.cliente)) || null; c.justificativas = (porCli.get(String(c.cliente)) || {}).lista || []; }
    for (const c of sem30) { c.nome = nomeCli.get(String(c.cliente)) || null; const L2 = (porCli.get(String(c.cliente)) || {}).lista || []; c.ult_motivo = L2[0] ? L2[0].motivo : null; c.n_justif = L2.length; }
    // cerebro legivel: o que foi enviado, para quem, e o resultado dos focos do jogo
    const cer2 = await all(db, "SELECT data, regra_id, papel, destino_real, status, substr(texto_preview, 1, 600) texto, enviado_em FROM monitoria_envios WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND data >= date('now', '-3 hours', '-30 days') ORDER BY enviado_em DESC LIMIT 40", F, rca).catch(() => []);
    const focos = await all(db, 'SELECT * FROM jogo_focos WHERE filial = ? AND CAST(rca AS INTEGER) = ? ORDER BY dia DESC LIMIT 40', F, rca).catch(() => []);
    // score do mes aberto com a mesma regra da lista
    let sc = null;
    if (ultM) {
      const [pares, pjRow] = await Promise.all([
        all(db, 'SELECT filial, mix_sku_cli FROM analise_vendedor_mes WHERE mes = ? AND filial = ? AND ativo = 1', ultM.mes, F),
        db.prepare('SELECT 1 ok FROM vendedor_pj WHERE ativo = 1 AND filial = ? AND rca = ?').bind(F, rca).first().catch(() => null),
      ]);
      const mm = medianaPor(pares, 'mix_sku_cli')[F];
      const canalU = ultM.canal || (g && g.canal) || '';
      const ehPjU = Boolean(pjRow || (g && /^REPRESENTANTE$/i.test(String(g.vinculo || ''))) || /^PJ\b/i.test(String(ultM.vendedor || '').trim()));
      sc = scoreVend({ ...ultM, canal: canalU, eh_pj: ehPjU, eh_varejo: R.ehVarejo(canalU), tend_fat: gt ? gt.tend : null, pct_fat_cap: gt ? gt.pct_fat_cart : null, pos_cart: gt ? gt.pos_cart : null, meta_pos_g: gt ? gt.meta_pos : null, jsc_pct: fun && (fun.sci_justif + fun.ci_justif) ? fun.sci_justif / (fun.sci_justif + fun.ci_justif) : null }, mm);
    }
    return j({ filial: F, rca, gestao: g ? { nome: g.nome, supervisor: g.supervisor, canal: g.canal, grupo: g.grupo } : null, meses, visitas60: vis, funil: fun, por_hora: hora, comp_hora: comp, motivos,
      sem_compra_30: sem30.slice(0, 80), sem_compra_30_n: sem30.length, sem_historico_n: semHist.length, carteira_rota_n: C.length, justif_seguidas: jseg.slice(0, 80), cerebro: cer2, focos, flag, planos,
      gerot: gt, cliven, cadastros, iv: { vendedor: ivV, filial: ivF, brasil: ivB, melhor, mes_melhor: ultIV }, score: sc, score_regra: SCORE_REGRA });
  }
  return j({ erro: 'use ?lista=1 ou ?ficha=FIL-RCA' }, 400);
  } catch (e) { return j({ erro: 'estudo-vendedores: ' + String((e && e.message) || e).slice(0, 250) }, 500); }
}
