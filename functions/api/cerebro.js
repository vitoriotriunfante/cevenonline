// =========================================================================
// FICHA: functions/api/cerebro.js   (08/12/2026 — CEREBRO do MONITOR.IA, modo SO MONITORAR)
// GET ?filial=TCV            -> roda agora para a filial e grava (cerebro_dia)
// GET ?todas=1               -> roda as 11 filiais
// GET ?ler=1[&dia=AAAA-MM-DD][&filial=X] -> o que esta gravado (tela /cerebro)
// GET ?previa=TBL           -> mensagens que sairiam (sem enviar)
// GET ?avaliar=AAAA-MM-DD    -> pontaria do dia (apontados x nao apontados que terminaram abaixo do proprio normal)
// Acesso: chave admin, chave do Evolution (agendador) ou senha da Gestao (X-Equipe-Senha, Central JOTA). O envio de verdade e do cerebro_envio.js (flag cerebro_envio=on), chamado pelo monitoria-piloto.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { chaveEvoValida } from '../_lib/chave_evo.js';
import { rodaCerebro, avaliaCerebro } from '../_lib/monitoria/cerebro.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const FILIAIS = ['ABC', 'API', 'MCD', 'TBE', 'TBL', 'TCA', 'TCG', 'TCV', 'TPA', 'TPH', 'TSJ'];

export async function onRequestGet({ request, env }) {
  let ok = await chaveAdminOk(env, request) || await chaveEvoValida(request, env);
  if (!ok && request.headers.get('X-Equipe-Senha')) { const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js'); ok = !(await exigeSenhaEquipe(request, env, H)); }
  if (!ok) return j({ erro: 'nao autorizado' }, 401);
  const u = new URL(request.url), p = (k) => u.searchParams.get(k);
  try {
    // ?previa=TBL: roda sem gravar e mostra as mensagens e para quem iriam (todos acima do limiar, sem enviar nada)
    if (p('previa')) { const r = await rodaCerebro(env, { filial: p('previa'), grava: false }); const E = await import('../_lib/monitoria/cerebro_envio.js'); return j(await E.enviaCerebro(env, r, { dry: true, todos: true })); }
    if (p('avaliar')) return j(await avaliaCerebro(env, p('avaliar')));
    if (p('ler')) {
      const dia = p('dia') || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
      const fil = p('filial') ? String(p('filial')).toUpperCase() : null;
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS cerebro_dia (dia TEXT NOT NULL, filial TEXT NOT NULL, rca TEXT NOT NULL, nome TEXT, sup TEXT, nota INTEGER,
        leitura_json TEXT, hash TEXT, em TEXT, primeiro_alerta_em TEXT, primeiro_motivo TEXT, destino TEXT, PRIMARY KEY (dia, filial, rca))`).run();
      const { results } = await env.DB.prepare(`SELECT filial, rca, nome, sup, nota, leitura_json, em, primeiro_alerta_em, primeiro_motivo, destino FROM cerebro_dia WHERE dia = ?${fil ? ' AND filial = ?' : ''} ORDER BY nota DESC, filial`)
        .bind(...(fil ? [dia, fil] : [dia])).all();
      const L = (results || []).map((r) => { let x = {}; try { x = JSON.parse(r.leitura_json || '{}'); } catch (e) { x = {}; } return { ...x, em: r.em, primeiro_alerta_em: r.primeiro_alerta_em, primeiro_motivo: r.primeiro_motivo, destino: r.destino || x.destino || null }; });
      const resumo = { vendedores: L.length, teriam_alerta: L.filter((x) => x.primeiro_alerta_em).length, agora_em_risco: L.filter((x) => x.nota >= 4).length,
        por_destino: L.reduce((a, x) => { if (x.destino) a[x.destino] = (a[x.destino] || 0) + 1; return a; }, {}),
        por_sinal: L.reduce((a, x) => { for (const s of x.sinais || []) a[s.nome] = (a[s.nome] || 0) + 1; return a; }, {}),
        por_quebra: L.reduce((a, x) => { if (x.quebra) a[x.quebra] = (a[x.quebra] || 0) + 1; return a; }, {}),
        ultima_leitura: L.reduce((a, x) => (x.em > a ? x.em : a), '') };
      // 08/12/2026: MENSAGENS (o que sairia de fato): 1 por pessoa, juntando tudo o que e dela — vendedor: a dele; supervisor: 1 com os
      //   vendedores dele que repetem; gerente: 1 por filial com o que o supervisor ja recebeu e nao mudou
      // ESCADA (08/12): mensagens do dia = toques. Vendedor: 1 por toque. Supervisor: 1 por toque, juntando os vendedores dele. Gerente: 1 resumo por filial.
      const sup = new Map(), ger = new Map(); let mv = 0;
      for (const x of L) { const e = x.escada || {}; mv += Number(e.tv) || 0; const ks = x.filial + '|' + (x.sup || '?'); sup.set(ks, Math.max(sup.get(ks) || 0, Number(e.ts) || 0)); ger.set(x.filial, Math.max(ger.get(x.filial) || 0, Number(e.tg) || 0)); }
      const ms = [...sup.values()].reduce((a, n) => a + n, 0), mg = [...ger.values()].reduce((a, n) => a + n, 0);
      resumo.mensagens = { vendedor: mv, supervisor: ms, gerente: mg, total: mv + ms + mg };
      resumo.escada = L.reduce((a, x) => { const n = (x.escada || {}).nivel; if (n) a[n] = (a[n] || 0) + 1; return a; }, {});
      return j({ dia, filial: fil, resumo, vendedores: L });
    }
    if (p('todas')) { const out = {}; for (const f of FILIAIS) { try { const r = await rodaCerebro(env, { filial: f }); out[f] = { vendedores: (r.vendedores || []).length, em_risco: (r.vendedores || []).filter((x) => x.nota >= 4).length, aviso: r.aviso || r.erro_gravar || null }; } catch (e) { out[f] = { erro: String(e && e.message || e).slice(0, 150) }; } } return j(out); }
    if (p('filial')) { const r = await rodaCerebro(env, { filial: p('filial'), grava: p('grava') !== '0' }); return j(r); }
    return j({ erro: 'use ?filial=X, ?todas=1, ?ler=1 ou ?avaliar=AAAA-MM-DD' }, 400);
  } catch (e) { return j({ erro: String(e && e.message || e).slice(0, 300) }, 500); }
}
