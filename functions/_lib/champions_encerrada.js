// =========================================================================
// FICHA: functions/_lib/champions_encerrada.js   (Vitorio, 18/12/2026: "a champions nao volta pro ar... ninguem vai ter acesso a nada de champions...
//   tudo vai estar em apenas um link dentro do Jota... e tambem o jota nao responde mais nada sobre a champions")
// Trava: config_flags 'champions_encerrada' = 'on' ou 'AAAA-MM-DD HH:MM' (liga sozinha nessa hora de Brasilia). Encerramento: 18/12/2026 18h00 (Brasilia).
//   - telas e dados da Champions so com a senha extra do Vitorio (config_flags 'champions_senha'; cookie champ_ok) — ver functions/_middleware.js;
//   - TV/Matriz: /api/tv-lances devolve zero lances e nao grava (a ronda de vendas segue);
//   - cron-lances nao gera lance;
//   - JOTA: pergunta sobre Champions recebe MSG_ENCERRADA.
// =========================================================================
let CACHE = { em: 0, v: false };
export async function championsEncerrada(db) {
  if (Date.now() - CACHE.em < 60000) return CACHE.v;
  let v = false;
  try { const r = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'champions_encerrada'").first(); const x = String((r && r.valor) || '').trim(); const agoraSP = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' '); v = x.toLowerCase() === 'on' || (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(x) && agoraSP >= x); } catch (e) { v = CACHE.v; }
  CACHE = { em: Date.now(), v };
  return v;
}
export const RE_CHAMPIONS = /CHAMPION|\bLIGA\b|PLACAR|CLASSIFICA|\bGOL(S|EADA)?\b|\bLANCES?\b|ARTILHEIR|BRASILEIR[AÃ]O|PONTUA[CÇ][AÃ]O DA|MINHA POSI[CÇ][AÃ]O|\bP[OÓ]DIO\b|CAMPE[AÃ]O|PREMIA[CÇ][AÃ]O DA/;
export const MSG_ENCERRADA = [
  '🏆 *Champions Triunfante 2026 — encerrada!*',
  '',
  'Muito obrigado pela participação e pela garra em cada jogo. Foi uma temporada incrível! 🔴⚪',
  '',
  'Os resultados estão sendo apurados e serão divulgados pela Diretoria.',
  '',
  'Em 2027 tem mais! ⚽',
].join('\n');
export async function marcaChamp(senha) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('champ|' + String(senha || '')));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// 18/12/2026: as APIs que o gerador da tabela le (brasileirao-lances, liga-as) trancam so depois da geracao final ('champions_api_trava', mesma forma)
export async function apiTrancada(db) {
  try { const r = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'champions_api_trava'").first(); const x = String((r && r.valor) || '').trim();
    const agoraSP = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' '); return x.toLowerCase() === 'on' || (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(x) && agoraSP >= x); } catch (e) { return true; }
}
