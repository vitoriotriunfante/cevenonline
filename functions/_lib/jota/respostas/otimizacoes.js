// =========================================================================
// JOTA · functions/_lib/jota/respostas/otimizacoes.js
// O QUE É: respostas para #677 (ranking eficiência/eficácia), #676 (cadastros novos/mês)
//   e #649 (pedidos parados na integradora × bloqueados × liberados).
// Só lê D1 (clube_venda_dia, clube_pedido, ceven_api_pedidos, gerot_cadastro_clientes). Zero CEVEN legado.
// =========================================================================
import { FILIAIS, N, P, R$, SUGESTAO, hojeSP, nome2, titulo, vn } from '../base.js';
import { FILIAIS_DUPLAS, gerenciaDeRca, mapaGrupoGestao } from '../escopo.js';

const MESES_UP = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
const pct1 = (v) => (v == null || !Number.isFinite(v) ? 'sem dado' : v.toFixed(1).replace('.', ',') + '%');
const mesFmt = (m) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

function resolveMes(t) {
  const hj = hojeSP(), cur = hj.slice(0, 7), ano = Number(hj.slice(0, 4)), mesCur = Number(hj.slice(5, 7));
  if (/MES (PASSADO|ANTERIOR)/.test(t)) {
    const d = new Date(Date.parse(cur + '-15T12:00:00Z'));
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 7);
  }
  const ix = MESES_UP.findIndex((n) => new RegExp('\\b' + n + '\\b').test(t));
  if (ix >= 0) {
    const m = ix + 1;
    return `${m > mesCur ? ano - 1 : ano}-${String(m).padStart(2, '0')}`;
  }
  return cur;
}

function escopoFiliais(c, E, filCit) {
  if (filCit) return [filCit];
  const fs = (E && E.filiais && E.filiais.length) ? E.filiais : (c && c.filial ? [String(c.filial).toUpperCase()] : FILIAIS);
  return [...new Set(fs.map((x) => String(x || '').toUpperCase()).filter(Boolean))];
}

