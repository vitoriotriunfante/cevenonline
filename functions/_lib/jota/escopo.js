// =========================================================================
// JOTA · functions/_lib/jota/escopo.js
// O QUE É: quem pode ver o quê (diretoria, gerente, supervisor, vendedor) e quem é a pessoa citada na pergunta.
// Parte do JOTA (functions/api/whatsapp/bot.js), dividido por assunto em 25/10/2026. Mesmas regras: nunca inventar nem estimar.
// =========================================================================
import { FRX, VAREJO, hojeSP, nome2, sem, so, titulo, vn } from './base.js';
import { CAMPO, diasUteis, vendedoresGerot, supervisoresGerot } from '../fatos/index.js';

const rcaN = (r) => (/^\d+$/.test(String(r ?? '').trim()) ? String(Number(r)) : String(r ?? '').trim());

// EQUIPE = GESTÃO DE EQUIPE (decisão do Vitório, 23/11/2026; docs/DICIONARIO_KPIS.md 3.27 e conflito 1): o supervisor de cada vendedor é o gravado em
// config_equipe_soberana. Código do supervisor: gerot_supervisor_mes por nome, fallback por RCA em gerot_cliven_resumo -> gerot_vendedor_mes.
async function supervisorGestao(B, filial) {
  if (!B || !B.env || !B.env.DB) return null;
  B._supGestao = B._supGestao || {};
  if (!B._supGestao[filial]) B._supGestao[filial] = (async () => {
    const db = B.env.DB, mes = hojeSP().slice(0, 7);
    const m = new Map(), cod = new Map(), codToSup = new Map(), grp = new Map(), supGrupo = new Map(), codPorRca = new Map(), gerotSup = new Map(), arvSup = new Map();
    try {
      B._cfgGestao = B._cfgGestao || db.prepare('SELECT conteudo_json FROM config_equipe_soberana LIMIT 1').first();
      const c = JSON.parse(((await B._cfgGestao) || {}).conteudo_json || '{}');
      for (const [k, L] of Object.entries(c.filiais || {})) if (k.split('_')[0] === filial) for (const v of L || []) if (v && v.rca != null) {
        const rN = rcaN(v.rca), sN = String(v.supervisor || ''), gN = String(v.grupo || '');
        m.set(rN, sN);
        grp.set(rN, gN);
        if (sN && gN) supGrupo.set(sem(sN), gN);
      }
    } catch (e) { return null; }
    try {
      const [sups, crRes, vg, arvRes] = await Promise.all([
        supervisoresGerot(db, filial, mes).catch(() => []),
        Promise.resolve().then(() => db.prepare('SELECT rca, cod_sup FROM gerot_cliven_resumo WHERE mes = ? AND filial = ? AND cod_sup IS NOT NULL AND cod_sup != ""').bind(mes, filial).all()).catch(() => ({ results: [] })),
        vendedoresGerot(db, filial, mes).catch(() => []),
        Promise.resolve().then(() => db.prepare('SELECT rca, nome, sup_id, sup_nome FROM arvore_supervisores WHERE filial = ?').bind(filial).all()).catch(() => ({ results: [] }))
      ]);
      for (const r of sups || []) if (r.supervisor && r.cod_sup) {
        cod.set(sem(r.supervisor), String(r.cod_sup));
        codToSup.set(String(r.cod_sup), String(r.supervisor));
      }
      for (const r of (crRes && crRes.results) || []) if (r.cod_sup) codPorRca.set(rcaN(r.rca), String(r.cod_sup));
      for (const r of vg || []) {
        const rN = rcaN(r.rca);
        if (r.cod_sup && !codPorRca.has(rN)) codPorRca.set(rN, String(r.cod_sup));
        if (r.rcaRaw && String(r.rcaRaw).includes('|')) continue;
        const rNum = /^\d+$/.test(rN) ? Number(rN) : NaN;
        if (!Number.isInteger(rNum) || rNum <= 0 || rNum === 2) continue;
        const peso = Math.abs(Number(r.fat) || 0) + Math.abs(Number(r.meta) || 0) + Math.abs(Number(r.cart) || 0) + Math.abs(Number(r.pos) || 0);
        const codSup = r.cod_sup ? String(r.cod_sup) : '';
        const supN = String(r.supervisor || '').trim() || (codSup && codToSup.get(codSup)) || '';
        const vendN = String(r.vendedor || '').trim();
        const prev = gerotSup.get(rN);
        if (!prev || (!prev.supervisor && supN) || (!!supN === !!prev.supervisor && peso > prev.peso)) {
          gerotSup.set(rN, { supervisor: supN || (prev && prev.supervisor) || '', cod_sup: codSup || (prev && prev.cod_sup) || '', nome: vendN || (prev && prev.nome) || '', peso });
        } else {
          if (!prev.supervisor && supN) prev.supervisor = supN;
          if (!prev.cod_sup && codSup) prev.cod_sup = codSup;
          if (!prev.nome && vendN) prev.nome = vendN;
        }
      }
      for (const a of (arvRes && arvRes.results) || []) {
        const rN = rcaN(a.rca);
        arvSup.set(rN, { supervisor: String(a.sup_nome || ''), sup_id: String(a.sup_id || ''), nome: String(a.nome || '') });
      }
    } catch (e) { /* sem GEROT */ }
    const supEfetivo = new Map(m), grpEfetivo = new Map(grp);
    for (const [rN, gs] of gerotSup.entries()) {
      if (m.has(rN)) continue;
      const arv = arvSup.get(rN);
      const sVivo = gs.supervisor || (arv && arv.supervisor) || '';
      if (sVivo) {
        supEfetivo.set(rN, sVivo);
        const gVivo = supGrupo.get(sem(sVivo));
        if (gVivo) grpEfetivo.set(rN, gVivo);
      }
    }
    for (const [rN, arv] of arvSup.entries()) {
      if (m.has(rN) || supEfetivo.has(rN) || !arv.supervisor) continue;
      supEfetivo.set(rN, arv.supervisor);
      const gVivo = supGrupo.get(sem(arv.supervisor));
      if (gVivo) grpEfetivo.set(rN, gVivo);
    }
    return { sup: m, cod, codToSup, grp, supGrupo, codPorRca, gerotSup, arvSup, supEfetivo, grpEfetivo };
  })();
  return B._supGestao[filial];
}

