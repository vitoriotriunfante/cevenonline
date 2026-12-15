// =========================================================================
// FICHA: functions/_lib/monitoria/laboratorio.js   (08/12/2026, Vitorio: "foco na inteligencia por tras do MONITOR.IA", "nivel NASA")
// O QUE E: o LABORATORIO do MONITOR.IA = a medicao que faltava para o agente aprender.
//   1) monitoria_lab_dia: por dia x filial x supervisor do experimento (braco T = recebe alerta, C = controle): visitas e visitas com pedido
//      (fato_visita, so varejo de rota). Grava SO o dia de hoje e o de ontem a cada atualizacao (upsert, poucas dezenas de linhas): o painel
//      deixa de varrer 430 mil linhas da fato_visita a cada abertura (era por isso que o placar T x C voltava vazio).
//   2) analise(): diferenca-em-diferencas (T depois - T antes) - (C depois - C antes) com a unidade de sorteio (o supervisor) como unidade de analise:
//      - teste de permutacao (re-sorteia os bracos entre os supervisores 2.000 vezes): p-valor bicaudal, sem supor distribuicao;
//      - intervalo de 90% por bootstrap dos supervisores;
//      - quantos dias uteis faltam, no ritmo atual, para o efeito observado ficar significativo (estimativa da variancia, rotulada como estimativa).
//   Nada aqui envia mensagem nem muda regra: so mede. Quem decide e o Vitorio (ou o agente, dentro dos limites que ele aprovar).
// =========================================================================
const PERIODO = 'dez26', INICIO = '2026-12-02', BASE_DESDE = '2026-11-26';

const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const menosDias = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);

