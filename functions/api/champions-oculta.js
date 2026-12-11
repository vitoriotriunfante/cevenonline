// =========================================================================
// FICHA DO ARQUIVO: functions/api/champions-oculta.js   (GET)
// O QUE E: diz para as telas (Champions /championstriunfante e TV) se o PLACAR SECRETO esta ligado.
//   Vitorio, 11/12/2026: "na segunda (14/12) amanhece tudo oculto para supervisores e vendedores; gerentes e o ranking entre filiais
//   continuam vendo". Fonte: config_flags 'champions_oculta' = 'AAAA-MM-DD' (a partir desse dia, horario de Brasilia); vazio/'off' = aberto.
//   Mesma regra do WhatsApp/JOTA (public/regras.js placarOcultoAtivo/ocultaPlacar).
// =========================================================================
import R from '../../public/regras.js';

export async function onRequestGet({ env }) {
  let desde = null;
  try { const fl = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'champions_oculta'").first(); desde = fl ? String(fl.valor || '') : null; } catch (e) {}
  const oculta = R.placarOcultoAtivo(desde, R.hojeSP());
  return new Response(JSON.stringify({ oculta, desde: desde || null, hoje: R.hojeSP() }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' }
  });
}
