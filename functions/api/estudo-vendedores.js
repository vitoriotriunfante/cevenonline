// =========================================================================
// FICHA: functions/api/estudo-vendedores.js   (Vitorio, 09/12/2026: "ao clicar em um vendedor vou querer ver o diagnostico completo...
//   vou colocando flag nos que sao prioridade... enviando planos de acao via JOTA para os supervisores e gerentes... e depois mapeamos se ele subiu no CEVEN")
// Aba "Vendedores" do Estudo (Central JOTA). Le so o D1 (analise_vendedor_mes, analise_cliente_visita, clube_justificativa, monitoria_envios).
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
  'CREATE TABLE IF NOT EXISTS estudo_planos (n INTEGER PRIMARY KEY AUTOINCREMENT, filial TEXT, rca TEXT, vendedor TEXT, texto TEXT, prazo TEXT, autor TEXT, criado_em TEXT, mes_base TEXT, pct_fat_base REAL, pct_pos_base REAL, pct_rec_base REAL, enviado_para TEXT, status TEXT DEFAULT \'aberto\', resultado TEXT, fechado_em TEXT)',
];
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const mesmoNome = (a, b) => { const A = norm(a).split(' '), B = norm(b).split(' '); if (!A[0] || !B[0]) return false; return norm(a) === norm(b) || (A[0] === B[0] && A.length > 1 && B.length > 1 && A[1] === B[1]); };
const all = async (db, q, ...b) => ((await db.prepare(q).bind(...b).all()).results || []);

