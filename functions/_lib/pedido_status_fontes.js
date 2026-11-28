// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/pedido_status_fontes.js
// O QUE É: Alimenta pedido_status (linha do tempo de cada pedido) pela
//   união Tri-Fonte (Clube pedido ∪ CEVEN Partner API pedidos) × GEROT:
//   - Clube traz pedido_winthor, tipo_bloqueio, excluido, operacao.
//   - CEVEN Partner API adiciona pedidos Winthor diretos (Televendas / Vtex
//     Mondelez / loja) ausentes no Clube e fornece status atual do ERP.
//   - GEROT fecha FATURADO (gerot_pedido) e BLOQUEADO/LIBERADO/MONTADO
//     (gerot_carteira). Zero leitura de varredura_central_rca.
// =========================================================================
import { garanteTabelasPedido } from './pedido_status.js';

const statusDe = (c, ger, partnerStatus) => {
  if (ger.fat) return 'FATURADO';
  if (ger.sit) {
    const s = ger.sit.toUpperCase();
    if (s.startsWith('BLOQUEADO')) return 'BLOQUEADO';
    if (s.startsWith('LIBERADO')) return 'LIBERADO';
    if (s.startsWith('MONTADO')) return 'MONTADO';
    return 'EM_CARTEIRA';
  }
  if (partnerStatus) {
    const ps = String(partnerStatus).toUpperCase();
    if (ps.includes('FATURAD')) return 'FATURADO';
    if (ps.includes('BLOQUEAD')) return 'BLOQUEADO';
    if (ps.includes('MONTAD')) return 'MONTADO';
    if (ps.includes('LIBERAD')) return 'LIBERADO';
    if (ps.includes('CANCEL')) return 'CANCELADO';
  }
  if (/RECUSAD/i.test(c.tipo_bloqueio || '')) return 'RECUSADO_WINTHOR';
  return 'AGUARDANDO_WINTHOR';
};

