// =========================================================================
// FICHA DO ARQUIVO: functions/api/mix-resultado.js   (GET /api/mix-resultado?mes=YYYY-MM)
// O QUE É (Vitorio, 17/12/2026: "converteu, saiu do +MIX e virou historico? qual o incremento de faturamento dos itens novos?"):
//   resultado do +MIX medido SO no D1, com a lista CONGELADA do mes (mix_lista_mes), as duas fontes lado a lado:
//     fonte 'D1'    = regra propria (vizinhos 3 km, 90 dias, sem o que o cliente comprou em 60 dias)
//     fonte 'CEVEN' = a lista do app, copiada no mesmo formato
//   Por vendedor (filial|rca) e fonte:
//     lista_cli / lista_itens   = clientes e itens com lista no mes
//     conv_cli / conv_itens     = clientes e itens da lista comprados DEPOIS da captura da lista (pedido do CEVEN, item a item)
//     conv_rs                   = R$ desses itens (valor do item no pedido)
//     conv_novos                = itens convertidos que o cliente nunca tinha comprado (resto = reativacao)
//     hist_base / hist_recompra = itens convertidos no MES ANTERIOR e comprados de novo neste mes ("virou historico")
// Nunca estima: sem item no D1 (antes de 26/11/2026) o campo fica null.
// CROSS JOIN = ordem fixa pedidos do mes -> itens -> lista (pela PK). Sem isso o D1 varre a lista e estoura a CPU (testado 17/12: 1,3 s / 394 mil linhas).
// Custo: le a lista do mes (~700 mil linhas) -> cache de 60 min em config_flags (cache_mix_resultado_<mes>).
// =========================================================================
import { exigeSenhaEquipe } from '../_lib/senha_equipe.js';
import { marcaMix } from '../_middleware.js';
import R from '../../public/regras.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=300' };
const TTL_MS = 60 * 60 * 1000;
const ITENS_DESDE = '2026-11-26';   // primeiro dia com item de pedido no D1

const mesAnterior = (mes) => { const [y, m] = mes.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };

export async function onRequestGet({ request, env }) {
  const ck = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)mix_ok=([0-9a-f]{64})/);
  const cookieOk = !!(env.EQUIPE_SENHA && ck && ck[1] === await marcaMix(env));
  if (!cookieOk) { const negado = await exigeSenhaEquipe(request, env, H); if (negado) return negado; }

  const db = env.DB, u = new URL(request.url);
  const mp = String(u.searchParams.get('mes') || '').trim();
  const mes = /^\d{4}-\d{2}$/.test(mp) ? mp : R.hojeSP().slice(0, 7);
  const cacheKey = `cache_mix_resultado_${mes}`;
  if (u.searchParams.get('fresh') !== '1') {
    try {
      const c = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(cacheKey).first();
      const j = c && c.valor ? JSON.parse(c.valor) : null;
      if (j && j._ts && Date.now() - j._ts < TTL_MS) return new Response(JSON.stringify({ ...j, from_cache: true }), { headers: H });
    } catch {}
  }

  const q = async (sql, ...b) => (await db.prepare(sql).bind(...b).all()).results || [];
  const ini = `${mes}-01`, fim = `${mes}-31`, ant = mesAnterior(mes);
  const por = {}, fontes = ['D1', 'CEVEN'];
  const reg = (f, fil, rca) => { const k = `${String(fil).toUpperCase()}|${Number(rca) || rca}`; por[k] = por[k] || { filial: String(fil).toUpperCase(), rca: String(rca) }; por[k][f] = por[k][f] || {}; return por[k][f]; };
  try {
    for (const f of fontes) {
      const [L, C, Hh] = await Promise.all([
        q('SELECT filial, rca, COUNT(DISTINCT cnpj) cli, COUNT(*) itens FROM mix_lista_mes WHERE mes = ? AND fonte = ? GROUP BY 1, 2', mes, f),
        q(`SELECT l.filial, l.rca, COUNT(DISTINCT l.cnpj) cli, COUNT(DISTINCT l.cnpj || '|' || l.codigo_produto) itens, SUM(i.valor) rs,
                  COUNT(DISTINCT CASE WHEN cp.primeira IS NULL OR cp.primeira >= substr(l.capturado_em, 1, 10) THEN l.cnpj || '|' || l.codigo_produto END) novos
             FROM ceven_api_pedidos p CROSS JOIN ceven_api_pedidos_itens i CROSS JOIN mix_lista_mes l
             LEFT JOIN ceven_cliente_produto cp ON cp.filial = l.filial AND cp.cnpj = l.cnpj AND cp.codigo_produto = l.codigo_produto
            WHERE i.filial = p.filial AND i.numero = p.numero AND l.mes = ? AND l.fonte = ? AND l.filial = p.filial AND l.cnpj = p.cnpj AND l.codigo_produto = i.codigo_produto
              AND p.dia BETWEEN ? AND ? AND p.dia > substr(l.capturado_em, 1, 10) AND COALESCE(i.qt_pedida, 0) > 0
            GROUP BY 1, 2`, mes, f, ini, fim),
        // virou historico: convertido no mes anterior (pedido do CEVEN) e comprado de novo neste mes (ultima compra >= dia 1)
        ant >= ITENS_DESDE.slice(0, 7) ? q(`SELECT l.filial, l.rca, COUNT(DISTINCT l.cnpj || '|' || l.codigo_produto) base,
                  COUNT(DISTINCT CASE WHEN cp.ultima >= ? THEN l.cnpj || '|' || l.codigo_produto END) recompra
             FROM ceven_api_pedidos p CROSS JOIN ceven_api_pedidos_itens i CROSS JOIN mix_lista_mes l
             LEFT JOIN ceven_cliente_produto cp ON cp.filial = l.filial AND cp.cnpj = l.cnpj AND cp.codigo_produto = l.codigo_produto
            WHERE i.filial = p.filial AND i.numero = p.numero AND l.mes = ? AND l.fonte = ? AND l.filial = p.filial AND l.cnpj = p.cnpj AND l.codigo_produto = i.codigo_produto
              AND p.dia BETWEEN ? AND ? AND p.dia > substr(l.capturado_em, 1, 10)
            GROUP BY 1, 2`, ini, ant, f, `${ant}-01`, `${ant}-31`) : Promise.resolve([]),
      ]);
      for (const r of L) { const o = reg(f, r.filial, r.rca); o.lista_cli = r.cli; o.lista_itens = r.itens; }
      for (const r of C) { const o = reg(f, r.filial, r.rca); o.conv_cli = r.cli; o.conv_itens = r.itens; o.conv_rs = Math.round(r.rs || 0); o.conv_novos = r.novos; }
      for (const r of Hh) { const o = reg(f, r.filial, r.rca); o.hist_base = r.base; o.hist_recompra = r.recompra; }
    }
  } catch (e) {
    return new Response(JSON.stringify({ erro: 'D1 ocupado, tente de novo em instantes', detalhe: String(e.message || e).slice(0, 200) }), { status: 503, headers: H });
  }

  const tot = {};
  for (const f of fontes) {
    const t = { lista_cli: 0, lista_itens: 0, conv_cli: 0, conv_itens: 0, conv_rs: 0, conv_novos: 0, hist_base: 0, hist_recompra: 0 };
    for (const v of Object.values(por)) { const o = v[f]; if (!o) continue; for (const k of Object.keys(t)) t[k] += Number(o[k]) || 0; }
    t.conv_pct = t.lista_itens ? Math.round(t.conv_itens / t.lista_itens * 10000) / 100 : null;
    t.cli_conv_pct = t.lista_cli ? Math.round(t.conv_cli / t.lista_cli * 1000) / 10 : null;
    t.hist_pct = t.hist_base ? Math.round(t.hist_recompra / t.hist_base * 1000) / 10 : null;
    tot[f] = t;
  }
  const out = { mes, mes_anterior: ant, itens_desde: ITENS_DESDE, gerado_em: new Date().toISOString(), total: tot, por_vendedor: por, _ts: Date.now() };
  try { await db.prepare('INSERT OR REPLACE INTO config_flags (chave, valor) VALUES (?, ?)').bind(cacheKey, JSON.stringify(out)).run(); } catch {}
  return new Response(JSON.stringify(out), { headers: H });
}
