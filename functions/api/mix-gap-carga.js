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
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return J({ erro: 'corpo invalido' }, 400);
  // 17/12/2026 (+MIX 2027): a lista do CEVEN tambem vai para mix_lista_mes (fonte 'CEVEN'), 1 vez por cliente no mes, ao lado da lista propria (fonte 'D1').
  //   Obs.: aqui chegam so as 5 industrias de maior impacto x ate 8 produtos (o que o gerador manda), nao a lista inteira do app.
  let naLista = 0;
  if (Array.isArray(body.linhas) && body.linhas.length) {
    try {
      const { garantirTabelas } = await import('../_lib/mix/lista_propria.js');
      await garantirTabelas(env.DB);
      const agora = new Date().toISOString(), st = [];
      for (const r of body.linhas) {
        const mes = String(r.data_snapshot || '').slice(0, 7); if (!/^\d{4}-\d{2}$/.test(mes) || !r.target_cnpj) continue;
        let ps = []; try { ps = JSON.parse(r.produtos_top_json || '[]'); } catch (e) { ps = []; }
        ps.forEach((p, i) => { if (!p || !p.codprod) return; naLista++;
          // lista congelada: so entra cliente sem lista no mes (ou a lista que esta chegando agora, mesmo capturado_em)
          st.push(env.DB.prepare("INSERT OR IGNORE INTO mix_lista_mes (mes, fonte, filial, cnpj, codigo_cliente, rca, ordem, codigo_produto, fornecedor, n_vizinhos, universo, vizinhos_json, capturado_em) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM mix_lista_mes x WHERE x.mes = ?1 AND x.fonte = ?2 AND x.filial = ?3 AND x.cnpj = ?4 AND x.capturado_em <> ?13)")
            .bind(mes, 'CEVEN', String(r.filial_id || ''), String(r.target_cnpj), r.id_cliente ? String(r.id_cliente) : null, String(r.rca_codigo || ''), i + 1, String(p.codprod), String(r.industria || '').slice(0, 120), Number(p.n_clientes) || 0, Number(r.total_universo) || 0, null, agora)); });
      }
      for (let i = 0; i < st.length; i += 80) await env.DB.batch(st.slice(i, i + 80));
    } catch (e) { /* a lista do mes nao pode derrubar a carga */ }
  }
  const fl = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'mix_gap_gravar'").first().catch(() => null);
  if (!fl || String(fl.valor) !== 'on') return J({ ok: true, em_espera: true, gravados: 0, lista_mes: naLista });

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