export async function sincronizaPedidoStatus(env, desde) {
  const db = env.DB;
  if (!db) return { ok: false };
  await garanteTabelasPedido(env);

  let C = [];
  try {
    C = (
      await db
        .prepare(
          `SELECT UPPER(filial) AS filial, rca, pedido, pedido_winthor, cliente, total, tipo_bloqueio, dia
             FROM clube_pedido
            WHERE dia >= ?
              AND COALESCE(UPPER(excluido), '') NOT IN ('SIM', 'S', '1')
              AND COALESCE(UPPER(operacao), '') NOT LIKE '%BONIF%'`
        )
        .bind(desde)
        .all()
    ).results || [];
  } catch {
    try {
      C = (await db.prepare('SELECT UPPER(filial) AS filial, rca, pedido, pedido_winthor, cliente, total, tipo_bloqueio, dia FROM clube_pedido WHERE dia >= ?').bind(desde).all()).results || [];
    } catch {
      C = [];
    }
  }

  let P = [];
  try {
    P = (
      await db
        .prepare(
          `SELECT UPPER(filial) AS filial, numero, dia, vendedor_id AS rca, codigo_cliente AS cliente, valor_digitado AS total, status, motivo_bloqueio
             FROM ceven_api_pedidos
            WHERE dia >= ? AND COALESCE(UPPER(status), '') NOT LIKE '%CANCEL%'`
        )
        .bind(desde)
        .all()
    ).results || [];
  } catch {
    P = [];
  }

  if (!C.length && !P.length) return { ok: true, pedidos: 0 };

  const numClube = (c) => (c.pedido_winthor && Number(c.pedido_winthor) > 0 ? String(c.pedido_winthor) : String(c.pedido));
  const partnerPorChave = new Map();
  for (const p of P) {
    partnerPorChave.set(`${p.filial}|${String(p.numero).trim()}`, p);
  }

  // Uniao disjunta A (Clube) ∪ B (Winthor direto Partner API)
  const uniao = [];
  const cobertos = new Set();
  for (const c of C) {
    const n = numClube(c);
    const kp = `${c.filial}|${n}`;
    cobertos.add(kp);
    if (c.pedido) cobertos.add(`${c.filial}|${String(c.pedido).trim()}`);
    const pp = partnerPorChave.get(kp);
    uniao.push({
      filial: c.filial,
      rca: c.rca,
      num: n,
      cliente: c.cliente,
      dia: c.dia,
      total: Number(c.total) || (pp ? Number(pp.total) || null : null),
      tipo_bloqueio: c.tipo_bloqueio || (pp && pp.motivo_bloqueio) || null,
      partnerStatus: pp ? pp.status : null,
    });
  }
  for (const p of P) {
    const n = String(p.numero || '').trim();
    if (!n || cobertos.has(`${p.filial}|${n}`)) continue;
    uniao.push({
      filial: p.filial,
      rca: p.rca,
      num: n,
      cliente: p.cliente,
      dia: p.dia,
      total: Number(p.total) || null,
      tipo_bloqueio: p.motivo_bloqueio || null,
      partnerStatus: p.status || null,
    });
  }

  const nums = [...new Set(uniao.map((u) => u.num))];
  const ger = new Map();
  const ant = new Map();
  for (let i = 0; i < nums.length; i += 90) {
    const lote = nums.slice(i, i + 90);
    const q = lote.map(() => '?').join(',');
    const [{ results: F }, { results: K }, { results: A }] = await Promise.all([
      db.prepare(`SELECT UPPER(filial) AS filial, pedido, SUM(COALESCE(fat_liq, json_extract(dados, '$."Faturado líquido (R$)"'))) AS fat, MAX(nf) AS nf FROM gerot_pedido WHERE pedido IN (${q}) AND nf <> '' GROUP BY UPPER(filial), pedido`).bind(...lote).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT UPPER(filial) AS filial, pedido, situacao FROM gerot_carteira WHERE pedido IN (${q})`).bind(...lote).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT num, status, valor FROM pedido_status WHERE num IN (${q})`).bind(...lote).all().catch(() => ({ results: [] })),
    ]);
    for (const r of F || []) if (Number(r.fat) > 0) ger.set(r.filial + '|' + r.pedido, { ...(ger.get(r.filial + '|' + r.pedido) || {}), fat: true });
    for (const r of K || []) ger.set(r.filial + '|' + r.pedido, { ...(ger.get(r.filial + '|' + r.pedido) || {}), sit: r.situacao });
    for (const r of A || []) ant.set(r.num, r);
  }

  const agora = new Date().toISOString();
  const st = [];
  for (const u of uniao) {
    const n = u.num;
    const s = statusDe(u, ger.get(u.filial + '|' + n) || {}, u.partnerStatus);
    const a = ant.get(n);
    const v = u.total;
    if (a && a.status === s && Number(a.valor || 0) === Number(v || 0)) continue;
    st.push(
      db.prepare(
        `INSERT INTO pedido_status (num, filial, rca, id_cliente, data_pedido, status, valor, final, primeiro_em, atualizado_em, rechecado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (num) DO UPDATE SET
           status = excluded.status,
           valor = COALESCE(excluded.valor, pedido_status.valor),
           final = excluded.final,
           rechecado_em = excluded.rechecado_em,
           atualizado_em = CASE WHEN pedido_status.status = excluded.status THEN pedido_status.atualizado_em ELSE excluded.atualizado_em END`
      ).bind(n, String(u.filial), String(u.rca || ''), String(u.cliente || ''), String(u.dia), s, v, s === 'FATURADO' ? 1 : 0, agora, agora, agora)
    );
    if (!a || a.status !== s) {
      st.push(db.prepare('INSERT OR IGNORE INTO pedido_status_hist (num, status, visto_em) VALUES (?, ?, ?)').bind(n, s, agora));
    }
  }
  for (let i = 0; i < st.length; i += 80) await db.batch(st.slice(i, i + 80));
  return { ok: true, pedidos: uniao.length, gravados: st.length };
}
