// =========================================================================
// FATOS · functions/_lib/fatos/campo.js  (Sprint 3 tri-fonte, 28/11/2026)
// Campo do dia pelo Clube da Venda Tier 2/3 (ARQUITETURA_TRIFONTE_MASTER §2 #12, #13, #15, #20):
//   tempo ocioso / início-término de rota (clube_atendimento_dia), KM (clube_km_dia),
//   alertas do aparelho (clube_alerta_aparelho), combos/verba (clube_combo_estoque),
//   carteira por dias sem visita (clube_carteira_cliente).
// Só lê o D1. Sem leitura do Clube = lista vazia / null (nunca estimado).
// =========================================================================
import { hojeBRT } from './dias.js';

async function todos(db, sql, ...b) {
  try { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; } catch { return []; }
}
const F = (f) => String(f || '').toUpperCase().replace(/1$/, '').slice(0, 3);
function escopo(alias, { filial, vendedor, sup }) {
  const w = [], b = [], p = alias ? alias + '.' : '';
  if (filial) { w.push(`UPPER(${p}filial) = ?`); b.push(F(filial)); }
  if (vendedor != null) { w.push(`${p}rca = ?`); b.push(String(vendedor)); }
  if (sup != null) { w.push(`${p}sup_cod = ?`); b.push(String(sup)); }
  return { w, b };
}

/** Atendimento + KM do dia por vendedor (tempo ocioso, início/término, km programado × percorrido). */
export async function campoDia(db, { filial = null, vendedor = null, sup = null, dia = hojeBRT() } = {}) {
  if (!db) return null;
  const e = escopo('a', { filial, vendedor, sup }), k = escopo('k', { filial, vendedor, sup });
  const [at, km] = await Promise.all([
    todos(db, `SELECT a.filial, a.rca, a.nome, a.sup_cod, a.roteiro, a.visitas_rota, a.rendimento, a.inicio_rota, a.termino_rota, a.tempo_ocioso, a.lido_em FROM clube_atendimento_dia a WHERE a.dia = ?${e.w.length ? ' AND ' + e.w.join(' AND ') : ''}`, dia, ...e.b),
    todos(db, `SELECT k.filial, k.rca, k.nome, k.km_programado, k.km_percorrido, k.km_diferenca, k.lido_em FROM clube_km_dia k WHERE k.dia = ?${k.w.length ? ' AND ' + k.w.join(' AND ') : ''}`, dia, ...k.b),
  ]);
  const m = new Map();
  for (const a of at) m.set(`${F(a.filial)}|${a.rca}`, { filial: F(a.filial), rca: a.rca, nome: a.nome, sup_cod: a.sup_cod, inicio_rota: a.inicio_rota, termino_rota: a.termino_rota, tempo_ocioso: a.tempo_ocioso, roteiro: a.roteiro, visitas_rota: a.visitas_rota, rendimento: a.rendimento, km_programado: null, km_percorrido: null, km_diferenca: null });
  for (const x of km) {
    const key = `${F(x.filial)}|${x.rca}`;
    const o = m.get(key) || { filial: F(x.filial), rca: x.rca, nome: x.nome };
    Object.assign(o, { km_programado: x.km_programado, km_percorrido: x.km_percorrido, km_diferenca: x.km_diferenca });
    m.set(key, o);
  }
  const lido = [...at, ...km].map((r) => r.lido_em).filter(Boolean).sort().pop() || null;
  return { dia, linhas: [...m.values()], lido_em: lido, tem_dado: m.size > 0 };
}

/** Alertas do aparelho no dia (GPS modificado, hora alterada, modo avião). Não altera nada contábil. */
export async function alertasAparelho(db, { filial = null, vendedor = null, dia = hojeBRT() } = {}) {
  if (!db) return [];
  const e = escopo('', { filial, vendedor });
  return todos(db, `SELECT filial, rca, nome, acao, descricao, data_hora FROM clube_alerta_aparelho WHERE dia = ?${e.w.length ? ' AND ' + e.w.join(' AND ') : ''} ORDER BY data_hora`, dia, ...e.b);
}

/** Combos ativos com verba e estoque (o mais recente lido no dia). */
export async function combosAtivos(db, { filial = null, vendedor = null, dia = hojeBRT() } = {}) {
  if (!db) return [];
  const e = escopo('', { filial, vendedor });
  return todos(db, `SELECT filial, rca, nome_rca, cod_combo, desc_combo, qtd_vendida, verba, estoque_inicial, estoque_atual FROM clube_combo_estoque WHERE dia = ?${e.w.length ? ' AND ' + e.w.join(' AND ') : ''} ORDER BY qtd_vendida DESC`, dia, ...e.b);
}

/** Carteira por dias sem visita (do Clube, com GPS). minDias: só quem está há pelo menos N dias sem visita. */
export async function carteiraSemVisita(db, { filial = null, vendedor = null, minDias = 30, limite = 50 } = {}) {
  if (!db) return [];
  const e = escopo('', { filial, vendedor });
  return todos(db, `SELECT filial, rca, cliente, fantasia, razao, cidade, bairro, dias_sem_visita, latitude, longitude, telefone, status FROM clube_carteira_cliente WHERE dias_sem_visita >= ?${e.w.length ? ' AND ' + e.w.join(' AND ') : ''} ORDER BY dias_sem_visita DESC LIMIT ?`, Number(minDias) || 0, ...e.b, Number(limite) || 50);
}

/** Estoque de um SKU no catálogo do Clube (código, descrição ou EAN). */
export async function estoqueSku(db, termo, limite = 10) {
  if (!db || !termo) return [];
  const t = String(termo).trim();
  if (/^\d{8,14}$/.test(t)) return todos(db, 'SELECT codigo, descricao, fornecedor, estoque, qtd_caixa, unidade, ean13, dun14, lido_em FROM clube_produto WHERE ean13 = ? OR dun14 = ? LIMIT ?', t, t, limite);
  if (/^\d{1,7}$/.test(t)) return todos(db, 'SELECT codigo, descricao, fornecedor, estoque, qtd_caixa, unidade, ean13, dun14, lido_em FROM clube_produto WHERE codigo = ? LIMIT ?', t, limite);
  return todos(db, 'SELECT codigo, descricao, fornecedor, estoque, qtd_caixa, unidade, ean13, dun14, lido_em FROM clube_produto WHERE UPPER(descricao) LIKE ? ORDER BY estoque DESC LIMIT ?', `%${t.toUpperCase()}%`, limite);
}
