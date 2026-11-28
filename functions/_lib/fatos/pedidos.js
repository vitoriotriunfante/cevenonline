// =========================================================================
// FATOS · functions/_lib/fatos/pedidos.js  (Sprint 2 tri-fonte, 28/11/2026)
// Itens, cortes e status de um pedido; pedidos do dia por vendedor/cliente.
//   Partner `ceven_api_pedidos` + `ceven_api_pedidos_itens` (itens/cortes, Winthor direto)
//   ∪ Clube `clube_pedido` (digitado no app). Status final pela precedência da
//   ARQUITETURA_TRIFONTE_MASTER §2 #6: FATURADO (GEROT) > status Partner > Clube.
// Só lê o D1. Nunca inventa: campo sem fonte volta null.
// Número do pedido só é único DENTRO da filial (feedback: pedido não prova vendedor).
// =========================================================================
import { hojeBRT } from './dias.js';

async function todos(db, sql, ...b) {
  try { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; } catch { return []; }
}
const F = (f) => String(f || '').toUpperCase().replace(/1$/, '').slice(0, 3);
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Um pedido com itens e cortes. Exige filial (número só é único na filial). */
export async function pedidoDetalhado(db, { filial, numero }) {
  if (!db || !filial || !numero) return null;
  const f = F(filial), n = String(numero).trim();
  const [cab, itens, ger, clube] = await Promise.all([
    todos(db, 'SELECT * FROM ceven_api_pedidos WHERE UPPER(filial) = ? AND numero = ? LIMIT 1', f, n),
    todos(db, 'SELECT codigo_produto, descricao, fornecedor, marca_propria, qt_pedida, qt_faturada, qt_cortada, valor, motivo_corte FROM ceven_api_pedidos_itens WHERE UPPER(filial) = ? AND numero = ? ORDER BY valor DESC', f, n),
    todos(db, 'SELECT nf, json_extract(dados, '$."Faturado líquido (R$)"') AS fat_liq, json_extract(dados, '$."Cortes total (R$)"') AS corte FROM gerot_pedido WHERE filial = ? AND pedido = ? LIMIT 5', f, n),
    todos(db, 'SELECT dia, rca, cliente, total, tipo_bloqueio, sincronizado, operacao FROM clube_pedido WHERE UPPER(filial) = ? AND (pedido = ? OR pedido_winthor = ?) LIMIT 1', f, n, n),
  ]);
  if (!cab.length && !itens.length && !ger.length && !clube.length) return null;
  const c = cab[0] || {}, cl = clube[0] || {}, g = ger[0] || null;
  const faturado = ger.some((x) => x.nf);
  const cortes = itens.filter((i) => Number(i.qt_cortada) > 0);
  return {
    filial: f, numero: n,
    dia: c.dia || cl.dia || null,
    vendedor_id: c.vendedor_id || cl.rca || null,
    cliente: c.codigo_cliente || cl.cliente || null,
    cnpj: c.cnpj || null,
    valor_digitado: num(c.valor_digitado) ?? num(cl.total),
    valor_faturado: g ? num(g.fat_liq) : num(c.valor_faturado),
    status: faturado ? 'FATURADO' : (c.status || (cl.tipo_bloqueio ? 'BLOQUEADO' : cl.sincronizado === 'Não' ? 'AGUARDANDO_WINTHOR' : null)),
    motivo_bloqueio: c.motivo_bloqueio || cl.tipo_bloqueio || null,
    nf: g ? g.nf : null,
    itens: itens.map((i) => ({ ...i, qt_pedida: num(i.qt_pedida), qt_faturada: num(i.qt_faturada), qt_cortada: num(i.qt_cortada), valor: num(i.valor) })),
    // corte em R$: o do GEROT (oficial); sem GEROT, só a contagem de itens cortados (não estima valor)
    cortes: { itens: cortes.length, valor_gerot: g ? num(g.corte) : null },
    fontes: { partner: !!cab.length, partner_itens: itens.length, gerot: !!ger.length, clube: !!clube.length },
  };
}

/** Pedidos de um dia (vendedor ou cliente), sem dupla contagem Clube × Partner (erp_key = filial|pedido). */
export async function pedidosDoDia(db, { filial, vendedor = null, cliente = null, dia = hojeBRT() }) {
  if (!db || !filial) return [];
  const f = F(filial);
  const w = ['UPPER(filial) = ?', 'dia = ?'], b = [f, dia];
  if (vendedor) { w.push('vendedor_id = ?'); b.push(String(vendedor)); }
  if (cliente) { w.push('codigo_cliente = ?'); b.push(String(cliente)); }
  const wc = ['UPPER(filial) = ?', 'dia = ?'], bc = [f, dia];
  if (vendedor) { wc.push('rca = ?'); bc.push(String(vendedor)); }
  if (cliente) { wc.push('cliente = ?'); bc.push(String(cliente)); }
  const [P, C] = await Promise.all([
    todos(db, `SELECT numero, vendedor_id, codigo_cliente, valor_digitado, status, qtd_itens, skus_distintos FROM ceven_api_pedidos WHERE ${w.join(' AND ')}`, ...b),
    todos(db, `SELECT pedido, pedido_winthor, rca, cliente, total, excluido, operacao FROM clube_pedido WHERE ${wc.join(' AND ')}`, ...bc),
  ]);
  const saida = [], vistos = new Set();
  for (const c of C) {
    if (String(c.excluido || '').toLowerCase().startsWith('s')) continue;
    if (c.operacao && String(c.operacao).toUpperCase() !== 'VENDA') continue; // bonificação/troca fora (§3)
    if (c.pedido_winthor) vistos.add(String(c.pedido_winthor));
    saida.push({ numero: c.pedido_winthor || c.pedido, vendedor_id: c.rca, cliente: c.cliente, valor: num(c.total), fonte: 'Clube' });
  }
  for (const p of P) {
    if (vistos.has(String(p.numero))) continue;
    saida.push({ numero: p.numero, vendedor_id: p.vendedor_id, cliente: p.codigo_cliente, valor: num(p.valor_digitado), status: p.status, itens: p.qtd_itens, fonte: 'CEVEN Partner (Winthor direto)' });
  }
  return saida;
}
