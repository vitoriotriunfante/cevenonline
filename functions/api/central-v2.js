// =========================================================================
// FICHA DO ARQUIVO: functions/api/central-v2.js   (GET /api/central-v2?view=... | POST ?acao=...)
// O QUE É: API unificada da Central JOTA V2 — 100% D1 indexado, cacheado (5 min em config_flags),
//   respeitando as 14 Gerências (MCD/TPH/TPA abertas por gerente), Universo Único e Zero Fake News.
// Views:
//   - warroom     : Sala de Guerra · Hoje (14 gerências, drill-down Gerência->Sup->Vend, Ataque de Rota)
//   - varejo      : Painel Varejo (4 pilares: Rota, Execução, IVs, Metas; base para parâmetros dinâmicos)
//   - industrias  : Operação & GEROT › Indústrias (Indústria -> Gerência -> Supervisor -> Vendedor)
//   - cerebro     : Cérebro & MONITOR.IA limpo (sem "QUEBROU", 2 de 3 critérios explícitos, planos no vendedor, envios reais vs sombra)
//   - champions   : Champions (regras, aceleradores 2x->5x, Placar Secreto, lances ao vivo, drill-down)
//   - uso_jota    : Gestão › Uso do JOTA × GEROT (horários de pico, top usuários, perguntas, correlação GEROT, Clarity, figurinhas, travas)
// =========================================================================
import { exigeSenhaEquipe } from '../_lib/senha_equipe.js';
import { NAO_SUPERVISORES, normNome } from '../_lib/nao_supervisores.js';
import { diasUteis } from '../_lib/fatos/index.js';
import { semRotaRegular, diaSemLance } from '../_lib/feriados.js';
import R from '../../public/regras.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' };
const ehNaoSup = (fil, sup) => { const n = normNome(sup); return !!n && NAO_SUPERVISORES.some((x) => x.nome === n && x.filial === String(fil || '').toUpperCase()); };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const FILIAIS_DUPLAS = new Set(['MCD', 'TPH', 'TPA']);
const TTL_MS = 5 * 60 * 1000;

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const rcaN = (r) => { const n = Number(String(r == null ? '' : r).replace(/\D/g, '')); return Number.isFinite(n) && n > 0 ? String(n) : String(r || '').trim(); };
const tit = (s) => String(s || '').toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());
const semVago = (s) => { const x = String(s || '').replace(/^\s*VAGO\s*(\(\s*SUP\s*\)\s*)?[-–:]?\s*/i, '').trim(); return /[A-Za-zÀ-ú]{3,}/.test(x) ? x : String(s || ''); };
const somaDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// analise_vendedor_mes grava percentuais como fração 0..1 (ex.: 0.938 = 93,8%); normaliza para 0..100
const asPct = (v) => (v == null || v === '' || isNaN(v)) ? null : Math.round((Number(v) <= 2 ? Number(v) * 100 : Number(v)) * 10) / 10;

async function qAll(db, sql, ...b) { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch { return []; } }
async function qOne(db, sql, ...b) { try { return await db.prepare(sql).bind(...b).first(); } catch { return null; } }

async function lerCache(db, key, ttl = TTL_MS) {
  try {
    const r = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(key).first();
    if (!r || !r.valor) return null;
    const j = JSON.parse(r.valor);
    if (j && j._ts && (Date.now() - j._ts) < ttl) return j;
  } catch {}
  return null;
}
async function gravarCache(db, key, obj) {
  try {
    const payload = { ...obj, _ts: Date.now() };
    await db.prepare('INSERT OR REPLACE INTO config_flags (chave, valor) VALUES (?, ?)').bind(key, JSON.stringify(payload)).run();
  } catch {}
}

// Mapa soberano da equipe: filial|rca -> { filial, rca, nome, supervisor, grupo, gerencia, canal, oculto, ehSup }
async function mapaEquipe(db) {
  const porRca = new Map();
  const supNomes = new Set();
  const gerenciasSet = new Set();
  const row = await qOne(db, 'SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1');
  const g = row && row.conteudo_json ? JSON.parse(row.conteudo_json) : {};
  const supGrupo = new Map();
  for (const [fk, lista] of Object.entries(g.filiais || {})) {
    const fil = String(fk).split('_')[0].toUpperCase();
    for (const v of lista || []) {
      if (!v || v.rca == null) continue;
      const r = rcaN(v.rca);
      const sup = semVago(v.supervisor || '');
      const grp = String(v.grupo || '').trim();
      if (sup && grp) supGrupo.set(`${fil}|${norm(sup)}`, grp);
      const ger = FILIAIS_DUPLAS.has(fil) ? `${fil} · ${grp ? tit(grp) : 'Outros'}` : fil;
      const canal = String(v.canal || '').toUpperCase().trim();
      const oculto = !!(v.oculto || v.inativo || /^(INATIVO|DESLIGADO|AFASTADO|FERIAS)/i.test(String(v.status || '')));
      if (sup) supNomes.add(`${fil}|${norm(sup)}`);
      gerenciasSet.add(ger);
      porRca.set(`${fil}|${r}`, {
        filial: fil, rca: r, nome: String(v.nome || v.vendedor || `RCA ${r}`).trim(),
        supervisor: sup || 'Sem supervisor', grupo: grp, gerencia: ger, canal,
        varejo: canal ? R.ehVarejo(canal) : true,
        ehGestao: R.ehGestao(canal),
        oculto,
      });
    }
  }
  // Segunda passagem: vendedores em filiais duplas sem grupo explícito herdam o grupo do seu supervisor
  for (const v of porRca.values()) {
    if (FILIAIS_DUPLAS.has(v.filial) && !v.grupo && v.supervisor) {
      const gSup = supGrupo.get(`${v.filial}|${norm(v.supervisor)}`);
      if (gSup) { v.grupo = gSup; v.gerencia = `${v.filial} · ${tit(gSup)}`; }
    }
  }
  // Complementa com arvore_supervisores e contatos de supervisores para capturar códigos de supervisor que vendem
  const [arv, supsBot] = await Promise.all([
    qAll(db, 'SELECT UPPER(filial) filial, rca, nome, sup_id, sup_nome FROM arvore_supervisores'),
    qAll(db, "SELECT UPPER(filial) filial, nome, rca FROM bot_contatos WHERE papel IN ('supervisor','gerente') AND ativo = 1"),
  ]);
  const supRcas = new Set();
  for (const s of supsBot) {
    if (s.filial && s.nome) supNomes.add(`${s.filial}|${norm(s.nome)}`);
    if (s.filial && s.rca) supRcas.add(`${s.filial}|${rcaN(s.rca)}`);
  }
  for (const a of arv) {
    const k = `${a.filial}|${rcaN(a.rca)}`;
    if (a.sup_nome) supNomes.add(`${a.filial}|${norm(a.sup_nome)}`);
    if (!porRca.has(k)) {
      const sup = semVago(a.sup_nome || '');
      const gSup = sup ? supGrupo.get(`${a.filial}|${norm(sup)}`) : '';
      const ger = FILIAIS_DUPLAS.has(a.filial) ? `${a.filial} · ${gSup ? tit(gSup) : 'Outros'}` : a.filial;
      porRca.set(k, {
        filial: a.filial, rca: rcaN(a.rca), nome: String(a.nome || `RCA ${a.rca}`).trim(),
        supervisor: sup || 'Sem supervisor', grupo: gSup || '', gerencia: ger, canal: '', varejo: true, ehGestao: false, oculto: false,
      });
    } else if (porRca.get(k).supervisor === 'Sem supervisor' && a.sup_nome) {
      porRca.get(k).supervisor = semVago(a.sup_nome);
    }
  }
  const ehSupCodigo = (fil, rca, nome) => {
    const k = `${fil}|${rcaN(rca)}`;
    const e = porRca.get(k);
    if (e && e.ehGestao) return true;
    if (supRcas.has(k)) return true;
    if (nome && supNomes.has(`${fil}|${norm(nome)}`)) return true;
    return false;
  };
  return { porRca, ehSupCodigo, gerencias: [...gerenciasSet].sort() };
}

async function lerTravas(db) {
  const rows = await qAll(db, "SELECT chave, valor FROM config_flags WHERE chave IN ('wa_trava_total','wa_teto','cerebro_envio','jogo_vendedor','champions_oculta','jogo_piloto','jogo_rampa')");
  const m = Object.fromEntries(rows.map((r) => [r.chave, r.valor]));
  let teto = { pessoas: 30, msgs: 60 };
  try { if (m.wa_teto) teto = JSON.parse(m.wa_teto); } catch {}
  return {
    wa_trava_total: m.wa_trava_total || 'on',
    cerebro_envio: m.cerebro_envio || 'off',
    jogo_vendedor: m.jogo_vendedor || 'off',
    champions_oculta: m.champions_oculta || '',
    wa_teto: teto,
    jogo_piloto: m.jogo_piloto || 'ativos',
  };
}

async function lerFontes(db, dia) {
  const [gerot, clube, ceven] = await Promise.all([
    qOne(db, 'SELECT MAX(em) u FROM gerot_coleta_status'),
    qOne(db, 'SELECT MAX(lido_em) u FROM cv_venda_dia WHERE dia = ?', dia),
    qOne(db, "SELECT MAX(ultimo_sync_em) u FROM ceven_api_cursor WHERE status = 'ok'"),
  ]);
  return {
    gerot: gerot && gerot.u || null,
    clube: clube && clube.u || null,
    ceven: ceven && ceven.u || null,
  };
}

