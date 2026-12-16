// =========================================================================
// FICHA DO ARQUIVO: functions/api/mix-uso.js   (GET /api/mix-uso?mes=YYYY-MM)
// O QUE É: agrega no mês o uso REAL do +MIX pelos dois canais:
//   1) Cliques no botão +MIX do app (ceven_admin_acessos_mix_dia, PK dia/filial/rca)
//   2) Consultas e entregas +MIX via JOTA (bot_msgs indexada por quando/direcao + bot_contatos)
// Eficiência D1: cache de 5 minutos em config_flags (cache_mix_uso_<mes>) + só consultas indexadas.
// =========================================================================
import { exigeSenhaEquipe } from '../_lib/senha_equipe.js';
import { marcaMix } from '../_middleware.js';
import R from '../../public/regras.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=180' };
const TTL_MS = 5 * 60 * 1000;

function fimDoMes(mes) {
  const [y, m] = mes.split('-').map(Number);
  const prox = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { iniDia: `${mes}-01`, fimDia: `${mes}-31`, iniUtc: `${mes}-01 03:00:00`, fimUtc: `${prox}-01 03:00:00` };
}

export async function onRequestGet({ request, env }) {
  const ck = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)mix_ok=([0-9a-f]{64})/);
  const cookieOk = !!(env.EQUIPE_SENHA && ck && ck[1] === await marcaMix(env));
  if (!cookieOk) {
    const negado = await exigeSenhaEquipe(request, env, H);
    if (negado) return negado;
  }

  const db = env.DB;
  const u = new URL(request.url);
  const mesParam = String(u.searchParams.get('mes') || '').trim();
  const mes = /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : R.hojeSP().slice(0, 7);
  const cacheKey = `cache_mix_uso_${mes}`;

  if (u.searchParams.get('fresh') !== '1') {
    try {
      const c = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(cacheKey).first();
      if (c && c.valor) {
        const j = JSON.parse(c.valor);
        if (j && j._ts && (Date.now() - j._ts) < TTL_MS) {
          return new Response(JSON.stringify({ ...j, from_cache: true }), { headers: H });
        }
      }
    } catch {}
  }

  const { iniDia, fimDia, iniUtc, fimUtc } = fimDoMes(mes);
  const q = async (sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch { return []; } };

  const [admRows, jotaRows] = await Promise.all([
    q(`SELECT UPPER(filial) AS filial, CAST(rca AS INTEGER) AS rca, SUM(qtd_mix) AS cliques, COUNT(DISTINCT dia) AS dias, MAX(dia) AS ultimo_dia
       FROM ceven_admin_acessos_mix_dia
       WHERE dia >= ? AND dia <= ? AND qtd_mix > 0
       GROUP BY UPPER(filial), CAST(rca AS INTEGER)`, iniDia, fimDia),
    q(`SELECT UPPER(c.filial) AS filial, CAST(c.rca AS INTEGER) AS rca,
              COUNT(*) AS msgs,
              COUNT(DISTINCT date(m.quando, '-3 hours')) AS dias,
              SUM(CASE WHEN COALESCE(m.tipo, '') IN ('pronta','ia','texto','menu','') THEN 1 ELSE 0 END) AS pronta,
              SUM(CASE WHEN COALESCE(m.tipo, '') IN ('proativo_cerebro','jogo') THEN 1 ELSE 0 END) AS proativo,
              MAX(date(m.quando, '-3 hours')) AS ultimo_dia
       FROM bot_msgs m
       JOIN bot_contatos c ON c.celular = m.celular
       WHERE m.quando >= ? AND m.quando < ?
         AND m.direcao = 'out'
         AND c.papel = 'vendedor'
         AND c.rca IS NOT NULL
         AND (m.texto LIKE '%+MIX%' OR m.texto LIKE '%🧺%' OR m.texto LIKE '%🛒%')
         AND m.texto NOT LIKE '%*MENU DO JOTA*%'
       GROUP BY UPPER(c.filial), CAST(c.rca AS INTEGER)`, iniUtc, fimUtc),
  ]);

  const por = {};
  const get = (fil, rca) => {
    const k = `${fil}|${rca}`;
    if (!por[k]) por[k] = { filial: fil, rca: String(rca), cliques_admin: 0, dias_admin: 0, ultimo_admin: null, jota_msgs: 0, jota_dias: 0, jota_pronta: 0, jota_proativo: 0, ultimo_jota: null };
    return por[k];
  };
  for (const r of admRows) {
    if (!r.filial || !r.rca) continue;
    const o = get(r.filial, r.rca);
    o.cliques_admin = Number(r.cliques) || 0;
    o.dias_admin = Number(r.dias) || 0;
    o.ultimo_admin = r.ultimo_dia || null;
  }
  for (const r of jotaRows) {
    if (!r.filial || !r.rca) continue;
    const o = get(r.filial, r.rca);
    o.jota_msgs = Number(r.msgs) || 0;
    o.jota_dias = Number(r.dias) || 0;
    o.jota_pronta = Number(r.pronta) || 0;
    o.jota_proativo = Number(r.proativo) || 0;
    o.ultimo_jota = r.ultimo_dia || null;
  }

  const vals = Object.values(por);
  const payload = {
    _ts: Date.now(),
    mes,
    gerado_em: new Date().toISOString(),
    resumo: {
      vendedores_admin: vals.filter((x) => x.cliques_admin > 0).length,
      cliques_admin_total: vals.reduce((s, x) => s + x.cliques_admin, 0),
      vendedores_jota: vals.filter((x) => x.jota_msgs > 0).length,
      jota_msgs_total: vals.reduce((s, x) => s + x.jota_msgs, 0),
      jota_pronta_total: vals.reduce((s, x) => s + x.jota_pronta, 0),
      jota_proativo_total: vals.reduce((s, x) => s + x.jota_proativo, 0),
      vendedores_ambos: vals.filter((x) => x.cliques_admin > 0 && x.jota_msgs > 0).length,
    },
    por_vendedor: por,
  };

  await db.prepare('INSERT OR REPLACE INTO config_flags (chave, valor) VALUES (?, ?)').bind(cacheKey, JSON.stringify(payload)).run().catch(() => {});
  return new Response(JSON.stringify(payload), { headers: H });
}