// #677 — Ranking de eficiência (visitas/roteiro) e eficácia (pedidos em rota / visitas realizadas)
export async function respRankingEficienciaEficacia(B, c, E, t, filCit = null) {
  if (!B || !B.env || !B.env.DB) return 'A base de campo não está disponível agora.';
  const ehHoje = /\bHOJE\b|\bDO DIA\b/.test(t);
  const hoje = hojeSP(), mes = resolveMes(t);
  const fils = escopoFiliais(c, E, filCit);
  const qs = fils.map(() => '?').join(',');
  const wherePeriodo = ehHoje ? 'dia = ?' : "substr(dia, 1, 7) = ?";
  const bindPeriodo = ehHoje ? hoje : mes;
  let rows = [];
  try {
    const res = await B.env.DB.prepare(
      `SELECT UPPER(filial) filial, CAST(rca AS INTEGER) rca_i, SUM(COALESCE(roteiros,0)) rot, SUM(COALESCE(visitas_rota,0)) vis, SUM(COALESCE(ped_rota,0)) ped_r, SUM(COALESCE(total_pedido,0)) dig
       FROM clube_venda_dia WHERE ${wherePeriodo} AND COALESCE(roteiros,0) > 0 AND UPPER(filial) IN (${qs}) GROUP BY 1, 2`
    ).bind(bindPeriodo, ...fils).all();
    rows = res.results || [];
  } catch (e) { return 'Não consegui consultar eficiência e eficácia agora.'; }

  const V = (E && E.vend) || [];
  const vendMap = new Map(V.map((v) => [`${v.filial}|${Number(v.rca)}`, v]));
  const scoped = (c.papel === 'vendedor' || !!(E && (E.supervisor || E.grupo)))
    ? rows.filter((r) => vendMap.has(`${r.filial}|${r.rca_i}`))
    : rows.filter((r) => !vendMap.size || vendMap.has(`${r.filial}|${r.rca_i}`) || E.nacional || (!E.supervisor && !E.grupo));

  const rotLabel = ehHoje ? `hoje (${hoje.slice(8)}/${hoje.slice(5, 7)})` : mesFmt(mes);
  if (!scoped.length) return `📊 *Eficiência e Eficácia — ${rotLabel}*\nSem rota registrada no Clube da Venda para este recorte ainda.`;

  const calc = (rot, vis, pedR) => {
    const efic = rot > 0 ? (vis / rot) * 100 : null;
    const efca = vis > 0 ? (pedR / vis) * 100 : null;
    const score = (efic ?? 0) * 0.4 + (efca ?? 0) * 0.6;
    return { efic, efca, score };
  };

  if (c.papel === 'vendedor') {
    const r = scoped[0], m = calc(r.rot, r.vis, r.ped_r);
    return [
      `🎯 *Sua Eficiência e Eficácia — ${rotLabel}*`,
      `• *Eficiência (visitas na rota):* *${pct1(m.efic)}* (${N(r.vis)} de ${N(r.rot)} visitas)`,
      `• *Eficácia (conversão nas realizadas):* *${pct1(m.efca)}* (${N(r.ped_r)} pedidos em ${N(r.vis)} visitas)`,
      `• *Digitado:* ${R$(r.dig)}`,
      '',
      SUGESTAO + (m.efic != null && m.efic < 80 ? 'subir a execução da rota planejada antes de fechar o dia.' : 'focar em converter cada visita realizada em pedido e ampliar o +MIX.'),
    ].join('\n');
  }

  let itens = [];
  let modo = 'vendedor';
  if (E && E.nacional && !filCit) {
    modo = 'filial';
    const g = new Map();
    for (const r of scoped) {
      const o = g.get(r.filial) || { rot: 0, vis: 0, pedR: 0, dig: 0 };
      o.rot += Number(r.rot) || 0; o.vis += Number(r.vis) || 0; o.pedR += Number(r.ped_r) || 0; o.dig += Number(r.dig) || 0;
      g.set(r.filial, o);
    }
    itens = [...g.entries()].map(([f, o]) => ({ nome: f, ...o, ...calc(o.rot, o.vis, o.pedR) }));
  } else if (!(E && E.supervisor) && V.some((v) => v.supervisor && !/^(VAGO|GERENTE|SEM SUPERVISOR)/i.test(v.supervisor))) {
    modo = 'supervisor';
    const g = new Map();
    for (const r of scoped) {
      const v = vendMap.get(`${r.filial}|${r.rca_i}`);
      const sup = v && v.supervisor && !/^(VAGO|GERENTE|SEM SUPERVISOR)/i.test(v.supervisor) ? v.supervisor : null;
      if (!sup) continue;
      const o = g.get(sup) || { rot: 0, vis: 0, pedR: 0, dig: 0 };
      o.rot += Number(r.rot) || 0; o.vis += Number(r.vis) || 0; o.pedR += Number(r.ped_r) || 0; o.dig += Number(r.dig) || 0;
      g.set(sup, o);
    }
    itens = [...g.entries()].map(([s, o]) => ({ nome: nome2(s), ...o, ...calc(o.rot, o.vis, o.pedR) }));
  }
  if (!itens.length) {
    modo = 'vendedor';
    itens = scoped.map((r) => {
      const v = vendMap.get(`${r.filial}|${r.rca_i}`);
      const nm = v ? vn(v) : `${r.rca_i}`;
      return { nome: nm, rot: Number(r.rot) || 0, vis: Number(r.vis) || 0, pedR: Number(r.ped_r) || 0, dig: Number(r.dig) || 0, ...calc(r.rot, r.vis, r.ped_r) };
    });
  }

  itens.sort((a, b) => b.score - a.score);
  const tot = itens.reduce((a, x) => ({ rot: a.rot + x.rot, vis: a.vis + x.vis, pedR: a.pedR + x.pedR }), { rot: 0, vis: 0, pedR: 0 });
  const totM = calc(tot.rot, tot.vis, tot.pedR);
  const lim = Math.min(itens.length, 15);
  const linhas = itens.slice(0, lim).map((x, i) => `${i + 1}. *${x.nome}* — Efic. *${pct1(x.efic)}* (${N(x.vis)}/${N(x.rot)}) · Eficácia *${pct1(x.efca)}*`);
  if (itens.length > lim) linhas.push(`_+${itens.length - lim} ${modo}(es) abaixo_ · último: *${itens[itens.length - 1].nome}* (Efic. ${pct1(itens[itens.length - 1].efic)} · Eficácia ${pct1(itens[itens.length - 1].efca)})`);
  const ultimo = itens[itens.length - 1];
  return [
    `📊 *Ranking Eficiência × Eficácia — ${E ? E.nome : fils.join(',')} (${rotLabel})*`,
    `📌 *Geral:* Eficiência *${pct1(totM.efic)}* (${N(tot.vis)}/${N(tot.rot)} vis.) · Eficácia *${pct1(totM.efca)}* (${N(tot.pedR)} ped.)`,
    '',
    ...linhas,
    '',
    SUGESTAO + (ultimo ? `atuação prioritária em *${ultimo.nome}* (Efic. ${pct1(ultimo.efic)} · Eficácia ${pct1(ultimo.efca)}).` : 'acompanhar o cumprimento da rota e conversão.'),
    '_Fonte: Clube da Venda (eficácia sobre visitas realizadas)._',
  ].join('\n');
}

