// =========================================================================
// FICHA: functions/_lib/gate_3way.js  (Sprint 2 tri-fonte, 28/11/2026)
// Batimento CEVEN Partner × Clube da Venda × GEROT (ARQUITETURA_TRIFONTE_MASTER §5).
//   X1  Clube × Partner — pedidos digitados HOJE por filial (tolerância 0,5%)
//   X2  Partner × GEROT — faturado de ONTEM por filial (tolerância 2%)
//   X4  GEROT × Partner — devoluções do mês por filial (tolerância 2%)
//   INT1 Fila Clube→Winthor: pedidos não sincronizados há mais de 2 h
//   P1  Partner: blocos do coletor com erro / sem sync recente
// Só lê o D1. Fonte sem dado = "sem_dado" (nunca reprova nem aprova no chute).
// =========================================================================
async function todos(db, sql, ...b) {
  try { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; } catch { return []; }
}
// diferenca sobre a fonte de REFERENCIA (1o lado: Clube no X1, GEROT no X2 e X4)
const pct = (ref, outro) => (ref ? Math.abs(ref - outro) / Math.abs(ref) * 100 : null);

function comparar(nome, tol, A, B, rotA, rotB) {
  const filiais = [...new Set([...A.keys(), ...B.keys()])].sort();
  const linhas = filiais.map((f) => {
    const a = A.has(f) ? A.get(f) : null, b = B.has(f) ? B.get(f) : null;
    // lado zerado/ausente = sem dado daquela fonte (ex.: Partner nao traz valor_faturado nesta versao), nunca 'divergente'
    if (a == null || b == null || !a || !b) return { filial: f, [rotA]: a, [rotB]: b, dif_pct: null, status: 'sem_dado' };
    const d = pct(a, b);
    return { filial: f, [rotA]: Math.round(a * 100) / 100, [rotB]: Math.round(b * 100) / 100, dif_pct: d == null ? null : Math.round(d * 100) / 100, status: d != null && d <= tol ? 'ok' : 'divergente' };
  });
  const st = linhas.some((l) => l.status === 'divergente') ? 'divergente' : linhas.length && linhas.every((l) => l.status === 'ok') ? 'ok' : linhas.some((l) => l.status === 'ok') ? 'parcial' : 'sem_dado';
  return { teste: nome, tolerancia_pct: tol, status: st, linhas };
}
function x1bPosLiberacao(A, B) {
  const filiais = [...new Set([...A.keys(), ...B.keys()])].sort();
  const linhas = filiais.map((f) => {
    const a = A.has(f) ? A.get(f) : null, b = B.has(f) ? B.get(f) : null;
    if (a == null || b == null || !a || !b) return { filial: f, clube: a, partner: b, corte_rs: null, corte_pct: null, status: 'sem_dado' };
    const corteRs = Math.round((a - b) * 100) / 100;
    const cortePct = Math.round(((a - b) / a) * 10000) / 100;
    return {
      filial: f,
      clube: Math.round(a * 100) / 100,
      partner: Math.round(b * 100) / 100,
      corte_rs: corteRs,
      corte_pct: cortePct,
      status: b > a * 1.005 ? 'divergente' : 'ok',
    };
  });
  const st = linhas.some((l) => l.status === 'divergente') ? 'divergente' : linhas.length && linhas.every((l) => l.status === 'ok') ? 'ok' : linhas.some((l) => l.status === 'ok') ? 'parcial' : 'sem_dado';
  return { teste: 'X1b Cortes/bonificações pós-liberação (LIBERADO/MONTADO/FATURADO)', tolerancia_pct: 0.5, status: st, linhas };
}
const mapa = (rows) => new Map(rows.filter((r) => r.f && String(r.f).trim()).map((r) => [String(r.f).toUpperCase(), Number(r.v) || 0]));
let memGate = { chave: '', exp: 0, val: null };

