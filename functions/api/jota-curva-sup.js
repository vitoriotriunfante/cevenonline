// =========================================================================
// FICHA DO ARQUIVO: functions/api/jota-curva-sup.js   (chave admin)
// O QUE É: ensaio e teste do envio do sprint de sabado (functions/_lib/monitoria/curva_sup_sprint.js).
//   GET ?fila=1            -> a fila (supervisores de varejo do pior para o melhor % da meta) e o que ja saiu hoje
//   GET ?ver=N             -> o texto que o N-esimo da fila receberia (nao envia)
//   GET ?teste=N           -> manda o texto do N-esimo para o numero de teste do Vitorio
// O envio de verdade e feito pelo relogio de 5 min (cron-ceven-partner) no dia do flag 'curva_sup_sprint'.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { filaCurvaSup, textoCurvaSup } from '../_lib/monitoria/curva_sup_sprint.js';
import { enviar } from '../_lib/jota/base.js';

const j = (x, s = 200) => new Response(JSON.stringify(x, null, 1), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function onRequestGet({ env, request }) {
  if (!(await chaveAdminOk(env, request))) return j({ erro: 'nao autorizado' }, 401);
  const u = new URL(request.url), fila = await filaCurvaSup(env);
  const ver = Number(u.searchParams.get('ver') || u.searchParams.get('teste') || 0);
  if (ver) {
    const x = fila[ver - 1]; if (!x) return j({ erro: 'fora da fila' }, 404);
    const texto = await textoCurvaSup(env, u.origin, x.c);
    let envio = null; if (u.searchParams.get('teste')) envio = await enviar(env, '5566996389884', `[TESTE: iria para ${x.c.filial} ${x.c.nome}]\n\n` + texto);
    return j({ para: x.c.nome, filial: x.c.filial, pct: x.pct, envio, texto });
  }
  let hoje = []; try { hoje = (await env.DB.prepare('SELECT * FROM curva_sup_envios ORDER BY em DESC LIMIT 60').all()).results; } catch (e) { /* ainda nao rodou */ }
  return j({ total: fila.length, fila: fila.map((x, i) => ({ ordem: i + 1, filial: x.c.filial, nome: x.c.nome, pct_meta_mes: x.pct })), enviados: hoje });
}
