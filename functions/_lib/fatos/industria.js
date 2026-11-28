// =========================================================================
// FATOS · functions/_lib/fatos/industria.js  (Sprint 2 tri-fonte, 28/11/2026)
// Venda de HOJE por indústria (fornecedor).
//   Primária: Clube `clube_fornecedor_dia` (relatorioVenda > Fornecedores, ao vivo).
//   Soma: Partner `ceven_api_pedidos_itens` dos pedidos Winthor DIRETO (sem vínculo
//   `pedido_winthor` no Clube) — Televendas / Vtex, sem duplicar pedido do Clube.
// O mês (R$ oficial) continua no GEROT: vendasFornecedorGerot em fatos/kpis.js.
// Só lê o D1. Nunca inventa.
// =========================================================================
import { hojeBRT } from './dias.js';

async function todos(db, sql, ...b) {
  try { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; } catch { return []; }
}
const F = (f) => String(f || '').toUpperCase().replace(/1$/, '').slice(0, 3);
const norm = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim();

export async function vendaIndustriaHoje(db, { filial = null, fornecedor = null, dia = hojeBRT() } = {}) {
  if (!db) return null;
  const f = filial ? F(filial) : null, alvo = fornecedor ? norm(fornecedor) : null;
  const wC = ['dia = ?'], bC = [dia];
  if (f) { wC.push('UPPER(filial) = ?'); bC.push(f); }
  const wP = ['i.dia = ?'], bP = [dia];
  if (f) { wP.push('UPPER(i.filial) = ?'); bP.push(f); }
  const [clube, direto, lido] = await Promise.all([
    todos(db, `SELECT fornecedor, SUM(venda) venda, SUM(positivacao) positivacao, MAX(skus_vendidos) skus FROM clube_fornecedor_dia WHERE ${wC.join(' AND ')} GROUP BY fornecedor`, ...bC),
    todos(db, `SELECT i.fornecedor, SUM(i.valor) venda, COUNT(DISTINCT p.codigo_cliente) clientes, COUNT(DISTINCT i.codigo_produto) skus
        FROM ceven_api_pedidos_itens i JOIN ceven_api_pedidos p ON p.filial = i.filial AND p.numero = i.numero
       WHERE ${wP.join(' AND ')}
         AND NOT EXISTS (SELECT 1 FROM clube_pedido c WHERE UPPER(c.filial) = UPPER(i.filial) AND c.dia = i.dia AND c.pedido_winthor = i.numero)
       GROUP BY i.fornecedor`, ...bP),
    todos(db, `SELECT MAX(lido_em) em FROM clube_fornecedor_dia WHERE ${wC.join(' AND ')}`, ...bC),
  ]);
  const mapa = new Map();
  const pega = (nome) => { const k = norm(nome); if (!mapa.has(k)) mapa.set(k, { fornecedor: nome, venda_clube: null, positivacao_clube: null, venda_winthor_direto: null, clientes_winthor_direto: null }); return mapa.get(k); };
  for (const c of clube) { const x = pega(c.fornecedor); x.venda_clube = Number(c.venda) || 0; x.positivacao_clube = c.positivacao == null ? null : Number(c.positivacao); }
  for (const d of direto) { const x = pega(d.fornecedor); x.venda_winthor_direto = Number(d.venda) || 0; x.clientes_winthor_direto = Number(d.clientes) || 0; }
  let linhas = [...mapa.values()].map((x) => ({ ...x, venda_total: (x.venda_clube ?? 0) + (x.venda_winthor_direto ?? 0) }));
  if (alvo) linhas = linhas.filter((x) => norm(x.fornecedor).includes(alvo));
  linhas.sort((a, b) => b.venda_total - a.venda_total);
  return {
    dia, filial: f,
    linhas,
    // positivação NÃO soma Clube + Winthor direto (o mesmo cliente pode estar nos dois); vai separada
    fontes: { clube: clube.length > 0, clube_lido_em: (lido[0] && lido[0].em) || null, partner_direto: direto.length > 0 },
  };
}