export async function gate3way(db, { dia, ontem, mes }) {
  if (!db) return null;
  const chave = `${dia}|${ontem}|${mes}`;
  if (memGate.val && memGate.chave === chave && Date.now() < memGate.exp) return memGate.val;
  try {
    const rowC = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'cache_gate_3way'").first();
    if (rowC && rowC.valor) {
      const pC = JSON.parse(rowC.valor);
      if (pC && pC.chave === chave && pC.val && (Date.now() - Number(pC.ts || 0)) < 300000) {
        memGate = { chave, exp: Number(pC.ts) + 300000, val: pC.val };
        return pC.val;
      }
    }
  } catch (e) {}
  const [joinX1, partnerOntem, gerotOntem, devG, devP, fila, cursor] = await Promise.all([
    todos(db, `SELECT UPPER(c.filial) f,
        SUM(CASE WHEN UPPER(COALESCE(p.status,'')) IN ('BLOQUEADO','PENDENTE') THEN c.total ELSE 0 END) c_pre,
        SUM(CASE WHEN UPPER(COALESCE(p.status,'')) IN ('BLOQUEADO','PENDENTE') THEN p.valor_digitado ELSE 0 END) p_pre,
        SUM(CASE WHEN UPPER(COALESCE(p.status,'')) IN ('LIBERADO','MONTADO','FATURADO') THEN c.total ELSE 0 END) c_pos,
        SUM(CASE WHEN UPPER(COALESCE(p.status,'')) IN ('LIBERADO','MONTADO','FATURADO') THEN p.valor_digitado ELSE 0 END) p_pos
      FROM clube_pedido c
      INNER JOIN ceven_api_pedidos p
        ON p.filial = c.filial AND p.numero = c.pedido_winthor AND p.dia = c.dia
      WHERE c.dia = ?
        AND COALESCE(c.excluido,'') NOT LIKE 'S%'
        AND COALESCE(c.operacao,'VENDA') = 'VENDA'
      GROUP BY c.filial`, dia),
    todos(db, 'SELECT UPPER(filial) f, SUM(valor_faturado) v FROM ceven_api_pedidos WHERE dia = ? AND valor_faturado IS NOT NULL GROUP BY 1', ontem),
    todos(db, "SELECT filial f, json_extract(dados, '$.\"Faturado Dia (R$)\"') v FROM gerot_filial_dia WHERE data = ? AND json_extract(dados, '$.\"Faturado Dia (R$)\"') IS NOT NULL", ontem),
    todos(db, 'SELECT filial f, SUM(valor) v FROM gerot_devolucao_motivo WHERE mes = ? GROUP BY 1', mes),
    todos(db, 'SELECT UPPER(filial) f, SUM(valor_total) v FROM ceven_api_devolucoes WHERE dia BETWEEN ? AND ? GROUP BY 1', mes + '-01', mes + '-31'),
    todos(db, "SELECT UPPER(filial) f, COUNT(*) n, SUM(total) v FROM clube_pedido WHERE dia = ? AND sincronizado = 'Não' AND COALESCE(excluido,'') NOT LIKE 'S%' AND data_inicial IS NOT NULL AND (julianday('now') - julianday(replace(data_inicial,' ','T'))) * 24 > 5 GROUP BY 1", dia),
    todos(db, 'SELECT bloco, filial, ultimo_sync_em, status, linhas, erro FROM ceven_api_cursor'),
  ]);
  const clubePre = new Map(), partnerPre = new Map(), clubePos = new Map(), partnerPos = new Map();
  for (const r of joinX1) {
    const f = r.f && String(r.f).trim().toUpperCase();
    if (!f) continue;
    if (Number(r.c_pre) > 0) clubePre.set(f, Number(r.c_pre));
    if (Number(r.p_pre) > 0) partnerPre.set(f, Number(r.p_pre));
    if (Number(r.c_pos) > 0) clubePos.set(f, Number(r.c_pos));
    if (Number(r.p_pos) > 0) partnerPos.set(f, Number(r.p_pos));
  }
  // INT1: data_inicial vem em horário de Brasília; julianday('now') é UTC → 2 h de fila = 5 h de diferença (3 h de fuso).
  const filaTot = fila.reduce((t, r) => ({ n: t.n + (Number(r.n) || 0), v: t.v + (Number(r.v) || 0) }), { n: 0, v: 0 });
  const int1 = { teste: 'INT1 fila Clube→Winthor > 2h', status: filaTot.n >= 20 || filaTot.v >= 50000 ? 'critico' : filaTot.n ? 'atencao' : 'ok', pedidos: filaTot.n, valor: Math.round(filaTot.v * 100) / 100, por_filial: fila };
  const erros = cursor.filter((c) => c.status && !/^ok/i.test(c.status));
  const p1 = { teste: 'P1 coletor CEVEN Partner', status: !cursor.length ? 'sem_dado' : erros.length ? 'atencao' : 'ok', blocos: cursor.length, com_erro: erros.map((e) => ({ bloco: e.bloco, filial: e.filial, erro: String(e.erro || '').slice(0, 160) })), ultimo_sync: cursor.map((c) => c.ultimo_sync_em).filter(Boolean).sort().pop() || null };
  const testes = [
    comparar('X1 Clube × Partner pedidos hoje (pré-corte: BLOQUEADO/PENDENTE)', 0.5, clubePre, partnerPre, 'clube', 'partner'),
    x1bPosLiberacao(clubePos, partnerPos),
    comparar('X2 GEROT × Partner faturado ontem', 2, mapa(gerotOntem), mapa(partnerOntem), 'gerot', 'partner'),
    comparar('X4 GEROT × Partner devoluções do mês', 2, mapa(devG), mapa(devP), 'gerot', 'partner'),
    int1, p1,
  ];
  const ordem = { critico: 4, divergente: 3, atencao: 2, parcial: 1, ok: 0, sem_dado: 0 };
  const pior = testes.reduce((m, t) => (ordem[t.status] > ordem[m] ? t.status : m), 'ok');
  const out = { status: pior, testes };
  memGate = { chave, exp: Date.now() + 300000, val: out };
  try {
    await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('cache_gate_3way', ?)").bind(JSON.stringify({ chave, ts: Date.now(), val: out })).run();
  } catch (e) {}
  return out;
}