// vendedores de uma filial (mostrados na Gestao de Equipe) + totais que somam TODOS (macro)
// codigo do supervisor pelo nome (preenchido ao carregar a equipe) -> supNome/sn mostram 'COD - Nome'
export const SUPCOD = new Map();
// 16/11/2026 (regua R15): 'VAGO GABRIEL' na Gestao de Equipe = vaga coberta pelo Gabriel; o nome mostrado e o de quem cobre (nunca 'Vago Gabriel')
const semVago = (n) => { const s = String(n || '').replace(/^\s*VAGO\s*(\(\s*SUP\s*\)\s*)?[-–:]?\s*/i, '').trim();   /* 17/11: 'VAGO - GABRIEL' deixava '543 - - Gabriel' */ return /[A-Za-zÀ-ú]{3,}/.test(s) ? s : String(n || ''); };
export const sn = (nome, cod) => { const c = cod || SUPCOD.get(sem(nome)); return (c ? c + ' - ' : '') + nome2(semVago(nome)); };
export async function vendedoresDaFilial(B, filial, grupo, supervisor, soRca) {
  const [snap, mostra, SG] = await Promise.all([B.snap(filial), B.mostra(), supervisorGestao(B, filial)]);
  const eq = new Map(); if (mostra && mostra.filiais) for (const [k, L] of Object.entries(mostra.filiais)) if (k.split('_')[0] === filial) for (const v of L) eq.set(String(v.rca), v);
  // 26/11/2026: Gestao de Equipe manda para quem JA esta salvo nela (overrides como VAGO / grupos). Vendedor novo fora da Gestao mantem a arvore viva (GEROT -> CEVEN), nunca zerando supervisor/grupo.
  if (SG && SG.sup.size) {
    for (const [rca, v] of eq) {
      const rN = rcaN(rca);
      if (!SG.sup.has(rN)) {
        const gs = SG.gerotSup.get(rN), arv = SG.arvSup.get(rN);
        const sVivo = SG.supEfetivo.get(rN) || (gs && gs.supervisor) || (arv && arv.supervisor) || v.supervisor || '';
        const codVivo = (gs && gs.cod_sup) || (sVivo && SG.cod.get(sem(sVivo))) || (SG.codPorRca && SG.codPorRca.get(rN)) || v.sup_cod || (arv && arv.sup_id) || '';
        const gVivo = SG.grpEfetivo.get(rN) || (sVivo && SG.supGrupo.get(sem(sVivo))) || v.grupo || '';
        eq.set(rca, { ...v, supervisor: sVivo, sup_cod: codVivo, grupo: gVivo, foraGestao: true, supervisor_arvore: v.supervisor || sVivo });
      } else {
        const s = SG.sup.get(rN);
        const codR = SG.cod.get(sem(s)) || (SG.codPorRca && SG.codPorRca.get(rN)) || v.sup_cod || '';
        if (sem(s) !== sem(v.supervisor || '') || codR !== (v.sup_cod || '')) {
          eq.set(rca, { ...v, supervisor: s, sup_cod: codR, supervisor_arvore: v.supervisor });
        }
      }
    }
  }
  // 01/12/2026 (Vitorio: 'a arvore que usamos para msg no Jota, liga, MONITOR.IA... e a do CEVEN admin'; Adriano Ignez 1054 e da Cristiane no admin e aparecia
  //   para o Leonardo pela Gestao): EQUIPE DO SUPERVISOR = arvore do CEVEN admin (arvore_supervisores, relida toda noite e igual a tela Filiais do admin).
  //   Quem nao esta no admin sai da equipe (fica sem supervisor), mas continua somando nos numeros da filial/Brasil. O grupo do gerente continua o da Gestao.
  if (SG && SG.arvSup && SG.arvSup.size >= 5) {
    for (const [rca, v] of eq) {
      const a = SG.arvSup.get(rcaN(rca));
      if (a && a.supervisor) { if (sem(a.supervisor) !== sem(v.supervisor || '') || String(a.sup_id || '') !== String(v.sup_cod || '')) eq.set(rca, { ...v, supervisor: a.supervisor, sup_cod: String(a.sup_id || v.sup_cod || ''), supervisor_arvore: a.supervisor, supGestao: v.supervisor }); }
      else eq.set(rca, { ...v, supervisor: 'sem supervisor', sup_cod: '', foraArvoreAdmin: true, supGestao: v.supervisor });
    }
  }
  const vend = [], ocultos = [], outros = []; const macro = { pedidos: 0, dig: 0, devHoje: 0 };
  // DIGITADO DO DIA = PEDIDOS GRAVADOS (Vitorio, 11/11/2026, plano aprovado): a produtividade do CEVEN sai pela cota de 3-4 chamadas/min e atrasava horas
  // (08h45: pedidos gravados R$ 386 mil x produtividade R$ 68 mil). Cada pedido tem numero e valor (pedido_status: Winthor + historico do cliente).
  // Pedido com data DEPOIS do dia em que apareceu (programado, visita futura) nao e digitado de hoje (11/11: R$ 287 mil assim as 08h45).
  // Vale o maior dos dois numeros reais (os dois so crescem durante o dia); a produtividade fica como conferencia.
  const pedHoje = new Map();
  if (B.env && B.env.DB) { try { B._pedHoje = B._pedHoje || {}; if (!B._pedHoje[filial]) B._pedHoje[filial] = B.env.DB.prepare("SELECT rca, sum(coalesce(valor, 0)) v, count(*) n, count(DISTINCT id_cliente) c FROM pedido_status WHERE filial = ? AND data_pedido = ? AND status <> 'CANCELADO' AND data_pedido <= date(primeiro_em, '-3 hours') GROUP BY rca").bind(filial, hojeSP()).all();
    for (const x of ((await B._pedHoje[filial]).results || [])) pedHoje.set(String(x.rca), x); } catch (e) { /* sem tabela: fica a produtividade */ } }
  // HORA DA LEITURA DOS PEDIDOS (12/11/2026): 'R$ 0 sem pedido hoje' so e verdade ate a hora em que os pedidos do vendedor foram lidos (fila do Winthor)
  const pedLido = new Map();
  if (B.env && B.env.DB) { try { B._pedLido = B._pedLido || {}; if (!B._pedLido[filial]) B._pedLido[filial] = B.env.DB.prepare('SELECT rca, em, vazio_em FROM winthor_fila WHERE filial = ?').bind(filial).all(); for (const x of ((await B._pedLido[filial]).results || [])) if (!x.vazio_em) pedLido.set(String(x.rca), x.em); /* resposta vazia suspeita nao conta como leitura */ } catch (e) { /* sem fila */ } }
  // GEROT OFICIAL POR VENDEDOR (15/11/2026): meta, faturado liquido, carteira pendente e devolucao do mes vem do GEROT (gerot_vendas) quando disponivel
  // 23/11/2026 (docs/DICIONARIO_KPIS.md, camada functions/_lib/fatos): o vendedor sai da LINHA DELE no GEROT (gerot_vendedor_mes), a mesma tabela do total
  // da equipe/grupo/filial. Antes somava as indústrias (gerot_vendas), inclusive a 'Necessidade dia' de cada indústria (conflito 5: TPH 100 R$ 269,81 x R$ 0 do GEROT).
  // Filial com a carga do GEROT do mês: vendedor sem linha = sem venda e sem meta (nunca a meta_hierarquia de 03/11: conflito 4, MCD 416 R$ 0 x R$ 1.636.296).
  const gerotVend = new Map(), usadosGerot = new Set(); let gerotCarregado = false;
  if (B.env && B.env.DB) {
    const VG = await vendedoresGerot(B.env.DB, filial).catch(() => null);
    if (VG && VG.length) {
      gerotCarregado = true;
      for (const x of VG) {
        const d = x.d, g = gerotVend.get(x.rca) || { meta: 0, fat: 0, pend: 0, dev: 0, cap: 0, ideal: 0, pos: null, metaPos: null, n: 0, nec: null, ritmo: null };
        g.meta += Number(d[CAMPO.meta]) || 0; g.fat += Number(d[CAMPO.fat]) || 0; g.pend += Number(d[CAMPO.cart]) || 0; g.dev += Number(d[CAMPO.dev]) || 0;
        g.cap += Number(d[CAMPO.cap]) || 0; g.ideal += Number(d[CAMPO.ideal]) || 0;
        /* positivação do vendedor = a do nível; com 2 pastas no mês a 2ª vem zerada (medido 23/11: soma = máx = regra 4 nas 87 duplas) */
        if (d[CAMPO.pos] != null) g.pos = Math.max(g.pos || 0, Number(d[CAMPO.pos]) || 0);
        if (d[CAMPO.metaPos] != null) g.metaPos = Math.max(g.metaPos || 0, Number(d[CAMPO.metaPos]) || 0);
        g.n++; if (g.n === 1) { g.nec = d[CAMPO.nec] != null ? Number(d[CAMPO.nec]) : null; g.ritmo = d[CAMPO.ritmo] != null ? Number(d[CAMPO.ritmo]) * 100 : null; }
        gerotVend.set(x.rca, g);
      }
      const du = diasUteis();
      // 02/12/2026: necessidade e ritmo sempre pelo NOSSO calendario (dezembro termina dia 18), nao o do GEROT
      for (const g of gerotVend.values()) { if (du.total) g.ideal = g.meta * du.decorridos / du.total; g.nec = du.restantes > 0 ? Math.max(0, g.meta - g.cap) / du.restantes : null; g.ritmo = g.ideal ? g.cap / g.ideal * 100 : null; }
    }
  }
  const rcasFonte = { ...((snap && snap.rcas) || {}) };
  const vistos = new Set(Object.keys(rcasFonte).map((x) => (/^\d+$/.test(x) ? String(Number(x)) : x)));
  for (const rca of [...eq.keys(), ...gerotVend.keys()]) {
    const kr = /^\d+$/.test(String(rca)) ? String(Number(rca)) : String(rca);
    if (!rcasFonte[rca] && !vistos.has(kr)) { rcasFonte[String(rca)] = {}; vistos.add(kr); }
  }
  for (const [rca, r] of Object.entries(rcasFonte)) {
    let e = eq.get(rca);
    if (!r.dashboard && r.dashboard_reserva && r.reserva && r.reserva.dashboard) { const em = String(r.reserva.dashboard.em || ''); if (!B._reserva || em < B._reserva) B._reserva = em; (B._reservaFontes = B._reservaFontes || new Set()).add(/^GEROT/.test(String(r.reserva.dashboard.fonte || '')) ? 'GEROT' : 'CEVEN'); }   // etiqueta unica no bot.js
    /* 12/11/2026: sem leitura de hoje, a ultima leitura real do mes (dashboard_reserva, com etiqueta em v.reforco) */ const d = r.dashboard || r.dashboard_reserva || {}, fi = d.financeiro || {}, po = d.positivacao || {}, pm = (r.produtividade && r.produtividade.mes) || r.produtividade_mes_reserva || {};
    const pd0 = (r.produtividade && r.produtividade.dia) || {}, ph = pedHoje.get(rca);
    // CLUBE (12/11/2026): dia vindo do Clube da Venda = DIGITADO de hoje na origem; o Winthor fica como conferencia (_dig_ped), nunca o maior dos dois
    if (pd0 && pd0._fonte === 'clube') { const em = String((snap && snap.clube_lido_em) || pd0._lido_em || ''); if (em && (!B._clube || em > B._clube)) B._clube = em; }
    const pd = pd0 && pd0._fonte === 'clube' ? { ...pd0, /* nº de PEDIDOS do dia no Clube (as telas dizem 'N pedido(s)') */ positivacao: Number(pd0.total_pedidos) || 0, _dig_ped: ph ? Number(ph.v) || 0 : 0, _ped_n: ph ? ph.n : 0 } : ph ? { ...pd0, dig_pedido: Math.max(Number(pd0.dig_pedido) || 0, Number(ph.v) || 0), positivacao: Math.max(Number(pd0.positivacao) || 0, Number(ph.c) || 0), _dig_prod: Number(pd0.dig_pedido) || 0, _dig_ped: Number(ph.v) || 0, _ped_n: ph.n } : pd0;
    macro.pedidos += pd.positivacao || 0; macro.dig += pd.dig_pedido || 0;
    macro.devHoje += (Array.isArray(r.devolucoes) ? r.devolucoes : []).filter((x) => String(x && x.data || '').slice(0, 10) === hojeSP()).reduce((t, x) => t + Math.abs(parseFloat(x.vl_devolvido || x.valor || 0) || 0), 0);
    // 21/11/2026 (Vitorio: 'numero e numero... perguntou tem que responder independente se ta vago ou nao'): quem nao esta na Gestao de Equipe ENTRA nos numeros
    // (marcado como fora da Gestao); so fica de fora quem nao tem nenhum numero. Ocultar vale so para a Champions.
    if (!e) {
      if (!(gerotVend.has(String(Number(rca))) || r.dashboard || r.dashboard_reserva || r.produtividade)) continue;
      const rN = rcaN(rca), gs = SG && SG.gerotSup && SG.gerotSup.get(rN), arv = SG && SG.arvSup && SG.arvSup.get(rN);
      const admOk = !!(SG && SG.arvSup && SG.arvSup.size >= 5);   // 01/12/2026: arvore do CEVEN admin manda; fora dela = sem supervisor (so soma)
      const sVivo = admOk ? (arv && arv.supervisor ? arv.supervisor : 'sem supervisor') : ((SG && SG.supEfetivo && SG.supEfetivo.get(rN)) || (gs && gs.supervisor) || (arv && arv.supervisor) || '');
      const codVivo = admOk ? (arv && arv.sup_id ? String(arv.sup_id) : '') : (gs && gs.cod_sup) || (sVivo && SG && SG.cod && SG.cod.get(sem(sVivo))) || (SG && SG.codPorRca && SG.codPorRca.get(rN)) || (arv && arv.sup_id) || '';
      const gVivo = (SG && SG.grpEfetivo && SG.grpEfetivo.get(rN)) || (sVivo && SG && SG.supGrupo && SG.supGrupo.get(sem(sVivo))) || '';
      e = { nome: d.nome || (gs && gs.nome) || (arv && arv.nome) || '', supervisor: sVivo, sup_cod: codVivo, canal: '', grupo: gVivo, mostra: true, foraGestao: true };
    }
    if (e.supervisor && e.sup_cod) SUPCOD.set(sem(e.supervisor), e.sup_cod);
    const varejo = VAREJO.has(String(e.canal || '').toUpperCase());
    const nomeVend = e.nome || d.nome || 'RCA ' + rca;
    const ehVendReal = pessoaReal({ nome: nomeVend, supervisor: e.supervisor });
    const visP = (varejo && ehVendReal) ? (pd._fonte === 'clube' ? (Number(pd.total_programado) || 0) : (pd.total_programado || (Array.isArray(r.roteiro) ? r.roteiro.length : 0))) : 0;
    const visF = (varejo && ehVendReal) ? (pd.visitas_na_rota || 0) : 0;
    const comVenda = (varejo && ehVendReal) ? (pd.visitas_com_venda || 0) : 0;
    const vendeuHoje = (pd.dig_pedido || 0) > 0 || (pd.positivacao || 0) > 0 || (pd.visitas_com_venda || 0) > 0;
    // GEROT carregado na filial: o vendedor vem só do GEROT (sem linha = zero no mês). Sem carga do GEROT na filial: reserva do CEVEN (rotulada no rodapé)
    /* 23/11/2026 (sobra negativa de R$ 37 mil na API): o snapshot pode ter o mesmo RCA em duas chaves ('283' e '0283'); a linha do GEROT entra UMA vez so */
    const kG = String(Number(rca)), gv0 = usadosGerot.has(kG) ? null : gerotVend.get(kG); if (gv0) usadosGerot.add(kG);
    const gv = gv0 || (gerotCarregado ? { meta: 0, fat: 0, pend: 0, dev: 0, cap: 0, ideal: 0, pos: 0, metaPos: null, nec: null, ritmo: null, semLinha: true } : null);
    const metaFinal = gv ? gv.meta : (r.meta_hier != null ? r.meta_hier : fi.meta || 0);
    const fatFinal = gv ? gv.fat : (fi.faturado || 0);
    const pendFinal = gv ? gv.pend : (fi.pendente || 0);
    const devFinal = gv ? gv.dev : (fi.devolucao || 0);
    const vObj = { filial, rca, nome: nomeVend, supervisor: e.supervisor || '', supCod: e.sup_cod || '', grupo: e.grupo || '', gerente: e.gerente || '', canal: e.canal || '', varejo, ehVendedorReal: ehVendReal,
      /* GEROT oficial quando disponivel; fallback para CEVEN */ fat: fatFinal, pend: pendFinal, meta: metaFinal, dev: devFinal, necDia: gv && gv.nec != null ? gv.nec : null, cap: gv ? gv.cap : null, ideal: gv ? gv.ideal : null, ritmo: gv ? gv.ritmo : null, gerot: !!gv, pct: metaFinal ? ((fatFinal + (pendFinal || 0)) / metaFinal) * 100 : null,   /* 21/11/2026: % da meta = (faturado + pendente) / meta em TODAS as visoes (vendedor via 89%, supervisor 43,9% so faturado) */
      /* positivação do mês = GEROT do vendedor (3.9); CEVEN só sem carga do GEROT */ pos: gv ? gv.pos : (po.realizado ?? null), metaPos: gv ? gv.metaPos : (po.meta ?? null), dig: pd.dig_pedido || 0, ped: pd.positivacao || 0, visP, visF, comVenda,
      visPlanMes: pm.visit_plan || 0, visRealMes: pm.visit_real || 0,
      /* 10/11/2026: mix do mes do proprio CEVEN (tela Produtividade) e a hora em que o CEVEN foi lido */ mixMes: (r.produtividade && r.produtividade.mix_mes) || null, lidoEm: snap && snap.gerado_em && r.idade_s != null ? new Date(Date.parse(snap.gerado_em) - r.idade_s * 1000).toISOString() : null,
      /* mes do PROPRIO vendedor, qualquer canal (detalhe do vendedor; os totais de rota seguem quem tem rota) */ roteiroMes: Array.isArray(r.roteiro_mes) ? r.roteiro_mes : null, mesV: { plan: pm.visit_plan ?? null, real: pm.visit_real ?? null, pedRota: pm.ped_rota_mes ?? null, efic: pm.eficiencia_pct ?? null },
      /* 12/11/2026: CEVEN fora = sem dado, nunca zero */ pedLidoEm: pedLido.get(rca) || null, semDash: !r.dashboard && !r.dashboard_reserva, semRota: !Array.isArray(r.roteiro) && !Array.isArray(r.roteiro_planejado), reforco: r.reserva ? { ...(r.reserva.dashboard ? { financeiro: r.reserva.dashboard } : {}), ...(r.reserva.roteiro ? { roteiro: r.reserva.roteiro } : {}) } : null, /* rota do reforco (roteiro do mes, sem check-in de hoje) nao prova zerado nem falta de visita (12/11/2026) */ zerado: varejo && ehVendReal && visP > 0 && !vendeuHoje && !(r.reserva && r.reserva.roteiro && !(pd0 && pd0._fonte === 'clube')), semVisita: varejo && ehVendReal && visP > 0 && !(visF > 0) && !(r.reserva && r.reserva.roteiro && !(pd0 && pd0._fonte === 'clube')), devolucoes: Array.isArray(r.devolucoes) ? r.devolucoes : [],
      /* devolucoes que ENTRARAM hoje (mesma regra do WhatsApp 17:00/18:30: d.data === hoje) */
      devHojeCli: [...new Set((Array.isArray(r.devolucoes) ? r.devolucoes : []).filter((x) => String(x && x.data || '').slice(0, 10) === hojeSP()).map((x) => String(x.codcli)))],
      devHoje: (Array.isArray(r.devolucoes) ? r.devolucoes : []).filter((x) => String(x && x.data || '').slice(0, 10) === hojeSP()).reduce((t, x) => t + Math.abs(parseFloat(x.vl_devolvido || x.valor || 0) || 0), 0),
      vendeuHoje,
      /* 12/11/2026 (auditoria): roteiro lido de madrugada (+45 min) com o dia vindo do Clube = status velho -> vira planejado (📅), nunca '⏳ a visitar' falso */
      rotaHoje: !r.rota_clube && Array.isArray(r.roteiro) && pd0 && pd0._fonte === 'clube' && !(Date.now() - Date.parse(String(r.roteiro_em || '').replace(' ', 'T') + 'Z') < 45 * 60000) ? r.roteiro.filter((c) => String(c.data_visita || '').slice(0, 10) === hojeSP()).map((c) => ({ ...c, status: /POSITIVADO|EFETIVADO|VISITADO|JUSTIFICADO/i.test(String(c.status || '')) ? c.status : 'PLANEJADO' })) : !Array.isArray(r.roteiro) && Array.isArray(r.roteiro_planejado) ? r.roteiro_planejado.map((c) => ({ ...c, status: 'PLANEJADO', checkin_horario: null, checkout_horario: null })) : Array.isArray(r.roteiro) ? r.roteiro.filter((c) => String(c.data_visita || '').slice(0, 10) === hojeSP() || /FORA/i.test(String(c.status || ''))) : [],
      aVisitar: Array.isArray(r.roteiro) && !(!r.rota_clube && pd0 && pd0._fonte === 'clube' && !(Date.now() - Date.parse(String(r.roteiro_em || '').replace(' ', 'T') + 'Z') < 45 * 60000)) ? r.roteiro.filter((c) => String(c.data_visita || '').slice(0, 10) === hojeSP() && /^(ABERTO|AGENDADO)$/i.test(String(c.status || '')) && !c.checkin_horario) : [] };

    const ehMeuGrupo = !grupo || String(e.grupo || '').toUpperCase() === String(grupo).toUpperCase();
    const sSupRaw = sem(supervisor || ''), sSup = sem(semVago(supervisor || ''));
    const bateSup = (cand) => {
      const cRaw = sem(cand || ''), c = sem(semVago(cand || ''));
      if (!c) return false;
      if (cRaw === sSupRaw || c === sSup) return true;
      if (sSup.length >= 4 && c.length >= 4 && (c.includes(sSup) || sSup.includes(c))) return true;
      const p1 = sSup.split(/\s+/), p2 = c.split(/\s+/);
      return !!(p1[0] && p1[0] === p2[0] && p1.length > 1 && p2.length > 1 && p1[p1.length - 1] === p2[p2.length - 1]);
    };
    const ehMeuSup = !supervisor || bateSup(e.supervisor) || bateSup(e.supGestao) || (e.sup_cod && /^\d+$/.test(sSupRaw) && String(e.sup_cod) === sSupRaw);
    const ehMeuRca = !soRca || String(rca) === String(soRca);
    if (!ehMeuGrupo || !ehMeuSup || !ehMeuRca) {
      outros.push(vObj);
      continue;
    }
    // 12/11/2026 (TPA 1159 Vinicius Branco, liberado no Jota: "Nao achei os seus dados"): oculto/novo na arvore some das LISTAS, mas o proprio vendedor (soRca) sempre se ve
    // 21/11/2026 (Vitorio): oculto na Gestao continua nos numeros e nas listas do JOTA ('os vagos eu tiro apenas da champions via aprovacao da diretoria')
    vObj.oculto = e.mostra === false; vObj.foraGestao = !!e.foraGestao;
    // 08/12/2026 (Vitorio, substitui a de 21/11): oculto na Gestao SAI das listas do JOTA (inclusive zerados) e da Champions, mas o que vender SOMA nos totais
    // (ocultos entram nos totais via E.vend.concat(E.ocultos)). O proprio vendedor (soRca) sempre se ve.
    const destino = vObj.oculto && !(soRca && String(soRca) === String(vObj.rca)) ? ocultos : vend;
    destino.push(vObj);
  }
  // CONFERENCIA AO VIVO DE QUEM TEM VISITA E DIGITADO ZERO (29/10/2026, Vitorio: "olha o tanto de visita que o Maico ja fez"):
  // Quando uma equipe/supervisor e consultado, quem ja fez visitas hoje (visF > 0) mas o snapshot da rodada anterior ainda mostra
  // dig == 0 e ped == 0 pode ter colocado pedidos durante a rota. Recheca a produtividade desses vendedores ao vivo antes de responder.
  // DESLIGADO (11/11/2026, auditoria em cascata): so a tela do SUPERVISOR rechecava ao vivo no CEVEN; vendedor e gerente viam outro numero (API 1074 Felipe:
  // R$ 25.856 no supervisor x R$ 0 e 'zerado' no gerente). Base unica: todos leem o D1; o pedido novo entra pelo detector do Winthor (cron-varredura-central).
  if (false && supervisor && B.rechecaProdVend) {
    const suspeitos = vend.filter((v) => v.varejo && v.visF > 0 && !(v.dig > 0) && !(v.ped > 0)).slice(0, 8);
    if (suspeitos.length) {
      await Promise.all(suspeitos.map(async (v) => {
        try {
          const det = await B.rechecaProdVend(v.filial, v.rca);
          if (det) {
            const dig = Number(det.digitacao_hoje) || 0;
            const ped = Array.isArray(det.pedidos_digitados_hoje) ? det.pedidos_digitados_hoje.length : (Number(det.pedidos) || 0);
            if (dig > 0 || ped > 0) {
              v.dig = dig;
              v.ped = ped;
              v.vendeuHoje = true;
              v.zerado = false;
            }
          }
        } catch {}
      }));
    }
  }
  vend.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  return { vend, ocultos, outros, macro, clubeFalhou: !!(snap && snap.clube_falhou), clubeLidoEm: (snap && snap.clube_lido_em) || null };
}