// #676 — Cadastros novos no mês (gerot_cadastro_clientes)
export async function respCadastrosNovos(B, c, E, t, filCit = null) {
  if (!B || !B.env || !B.env.DB) return 'A base de cadastros não está disponível agora.';
  const mes = resolveMes(t), fils = escopoFiliais(c, E, filCit), qs = fils.map(() => '?').join(',');
  const scopedRca = c.papel === 'vendedor' || !!(E && (E.supervisor || E.grupo));
  const V = (E && E.vend) || [];
  const vendMap = new Map(V.map((v) => [`${v.filial}|${Number(v.rca)}`, v]));

  try {
    let rows = [];
    let porGer = false;
    if (scopedRca) {
      const rcas = [...new Set(V.map((v) => Number(v.rca)).filter((n) => Number.isInteger(n) && n > 0))];
      if (!rcas.length) return `Sem vendedores vinculados ao seu escopo para consultar cadastros de ${mesFmt(mes)}.`;
      const res = await B.env.DB.prepare(
        `SELECT filial, sup_cod, CAST(rca AS INTEGER) rca_i, cadastrados, ja_compraram, bloqueados, excluidos, saldo
         FROM gerot_cadastro_clientes WHERE mes = ? AND filial IN (${qs}) AND rca <> '' AND CAST(rca AS INTEGER) IN (${rcas.join(',')})`
      ).bind(mes, ...fils).all();
      rows = (res.results || []).filter((r) => vendMap.has(`${r.filial}|${r.rca_i}`));
    } else if (fils.length > 1) {
      const fSing = fils.filter((f) => !FILIAIS_DUPLAS.has(f)), fDup = fils.filter((f) => FILIAIS_DUPLAS.has(f));
      const [rSing, rDup, mapa] = await Promise.all([
        fSing.length ? B.env.DB.prepare(`SELECT filial, sup_cod, rca, cadastrados, ja_compraram, bloqueados, excluidos, saldo FROM gerot_cadastro_clientes WHERE mes = ? AND filial IN (${fSing.map(() => '?').join(',')}) AND COALESCE(sup_cod,'') = '' AND COALESCE(rca,'') = ''`).bind(mes, ...fSing).all() : Promise.resolve({ results: [] }),
        fDup.length ? B.env.DB.prepare(`SELECT filial, sup_cod, rca, cadastrados, ja_compraram, bloqueados, excluidos, saldo FROM gerot_cadastro_clientes WHERE mes = ? AND filial IN (${fDup.map(() => '?').join(',')}) AND COALESCE(rca,'') <> ''`).bind(mes, ...fDup).all() : Promise.resolve({ results: [] }),
        fDup.length ? mapaGrupoGestao(B).catch(() => null) : Promise.resolve(null),
      ]);
      rows = [...(rSing.results || [])];
      if ((rDup.results || []).length) {
        porGer = true;
        const gm = new Map();
        for (const r of rDup.results) {
          const gk = gerenciaDeRca(mapa, r.filial, r.rca);
          const cur = gm.get(gk) || { filial: gk, sup_cod: '', rca: '', cadastrados: 0, ja_compraram: 0, bloqueados: 0, excluidos: 0, saldo: 0 };
          cur.cadastrados += Number(r.cadastrados) || 0;
          cur.ja_compraram += Number(r.ja_compraram) || 0;
          cur.bloqueados += Number(r.bloqueados) || 0;
          cur.excluidos += Number(r.excluidos) || 0;
          cur.saldo += Number(r.saldo) || 0;
          gm.set(gk, cur);
        }
        for (const x of gm.values()) if (!x.filial.endsWith('· Outros') || x.cadastrados > 0) rows.push(x);
      }
    } else {
      const res = await B.env.DB.prepare(
        `SELECT filial, sup_cod, rca, cadastrados, ja_compraram, bloqueados, excluidos, saldo
         FROM gerot_cadastro_clientes WHERE mes = ? AND filial IN (${qs}) AND COALESCE(sup_cod,'') = '' AND COALESCE(rca,'') = ''`
      ).bind(mes, ...fils).all();
      rows = res.results || [];
    }

    if (!rows.length) return `🆕 *Cadastros Novos (${mesFmt(mes)})*\nSem registros lançados no GEROT para este recorte em ${mesFmt(mes)}.`;

    const tot = rows.reduce((a, r) => ({
      cad: a.cad + (Number(r.cadastrados) || 0),
      comp: a.comp + (Number(r.ja_compraram) || 0),
      bloq: a.bloq + (Number(r.bloqueados) || 0),
      exc: a.exc + (Number(r.excluidos) || 0),
      sal: a.sal + (Number(r.saldo) || 0),
    }), { cad: 0, comp: 0, bloq: 0, exc: 0, sal: 0 });

    const L = [
      `🆕 *Cadastros Novos — ${E ? E.nome : fils.join(',')} (${mesFmt(mes)})*`,
      `• *Novos cadastros:* *${N(tot.cad)}* · *Já compraram:* *${N(tot.comp)}* (${P(tot.comp, tot.cad)})`,
      `• *Bloqueados:* ${N(tot.bloq)} · *Excluídos:* ${N(tot.exc)} · *Saldo:* ${tot.sal >= 0 ? '+' : ''}${N(tot.sal)}`,
    ];

    if (rows.length > 1) {
      L.push('', scopedRca ? '*Por vendedor (mais cadastros):*' : porGer ? '*Por filial / gerência:*' : '*Por filial:*');
      const ord = rows.slice().sort((a, b) => (Number(b.cadastrados) || 0) - (Number(a.cadastrados) || 0));
      for (const r of ord.slice(0, 16)) {
        const nm = scopedRca ? vn(vendMap.get(`${r.filial}|${r.rca_i}`)) : r.filial;
        L.push(`• *${nm}*: *${N(r.cadastrados)}* novos (${N(r.ja_compraram)} compraram · bloq. ${N(r.bloqueados)})`);
      }
      if (ord.length > 16) L.push(`_+${ord.length - 16} registros_`);
    }
    const pendente = Math.max(0, tot.cad - tot.comp);
    L.push('', SUGESTAO + (pendente > 0 ? `ativar a 1ª compra dos *${N(pendente)}* cadastros novos que ainda não faturaram.` : 'manter o ritmo de prospecção e abertura de novos PDVs.'));
    return L.join('\n');
  } catch (e) { return 'Não consegui consultar os cadastros novos agora.'; }
}

