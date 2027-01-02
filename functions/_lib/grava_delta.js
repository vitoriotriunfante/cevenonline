// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/grava_delta.js   (02/01/2027, auditoria de custo do D1)
// O QUE É: o jeito ÚNICO de gravar resumo no D1 sem pagar por linha que não mudou.
// POR QUÊ: o D1 cobra por linha gravada (e cada índice da tabela conta de novo). INSERT OR REPLACE e DELETE + INSERT regravam tudo,
//   mesmo igual. Aqui a linha só é gravada se algum campo de dado mudou; o carimbo de hora (em, updated_at) não conta como mudança.
// USO: db.prepare(sqlSoMudou('tabela', ['chave1', 'chave2'], ['chave1', 'chave2', 'valor', 'em'], ['em'])).bind(...)
// =========================================================================
// carimbos = colunas de hora: são gravadas junto quando a linha muda, mas sozinhas não fazem a linha ser regravada
export function conflitoSoMudou(tabela, pk, cols, carimbos = ['em']) {
  const resto = cols.filter((c) => !pk.includes(c)), dado = resto.filter((c) => !carimbos.includes(c));
  if (!dado.length) return `ON CONFLICT (${pk.join(', ')}) DO NOTHING`;
  return `ON CONFLICT (${pk.join(', ')}) DO UPDATE SET ${resto.map((c) => `${c} = excluded.${c}`).join(', ')}`
    + ` WHERE ${dado.map((c) => `${tabela}.${c} IS NOT excluded.${c}`).join(' OR ')}`;
}
export function sqlSoMudou(tabela, pk, cols, carimbos = ['em'], linhas = 1) {
  const v = '(' + cols.map(() => '?').join(',') + ')';
  return `INSERT INTO ${tabela} (${cols.join(', ')}) VALUES ${Array(linhas).fill(v).join(',')} ${conflitoSoMudou(tabela, pk, cols, carimbos)}`;
}

// Resumos do GEROT gravados por mês. chave = colunas da chave depois do mês, com o tamanho máximo gravado.
export const RESUMOS_GEROT = {
  cliven_resumo: { tabela: 'gerot_cliven_resumo', chave: [['filial', 10], ['cod_sup', 60], ['rca', 60]] },
  dre_mes: { tabela: 'gerot_dre_mes', chave: [['filial', 10], ['nivel', 20], ['cod', 60]] },
  histograma_margem: { tabela: 'gerot_histograma_margem', chave: [['filial', 10], ['tipo', 30], ['faixa', 40]] },
  rfv_resumo: { tabela: 'gerot_rfv_resumo', chave: [['filial', 10], ['sup_cod', 60], ['rca', 60], ['segmento', 40]] },
  pmi_mes: { tabela: 'gerot_pmi_mes', chave: [['filial', 10], ['nivel', 20], ['cod', 60]] },
  cadastro_clientes: { tabela: 'gerot_cadastro_clientes', chave: [['filial', 10], ['sup_cod', 60], ['rca', 60]] },
  recorrencia_faixas: { tabela: 'gerot_recorrencia_faixas', chave: [['filial', 10], ['sup_cod', 60], ['rca', 60], ['faixa', 30]] },
  campo_mes: { tabela: 'gerot_campo_mes', chave: [['filial', 10], ['nivel', 20], ['cod', 60], ['sup_cod', 60]] },
  devmotivo: { tabela: 'gerot_devolucao_motivo', chave: [['filial', 10], ['motivo', 80]] }
};
// Depois de gravar o resumo do mês, apaga só o que deixou de existir no GEROT. chaves = [[filial, ...], ...] na ordem de RESUMOS_GEROT.
export async function removerAusentes(db, nome, mes, chaves) {
  const c = RESUMOS_GEROT[nome];
  if (!c) throw new Error('resumo desconhecido: ' + nome);
  if (!Array.isArray(chaves) || !chaves.length) return 0;   // lista vazia = leitura falhou: nunca apagar o mês inteiro
  const vivos = chaves.map((k) => c.chave.map(([, n], i) => String(k[i] ?? '').slice(0, n)).join('|'));
  const r = await db.prepare(`DELETE FROM ${c.tabela} WHERE mes = ? AND (${c.chave.map(([n]) => n).join(" || '|' || ")}) NOT IN (SELECT value FROM json_each(?))`)
    .bind(mes, JSON.stringify(vivos)).run();
  return (r && r.meta && r.meta.changes) || 0;
}
