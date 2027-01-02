// ==========================================================================================
// FICHA DO ARQUIVO: functions/_lib/jota/respostas/gestao_gerot.js
// O QUE FAZ: respostas de gestao (diretoria, gerente, supervisor) SO com GEROT e Clube da Venda — pedidas em 18/11/2026 por Vitorio, Evandro Servat e
//   Paulo Micheleto: devolucao com o numero do GEROT (todas as contas, igual a tela), margem das filiais (so diretoria e gerente), carteira por status e motivo,
//   justificativas de nao venda pelo Clube (com vendedor x justificativa e justificativa x vendedor), visitas do dia e do mes pelo Clube (filial / supervisor /
//   vendedor) e faturado ate a data contra o mes passado ate a mesma data. Nada estimado; sem dado = diz que nao tem.
// ==========================================================================================
import { N, R$, hojeSP, titulo, FILIAIS } from '../base.js';
import { FILIAIS_DUPLAS, gerenciaDeRca, mapaGrupoGestao } from '../escopo.js';

const pc = (a, b) => (b ? (a / b * 100).toFixed(1).replace('.', ',') + '%' : '—');
const nomeCurto = (s) => titulo(String(s || '').replace(/^(CLT|PJ)\s*-?\s*/i, '').toLowerCase()).split(' ').filter((w) => !/^(De|Da|Do|Dos|Das|E)$/.test(w)).slice(0, 2).join(' ');
const J = (s) => { try { return JSON.parse(s || '{}'); } catch (e) { return {}; } };
const mesAtual = () => hojeSP().slice(0, 7);
const qs = (a) => a.map(() => '?').join(',');
// 08/12/2026 (Vitorio): oculto na Gestao (mostra=false) sai das LISTAS por vendedor; o valor dele continua nos totais
const ocultosGestao = async (db) => { const S = new Set(); try { const c = JSON.parse(((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()) || {}).conteudo_json || '{}'); for (const [k, L0] of Object.entries(c.filiais || {})) for (const v of L0 || []) if (v && v.mostra === false) S.add(String(k).slice(0, 3).toUpperCase() + '|' + Number(v.rca)); } catch (e) { /* sem Gestao: lista todos */ } return S; };
const ehOculto = (S, fil, rca) => S.has(String(fil || '').slice(0, 3).toUpperCase() + '|' + Number(rca));
const fontesG = async (db) => { try { const st = await db.prepare('SELECT posicao FROM gerot_coleta_status WHERE mes = ? ORDER BY id DESC LIMIT 1').bind(mesAtual()).first(); return st && st.posicao ? st.posicao.replace(/^Atual\s*·\s*/, 'posição ') : ''; } catch (e) { return ''; } };

// ---------- DEVOLUCAO (GEROT, todas as contas: igual a tela do GEROT) ----------
// escopo: { filiais, supCod, rca, nome }. Brasil = por filial; filial = por supervisor; supervisor = por vendedor; rca sem filial = soma das filiais (ex.: codigo 2)
export async function respDevolucaoGerot(B, esc) {
  const db = B.env && B.env.DB; if (!db) return null;
  const mes = mesAtual(), K = '"Devolução (R$)"', F = esc.filiais && esc.filiais.length ? esc.filiais : FILIAIS;
  let R = [];
  try {
    if (esc.rca) R = (await db.prepare(`SELECT filial k, vendedor nome, SUM(json_extract(dados, '$.${K}')) d FROM gerot_vendedor_mes WHERE mes = ? AND rca = ? AND filial IN (${qs(F)}) GROUP BY filial`).bind(mes, String(esc.rca), ...F).all()).results || [];
    else if (esc.supCod) R = (await db.prepare(`SELECT rca || ' - ' || vendedor k, SUM(json_extract(dados, '$.${K}')) d FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? AND cod_sup = ? GROUP BY rca`).bind(mes, F[0], String(esc.supCod)).all()).results || [];
    else if (F.length === 1) R = (await db.prepare(`SELECT cod_sup || ' - ' || supervisor k, SUM(json_extract(dados, '$.${K}')) d FROM gerot_supervisor_mes WHERE mes = ? AND filial = ? GROUP BY cod_sup`).bind(mes, F[0]).all()).results || [];
    else {
      const fSing = F.filter((f) => !FILIAIS_DUPLAS.has(f)), fDup = F.filter((f) => FILIAIS_DUPLAS.has(f));
      const [rSing, rDup, mapa] = await Promise.all([
        fSing.length ? db.prepare(`SELECT filial k, SUM(json_extract(dados, '$.${K}')) d FROM gerot_filial_mes WHERE mes = ? AND filial IN (${qs(fSing)}) GROUP BY filial`).bind(mes, ...fSing).all() : Promise.resolve({ results: [] }),
        fDup.length ? db.prepare(`SELECT filial, rca, SUM(json_extract(dados, '$.${K}')) d FROM gerot_vendedor_mes WHERE mes = ? AND filial IN (${qs(fDup)}) GROUP BY filial, rca`).bind(mes, ...fDup).all() : Promise.resolve({ results: [] }),
        fDup.length ? mapaGrupoGestao(B).catch(() => null) : Promise.resolve(null),
      ]);
      R = [...(rSing.results || [])];
      if ((rDup.results || []).length) {
        const gd = new Map();
        for (const r of rDup.results) { const gk = gerenciaDeRca(mapa, r.filial, r.rca); gd.set(gk, (gd.get(gk) || 0) + (Number(r.d) || 0)); }
        for (const [k, d] of gd) if (!k.endsWith('· Outros') || d > 0) R.push({ k, d });
      }
    }
  } catch (e) { return null; }
  R = R.filter((x) => Number(x.d) > 0).sort((a, b) => b.d - a.d);
  const tot = R.reduce((a, x) => a + Number(x.d), 0), pos = await fontesG(db);
  if (!R.length) return `↩️ *Devoluções no mês — ${esc.nome}*: nenhuma devolução no GEROT em ${mes.slice(5)}/${mes.slice(0, 4)}.`;
  const rot = esc.rca ? 'Por filial' : esc.supCod ? 'Por vendedor' : F.length === 1 ? 'Por supervisor' : 'Por filial / gerência';
  const lim = (s) => (F.length === 1 || esc.rca ? titulo(String(s).toLowerCase()).replace(/^(\d+) - /, '$1 - ') : s);
  return [`↩️ *Devoluções no mês — ${esc.nome}*: *${R$(tot)}*`, `*${rot}:*`, ...R.slice(0, 20).map((x) => `• ${lim(x.k)}: ${R$(x.d)} (${pc(x.d, tot)})`), ...(R.length > 20 ? [`… e mais ${R.length - 20}`] : []),
    '', `_GEROT${pos ? ' (' + pos + ')' : ''} · todas as contas, igual à tela de Devoluções. Por motivo: peça *devolução por motivo*._`].join('\n');
}

// ---------- MARGEM (so diretoria e gerente) ----------
export async function respMargemGerot(B, filiais, nome, rcas = null) {
  const db = B.env && B.env.DB; if (!db) return null;
  const F = filiais && filiais.length ? filiais : FILIAIS;
  // 22/11/2026 (auditoria: gerente de GRUPO via a margem da filial inteira): com rcas, soma so os vendedores do grupo/equipe
  let L = [];
  try {
    if (rcas && rcas.length) {
      const R = (await db.prepare(`SELECT filial, json_object('Margem de contribuição (R$)', SUM(json_extract(dados, '$.\"Margem de contribuição (R$)\"')), 'Faturado líquido (R$)', SUM(json_extract(dados, '$.\"Faturado líquido (R$)\"'))) dados FROM gerot_vendedor_mes WHERE mes = ? AND filial IN (${qs(F)}) AND rca IN (${qs(rcas)}) GROUP BY filial`).bind(mesAtual(), ...F, ...rcas.map(String)).all()).results || [];
      L = R.map((r) => { const d = J(r.dados); return { f: r.filial, m: Number(d['Margem de contribuição (R$)']) || 0, fat: Number(d['Faturado líquido (R$)']) || 0 }; });
    } else if (F.length > 1) {
      const fSing = F.filter((f) => !FILIAIS_DUPLAS.has(f)), fDup = F.filter((f) => FILIAIS_DUPLAS.has(f));
      const [rSing, rDup, mapa] = await Promise.all([
        fSing.length ? db.prepare(`SELECT filial, dados FROM gerot_filial_mes WHERE mes = ? AND filial IN (${qs(fSing)})`).bind(mesAtual(), ...fSing).all() : Promise.resolve({ results: [] }),
        fDup.length ? db.prepare(`SELECT filial, rca, json_extract(dados, '$.\"Margem de contribuição (R$)\"') m, json_extract(dados, '$.\"Faturado líquido (R$)\"') fat FROM gerot_vendedor_mes WHERE mes = ? AND filial IN (${qs(fDup)})`).bind(mesAtual(), ...fDup).all() : Promise.resolve({ results: [] }),
        fDup.length ? mapaGrupoGestao(B).catch(() => null) : Promise.resolve(null),
      ]);
      for (const r of rSing.results || []) { const d = J(r.dados); L.push({ f: r.filial, m: Number(d['Margem de contribuição (R$)']) || 0, fat: Number(d['Faturado líquido (R$)']) || 0 }); }
      const gm = new Map();
      for (const r of rDup.results || []) {
        const gk = gerenciaDeRca(mapa, r.filial, r.rca);
        const cur = gm.get(gk) || { f: gk, m: 0, fat: 0 };
        cur.m += Number(r.m) || 0; cur.fat += Number(r.fat) || 0;
        gm.set(gk, cur);
      }
      for (const x of gm.values()) if (!x.f.endsWith('· Outros') || x.fat || x.m) L.push(x);
    } else {
      const R = (await db.prepare(`SELECT filial, dados FROM gerot_filial_mes WHERE mes = ? AND filial IN (${qs(F)})`).bind(mesAtual(), ...F).all()).results || [];
      L = R.map((r) => { const d = J(r.dados); return { f: r.filial, m: Number(d['Margem de contribuição (R$)']) || 0, fat: Number(d['Faturado líquido (R$)']) || 0 }; });
    }
    L = L.filter((x) => x.fat || x.m);
  } catch (e) { return null; }
  if (!L.length) return `💹 *Margem — ${nome}*: sem a margem no GEROT agora.`;
  const tm = L.reduce((a, x) => a + x.m, 0), tf = L.reduce((a, x) => a + x.fat, 0), pos = await fontesG(db);
  return [`💹 *Margem de contribuição — ${nome}* · ${mesAtual().slice(5)}/${mesAtual().slice(0, 4)}`, `Total *${R$(tm)}* · *${pc(tm, tf)}* do faturado líquido (${R$(tf)})`,
    ...(L.length > 1 ? ['', '*Por filial / gerência (maior % primeiro):*', ...L.sort((a, b) => (b.m / (b.fat || 1)) - (a.m / (a.fat || 1))).map((x) => `• *${x.f}*: ${R$(x.m)} · *${pc(x.m, x.fat)}*`)] : []),
    '', `_GEROT${pos ? ' (' + pos + ')' : ''} · margem de contribuição sobre o faturado líquido. Visível só para diretoria e gerentes._`].join('\n');
}

