// =========================================================================
// FATOS · functions/_lib/fatos/devolucao.js  (Sprint 2 tri-fonte, 28/11/2026)
// Devoluções com motivo, nota e produto.
//   R$ oficial por motivo: GEROT `gerot_devolucao_motivo(_vend)` (verdade contábil).
//   Nota, itens e "não pediu": Partner `ceven_api_devolucoes(_itens)`.
// Só lê o D1. Nunca inventa: sem fonte, o campo volta null / lista vazia.
// =========================================================================
import { hojeBRT } from './dias.js';

async function todos(db, sql, ...b) {
  try { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; } catch { return []; }
}
const F = (f) => String(f || '').toUpperCase().replace(/1$/, '').slice(0, 3);

/** Devoluções do mês: motivos (GEROT, R$ oficial) + notas e produtos (Partner). Escopo: filial e/ou vendedor. */
export async function devolucoesMes(db, { filial = null, vendedor = null, mes = hojeBRT().slice(0, 7), limiteNotas = 20 } = {}) {
  if (!db) return null;
  const f = filial ? F(filial) : null, v = vendedor != null ? String(Number(vendedor) || vendedor) : null;
  const wG = ['mes = ?'], bG = [mes];
  if (f) { wG.push('filial = ?'); bG.push(f); }
  const tabG = v ? 'gerot_devolucao_motivo_vend' : 'gerot_devolucao_motivo';
  if (v) { wG.push('rca = ?'); bG.push(v); }
  const ini = mes + '-01', fim = mes + '-31';
  const wP = ['dia BETWEEN ? AND ?'], bP = [ini, fim];
  if (f) { wP.push('UPPER(filial) = ?'); bP.push(f); }
  if (v) { wP.push('vendedor_id = ?'); bP.push(v); }
  const [motivos, notas] = await Promise.all([
    todos(db, `SELECT motivo, SUM(valor) valor, SUM(clientes) clientes FROM ${tabG} WHERE ${wG.join(' AND ')} GROUP BY motivo ORDER BY valor DESC`, ...bG),
    todos(db, `SELECT filial, numero_nota, dia, vendedor_id, codigo_cliente, valor_total, motivo_principal, nao_pediu, qtd_itens FROM ceven_api_devolucoes WHERE ${wP.join(' AND ')} ORDER BY valor_total DESC LIMIT ?`, ...bP, limiteNotas),
  ]);
  const totalGerot = motivos.length ? motivos.reduce((t, m) => t + (Number(m.valor) || 0), 0) : null;
  return {
    mes, filial: f, vendedor: v,
    total_gerot: totalGerot,               // R$ oficial; null = GEROT sem dado
    motivos,                               // [{motivo, valor, clientes}]
    notas,                                 // maiores notas (Partner)
    fontes: { gerot: motivos.length > 0, partner: notas.length > 0 },
  };
}

/** Itens (produtos) de uma nota de devolução. */
export async function itensDevolucao(db, { filial, nota }) {
  if (!db || !filial || !nota) return [];
  return todos(db, 'SELECT codigo_produto, descricao, fornecedor, quantidade, valor, motivo, nao_pediu FROM ceven_api_devolucoes_itens WHERE UPPER(filial) = ? AND numero_nota = ? ORDER BY valor DESC', F(filial), String(nota));
}

/** Produtos mais devolvidos no mês (Partner). */
export async function produtosMaisDevolvidos(db, { filial = null, vendedor = null, mes = hojeBRT().slice(0, 7), limite = 10 } = {}) {
  if (!db) return [];
  const w = ['i.dia BETWEEN ? AND ?'], b = [mes + '-01', mes + '-31'];
  if (filial) { w.push('UPPER(i.filial) = ?'); b.push(F(filial)); }
  if (vendedor != null) { w.push('d.vendedor_id = ?'); b.push(String(vendedor)); }
  return todos(db, `SELECT i.codigo_produto, MAX(i.descricao) descricao, MAX(i.fornecedor) fornecedor, SUM(i.quantidade) quantidade, SUM(i.valor) valor, COUNT(DISTINCT i.numero_nota) notas
      FROM ceven_api_devolucoes_itens i LEFT JOIN ceven_api_devolucoes d ON d.filial = i.filial AND d.numero_nota = i.numero_nota
     WHERE ${w.join(' AND ')} GROUP BY i.codigo_produto ORDER BY valor DESC LIMIT ?`, ...b, limite);
}