// =========================================================================
// VIEW 1: SALA DE GUERRA · HOJE (14 gerências + drill-down + Ataque de Rota)
// =========================================================================
async function viewWarroom(db, hoje, mes) {
  const [eq, cvd, avm, padRows, travas, fontes, gerFil] = await Promise.all([
    mapaEquipe(db),
    qAll(db, 'SELECT UPPER(filial) filial, rca, nome, total_pedido, ped_total, ped_rota, ped_fora, roteiros, visitas_rota, lido_em FROM cv_venda_dia WHERE dia = ?', hoje),
    qAll(db, 'SELECT UPPER(filial) filial, rca, vendedor, canal, fat_liq, captacao, meta_fat, pos, meta_pos, eficiencia_pct, eficacia_pct, mix_sku_cli FROM analise_vendedor_mes WHERE mes = ?', mes),
    qAll(db, "SELECT UPPER(filial) filial, rca, cliente, MAX(dia) dia, MAX(COALESCE(NULLIF(fantasia,''), razao)) nome FROM cv_justificativa WHERE dia >= ? AND dia <= ? AND UPPER(motivo) LIKE '%PEDIDO A DIGITAR%' GROUP BY 1, 2, 3", somaDias(hoje, -7), somaDias(hoje, -2)),
    lerTravas(db),
    lerFontes(db, hoje),
    qAll(db, 'SELECT UPPER(filial) filial, dados FROM gerot_filial_mes WHERE mes = ?', mes),
  ]);

  // Verifica quais "Pedido a digitar" dos últimos 7d (2d+ sem pedido) já viraram pedido
  const pedRec = await qAll(db, 'SELECT UPPER(filial) filial, cliente, MAX(dia) ult FROM cv_pedido WHERE dia >= ? AND COALESCE(excluido,0)=0 GROUP BY 1, 2', somaDias(hoje, -7));
  const pedMap = new Map(pedRec.map((r) => [`${r.filial}|${r.cliente}`, r.ult]));
  const padAbertos = [];
  const padPorGer = new Map();
  for (const p of padRows) {
    const ult = pedMap.get(`${p.filial}|${p.cliente}`);
    if (ult && ult >= p.dia) continue;
    const info = eq.porRca.get(`${p.filial}|${rcaN(p.rca)}`);
    const ger = (info && info.gerencia) || p.filial;
    padAbertos.push({ filial: p.filial, gerencia: ger, rca: rcaN(p.rca), vendedor: (info && info.nome) || `RCA ${p.rca}`, cliente: p.cliente, nome_cli: p.nome || `Cliente #${p.cliente}`, dia: p.dia });
    padPorGer.set(ger, (padPorGer.get(ger) || 0) + 1);
  }

  const avmMap = new Map(avm.map((r) => [`${r.filial}|${rcaN(r.rca)}`, r]));
  const cvdMap = new Map(cvd.map((r) => [`${r.filial}|${rcaN(r.rca)}`, r]));

  // Consolida universo ativo de vendedores com base na equipe + vendas do mês/dia
  const allKeys = new Set([...avmMap.keys(), ...cvdMap.keys()]);
  const gerMap = new Map();
  const supMap = new Map();
  const vends = [];

  const getGer = (g, fil) => {
    if (!gerMap.has(g)) gerMap.set(g, { gerencia: g, filial: fil, vends: 0, dig_hoje: 0, ped_hoje: 0, roteiros: 0, visitas: 0, zerados: 0, sem_checkin: 0, fat_mes: 0, cap_mes: 0, meta_mes: 0, pos_mes: 0, meta_pos: 0, pad_abertos: padPorGer.get(g) || 0 });
    return gerMap.get(g);
  };
  const getSup = (g, fil, sup) => {
    const k = `${g}|${sup}`;
    if (!supMap.has(k)) supMap.set(k, { key: k, gerencia: g, filial: fil, supervisor: sup, vends: 0, dig_hoje: 0, ped_hoje: 0, roteiros: 0, visitas: 0, zerados: 0, sem_checkin: 0, fat_mes: 0, cap_mes: 0, meta_mes: 0 });
    return supMap.get(k);
  };

  for (const k of allKeys) {
    const [fil, r] = k.split('|');
    const info = eq.porRca.get(k);
    const a = avmMap.get(k) || {};
    const c = cvdMap.get(k) || {};
    const nome = (info && info.nome) || a.vendedor || c.nome || `RCA ${r}`;
    if (info && info.oculto) continue;
    if (eq.ehSupCodigo(fil, r, nome)) continue;
    const canal = (info && info.canal) || String(a.canal || '').toUpperCase();
    const varejo = canal ? R.ehVarejo(canal) : true;
    const ger = (info && info.gerencia) || fil;
    const supRaw = (info && info.supervisor) || 'Sem supervisor';
    const sup = ehNaoSup(fil, supRaw) ? 'Direto ao gerente' : supRaw;

    const dig = Number(c.total_pedido) || 0;
    const ped = Number(c.ped_total) || 0;
    const rot = Number(c.roteiros) || 0;
    const vis = Number(c.visitas_rota) || 0;
    const fat = Number(a.fat_liq) || 0;
    const cap = Number(a.captacao) || fat;
    const meta = Number(a.meta_fat) || 0;
    const pos = Number(a.pos) || 0;
    const mpos = Number(a.meta_pos) || 0;
    const zerado = rot > 0 && dig <= 0 && ped <= 0;
    const semCk = varejo && rot > 0 && vis <= 0;

    const G = getGer(ger, fil);
    G.vends++; G.dig_hoje += dig; G.ped_hoje += ped; G.roteiros += rot; G.visitas += vis;
    if (zerado) G.zerados++;
    if (semCk) G.sem_checkin++;
    G.fat_mes += fat; G.cap_mes += cap; G.meta_mes += meta; G.pos_mes += pos; G.meta_pos += mpos;

    const S = getSup(ger, fil, sup);
    S.vends++; S.dig_hoje += dig; S.ped_hoje += ped; S.roteiros += rot; S.visitas += vis;
    if (zerado) S.zerados++;
    if (semCk) S.sem_checkin++;
    S.fat_mes += fat; S.cap_mes += cap; S.meta_mes += meta;

    vends.push({
      filial: fil, gerencia: ger, supervisor: sup, rca: r, nome, canal: canal || '—', varejo,
      dig_hoje: Math.round(dig), ped_hoje: ped, roteiros: rot, visitas: vis,
      cobertura_hoje: rot ? Math.round(vis / rot * 1000) / 10 : null,
      conv_hoje: vis ? Math.round(ped / vis * 1000) / 10 : null,
      zerado, sem_checkin: semCk,
      fat_mes: Math.round(fat), cap_mes: Math.round(cap), meta_mes: Math.round(meta),
      pct_cap: meta ? Math.round(cap / meta * 1000) / 10 : null,
      pos_mes: pos, meta_pos: mpos,
      pct_pos: mpos ? Math.round(pos / mpos * 1000) / 10 : null,
      eficacia_mes: asPct(a.eficacia_pct),
    });
  }

  // Totais oficiais de faturamento/meta do GEROT por filial (para conferir o Brasil exato)
  let brasilFat = 0, brasilCap = 0, brasilMeta = 0, brasilTend = 0;
  for (const r of gerFil) {
    let d = {}; try { d = JSON.parse(r.dados || '{}'); } catch {}
    brasilFat += Number(d['Faturado líquido (R$)']) || 0;
    brasilCap += Number(d['Captação (R$)']) || 0;
    brasilMeta += Number(d['Meta (R$)']) || 0;
    brasilTend += Number(d['Tendência estatística (R$)']) || 0;
  }

  const gerencias = [...gerMap.values()].map((g) => ({
    ...g,
    dig_hoje: Math.round(g.dig_hoje), fat_mes: Math.round(g.fat_mes), cap_mes: Math.round(g.cap_mes), meta_mes: Math.round(g.meta_mes),
    pct_cap: g.meta_mes ? Math.round(g.cap_mes / g.meta_mes * 1000) / 10 : null,
    pct_fat: g.meta_mes ? Math.round(g.fat_mes / g.meta_mes * 1000) / 10 : null,
    pct_pos: g.meta_pos ? Math.round(g.pos_mes / g.meta_pos * 1000) / 10 : null,
    cobertura_hoje: g.roteiros ? Math.round(g.visitas / g.roteiros * 1000) / 10 : null,
    conv_hoje: g.visitas ? Math.round(g.ped_hoje / g.visitas * 1000) / 10 : null,
  })).sort((a, b) => (b.dig_hoje - a.dig_hoje) || (b.cap_mes - a.cap_mes));

  const supervisores = [...supMap.values()].map((s) => ({
    ...s,
    dig_hoje: Math.round(s.dig_hoje), fat_mes: Math.round(s.fat_mes), cap_mes: Math.round(s.cap_mes), meta_mes: Math.round(s.meta_mes),
    pct_cap: s.meta_mes ? Math.round(s.cap_mes / s.meta_mes * 1000) / 10 : null,
    cobertura_hoje: s.roteiros ? Math.round(s.visitas / s.roteiros * 1000) / 10 : null,
    conv_hoje: s.visitas ? Math.round(s.ped_hoje / s.visitas * 1000) / 10 : null,
  })).sort((a, b) => b.dig_hoje - a.dig_hoje);

  const totDig = gerencias.reduce((s, g) => s + g.dig_hoje, 0);
  const totPed = gerencias.reduce((s, g) => s + g.ped_hoje, 0);
  const totRot = gerencias.reduce((s, g) => s + g.roteiros, 0);
  const totVis = gerencias.reduce((s, g) => s + g.visitas, 0);
  const totZer = gerencias.reduce((s, g) => s + g.zerados, 0);
  const totSCk = gerencias.reduce((s, g) => s + g.sem_checkin, 0);

  return {
    hoje, mes, gerado_em: new Date().toISOString(), fontes, travas,
    totais_brasil: {
      gerencias: gerencias.length, dig_hoje: totDig, ped_hoje: totPed,
      ticket_hoje: totPed ? Math.round(totDig / totPed) : 0,
      roteiros: totRot, visitas: totVis,
      cobertura_hoje: totRot ? Math.round(totVis / totRot * 1000) / 10 : null,
      conv_hoje: totVis ? Math.round(totPed / totVis * 1000) / 10 : null,
      zerados: totZer, sem_checkin: totSCk, pad_abertos: padAbertos.length,
      fat_mes: Math.round(brasilFat), cap_mes: Math.round(brasilCap), meta_mes: Math.round(brasilMeta), tend_mes: Math.round(brasilTend),
      pct_cap: brasilMeta ? Math.round(brasilCap / brasilMeta * 1000) / 10 : null,
      pct_tend: brasilMeta ? Math.round(brasilTend / brasilMeta * 1000) / 10 : null,
    },
    gerencias,
    supervisores,
    vendedores_hoje: vends.sort((a, b) => b.dig_hoje - a.dig_hoje),
    ataque_rota: {
      zerados_top: vends.filter((v) => v.zerado).sort((a, b) => b.roteiros - a.roteiros).slice(0, 30),
      sem_checkin_top: vends.filter((v) => v.sem_checkin).sort((a, b) => b.roteiros - a.roteiros).slice(0, 30),
      pad_abertos: padAbertos.slice(0, 40),
    },
  };
}

// =========================================================================
// VIEW 2: PAINEL VAREJO (4 pilares consolidados por 14 gerências, sups e vendedores)
// =========================================================================
async function viewVarejo(db, mes) {
  const [eq, rows] = await Promise.all([
    mapaEquipe(db),
    qAll(db, `SELECT UPPER(filial) filial, rca, vendedor, canal, fat_liq, captacao, meta_fat, pct_fat, pos, meta_pos, pct_pos,
                     mix_sku_cli, ticket, devol_pct, pct_rec, eficiencia_pct, eficacia_pct, hora_checkin, hora_ped1,
                     min_visita, min_rota, pct_ped18, pct_sem_visita, cobertura_pdv_pct
              FROM analise_vendedor_mes WHERE mes = ?`, mes),
  ]);

  const vends = [];
  for (const r of rows) {
    const k = `${r.filial}|${rcaN(r.rca)}`;
    const info = eq.porRca.get(k);
    const nome = (info && info.nome) || r.vendedor || `RCA ${r.rca}`;
    if (info && info.oculto) continue;
    if (eq.ehSupCodigo(r.filial, r.rca, nome)) continue;
    const canal = (info && info.canal) || String(r.canal || '').toUpperCase();
    if (canal && !R.ehVarejo(canal)) continue; // Só VAREJO!
    const supRaw = (info && info.supervisor) || 'Sem supervisor';
    const sup = ehNaoSup(r.filial, supRaw) ? 'Direto ao gerente' : supRaw;
    const ger = (info && info.gerencia) || r.filial;
    const meta = Number(r.meta_fat) || 0, cap = Number(r.captacao) || Number(r.fat_liq) || 0, fat = Number(r.fat_liq) || 0;
    const mpos = Number(r.meta_pos) || 0, pos = Number(r.pos) || 0;
    vends.push({
      filial: r.filial, gerencia: ger, supervisor: sup, rca: rcaN(r.rca), nome, canal: canal || 'VJ',
      fat: Math.round(fat), cap: Math.round(cap), meta: Math.round(meta),
      pct_cap: meta ? Math.round(cap / meta * 1000) / 10 : (r.pct_fat != null ? Math.round(Number(r.pct_fat) * 10) / 10 : null),
      pos, meta_pos: mpos,
      pct_pos: mpos ? Math.round(pos / mpos * 1000) / 10 : (r.pct_pos != null ? Math.round(Number(r.pct_pos) * 10) / 10 : null),
      eficiencia: asPct(r.eficiencia_pct),
      eficacia: asPct(r.eficacia_pct),
      cobertura_pdv: asPct(r.cobertura_pdv_pct),
      min_visita: r.min_visita != null ? Math.round(Number(r.min_visita) * 10) / 10 : null,
      min_rota: r.min_rota != null ? Math.round(Number(r.min_rota)) : null,
      hora_checkin: r.hora_checkin || null,
      pct_sem_visita: asPct(r.pct_sem_visita),
      pct_ped18: asPct(r.pct_ped18),
      mix: r.mix_sku_cli != null ? Math.round(Number(r.mix_sku_cli) * 10) / 10 : null,
      ticket: r.ticket != null ? Math.round(Number(r.ticket)) : null,
      recompra: asPct(r.pct_rec),
      devol: asPct(r.devol_pct),
    });
  }

  const med = (L, k) => { const a = L.map((x) => x[k]).filter((v) => v != null && Number.isFinite(v)); return a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length * 10) / 10 : null; };
  const agrega = (keyFn, extraFn) => {
    const M = new Map();
    for (const v of vends) { const k = keyFn(v); if (!M.has(k)) M.set(k, []); M.get(k).push(v); }
    return [...M.entries()].map(([k, L]) => {
      const cap = L.reduce((s, x) => s + x.cap, 0), meta = L.reduce((s, x) => s + x.meta, 0);
      const pos = L.reduce((s, x) => s + x.pos, 0), mpos = L.reduce((s, x) => s + x.meta_pos, 0);
      return {
        chave: k, ...extraFn(L[0]), vends: L.length, cap, meta,
        pct_cap: meta ? Math.round(cap / meta * 1000) / 10 : null,
        pos, meta_pos: mpos,
        pct_pos: mpos ? Math.round(pos / mpos * 1000) / 10 : null,
        eficiencia: med(L, 'eficiencia'), eficacia: med(L, 'eficacia'), cobertura_pdv: med(L, 'cobertura_pdv'),
        min_visita: med(L, 'min_visita'), min_rota: med(L, 'min_rota'), pct_sem_visita: med(L, 'pct_sem_visita'),
        mix: med(L, 'mix'), ticket: med(L, 'ticket'), recompra: med(L, 'recompra'), devol: med(L, 'devol'),
      };
    });
  };

  return {
    mes, gerado_em: new Date().toISOString(),
    resumo_brasil: agrega(() => 'BRASIL', () => ({}))[0] || null,
    gerencias: agrega((v) => v.gerencia, (v) => ({ filial: v.filial, gerencia: v.gerencia })),
    supervisores: agrega((v) => `${v.gerencia}|${v.supervisor}`, (v) => ({ filial: v.filial, gerencia: v.gerencia, supervisor: v.supervisor })),
    vendedores: vends,
  };
}