// ---------- CARTEIRA POR STATUS E MOTIVO (Carteira Total) ----------
export async function respCarteiraStatus(B, filiais, rcas, nome, soBloq, porFil, soTipo) {
  // 21/11/2026: R$ de cada status e motivo = o do GEROT (Valor item = preco unitario em centavos x Qt a faturar). Nunca o Clube (pedido do Clube pode ser cortado/reprovado).
  const db = B.env && B.env.DB; if (!db) return null;
  const F = filiais && filiais.length ? filiais : FILIAIS;
  let R = [], V = [], mapa = null;
  try {
    const [rRes, vRes, mRes] = await Promise.all([
      db.prepare(`SELECT c.filial, CASE WHEN c.filial IN ('MCD','TPH','TPA') THEN c.rca ELSE '' END rca, c.situacao, COALESCE(NULLIF(c.motivo, ''), '') motivo, COUNT(*) n, 0 v, 0 sv, SUM(c.valor) vg, SUM(CASE WHEN c.entrada <= date('now', '-3 hours', '-8 days') THEN 1 ELSE 0 END) atr, SUM(CASE WHEN c.entrada <= date('now', '-3 hours', '-8 days') THEN c.valor ELSE 0 END) atrv FROM gerot_carteira c WHERE c.filial IN (${qs(F)})${rcas && rcas.length ? ` AND c.rca IN (${qs(rcas)})` : ''} GROUP BY c.filial, CASE WHEN c.filial IN ('MCD','TPH','TPA') THEN c.rca ELSE '' END, c.situacao, motivo`).bind(...F, ...(rcas || [])).all(),
      db.prepare(`SELECT filial, dados FROM gerot_filial_mes WHERE mes = ? AND filial IN (${qs(F)})`).bind(mesAtual(), ...F).all(),
      F.length > 1 ? mapaGrupoGestao(B).catch(() => null) : Promise.resolve(null),
    ]);
    R = rRes.results || [];
    V = vRes.results || [];
    mapa = mRes;
  } catch (e) { return null; }
  if (!R.length) return `💼 *Carteira — ${nome}*: nenhum pedido em aberto na Carteira Total do GEROT.`;
  // 21/11/2026 (Vitorio: 'e so olhar nos arquivos do GEROT'): R$ = o do PROPRIO GEROT (preco x qt a faturar) quando a soma bate com a 'Carteira pendente' do GEROT (5%);
  //   senao, a resposta sai SEM R$ e avisa
  const valG = V.reduce((a, r) => a + (Number(J(r.dados)['Carteira pendente (R$)']) || 0), 0), somaG = R.reduce((a, r) => a + (Number(r.vg) || 0), 0);
  const usaG = !(rcas && rcas.length) ? valG > 0 && Math.abs(somaG / valG - 1) <= 0.05 : somaG > 0 && (await (async () => { try { const t = await db.prepare(`SELECT SUM(valor) s FROM gerot_carteira WHERE filial IN (${qs(F)})`).bind(...F).first(); return valG > 0 && Math.abs((Number(t && t.s) || 0) / valG - 1) <= 0.05; } catch (e) { return false; } })());
  // 21/11/2026 (Vitorio: 'o Clube serve apenas para pedidos, justificativas, check-in... um pedido do Clube pode ser cortado, nao aprovado'): R$ SO do GEROT
  for (const r of R) { r.v = usaG ? Number(r.vg) || 0 : 0; r.sv = 0; }
  const limpaMot = (m) => String(m).replace(/:\s*\d{5,}/g, '').replace(/\s+/g, ' ').trim();
  const porSit = new Map();
  for (const r of R) {
    const s = titulo(String(r.situacao || 'Sem situação').toLowerCase()); const x = porSit.get(s) || { n: 0, v: 0, sv: 0, mot: new Map(), fil: new Map() };
    x.n += r.n; x.v += Number(r.v) || 0; x.sv += Number(r.sv) || 0; x.atr = (x.atr || 0) + (Number(r.atr) || 0); x.atrv = (x.atrv || 0) + (Number(r.atrv) || 0);
    if (r.motivo) { const m = titulo(limpaMot(r.motivo).toLowerCase()), y = x.mot.get(m) || { n: 0, v: 0 }; y.n += r.n; y.v += Number(r.v) || 0; x.mot.set(m, y); }
    const gk = F.length > 1 && mapa ? gerenciaDeRca(mapa, r.filial, r.rca) : r.filial;
    const z = x.fil.get(gk) || { n: 0, v: 0 }; z.n += r.n; z.v += Number(r.v) || 0; x.fil.set(gk, z); porSit.set(s, x);
  }
  const tot = R.reduce((a, r) => a + r.n, 0), val = V.reduce((a, r) => a + (Number(J(r.dados)['Carteira pendente (R$)']) || 0), 0);
  // 21/11/2026 (Vitorio pediu 'pedido bloqueados' e veio a carteira inteira): so os bloqueados; o resto vira uma linha
  // 22/11/2026 (bateria real: 'Pedidos bloqueados comercial' trazia o financeiro junto): soTipo = 'COMERC' | 'FINANC'
  const quer = (s) => (!soBloq || /BLOQ/i.test(s)) && (!soTipo || new RegExp(soTipo, 'i').test(s));
  const sits = [...porSit].filter(([s]) => quer(s)), resto = soBloq ? [...porSit].filter(([s]) => !quer(s)) : [];
  const bN = sits.reduce((a, [, x]) => a + x.n, 0), bV = sits.reduce((a, [, x]) => a + x.v, 0);
  if (soBloq && !sits.length) return `🚫 *Pedidos bloqueados${soTipo ? (/COMERC/.test(soTipo) ? ' (comercial)' : ' (financeiro)') : ''} — ${nome}*: nenhum na Carteira Total do GEROT agora. ✅`;
  const L = soBloq ? [`🚫 *Pedidos bloqueados — ${nome}*: *${N(bN)}* pedidos${usaG ? ` · *${R$(bV)}*` : ''}`, ''] : [`💼 *Carteira em aberto por status — ${nome}*`, `*${N(tot)}* pedidos${!(rcas && rcas.length) && val ? ` · carteira pendente ${R$(val)} (GEROT)` : ''}`,
    ...(() => { const fat = [...porSit].filter(([s]) => /MONTAD|LIBERAD/i.test(s)).reduce((a, [, x]) => a + x.v, 0), aN = [...porSit].reduce((a, [, x]) => a + x.atr, 0), aV = [...porSit].reduce((a, [, x]) => a + x.atrv, 0); return [`${usaG ? `✅ Faturável (montado + liberado): *${R$(fat)}*` : ''}${aN ? `${usaG ? ' · ' : ''}⏰ em atraso (8 dias ou mais): ${N(aN)} pedidos${usaG ? ' · ' + R$(aV) : ''}` : ''}`]; })(), ''];
  for (const [s, x] of sits.sort((a, b) => (/BLOQ/i.test(b[0]) - /BLOQ/i.test(a[0])) || b[1].n - a[1].n)) {
    L.push(`${/BLOQ/i.test(s) ? '🚫' : /LIBER/i.test(s) ? '🟢' : '⏳'} *${s}*: ${N(x.n)} pedidos${usaG ? ` · *${R$(x.v)}*` : ''}`);
    const ms = [...x.mot].sort((a, b) => b[1].v - a[1].v || b[1].n - a[1].n);
    for (const [m, y] of ms.slice(0, 8)) L.push(`   • ${m}: ${N(y.n)}${usaG ? ' · ' + R$(y.v) : ''}`);
    if (ms.length > 8) L.push(`   _… e mais ${ms.length - 8} motivo(s)_`);
    if (F.length > 1 && /BLOQ/i.test(s)) L.push(`   _por filial / gerência: ${[...x.fil].sort((a, b) => b[1].v - a[1].v || b[1].n - a[1].n).map(([f, z]) => `${f} ${usaG ? R$(z.v) : N(z.n)}`).join(' · ')}_`);
  }
  // 22/11/2026 (Vitorio: "Pedidos Bloqueados abertos por filial" veio igual ao anterior): quadro filial x situacao
  if (porFil && F.length > 1) {
    const fs = new Map(); for (const r of R) { if (soBloq && !/BLOQ/i.test(r.situacao)) continue; const gk = mapa ? gerenciaDeRca(mapa, r.filial, r.rca) : r.filial; const o = fs.get(gk) || { com: 0, fin: 0, out: 0, n: 0, v: 0 }; const k = /COMERC/i.test(r.situacao) ? 'com' : /FINANC/i.test(r.situacao) ? 'fin' : 'out'; o[k] += r.n; o.n += r.n; o.v += Number(r.v) || 0; fs.set(gk, o); }
    L.push('', '*Por filial / gerência:*', ...[...fs].filter(([k, o]) => !k.endsWith('· Outros') || o.n > 0).sort((a, b) => b[1].v - a[1].v || b[1].n - a[1].n).map(([f, o]) => `• *${f}*: ${N(o.n)} ped.${usaG ? ' · *' + R$(o.v) + '*' : ''} (comercial ${N(o.com)} · financeiro ${N(o.fin)}${soBloq ? '' : ' · outros ' + N(o.out)})`));
  }
  if (resto.length) L.push('', `_Resto da carteira: ${resto.sort((a, b) => b[1].n - a[1].n).map(([s, x]) => `${s.toLowerCase()} ${N(x.n)}`).join(' · ')} — peça *carteira por status* para ver tudo._`);
  L.push('', usaG ? '_Carteira Total do GEROT (status, motivo e R$). Valor de um pedido: mande o número._' : '_Carteira Total do GEROT (status e motivo). O R$ por situação entra na próxima carga do GEROT._');
  return L.join(String.fromCharCode(10));
}

