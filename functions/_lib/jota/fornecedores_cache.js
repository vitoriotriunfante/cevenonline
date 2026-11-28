// =========================================================================
// FICHA: functions/_lib/jota/fornecedores_cache.js  (28/11/2026)
// Lista de nomes de fornecedor do GEROT (json 'Fornecedor' de gerot_vendas desde janeiro), guardada em memória por 10 min.
// Motivo (D1 insights 28/11): a mesma consulta rodava 1.270 vezes/dia (213 s de banco, 32 mi de linhas) — 1 por pergunta do JOTA.
// A lista muda no máximo a cada carga do GEROT (~2 h). Mesma consulta e mesmo resultado; só não repete.
// =========================================================================
let cache = { em: 0, chave: '', nomes: null };
export async function nomesFornecedores(db, desdeMes) {
  if (cache.nomes && cache.chave === desdeMes && Date.now() - cache.em < 600000) return cache.nomes;
  const { results } = await db.prepare("SELECT DISTINCT json_extract(dados,'$.Fornecedor') n FROM gerot_vendas WHERE mes >= ?").bind(desdeMes).all();
  cache = { em: Date.now(), chave: desdeMes, nomes: (results || []).map((x) => x.n).filter(Boolean) };
  return cache.nomes;
}
