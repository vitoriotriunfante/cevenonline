// =========================================================================
// FICHA: functions/api/estudo-bases.js   (09/12/2026: bases do estudo "o que influencia a venda" saem do PC e rodam na nuvem — premissa online)
// Atualiza as duas bases do MONITOR.IA, so com consultas normais por FILIAL (nunca import/--file: trava o D1 e derruba o JOTA):
//   - analise_cliente_visita: ONTEM (roda 02h BRT) e ONTEM-7 (completa "comprou nos 7 dias seguintes"); INSERT OR REPLACE so desses dias.
//   - analise_vendedor_mes: MES ATUAL e ANTERIOR (o anterior vira mes_fechado=1 na virada); ~900 linhas, sem apagar a tabela.
// Disparo: worker-cron 02h02 BRT todo dia. Manual: ?dia=YYYY-MM-DD (so visita) | ?so=mes | sem nada = tudo.
// Pausa de 3 s entre filiais para nao sobrecarregar o D1 (erro 7429). SQL fonte: scripts/*.sql -> functions/_lib/estudo/bases_sql.js.
// Acesso: MONITORIA_CRON_KEY (x-chave/k) ou chave admin.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { SQL_VISITA, SQL_VENDEDOR_MES } from '../_lib/estudo/bases_sql.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const menos = (d, n) => new Date(Date.parse(d) - n * 864e5).toISOString().slice(0, 10);

async function autoriza(request, env) {
  const u = new URL(request.url); const k = u.searchParams.get('k') || request.headers.get('x-chave') || request.headers.get('X-Cron-Key') || '';
  if (env.MONITORIA_CRON_KEY && k === env.MONITORIA_CRON_KEY) return true;
  return chaveAdminOk(env, request).catch(() => false);
}

export async function rodaVisitaDia(db, dia) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { dia, erro: 'dia invalido' };
  const fils = ((await db.prepare('SELECT DISTINCT filial FROM cv_roteiro WHERE dia = ?').bind(dia).all()).results || []).map((r) => r.filial).filter((f) => /^[A-Z]{3}$/.test(f));
  const out = { dia, linhas: 0, erros: [] };
  for (const f of fils) {
    const q = SQL_VISITA.split(':DIA').join(dia).replace(`WHERE r.dia='${dia}'`, `WHERE r.dia='${dia}' AND r.filial='${f}'`);
    let ok = false;
    for (let t = 1; t <= 3 && !ok; t++) {
      try { const r = await db.prepare(q).run(); out.linhas += (r.meta && r.meta.changes) || 0; ok = true; }
      catch (e) { if (t === 3) out.erros.push(f + ': ' + String(e.message || e).slice(0, 120)); else await espera(5000 * t); }
    }
    await espera(3000);
  }
  return out;
}

export async function rodaVendedorMes(db) {
  const m1 = hojeSP().slice(0, 7), m0 = menos(m1 + '-01', 1).slice(0, 7);
  const q = SQL_VENDEDOR_MES.replace("WHERE g.mes>='2026-08'", `WHERE g.mes>='${m0}'`);
  if (q === SQL_VENDEDOR_MES) return { erro: 'filtro do mes nao encontrado no SQL' };
  const r = await db.prepare(q).run();
  return { meses: [m0, m1], linhas: (r.meta && r.meta.changes) || 0 };
}

export async function onRequest({ request, env }) {
  if (!(await autoriza(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const db = env.DB, u = new URL(request.url), so = u.searchParams.get('so') || '';
  const res = { inicio: new Date().toISOString() };
  try {
    if (u.searchParams.get('dia')) res.visita = [await rodaVisitaDia(db, u.searchParams.get('dia'))];
    else if (so !== 'mes' && so !== 'mix') { const ont = menos(hojeSP(), 1); res.visita = [await rodaVisitaDia(db, ont), await rodaVisitaDia(db, menos(ont, 7))]; }   // 02h: ontem fechado; ontem-7 completa os 7 dias seguintes
    if (!u.searchParams.get('dia') && so !== 'visita' && so !== 'mix') res.vendedor_mes = await rodaVendedorMes(db);
  } catch (e) { res.erro = String(e.message || e).slice(0, 300); }
  // LISTA DO +MIX DO MES (Vitorio, 02/01/2027: "todo dia 01 entram novos PDVs... tem que ser feito todo dia 01"): todo dia, as 11 filiais, cada uma
  //   numa chamada propria (CPU). Dia 01 monta o mes inteiro; nos outros so inclui PDV novo. Reserva: .github/workflows/mix-lista.yml (04h50).
  if (!u.searchParams.get('dia') && (!so || so === 'mix') && env.MONITORIA_CRON_KEY) {
    res.mix_lista = {};
    const fila = ['TPH', 'API', 'TBL', 'ABC', 'TPA', 'TBE', 'TCV', 'TSJ', 'TCA', 'MCD', 'TCG'];
    await Promise.all([1, 2, 3].map(async () => { while (fila.length) { const f = fila.shift();
      try {
        const r = await fetch(`${u.origin}/api/cron-ceven-partner?tier=cold&bloco=mix_lista&filial=${f}`, { headers: { 'x-chave': env.MONITORIA_CRON_KEY }, signal: AbortSignal.timeout(100000) });
        const t = await r.text(), n = t.match(/"clientes_novos":(\d+)/); res.mix_lista[f] = n ? Number(n[1]) : 'erro ' + r.status;
      } catch (e) { res.mix_lista[f] = 'erro ' + String(e.message || e).slice(0, 60); } } }));
  }
  res.fim = new Date().toISOString();
  await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('estudo_bases_ultima', ?)").bind(JSON.stringify(res).slice(0, 3000)).run().catch(() => {});
  return j(res);
}