// #649 — Pedidos parados na integradora (Clube não sincronizado) × Bloqueados × Liberados
export async function respPedidosIntegradora(B, c, E, t, filCit = null) {
  if (!B || !B.env || !B.env.DB) return 'A base de pedidos de hoje não está disponível agora.';
  const hoje = hojeSP(), fils = escopoFiliais(c, E, filCit), qs = fils.map(() => '?').join(',');
  const scopedRca = c.papel === 'vendedor' || !!(E && (E.supervisor || E.grupo));
  const V = (E && E.vend) || [];
  const rcaSet = new Set(V.map((v) => String(Number(v.rca))));
  const rcaList = [...rcaSet].filter((x) => /^\d+$/.test(x));
  if (scopedRca && !rcaList.length) return 'Sem vendedores vinculados ao seu escopo para consultar a integradora.';

  try {
    const rcaFilterClube = scopedRca ? ` AND CAST(rca AS INTEGER) IN (${rcaList.join(',')})` : '';
    const rcaFilterPart = scopedRca ? ` AND vendedor_id IN (${rcaList.join(',')})` : '';
    const [filaRows, partRows] = await Promise.all([
      B.env.DB.prepare(
        `SELECT UPPER(filial) filial, pedido, CAST(rca AS INTEGER) rca_i, total, data_inicial
         FROM clube_pedido
         WHERE dia = ? AND COALESCE(excluido,'') NOT LIKE 'S%' AND COALESCE(operacao,'VENDA') = 'VENDA'
           AND sincronizado = 'Não' AND UPPER(filial) IN (${qs})${rcaFilterClube}
         ORDER BY data_inicial ASC`
      ).bind(hoje, ...fils).all().then((x) => x.results || []).catch(() => []),
      B.env.DB.prepare(
        `SELECT UPPER(COALESCE(status,'OUTRO')) st, COUNT(*) n, COALESCE(SUM(valor_digitado),0) v
         FROM ceven_api_pedidos
         WHERE dia = ? AND UPPER(filial) IN (${qs})${rcaFilterPart}
         GROUP BY 1`
      ).bind(hoje, ...fils).all().then((x) => x.results || []).catch(() => []),
    ]);

    const stMap = new Map(partRows.map((x) => [x.st, { n: Number(x.n) || 0, v: Number(x.v) || 0 }]));
    const st = (k) => stMap.get(k) || { n: 0, v: 0 };
    const filaTot = filaRows.reduce((a, r) => ({ n: a.n + 1, v: a.v + (Number(r.total) || 0) }), { n: 0, v: 0 });
    const agoraBrtMs = Date.now() - 3 * 3600e3;
    const minEspera = (di) => {
      if (!di) return null;
      const ms = Date.parse(String(di).replace(' ', 'T') + 'Z');
      return Number.isFinite(ms) ? Math.max(0, Math.round((agoraBrtMs - ms) / 60000)) : null;
    };
    const criticos = filaRows.filter((r) => (minEspera(r.data_inicial) || 0) >= 120);

    const bloq = st('BLOQUEADO'), lib = st('LIBERADO'), mont = st('MONTADO'), fat = st('FATURADO');
    const L = [
      `🔄 *Pedidos na Integradora × Winthor — ${E ? E.nome : fils.join(',')} (${hoje.slice(8)}/${hoje.slice(5, 7)})*`,
      `• ⏳ *Parados na integradora (não sincronizados):* *${N(filaTot.n)}* (${R$(filaTot.v)})${criticos.length ? ` · 🔴 *${N(criticos.length)}* >2h` : ''}`,
      `• 🔒 *Bloqueados:* *${N(bloq.n)}* (${R$(bloq.v)}) · ✅ *Liberados:* *${N(lib.n)}* (${R$(lib.v)})`,
      `• 🚚 *Montados/Faturados hoje:* *${N(mont.n + fat.n)}* (${R$(mont.v + fat.v)})`,
    ];

    if (filaRows.length) {
      L.push('', '*Mais antigos na fila da integradora:*');
      for (const r of filaRows.slice(0, 10)) {
        const mins = minEspera(r.data_inicial);
        const espTxt = mins == null ? '' : mins >= 60 ? ` · ${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')} na fila` : ` · ${mins} min`;
        L.push(`• Pedido *${r.pedido}* (${r.filial} · RCA ${r.rca_i}) · ${R$(r.total)}${espTxt}`);
      }
      if (filaRows.length > 10) L.push(`_+${filaRows.length - 10} pedido(s) na integradora_`);
    } else {
      L.push('', '✅ Nenhum pedido parado na integradora neste momento.');
    }

    L.push('', SUGESTAO + (criticos.length ? `acionar suporte/TI para destravar os *${N(criticos.length)}* pedidos com mais de 2h de fila.` : filaTot.n ? 'acompanhar a sincronização dos pedidos recentes antes do corte do faturamento.' : bloq.n ? `priorizar a análise dos *${N(bloq.n)}* pedidos bloqueados.` : 'fluxo de integração em dia.'));
    return L.join('\n');
  } catch (e) { return 'Não consegui consultar a fila da integradora agora.'; }
}