// =========================================================================
// VIEW 3: INDÚSTRIAS (GEROT drill-down: Indústria -> Gerência -> Supervisor -> Vendedor)
// =========================================================================
async function viewIndustrias(db, mes, indFiltro = null) {
  const [eq, rows] = await Promise.all([
    mapaEquipe(db),
    qAll(db, 'SELECT UPPER(filial) filial, rca, vendedor, supervisor, dados FROM gerot_vendas WHERE mes = ?', mes),
  ]);

  const porInd = new Map();
  const detFil = new Map();
  const detSup = new Map();
  const detVend = [];
  const normInd = indFiltro ? norm(indFiltro) : null;

  for (const r of rows) {
    let d = {}; try { d = JSON.parse(r.dados || '{}'); } catch { continue; }
    const ind = String(d.Fornecedor || '').trim();
    if (!ind) continue;
    const meta = Number(d['Meta (R$)']) || 0;
    const fat = Number(d['Faturado líquido (R$)']) || 0;
    const cart = Number(d['Carteira pendente (R$)']) || 0;
    const pos = Number(d['Positivação (filial + CNPJ)']) || 0;
    if (!meta && !fat && !cart) continue;

    const k = `${r.filial}|${rcaN(r.rca)}`;
    const info = eq.porRca.get(k);
    const ger = (info && info.gerencia) || r.filial;
    const sup = (info && info.supervisor) || semVago(r.supervisor || '') || 'Sem supervisor';
    const nome = (info && info.nome) || r.vendedor || `RCA ${r.rca}`;

    const cur = porInd.get(ind) || { industria: ind, meta: 0, fat: 0, cart: 0, pos: 0, gerencias: new Set(), vends: new Set() };
    cur.meta += meta; cur.fat += fat; cur.cart += cart; cur.pos += pos;
    cur.gerencias.add(ger); cur.vends.add(k);
    porInd.set(ind, cur);

    if (normInd && norm(ind) === normInd) {
      const gf = detFil.get(ger) || { gerencia: ger, filial: r.filial, meta: 0, fat: 0, cart: 0, pos: 0, vends: 0 };
      gf.meta += meta; gf.fat += fat; gf.cart += cart; gf.pos += pos; gf.vends++;
      detFil.set(ger, gf);

      const ks = `${ger}|${sup}`;
      const gs = detSup.get(ks) || { gerencia: ger, filial: r.filial, supervisor: sup, meta: 0, fat: 0, cart: 0, pos: 0, vends: 0 };
      gs.meta += meta; gs.fat += fat; gs.cart += cart; gs.pos += pos; gs.vends++;
      detSup.set(ks, gs);

      const cap = fat + cart;
      detVend.push({ filial: r.filial, gerencia: ger, supervisor: sup, rca: rcaN(r.rca), nome, meta: Math.round(meta), fat: Math.round(fat), cart: Math.round(cart), cap: Math.round(cap), pct: meta ? Math.round(cap / meta * 1000) / 10 : null, pos });
    }
  }

  const fmt = (x) => {
    const cap = x.fat + x.cart;
    return { ...x, meta: Math.round(x.meta), fat: Math.round(x.fat), cart: Math.round(x.cart), cap: Math.round(cap), pct_cap: x.meta ? Math.round(cap / x.meta * 1000) / 10 : null, pct_fat: x.meta ? Math.round(x.fat / x.meta * 1000) / 10 : null, falta: Math.max(0, Math.round(x.meta - cap)) };
  };

  return {
    mes, industria: indFiltro || null, gerado_em: new Date().toISOString(),
    industrias: [...porInd.values()].map((x) => fmt({ industria: x.industria, meta: x.meta, fat: x.fat, cart: x.cart, pos: x.pos, n_gerencias: x.gerencias.size, n_vends: x.vends.size })).sort((a, b) => b.meta - a.meta || b.cap - a.cap),
    detalhe: normInd ? {
      gerencias: [...detFil.values()].map(fmt).sort((a, b) => b.meta - a.meta || b.cap - a.cap),
      supervisores: [...detSup.values()].map(fmt).sort((a, b) => b.meta - a.meta || b.cap - a.cap),
      vendedores: detVend.sort((a, b) => b.cap - a.cap),
    } : null,
  };
}