async function autoriza(request, env) {
  if (await chaveAdminOk(env, request)) return true;
  if (request.headers.get('X-Equipe-Senha')) { const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js'); return !(await exigeSenhaEquipe(request, env, H)); }
  return false;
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

export async function onRequest({ request, env }) {
  if (!(await autoriza(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const db = env.DB;
  for (const d of DDL) await db.prepare(d).run();
  const u = new URL(request.url);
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

  if (u.searchParams.get('lista')) {
    const meses = (await all(db, 'SELECT DISTINCT mes FROM analise_vendedor_mes ORDER BY mes DESC')).map((r) => r.mes);
    const mes = u.searchParams.get('mes') || meses[0];
    const F = (u.searchParams.get('filial') || '').toUpperCase(), S = u.searchParams.get('sup') || '';
    let q = `SELECT a.filial, a.rca, a.vendedor, a.canal, a.sup_cod, a.fat_liq, a.meta_fat, a.pct_fat, a.pos, a.meta_pos, a.pct_pos, a.pct_rec, a.mix_sku_cli, a.ticket,
      a.eficacia_pct, a.min_visita, a.justif_n, a.mix_app_dias, a.jota_dias, a.ativo, a.mes_fechado,
      COALESCE(f.prioridade, 0) prioridade, f.motivo,
      (SELECT COUNT(*) FROM estudo_planos p WHERE p.filial = a.filial AND CAST(p.rca AS INTEGER) = CAST(a.rca AS INTEGER) AND p.status = 'aberto') planos
      FROM analise_vendedor_mes a LEFT JOIN estudo_flags f ON f.filial = a.filial AND CAST(f.rca AS INTEGER) = CAST(a.rca AS INTEGER)
      WHERE a.mes = ? AND a.ativo = 1`;
    const bind = [mes];
    if (F) { q += ' AND a.filial = ?'; bind.push(F); }
    if (S) { q += ' AND a.sup_cod = ?'; bind.push(S); }
    q += ' ORDER BY a.pct_fat';
    const L = await all(db, q, ...bind);
    const sups = await all(db, 'SELECT DISTINCT filial, sup_cod FROM analise_vendedor_mes WHERE mes = ? AND sup_cod IS NOT NULL ORDER BY 1, 2', mes);
    return j({ mes, meses, vendedores: L, supervisores: sups });
  }

  const fi = u.searchParams.get('ficha');
  if (fi) {
    const [F0, r0] = fi.split('-'); const F = String(F0 || '').toUpperCase(), rca = Number(r0);
    const meses = await all(db, 'SELECT * FROM analise_vendedor_mes WHERE filial = ? AND CAST(rca AS INTEGER) = ? ORDER BY mes', F, rca);
    const vis = await db.prepare(`SELECT COUNT(*) rota, SUM(COALESCE(comprou_dia,0)) compr, SUM(checkin) visitou, SUM(justificou) justif, AVG(min_visita) min_med,
      SUM(CASE WHEN min_visita < 5 THEN 1 ELSE 0 END) curtas, MIN(dia) d0, MAX(dia) d1
      FROM analise_cliente_visita WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND dia >= date('now', '-60 days')`).bind(F, rca).first().catch(() => null);
    const hora = await all(db, `SELECT (CAST(substr(hora_checkin, 12, 2) AS INTEGER) + 21) % 24 h, COUNT(*) n, SUM(COALESCE(comprou_dia,0)) c
      FROM analise_cliente_visita WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND dia >= date('now', '-60 days') AND hora_checkin IS NOT NULL GROUP BY 1 ORDER BY 1`, F, rca).catch(() => []);
    const motivos = await all(db, `SELECT motivo, COUNT(*) n FROM clube_justificativa WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND dia >= date('now', '-60 days') GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, F, rca).catch(() => []);
    // clientes da carteira com justificativas seguidas e +30 dias sem compra (ultima visita de cada cliente nos 60 dias)
    const cli = await all(db, `SELECT cliente, MAX(dia) ult_rota, MAX(justif_seguidas_antes + justificou) jseg, MIN(dias_desde_ult) dsc, MAX(ped_90d) ped90, MAX(valor_med_90d) vmed
      FROM analise_cliente_visita WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND dia >= date('now', '-60 days') GROUP BY 1`, F, rca).catch(() => []);
    const ult = new Map();
    for (const c of await all(db, `SELECT cliente, MAX(dia) d FROM analise_cliente_visita WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND comprou_dia = 1 GROUP BY 1`, F, rca).catch(() => [])) ult.set(String(c.cliente), c.d);
    const hojeISO = new Date().toISOString().slice(0, 10);
    const diasDe = (d) => d ? Math.round((Date.parse(hojeISO) - Date.parse(d)) / 864e5) : null;
    const C = cli.map((c) => { const u2 = ult.get(String(c.cliente)); return { cliente: c.cliente, ult_rota: c.ult_rota, jseg: c.jseg || 0, dias_sem_compra: u2 ? diasDe(u2) : (c.dsc != null ? c.dsc + diasDe(c.ult_rota) : null), ped90: c.ped90, vmed: c.vmed }; });
    const sem30 = C.filter((c) => c.dias_sem_compra == null || c.dias_sem_compra > 30).sort((a, b) => (b.vmed || 0) - (a.vmed || 0));
    const jseg = C.filter((c) => c.jseg >= 2).sort((a, b) => b.jseg - a.jseg);
    const cerebro = await all(db, "SELECT data, papel, status FROM monitoria_envios WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND data >= date('now', '-30 days') ORDER BY data DESC LIMIT 30", F, rca).catch(() => []);
    const flag = await db.prepare('SELECT * FROM estudo_flags WHERE filial = ? AND CAST(rca AS INTEGER) = ?').bind(F, rca).first();
    const planos = await all(db, 'SELECT * FROM estudo_planos WHERE filial = ? AND CAST(rca AS INTEGER) = ? ORDER BY n DESC', F, rca);
    // medicao: antes (mes_base) x depois (ultimo mes posterior)
    for (const p of planos) { const dep = meses.filter((m) => p.mes_base && m.mes > p.mes_base).pop(); p.depois = dep ? { mes: dep.mes, pct_fat: dep.pct_fat, pct_pos: dep.pct_pos, pct_rec: dep.pct_rec } : null; }
    const g = await gestao(db, F, rca);
    return j({ filial: F, rca, gestao: g ? { nome: g.nome, supervisor: g.supervisor, canal: g.canal, grupo: g.grupo } : null, meses, visitas60: vis, por_hora: hora, motivos, sem_compra_30: sem30.slice(0, 40), sem_compra_30_n: sem30.length, carteira_rota_n: C.length, justif_seguidas: jseg.slice(0, 40), cerebro, flag, planos });
  }
  return j({ erro: 'use ?lista=1 ou ?ficha=FIL-RCA' }, 400);
}