// RCAs da equipe de um supervisor NA GESTÃO DE EQUIPE + árvore viva GEROT/CEVEN (inclui quem não está na leitura do CEVEN)
export async function rcasEquipeGestao(B, filial, supNome) {
  const SG = await supervisorGestao(B, filial); if (!SG) return [];
  const sRaw = sem(supNome || ''), s = sem(semVago(supNome || ''));
  const bate = (x) => {
    const xRaw = sem(x || ''), xN = sem(semVago(x || ''));
    return !!xN && (xRaw === sRaw || xN === s || (s.length >= 4 && xN.length >= 4 && (xN.includes(s) || s.includes(xN))));
  };
  const out = new Set();
  const mapa = SG.supEfetivo || SG.sup;
  for (const [r, x] of mapa.entries()) if (bate(x)) out.add(r);
  if (SG.arvSup) for (const [r, a] of SG.arvSup.entries()) if (a && bate(a.supervisor)) out.add(r);
  return [...out];
}
// RCAs de um grupo de gerente (MCD/TPH) NA GESTAO DE EQUIPE + árvore viva GEROT/CEVEN
export async function rcasGrupoGestao(B, filial, grupo) {
  const SG = await supervisorGestao(B, filial); if (!SG) return []; const g = sem(grupo || ''), mapa = SG.grpEfetivo || SG.grp;
  return [...mapa.entries()].filter(([, x]) => sem(x) === g).map(([r]) => r);
}
// KPIs DO MÊS DO ESCOPO pela camada única (functions/_lib/fatos): Brasil, filial(is), grupo, equipe (supervisor = soma da equipe da Gestão) ou vendedor.
// Total e linhas da MESMA tabela (gerot_vendedor_mes / gerot_filial_mes). null = sem GEROT.
export async function kpisDoEscopo(B, E) {
  if (!B || !B.env || !B.env.DB || !E) return null;
  B._kpisEsc = B._kpisEsc || new Map();
  const k = JSON.stringify([E.nacional ? 'BR' : E.filiais, E.grupo || '', (E.supervisor && (E.supervisor.nome || E.supervisor)) || '', E.rca || '']);
  if (B._kpisEsc.has(k)) return B._kpisEsc.get(k);
  const p = (async () => {
    const { kpisMes } = await import('../fatos/index.js'), db = B.env.DB;
    const V = (E.vend || []).concat(E.ocultos || []);
    if (E.rca) return kpisMes(db, { nivel: 'vendedor', filiais: [E.filiais[0]], rcas: [E.rca] });
    if (E.supervisor && !E.nacional) {
      const fil = E.filiais[0], nomeSup = (V[0] && V[0].supervisor) || E.supervisor.nome || E.supervisor;
      const rcas = [...new Set(V.filter((v) => v.filial === fil).map((v) => String(Number(v.rca))).concat((await rcasEquipeGestao(B, fil, nomeSup)).map((r) => String(Number(r)))))];
      return kpisMes(db, { nivel: 'equipe', filiais: [fil], rcas, supCod: (V[0] && V[0].supCod) || null });
    }
    if (E.grupo && !E.nacional) { const SG = await supervisorGestao(B, E.filiais[0]), gg = sem(E.grupo), mapaG = SG && (SG.grpEfetivo || SG.grp); return kpisMes(db, { nivel: 'grupo', filiais: [E.filiais[0]], grupo: gg, rcas: [...new Set(V.map((v) => String(Number(v.rca))).concat(mapaG ? [...mapaG.entries()].filter(([, x]) => sem(x) === gg).map(([r]) => String(Number(r))) : []))] }); }
    return kpisMes(db, { nivel: E.nacional ? 'brasil' : 'filial', filiais: E.nacional ? [] : E.filiais });
  })().catch(() => null);
  B._kpisEsc.set(k, p);
  return p;
}