// ---------- CARTEIRA E BLOQUEADOS POR NIVEL (Vitorio, 22/11/2026: "resolver isso de uma vez por todas") ----------
// Sempre VALOR e QUANTIDADE. Bloqueados = financeiro + comercial. Carteira total = bloqueado financeiro, bloqueado comercial, pendente (sem carga), montado, liberado.
// Diretoria: depois do total abre POR FILIAL (a filial trata os motivos dela). Gerente (ou diretoria pedindo uma filial): motivos, supervisores e vendedores.
// Supervisor: vendedores e motivos. Vendedor: os pedidos dele. Supervisor/gerente/vendedor: os pedidos mais antigos travados.
// Status do cliente (GEROT): cliente bloqueado/definitivo/excluido com pedido = dificilmente libera (tratar com o financeiro);
//   cliente SEM compra no mes com pedido travado = positivacao que entra se liberar.
export async function respCarteiraNivel(B, esc, { papel = 'diretoria', modo = 'bloq', tipo = null, abrir = false, forn = null } = {}) {
  const db = B.env && B.env.DB; if (!db) return null;
  const F = esc.filiais && esc.filiais.length ? esc.filiais : FILIAIS, rc = esc.rcas && esc.rcas.length ? esc.rcas.map(String) : null;
  const selForn = forn && forn.length ? ', fornecedores' : '';
  const soBloqSql = modo === 'bloq' && papel !== 'vendedor' && !(forn && forn.length);
  let R = [];
  for (let tent = 0; tent < 2; tent++) {
    try {
      R = (await db.prepare(`SELECT filial, pedido, rca, vendedor, entrada, situacao, COALESCE(NULLIF(motivo, ''), '') motivo, cliente, cnpj, status_cliente sc, positivado pos, valor${selForn} FROM gerot_carteira WHERE filial IN (${qs(F)})${rc ? ` AND rca IN (${qs(rc)})` : ''}${soBloqSql ? " AND situacao LIKE 'Bloqueado%'" : ''}`).bind(...F, ...(rc || [])).all()).results || [];
      break;
    } catch (e) {
      if (tent === 1) return null;
      await new Promise((z) => setTimeout(z, 250));
    }
  }
  try {
    // 22/11/2026: so os pedidos que tem a industria pedida (o valor mostrado e o do pedido inteiro)
    if (forn && forn.length) { const nn = (x) => String(x || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^[A-Z]\s*-\s*/, '').replace(/\b(LTDA|S\.?A\.?|SA|ME)\b\.?/g, '').replace(/\s+/g, ' ').trim(); const alvo = forn.map(nn).filter(Boolean); R = R.filter((r) => { let fs = []; try { fs = JSON.parse(r.fornecedores || '[]'); } catch (e) { fs = []; } return fs.some((f) => alvo.some((a) => nn(f).includes(a) || a.includes(nn(f)))); }); }
  } catch (e) { return null; }
  // 23/11/2026 (equipe = Gestao de Equipe, config_equipe_soberana): supervisor da linha = o da Gestao; RCA sem equipe = 'fora das equipes' (total = linhas)
  const supDe = new Map();
  try { const c = JSON.parse(((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana LIMIT 1').first()) || {}).conteudo_json || '{}'); for (const [k, Lc] of Object.entries(c.filiais || {})) for (const v of Lc || []) if (v && v.supervisor) supDe.set(k.split('_')[0] + '|' + String(Number(v.rca)), nomeCurto(String(v.supervisor))); } catch (e) { /* sem Gestao */ }
  try {
    const gvSup = (await db.prepare(`SELECT filial, rca, supervisor FROM gerot_vendedor_mes WHERE mes = ? AND filial IN (${qs(F)}) AND rca NOT LIKE '%|%' AND supervisor IS NOT NULL AND supervisor != ''`).bind(mesAtual(), ...F).all()).results || [];
    for (const r of gvSup) {
      const rNum = /^\d+$/.test(String(r.rca).trim()) ? Number(r.rca) : NaN;
      if (!Number.isInteger(rNum) || rNum <= 0 || rNum === 2) continue;
      const kSup = String(r.filial).toUpperCase() + '|' + String(rNum);
      if (!supDe.has(kSup)) supDe.set(kSup, nomeCurto(String(r.supervisor)));
    }
  } catch (e) { /* sem GEROT */ }
  const ehBloq = (s) => /BLOQ/i.test(s), tipoOk = (s) => !tipo || new RegExp(tipo, 'i').test(s);
  const A = R.filter((r) => (modo === 'total' || ehBloq(r.situacao)) && tipoOk(r.situacao));
  const indN = forn && forn.length ? ' · ' + titulo(String(forn[0]).replace(/\b(LTDA|S\.?A\.?|SA)\b\.?/gi, '').toLowerCase()).trim() : '';
  const tag = modo === 'bloq' ? `🚫 *Pedidos bloqueados${indN}${tipo ? (/COMERC/.test(tipo) ? ' (comercial)' : ' (financeiro)') : ''} — ${esc.nome}*` : `💼 *Carteira${indN ? ' em aberto' + indN : ' total'} — ${esc.nome}*`;
  if (!A.length) {
    let n0 = R.length, t0 = R.reduce((a, r) => a + (Number(r.valor) || 0), 0);
    if (soBloqSql) {
      const q0 = await db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(valor), 0) v FROM gerot_carteira WHERE filial IN (${qs(F)})${rc ? ` AND rca IN (${qs(rc)})` : ''}`).bind(...F, ...(rc || [])).first().catch(() => null);
      if (q0) { n0 = Number(q0.n) || 0; t0 = Number(q0.v) || 0; }
    }
    return `${tag}: nenhum pedido ${modo === 'bloq' ? 'bloqueado ' : ''}na Carteira Total do GEROT agora. ✅` + (modo === 'bloq' && n0 ? `
Carteira em aberto: *${R$(t0)}* · ${N(n0)} ped. (nenhum travado)` : '') + `
_Carteira Total do GEROT · ${await fontesG(db) || 'sem hora'}_`;
  }
  const soma = (L) => ({ n: L.length, v: L.reduce((a, r) => a + (Number(r.valor) || 0), 0) });
  const fmt = (x) => `*${R$(x.v)}* · ${N(x.n)} ped.`;
  const grp = (L, key) => { const m = new Map(); for (const r of L) { const k = key(r); const o = m.get(k) || []; o.push(r); m.set(k, o); } return [...m].map(([k, L2]) => [k, soma(L2), L2]).sort((a, b) => b[1].v - a[1].v); };
  const SIT = [['Bloqueado Financeiro', '🔴'], ['Bloqueado Comercial', '🟠'], ['Pendente', '⏳'], ['Montado', '📦'], ['Liberado', '🟢']];
  const tot = soma(A), L = [`${tag}: ${fmt(tot)}`];
  if (modo === 'bloq' && papel === 'vendedor') L.push(`Carteira em aberto: ${fmt(soma(R))}`);   /* 23/11/2026: vendedor ve o bloqueado e a carteira inteira dele (3.11/3.12) */
  const linhaSit = (Ls) => SIT.filter(([s]) => modo === 'total' || /BLOQ/i.test(s)).filter(([s]) => tipoOk(s)).map(([s, ic]) => { const x = soma(Ls.filter((r) => r.situacao === s)); return x.n ? `${ic} ${s === 'Pendente' ? 'Pendente (ainda sem carga)' : s}: ${fmt(x)}` : null; }).filter(Boolean);
  L.push(...linhaSit(A));
  if (modo === 'total') { const fat = soma(A.filter((r) => /MONTAD|LIBERAD/i.test(r.situacao))), bq = soma(A.filter((r) => /BLOQ/i.test(r.situacao))); if (!tipo) L.push(bq.n ? `🚫 Bloqueados (financeiro + comercial): ${fmt(bq)}` : '🚫 Bloqueados: nenhum (R$ 0 · 0 ped.)'); L.push(`✅ Faturável (montado + liberado): ${fmt(fat)}`); }
  const nac = papel === 'diretoria' && F.length > 1 && !abrir;
  if (nac) {
    const mapaN = await mapaGrupoGestao(B).catch(() => null);
    L.push('', '*Por filial / gerência:*');
    for (const [f, x, Lf] of grp(A, (r) => mapaN ? gerenciaDeRca(mapaN, r.filial, r.rca) : r.filial)) { const b = Lf.filter((r) => ehBloq(r.situacao)), fi = soma(b.filter((r) => /FINANC/i.test(r.situacao))), co = soma(b.filter((r) => /COMERC/i.test(r.situacao)));
      L.push(`• *${f}*: ${fmt(x)}` + (modo === 'bloq' && !tipo ? ` (fin. ${R$(fi.v)}/${N(fi.n)} · com. ${R$(co.v)}/${N(co.n)})` : modo === 'total' ? ` · bloqueado ${R$(fi.v + co.v)}/${N(fi.n + co.n)}` : '')); }
    L.push('', `_Para abrir uma filial (motivos, supervisores, vendedores): *${modo === 'bloq' ? 'bloqueados' : 'carteira'} TPH*._`);
  } else {
    const B0 = A.filter((r) => ehBloq(r.situacao));
    if (B0.length && papel !== 'vendedor') {
      L.push('', '*Bloqueados por motivo:*');
      const lm = (m) => titulo(String(m).replace(/:\s*\d{5,}/g, '').replace(/\s+/g, ' ').trim().toLowerCase()) || 'Sem motivo';
      const gm = grp(B0, (r) => r.situacao.replace('Bloqueado ', '').slice(0, 3) + '. · ' + lm(r.motivo)); for (const [m, x] of gm.slice(0, 8)) L.push(`• ${m}: ${fmt(x)}`); if (gm.length > 8) L.push(`_… e mais ${gm.length - 8} motivo(s)_`);
    }
    if (papel === 'gerente' || papel === 'diretoria') { L.push('', '*Por supervisor:*'); for (const [s, x] of grp(A, (r) => supDe.get(r.filial + '|' + String(Number(r.rca))) || '_fora das equipes_')) L.push(`• ${s}: ${fmt(x)}`); }
    if (papel !== 'vendedor') { L.push('', '*Por vendedor:*'); const OCc = await ocultosGestao(db); const gv = grp(A.filter((r) => !ehOculto(OCc, r.filial, r.rca)), (r) => `${r.rca || 'sem código'} - ${nomeCurto(String(r.vendedor || '').replace(/^\s*\d+\s*-\s*/, ''))}`); for (const [v, x] of gv.slice(0, 15)) L.push(`• ${v}: ${fmt(x)}`); if (gv.length > 15) L.push(`_… e mais ${gv.length - 15} vendedores_`); }
    // os mais antigos travados (bloqueados; na carteira total, tambem montado/liberado parado ha 8+ dias)
    const hj = Date.parse(hojeSP() + 'T12:00:00Z'), dias = (r) => Math.round((hj - Date.parse(String(r.entrada) + 'T12:00:00Z')) / 864e5);
    const velhos = A.filter((r) => r.entrada && (ehBloq(r.situacao) || dias(r) >= 8)).sort((a, b) => String(a.entrada).localeCompare(String(b.entrada))).slice(0, 10);
    if (velhos.length) { L.push('', `*⏰ Mais antigos em aberto (${velhos.length}):*`); for (const r of velhos) L.push(`• ${dias(r)} dias · ${String(r.entrada).slice(8, 10)}/${String(r.entrada).slice(5, 7)} · ped. ${r.pedido} · ${titulo(String(r.cliente || '').toLowerCase()).slice(0, 28)} · ${R$(r.valor)} · ${r.situacao.replace('Bloqueado ', 'bloq. ').toLowerCase()}${r.motivo ? ' (' + String(r.motivo).replace(/:\s*\d{5,}/g, '').toLowerCase().slice(0, 40) + ')' : ''}${papel !== 'vendedor' ? ' · ' + (r.rca || 'sem código') : ''}`); }
  }
  // VISAO DO CLIENTE (status do cliente no GEROT) — so nos bloqueados
  const Bq = A.filter((r) => ehBloq(r.situacao));
  if (Bq.length) {
    const cli = (L2) => new Set(L2.map((r) => r.filial + '|' + (r.cnpj || r.cliente))).size;
    const semPos = Bq.filter((r) => /^N/i.test(String(r.pos || ''))), duro = Bq.filter((r) => /BLOQUEADO|EXCLU/i.test(String(r.sc || '')));
    L.push('', '*👥 Clientes:*');
    if (semPos.length) L.push(`• *${N(cli(semPos))} clientes sem compra no mês* com pedido travado (${R$(soma(semPos).v)}): se liberar, são *${N(cli(semPos))} positivações* a mais.`);
    if (duro.length) L.push(`• *${N(cli(duro))} clientes com cadastro bloqueado/definitivo/excluído* (${R$(soma(duro).v)} em ${N(duro.length)} ped.): dificilmente liberam — tratar com o financeiro antes de vender de novo.`);
  }
  const posG = await fontesG(db);
  L.push('', `_Carteira Total do GEROT${posG ? ' (' + posG + ')' : ''} (valor do item conferido contra a tela). Status do cliente e positivado no mês: GEROT._`);
  return L.join(String.fromCharCode(10));
}

// ---------- QUEM PEDIU (Clube da Venda: pedido colocado) ----------
// 22/11/2026 (Vitorio, domingo: "Quem pediu por vendedor?" caiu no 'estou em treinamento'): hoje; se hoje nao tem pedido, o ultimo dia que teve.
// R$ = valor COLOCADO no Clube (pode ser cortado/reprovado depois; faturado e carteira sao do GEROT).
export async function respQuemPediu(B, esc) {
  const db = B.env && B.env.DB; if (!db) return null;
  const F = esc.filiais && esc.filiais.length ? esc.filiais : FILIAIS, hoje = hojeSP();
  const fr = esc.rcas && esc.rcas.length ? ` AND rca IN (${qs(esc.rcas)})` : '';
  let dia = null, P = [], NM = [];
  try {
    const d = await db.prepare(`SELECT MAX(dia) d FROM cv_pedido WHERE dia <= ? AND filial IN (${qs(F)})${fr}`).bind(hoje, ...F, ...(esc.rcas || [])).first();
    dia = d && d.d; if (!dia) return `🧾 *Quem pediu — ${esc.nome}*: nenhum pedido no CEVEN nos últimos dias.`;
    P = (await db.prepare(`SELECT filial, rca, COUNT(DISTINCT pedido) n, COUNT(DISTINCT cliente) c, SUM(total) v FROM cv_pedido WHERE dia = ? AND filial IN (${qs(F)})${fr} GROUP BY filial, rca`).bind(dia, ...F, ...(esc.rcas || [])).all()).results || [];
    NM = (await db.prepare(`SELECT filial, rca, MAX(vendedor) nome FROM gerot_vendedor_mes WHERE mes = ? AND filial IN (${qs(F)}) GROUP BY filial, rca`).bind(dia.slice(0, 7), ...F).all()).results || [];
  } catch (e) { return null; }
  const nm = new Map(NM.map((x) => [x.filial + '|' + x.rca, x.nome]));
  const nomeV = (x) => `${x.rca} - ${nomeCurto(String(nm.get(x.filial + '|' + x.rca) || '').replace(/^\s*\d+\s*-\s*/, '')) || 'sem nome no GEROT'}${F.length > 1 ? ' (' + x.filial + ')' : ''}`;
  const tn = P.reduce((a, x) => a + x.n, 0), tc = P.reduce((a, x) => a + x.c, 0), tv = P.reduce((a, x) => a + (Number(x.v) || 0), 0);
  const dd = `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
  const L = [`🧾 *Quem pediu — ${esc.nome}* · ${dia === hoje ? 'hoje' : dd}`,
    ...(dia !== hoje ? [`_Hoje (${hoje.slice(8, 10)}/${hoje.slice(5, 7)}) ainda sem pedido no Clube; mostrando o último dia com pedido._`] : []),
    `*${N(P.length)}* vendedores · *${N(tn)}* pedidos · ${N(tc)} clientes · *${R$(tv)}* colocados`, ''];
  if (F.length > 1 && !(esc.rcas && esc.rcas.length)) {
    const pf = new Map(); for (const x of P) { const o = pf.get(x.filial) || { q: 0, n: 0, v: 0 }; o.q++; o.n += x.n; o.v += Number(x.v) || 0; pf.set(x.filial, o); }
    L.push('*Por filial:*', ...[...pf].sort((a, b) => b[1].v - a[1].v).map(([f, o]) => `• *${f}*: ${N(o.q)} vend. · ${N(o.n)} ped. · ${R$(o.v)}`), '');
  }
  const OCq = await ocultosGestao(db); const S = P.filter((x) => !ehOculto(OCq, x.filial, x.rca)).sort((a, b) => (Number(b.v) || 0) - (Number(a.v) || 0)), lim = 40;
  L.push('*Por vendedor (maior R$ primeiro):*', ...S.slice(0, lim).map((x, i) => `${i + 1}. ${nomeV(x)} — ${N(x.n)} ped. · ${N(x.c)} cli. · *${R$(x.v)}*`));
  if (S.length > lim) L.push(`_… e mais ${S.length - lim} vendedores — peça por filial (ex.: "quem pediu TPH")._`);
  L.push('', '_CEVEN: pedido colocado. O valor pode mudar com corte ou bloqueio; faturado e carteira vêm do GEROT._');
  return L.join(String.fromCharCode(10));
}

// ---------- JUSTIFICATIVAS DE NAO VENDA (Clube da Venda) ----------
// esc: { filiais, rcas, nome, porVendedor }. modo: 'motivo' (padrao) | 'vendedor' (vendedor x justificativa) | 'just' (justificativa x vendedor)
export async function respJustificativas(B, esc, modo = 'motivo') {
  // 18/11/2026 (Vitorio: "justificativas de nao venda: dia, mes, acumulado / vendedor - supervisor - gerente - diretoria"): HOJE e NO MES lado a lado, em todas as visoes
  const db = B.env && B.env.DB; if (!db) return null;
  // 01/12/2026 (Vitorio: 'justificativas de nao venda em novembro, nao dezembro'): esc.mes = mes citado (mes fechado: sem a coluna 'hoje')
  const mesQ = esc.mes || mesAtual(), passado = mesQ < mesAtual();
  const F = esc.filiais && esc.filiais.length ? esc.filiais : FILIAIS, ini = mesQ + '-01', fimM = mesQ + '-31', hoje = passado ? fimM : hojeSP();
  const fr = esc.rcas && esc.rcas.length ? ` AND rca IN (${qs(esc.rcas)})` : '';
  let J0 = [], V0 = [], d0 = null, JH = [];
  try {
    J0 = (await db.prepare(`SELECT filial, rca, MAX(nome) nome, motivo, COUNT(*) n, SUM(CASE WHEN dia = ? THEN 1 ELSE 0 END) h FROM cv_justificativa WHERE dia >= ? AND dia <= ? AND filial IN (${qs(F)})${fr} GROUP BY filial, rca, motivo`).bind(hoje, ini, fimM, ...F, ...(esc.rcas || [])).all()).results || [];
    V0 = (await db.prepare(`SELECT SUM(roteiros) rot, SUM(CASE WHEN dia = ? THEN roteiros ELSE 0 END) rh FROM cv_venda_dia WHERE dia >= ? AND filial IN (${qs(F)})${fr}`).bind(hoje, ini, ...F, ...(esc.rcas || [])).all()).results || [];
    d0 = (await db.prepare('SELECT MIN(dia) a, MAX(dia) b, COUNT(DISTINCT dia) n FROM cv_justificativa WHERE dia >= ? AND dia <= ?').bind(ini, fimM).first()) || null;
    if (esc.rcas && esc.rcas.length === 1) JH = (await db.prepare('SELECT cliente, fantasia, razao, motivo, data_hora, dias_sem_comprar FROM cv_justificativa WHERE dia = ? AND filial = ? AND rca = ? ORDER BY data_hora').bind(hoje, F[0], String(esc.rcas[0])).all()).results || [];
  } catch (e) { return null; }
  if (!J0.length) return `📋 *Motivos de não venda — ${esc.nome}*: nenhuma justificativa no CEVEN neste mês.`;
  const per = d0 && d0.a ? `${d0.a.slice(8, 10)}/${d0.a.slice(5, 7)} a ${d0.b.slice(8, 10)}/${d0.b.slice(5, 7)}, ${d0.n} dias com leitura` : '';
  const tot = J0.reduce((a, x) => a + x.n, 0), toth = J0.reduce((a, x) => a + (Number(x.h) || 0), 0);
  const rot = V0.reduce((a, x) => a + (Number(x.rot) || 0), 0), roth = V0.reduce((a, x) => a + (Number(x.rh) || 0), 0);
  const tit = (m) => titulo(String(m || 'sem motivo').toLowerCase());
  const mot = new Map(); for (const x of J0) { const m = tit(x.motivo), o = mot.get(m) || { n: 0, h: 0 }; o.n += x.n; o.h += Number(x.h) || 0; mot.set(m, o); }
  const vend = new Map(); for (const x of J0) { const k = x.filial + '|' + x.rca; const o = vend.get(k) || { nome: `${x.rca} - ${nomeCurto(x.nome)}${F.length > 1 ? ' (' + x.filial + ')' : ''}`, n: 0, h: 0, m: new Map() }; o.n += x.n; o.h += Number(x.h) || 0; const m = tit(x.motivo), y = o.m.get(m) || { n: 0, h: 0 }; y.n += x.n; y.h += Number(x.h) || 0; o.m.set(m, y); vend.set(k, o); }
  const hm = (o) => `hoje *${N(o.h)}* · mês *${N(o.n)}*`;
  // 01/12/2026 (Vitorio: 'quero ver os visitados versus justificados em percentual... o Hild com 12 sendo que ele nem fez tudo isso de visita'):
  //   base = VISITAS FEITAS (check-in no Clube), nao a rota planejada. Cada visita: vendeu (pedido no Clube no dia) · justificou na visita · sem venda e sem justificativa.
  //   Justificativa de cliente SEM check-in naquele dia (ex.: 11 do Hild entre 23h08 e 23h16) aparece a parte: 'sem visita'.
  const conv = async (a, b) => {
    try {
      const fv = esc.rcas && esc.rcas.length ? ` AND v.rca IN (${qs(esc.rcas)})` : '';
      const q = `WITH v AS (SELECT DISTINCT dia, filial, rca, cliente FROM cv_checkin v WHERE tipo = 'CHECKIN' AND dia >= ? AND dia <= ? AND filial IN (${qs(F)})${fv}),
        p AS (SELECT DISTINCT dia, filial, CAST(cliente AS TEXT) cliente FROM cv_pedido WHERE dia >= ? AND dia <= ? AND filial IN (${qs(F)})),
        j AS (SELECT DISTINCT dia, filial, rca, CAST(cliente AS TEXT) cliente FROM cv_justificativa WHERE dia >= ? AND dia <= ? AND filial IN (${qs(F)}))
        SELECT COUNT(*) vis, SUM(CASE WHEN p.cliente IS NOT NULL THEN 1 ELSE 0 END) vend, SUM(CASE WHEN p.cliente IS NULL AND j.cliente IS NOT NULL THEN 1 ELSE 0 END) jv
        FROM v LEFT JOIN p ON p.dia = v.dia AND p.filial = v.filial AND p.cliente = CAST(v.cliente AS TEXT) LEFT JOIN j ON j.dia = v.dia AND j.filial = v.filial AND j.rca = v.rca AND j.cliente = CAST(v.cliente AS TEXT)`;
      const r = await db.prepare(q).bind(a, b, ...F, ...(esc.rcas || []), a, b, ...F, a, b, ...F).first();
      const js = await db.prepare(`SELECT COUNT(*) n FROM cv_justificativa j WHERE dia >= ? AND dia <= ? AND filial IN (${qs(F)})${fr} AND NOT EXISTS (SELECT 1 FROM cv_checkin c WHERE c.tipo = 'CHECKIN' AND c.dia = j.dia AND c.filial = j.filial AND c.rca = j.rca AND CAST(c.cliente AS TEXT) = CAST(j.cliente AS TEXT))`).bind(a, b, ...F, ...(esc.rcas || [])).first();
      return { vis: Number(r && r.vis) || 0, vend: Number(r && r.vend) || 0, jv: Number(r && r.jv) || 0, sv: Number(js && js.n) || 0 };
    } catch (e) { return null; }
  };
  const lin = (rot0, c) => !c ? null : !c.vis ? `*${rot0}:* nenhuma visita com check-in no Clube${c.sv ? ` · 📵 ${N(c.sv)} justificativa(s) sem visita` : ''}` : `*${rot0}:* *${N(c.vis)}* visitas · ✅ ${N(c.vend)} com venda (${pc(c.vend, c.vis)}) · 📋 ${N(c.jv)} justificadas na visita (${pc(c.jv, c.vis)}) · ⚠️ ${N(Math.max(0, c.vis - c.vend - c.jv))} sem venda e sem justificativa (${pc(Math.max(0, c.vis - c.vend - c.jv), c.vis)})${c.sv ? `\n   📵 *${N(c.sv)}* justificativa(s) *sem visita* (cliente sem check-in no dia: feitas fora da rota ou a distância)` : ''}`;
  const nomeMesQ = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(mesQ.slice(5)) - 1];
  const cH = passado ? null : await conv(hoje, hoje), cM = await conv(ini, passado ? fimM : hoje);
  const L = [`📋 *Motivos de não venda — ${esc.nome}*${passado ? ` · ${nomeMesQ} (mês fechado)` : ''}`, ...[lin('Hoje', cH), (!passado && ini === hoje) ? null : lin(passado ? 'No mês' : 'No mês até hoje', cM)].filter(Boolean), ...(mesQ < '2026-11' || (mesQ === '2026-11') ? ['_Visitas com check-in no Clube gravadas desde 12/11._'] : [])];
  if (modo === 'vendedor') {
    L.push('', '*Vendedor × justificativa* _(hoje · mês)_:');
    for (const o of [...vend.values()].sort((a, b) => b.n - a.n).slice(0, 15)) L.push(`• *${o.nome}*: ${hm(o)} — ${[...o.m].sort((a, b) => b[1].n - a[1].n).slice(0, 3).map(([m, y]) => `${m} ${y.n}${y.h ? ` (${y.h} hoje)` : ''}`).join(' · ')}`);
  } else if (modo === 'just') {
    L.push('', '*Justificativa × vendedor* _(quem mais usou no mês)_:');
    for (const [m, o] of [...mot].sort((a, b) => b[1].n - a[1].n).slice(0, 8)) { const top = [...vend.values()].map((v) => [v.nome, (v.m.get(m) || { n: 0 }).n]).filter(([, q]) => q).sort((a, b) => b[1] - a[1]).slice(0, 3); L.push(`• *${m}* (${hm(o)}): ${top.map(([nm, q]) => `${nm} ${q}`).join(' · ')}`); }
  } else {
    L.push('', '*Motivos* _(hoje · mês)_:', ...[...mot].sort((a, b) => b[1].n - a[1].n).slice(0, 10).map(([m, o]) => `• ${m}: ${N(o.h)} · ${N(o.n)} (${pc(o.n, tot)})`));
    if (F.length > 1) { const pf = new Map(); for (const x of J0) { const o = pf.get(x.filial) || { n: 0, h: 0 }; o.n += x.n; o.h += Number(x.h) || 0; pf.set(x.filial, o); } L.push('', '*Por filial* _(hoje · mês)_:', [...pf].sort((a, b) => b[1].n - a[1].n).map(([f, o]) => `${f} ${N(o.h)}·${N(o.n)}`).join(' · ')); }
    if (!(esc.rcas && esc.rcas.length === 1)) L.push('', '*Quem mais justificou* _(hoje · mês)_:', ...[...vend.values()].sort((a, b) => b.n - a.n).slice(0, 5).map((o) => `• ${o.nome}: ${N(o.h)} · ${N(o.n)} · mais "${[...o.m].sort((a, b) => b[1].n - a[1].n)[0][0]}"`));
  }
  if (JH.length) L.push('', `*Hoje, cliente a cliente (${JH.length}):*`, ...JH.slice(0, 15).map((j) => `• ${String(j.data_hora || '').slice(11, 16)} · ${titulo(String(j.fantasia || j.razao || 'cliente').toLowerCase())} (#${j.cliente}) · ${tit(j.motivo)}`));
  L.push('', esc.rcas && esc.rcas.length === 1 ? '_CEVEN._' : '_CEVEN · peça "justificativas por vendedor" (vendedor × motivo) ou "justificativas por motivo" (motivo × vendedor)._');
  return L.join(String.fromCharCode(10));
}

// ---------- VISITAS (Clube da Venda): hoje e no mes, por filial / supervisor / vendedor ----------
export async function respVisitasClube(B, esc, por) {
  const db = B.env && B.env.DB; if (!db) return null;
  const F = esc.filiais && esc.filiais.length ? esc.filiais : FILIAIS, hoje = hojeSP(), ini = mesAtual() + '-01';
  const fr = esc.rcas && esc.rcas.length ? ` AND rca IN (${qs(esc.rcas)})` : '';
  let H = [], M = [], d0 = null;
  try {
    H = (await db.prepare(`SELECT filial, rca, nome, sup_cod, roteiros r, visitas_rota v, ped_rota p, lido_em FROM cv_venda_dia WHERE dia = ? AND filial IN (${qs(F)})${fr}`).bind(hoje, ...F, ...(esc.rcas || [])).all()).results || [];
    M = (await db.prepare(`SELECT filial, rca, MAX(nome) nome, MAX(sup_cod) sup_cod, SUM(roteiros) r, SUM(visitas_rota) v, SUM(ped_rota) p FROM cv_venda_dia WHERE dia >= ? AND filial IN (${qs(F)})${fr} GROUP BY filial, rca`).bind(ini, ...F, ...(esc.rcas || [])).all()).results || [];
    d0 = await db.prepare('SELECT MIN(dia) a FROM cv_venda_dia WHERE dia >= ?').bind(ini).first();
  } catch (e) { return null; }
  // 01/12/2026 (Vitorio: 'visitas... tem que ser foco nas visitas do time de varejo' e 'o calculo das vendas tem que ser em cima das visitas realizadas'):
  //   so VAREJO (canal da Gestao de Equipe; AS fora) e conversao = pedidos na rota / visitas FEITAS
  try {
    const cg = JSON.parse(((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()) || {}).conteudo_json || '{}');
    const AS = new Set(); for (const [fl, L0] of Object.entries(cg.filiais || {})) for (const v of L0 || []) if (/^(AS|PET AS)$/i.test(String(v.canal || '').trim())) AS.add(String(fl).slice(0, 3).toUpperCase() + '|' + Number(v.rca));
    if (AS.size) { const ok = (x) => !AS.has(x.filial + '|' + Number(x.rca)); H = H.filter(ok); M = M.filter(ok); }
  } catch (e) { /* sem Gestao: segue com todos */ }
  if (!M.length) return `🚶 *Visitas — ${esc.nome}*: sem leitura do CEVEN neste mês.`;
  const soma = (A) => A.reduce((a, x) => ({ r: a.r + (Number(x.r) || 0), v: a.v + (Number(x.v) || 0), p: a.p + (Number(x.p) || 0) }), { r: 0, v: 0, p: 0 });
  const th = soma(H), tm = soma(M), lido = H.map((x) => x.lido_em).filter(Boolean).sort().pop();
  const chave = (x) => (por === 'filial' ? x.filial : por === 'supervisor' ? x.filial + '|' + (x.sup_cod || '?') : x.filial + '|' + x.rca);
  const grp = new Map(); for (const x of M) { const k = chave(x); const o = grp.get(k) || { nome: por === 'filial' ? x.filial : por === 'supervisor' ? `sup. ${x.sup_cod || '?'}${F.length > 1 ? ' (' + x.filial + ')' : ''}` : `${x.rca} - ${nomeCurto(x.nome)}${F.length > 1 ? ' (' + x.filial + ')' : ''}`, m: { r: 0, v: 0, p: 0 }, h: { r: 0, v: 0, p: 0 } }; o.m = soma([o.m, x]); grp.set(k, o); }
  for (const x of H) { const o = grp.get(chave(x)); if (o) o.h = soma([o.h, x]); }
  if (por === 'vendedor') { const OCv = await ocultosGestao(db); for (const x of M) if (ehOculto(OCv, x.filial, x.rca)) grp.delete(chave(x)); }
  // nome do supervisor (Gestao de Equipe via escopo, se veio)
  if (por === 'supervisor' && esc.supNomes) for (const [k, o] of grp) { const nm = esc.supNomes.get(k); if (nm) o.nome = nm; }
  const L = [`🚶 *Plano de visitas — ${esc.nome}* (varejo)`, (th.r ? `*Hoje:* ${N(th.v)} visitas feitas de ${N(th.r)} planejadas (${pc(th.v, th.r)}) · ✅ com pedido na rota ${N(th.p)} → *conversão ${pc(th.p, th.v)}* das visitas feitas` : `*Hoje:* sem rota planejada no CEVEN${[0, 6].includes(new Date(hojeSP() + 'T12:00:00Z').getUTCDay()) ? ' (fim de semana)' : ''}.`),
    `*Mês${d0 && d0.a ? ' (desde ' + d0.a.slice(8, 10) + '/' + d0.a.slice(5, 7) + ')' : ''}:* ${N(tm.v)} feitas de ${N(tm.r)} (${pc(tm.v, tm.r)}) · com pedido ${N(tm.p)} → conversão ${pc(tm.p, tm.v)}`, '',
    `*Por ${por} — menor aderência no mês primeiro (mês${th.r ? ' · hoje' : ''}):*`];
  for (const o of [...grp.values()].filter((o) => o.m.r > 0).sort((a, b) => (a.m.v / a.m.r) - (b.m.v / b.m.r)).slice(0, 15)) L.push(`• ${o.nome}: ${pc(o.m.v, o.m.r)} (${N(o.m.v)}/${N(o.m.r)}) · conv. ${pc(o.m.p, o.m.v)}${o.h.r ? ` · hoje ${N(o.h.v)}/${N(o.h.r)}` : ''}`);
  L.push('', `_CEVEN${lido ? ' · ' + new Date(lido).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) : ''} · só varejo (AS fora) · aderência = visitas feitas ÷ planejadas · conversão = pedidos na rota ÷ visitas feitas. Peça por filial, por supervisor ou por vendedor._`);
  return L.join('\n');
}

// ---------- FATURADO ATE A DATA x MES PASSADO ATE A MESMA DATA (GEROT, pela data do faturamento) ----------
export async function respAteData(B, filiais, nome) {
  const db = B.env && B.env.DB; if (!db) return null;
  const F = filiais && filiais.length ? filiais : FILIAIS, hoje = hojeSP(), dia = hoje.slice(8, 10);
  const m0 = mesAtual(), [y, m] = m0.split('-').map(Number), m1 = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const lim1 = `${m1}-${dia}`;
  let A = [], P = [], M3 = [];
  try {
    // 18/11/2026: faturado por FILIAL x DIA do GEROT (a soma pelos pedidos deixava de fora notas sem pedido)
    const q = (mes, ate) => db.prepare(`SELECT filial, SUM(json_extract(dados, '$."Faturado líquido (R$)"')) f FROM gerot_filial_dia WHERE mes = ? AND data <= ? AND filial IN (${qs(F)}) GROUP BY filial`).bind(mes, ate, ...F).all();
    A = (await q(m0, hoje)).results || []; P = (await q(m1, lim1)).results || [];
    // Evandro, 18/11/2026: "media dos ultimos 3 meses ate a data" -> M-1, M-2 e M-3 ate o mesmo dia; so entra mes que o GEROT tem
    for (const k of [1, 2, 3]) { const mk = new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7); const r = (await q(mk, mk + '-' + dia)).results || []; if (r.length) M3.push({ mes: mk, r }); }
  } catch (e) { return null; }
  if (!P.length) return `📊 *Até a data — ${nome}*: ainda não tenho os pedidos de ${m1.slice(5)}/${m1.slice(0, 4)} do GEROT para comparar.`;
  const mapa = new Map(); for (const x of A) mapa.set(x.filial, { a: Number(x.f) || 0, p: 0 }); for (const x of P) { const o = mapa.get(x.filial) || { a: 0, p: 0 }; o.p = Number(x.f) || 0; mapa.set(x.filial, o); }
  const ta = [...mapa.values()].reduce((s, o) => s + o.a, 0), tp = [...mapa.values()].reduce((s, o) => s + o.p, 0);
  const dl = (a, b) => { if (!b) return ''; const d = (a / b - 1) * 100; return `${d >= 0 ? '▲ +' : '▼ '}${d.toFixed(1).replace('.', ',')}%`; };
  const L = [`📊 *Faturado até o dia ${dia} — ${nome}*`, `Este mês: *${R$(ta)}* · mês passado até o dia ${dia}: ${R$(tp)} → *${dl(ta, tp)}*`];
  const med = new Map(); for (const { r } of M3) for (const x of r) med.set(x.filial, (med.get(x.filial) || 0) + (Number(x.f) || 0) / M3.length);
  const tm = [...med.values()].reduce((s2, v) => s2 + v, 0);
  if (M3.length) L.push(`Média de ${M3.length === 3 ? '3 meses' : M3.length + ' mês(es) (' + M3.map((x) => x.mes.slice(5)).join(', ') + ')'} até o dia ${dia}: ${R$(tm)} → *${dl(ta, tm)}*`);
  // 21/11/2026 (Evandro: "compare o faturamento REAL MAIS PENDENTE de hoje com a media dos ultimos 3 meses ate a data"): faturado + carteira pendente de agora
  // 21/11/2026 (Vitorio: "coloca a tendencia correta"): real + pendente de hoje e a TENDENCIA do GEROT (captacao do mes / meta ideal de hoje) — a mesma regua do card do Brasil
  let G = null; try { G = await db.prepare(`SELECT SUM(json_extract(dados, '$."Carteira pendente (R$)"')) c, SUM(json_extract(dados, '$."Meta (R$)"')) m, SUM(json_extract(dados, '$."Captação (R$)"')) cap, SUM(json_extract(dados, '$."Meta Ideal captação (R$)"')) ideal FROM gerot_filial_mes WHERE mes = ? AND filial IN (${qs(F)})`).bind(m0, ...F).first(); } catch (e) { G = null; }
  if (G && Number(G.m) > 0) {
    const cart = Number(G.c) || 0, meta = Number(G.m), cap = Number(G.cap) || 0, ideal = Number(G.ideal) || 0, rit = ideal ? cap / ideal * 100 : null;
    L.push('', `*Real + pendente de hoje:* ${R$(ta)} + ${R$(cart)} = *${R$(ta + cart)}* · *${(((ta + cart) / meta) * 100).toFixed(1).replace('.', ',')}%* da meta (${R$(meta)})`);
    if (rit != null) L.push(`📈 *Tendência (GEROT):* captação ${R$(cap)} = *${rit.toFixed(1).replace('.', ',')}%* do ideal para hoje (${R$(ideal)}) → no ritmo de hoje fecha em *${rit.toFixed(1).replace('.', ',')}%* da meta`);
  }
  if (mapa.size > 1) L.push('', '*Por filial:*', ...[...mapa].sort((a, b) => (b[1].a / (b[1].p || 1)) - (a[1].a / (a[1].p || 1))).map(([f, o]) => `• *${f}*: ${R$(o.a)} · mês passado ${R$(o.p)} ${dl(o.a, o.p)}${med.has(f) ? ' · média ' + R$(med.get(f)) + ' ' + dl(o.a, med.get(f)) : ''}`));
  L.push('', '_GEROT · faturado líquido pela data da nota, do dia 1º até o mesmo dia em cada mês._');
  return L.join('\n');
}

// ---------- DEVOLUCAO POR MOTIVO (tela Devolucoes do GEROT) ----------
const LIGA_VERMELHO = /CLIENTE NAO PEDIU/, LIGA_GOLCONTRA = /SEM DINHEIRO|COND.{1,3}PAGTO|EMITIU COD|PEDIDO DUPLICADO|RECUSOU MERC|PRECO DIFERENTE/;
export async function respDevolucaoMotivo(B, filiais, nome) {
  const db = B.env && B.env.DB; if (!db) return null;
  const uma = filiais && filiais.length === 1 ? filiais[0] : '';
  let R = [], em = null;
  try { R = (await db.prepare('SELECT motivo, valor, notas, clientes, em FROM gerot_devolucao_motivo WHERE mes = ? AND filial = ? ORDER BY valor DESC').bind(mesAtual(), uma).all()).results || []; em = R[0] && R[0].em; } catch (e) { return null; }
  if (!R.length) return null;
  try { const g = await db.prepare('SELECT MAX(em) em FROM gerot_coleta_status WHERE mes = ?').bind(mesAtual()).first(); if (g && g.em && (!em || g.em > em)) em = g.em; } catch (e) { /* fica a hora da linha */ }   // linha igual nao e regravada: a hora da leitura e a da coleta
  const tot = R.reduce((a, x) => a + (Number(x.valor) || 0), 0), notas = R.reduce((a, x) => a + (Number(x.notas) || 0), 0);
  // 23/11/2026 (dicionario 3.3): o valor do mes e o do GEROT por filial; a tela de motivos pode estar noutra carga
  let devF = null; try { const r0 = await db.prepare(`SELECT SUM(json_extract(dados, '$."Devolução (R$)"')) d FROM gerot_filial_mes WHERE mes = ?${uma ? ' AND filial = ?' : ''}`).bind(mesAtual(), ...(uma ? [uma] : [])).first(); devF = r0 && r0.d != null ? Number(r0.d) : null; } catch (e) { devF = null; }
  const L = [`↩️ *Devolução por motivo — ${nome}* · ${mesAtual().slice(5)}/${mesAtual().slice(0, 4)}`, ...(devF != null ? [`Devolução do mês (GEROT): *${R$(devF)}*`] : []), uma ? `Total com motivo lido *${R$(tot)}*` : `Total *${R$(tot)}* em *${N(notas)}* notas`, '_🟥 = cliente não pediu · ⚽ = motivo comercial_', ''];
  for (const x of R.slice(0, 14)) L.push(`${LIGA_VERMELHO.test(x.motivo) ? '🟥' : LIGA_GOLCONTRA.test(x.motivo) ? '⚽' : '•'} ${titulo(String(x.motivo).toLowerCase())}: *${R$(x.valor)}* (${pc(x.valor, tot)})${uma ? '' : ` · ${N(x.notas)} nota(s)`} · ${N(x.clientes)} cliente(s)`   /* 18/11: notas por filial nao bate com o total do GEROT (valor e clientes batem); fica fora ate corrigir a leitura */);
  if (R.length > 14) L.push(`… e mais ${R.length - 14} motivo(s)`);
  if (!uma) { try { const { results: F } = await db.prepare("SELECT filial, valor FROM gerot_devolucao_motivo WHERE mes = ? AND motivo = 'CLIENTE NAO PEDIU' AND filial <> '' ORDER BY valor DESC").bind(mesAtual()).all(); if (F && F.length) L.push('', '*"Cliente não pediu" por filial:* ' + F.map((x) => `${x.filial} ${R$(x.valor)}`).join(' · ')); } catch (e) { /* sem filial */ } }
  L.push('', `_GEROT · tela Devoluções, por motivo${em ? ' · lido ' + new Date(em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}${!uma ? '. Peça "devolução por motivo" + a sigla da filial para abrir uma.' : ''}_`);
  return L.join(String.fromCharCode(10));
}

// ---------- GAP POR CLIENTE x MEDIA DOS 3 MESES (Evandro Servat, 18/11/2026) ----------
// Media mensal do faturado liquido do cliente nos 3 meses fechados (GEROT, gerot_cliente_mes) x o que ele ja faturou neste mes.
// "Falta" = quanto falta para o cliente voltar a media (nao e projecao). So entra mes que o GEROT tem; a resposta diz quais.
export async function respGapClientes(B, e) {
  const db = B.env && B.env.DB; if (!db) return null;
  const m0 = mesAtual(), [y, m] = m0.split('-').map(Number), M = [1, 2, 3].map((k) => new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7));
  const F = e.filiais && e.filiais.length ? e.filiais : FILIAIS, R = e.rcas && e.rcas.length ? e.rcas.map(String) : null;
  let tem = [];
  try { tem = ((await db.prepare(`SELECT DISTINCT mes FROM gerot_cliente_mes WHERE mes IN (${qs(M)}) AND filial = ?`).bind(...M, F[0]).all()).results || []).map((x) => x.mes).sort(); } catch (e2) { return null; }
  if (!tem.length) return `📉 *Gap por cliente — ${e.nome}*: ainda não tenho os meses ${M.map((x) => x.slice(5)).join(', ')} por cliente do GEROT.`;
  const FAT = `json_extract(dados, '$."Faturado líquido (R$)"')`;
  const filtro = `mes IN (${qs([m0, ...tem])}) AND filial IN (${qs(F)})${R ? ` AND rca IN (${qs(R)})` : ''}`, binds = [m0, ...tem, ...F, ...(R || [])];
  const G = `SELECT filial, cliente, MAX(nome) nome, MAX(CASE WHEN mes = '${m0}' THEN rca END) rca, MAX(rca) rca2, SUM(CASE WHEN mes = '${m0}' THEN ${FAT} ELSE 0 END) atual, SUM(CASE WHEN mes <> '${m0}' THEN ${FAT} ELSE 0 END) / ${tem.length}.0 media FROM gerot_cliente_mes WHERE ${filtro} GROUP BY filial, cliente HAVING media > 0 AND atual < media`;
  let T = null, top = [], porF = [];
  try {
    [T, top, porF] = await Promise.all([
      db.prepare(`SELECT COUNT(*) n, SUM(media - atual) gap, SUM(CASE WHEN atual <= 0 THEN 1 ELSE 0 END) zer FROM (${G})`).bind(...binds).first(),
      db.prepare(`${G} ORDER BY (media - atual) DESC LIMIT 15`).bind(...binds).all().then((x) => x.results || []),
      F.length > 1 ? db.prepare(`SELECT filial, COUNT(*) n, SUM(media - atual) gap FROM (${G}) GROUP BY filial ORDER BY gap DESC`).bind(...binds).all().then((x) => x.results || []) : Promise.resolve([]),
    ]);
  } catch (e2) { return null; }
  if (!T || !T.n) return `📉 *Gap por cliente — ${e.nome}*: nenhum cliente abaixo da média mensal de ${tem.map((x) => x.slice(5)).join(', ')}.`;
  const dia = hojeSP().slice(8, 10), mm = tem.map((x) => x.slice(5) + '/' + x.slice(2, 4)).join(', ');
  const L = [`📉 *Clientes abaixo da média de ${tem.length === 3 ? '3 meses' : tem.length + ' mês(es)'} — ${e.nome}*`,
    `*${N(T.n)}* clientes faturaram menos este mês (até o dia ${dia}) do que a média mensal de ${mm} · faltam *${R$(T.gap)}* para voltarem à média`,
    `Desses, *${N(T.zer)}* ainda não faturaram nada no mês.`];
  if (porF.length) L.push('', '*Por filial (clientes · falta):*', ...porF.map((x) => `• *${x.filial}*: ${N(x.n)} · ${R$(x.gap)}`));
  L.push('', `*Maiores gaps:*`, '_Cliente · vendedor · este mês · média · falta_');
  // vendedor = 'codigo - Nome' (gerot_vendedor_mes do mes); o GEROT guarda meses antigos como 'H|NOME' -> mostra o nome
  const NV = new Map(); try { for (const r of (await db.prepare(`SELECT filial, rca, MAX(vendedor) v FROM gerot_vendedor_mes WHERE mes = ? AND filial IN (${qs(F)}) GROUP BY filial, rca`).bind(m0, ...F).all()).results || []) NV.set(r.filial + '|' + r.rca, r.v); } catch (e2) { /* so o codigo */ }
  const vend = (x) => { const r = String(x.rca || x.rca2 || ''); if (!r) return '—'; if (r.startsWith('H|')) return nomeCurto(r.slice(2)); const n = NV.get(x.filial + '|' + r); return n ? r + ' - ' + nomeCurto(n) : r; };
  for (const x of top) L.push(`• ${titulo(String(x.nome || 'cliente ' + x.cliente).toLowerCase())} (#${x.cliente}) · ${F.length > 1 ? x.filial + ' ' : ''}${vend(x)} · ${R$(x.atual)} · ${R$(x.media)} · *${R$(x.media - x.atual)}*`);
  L.push('', `_GEROT · faturado líquido por cliente; média dos meses fechados ${mm}. "Falta" é quanto falta para voltar à média, não é projeção._`);
  return L.join(String.fromCharCode(10));
}

// ---------- CORTES DA GESTAO (comercial x logistico — o "motivo" do corte no GEROT) ----------
// Vitorio, 18/11/2026: "cortes tambem tem por motivo igual o CEVEN". A tela Cortes do GEROT abre o corte em COMERCIAL e LOGISTICO (nao ha outro motivo nela).
// Brasil = por filial; filial = por supervisor; supervisor/grupo = por vendedor. Mesmo numero da tela (gerot_*_mes).
export async function respCortesGestao(B, e) {
  const db = B.env && B.env.DB; if (!db) return null;
  const mes = mesAtual(), F = e.filiais && e.filiais.length ? e.filiais : FILIAIS;
  const C = `SUM(json_extract(dados, '$."Corte comercial (R$)"')) com, SUM(json_extract(dados, '$."Corte logístico (R$)"')) log, SUM(json_extract(dados, '$."Faturado bruto (R$)"')) bru`;
  let R = [], por = '';
  try {
    if (e.rcas && e.rcas.length) { por = 'vendedor'; R = (await db.prepare(`SELECT rca || ' - ' || vendedor k, ${C} FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? AND rca IN (${qs(e.rcas)}) GROUP BY rca`).bind(mes, F[0], ...e.rcas.map(String)).all()).results || []; }
    else if (F.length === 1) { por = 'supervisor'; R = (await db.prepare(`SELECT cod_sup || ' - ' || supervisor k, ${C} FROM gerot_supervisor_mes WHERE mes = ? AND filial = ? GROUP BY cod_sup`).bind(mes, F[0]).all()).results || []; }
    else { por = 'filial'; R = (await db.prepare(`SELECT filial k, ${C} FROM gerot_filial_mes WHERE mes = ? AND filial IN (${qs(F)}) GROUP BY filial`).bind(mes, ...F).all()).results || []; }
  } catch (e2) { return null; }
  R = R.map((x) => ({ ...x, com: Number(x.com) || 0, log: Number(x.log) || 0, bru: Number(x.bru) || 0 })).filter((x) => x.com + x.log > 0).sort((a, b) => (b.com + b.log) - (a.com + a.log));
  const tc = R.reduce((a, x) => a + x.com, 0), tl = R.reduce((a, x) => a + x.log, 0), tb = R.reduce((a, x) => a + x.bru, 0);
  if (!R.length) return `✂️ *Cortes do mês — ${e.nome}*: nenhum corte no GEROT em ${mes.slice(5)}/${mes.slice(0, 4)}. 👏`;
  const nomeK = (k) => por === 'filial' ? `*${k}*` : String(k).replace(/^(\d+) - (.*)$/, (m, c, n) => `${c} - ${nomeCurto(n)}`);
  const L = [`✂️ *Cortes do mês — ${e.nome}*`, `Total *${R$(tc + tl)}*${tb ? ` (${pc(tc + tl, tb)} do faturado bruto)` : ''}`, `• Comercial: *${R$(tc)}* (${pc(tc, tc + tl)})`, `• Logístico: *${R$(tl)}* (${pc(tl, tc + tl)})`,
    '_Comercial = decisão de venda (preço, crédito, regra) · logístico = faltou produto no estoque._', '', `*Por ${por} (total · comercial · logístico):*`];
  for (const x of R.slice(0, 15)) L.push(`• ${nomeK(x.k)}: ${R$(x.com + x.log)} · ${R$(x.com)} · ${R$(x.log)}`);
  if (R.length > 15) L.push(`… e mais ${R.length - 15}`);
  L.push('', `_GEROT · tela Cortes (comercial × logístico é o motivo que o GEROT dá). Peça "cortes por indústria" ou "meus cortes" para o pedido._`);
  return L.join(String.fromCharCode(10));
}

// ---------- DEVOLUCAO POR MOTIVO POR VENDEDOR (Motivo > Filial > Supervisor > Vendedor no GEROT; gerot_devolucao_motivo_vend) ----------
// esc: { filiais:[uma], rcas?:[...], nome }. Vendedor = so ele; supervisor/grupo = a equipe aberta por vendedor; filial = os vendedores com mais devolucao.
export async function respDevolucaoMotivoVend(B, esc) {
  const db = B.env && B.env.DB; if (!db) return null;
  const fil = esc.filiais && esc.filiais[0]; if (!fil) return null;
  const R = esc.rcas && esc.rcas.length ? esc.rcas.map(String) : null;
  let X = [], em = null;
  try { X = (await db.prepare(`SELECT motivo, rca, vendedor, valor, clientes, em FROM gerot_devolucao_motivo_vend WHERE mes = ? AND filial = ?${R ? ` AND rca IN (${qs(R)})` : ''}`).bind(mesAtual(), fil, ...(R || [])).all()).results || []; } catch (e) { return null; }
  if (!X.length) return null;
  em = X.reduce((a, x) => (x.em > a ? x.em : a), '');
  try { const gUlt = await db.prepare('SELECT MAX(em) ult FROM gerot_devolucao_motivo_vend WHERE mes = ?').bind(mesAtual()).first(); if (gUlt && gUlt.ult && gUlt.ult > em) em = gUlt.ult; } catch (e) { /* fica o da linha */ }
  const tot = X.reduce((a, x) => a + (Number(x.valor) || 0), 0), um = R && R.length === 1;
  const mot = new Map(); for (const x of X) mot.set(x.motivo, (mot.get(x.motivo) || 0) + (Number(x.valor) || 0));
  const marca = (m) => (LIGA_VERMELHO.test(m) ? '🟥' : LIGA_GOLCONTRA.test(m) ? '⚽' : '•');
  // 23/11/2026 (dicionario 3.3): o VALOR do mes e o do GEROT por nivel (Devolucao R$); a tela de motivos pode estar numa carga diferente
  let devG = null; try { const { kpisMes } = await import('../../fatos/index.js'); const K = await kpisMes(db, R ? { nivel: R.length === 1 ? 'vendedor' : 'grupo', filiais: [fil], rcas: R } : { nivel: 'filial', filiais: [fil] }); devG = K ? K.dev : null; } catch (e) { devG = null; }
  const L = [`↩️ *Devolução por motivo — ${esc.nome}* · ${mesAtual().slice(5)}/${mesAtual().slice(0, 4)}`, ...(devG != null ? [`Devolução do mês (GEROT): *${R$(devG)}*`] : []), `Total com motivo lido: *${R$(tot)}*`, '_🟥 = cliente não pediu · ⚽ = motivo comercial_', ''];
  for (const [m, v] of [...mot].sort((a, b) => b[1] - a[1]).slice(0, 10)) L.push(`${marca(m)} ${titulo(String(m).toLowerCase())}: *${R$(v)}* (${pc(v, tot)})`);
  if (!um) {
    const OCd = await ocultosGestao(db); const pv = new Map(); for (const x of X.filter((y) => !ehOculto(OCd, fil, y.rca))) { const o = pv.get(x.rca) || { nome: `${x.rca} - ${nomeCurto(x.vendedor)}`, v: 0, m: new Map() }; o.v += Number(x.valor) || 0; o.m.set(x.motivo, (o.m.get(x.motivo) || 0) + (Number(x.valor) || 0)); pv.set(x.rca, o); }
    L.push('', '*Por vendedor (maior motivo):*');
    const PV = [...pv.values()].sort((a, b) => b.v - a.v);
    for (const o of PV.slice(0, 12)) { const [m1, v1] = [...o.m].sort((a, b) => b[1] - a[1])[0]; L.push(`• *${o.nome}*: ${R$(o.v)} · ${marca(m1)} ${titulo(String(m1).toLowerCase())} ${R$(v1)}`); }
    if (PV.length > 12) L.push(`… e mais ${PV.length - 12} vendedores (${R$(PV.slice(12).reduce((a, o) => a + o.v, 0))})`);
  }
  L.push('', `_GEROT · tela Devoluções (motivo › filial › supervisor › vendedor)${em ? ' · lido ' + new Date(em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}._`);
  return L.join(String.fromCharCode(10));
}

// ---------- FILIAL x INDUSTRIA (Rudinei, 12 e 13/11/2026: "resumo de vendas por filial x industria" / "como esta a venda por industria de cada filial") ----------
// Uma linha por filial: % (faturado + a faturar / meta) e as 6 industrias de maior meta com o % de cada uma. GEROT (gerot_vendas).
export async function respFilialXIndustria(B, filiais) {
  const db = B.env && B.env.DB; if (!db) return null;
  const F = filiais && filiais.length ? filiais : FILIAIS, mes = mesAtual();
  const K = (k) => `SUM(json_extract(dados, '$."${k}"'))`;
  let R = [], mapa = null;
  try {
    const [rRes, mRes] = await Promise.all([
      db.prepare(`SELECT filial, CASE WHEN filial IN ('MCD','TPH','TPA') THEN rca ELSE '' END rca, fornecedor, ${K('Meta (R$)')} m, ${K('Faturado líquido (R$)')} f, ${K('Carteira pendente (R$)')} c FROM gerot_vendas WHERE mes = ? AND filial IN (${qs(F)}) GROUP BY filial, CASE WHEN filial IN ('MCD','TPH','TPA') THEN rca ELSE '' END, fornecedor`).bind(mes, ...F).all(),
      F.length > 1 ? mapaGrupoGestao(B).catch(() => null) : Promise.resolve(null),
    ]);
    R = rRes.results || [];
    mapa = mRes;
  } catch (e) { return null; }
  if (!R.length) return null;
  let nomeF = (n) => titulo(String(n || '').replace(/^[A-Z]\s*-\s*/, '').replace(/#\d+.*$/, '').toLowerCase()).trim().split(' ').slice(0, 2).join(' ');
  try { const { nomeForn } = await import('./metas_industria.js'); if (nomeForn) { const cru = nomeF; nomeF = (n) => nomeForn(n) || cru(n); } } catch (e) { /* nome cru */ }
  const pf = new Map();
  for (const x of R) {
    const gk = F.length > 1 && mapa ? gerenciaDeRca(mapa, x.filial, x.rca) : x.filial;
    const o = pf.get(gk) || { m: 0, v: 0, indMap: new Map() };
    const m = Number(x.m) || 0, v = (Number(x.f) || 0) + (Number(x.c) || 0);
    o.m += m; o.v += v;
    if (m > 0 || v > 0) {
      const fn = nomeF(x.fornecedor);
      const curI = o.indMap.get(fn) || { n: fn, m: 0, v: 0 };
      curI.m += m; curI.v += v;
      o.indMap.set(fn, curI);
    }
    pf.set(gk, o);
  }
  const p = (v, m) => (m ? Math.round(v / m * 100) + '%' : '—');
  const L = [`🏭 *Filial / gerência × indústria* · ${mes.slice(5)}/${mes.slice(0, 4)}`, '_% = (faturado + a faturar) ÷ meta · as 6 indústrias de maior meta de cada carteira_', ''];
  for (const [f, o] of [...pf].filter(([k, y]) => !k.endsWith('· Outros') || y.m > 0 || y.v > 0).sort((a, b) => (b[1].v / (b[1].m || 1)) - (a[1].v / (a[1].m || 1)))) {
    const inds = [...o.indMap.values()].filter((x) => x.m > 0).sort((a, b) => b.m - a.m).slice(0, 6);
    L.push(`*${f}* ${p(o.v, o.m)}: ${inds.map((x) => `${x.n} ${p(x.v, x.m)}`).join(' · ')}`);
  }
  L.push('', '_GEROT · peça "indústrias de TPH" para todas as indústrias de uma filial._');
  return L.join(String.fromCharCode(10));
}

// ---------- MIX DE PRODUTO (GEROT "SKU / Cliente (mix)") ----------
// 21/11/2026 (bateria real: "mix do vendedor Jaime", "meta de mix do 1131 em outubro", "minha rota e mix"): o mix e do GEROT, por nivel (nunca media de media).
// esc: { filiais, rca } vendedor · { filiais, rcas } equipe · { filiais:[1] } filial por supervisor · { nacional } por filial. mes = 'AAAA-MM' (padrao: atual).
export async function respMixGerot(B, esc, mes0, pediuMeta) {
  const db = B.env && B.env.DB; if (!db) return null;
  const mes = mes0 || mesAtual(), d0 = new Date(mes + '-15T12:00:00Z'); d0.setUTCMonth(d0.getUTCMonth() - 1);
  const ant = d0.toISOString().slice(0, 7), K = '"SKU / Cliente (mix)"', KP = '"Positivação (filial + CNPJ)"', F = esc.filiais && esc.filiais.length ? esc.filiais : FILIAIS;
  const nm = (m) => ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(m.slice(5)) - 1];
  const mx = (v) => (v == null || v === '' ? '—' : Number(v).toFixed(2).replace('.', ','));
  const seta = (a, b) => (a == null || b == null ? '' : Number(a) > Number(b) ? ' ▲' : Number(a) < Number(b) ? ' ▼' : ' =');
  let R = [], rot = '';
  try {
    if (esc.rca) { R = (await db.prepare(`SELECT mes, filial, rca || ' - ' || vendedor k, json_extract(dados, '$.${K}') m, json_extract(dados, '$.${KP}') p FROM gerot_vendedor_mes WHERE mes IN (?, ?) AND rca = ? AND filial IN (${qs(F)})`).bind(mes, ant, String(esc.rca), ...F).all()).results || []; rot = ''; }
    else if (esc.rcas && esc.rcas.length) { R = (await db.prepare(`SELECT mes, filial, rca || ' - ' || vendedor k, json_extract(dados, '$.${K}') m, json_extract(dados, '$.${KP}') p FROM gerot_vendedor_mes WHERE mes IN (?, ?) AND filial = ? AND rca IN (${qs(esc.rcas)})`).bind(mes, ant, F[0], ...esc.rcas).all()).results || []; rot = 'Por vendedor'; }
    else if (F.length === 1) { R = (await db.prepare(`SELECT mes, filial, cod_sup || ' - ' || supervisor k, json_extract(dados, '$.${K}') m, json_extract(dados, '$.${KP}') p FROM gerot_supervisor_mes WHERE mes IN (?, ?) AND filial = ?`).bind(mes, ant, F[0]).all()).results || []; rot = 'Por supervisor'; }
    else {
      const fSing = F.filter((f) => !FILIAIS_DUPLAS.has(f)), fDup = F.filter((f) => FILIAIS_DUPLAS.has(f));
      const [rSing, rDup, mapa] = await Promise.all([
        fSing.length ? db.prepare(`SELECT mes, filial, filial k, json_extract(dados, '$.${K}') m, json_extract(dados, '$.${KP}') p FROM gerot_filial_mes WHERE mes IN (?, ?) AND filial IN (${qs(fSing)})`).bind(mes, ant, ...fSing).all() : Promise.resolve({ results: [] }),
        fDup.length ? db.prepare(`SELECT mes, filial, rca, json_extract(dados, '$.${K}') m, json_extract(dados, '$.${KP}') p FROM gerot_vendedor_mes WHERE mes IN (?, ?) AND filial IN (${qs(fDup)})`).bind(mes, ant, ...fDup).all() : Promise.resolve({ results: [] }),
        fDup.length ? mapaGrupoGestao(B).catch(() => null) : Promise.resolve(null),
      ]);
      R = [...(rSing.results || [])];
      if ((rDup.results || []).length) {
        const gm = new Map();
        for (const r of rDup.results) {
          if (r.m == null || Number(r.p) <= 0) continue;
          const gk = gerenciaDeRca(mapa, r.filial, r.rca);
          const mk = `${r.mes}|${r.filial}|${gk}`;
          const cur = gm.get(mk) || { mes: r.mes, filial: r.filial, k: gk, sumSku: 0, sumCli: 0 };
          cur.sumSku += Number(r.m) * Number(r.p);
          cur.sumCli += Number(r.p);
          gm.set(mk, cur);
        }
        for (const g of gm.values()) if (!g.k.endsWith('· Outros') && g.sumCli > 0) R.push({ mes: g.mes, filial: g.filial, k: g.k, m: g.sumSku / g.sumCli, p: g.sumCli });
      }
      rot = 'Por filial / gerência';
    }
  } catch (e) { return null; }
  const atual = R.filter((x) => x.mes === mes && x.m != null), prev = new Map(R.filter((x) => x.mes === ant).map((x) => [x.filial + '|' + x.k, x.m]));
  if (!atual.length) return `🧺 *Mix de produto — ${esc.nome}* (${nm(mes)}): o GEROT não tem mix para esse ${esc.rca ? 'vendedor' : 'recorte'} no mês.`;
  const tit = (s) => titulo(String(s).toLowerCase()).replace(/^(\d+) - /, '$1 - ');
  const pos = await fontesG(db), rod = `_GEROT${pos ? ' (' + pos + ')' : ''} · mix = produtos diferentes por cliente positivado (SKU/cliente)._`;
  const metaTxt = pediuMeta ? ['', '_A *meta* de mix ainda não vem na extração do GEROT que eu leio; mostro o realizado e o mês anterior._'] : [];
  if (esc.rca) {
    return [`🧺 *Mix de produto — ${esc.nome}* (${nm(mes)})`, ...atual.map((x) => { const p = prev.get(x.filial + '|' + x.k); return `• ${tit(x.k)}${atual.length > 1 || esc.nacional ? ' (' + x.filial + ')' : ''}: *${mx(x.m)}* produtos/cliente${x.p != null ? ' · ' + N(x.p) + ' clientes' : ''} · ${nm(ant)}: ${mx(p)}${seta(x.m, p)}`; }), ...metaTxt, '', rod].join('\n');
  }
  atual.sort((a, b) => Number(a.m) - Number(b.m));
  return [`🧺 *Mix de produto — ${esc.nome}* (${nm(mes)}) · ${rot.toLowerCase()}, do menor para o maior`, ...atual.slice(0, 40).map((x) => { const p = prev.get(x.filial + '|' + x.k); return `• ${rot.startsWith('Por filial') ? x.k : tit(x.k)}: *${mx(x.m)}*${x.p != null ? ' · ' + N(x.p) + ' cli.' : ''} · ${nm(ant)} ${mx(p)}${seta(x.m, p)}`; }), ...(atual.length > 40 ? [`… e mais ${atual.length - 40}`] : []), ...metaTxt, '', rod, '_Peça "mix do vendedor 123" para abrir um deles._'].join('\n');
}

// ---------- CURVA NEGATIVA DE UMA INDUSTRIA (GEROT Cliente x Industria) ----------
// 21/11/2026 (bateria real: Gessandro TCV 'curva negativa de Bonobon do setor 336'; supervisor TPH 'curva negativa da industria Leao'):
// cliente que comprou a industria no MES PASSADO e ainda nao comprou neste mes (sem faturado e sem carteira dela). Lista por vendedor. Nada estimado.
export async function respCurvaIndustria(B, esc, industrias) {
  const db = B.env && B.env.DB; if (!db) return null;
  const mes = esc.mes || mesAtual(), F = esc.filiais && esc.filiais.length ? esc.filiais : FILIAIS;
  const NMx = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'], mN = NMx[Number(mes.slice(5)) - 1], mA = NMx[(Number(mes.slice(5)) + 10) % 12];
  const passadoTxt = esc.mes ? `em ${mA}` : 'no mês passado', esteTxt = esc.mes ? `em ${mN}` : 'neste';
  const cods = [...new Set(industrias.map((f) => (String(f).match(/#(\d+)/) || [])[1]).filter(Boolean))];
  const nomeInd = [...new Set(industrias.map((f) => titulo(String(f).replace(/^[A-Z]\s*-\s*/, '').replace(/#\d+/, '').replace(/\b(LTDA|S\.?A\.?|SA)\b\.?/gi, '').toLowerCase()).trim()))].join(' / ');
  if (!cods.length) return null;
  let tem = null; try { tem = await db.prepare('SELECT 1 x FROM gerot_cliente_forn_mes WHERE mes = ? LIMIT 1').bind(mes).first(); } catch (e) { tem = null; }
  if (!tem) return `📉 *Curva negativa — ${nomeInd}* (${esc.nome})\nO cruzamento *cliente × indústria* do GEROT entra na próxima carga (de 2 em 2 horas). Assim que chegar, respondo quem comprou ${nomeInd} no mês passado e ainda não comprou neste.`;
  const P = '$."Positivação (filial + CNPJ)"', PM = '$."Positivação M-1"', CA = '$."Carteira pendente (R$)"', FA = '$."Faturado líquido (R$)"';
  let w = `f.mes = ? AND f.forn_cod IN (${qs(cods)}) AND f.filial IN (${qs(F)})`; const args = [mes, ...cods, ...F];
  if (esc.rca) { w += ' AND f.rca = ?'; args.push(String(esc.rca)); } else if (esc.rcas && esc.rcas.length) { w += ` AND f.rca IN (${qs(esc.rcas)})`; args.push(...esc.rcas); }
  let R = [];
  try {
    R = (await db.prepare(`SELECT f.filial, f.rca, f.cliente, MAX(c.nome) nome, MAX(v.vendedor) vend, SUM(COALESCE(json_extract(f.dados, '${PM}'), 0)) m1, SUM(COALESCE(json_extract(f.dados, '${P}'), 0)) p, SUM(COALESCE(json_extract(f.dados, '${CA}'), 0)) ca, SUM(COALESCE(json_extract(f.dados, '${FA}'), 0)) fa
      FROM gerot_cliente_forn_mes f LEFT JOIN gerot_cliente_mes c ON c.mes = f.mes AND c.filial = f.filial AND c.rca = f.rca AND c.cliente = f.cliente
      LEFT JOIN gerot_vendedor_mes v ON v.mes = f.mes AND v.filial = f.filial AND v.rca = f.rca
      WHERE ${w} GROUP BY f.filial, f.rca, f.cliente`).bind(...args).all()).results || [];
  } catch (e) { return null; }
  // 01/12/2026 (virada do mes: o campo 'Positivacao M-1' veio quebrado do GEROT, 625 em 48 mil linhas, e a curva dava 100%):
  // a base agora e o PROPRIO mes anterior gravado (comprou = positivou ou faturou a industria la); 'comprou neste' = cliente na filial com positivacao, faturado ou carteira da industria neste mes (qualquer vendedor)
  const mesAnt = new Date(Date.parse(mes + '-15T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 7);
  let Bs = [];
  try {
    const wA = w.replace('f.mes = ?', 'f.mes = ?'), argsA = [mesAnt, ...args.slice(1)];
    Bs = (await db.prepare(`SELECT f.filial, f.rca, f.cliente, MAX(c.nome) nome, MAX(v.vendedor) vend, SUM(COALESCE(json_extract(f.dados, '${P}'), 0)) p, SUM(COALESCE(json_extract(f.dados, '${FA}'), 0)) fa
      FROM gerot_cliente_forn_mes f LEFT JOIN gerot_cliente_mes c ON c.mes = f.mes AND c.filial = f.filial AND c.rca = f.rca AND c.cliente = f.cliente
      LEFT JOIN gerot_vendedor_mes v ON v.mes = f.mes AND v.filial = f.filial AND v.rca = f.rca
      WHERE ${wA} GROUP BY f.filial, f.rca, f.cliente`).bind(...argsA).all()).results || [];
  } catch (e) { return null; }
  if (!Bs.length) return `📉 *Curva negativa — ${nomeInd}* (${esc.nome}): não tenho o cruzamento *cliente × indústria* de ${NMx[Number(mesAnt.slice(5)) - 1]} gravado, então não dá para dizer quem comprou lá e parou. _Nada estimado._`;
  const agora = new Set(); { let Ra = []; try { Ra = (await db.prepare(`SELECT DISTINCT filial, cliente FROM gerot_cliente_forn_mes WHERE mes = ? AND forn_cod IN (${qs(cods)}) AND filial IN (${qs(F)}) AND (COALESCE(json_extract(dados, '${P}'), 0) > 0 OR COALESCE(json_extract(dados, '${FA}'), 0) > 0 OR COALESCE(json_extract(dados, '${CA}'), 0) > 0)`).bind(mes, ...cods, ...F).all()).results || []; } catch (e) { return null; } for (const x of Ra) agora.add(x.filial + '|' + x.cliente); }
  const vistos = new Set(), base = Bs.filter((x) => (Number(x.p) > 0 || Number(x.fa) > 0) && !vistos.has(x.filial + '|' + x.cliente) && vistos.add(x.filial + '|' + x.cliente)), falta = base.filter((x) => !agora.has(x.filial + '|' + x.cliente));
  const pos = await fontesG(db), rod = `_GEROT${pos ? ' (' + pos + ')' : ''} · comprou ${nomeInd} ${passadoTxt} e ${esc.mes ? 'não comprou' : 'ainda não comprou'} ${esteTxt} (sem faturado e sem carteira dela)._`;
  if (!base.length) return `📉 *Curva negativa — ${nomeInd}* (${esc.nome}): ninguém comprou ${nomeInd} ${passadoTxt} neste recorte.\n${rod}`;
  if (!falta.length) return `📉 *Curva negativa — ${nomeInd}* (${esc.nome}): os *${N(base.length)}* clientes que compraram ${passadoTxt} também compraram ${esteTxt} ou têm pedido em carteira. ✅\n${rod}`;
  const porV = new Map(); for (const x of falta) { const k = `${x.rca} - ${titulo(String(x.vend || '').toLowerCase()).split(' ').slice(0, 2).join(' ')}${esc.nacional || F.length > 1 ? ' (' + x.filial + ')' : ''}`; if (!porV.has(k)) porV.set(k, []); porV.get(k).push(x); }
  const L = [`📉 *Curva negativa — ${nomeInd}* (${esc.nome})`, `*${N(falta.length)}* de ${N(base.length)} clientes que compraram ${passadoTxt} não compraram ${esteTxt} (${pc(falta.length, base.length)}).`, ''];
  const grupos = [...porV.entries()].sort((a, b) => b[1].length - a[1].length);
  if (esc.rca || grupos.length === 1) { const [k, xs] = grupos[0]; L.push(`*${k}:*`, ...xs.slice(0, 40).map((x) => `• ${titulo(String(x.nome || 'cliente ' + x.cliente).toLowerCase())} (#${x.cliente})`), ...(xs.length > 40 ? [`… e mais ${xs.length - 40}`] : [])); }
  else { L.push('*Por vendedor:*', ...grupos.slice(0, 30).map(([k, xs]) => `• ${k}: *${xs.length}*`), ...(grupos.length > 30 ? [`… e mais ${grupos.length - 30} vendedores`] : []), '', '_Peça "curva negativa de ' + nomeInd.split(' ')[0] + ' do setor 123" para a lista de clientes._'); }
  L.push('', rod);
  return L.join('\n');
}

// ---------- FICHA DO CLIENTE PELO GEROT (quando nao comprou no mes) ----------
// 21/11/2026 (bateria real: 'quem e o cliente 07426738000164' -> 'nao encontrei'): o cliente existe no GEROT; mostra quem atende, meses com compra e ultimo pedido.
export async function fichaClienteGerot(B, filiais, cod) {
  const db = B.env && B.env.DB; if (!db || !cod) return null;
  const F = filiais && filiais.length ? filiais : FILIAIS;
  let R = [], P = [];
  try {
    R = (await db.prepare(`SELECT mes, filial, rca, cnpj, nome, json_extract(dados, '$."Faturado líquido (R$)"') fa, json_extract(dados, '$."Carteira pendente (R$)"') ca, json_extract(dados, '$."Positivação (filial + CNPJ)"') p, json_extract(dados, '$."Positivação M-1"') m1, json_extract(dados, '$."Positivação A-1"') a1 FROM gerot_cliente_mes WHERE cliente = ? AND filial IN (${qs(F)}) ORDER BY mes DESC`).bind(String(cod), ...F).all()).results || [];
    if (!R.length) return null;
    P = (await db.prepare(`SELECT data, pedido, json_extract(dados, '$."Faturado líquido (R$)"') fa FROM gerot_pedido WHERE cliente = ? AND filial IN (${qs(F)}) AND data IS NOT NULL ORDER BY data DESC LIMIT 5`).bind(String(cod), ...F).all()).results || [];
  } catch (e) { return null; }
  const u = R[0], mesAt = mesAtual();
  const vend = String(u.rca || '').includes('|') ? titulo(String(u.rca).split('|')[1].toLowerCase()) + ' (' + String(u.rca).split('|')[0] + ')' : u.rca;
  const comp = R.filter((x) => Number(x.fa) > 0 || Number(x.p) > 0);
  const nmM = (m) => `${m.slice(5)}/${m.slice(2, 4)}`;
  const dBr = (d) => String(d).slice(8, 10) + '/' + String(d).slice(5, 7) + '/' + String(d).slice(2, 4);
  const pos = await fontesG(db);
  const L = [`🏪 *${titulo(String(u.nome || 'Cliente').toLowerCase())}* (#${cod}${u.cnpj ? ' · CNPJ ' + u.cnpj : ''}) — ${u.filial}`, `👤 Vendedor no GEROT: ${vend}`];
  const at = R.find((x) => x.mes === mesAt);
  L.push(at && (Number(at.fa) > 0 || Number(at.ca) > 0) ? `📦 Este mês: faturado ${R$(at.fa || 0)}${Number(at.ca) ? ' + carteira ' + R$(at.ca) : ''}` : '📦 *Este mês: sem compra e sem pedido em carteira.*');
  if (comp.length) L.push(`🗓️ Meses com compra (GEROT): ${comp.slice(0, 6).map((x) => `${nmM(x.mes)} ${R$(x.fa || 0)}`).join(' · ')}`);
  else if (R.some((x) => Number(x.m1) > 0 || Number(x.a1) > 0)) L.push(`🗓️ Comprou ${R.some((x) => Number(x.m1) > 0) ? 'no mês anterior a ' + nmM(R.find((x) => Number(x.m1) > 0).mes) : 'há um ano (mesmo mês de ' + (Number(R.find((x) => Number(x.a1) > 0).mes.slice(0, 4)) - 1) + ')'}; sem compra nos meses que tenho carregados.`);
  if (P.length) L.push(`🧾 Últimos pedidos: ${P.map((x) => `${dBr(x.data)} nº ${x.pedido}`).join(' · ')}`);
  L.push('', `_GEROT${pos ? ' (' + pos + ')' : ''} · meses carregados: ${[...new Set(R.map((x) => nmM(x.mes)))].join(', ')}._`);
  return L.join('\n');
}
