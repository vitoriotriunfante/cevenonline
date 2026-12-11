// GET /api/universo — a regra única de contagem de pessoas (functions/_lib/universo.js). Finalidade: toda tela mostra o mesmo número com a mesma legenda.
import { exigeSenhaEquipe } from '../_lib/senha_equipe.js';
import { universo } from '../_lib/universo.js';
const CORS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
export async function onRequestGet({ request, env }) {
  const negado = await exigeSenhaEquipe(request, env, CORS); if (negado) return negado;
  const u = await universo(env, { fresco: new URL(request.url).searchParams.get('fresco') === '1' });
  return new Response(JSON.stringify({ ok: true, ...u }), { headers: CORS });
}