export async function garanteLab(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS monitoria_lab_dia (periodo TEXT NOT NULL, dia TEXT NOT NULL, filial TEXT NOT NULL, sup_nome TEXT NOT NULL,
    braco TEXT NOT NULL, vis INTEGER, conv INTEGER, em TEXT, PRIMARY KEY (periodo, dia, filial, sup_nome))`).run();
}

// atualiza os dias [desde .. hoje]; sem 'desde' = ontem e hoje
export async function atualizaLab(db, { desde = null } = {}) {
  await garanteLab(db);
  const hoje = hojeSP(), de = desde || menosDias(hoje, 1), agora = new Date().toISOString();
  const r = await db.prepare(`WITH agg AS (
      SELECT dia, filial, UPPER(TRIM(sup_nome)) AS sn, SUM(visitou) AS vis,
             SUM(CASE WHEN visitou = 1 AND converteu = 1 THEN 1 ELSE 0 END) AS conv
        FROM fato_visita
       WHERE dia >= ? AND dia <= ?
       GROUP BY dia, filial, UPPER(TRIM(sup_nome))
    )
    INSERT INTO monitoria_lab_dia (periodo, dia, filial, sup_nome, braco, vis, conv, em)
    SELECT e.periodo, agg.dia, e.filial, e.sup_nome, e.braco, agg.vis, agg.conv, ?
      FROM monitoria_experimento e
      JOIN agg ON agg.filial = e.filial AND agg.sn = UPPER(TRIM(e.sup_nome))
     WHERE e.periodo = ?
    ON CONFLICT (periodo, dia, filial, sup_nome) DO UPDATE SET vis = excluded.vis, conv = excluded.conv, braco = excluded.braco, em = excluded.em
     WHERE monitoria_lab_dia.vis IS NOT excluded.vis OR monitoria_lab_dia.conv IS NOT excluded.conv OR monitoria_lab_dia.braco IS NOT excluded.braco`)
    .bind(de, hoje, agora, PERIODO).run();
  await db.prepare("INSERT INTO config_flags (chave, valor) VALUES ('monitoria_lab_em', ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor").bind(agora).run();
  return { de, ate: hoje, gravadas: (r.meta && r.meta.changes) || 0 };
}

// atualiza so se a ultima atualizacao tem mais de 'min' minutos (para chamar de qualquer tela sem custo)
export async function atualizaLabSeVelho(db, min = 60) {
  try {
    const f = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'monitoria_lab_em'").first();
    const vazio = !(await db.prepare('SELECT 1 FROM monitoria_lab_dia LIMIT 1').first().catch(() => null));
    if (vazio) return atualizaLab(db, { desde: BASE_DESDE });
    if (f && f.valor && Date.now() - Date.parse(f.valor) < min * 60e3) return { pulou: true };
    return atualizaLab(db);
  } catch (e) { try { await garanteLab(db); return atualizaLab(db, { desde: BASE_DESDE }); } catch (e2) { return { erro: String(e2 && e2.message || e2) }; } }
}

// gerador pseudo-aleatorio com semente (resultado reproduzivel: mesma base = mesmo p-valor)
const rng = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export async function analiseLab(db) {
  await garanteLab(db);
  const { results: L } = await db.prepare('SELECT dia, filial, sup_nome, braco, vis, conv FROM monitoria_lab_dia WHERE periodo = ?').bind(PERIODO).all();
  if (!L || !L.length) return { periodo: PERIODO, inicio: INICIO, sem_dado: true };
  // por supervisor: conversao antes e depois do inicio
  const S = new Map();
  for (const x of L) {
    const k = x.filial + '|' + x.sup_nome, o = S.get(k) || { filial: x.filial, sup: x.sup_nome, braco: x.braco, pv: 0, pc: 0, dv: 0, dc: 0, diasPos: new Set() };
    if (x.dia >= INICIO) { o.dv += Number(x.vis) || 0; o.dc += Number(x.conv) || 0; if (Number(x.vis) > 0) o.diasPos.add(x.dia); } else { o.pv += Number(x.vis) || 0; o.pc += Number(x.conv) || 0; }
    S.set(k, o);
  }
  const U = [...S.values()].filter((o) => o.pv >= 30 && o.dv >= 30).map((o) => ({ ...o, delta: (o.dc / o.dv - o.pc / o.pv) * 100, peso: o.dv }));
  const media = (A) => { const w = A.reduce((a, x) => a + x.peso, 0); return w ? A.reduce((a, x) => a + x.delta * x.peso, 0) / w : null; };
  const did = (A, lab) => { const t = media(A.filter((_, i) => lab[i] === 'T')), c = media(A.filter((_, i) => lab[i] === 'C')); return t == null || c == null ? null : t - c; };
  const lab0 = U.map((o) => o.braco), obs = did(U, lab0);
  const agg = (b, f) => { const A = [...S.values()].filter((o) => o.braco === b); const v = A.reduce((a, o) => a + o[f + 'v'], 0), c = A.reduce((a, o) => a + o[f + 'c'], 0); return { sups: A.length, vis: v, conv: c, pct: v ? Math.round(c / v * 1000) / 10 : null }; };
  const res = { periodo: PERIODO, inicio: INICIO, sups_analisados: U.length, T: { antes: agg('T', 'p'), depois: agg('T', 'd') }, C: { antes: agg('C', 'p'), depois: agg('C', 'd') },
    efeito_pp: obs == null ? null : Math.round(obs * 10) / 10 };
  if (obs == null || U.length < 8) return { ...res, veredito: 'sem dado suficiente' };
  // permutacao
  const r = rng(20261208), N = 2000; let extremos = 0;
  for (let k = 0; k < N; k++) { const lab = lab0.slice(); for (let i = lab.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [lab[i], lab[j]] = [lab[j], lab[i]]; } const d = did(U, lab); if (d != null && Math.abs(d) >= Math.abs(obs) - 1e-9) extremos++; }
  const p = (extremos + 1) / (N + 1);
  // bootstrap dos supervisores (estratificado por braco)
  const T = U.filter((o) => o.braco === 'T'), C = U.filter((o) => o.braco === 'C'), B = [];
  for (let k = 0; k < N; k++) { const pick = (A) => A.map(() => A[Math.floor(r() * A.length)]); const t = media(pick(T)), c = media(pick(C)); if (t != null && c != null) B.push(t - c); }
  B.sort((a, b) => a - b); const q = (x) => B[Math.min(B.length - 1, Math.max(0, Math.floor(x * B.length)))];
  const ic = [Math.round(q(0.05) * 10) / 10, Math.round(q(0.95) * 10) / 10];
  // dias uteis que faltam (estimativa: o erro-padrao cai com a raiz dos dias)
  const dias = Math.max(1, ...U.map((o) => o.diasPos.size)), ep = (ic[1] - ic[0]) / (2 * 1.645);
  const precisa = obs !== 0 && ep > 0 ? Math.ceil(dias * Math.pow((1.96 * ep) / Math.abs(obs), 2)) : null;
  const veredito = p < 0.05 ? (obs > 0 ? 'alerta MELHORA a conversao (significativo)' : 'alerta PIORA a conversao (significativo)')
    : p < 0.2 ? 'sinal, ainda sem prova' : 'sem efeito comprovado';
  return { ...res, p_valor: Math.round(p * 1000) / 1000, ic90_pp: ic, dias_uteis_medidos: dias, dias_uteis_para_provar: precisa != null ? Math.max(0, precisa - dias) : null,
    veredito, metodo: 'diferenca-em-diferencas por supervisor (unidade do sorteio), permutacao 2.000x e bootstrap 90%; dias para provar = estimativa' };
}