// ESCOPO: { nome, filiais:[...], grupo, nacional }
export async function carregaEscopo(B, esc) {
  const k = B ? JSON.stringify([esc.filiais || [], esc.grupo || '', (esc.supervisor && (esc.supervisor.nome || esc.supervisor)) || '', esc.rca || '']) : '';
  if (B && B._escopoCache && B._escopoCache.has(k)) return B._escopoCache.get(k);
  const carregaEmLotes = async (lista, tam = 4) => {
    const out = [];
    for (let i = 0; i < lista.length; i += tam) {
      const lote = await Promise.all(lista.slice(i, i + tam).map((f) => vendedoresDaFilial(B, f, esc.grupo, esc.supervisor, esc.rca)));
      out.push(...lote);
    }
    return out;
  };
  let partes = await carregaEmLotes(esc.filiais, 4);
  if (esc.filiais.length > 1 && partes.some((p) => p.clubeLidoEm)) {
    const falt = partes.map((p, i) => ((p.clubeFalhou || !p.clubeLidoEm) ? i : -1)).filter((i) => i >= 0);
    if (falt.length) {
      await new Promise((ok) => setTimeout(ok, 400));
      for (let i = 0; i < falt.length; i += 2) {
        await Promise.all(falt.slice(i, i + 2).map(async (idx) => {
          const fil = esc.filiais[idx];
          if (B && B.snapFresco) await B.snapFresco(fil).catch(() => null);
          partes[idx] = await vendedoresDaFilial(B, fil, esc.grupo, esc.supervisor, esc.rca);
        }));
      }
    }
  }
  // 18/11/2026: vendedor sumiu (leitura falhou com o D1 ocupado) -> tenta de novo uma vez antes de dizer 'nao achei os seus dados'
  if (esc.rca && !partes.some((p) => (p.vend || []).length || (p.ocultos || []).length)) { await new Promise((ok) => setTimeout(ok, 700)); partes = await carregaEmLotes(esc.filiais, 4); }
  const vend = partes.flatMap((p) => p.vend), ocultos = partes.flatMap((p) => p.ocultos || []), outros = partes.flatMap((p) => p.outros || []);
  const macro = partes.reduce((t, p) => ({ pedidos: t.pedidos + p.macro.pedidos, dig: t.dig + p.macro.dig, devHoje: t.devHoje + p.macro.devHoje }), { pedidos: 0, dig: 0, devHoje: 0 });
  const res = { ...esc, vend, ocultos, outros, macro, porFilial: Object.fromEntries(esc.filiais.map((f, i) => [f, partes[i]])) };
  if (B) { B._escopoCache = B._escopoCache || new Map(); B._escopoCache.set(k, res); }
  return res;
}
// chave de supervisor: "NOME|FIL" no Brasil; pseudo-supervisores (sem supervisor, GERENTE X, VAGO) nao entram em ranking nem sugestao
export const supChave = (v, nac) => (v.supervisor || 'sem supervisor') + (nac ? '|' + v.filial : '');
export const supNome = (k) => { const [s, f] = String(k).split('|'); return (/^sem supervisor$/i.test(s) ? 'Ligados ao gerente' : /^GERENTE/i.test(s) ? 'Ligados ao gerente' : sn(s)) + (f ? ' ' + f : ''); };
export const supReal = (k) => !/^(sem supervisor|GERENTE|VAGO)/i.test(String(k));
export const pessoaReal = (v) => {
  if (!v) return false;
  const n = String(v.nome || '').trim();
  if (!n || /^(VAGO|RCA\s+\d+|VENDA |GERENTE|SUPERVISOR|EMPRESA|INTERNO|ADMIN|CONTA )/i.test(n)) return false;
  if (v.supervisor && sem(n) === sem(v.supervisor)) return false;
  return true;
};
export function agrupa(V, chave) {
  const m = new Map();
  for (const v of V) {
    const k = chave(v);
    const x = m.get(k) || { V: [], fat: 0, pend: 0, meta: 0, dig: 0, ped: 0, dev: 0, pos: 0, metaPos: 0, visP: 0, visF: 0, comVenda: 0, zerados: 0, semVisita: 0, varejo: 0 };
    x.V.push(v);
    x.fat += v.fat || 0;
    x.pend += v.pend || 0;
    x.meta += v.meta || 0;
    x.dig += v.dig || 0;
    x.ped += v.ped || 0;
    x.dev += v.dev || 0;
    x.pos += v.pos || 0;
    x.metaPos += v.metaPos || 0;
    if (v.varejo && pessoaReal(v)) {
      x.visP += v.visP || 0;
      x.visF += v.visF || 0;
      x.comVenda += v.comVenda || 0;
      if (v.zerado) x.zerados++;
      if (v.semVisita) x.semVisita++;
      x.varejo++;
    }
    m.set(k, x);
  }
  for (const x of m.values()) x.pct = x.meta ? (x.fat + (x.pend || 0)) / x.meta * 100 : null;
  return m;
}
export const pctTxt = (x) => x == null ? 'sem dado' : x.toFixed(1).replace('.', ',') + '%';
export const listaNomes = (V, n = 4) => V.slice(0, n).map((v) => vn(v)).join(', ') + (V.length > n ? ` +${V.length - n}` : '');

