// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/liga_pausa.js   (02/01/2027, Vitorio: "nos nao teremos liga... pode pausar... vamos continuar com as tvs mostrando venda")
// O QUE É: chave ÚNICA que pausa as rotinas automáticas da Liga. config_flags 'champions_encerrada' preenchida = pausada; 'off' ou sem a chave = ligada.
//   Pausa só a rodada automática (lances, ações especiais, Bola Cheia, fechamento, Semana Invicta). Consulta ao histórico e chamada manual por dia continuam.
//   Falha ao ler a chave = segue como ligada (nunca pausa por erro de banco).
// =========================================================================
export async function ligaPausada(env) {
  try { const f = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'champions_encerrada'").first(); return !!(f && f.valor && f.valor !== 'off'); } catch (e) { return false; }
}
