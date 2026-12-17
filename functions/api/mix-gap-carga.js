// =========================================================================
// FICHA DO ARQUIVO: functions/api/mix-gap-carga.js   (POST /api/mix-gap-carga, header X-Evo-Key)
// O QUE É: recebe lotes de oportunidades_mix_gap gerados pelo GitHub Actions (analises/gerar_dados_mix.js)
//          e grava no D1 com janela movel de 7 dias. Nao chama o CEVEN.
// =========================================================================
import { chaveEvoValida } from '../_lib/chave_evo.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export async function onRequestPost({ request, env }) {
  if (!(await chaveEvoValida(request, env))) return J({ erro: 'nao autorizado' }, 401);
  if (!env || !env.DB) return J({ erro: 'sem D1' }, 500);
  // 17/12/2026 (varredura de custo): oportunidades_mix_gap nao e lida por nenhuma tela/JOTA (0 leituras em 7 dias) e gravava ~90 mil linhas/dia.
  //   Em espera: so grava com config_flags 'mix_gap_gravar' = 'on'.
  const fl = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'mix_gap_gravar'").first().catch(() => null);
  if (!fl || String(fl.valor) !== 'on') return J({ ok: true, em_espera: true, gravados: 0 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return J({ erro: 'corpo invalido' }, 400);

  let limpo = 0;
  if (typeof body.limpar_antes_de === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.limpar_antes_de)) {
    const r = await env.DB.prepare("DELETE FROM oportunidades_mix_gap WHERE data_snapshot < date(?, '-7 days')").bind(body.limpar_antes_de).run();
    limpo = (r && r.meta && r.meta.changes) || 0;
  }

  let gravados = 0;
  if (Array.isArray(body.linhas) && body.linhas.length > 0) {
    const agora = new Date().toISOString();
    const sql = `INSERT OR REPLACE INTO oportunidades_mix_gap
      (data_snapshot, rca_codigo, filial_id, target_cnpj, id_cliente, razao_social, total_universo, impacto_total_estimado, industria, n_vizinhos_compram, penetracao_pct, impacto_industria, produtos_top_json, vizinhos_compram_json, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
    const stmts = [];
    for (const x of body.linhas.slice(0, 150)) {
      if (!x || !x.data_snapshot || x.rca_codigo == null || !x.filial_id || !x.target_cnpj || !x.industria) continue;
      stmts.push(
        env.DB.prepare(sql).bind(
          String(x.data_snapshot).slice(0, 10),
          String(x.rca_codigo),
          String(x.filial_id).slice(0, 10),
          String(x.target_cnpj).slice(0, 20),
          String(x.id_cliente || ''),
          String(x.razao_social || '').slice(0, 120),
          Math.round(num(x.total_universo)),
          num(x.impacto_total_estimado),
          String(x.industria).slice(0, 100),
          Math.round(num(x.n_vizinhos_compram)),
          num(x.penetracao_pct),
          num(x.impacto_industria),
          String(x.produtos_top_json || '[]'),
          String(x.vizinhos_compram_json || '[]'),
          agora
        )
      );
    }
    for (let i = 0; i < stmts.length; i += 80) {
      await env.DB.batch(stmts.slice(i, i + 80));
    }
    gravados = stmts.length;
  }

  return J({ ok: true, gravados, limpo });
}