// acha supervisor ou vendedor citado na mensagem (primeiro nome tem que bater)
export const PAL = new Set(['SETOR', 'SETORES', 'COMO', 'ESTA', 'QUAL', 'QUAIS', 'HOJE', 'VENDEDOR', 'VENDEDORA', 'SUPERVISOR', 'SUPERVISORA', 'FILIAL', 'ROTA', 'MINHA', 'MEU', 'EQUIPE', 'TIME', 'DELE', 'DELA', 'QUANTO', 'FALTA', 'LIGA', 'BRASIL', 'TODOS', 'TODAS', 'SOBRE', 'ESTOU', 'ESTAMOS', 'ONTEM', 'MAIS', 'MENOS', 'PEDIDO', 'PEDIDOS', 'VENDA', 'VENDAS', 'META', 'POSICAO', 'TABELA', 'ANDA', 'VAI', 'PARA', 'COM', 'AGORA', 'ATUALIZADA', 'ATUALIZADO', 'ATUALIZADAS', 'ATUALIZADOS', 'RESUMO', 'SITUACAO', 'STATUS', 'GERAL', 'PANORAMA', 'RESULTADO', 'NUMERO', 'NUMEROS', 'DADOS']);
export function achaPessoa(E, t) {
  const toks = t.split(/[^A-Z]+/).filter((w) => (w.length > 2 || w === 'PJ') && !PAL.has(w));
  // primeiro nome vale mais; nome do meio tambem acha (27/10/2026: "vendedora Joyce" = 1114 APARECIDA JOYCE GOMES FERREIRA), com peso menor para nao roubar de quem tem o 1o nome
  const score = (nome) => { const p = sem(nome).replace(/^CLT\s*-?\s*/, '').split(/\s+/); if (!toks.includes(p[0])) return p.slice(1).some((w) => w.length > 3 && toks.includes(w) && !/^(DOS?|DAS?|SILVA|SANTOS|SOUZA|OLIVEIRA|PEREIRA|FERREIRA|COSTA|LIMA|ALVES|RODRIGUES|GOMES)$/.test(w)) ? 0.5 : 0; return 1 + p.slice(1).filter((w) => toks.includes(w)).length; };
  // CODIGO CITADO MANDA (sabatina 25/10/2026: "vendedor Ana Carolina 483" virou a Ana Broto 251): vale o codigo quando o nome bate com
  // aquele vendedor ou quando vem escrito "RCA/COD/codigo/vendedor 483". Numero solto ("top 10", "3 dias") nunca vira vendedor.
  // SUPERVISOR PELO CODIGO (27/10/2026, Priscila "meta da supervisora 97" pegou o vendedor 97): "supervisor(a) N" = o supervisor de codigo N
  const ms = t.match(/SUPERVISORA?\s*(?:COD(?:IGO)?\s*)?(\d{1,4})\b/);
  if (ms) {
    const v0 = E.vend.find((v) => String(v.supCod || '') === ms[1] || String(SUPCOD.get(sem(v.supervisor)) || '') === ms[1]);
    if (v0) return { tipo: 'sup', alvo: { nome: v0.supervisor, filial: v0.filial }, empate: [{ nome: v0.supervisor, filial: v0.filial }] };
    if (E.grupo && E.outros && E.outros.length) {
      const vo = E.outros.find((v) => String(v.supCod || '') === ms[1] || String(SUPCOD.get(sem(v.supervisor)) || '') === ms[1]);
      if (vo) return { tipo: 'outro_grupo', alvo: vo, nomeAlvo: `Sup. ${ms[1]}${vo.supervisor ? ' - ' + nome2(vo.supervisor) : ''}` };
    }
  }
  // VARIAS MENSAGENS JUNTAS ("100. 103. 1119"): vale o ULTIMO numero citado (o que a pessoa pediu por ultimo), nao o primeiro (27/10/2026, Priscila)
  const tSemMilhar = t.replace(/R\$\s*[\d.]+(?:,\d+)?/gi, ' ').replace(/\b\d{1,3}\.\d{3}\b/g, ' ').replace(/\b\d{1,2}\/\d{1,2}\b/g, ' ');
  for (const n of (tSemMilhar.match(/\b\d{1,5}\b/g) || []).reverse()) {
    const cand = E.vend.concat(E.ocultos || []).filter((v) => String(v.rca) === n);
    const explicito = new RegExp(`(^|\\W)(RCA|COD|CODIGO|VENDEDORA?|VEND|SETOR|ROTA|PROSPEC|PROSPECCAO|${FRX.source})\\W*\\s*${n}\\b`, 'i').test(t) || (E.supervisor && !/\b(TOP|DIAS?|ULTIMOS?|PRIMEIROS?|MAIORES|MENORES)\s+\d/.test(t));   /* supervisor: numero do proprio time = vendedor (26/10/2026) */
    const bom = cand.map((v) => [v, score(v.nome)]).filter((x) => x[1] || explicito).sort((a, b) => b[1] - a[1]);
    if (bom.length) return { tipo: 'vend', alvo: bom[0][0], empate: [bom[0][0]] };
    // Setor explícito de outro supervisor da mesma filial (28/10/2026: Francisco perguntou "setor 378" e recebia consolidado da equipe)
    // Para vendedores de outros supervisores, EXIGE termo explícito (RCA, COD, SETOR, VENDEDOR) para nunca vazar por número solto/formatação
    const citouSetorOuRca = new RegExp(`(^|\\W)(RCA|COD|CODIGO|VENDEDORA?|VEND|SETOR|ROTA|PROSPEC|PROSPECCAO|${FRX.source})\\W*\\s*${n}\\b`, 'i').test(t);
    if (E.outros && E.outros.length) {
      const o = E.outros.find((v) => String(v.rca) === n);
      if (o && E.grupo && (citouSetorOuRca || score(o.nome) >= 1)) return { tipo: 'outro_grupo', alvo: o, nomeAlvo: `${o.rca} - ${nome2(o.nome)}` };
      if (o && citouSetorOuRca && !E.grupo) return { tipo: 'vend', alvo: o, empate: [o], outroSupervisor: true };
    }
  }
  if (!toks.length) return null;   /* 26/10/2026: so DEPOIS do codigo ("vendedor 59" nao tem palavra de nome e saia vazio) */
  const querSup = /SUPERVIS|EQUIPE|TIME/.test(t), querVend = /VENDEDOR|\bRCA\b/.test(t);
  const querAberturaVend = /POR VENDEDOR|ABERTO POR VENDEDOR|ABERTA POR VENDEDOR/.test(t);
  const sups = [...new Map(E.vend.filter((v) => v.supervisor && supReal(v.supervisor)).map((v) => [v.filial + '|' + v.supervisor, { nome: v.supervisor, filial: v.filial }])).values()];
  const bs = sups.map((s) => [s, score(s.nome)]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
  const bv = E.vend.concat(E.ocultos || []).filter((v) => {
    if (/^(GERENTE|VAGO|RCA\b|VENDA |SUPERVIS)/i.test(String(v.nome || ''))) return false;
    if (v.canal === 'SUP' || v.canal === 'GER' || v.cargo === 'supervisor') return false;
    return true;
  }).map((v) => [v, score(v.nome)]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
  if (bs.length && (querAberturaVend || querSup || !querVend || !bv.length || bs[0][1] >= bv[0][1])) return { tipo: 'sup', alvo: bs[0][0], empate: bs.filter((x) => x[1] === bs[0][1]).map((x) => x[0]) };
  if (bv.length) return { tipo: 'vend', alvo: bv[0][0], empate: bv.filter((x) => x[1] === bv[0][1]).map((x) => x[0]) };
  // Supervisor ou vendedor de outro grupo/supervisor citado por nome
  if (E.outros && E.outros.length) {
    if (E.grupo) {
      const supsO = [...new Map(E.outros.filter((v) => v.supervisor && supReal(v.supervisor)).map((v) => [v.filial + '|' + v.supervisor, { nome: v.supervisor, filial: v.filial }])).values()];
      const bso = supsO.map((s) => [s, score(s.nome)]).filter((x) => x[1] >= 1).sort((a, b) => b[1] - a[1]);
      if (bso.length) return { tipo: 'outro_grupo', alvo: bso[0][0], nomeAlvo: `Sup. ${nome2(bso[0][0].nome)}` };
      const bvo = E.outros.filter((v) => !/^(GERENTE|VAGO|RCA\b|VENDA |SUPERVIS)/i.test(String(v.nome || ''))).map((v) => [v, score(v.nome)]).filter((x) => x[1] >= 1).sort((a, b) => b[1] - a[1]);
      if (bvo.length) return { tipo: 'outro_grupo', alvo: bvo[0][0], nomeAlvo: `${bvo[0][0].rca} - ${nome2(bvo[0][0].nome)}` };
    } else if (!bv.length) {
      const bo = E.outros.filter((v) => !/^(GERENTE|VAGO|RCA\b|VENDA |SUPERVIS)/i.test(String(v.nome || ''))).map((v) => [v, score(v.nome)]).filter((x) => x[1] >= 1).sort((a, b) => b[1] - a[1]);
      if (bo.length) return { tipo: 'vend', alvo: bo[0][0], empate: bo.filter((x) => x[1] === bo[0][1]).map((x) => x[0]), outroSupervisor: true };
    }
  }
  // NOME COM ERRO DE DIGITACAO/AUDIO (27/10/2026: Evandro "Branda" = Brenda; "Josiane" = Joseanne): so com "vendedor(a)" na frente, 1 letra de diferenca no 1o nome
  // (ou som parecido: s/z, y/i, sem h), e so se for um unico vendedor; nunca adivinha entre varios
  const mv = t.match(/VENDEDORA?\s+([A-Z]{4,})/);
  if (mv) {
    const fon = (w) => w.replace(/H/g, '').replace(/Y/g, 'I').replace(/Z/g, 'S').replace(/([A-Z])\1+/g, '$1');
    const perto = (a, b) => { if (fon(a) === fon(b)) return true; if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, d = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } return d + (a.length - i) + (b.length - j) <= 1; };
    const cand = E.vend.concat(E.ocultos || []).filter((v) => !/^(GERENTE|VAGO|RCA\b|VENDA )/i.test(String(v.nome || '')) && perto(sem(v.nome).split(/\s+/)[0] || '', mv[1]));
    if (cand.length === 1) return { tipo: 'vend', alvo: cand[0], empate: cand };
  }
  return null;
}

// =========================================================================
// GERENCIAS NAS FILIAIS DUPLAS (MCD, TPH, TPA) — 14 carteiras no Brasil
// =========================================================================
export const FILIAIS_DUPLAS = new Set(['MCD', 'TPH', 'TPA']);
const ROTULO_GRUPO = {
  FABIO: 'Fábio',
  VAGNER: 'Vagner',
  RADKE: 'Radke',
  ANDERSON: 'Anderson',
  CLEVERSON: 'Cleverson',
  ADRIANO: 'Adriano',
};
const SUP_GRUPO_FALLBACK = {
  MCD: { '62': 'CLEVERSON', '548': 'CLEVERSON', '542': 'CLEVERSON', '93': 'CLEVERSON', '35': 'ADRIANO', '57': 'ADRIANO', '112': 'ADRIANO' },
  TPH: { '47': 'VAGNER', '50': 'VAGNER', '547': 'VAGNER', '51': 'VAGNER', '103': 'VAGNER', '541': 'VAGNER', '96': 'VAGNER', '92': 'FABIO', '81': 'FABIO', '102': 'FABIO', '540': 'FABIO', '97': 'FABIO' },
  TPA: { '29': 'RADKE', '30': 'RADKE', '31': 'RADKE', '33': 'RADKE', '34': 'RADKE', '88': 'RADKE', '119': 'RADKE', '544': 'ANDERSON', '545': 'ANDERSON' },
};

export function rotuloGerencia(filial, grupo) {
  const f = String(filial || '').slice(0, 3).toUpperCase();
  if (!FILIAIS_DUPLAS.has(f)) return f;
  const g = sem(grupo || '').trim();
  return g ? `${f} · ${ROTULO_GRUPO[g] || titulo(g.toLowerCase())}` : `${f} · Outros`;
}

export function chaveGerencia(v) {
  return rotuloGerencia(v && v.filial, v && v.grupo);
}

export async function mapaGrupoGestao(B) {
  if (B && B._mapaGrupoGestao) return B._mapaGrupoGestao;
  const prom = (async () => {
    const porRca = new Map();
    const porSup = new Map();
    const porSupCod = new Map();
    const gruposFilial = new Map();
    const metasPosGrupo = new Map();
    const addLink = (fil, rca, sup, supCod, grp) => {
      const f = String(fil || '').slice(0, 3).toUpperCase();
      const g = sem(grp || '').trim();
      if (!FILIAIS_DUPLAS.has(f) || !g) return;
      const rN = rca != null && String(rca).trim() !== '' ? rcaN(rca) : '';
      if (rN) {
        porRca.set(`${f}|${rN}`, g);
        if (!gruposFilial.has(f)) gruposFilial.set(f, new Map());
        const gm = gruposFilial.get(f);
        if (!gm.has(g)) gm.set(g, new Set());
        gm.get(g).add(rN);
      }
      const sN = sem(sup || '').trim();
      if (sN && !porSup.has(`${f}|${sN}`)) porSup.set(`${f}|${sN}`, g);
      const cN = supCod != null && String(supCod).trim() !== '' ? String(Number(supCod) || supCod).trim() : '';
      if (cN && !porSupCod.has(`${f}|${cN}`)) porSupCod.set(`${f}|${cN}`, g);
    };

    const db = B && B.env && B.env.DB;
    let cfg = null;
    if (db) {
      try {
        B._cfgGestao = B._cfgGestao || db.prepare('SELECT conteudo_json FROM config_equipe_soberana LIMIT 1').first();
        const row = await B._cfgGestao;
        if (row && row.conteudo_json) cfg = JSON.parse(row.conteudo_json || '{}');
      } catch (e) { /* fallback para mostra */ }
    }
    if (!cfg || !cfg.filiais) {
      try { if (B && typeof B.mostra === 'function') cfg = await B.mostra(); } catch (e) { cfg = null; }
    }
    if (cfg && cfg.metas_pos_grupo) {
      for (const [k, val] of Object.entries(cfg.metas_pos_grupo)) {
        const parts = String(k).split('|');
        if (parts.length === 2) metasPosGrupo.set(`${parts[0].toUpperCase()}|${sem(parts[1])}`, Number(val) || 0);
      }
    }
    if (cfg && cfg.filiais) {
      for (const [k, L] of Object.entries(cfg.filiais)) {
        const f = String(k).split('_')[0].toUpperCase();
        if (!FILIAIS_DUPLAS.has(f)) continue;
        for (const v of L || []) {
          if (!v || v.rca == null) continue;
          const fb = SUP_GRUPO_FALLBACK[f] && v.sup_cod != null ? SUP_GRUPO_FALLBACK[f][String(Number(v.sup_cod) || v.sup_cod)] : '';
          addLink(f, v.rca, v.supervisor, v.sup_cod, v.grupo || fb);
        }
      }
    }
    if (db) {
      try {
        const { results } = await db.prepare("SELECT filial, rca, sup_id, sup_nome FROM arvore_supervisores WHERE filial IN ('MCD','TPH','TPA')").all();
        for (const a of results || []) {
          const f = String(a.filial || '').slice(0, 3).toUpperCase();
          const rN = rcaN(a.rca);
          if (porRca.has(`${f}|${rN}`)) continue;
          const cN = a.sup_id != null ? String(Number(a.sup_id) || a.sup_id).trim() : '';
          const g = (cN && porSupCod.get(`${f}|${cN}`))
            || (cN && SUP_GRUPO_FALLBACK[f] && SUP_GRUPO_FALLBACK[f][cN])
            || (a.sup_nome ? porSup.get(`${f}|${sem(a.sup_nome)}`) : '')
            || '';
          if (g) addLink(f, rN, a.sup_nome, cN, g);
        }
      } catch (e) { /* sem arvore_supervisores */ }
    }
    return { porRca, porSup, porSupCod, gruposFilial, metasPosGrupo };
  })();
  if (B) B._mapaGrupoGestao = prom;
  return prom;
}

export function gerenciaDeRca(mapa, filial, rca) {
  const f = String(filial || '').slice(0, 3).toUpperCase();
  if (!FILIAIS_DUPLAS.has(f)) return f;
  const rN = rca != null && String(rca).trim() !== '' ? rcaN(rca) : '';
  const g = mapa && mapa.porRca && rN ? mapa.porRca.get(`${f}|${rN}`) : '';
  return rotuloGerencia(f, g);
}

export function gerenciaDeSup(mapa, filial, supNome, supCod) {
  const f = String(filial || '').slice(0, 3).toUpperCase();
  if (!FILIAIS_DUPLAS.has(f)) return f;
  const cN = supCod != null && String(supCod).trim() !== '' ? String(Number(supCod) || supCod).trim() : '';
  const sN = sem(supNome || '').trim();
  const g = (cN && mapa && mapa.porSupCod && mapa.porSupCod.get(`${f}|${cN}`))
    || (cN && SUP_GRUPO_FALLBACK[f] && SUP_GRUPO_FALLBACK[f][cN])
    || (sN && mapa && mapa.porSup && mapa.porSup.get(`${f}|${sN}`))
    || '';
  return rotuloGerencia(f, g);
}