// =========================================================================
// VIEW 4: CÉREBRO & MONITOR.IA LIMPO (sem "QUEBROU", 2-de-3 explícitos, planos no vendedor)
// =========================================================================
async function viewCerebro(db, hoje) {
  const d7 = somaDias(hoje, -6);
  // 22/12/2026: confere os focos pendentes (no maximo 1x por hora), sem depender do relatorio noturno
  try { const u = await qOne(db, "SELECT valor FROM config_flags WHERE chave = 'focos_aval_em'"); if (!u || !(Date.now() - Date.parse(u.valor) < 3600e3)) { await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('focos_aval_em', ?)").bind(new Date().toISOString()).run(); const JG = await import('../_lib/monitoria/jogo.js'); await JG.avaliaPendentes(db, hoje); } } catch (e) { /* segue com o que ja foi conferido */ }
  const [cerRows, envRows, planosRows, focosRows, eq, travas] = await Promise.all([
    qAll(db, 'SELECT filial, rca, nome, sup, nota, leitura_json, em, primeiro_alerta_em, destino FROM cerebro_dia WHERE dia = ? ORDER BY nota DESC', hoje),
    qAll(db, 'SELECT data, regra_id, papel, filial, rca, destino_real, status, texto_preview, enviado_em FROM monitoria_envios WHERE data >= ? ORDER BY id DESC LIMIT 400', d7),
    qAll(db, 'SELECT id, filial, rca, vendedor, texto, prazo, status, autor, criado_em, escalado_em FROM estudo_planos ORDER BY CASE status WHEN \'vencido\' THEN 0 WHEN \'aberto\' THEN 1 ELSE 2 END, id DESC LIMIT 120'),
    // 22/12/2026: foco de vendedor real (sem auditoria/numero de teste), com o nome do vendedor e o detalhe da conferencia
    qAll(db, "SELECT f.dia, f.filial, f.rca, f.nome, f.cliente, f.tipo, f.objetivo, f.produtos, f.visitou, f.pedido, f.valor, f.vendeu_sug, f.cumpriu, f.avaliado_em, c.nome vendedor FROM jogo_focos f LEFT JOIN bot_contatos c ON c.celular = f.celular WHERE f.dia >= ? AND f.celular NOT LIKE '55000%' AND f.celular NOT IN ('554187525605', '5566996389884') ORDER BY f.dia DESC LIMIT 400", d7),
    mapaEquipe(db),
    lerTravas(db),
  ]);

  // Se hoje ainda não rodou cerebro_dia (manhã cedo), lê o último dia disponível
  let diaCer = hoje, cRows = cerRows;
  if (!cRows.length) {
    const ult = await qOne(db, 'SELECT MAX(dia) d FROM cerebro_dia');
    if (ult && ult.d) {
      diaCer = ult.d;
      cRows = await qAll(db, 'SELECT filial, rca, nome, sup, nota, leitura_json, em, primeiro_alerta_em, destino FROM cerebro_dia WHERE dia = ? ORDER BY nota DESC', diaCer);
    }
  }

  const vendedores = cRows.map((r) => {
    let x = {}; try { x = JSON.parse(r.leitura_json || '{}'); } catch {}
    const info = eq.porRca.get(`${r.filial}|${rcaN(r.rca)}`);
    const sinais = (x.sinais || []).map((s) => {
      const cr = s.criterios || {};
      const badges = [];
      if (cr.normal) badges.push('Abaixo do normal (20d)');
      if (cr.colegas) badges.push('Pior 25% da filial');
      if (cr.repeticao) badges.push('Repete 2+ em 5d');
      return { nome: s.nome || 'Indicador', detalhe: s.detalhe || '', peso: s.peso || 1, criterios: badges };
    });
    return {
      filial: r.filial, gerencia: (info && info.gerencia) || r.filial, rca: rcaN(r.rca),
      nome: (info && info.nome) || r.nome || `RCA ${r.rca}`,
      supervisor: (info && info.supervisor) || semVago(r.sup || '') || 'Sem supervisor',
      nota: Number(r.nota) || 0,
      em_risco: (Number(r.nota) || 0) >= 4,
      destino: r.destino || x.destino || 'monitorando',
      sinais,
      incentivo: x.incentivo || '',
      clientes_prioritarios: (x.salvar || []).slice(0, 3).map((c) => ({ cliente: c.cliente, nome: c.nome || `#${c.cliente}`, ciclo: c.ciclo_dias, dias: c.dias_sem_compra, ticket: c.ticket_medio })),
      em: r.em,
    };
  });

  // Separação transparente de envios (ENVIADO real vs SOMBRA vs BLOQUEADO/ERRO vs SO_REGISTRO)
  const resumoEnv = { enviados: 0, sombra: 0, bloqueados: 0, so_registro: 0, controle: 0 };
  const envHoje = { enviados: 0, sombra: 0, bloqueados: 0, so_registro: 0 };
  for (const e of envRows) {
    const st = String(e.status || '').toUpperCase();
    const isH = e.data === hoje;
    if (st === 'ENVIADO') { resumoEnv.enviados++; if (isH) envHoje.enviados++; }
    else if (st === 'SOMBRA') { resumoEnv.sombra++; if (isH) envHoje.sombra++; }
    else if (st === 'SO_REGISTRO') { resumoEnv.so_registro++; if (isH) envHoje.so_registro++; }
    else if (st === 'CONTROLE') { resumoEnv.controle++; }
    else { resumoEnv.bloqueados++; if (isH) envHoje.bloqueados++; }
  }

  return {
    hoje, dia_cerebro: diaCer, gerado_em: new Date().toISOString(), travas,
    resumo: {
      monitorados: vendedores.length,
      em_risco: vendedores.filter((v) => v.em_risco).length,
      planos_abertos: planosRows.filter((p) => p.status === 'aberto').length,
      planos_vencidos: planosRows.filter((p) => p.status === 'vencido').length,
      envios_7d: resumoEnv,
      envios_hoje: envHoje,
      focos_7d: focosRows.filter((f) => f.cumpriu != null).length,   // 22/12/2026: % so sobre o que ja foi conferido
      focos_cumpridos: focosRows.filter((f) => f.cumpriu === 1).length,
      focos_aguardando: focosRows.filter((f) => f.cumpriu == null).length,
      proativo_ligado: String(travas.jogo_vendedor || '') === 'on',
    },
    vendedores,
    planos: planosRows,
    envios: envRows.slice(0, 120),
    focos: focosRows,
  };
}

// =========================================================================
// VIEW 5: CHAMPIONS (regras, aceleradores 2x->5x, Placar Secreto, lances & ranking)
// =========================================================================
const ACEL_SEM_FINAL = { '2026-12-14': 2, '2026-12-15': 2, '2026-12-16': 3, '2026-12-17': 4, '2026-12-18': 5 };
const PTS_NIVEL = { gol: 3, supergol: 5, golaco: 5, hattrick: 5, campeao: 10, amarelo: -1, impedimento: -1, penalti: -2, golcontra: -3, vermelho: -5 };
function pontosLance(l) {
  const ch = String(l.chave || '').toLowerCase();
  let base = PTS_NIVEL[String(l.nivel || '').toLowerCase()] ?? 0;
  if (/gol_campeao/.test(ch)) base = 10;
  else if (/gol_hattrick|gol_mp_tripla/.test(ch)) base = 5;
  else if (/gol_/.test(ch) && base === 0) base = 3;
  const mult = base > 0 ? (ACEL_SEM_FINAL[String(l.dia || '').slice(0, 10)] || 1) : 1;
  return { base, mult, total: base * mult };
}

async function viewChampions(db, hoje, mes) {
  // 18/12/2026: Champions encerrada -> a Central nao mostra mais dado nenhum; so o botao com senha (functions/_lib/champions_encerrada.js)
  if (await (await import('../_lib/champions_encerrada.js')).championsEncerrada(db)) return { encerrada: true };
  const [eq, lances, travas] = await Promise.all([
    mapaEquipe(db),
    qAll(db, "SELECT dia, hora_sp, UPPER(filial) filial, rca, vendedor, nivel, chave, cliente, obs FROM tv_lances WHERE dia >= ? AND dia <= ? AND nivel <> 'marker' ORDER BY dia DESC, hora_sp DESC LIMIT 12000", `${mes}-01`, `${mes}-31`),
    lerTravas(db),
  ]);

  const vistos = new Set();
  const porVend = new Map();
  const porSup = new Map();
  const porGer = new Map();
  const recentes = [];

  for (const l of lances) {
    if (l.nivel === 'semanainvicta') continue;
    const chNorm = String(l.chave || '').replace(/^[A-Z]{3}\|/, '');
    const idUnico = `${l.dia}|${l.filial}|${chNorm}`;
    if (vistos.has(idUnico)) continue;
    vistos.add(idUnico);

    const k = `${l.filial}|${rcaN(l.rca)}`;
    const info = eq.porRca.get(k);
    if (info && info.oculto) continue;
    const ger = (info && info.gerencia) || l.filial;
    const sup = (info && info.supervisor) || 'Sem supervisor';
    const nome = (info && info.nome) || l.vendedor || `RCA ${l.rca}`;
    const p = pontosLance(l);

    const pv = porVend.get(k) || { filial: l.filial, gerencia: ger, supervisor: sup, rca: rcaN(l.rca), nome, gols: 0, faltas: 0, pts_base: 0, pts_total: 0, lances: 0 };
    pv.lances++; if (p.base > 0) pv.gols++; else if (p.base < 0) pv.faltas++;
    pv.pts_base += p.base; pv.pts_total += p.total;
    porVend.set(k, pv);

    const ks = `${ger}|${sup}`;
    const ps = porSup.get(ks) || { gerencia: ger, filial: l.filial, supervisor: sup, gols: 0, faltas: 0, pts_total: 0, vends: new Set() };
    if (p.base > 0) ps.gols++; else if (p.base < 0) ps.faltas++;
    ps.pts_total += p.total; ps.vends.add(k);
    porSup.set(ks, ps);

    const pg = porGer.get(ger) || { gerencia: ger, filial: l.filial, gols: 0, faltas: 0, pts_total: 0, vends: new Set() };
    if (p.base > 0) pg.gols++; else if (p.base < 0) pg.faltas++;
    pg.pts_total += p.total; pg.vends.add(k);
    porGer.set(ger, pg);

    if (recentes.length < 150) {
      recentes.push({ dia: l.dia, hora: String(l.hora_sp || '').slice(0, 5), filial: l.filial, gerencia: ger, supervisor: sup, rca: rcaN(l.rca), vendedor: nome, nivel: l.nivel, chave: chNorm, cliente: l.cliente || '', obs: String(l.obs || '').slice(0, 160), pts: p.total, mult: p.mult });
    }
  }

  return {
    hoje, mes, gerado_em: new Date().toISOString(),
    placar_secreto: R.placarOcultoAtivo(travas.champions_oculta, hoje),
    placar_secreto_desde: travas.champions_oculta || null,
    aceleradores: [
      { dia: '2026-12-14', label: 'Seg 14/12', mult: '2x', ativo: hoje === '2026-12-14' },
      { dia: '2026-12-15', label: 'Ter 15/12', mult: '2x', ativo: hoje === '2026-12-15' },
      { dia: '2026-12-16', label: 'Qua 16/12', mult: '3x', ativo: hoje === '2026-12-16' },
      { dia: '2026-12-17', label: 'Qui 17/12', mult: '4x', ativo: hoje === '2026-12-17' },
      { dia: '2026-12-18', label: 'Sex 18/12 (Final)', mult: '5x', ativo: hoje === '2026-12-18' },
    ],
    regras: [
      { lance: 'Gol (Check-in + Pedido / +MIX / Marca Própria / Quinzenas / Meta 1º Tempo)', pts: '+3 pts (× acelerador)' },
      { lance: 'Golaço / Hat-Trick / Tripla Marca Própria', pts: '+5 pts (× acelerador)' },
      { lance: 'Campeão da Rodada (100% Meta GEROT)', pts: '+10 pts (1x no mês, × acelerador)' },
      { lance: 'Cartão Amarelo / Impedimento (visita 00:00)', pts: '-1 pt' },
      { lance: 'Pênalti (Estoque / Fechado sem compra antiga)', pts: '-2 pts' },
      { lance: 'Gol Contra (Devolução comercial) / Cartão Vermelho (Cliente não pediu)', pts: '-3 / -5 pts' },
    ],
    gerencias: [...porGer.values()].map((x) => ({ gerencia: x.gerencia, filial: x.filial, vends: x.vends.size, gols: x.gols, faltas: x.faltas, pts_total: x.pts_total, media_vend: x.vends.size ? Math.round(x.pts_total / x.vends.size * 10) / 10 : 0 })).sort((a, b) => b.media_vend - a.media_vend),
    supervisores: [...porSup.values()].map((x) => ({ gerencia: x.gerencia, filial: x.filial, supervisor: x.supervisor, vends: x.vends.size, gols: x.gols, faltas: x.faltas, pts_total: x.pts_total, media_vend: x.vends.size ? Math.round(x.pts_total / x.vends.size * 10) / 10 : 0 })).sort((a, b) => b.media_vend - a.media_vend),
    vendedores: [...porVend.values()].sort((a, b) => b.pts_total - a.pts_total),
    lances_recentes: recentes,
  };
}

// =========================================================================
// VIEW 6: USO DO JOTA × GEROT + CLARITY + FIGURINHAS + COMANDOS
// =========================================================================
const FIGURINHAS = [
  '01_oi_eu_sou_o_jota.webp', '02_conta_comigo.webp', '03_bom_dia_time.webp', '04_bola_rolando.webp',
  '05_bora_positivar.webp', '06_golaco.webp', '07_meta_batida.webp', '08_fechou_o_dia.webp',
  '09_valeu_time.webp', '10_dna_triunfante.webp', '11_to_de_olho.webp', '12_bora_destravar.webp',
  '13_zerado_nao.webp', '14_confere_no_ceven.webp', '15_olha_o_mais_mix.webp', '16_ja_te_respondo.webp',
  '17_buscando_numeros.webp', '18_proximo_cliente.webp', '19_sugestao_do_jota.webp', '20_sem_dado_agora.webp',
  '21_acelera_triunfante.webp', '22_cartao_vermelho.webp', '23_cartao_amarelo.webp', '24_chutando_pro_gol.webp',
  '25_bora_pra_cima.webp', '26_bora_vender.webp',
];
const COMANDOS_JOTA = [
  { grupo: 'Diretoria / Gerência', cmd: 'bom dia', desc: 'Briefing de abertura do dia por gerência e oportunidades' },
  { grupo: 'Diretoria / Gerência', cmd: 'hoje', desc: 'Digitado ao vivo, pedidos, visitas e zerados (14 gerências)' },
  { grupo: 'Diretoria / Gerência', cmd: 'zerados TPH', desc: 'Vendedores com rota e sem pedido na filial escolhida' },
  { grupo: 'Diretoria / Gerência', cmd: 'industrias', desc: 'Painel de metas e positivação por indústria (drill-down)' },
  { grupo: 'Supervisor', cmd: 'vespertina', desc: '2 piores desempenhos do dia na equipe + justificativas' },
  { grupo: 'Supervisor', cmd: 'onde esta <vendedor>', desc: 'Check-ins com horário, visitas e o que falta na rota' },
  { grupo: 'Vendedor', cmd: 'oferecer <código>', desc: 'Lista +MIX personalizada para o cliente antes de entrar' },
  { grupo: 'Vendedor', cmd: 'curva negativa', desc: 'Clientes da carteira sem compra no mês por prioridade' },
  { grupo: 'Champions', cmd: 'liga', desc: 'Placar Secreto + Aceleradores da Semana Final (2x→5x)' },
  { grupo: 'Admin (Vitório)', cmd: 'jota fazer: <pedido>', desc: 'Registra tarefa direto na fila de evolução do JOTA' },
];

async function viewUsoJota(db, env, hoje, mes) {
  const iniMesUtc = `${mes}-01 03:00:00`;
  const [horasRows, allUsers, recentesIn, avm, travas] = await Promise.all([
    qAll(db, `SELECT CAST(strftime('%H', datetime(quando, '-3 hours')) AS INTEGER) h, COUNT(*) n
              FROM bot_msgs WHERE quando >= ? AND direcao = 'in' GROUP BY 1 ORDER BY 1`, iniMesUtc),
    qAll(db, `SELECT m.celular, COALESCE(c.nome, m.nome, m.celular) nome, COALESCE(c.papel,'outro') papel,
                     UPPER(COALESCE(c.filial,'')) filial, c.rca, COUNT(*) msgs,
                     COUNT(DISTINCT date(m.quando, '-3 hours')) dias, MAX(m.quando) ultima
              FROM bot_msgs m LEFT JOIN bot_contatos c ON c.celular = m.celular
              WHERE m.quando >= ? AND m.direcao = 'in'
              GROUP BY m.celular ORDER BY msgs DESC`, iniMesUtc),
    qAll(db, `SELECT m.quando, COALESCE(c.nome, m.nome, m.celular) nome, COALESCE(c.papel,'') papel,
                     UPPER(COALESCE(c.filial,'')) filial, c.rca, m.texto
              FROM bot_msgs m LEFT JOIN bot_contatos c ON c.celular = m.celular
              WHERE m.quando >= ? AND m.direcao = 'in' ORDER BY m.id DESC LIMIT 80`, somaDias(hoje, -7) + ' 03:00:00'),
    qAll(db, 'SELECT UPPER(filial) filial, rca, canal, fat_liq, captacao, meta_fat, pos, meta_pos, eficacia_pct, mix_sku_cli FROM analise_vendedor_mes WHERE mes = ?', mes),
    lerTravas(db),
  ]);

  // Distribuição 0..23h BRT
  const porHora = Array.from({ length: 24 }, (_, h) => ({ hora: h, label: `${String(h).padStart(2, '0')}h`, msgs: 0 }));
  for (const r of horasRows) { const hh = Number(r.h); if (hh >= 0 && hh < 24) porHora[hh].msgs = Number(r.n) || 0; }

  // Correlação: Uso do JOTA (msgs inbound no mês) × Resultado GEROT (reaproveita allUsers sem nova varredura em bot_msgs!)
  const topUsers = allUsers.slice(0, 120);
  const msgsPorVend = new Map();
  for (const u of allUsers) {
    if (u.papel === 'vendedor' && u.filial && u.rca) msgsPorVend.set(`${u.filial}|${rcaN(u.rca)}`, Number(u.msgs) || 0);
  }

  const faixas = [
    { id: '0', label: 'Não usaram o JOTA (0 msgs)', list: [] },
    { id: '1-4', label: 'Uso leve (1 a 4 msgs no mês)', list: [] },
    { id: '5-14', label: 'Uso frequente (5 a 14 msgs)', list: [] },
    { id: '15+', label: 'Uso intenso (15+ msgs)', list: [] },
  ];
  for (const r of avm) {
    const canal = String(r.canal || '').toUpperCase();
    if (canal && !R.ehVarejo(canal)) continue;
    const m = msgsPorVend.get(`${r.filial}|${rcaN(r.rca)}`) || 0;
    const cap = Number(r.captacao) || Number(r.fat_liq) || 0, meta = Number(r.meta_fat) || 0;
    const pos = Number(r.pos) || 0, mpos = Number(r.meta_pos) || 0;
    const item = { pct_cap: meta ? cap / meta * 100 : null, pct_pos: mpos ? pos / mpos * 100 : null, eficacia: asPct(r.eficacia_pct), mix: r.mix_sku_cli != null ? Number(r.mix_sku_cli) : null, cap };
    const idx = m === 0 ? 0 : m <= 4 ? 1 : m <= 14 ? 2 : 3;
    faixas[idx].list.push(item);
  }
  const avg = (L, k) => { const a = L.map((x) => x[k]).filter((v) => v != null && Number.isFinite(v)); return a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length * 10) / 10 : null; };
  const correlacao = faixas.map((f) => ({
    faixa: f.label, vendedores: f.list.length,
    pct_cap: avg(f.list, 'pct_cap'), pct_pos: avg(f.list, 'pct_pos'),
    eficacia: avg(f.list, 'eficacia'), mix: avg(f.list, 'mix'),
    cap_medio: f.list.length ? Math.round(f.list.reduce((s, x) => s + x.cap, 0) / f.list.length) : 0,
  }));

  // Clarity status + tentativa opcional da Clarity Data Export API (se CLARITY_API_TOKEN estiver configurado)
  let clarityDados = null;
  if (env.CLARITY_API_TOKEN) {
    try {
      const ck = 'cache_clarity_export_1d';
      clarityDados = await lerCache(db, ck, 60 * 60 * 1000);
      if (!clarityDados) {
        const cr = await fetch('https://www.clarity.ms/export-data/api/v1/project-live-insights?numOfDays=3&dimension1=URL', {
          headers: { Authorization: `Bearer ${env.CLARITY_API_TOKEN}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(5000),
        });
        if (cr.ok) {
          clarityDados = { dados: await cr.json(), atualizado_em: new Date().toISOString() };
          await gravarCache(db, ck, clarityDados);
        }
      }
    } catch {}
  }

  return {
    hoje, mes, gerado_em: new Date().toISOString(), travas,
    por_hora: porHora,
    top_usuarios: topUsers,
    perguntas_recentes: recentesIn,
    correlacao_gerot: correlacao,
    clarity: {
      projeto_id: 'ztkchw31gm',
      ativo_no_site: true,
      telas_monitoradas: 15,
      api_conectada: !!clarityDados,
      dados_api: clarityDados ? clarityDados.dados : null,
      links: {
        painel: 'https://clarity.microsoft.com/projects/view/ztkchw31gm/dashboard',
        mapas_calor: 'https://clarity.microsoft.com/projects/view/ztkchw31gm/heatmaps',
        gravacoes: 'https://clarity.microsoft.com/projects/view/ztkchw31gm/impressions',
      },
    },
    figurinhas: FIGURINHAS.map((f) => ({ arquivo: f, url: `/jota/figurinhas/${f}`, nome: f.replace(/^\d+_/, '').replace(/\.webp$/, '').replace(/_/g, ' ') })),
    comandos: COMANDOS_JOTA,
  };
}

// =========================================================================
// VIEW 0: HOME MULTI-ESCOPO (7 CARDS EXECUTIVOS — VER E AGIR)
// Mesma estrutura de cards para Diretoria / Filial / Gerência / Supervisor / Vendedor.
// Sempre ordena filhos do PIOR score/desempenho no topo para ir direto à causa raiz.
// =========================================================================
const minDesdeIso = (iso) => {
  if (!iso) return null;
  const t = Date.parse(/T/.test(iso) ? iso : String(iso).replace(' ', 'T') + 'Z');
  return Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 60000)) : null;
};

async function viewHome(db, env, hoje, mes, escopo) {
  // 02/01/2027 (Vitorio: 'Gerot do mes passado?'): mes fechado = faturado final (a captacao zera na virada); dia sem rota regular nao cobra zerado, visita nem check-in
  const mesFechado = mes < hoje.slice(0, 7), semRota = semRotaRegular(hoje) || diaSemLance(hoje);
  // 22/12/2026: mudanca de cargo/filial agendada em Equipe & Acessos vale sozinha no dia (1x por hora, ao abrir a Central)
  try { const u = await qOne(db, "SELECT valor FROM config_flags WHERE chave = 'pessoas_agenda_em'"); if (!u || !(Date.now() - Date.parse(u.valor) < 3600e3)) { await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('pessoas_agenda_em', ?)").bind(new Date().toISOString()).run(); const PS = await import('./pessoas.js'); await PS.aplicaAgendados(env); } } catch (e) { /* segue */ }
  const d7 = somaDias(hoje, -6), iniMesUtc = `${mes}-01 03:00:00`, d7Utc = `${d7} 03:00:00`;
  const [
    eq, cvd, avm, gerFil, justHoje, padRows, pedRec, bloqRows,
    cerHoje, env7, planosRows, focosRows, lancesMes,
    botMsgsMes, contatos, uso7, horasMes, mixJota, mixAdm,
    cadMes, fontes, travas, tvsRows, custosHoje, freioRow, pendAcessos,
  ] = await Promise.all([
    mapaEquipe(db),
    qAll(db, 'SELECT UPPER(filial) filial, rca, nome, total_pedido, ped_total, ped_rota, ped_fora, roteiros, visitas_rota, lido_em FROM cv_venda_dia WHERE dia = ?', hoje),
    qAll(db, `SELECT UPPER(a.filial) filial, a.rca, a.vendedor, a.canal, a.fat_liq, a.captacao, a.meta_fat, a.pos, a.meta_pos, a.pct_rec, a.rec_meta, a.rec_positivados, a.mix_sku_cli, a.eficiencia_pct, a.eficacia_pct,
      json_extract(g.dados, '$."Positivação + Carteira"') pos_cart
      FROM analise_vendedor_mes a LEFT JOIN gerot_vendedor_mes g ON g.mes = a.mes AND g.filial = a.filial AND g.rca = a.rca WHERE a.mes = ?`, mes),   // 17/12/2026: pos + carteira e recorrencia da pasta (Vitorio: 'temos que pegar a carteira junto')
    qAll(db, 'SELECT UPPER(filial) filial, dados, em FROM gerot_filial_mes WHERE mes = ?', mes),
    qAll(db, "SELECT UPPER(filial) filial, rca, cliente, COALESCE(NULLIF(fantasia,''), razao) nome_cli, motivo, dias_sem_comprar FROM cv_justificativa WHERE dia = ?", hoje),
    qAll(db, "SELECT UPPER(filial) filial, rca, cliente, MAX(dia) dia, MAX(COALESCE(NULLIF(fantasia,''), razao)) nome_cli FROM cv_justificativa WHERE dia >= ? AND dia <= ? AND UPPER(motivo) LIKE '%PEDIDO A DIGITAR%' GROUP BY 1, 2, 3", somaDias(hoje, -7), somaDias(hoje, -2)),
    qAll(db, 'SELECT UPPER(filial) filial, cliente, MAX(dia) ult FROM cv_pedido WHERE dia >= ? AND COALESCE(excluido,0)=0 GROUP BY 1, 2', somaDias(hoje, -7)),
    qAll(db, "SELECT UPPER(filial) filial, rca, pedido, cliente, situacao, motivo, valor FROM gerot_carteira WHERE situacao LIKE 'Bloqueado%'"),
    qAll(db, 'SELECT filial, rca, nota, destino FROM cerebro_dia WHERE dia = ?', hoje),
    qAll(db, 'SELECT data, UPPER(COALESCE(filial,"")) filial, rca, status FROM monitoria_envios WHERE data >= ?', d7),
    qAll(db, 'SELECT filial, rca, status, prazo FROM estudo_planos'),
    qAll(db, "SELECT UPPER(filial) filial, rca, cumpriu FROM jogo_focos f WHERE dia >= ? AND cumpriu IS NOT NULL AND f.celular NOT LIKE '55000%' AND f.celular NOT IN ('554187525605', '5566996389884')", d7),
    qAll(db, "SELECT dia, UPPER(filial) filial, rca, nivel, chave FROM tv_lances WHERE dia >= ? AND dia <= ? AND nivel <> 'marker' LIMIT 12000", `${mes}-01`, `${mes}-31`),
    qAll(db, `SELECT CASE WHEN date(quando, '-3 hours') = ? THEN 'dia' ELSE 'mes' END p, direcao, COUNT(*) n, COUNT(DISTINCT celular) pessoas FROM bot_msgs WHERE quando >= ? GROUP BY 1, 2`, hoje, iniMesUtc),
    qAll(db, "SELECT COALESCE(papel,'') papel, UPPER(COALESCE(filial,'')) filial, rca, COALESCE(situacao,'') situacao, ativo FROM bot_contatos"),
    qAll(db, `SELECT COALESCE(c.papel,'') papel, UPPER(COALESCE(c.filial,'')) filial, c.rca, COUNT(DISTINCT m.celular) n FROM bot_msgs m JOIN bot_contatos c ON c.celular = m.celular WHERE m.direcao = 'in' AND m.quando >= ? GROUP BY 1, 2, 3`, d7Utc),
    qAll(db, `SELECT CAST(strftime('%H', datetime(quando, '-3 hours')) AS INTEGER) h, COUNT(*) n FROM bot_msgs WHERE quando >= ? AND direcao = 'in' GROUP BY 1`, iniMesUtc),
    qAll(db, `SELECT UPPER(c.filial) filial, c.rca FROM bot_msgs m JOIN bot_contatos c ON c.celular = m.celular WHERE m.quando >= ? AND m.direcao = 'out' AND c.papel = 'vendedor' AND (m.texto LIKE '%+MIX%' OR m.texto LIKE '%🧺%' OR m.texto LIKE '%🛒%') AND m.texto NOT LIKE '%*MENU DO JOTA*%' GROUP BY 1, 2`, iniMesUtc),
    qAll(db, 'SELECT UPPER(filial) filial, rca FROM ceven_admin_acessos_mix_dia WHERE dia >= ? AND dia <= ? AND qtd_mix > 0 GROUP BY 1, 2', `${mes}-01`, `${mes}-31`),
    qAll(db, 'SELECT UPPER(filial) filial, rca, SUM(cadastrados) n FROM gerot_cadastro_clientes WHERE mes = ? GROUP BY 1, 2', mes),
    lerFontes(db, hoje),
    lerTravas(db),
    qAll(db, 'SELECT filial, tela, versao, visto_em, tipo FROM tv_ping WHERE visto_em > ?', new Date(Date.now() - 24 * 3600e3).toISOString()),
    qOne(db, "SELECT SUM(total_chamadas) ch, SUM(total_linhas_lidas) li FROM d1_telemetria_rotas WHERE data_ref = date('now')"),
    qOne(db, "SELECT valor FROM config_custo WHERE chave = 'freio'"),
    qOne(db, "SELECT COUNT(*) n FROM central_usuarios WHERE status = 'pendente'"),
  ]);

  // Check-ins hoje por filial|rca|cliente para detectar justificativa sem check-in hoje
  const ckHojeRows = await qAll(db, 'SELECT UPPER(filial) filial, rca, cliente FROM cv_checkin WHERE dia = ?', hoje);
  const ckCliSet = new Set(ckHojeRows.map((x) => `${x.filial}|${rcaN(x.rca)}|${x.cliente}`));
  const ckVendSet = new Set(ckHojeRows.map((x) => `${x.filial}|${rcaN(x.rca)}`));

  // Fallback de cerebro_dia se ainda não rodou hoje
  let diaCer = hoje, cerRows = cerHoje;
  if (!cerRows.length) {
    const ult = await qOne(db, 'SELECT MAX(dia) d FROM cerebro_dia');
    if (ult && ult.d) { diaCer = ult.d; cerRows = await qAll(db, 'SELECT filial, rca, nota, destino FROM cerebro_dia WHERE dia = ?', diaCer); }
  }

  // Função de filtro multi-escopo (Diretoria / Filial / Gerência / Supervisor / Vendedor)
  const niv = escopo.nivel || 'diretoria';
  const noEscopo = (fil, ger, sup, rca) => {
    if (niv === 'diretoria') return true;
    if (niv === 'filial') return fil === escopo.filial;
    if (niv === 'gerencia') return ger === escopo.gerencia;
    if (niv === 'supervisor') return (!escopo.gerencia || ger === escopo.gerencia) && (!escopo.filial || fil === escopo.filial) && norm(sup) === norm(escopo.supervisor);
    if (niv === 'vendedor') return fil === escopo.filial && rcaN(rca) === rcaN(escopo.rca);
    return true;
  };
  const infoDe = (fil, rca, fallbackNome = '', fallbackCanal = '') => {
    const r = rcaN(rca), k = `${fil}|${r}`, e = eq.porRca.get(k);
    const supRaw = (e && e.supervisor) || 'Sem supervisor';
    const sup = ehNaoSup(fil, supRaw) ? 'Direto ao gerente' : supRaw;
    const ger = (e && e.gerencia) || (FILIAIS_DUPLAS.has(fil) ? `${fil} · Outros` : fil);
    const canal = (e && e.canal) || String(fallbackCanal || '').toUpperCase();
    const isAS = R.ehAS(canal);
    const isVJ = canal ? R.ehVarejo(canal) : true;
    return {
      filial: fil, rca: r, nome: (e && e.nome) || fallbackNome || `RCA ${r}`,
      gerencia: ger, supervisor: sup, canal: canal || 'VJ', isAS, isVJ,
      oculto: !!(e && e.oculto), ehSup: eq.ehSupCodigo(fil, r, (e && e.nome) || fallbackNome),
    };
  };

  // Mapeia Pedido a digitar 2d+ não convertido
  const pedMap = new Map(pedRec.map((r) => [`${r.filial}|${r.cliente}`, r.ult]));
  const padLista = [];
  const padPorVend = new Map();
  for (const p of padRows) {
    const ult = pedMap.get(`${p.filial}|${p.cliente}`);
    if (ult && ult >= p.dia) continue;
    const inf = infoDe(p.filial, p.rca);
    if (!noEscopo(inf.filial, inf.gerencia, inf.supervisor, inf.rca)) continue;
    padLista.push({ filial: inf.filial, gerencia: inf.gerencia, supervisor: inf.supervisor, rca: inf.rca, vendedor: inf.nome, cliente: p.cliente, nome_cli: p.nome_cli || `#${p.cliente}`, dia: p.dia });
    const kv = `${inf.filial}|${inf.rca}`;
    padPorVend.set(kv, (padPorVend.get(kv) || 0) + 1);
  }

  // Justificativas hoje no escopo
  const justLista = [];
  const justPorVend = new Map();
  for (const j of justHoje) {
    const inf = infoDe(j.filial, j.rca);
    if (!noEscopo(inf.filial, inf.gerencia, inf.supervisor, inf.rca)) continue;
    const semCk = !ckCliSet.has(`${inf.filial}|${inf.rca}|${j.cliente}`);
    justLista.push({ filial: inf.filial, gerencia: inf.gerencia, supervisor: inf.supervisor, rca: inf.rca, vendedor: inf.nome, cliente: j.cliente, nome_cli: j.nome_cli || `#${j.cliente}`, motivo: j.motivo || '—', sem_checkin: semCk });
    const kv = `${inf.filial}|${inf.rca}`;
    const cur = justPorVend.get(kv) || { n: 0, semCk: 0 };
    cur.n++; if (semCk) cur.semCk++;
    justPorVend.set(kv, cur);
  }

  // Pedidos bloqueados na carteira no escopo
  const bloqLista = [];
  const bloqPorVend = new Map();
  for (const b of bloqRows) {
    const inf = infoDe(b.filial, b.rca);
    if (!noEscopo(inf.filial, inf.gerencia, inf.supervisor, inf.rca)) continue;
    const val = Number(b.valor) || 0;
    bloqLista.push({ filial: inf.filial, gerencia: inf.gerencia, supervisor: inf.supervisor, rca: inf.rca, vendedor: inf.nome, pedido: b.pedido, cliente: b.cliente, situacao: b.situacao, motivo: b.motivo || b.situacao, valor: Math.round(val) });
    const kv = `${inf.filial}|${inf.rca}`;
    const cur = bloqPorVend.get(kv) || { n: 0, val: 0 };
    cur.n++; cur.val += val;
    bloqPorVend.set(kv, cur);
  }

  // Cadastros no mês no escopo
  const cadPorVend = new Map();
  let cadTot = 0;
  for (const c of cadMes) {
    const inf = infoDe(c.filial, c.rca);
    if (!noEscopo(inf.filial, inf.gerencia, inf.supervisor, inf.rca)) continue;
    const n = Number(c.n) || 0;
    cadTot += n;
    cadPorVend.set(`${inf.filial}|${inf.rca}`, (cadPorVend.get(`${inf.filial}|${inf.rca}`) || 0) + n);
  }

  // Consolida universo de vendedores no escopo (Clube hoje + GEROT mês)
  const avmMap = new Map(avm.map((r) => [`${r.filial}|${rcaN(r.rca)}`, r]));
  const cvdMap = new Map(cvd.map((r) => [`${r.filial}|${rcaN(r.rca)}`, r]));
  const allKeys = new Set([...avmMap.keys(), ...cvdMap.keys()]);

  const proximoNivel = niv === 'diretoria' ? 'gerencia' : (niv === 'filial' || niv === 'gerencia') ? 'supervisor' : niv === 'supervisor' ? 'vendedor' : null;
  const childKey = (inf) => proximoNivel === 'gerencia' ? inf.gerencia : proximoNivel === 'supervisor' ? `${inf.gerencia}|${inf.supervisor}` : proximoNivel === 'vendedor' ? `${inf.filial}|${inf.rca}` : null;
  const childMeta = (inf) => proximoNivel === 'gerencia'
    ? { nivel: 'gerencia', label: inf.gerencia, filial: inf.filial, gerencia: inf.gerencia }
    : proximoNivel === 'supervisor'
    ? { nivel: 'supervisor', label: inf.supervisor, sub: inf.gerencia, filial: inf.filial, gerencia: inf.gerencia, supervisor: inf.supervisor }
    : { nivel: 'vendedor', label: `${inf.rca} · ${inf.nome}`, sub: `${inf.canal} · ${inf.supervisor}`, filial: inf.filial, gerencia: inf.gerencia, supervisor: inf.supervisor, rca: inf.rca };

  const newBucket = (meta = {}) => ({
    ...meta, vends: 0, dig: 0, ped: 0,
    vj_vends: 0, vj_dig: 0, vj_ped: 0, vj_ped_rota: 0, vj_vis: 0, vj_rot: 0, vj_zerados: 0, vj_zero_ck: 0,
    as_vends: 0, as_dig: 0, as_ped: 0, as_ativos: 0, as_zerados: 0, as_zero_ck: 0,
    just: 0, just_sem_ck: 0, pad: 0, bloq_n: 0, bloq_val: 0,
    fat: 0, cap: 0, meta: 0, pos: 0, meta_pos: 0, pos_cart: 0, rec_meta: 0, rec_pos: 0, rec_sum: 0, rec_n: 0, mix_sum: 0, mix_n: 0, cad: 0,
  });

  const tot = newBucket({ label: escopo.label || 'Brasil' });
  const filhosMap = new Map();
  const zeradosVJ = [], zeradosAS = [], zeroCkVJ = [], zeroCkAS = [];

  for (const k of allKeys) {
    const [fil, r] = k.split('|');
    const a = avmMap.get(k) || {}, c = cvdMap.get(k) || {};
    const inf = infoDe(fil, r, a.vendedor || c.nome, a.canal);
    // 17/12/2026 (TPH Fabio 671 x GEROT 719): supervisor/gerente vendendo e vendedor oculto contam nos numeros do GEROT (numero e numero); so ficam fora da operacao do dia
    const soGerot = inf.oculto || inf.ehSup;
    if (!noEscopo(inf.filial, inf.gerencia, inf.supervisor, inf.rca)) continue;
    if (soGerot) {
      const ckS = childKey(inf), Ts = [tot];
      if (ckS) { if (!filhosMap.has(ckS)) filhosMap.set(ckS, newBucket(childMeta(inf))); Ts.push(filhosMap.get(ckS)); }
      for (const B of Ts) { const f0 = Number(a.fat_liq) || 0; B.fat += f0; B.cap += mesFechado ? f0 : Number(a.captacao) || f0; B.meta += Number(a.meta_fat) || 0; B.pos += Number(a.pos) || 0; B.meta_pos += Number(a.meta_pos) || 0; B.pos_cart += Number(a.pos_cart) || 0; B.rec_meta += Number(a.rec_meta) || 0; B.rec_pos += Number(a.rec_positivados) || 0; }
      continue;
    }

    const dig = Number(c.total_pedido) || 0, ped = Number(c.ped_total) || 0, pedR = Number(c.ped_rota) || 0;
    const vis = semRota ? 0 : Number(c.visitas_rota) || 0, rot = semRota ? 0 : Number(c.roteiros) || 0;
    const temCk = vis > 0 || ckVendSet.has(k);
    const fat = Number(a.fat_liq) || 0, cap = mesFechado ? fat : Number(a.captacao) || fat, meta = Number(a.meta_fat) || 0;
    const pos = Number(a.pos) || 0, mpos = Number(a.meta_pos) || 0;
    const jv = justPorVend.get(k) || { n: 0, semCk: 0 }, pv = padPorVend.get(k) || 0, bv = bloqPorVend.get(k) || { n: 0, val: 0 };
    const cv = cadPorVend.get(k) || 0;

    const zeradoVJ = inf.isVJ && rot > 0 && dig <= 0 && ped <= 0;
    const zeroCkV = inf.isVJ && rot > 0 && !temCk;
    const zeradoAS = !semRota && inf.isAS && dig <= 0 && ped <= 0 && (meta > 0 || rot > 0);
    const zeroCkA = inf.isAS && rot > 0 && !temCk;

    const rowV = { filial: inf.filial, gerencia: inf.gerencia, supervisor: inf.supervisor, rca: inf.rca, nome: inf.nome, canal: inf.canal, roteiros: rot, visitas: vis, dig: Math.round(dig), ped };
    if (zeradoVJ) zeradosVJ.push(rowV);
    if (zeradoAS) zeradosAS.push(rowV);
    if (zeroCkV) zeroCkVJ.push(rowV);
    if (zeroCkA) zeroCkAS.push(rowV);

    const targets = [tot];
    const ck = childKey(inf);
    if (ck) {
      if (!filhosMap.has(ck)) filhosMap.set(ck, newBucket(childMeta(inf)));
      targets.push(filhosMap.get(ck));
    }
    for (const B of targets) {
      B.vends++; B.dig += dig; B.ped += ped;
      if (inf.isAS) {
        B.as_vends++; B.as_dig += dig; B.as_ped += ped;
        if (dig > 0 || ped > 0) B.as_ativos++;
        if (zeradoAS) B.as_zerados++;
        if (zeroCkA) B.as_zero_ck++;
      } else {
        B.vj_vends++; B.vj_dig += dig; B.vj_ped += ped; B.vj_ped_rota += pedR; B.vj_vis += vis; B.vj_rot += rot;
        if (zeradoVJ) B.vj_zerados++;
        if (zeroCkV) B.vj_zero_ck++;
      }
      B.just += jv.n; B.just_sem_ck += jv.semCk; B.pad += pv; B.bloq_n += bv.n; B.bloq_val += bv.val;
      B.fat += fat; B.cap += cap; B.meta += meta; B.pos += pos; B.meta_pos += mpos; B.cad += cv; B.pos_cart += Number(a.pos_cart) || 0; B.rec_meta += Number(a.rec_meta) || 0; B.rec_pos += Number(a.rec_positivados) || 0;
      const recP = asPct(a.pct_rec); if (recP != null) { B.rec_sum += recP; B.rec_n++; }
      if (a.mix_sku_cli != null) { B.mix_sum += Number(a.mix_sku_cli); B.mix_n++; }
    }
  }

  const finalizaBucket = (B) => {
    const vjExec = B.vj_rot ? Math.round(B.vj_vis / B.vj_rot * 1000) / 10 : null;
    const vjConv = B.vj_vis ? Math.round((B.vj_ped_rota || B.vj_ped) / B.vj_vis * 1000) / 10 : null;
    const asAtiv = B.as_vends ? Math.round(B.as_ativos / B.as_vends * 1000) / 10 : null;
    const pctZero = B.vj_vends ? (B.vj_zerados / B.vj_vends * 100) : 0;
    const pctSCk = B.vj_vends ? (B.vj_zero_ck / B.vj_vends * 100) : 0;
    // Score do dia 0-100 (pior no topo)
    let sc = 0, w = 0;
    if (vjExec != null) { sc += Math.min(100, vjExec) * 0.35; w += 0.35; }
    if (vjConv != null) { sc += Math.min(100, (vjConv / 50) * 100) * 0.30; w += 0.30; }
    if (B.vj_vends > 0) { sc += Math.max(0, 100 - pctZero * 1.5) * 0.20 + Math.max(0, 100 - pctSCk * 1.5) * 0.15; w += 0.35; }
    else if (asAtiv != null) { sc += asAtiv; w = 1; }
    const scoreDia = semRota ? null : w ? Math.round(sc / w) : 50;
    const pctCap = B.meta ? Math.round(B.cap / B.meta * 1000) / 10 : null;
    const pctFat = B.meta ? Math.round(B.fat / B.meta * 1000) / 10 : null;
    const pctPos = B.meta_pos ? Math.round(B.pos / B.meta_pos * 1000) / 10 : null;
    return {
      ...B,
      dig: Math.round(B.dig), vj_dig: Math.round(B.vj_dig), as_dig: Math.round(B.as_dig),
      ticket: B.ped ? Math.round(B.dig / B.ped) : 0,
      vj_exec_pct: vjExec, vj_conv_pct: vjConv, as_ativ_pct: asAtiv,
      bloq_val: Math.round(B.bloq_val),
      fat: Math.round(B.fat), cap: Math.round(B.cap), cart: Math.max(0, Math.round(B.cap - B.fat)), meta: Math.round(B.meta),
      pct_fat: pctFat, pct_cap: pctCap, pct_pos: pctPos,
      rec_pct: B.rec_meta ? Math.round(B.rec_pos / B.rec_meta * 1000) / 10 : (B.rec_n ? Math.round(B.rec_sum / B.rec_n * 10) / 10 : null),   // 17/12/2026: % da meta da pasta (positivados / meta 80%), como o GEROT
      pct_pos_cart: B.meta_pos ? Math.round(B.pos_cart / B.meta_pos * 1000) / 10 : null,
      mix_medio: B.mix_n ? Math.round(B.mix_sum / B.mix_n * 10) / 10 : null,
      score_dia: scoreDia,
      cor_dia: scoreDia == null ? 'info' : scoreDia >= 72 ? 'ok' : scoreDia >= 48 ? 'warn' : 'bad',
    };
  };

  const T = finalizaBucket(tot);
  const filhos = [...filhosMap.values()].map(finalizaBucket);
  const filhosDiaPiores = [...filhos].sort((a, b) => (a.score_dia ?? 0) - (b.score_dia ?? 0) || b.vj_zerados - a.vj_zerados);
  const filhosFatPiores = [...filhos].sort((a, b) => (a.pct_cap ?? 999) - (b.pct_cap ?? 999));
  const filhosPosPiores = [...filhos].sort((a, b) => (a.pct_pos ?? 999) - (b.pct_pos ?? 999));

  // CARD 2 & 3: quando Diretoria (Brasil) ou Filial inteira, usa os totais oficiais de gerot_filial_mes (inclui tendência e dia exatos)
  const du = diasUteis();
  let gPosCart = T.pos_cart || null, gFat = T.fat, gCart = T.cart, gCap = T.cap, gMeta = T.meta, gTend = null, gFatDia = null, gCapDia = null, gPos = T.pos, gMetaPos = T.meta_pos, gPosDia = null;
  let gerotEm = fontes.gerot;
  if (niv === 'diretoria' || niv === 'filial') {
    let fS = 0, cS = 0, cpS = 0, mS = 0, tS = 0, fdS = 0, cdS = 0, pS = 0, mpS = 0, pdS = 0, pcS = 0, hit = 0;
    for (const r of gerFil) {
      if (niv === 'filial' && r.filial !== escopo.filial) continue;
      let d = {}; try { d = JSON.parse(r.dados || '{}'); } catch {}
      hit++;
      fS += Number(d['Faturado líquido (R$)']) || 0;
      cS += Number(d['Carteira pendente (R$)']) || 0;
      cpS += Number(d['Captação (R$)']) || 0;
      mS += Number(d['Meta (R$)']) || 0;
      tS += Number(d['Tendência estatística (R$)']) || 0;
      fdS += Number(d['Faturado Dia (R$)']) || 0;
      cdS += Number(d['Captação Dia (R$)']) || 0;
      pS += Number(d['Positivação (filial + CNPJ)']) || 0;
      mpS += Number(d['Meta de positivação']) || 0;
      pdS += Number(d['Positivação do dia']) || 0;
      pcS += Number(d['Positivação + Carteira']) || 0;   // 17/12/2026: card principal com carteira (GEROT 'Positivação + carteira')
      if (r.em && (!gerotEm || r.em > gerotEm)) gerotEm = r.em;
    }
    if (hit) { gFat = Math.round(fS); gCart = Math.round(cS); gCap = Math.round(cpS); gMeta = Math.round(mS); gTend = Math.round(tS); gFatDia = Math.round(fdS); gCapDia = Math.round(cdS); gPos = Math.round(pS); gMetaPos = Math.round(mpS); gPosCart = Math.round(pcS); gPosDia = Math.round(pdS); }
  }
  if (mesFechado) { gCap = gFat; gCart = 0; gTend = null; gFatDia = null; gCapDia = null; gPosDia = null; gPosCart = null; }
  if (!gTend) gTend = null;   // sem dia util faturado o GEROT ainda nao tem tendencia
  const necDia = !mesFechado && gMeta && du.restantes > 0 ? Math.round(Math.max(0, gMeta - gCap) / du.restantes) : 0;

  // CARD 4: CHAMPIONS (escopado + respeitando Placar Secreto para supervisor/vendedor)
  const placarSecreto = R.placarOcultoAtivo(travas.champions_oculta, hoje);
  const ocultarPlacar = placarSecreto && (niv === 'supervisor' || niv === 'vendedor');
  let chGols = 0, chFaltas = 0, chPts = 0;
  const chVistos = new Set(), chFilhos = new Map();
  for (const l of lancesMes) {
    if (l.nivel === 'semanainvicta') continue;
    const chN = String(l.chave || '').replace(/^[A-Z]{3}\|/, '');
    const id = `${l.dia}|${l.filial}|${chN}`;
    if (chVistos.has(id)) continue;
    chVistos.add(id);
    const inf = infoDe(l.filial, l.rca);
    if (inf.oculto || !noEscopo(inf.filial, inf.gerencia, inf.supervisor, inf.rca)) continue;
    const p = pontosLance(l);
    if (p.base > 0) chGols++; else if (p.base < 0) chFaltas++;
    chPts += p.total;
    const ck = childKey(inf);
    if (ck) {
      const cur = chFilhos.get(ck) || { label: childMeta(inf).label, gols: 0, faltas: 0, pts: 0, vends: new Set() };
      if (p.base > 0) cur.gols++; else if (p.base < 0) cur.faltas++;
      cur.pts += p.total; cur.vends.add(`${inf.filial}|${inf.rca}`);
      chFilhos.set(ck, cur);
    }
  }
  const chRank = [...chFilhos.values()].map((x) => ({ label: x.label, gols: x.gols, faltas: x.faltas, pts: x.pts, media: x.vends.size ? Math.round(x.pts / x.vends.size * 10) / 10 : 0 })).sort((a, b) => b.media - a.media);

  // CARD 5: JOTA (Adoção & Uso)
  const mBot = { diaIn: 0, diaOut: 0, diaPessoas: 0, mesIn: 0, mesOut: 0 };
  for (const r of botMsgsMes) {
    if (r.direcao === 'in') { mBot.mesIn += Number(r.n) || 0; if (r.p === 'dia') { mBot.diaIn += Number(r.n) || 0; mBot.diaPessoas = Number(r.pessoas) || 0; } }
    if (r.direcao === 'out') { mBot.mesOut += Number(r.n) || 0; if (r.p === 'dia') mBot.diaOut += Number(r.n) || 0; }
  }
  const ativosPapel = { gerente: 0, supervisor: 0, vendedor: 0 }, usou7Papel = { gerente: 0, supervisor: 0, vendedor: 0 };
  for (const c of contatos) {
    if (!(c.situacao === 'ativo' || (c.situacao === '' && c.ativo === 1))) continue;
    if (!(c.papel in ativosPapel)) continue;
    if (niv !== 'diretoria' && escopo.filial && c.filial !== escopo.filial) continue;
    ativosPapel[c.papel]++;
  }
  for (const u of uso7) {
    if (!(u.papel in usou7Papel)) continue;
    if (niv !== 'diretoria' && escopo.filial && u.filial !== escopo.filial) continue;
    usou7Papel[u.papel] += Number(u.n) || 0;
  }
  const picoH = horasMes.sort((a, b) => (Number(b.n) || 0) - (Number(a.n) || 0))[0];
  let waEstado = null;
  try { const r = await R.evolutionGet(R.evoCfg(env), '/instance/connectionState', null, 4000); waEstado = r && r.ok && r.resposta && r.resposta.instance ? r.resposta.instance.state : null; } catch {}

  // CARD 6: MONITOR.IA & Cérebro (escopado + zero fake news)
  let monTot = 0, monRisco = 0;
  for (const c of cerRows) {
    const inf = infoDe(String(c.filial || '').toUpperCase(), c.rca);
    if (!noEscopo(inf.filial, inf.gerencia, inf.supervisor, inf.rca)) continue;
    monTot++; if (Number(c.nota) >= 4) monRisco++;
  }
  let envH = 0, sombH = 0, bloqH = 0, env7N = 0, somb7N = 0;
  for (const e of env7) {
    if (niv !== 'diretoria' && escopo.filial && e.filial && e.filial !== escopo.filial) continue;
    const st = String(e.status || '').toUpperCase();
    if (st === 'ENVIADO') { env7N++; if (e.data === hoje) envH++; }
    else if (st === 'SOMBRA') { somb7N++; if (e.data === hoje) sombH++; }
    else if (e.data === hoje && /BLOQ|ERRO/.test(st)) bloqH++;
  }
  let plAb = 0, plVe = 0, plFe = 0;
  for (const p of planosRows) {
    const inf = infoDe(String(p.filial || '').toUpperCase(), p.rca);
    if (!noEscopo(inf.filial, inf.gerencia, inf.supervisor, inf.rca)) continue;
    const st = p.status === 'aberto' && p.prazo && p.prazo < hoje ? 'vencido' : p.status;
    if (st === 'vencido') plVe++; else if (st === 'aberto') plAb++; else if (st === 'fechado') plFe++;
  }
  let focTot = 0, focOk = 0;
  for (const f of focosRows) {
    const inf = infoDe(f.filial, f.rca);
    if (!noEscopo(inf.filial, inf.gerencia, inf.supervisor, inf.rca)) continue;
    focTot++; if (f.cumpriu === 1) focOk++;
  }

  // CARD 7: Fontes, TVs & Custos
  const minG = minDesdeIso(gerotEm), minC = minDesdeIso(fontes.clube), minCv = minDesdeIso(fontes.ceven);
  const tvsNaoCel = tvsRows.filter((t) => t.tipo !== 'celular');
  const tvsOn = tvsNaoCel.filter((t) => minDesdeIso(t.visto_em) <= 15).length;
  let freio = { ligado: false, projecao: null }; try { if (freioRow && freioRow.valor) freio = JSON.parse(freioRow.valor); } catch {}

  // Alertas acionáveis para o botão 🔔 Alertas do topo
  const alertas = [];
  if (gMeta && gTend != null && (gTend / gMeta * 100) < 90) alertas.push({ nivel: 'bad', titulo: `Tendência GEROT em ${(gTend / gMeta * 100).toFixed(1).replace('.', ',')}% da meta`, detalhe: `Faltam ${Math.round(Math.max(0, gMeta - gCap) / 1e6 * 100) / 100} mi em ${du.restantes} dia(s) útil(is)`, acao: { mod: 'home', card: 'fat' } });
  if (T.vj_zerados > 0) alertas.push({ nivel: 'bad', titulo: `${T.vj_zerados} vendedor(es) Varejo zerados com rota`, detalhe: `Mais ${T.as_zerados} AS sem pedido hoje`, acao: { mod: 'home', explode: 'zerados_vj' } });
  if (T.vj_zero_ck > 0) alertas.push({ nivel: 'warn', titulo: `${T.vj_zero_ck} vendedor(es) Varejo sem check-in hoje`, detalhe: `Rota ativa sem check-in registrado no Clube`, acao: { mod: 'home', explode: 'zero_ck_vj' } });
  if (T.pad > 0) alertas.push({ nivel: 'warn', titulo: `${T.pad} "Pedido a digitar" sem pedido há 2d+`, detalhe: `Justificativas que ainda não viraram pedido`, acao: { mod: 'home', explode: 'pad' } });
  if (plVe > 0) alertas.push({ nivel: 'bad', titulo: `${plVe} plano(s) de ação vencido(s)`, detalhe: `Acompanhar execução com o vendedor/gerente`, acao: { mod: 'cerebro', sub: 'planos' } });
  if (minC != null && minC > 60) alertas.push({ nivel: 'warn', titulo: `Clube da Venda há ${minC} min sem atualizar`, detalhe: `Limite operacional: 45 min`, acao: { mod: 'sistema', sub: 'saude' } });

  return {
    hoje, mes, gerado_em: new Date().toISOString(),
    mes_fechado: mesFechado, sem_rota: semRota, ritmo_pct: mesFechado ? 100 : du.total ? Math.round(du.decorridos / du.total * 1000) / 10 : null,
    escopo: { ...escopo, nivel: niv, proximo_nivel: proximoNivel },
    fontes,
    alertas,
    acessos_pendentes: Number(pendAcessos && pendAcessos.n) || 0,
    card1_venda_hoje: {
      ...T,
      filhos: filhosDiaPiores,
      explosoes: {
        zerados_vj: zeradosVJ.sort((a, b) => b.roteiros - a.roteiros).slice(0, 60),
        zerados_as: zeradosAS.slice(0, 40),
        zero_ck_vj: zeroCkVJ.sort((a, b) => b.roteiros - a.roteiros).slice(0, 60),
        zero_ck_as: zeroCkAS.slice(0, 40),
        justificativas: justLista.sort((a, b) => (b.sem_checkin - a.sem_checkin)).slice(0, 80),
        pad_abertos: padLista.slice(0, 80),
        bloqueados: bloqLista.sort((a, b) => b.valor - a.valor).slice(0, 60),
      },
    },
    card2_gerot_fat: {
      faturado: gFat, carteira: gCart, captacao: gCap, meta: gMeta, tendencia: gTend,
      pct_fat: gMeta ? Math.round(gFat / gMeta * 1000) / 10 : null,
      pct_cap: gMeta ? Math.round(gCap / gMeta * 1000) / 10 : null,
      pct_tend: gMeta && gTend != null ? Math.round(gTend / gMeta * 1000) / 10 : null,
      fat_dia: gFatDia, cap_dia: gCapDia,
      dias_uteis_restantes: mesFechado ? 0 : du.restantes, necessidade_dia: necDia, atualizado_em: gerotEm,
      piores: filhosFatPiores.slice(0, 3).map((x) => ({ label: x.label, pct_cap: x.pct_cap })),
      filhos: filhosFatPiores,
    },
    card3_gerot_pos: {
      pos: gPos, meta_pos: gMetaPos,
      pct_pos: gMetaPos ? Math.round(gPos / gMetaPos * 1000) / 10 : null,
      pos_cart: gPosCart, pct_pos_cart: gMetaPos && gPosCart ? Math.round(gPosCart / gMetaPos * 1000) / 10 : null, rec_pos: T.rec_pos, rec_meta: T.rec_meta,
      pos_dia: gPosDia, rec_pct: T.rec_pct, mix_medio: T.mix_medio, cadastros_mes: cadTot,
      piores: filhosPosPiores.slice(0, 3).map((x) => ({ label: x.label, pct_pos: x.pct_pos })),
      filhos: filhosPosPiores,
    },
    card4_champions: (await (await import('../_lib/champions_encerrada.js')).championsEncerrada(db)) ? { encerrada: true } : {
      placar_secreto: placarSecreto, ocultar_para_perfil: ocultarPlacar,
      acelerador_hoje: ACEL_SEM_FINAL[hoje] ? `${ACEL_SEM_FINAL[hoje]}x hoje` : '1x',
      gols: chGols, faltas: chFaltas, pts_total: ocultarPlacar ? null : chPts,
      lideres: ocultarPlacar ? [] : chRank.slice(0, 3),
      piores: ocultarPlacar ? [] : [...chRank].reverse().slice(0, 3),
    },
    card5_jota: {
      ...mBot,
      adocao_7d: ['gerente', 'supervisor', 'vendedor'].map((p) => ({ papel: p, usaram: usou7Papel[p], ativos: ativosPapel[p], pct: ativosPapel[p] ? Math.round(usou7Papel[p] / ativosPapel[p] * 1000) / 10 : null })),
      pico_hora: picoH ? `${String(picoH.h).padStart(2, '0')}h (${picoH.n} msgs)` : '—',
      mix_jota_vends: mixJota.length, mix_admin_vends: mixAdm.length,
      wa_estado: waEstado,
    },
    card6_monitoria: {
      dia_cerebro: diaCer, monitorados: monTot, em_risco: monRisco,
      enviados_hoje: envH, sombra_hoje: sombH, bloqueados_hoje: bloqH, enviados_7d: env7N, sombra_7d: somb7N,
      planos: { abertos: plAb, vencidos: plVe, fechados: plFe, total: plAb + plVe + plFe },
      focos: { total_7d: focTot, cumpridos_7d: focOk, taxa_pct: focTot ? Math.round(focOk / focTot * 1000) / 10 : null },
    },
    card7_sistema: {
      fontes: {
        gerot: { em: gerotEm, min: minG, ok: minG != null && minG <= 180 },
        clube: { em: fontes.clube, min: minC, ok: minC != null && minC <= 45 },
        ceven: { em: fontes.ceven, min: minCv, ok: minCv != null && minCv <= 45 },
      },
      tvs: { online: tvsOn, total: tvsNaoCel.length },
      custos: { leituras_hoje: Number(custosHoje && custosHoje.li) || 0, chamadas_hoje: Number(custosHoje && custosHoje.ch) || 0, freio_ligado: !!freio.ligado, projecao: freio.projecao },
      travas,
      clarity: { ativo: true, projeto: 'ztkchw31gm', telas: 15 },
    },
  };
}

export async function onRequestGet({ request, env }) {
  const negado = await exigeSenhaEquipe(request, env, H);
  if (negado) return negado;

  const db = env.DB;
  const u = new URL(request.url);
  const view = String(u.searchParams.get('view') || 'home').toLowerCase();
  const hoje = R.hojeSP();
  const mesParam = String(u.searchParams.get('mes') || '').trim();
  const mes = /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : hoje.slice(0, 7);
  const ind = u.searchParams.get('industria') || null;
  const fresh = u.searchParams.get('fresh') === '1';

  const escopo = {
    nivel: String(u.searchParams.get('nivel') || 'diretoria').toLowerCase(),
    filial: String(u.searchParams.get('filial') || '').toUpperCase().trim() || null,
    gerencia: String(u.searchParams.get('gerencia') || '').trim() || null,
    supervisor: String(u.searchParams.get('supervisor') || '').trim() || null,
    rca: String(u.searchParams.get('rca') || '').trim() || null,
    label: String(u.searchParams.get('label') || '').trim() || null,
  };
  const scopeSig = escopo.nivel === 'diretoria' ? 'BR' : norm(`${escopo.nivel}_${escopo.filial || ''}_${escopo.gerencia || ''}_${escopo.supervisor || ''}_${escopo.rca || ''}`).replace(/\s+/g, '_').slice(0, 40);

  const cacheKey = `cache_v3_${view}_${mes}_${scopeSig}${ind ? '_' + norm(ind).slice(0, 24) : ''}`;
  const ttl = view === 'cerebro' ? 2 * 60 * 1000 : TTL_MS;
  if (!fresh) {
    const cached = await lerCache(db, cacheKey, ttl);
    if (cached) return J({ ...cached, from_cache: true });
  }

  let data;
  if (view === 'home') data = await viewHome(db, env, hoje, mes, escopo);
  else if (view === 'warroom') data = await viewWarroom(db, hoje, mes);
  else if (view === 'varejo') data = await viewVarejo(db, mes);
  else if (view === 'industrias') data = await viewIndustrias(db, mes, ind);
  else if (view === 'cerebro') data = await viewCerebro(db, hoje);
  else if (view === 'champions') data = await viewChampions(db, hoje, mes);
  else if (view === 'uso_jota') data = await viewUsoJota(db, env, hoje, mes);
  else return J({ erro: 'view inválida' }, 400);

  await gravarCache(db, cacheKey, data);
  return J(data);
}

// POST /api/central-v2?acao=flag  -> permite à Diretoria alterar flags operacionais (wa_trava_total, jogo_vendedor, cerebro_envio, wa_teto)
const FLAGS_PERMITIDAS = new Set(['wa_trava_total', 'jogo_vendedor', 'cerebro_envio', 'wa_teto', 'champions_oculta']);
export async function onRequestPost({ request, env }) {
  const negado = await exigeSenhaEquipe(request, env, H);
  if (negado) return negado;
  const u = new URL(request.url), acao = u.searchParams.get('acao');
  const b = await request.json().catch(() => ({}));
  if (acao === 'flag') {
    const chave = String(b.chave || '').trim(), valor = String(b.valor == null ? '' : b.valor).trim();
    if (!FLAGS_PERMITIDAS.has(chave)) return J({ erro: 'flag não permitida' }, 400);
    await env.DB.prepare('INSERT OR REPLACE INTO config_flags (chave, valor) VALUES (?, ?)').bind(chave, valor).run();
    return J({ ok: true, chave, valor, travas: await lerTravas(env.DB) });
  }
  return J({ erro: 'ação inválida' }, 400);
}
