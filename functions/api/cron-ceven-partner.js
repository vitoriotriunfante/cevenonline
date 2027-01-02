// =========================================================================
// FICHA DO ARQUIVO: functions/api/cron-ceven-partner.js
// O QUE É: Coletor incremental 100% HTTP puro dos 9 blocos da API oficial
//   de Parceiro Externo do CEVEN + gravador das séries temporais horárias
//   (`hist_intraday_snapshot`, `hist_fechamento_dia`, `hist_fechamento_mes`).
//   GET  /api/cron-ceven-partner?tier=hot|warm|cold|snapshot|fechamento|all
//        [&bloco=equipe|rota|visitas|pedidos|resumo_mes|devolucoes|supervisores|historico_compras|prospects_cadastros]
//        [&filial=TODAS|SIGLA][&dia=AAAA-MM-DD]
//   POST /api/cron-ceven-partner -> ingestao em lote do backfill 12m (hist_agg / hist_90d)
// =========================================================================
import R from '../../public/regras.js';
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { chaveEvoValida } from '../_lib/chave_evo.js';
import { buscarBlocoPartner } from '../_lib/ceven_partner.js';
import { sincronizaPedidoStatus } from '../_lib/pedido_status_fontes.js';
import { statusFontes } from '../_lib/fontes_dia.js';
import { kpisMes } from '../_lib/fatos/index.js';
import { digitadoPorFilial } from '../_lib/fatos/dia.js';

const CORS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const resp = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });
const FILIAIS = ['TBL', 'TPH', 'TCV', 'ABC', 'TCA', 'MCD', 'TCG', 'API', 'TBE', 'TPA', 'TSJ'];
const normSig = (f) => String(f || '').toUpperCase().trim().slice(0, 3);
const normCnpj = (c) => String(c || '').replace(/\D/g, '');
const s200 = (v, n = 200) => (v == null ? null : String(v).slice(0, n));

async function autorizado(request, env) {
  const u = new URL(request.url);
  const k = request.headers.get('x-chave') || u.searchParams.get('chave') || '';
  if (env.MONITORIA_CRON_KEY && k === env.MONITORIA_CRON_KEY) return true;
  if (await chaveAdminOk(env, request)) return true;
  if (await chaveEvoValida(request, env)) return true;
  return false;
}

// hash curto e estavel de um texto (so para saber se mudou)
function djb2(t) { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

async function execLotes(db, stmts, tam = 60) {
  for (let i = 0; i < stmts.length; i += tam) {
    await db.batch(stmts.slice(i, i + tam));
  }
}

async function lerCursor(db, bloco, filial = 'TODAS') {
  try {
    return await db.prepare('SELECT ultimo_sync_em, cursor_desde, status FROM ceven_api_cursor WHERE bloco = ? AND filial = ?').bind(bloco, filial).first();
  } catch {
    return null;
  }
}

async function gravarCursor(db, bloco, filial, { geradoEm, desde, status, linhas, duracaoMs, erro = null }) {
  const agora = new Date().toISOString();
  await db.prepare(
    `INSERT INTO ceven_api_cursor (bloco, filial, ultimo_sync_em, cursor_desde, status, linhas, duracao_ms, erro)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (bloco, filial) DO UPDATE SET
       ultimo_sync_em = excluded.ultimo_sync_em,
       cursor_desde = COALESCE(excluded.cursor_desde, ceven_api_cursor.cursor_desde),
       status = excluded.status,
       linhas = excluded.linhas,
       duracao_ms = excluded.duracao_ms,
       erro = excluded.erro`
  ).bind(bloco, filial, status === 'ok' ? (geradoEm || agora) : agora, desde || geradoEm || null, status, Number(linhas) || 0, Number(duracaoMs) || 0, erro ? String(erro).slice(0, 240) : null).run();
}

function extrairArray(dados, ...chaves) {
  if (Array.isArray(dados)) return dados;
  if (dados && typeof dados === 'object') {
    for (const k of chaves) if (Array.isArray(dados[k])) return dados[k];
  }
  return [];
}

async function syncEquipe(env, filial) {
  const res = await buscarBlocoPartner(env, 'equipe', { filial });
  const arr = extrairArray(res.dados, 'equipe', 'vendedores', 'itens');
  const agora = res.gerado_em;
  const stmts = [];
  for (const x of arr) {
    const f = normSig(x.filial || filial);
    const vid = x.vendedor && x.vendedor.id != null ? String(x.vendedor.id) : (x.vendedor_id != null ? String(x.vendedor_id) : '');
    if (!f || !vid) continue;
    const vnome = (x.vendedor && x.vendedor.nome) || x.vendedor_nome || null;
    const sid = x.supervisor && x.supervisor.id != null ? String(x.supervisor.id) : (x.supervisor_id != null ? String(x.supervisor_id) : null);
    const snome = (x.supervisor && x.supervisor.nome) || x.supervisor_nome || null;
    const ativo = x.ativo === false || x.ativo === 0 ? 0 : 1;
    const mf = x.meta_faturamento_mes == null ? null : Number(x.meta_faturamento_mes);
    const mp = x.meta_positivacao_mes == null ? null : Number(x.meta_positivacao_mes);
    const h = [vnome, sid, snome, x.gerente, x.canal, ativo, mf, mp].join('|');
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_equipe (filial, vendedor_id, vendedor_nome, supervisor_id, supervisor_nome, gerente, canal, ativo, meta_faturamento_mes, meta_positivacao_mes, hash, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (filial, vendedor_id) DO UPDATE SET
           vendedor_nome = excluded.vendedor_nome, supervisor_id = excluded.supervisor_id, supervisor_nome = excluded.supervisor_nome,
           gerente = excluded.gerente, canal = excluded.canal, ativo = excluded.ativo,
           meta_faturamento_mes = excluded.meta_faturamento_mes, meta_positivacao_mes = excluded.meta_positivacao_mes,
           hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
         WHERE ceven_api_equipe.hash IS NOT excluded.hash`
      ).bind(f, vid, s200(vnome, 120), sid, s200(snome, 120), s200(x.gerente, 80), s200(x.canal, 30), ativo, mf, mp, h, agora)
    );
  }
  await execLotes(env.DB, stmts);
  await gravarCursor(env.DB, 'equipe', filial, { geradoEm: agora, status: 'ok', linhas: arr.length, duracaoMs: res.duracao_ms });
  return { bloco: 'equipe', filial, linhas: arr.length, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

async function syncRota(env, filial, dia) {
  const res = await buscarBlocoPartner(env, 'rota', { filial, data: dia });
  const arr = extrairArray(res.dados, 'rota', 'roteiro', 'itens');
  const agora = res.gerado_em;
  const stmts = [];
  for (const x of arr) {
    const f = normSig(x.filial || filial);
    const vid = x.vendedor_id != null ? String(x.vendedor_id) : '';
    const cid = x.codigo_cliente != null ? String(x.codigo_cliente) : '';
    if (!f || !vid || !cid) continue;
    const dLinha = String(x.data_visita || dia).slice(0, 10);
    const tags = Array.isArray(x.tags) ? JSON.stringify(x.tags) : '[]';
    const lat = x.latitude == null ? null : Number(x.latitude);
    const lng = x.longitude == null ? null : Number(x.longitude);
    const pros = x.prospect ? 1 : 0;
    const h = [x.ordem, x.cnpj, x.fantasia, lat, lng, x.data_ultima_compra, pros, tags].join('|');
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_rota (dia, filial, vendedor_id, codigo_cliente, ordem, cnpj, fantasia, latitude, longitude, data_ultima_compra, prospect, tags_json, hash, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (dia, filial, vendedor_id, codigo_cliente) DO UPDATE SET
           ordem = excluded.ordem, cnpj = excluded.cnpj, fantasia = excluded.fantasia,
           latitude = excluded.latitude, longitude = excluded.longitude, data_ultima_compra = excluded.data_ultima_compra,
           prospect = excluded.prospect, tags_json = excluded.tags_json, hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
         WHERE ceven_api_rota.hash IS NOT excluded.hash`
      ).bind(dLinha, f, vid, cid, x.ordem ?? null, normCnpj(x.cnpj) || null, s200(x.fantasia, 140), lat, lng, s200(x.data_ultima_compra, 10), pros, tags, h, agora)
    );
  }
  await execLotes(env.DB, stmts);
  await gravarCursor(env.DB, 'rota', filial, { geradoEm: agora, status: 'ok', linhas: arr.length, duracaoMs: res.duracao_ms });
  return { bloco: 'rota', filial, linhas: arr.length, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

async function syncVisitas(env, filial, dia) {
  const res = await buscarBlocoPartner(env, 'visitas', { filial, data: dia });
  const arr = extrairArray(res.dados, 'visitas', 'itens');
  const agora = res.gerado_em;
  const stmts = [];
  for (const x of arr) {
    const f = normSig(x.filial || filial);
    const vid = x.vendedor_id != null ? String(x.vendedor_id) : '';
    const cid = x.codigo_cliente != null ? String(x.codigo_cliente) : '';
    if (!f || !vid || !cid) continue;
    const dLinha = String(x.data || dia).slice(0, 10);
    const naRota = x.na_rota === false || x.na_rota === 0 ? 0 : 1;
    const st = x.status == null ? null : Number(x.status);
    const dist = x.distancia_metros == null ? null : Number(x.distancia_metros);
    const h = [naRota, st, x.checkin_horario, x.checkout_horario, x.checkin_lat, x.checkin_lng, x.checkout_lat, x.checkout_lng, dist, x.motivo_nao_venda, x.observacao_nao_venda].join('|');
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_visitas (dia, filial, vendedor_id, codigo_cliente, na_rota, status, checkin_horario, checkout_horario, checkin_lat, checkin_lng, checkout_lat, checkout_lng, distancia_metros, motivo_nao_venda, observacao_nao_venda, hash, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (dia, filial, vendedor_id, codigo_cliente) DO UPDATE SET
           na_rota = excluded.na_rota, status = excluded.status,
           checkin_horario = COALESCE(excluded.checkin_horario, ceven_api_visitas.checkin_horario),
           checkout_horario = COALESCE(excluded.checkout_horario, ceven_api_visitas.checkout_horario),
           checkin_lat = COALESCE(excluded.checkin_lat, ceven_api_visitas.checkin_lat),
           checkin_lng = COALESCE(excluded.checkin_lng, ceven_api_visitas.checkin_lng),
           checkout_lat = COALESCE(excluded.checkout_lat, ceven_api_visitas.checkout_lat),
           checkout_lng = COALESCE(excluded.checkout_lng, ceven_api_visitas.checkout_lng),
           distancia_metros = COALESCE(excluded.distancia_metros, ceven_api_visitas.distancia_metros),
           motivo_nao_venda = excluded.motivo_nao_venda, observacao_nao_venda = excluded.observacao_nao_venda,
           hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
         WHERE ceven_api_visitas.hash IS NOT excluded.hash`
      ).bind(dLinha, f, vid, cid, naRota, st, s200(x.checkin_horario, 32), s200(x.checkout_horario, 32), x.checkin_lat ?? null, x.checkin_lng ?? null, x.checkout_lat ?? null, x.checkout_lng ?? null, dist, s200(x.motivo_nao_venda, 120), s200(x.observacao_nao_venda, 240), h, agora)
    );
  }
  await execLotes(env.DB, stmts);
  await gravarCursor(env.DB, 'visitas', filial, { geradoEm: agora, status: 'ok', linhas: arr.length, duracaoMs: res.duracao_ms });
  return { bloco: 'visitas', filial, linhas: arr.length, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

// cursor_desde vem em UTC (ISO); o dia do sistema e de Sao Paulo (UTC-3)
function diaSPdeIso(iso) { const t = Date.parse(String(iso)); return Number.isFinite(t) ? new Date(t - 3 * 3600e3).toISOString().slice(0, 10) : String(iso).slice(0, 10); }

async function syncPedidos(env, filial, dia, usarDesde = true) {
  const cur = usarDesde ? await lerCursor(env.DB, 'pedidos', filial) : null;
  // Usa ?desde apenas se o ultimo sync foi no mesmo dia (hojeSP) — garante snapshot fresco no 1o ciclo do dia
  const mesmoDia = cur && cur.cursor_desde && diaSPdeIso(cur.cursor_desde) === dia; // 17/12/2026: cursor e UTC; comparar em SP (antes as 21h puxava o espelho de 90 dias e regravava ~137 mil itens)
  const desde = mesmoDia ? cur.cursor_desde : null;

  const res = await buscarBlocoPartner(env, 'pedidos', { filial, desde });
  const arr = extrairArray(res.dados, 'pedidos', 'itens');
  const agora = res.gerado_em;
  const stmts = [];
  let itensCount = 0, iguais = 0;
  // 28/11/2026 (custo D1 = linhas gravadas): sem ?desde a Partner devolve o espelho inteiro (~3 mil pedidos / ~24 mil itens).
  //   Pedido com o MESMO hash ja gravado nao regrava nada (nem os itens). Antes: ~24 mil gravacoes a cada 5 min.
  const hashAntigo = new Map();
  try {
    const dias = arr.map((p) => String(p.data || dia).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    if (dias.length) {
      const { results } = await env.DB.prepare('SELECT filial, numero, hash FROM ceven_api_pedidos WHERE dia >= ?').bind(dias[0]).all();
      for (const x of results || []) hashAntigo.set(String(x.filial).toUpperCase() + '|' + x.numero, x.hash);
    }
  } catch { /* sem base: grava tudo */ }

  for (const p of arr) {
    const f = normSig(p.filial || filial);
    const num = String(p.numero || '').trim();
    if (!f || !num) continue;
    const dLinha = String(p.data || dia).slice(0, 10);
    const itens = Array.isArray(p.itens) ? p.itens : [];
    // 02/01/2027 custo D1: a Partner devolve os itens em ordem variavel; sem ordenar, o hash mudava a cada leitura e todo pedido era regravado (704 mil linhas/dia)
    const hItens = itens.map((it) => [it.codigo_produto, it.qt_pedida, it.qt_faturada, it.qt_cortada, it.valor].join(':')).sort().join(',');
    const hPrevio = [p.vendedor_id, p.codigo_cliente, p.valor_digitado, p.valor_faturado, p.status, p.motivo_bloqueio, itens.length].join('|') + '#' + hItens.length + ':' + djb2(hItens);
    if (hashAntigo.get(f + '|' + num) === hPrevio) { iguais++; continue; }
    // 17/12/2026 (custo: 3 mi de linhas/dia): mudar so o status/valor do pedido NAO regrava os itens; itens so quando a parte '#itens' do hash mudou.
    const hAnt = hashAntigo.get(f + '|' + num);
    const itensIguais = hAnt != null && String(hAnt).split('#')[1] === hPrevio.split('#')[1];
    const skusSet = new Set();
    let valMp = 0;

    for (const it of itens) {
      const cod = String(it.codigo_produto || '').trim();
      if (!cod) continue;
      skusSet.add(cod);
      const mp = it.marca_propria || cod === '9169' ? 1 : 0;
      const vIt = Number(it.valor) || 0;
      if (mp && vIt > 0) valMp += vIt;
      if (itensIguais) continue;
      itensCount++;
      stmts.push(
        env.DB.prepare(
          `INSERT INTO ceven_api_pedidos_itens (filial, numero, dia, codigo_produto, descricao, fornecedor, marca_propria, qt_pedida, qt_faturada, qt_cortada, valor, motivo_corte, sincronizado_em)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT (filial, numero, codigo_produto) DO UPDATE SET
             descricao = excluded.descricao, fornecedor = excluded.fornecedor, marca_propria = excluded.marca_propria,
             qt_pedida = excluded.qt_pedida, qt_faturada = excluded.qt_faturada, qt_cortada = excluded.qt_cortada,
             valor = excluded.valor, motivo_corte = excluded.motivo_corte, sincronizado_em = excluded.sincronizado_em
           WHERE ceven_api_pedidos_itens.qt_pedida IS NOT excluded.qt_pedida OR ceven_api_pedidos_itens.qt_faturada IS NOT excluded.qt_faturada OR ceven_api_pedidos_itens.qt_cortada IS NOT excluded.qt_cortada
              OR ceven_api_pedidos_itens.valor IS NOT excluded.valor OR ceven_api_pedidos_itens.motivo_corte IS NOT excluded.motivo_corte OR ceven_api_pedidos_itens.descricao IS NOT excluded.descricao
              OR ceven_api_pedidos_itens.fornecedor IS NOT excluded.fornecedor OR ceven_api_pedidos_itens.marca_propria IS NOT excluded.marca_propria`   // 21/12/2026 custo D1: item igual nao regrava (278 mil linhas/dia)
        ).bind(f, num, dLinha, cod, s200(it.descricao, 140), s200(it.fornecedor, 120), mp, it.qt_pedida ?? null, it.qt_faturada ?? null, it.qt_cortada ?? null, vIt, s200(it.motivo_corte, 140), agora)
      );
    }

    const vDig = p.valor_digitado == null ? null : Number(p.valor_digitado);
    const vFat = p.valor_faturado == null ? null : Number(p.valor_faturado);
    const h = hPrevio;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_pedidos (filial, numero, dia, vendedor_id, codigo_cliente, cnpj, data, valor_digitado, valor_faturado, status, motivo_bloqueio, qtd_itens, skus_distintos, valor_mp, hash, sincronizado_em, primeiro_visto_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (filial, numero) DO UPDATE SET
           dia = excluded.dia, vendedor_id = excluded.vendedor_id, codigo_cliente = excluded.codigo_cliente, cnpj = excluded.cnpj,
           data = excluded.data, valor_digitado = excluded.valor_digitado, valor_faturado = excluded.valor_faturado,
           status = excluded.status, motivo_bloqueio = excluded.motivo_bloqueio, qtd_itens = excluded.qtd_itens,
           skus_distintos = excluded.skus_distintos, valor_mp = excluded.valor_mp, hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
         WHERE ceven_api_pedidos.hash IS NOT excluded.hash`
      ).bind(f, num, dLinha, p.vendedor_id != null ? String(p.vendedor_id) : null, p.codigo_cliente != null ? String(p.codigo_cliente) : null, normCnpj(p.cnpj) || null, s200(p.data, 32), vDig, vFat, s200(p.status, 40), s200(p.motivo_bloqueio, 120), itens.length, skusSet.size, Math.round(valMp * 100) / 100, h, agora, new Date().toISOString())
    );
  }

  await execLotes(env.DB, stmts);
  await gravarCursor(env.DB, 'pedidos', filial, { geradoEm: agora, desde: agora, status: 'ok', linhas: arr.length, duracaoMs: res.duracao_ms });
  return { bloco: 'pedidos', filial, pedidos: arr.length, iguais, itens: itensCount, desde_usado: desde, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

async function syncDevolucoes(env, filial, dia) {
  const cur = await lerCursor(env.DB, 'devolucoes', filial);
  const mesmoDia = cur && cur.cursor_desde && diaSPdeIso(cur.cursor_desde) === dia; // 17/12/2026: cursor e UTC; comparar em SP (antes as 21h puxava o espelho de 90 dias e regravava ~137 mil itens)
  const desde = mesmoDia ? cur.cursor_desde : null;

  const res = await buscarBlocoPartner(env, 'devolucoes', { filial, desde });
  const arr = extrairArray(res.dados, 'devolucoes', 'itens');
  const agora = res.gerado_em;
  const stmts = [];
  // 28/11/2026 (custo D1): nota com o mesmo hash ja gravado nao regrava nada (nem os itens)
  const hashAntigo = new Map();
  try {
    const { results } = await env.DB.prepare('SELECT filial, numero_nota, hash FROM ceven_api_devolucoes').all();
    for (const x of results || []) hashAntigo.set(String(x.filial).toUpperCase() + '|' + x.numero_nota, x.hash);
  } catch { /* sem base: grava tudo */ }

  for (const d of arr) {
    const f = normSig(d.filial || filial);
    const nota = String(d.numero_nota || d.nota || '').trim();
    if (!f || !nota) continue;
    const hItensD = (Array.isArray(d.itens) ? d.itens : []).map((it) => [it.codigo_produto, it.quantidade, it.valor, it.motivo, it.nao_pediu ? 1 : 0].join(':')).sort().join(','); // 02/01/2027: ordem dos itens varia na Partner; sem ordenar o hash mudava a cada leitura
    const dLinha = String(d.data || dia).slice(0, 10);
    const itens = Array.isArray(d.itens) ? d.itens : [];
    let totNota = d.valor_total != null ? Number(d.valor_total) : 0;
    let motPrinc = d.motivo || null;
    let naoPediuNota = d.nao_pediu ? 1 : 0;

    if (itens.length && d.valor_total == null) {
      totNota = itens.reduce((s, it) => s + (Number(it.valor) || 0), 0);
    }
    const stmtsAntes = stmts.length;
    for (const it of itens) {
      const cod = String(it.codigo_produto || '0').trim();
      if (!motPrinc && it.motivo) motPrinc = it.motivo;
      if (it.nao_pediu) naoPediuNota = 1;
      stmts.push(
        env.DB.prepare(
          `INSERT INTO ceven_api_devolucoes_itens (filial, numero_nota, dia, codigo_produto, descricao, fornecedor, quantidade, valor, motivo, nao_pediu, sincronizado_em)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT (filial, numero_nota, codigo_produto) DO UPDATE SET
             descricao = excluded.descricao, fornecedor = excluded.fornecedor, quantidade = excluded.quantidade,
             valor = excluded.valor, motivo = excluded.motivo, nao_pediu = excluded.nao_pediu, sincronizado_em = excluded.sincronizado_em
           WHERE ceven_api_devolucoes_itens.quantidade IS NOT excluded.quantidade OR ceven_api_devolucoes_itens.valor IS NOT excluded.valor OR ceven_api_devolucoes_itens.motivo IS NOT excluded.motivo
              OR ceven_api_devolucoes_itens.nao_pediu IS NOT excluded.nao_pediu OR ceven_api_devolucoes_itens.descricao IS NOT excluded.descricao OR ceven_api_devolucoes_itens.fornecedor IS NOT excluded.fornecedor`   // 02/01/2027 custo D1: item igual nao regrava
        ).bind(f, nota, dLinha, cod, s200(it.descricao, 140), s200(it.fornecedor, 120), it.quantidade ?? null, Number(it.valor) || 0, s200(it.motivo, 140), it.nao_pediu ? 1 : 0, agora)
      );
    }

    const h = [d.vendedor_id, d.codigo_cliente, Math.round(totNota * 100) / 100, motPrinc, naoPediuNota, itens.length].join('|') + '#' + djb2(hItensD);
    if (hashAntigo.get(f + '|' + nota) === h) { stmts.length = stmtsAntes; continue; }
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_devolucoes (filial, numero_nota, dia, vendedor_id, codigo_cliente, cnpj, pedido_origem, valor_total, motivo_principal, nao_pediu, qtd_itens, hash, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (filial, numero_nota) DO UPDATE SET
           dia = excluded.dia, vendedor_id = excluded.vendedor_id, codigo_cliente = excluded.codigo_cliente, cnpj = excluded.cnpj,
           pedido_origem = COALESCE(excluded.pedido_origem, ceven_api_devolucoes.pedido_origem),
           valor_total = excluded.valor_total, motivo_principal = excluded.motivo_principal,
           nao_pediu = excluded.nao_pediu, qtd_itens = excluded.qtd_itens, hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
         WHERE ceven_api_devolucoes.hash IS NOT excluded.hash`
      ).bind(f, nota, dLinha, d.vendedor_id != null ? String(d.vendedor_id) : null, d.codigo_cliente != null ? String(d.codigo_cliente) : null, normCnpj(d.cnpj) || null, d.pedido_origem || null, Math.round(totNota * 100) / 100, s200(motPrinc, 140), naoPediuNota, itens.length, h, agora)
    );
  }
  await execLotes(env.DB, stmts);
  await gravarCursor(env.DB, 'devolucoes', filial, { geradoEm: agora, desde: agora, status: 'ok', linhas: arr.length, duracaoMs: res.duracao_ms });
  return { bloco: 'devolucoes', filial, linhas: arr.length, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

async function syncResumoMes(env, filial, mes) {
  const res = await buscarBlocoPartner(env, 'resumo_mes', { filial });
  const arr = extrairArray(res.dados, 'resumo_mes', 'itens');
  const agora = res.gerado_em;
  const stmts = [];
  for (const x of arr) {
    const f = normSig(x.filial || filial);
    const vid = x.vendedor_id != null ? String(x.vendedor_id) : '';
    if (!f || !vid) continue;
    const diaJson = x.dia ? JSON.stringify(x.dia) : null;
    const mesJson = x.mes ? JSON.stringify(x.mes) : null;
    const mix = x.mix_mes == null ? null : Number(x.mix_mes);
    const h = [diaJson, mesJson, mix].join('|');
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_resumo_mes (mes, filial, vendedor_id, dia_json, mes_json, mix_mes, hash, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?)
         ON CONFLICT (mes, filial, vendedor_id) DO UPDATE SET
           dia_json = excluded.dia_json, mes_json = excluded.mes_json, mix_mes = excluded.mix_mes,
           hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
         WHERE ceven_api_resumo_mes.hash IS NOT excluded.hash`
      ).bind(mes, f, vid, diaJson, mesJson, mix, h, agora)
    );
  }
  await execLotes(env.DB, stmts);
  await gravarCursor(env.DB, 'resumo_mes', filial, { geradoEm: agora, status: 'ok', linhas: arr.length, duracaoMs: res.duracao_ms });
  return { bloco: 'resumo_mes', filial, linhas: arr.length, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

async function syncSupervisores(env, filial, dia) {
  const res = await buscarBlocoPartner(env, 'supervisores', { filial, data: dia });
  const agora = res.gerado_em;
  const comp = (res.dados && Array.isArray(res.dados.compromissos)) ? res.dados.compromissos : extrairArray(res.dados, 'compromisso');
  const ret = (res.dados && Array.isArray(res.dados.rets)) ? res.dados.rets : extrairArray(res.dados, 'ret');
  const stmts = [];
  const porSupDia = new Map();

  // 08/12/2026: o compromisso vem POR VENDEDOR (API_PARCEIRO.md bloco 7) e a tabela antiga guarda 1 por supervisor/dia
  // (o ultimo vendedor sobrescrevia os outros). Tabela nova por vendedor, com o resultado que o supervisor registrou.
  if (comp.length) {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS ceven_api_compromisso_vend (dia TEXT NOT NULL, filial TEXT NOT NULL, supervisor_id TEXT NOT NULL, supervisor_nome TEXT, vendedor_id TEXT NOT NULL, vendedor_nome TEXT, positivacao REAL, eficacia REAL, faturamento REAL, hash TEXT, sincronizado_em TEXT, PRIMARY KEY (dia, filial, vendedor_id, supervisor_id))`).run();
  }
  for (const c of comp) {
    const fv = normSig(c.filial || filial);
    const sv = c.supervisor_id != null ? String(c.supervisor_id) : '';
    const vv = String(c.vendedor_codigo ?? c.vendedor_chave ?? c.vendedor_id ?? '').trim();
    if (!fv || !sv || !vv) continue;
    const dv = String(c.data || dia).slice(0, 10);
    const hv = [c.positivacao, c.eficacia, c.faturamento, c.vendedor_nome].join('|');
    stmts.push(env.DB.prepare(
      `INSERT INTO ceven_api_compromisso_vend (dia, filial, supervisor_id, supervisor_nome, vendedor_id, vendedor_nome, positivacao, eficacia, faturamento, hash, sincronizado_em)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT (dia, filial, vendedor_id, supervisor_id) DO UPDATE SET supervisor_nome = excluded.supervisor_nome, vendedor_nome = excluded.vendedor_nome,
         positivacao = excluded.positivacao, eficacia = excluded.eficacia, faturamento = excluded.faturamento, hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
       WHERE ceven_api_compromisso_vend.hash IS NOT excluded.hash`
    ).bind(dv, fv, sv, s200(c.supervisor_nome, 120), vv, s200(c.vendedor_nome, 120), c.positivacao != null ? Number(c.positivacao) : null, c.eficacia != null ? Number(c.eficacia) : null, c.faturamento != null ? Number(c.faturamento) : null, hv, agora));
  }
  for (const c of comp) {
    const f = normSig(c.filial || filial);
    const sid = c.supervisor_id != null ? String(c.supervisor_id) : (c.id != null ? String(c.id) : '');
    if (!f || !sid) continue;
    const dLinha = String(c.data || dia).slice(0, 10);
    const fez = c.fez || c.texto ? 1 : 0;
    const h = [c.supervisor_nome, fez, c.horario, c.texto].join('|');
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_supervisores_compromisso (dia, filial, supervisor_id, supervisor_nome, fez, horario, texto, hash, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?,?)
         ON CONFLICT (dia, filial, supervisor_id) DO UPDATE SET
           supervisor_nome = excluded.supervisor_nome, fez = excluded.fez, horario = excluded.horario, texto = excluded.texto,
           hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
         WHERE ceven_api_supervisores_compromisso.hash IS NOT excluded.hash`
      ).bind(dLinha, f, sid, s200(c.supervisor_nome, 120), fez, s200(c.horario, 32), s200(c.texto, 600), h, agora)
    );
    porSupDia.set(`${f}|${sid}`, { f, sup: c.supervisor_nome || sid, compFez: fez, compHora: c.horario || null, retFez: 0, retTotal: 0 });
  }

  // 08/12/2026: a tabela de RET estava VAZIA desde 26/11 porque a Partner manda o RET sem supervisor_id (so supervisor_nome,
  // ver API_PARCEIRO.md bloco 7) e a linha era descartada. Chave = id quando vier, senao o nome; guarda tambem o vendedor.
  if (ret.length) {
    for (const c of ['vendedor_id TEXT', 'vendedor_nome TEXT']) await env.DB.prepare(`ALTER TABLE ceven_api_supervisores_ret ADD COLUMN ${c}`).run().catch(() => {});
  }
  for (const r of ret) {
    const f = normSig(r.filial || filial);
    const sid = r.supervisor_id != null && r.supervisor_id !== '' ? String(r.supervisor_id) : String(r.supervisor_nome || '').trim().toUpperCase();
    const cid = r.codigo_cliente != null ? String(r.codigo_cliente) : (r.cliente_id != null ? String(r.cliente_id) : '');
    if (!f || !sid || !cid) continue;
    // a Partner devolve TODOS os RETs desde 26/11 qualquer que seja o 'data' pedido: o dia vem do check-in (hora de Brasilia)
    const tCk = Date.parse(r.checkin || '');
    const dLinha = r.data ? String(r.data).slice(0, 10) : (Number.isFinite(tCk) ? new Date(tCk - 3 * 3600e3).toISOString().slice(0, 10) : dia);
    const h = [r.supervisor_nome, r.cliente_nome, r.checkin, r.checkout, r.status, r.obs, r.vendedor_id].join('|');
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_supervisores_ret (dia, filial, supervisor_id, supervisor_nome, codigo_cliente, cliente_nome, checkin, checkout, status, obs, hash, sincronizado_em, vendedor_id, vendedor_nome)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (dia, filial, supervisor_id, codigo_cliente) DO UPDATE SET
           supervisor_nome = excluded.supervisor_nome, cliente_nome = excluded.cliente_nome,
           vendedor_id = excluded.vendedor_id, vendedor_nome = excluded.vendedor_nome,
           checkin = COALESCE(excluded.checkin, ceven_api_supervisores_ret.checkin),
           checkout = COALESCE(excluded.checkout, ceven_api_supervisores_ret.checkout),
           status = excluded.status, obs = excluded.obs, hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
         WHERE ceven_api_supervisores_ret.hash IS NOT excluded.hash`
      ).bind(dLinha, f, sid, s200(r.supervisor_nome, 120), cid, s200(r.cliente_nome, 140), s200(r.checkin, 32), s200(r.checkout, 32), s200(r.status, 40), s200(r.obs, 240), h, agora, r.vendedor_id != null ? String(r.vendedor_id) : null, s200(r.vendedor_nome, 120))
    );
  }

  await execLotes(env.DB, stmts);
  await gravarCursor(env.DB, 'supervisores', filial, { geradoEm: agora, status: 'ok', linhas: comp.length + ret.length, duracaoMs: res.duracao_ms });
  return { bloco: 'supervisores', filial, compromissos: comp.length, rets: ret.length, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

async function syncProspectsCadastros(env, filial) {
  const res = await buscarBlocoPartner(env, 'prospects_cadastros', { filial });
  const agora = res.gerado_em;
  const cart = (res.dados && Array.isArray(res.dados.carteira)) ? res.dados.carteira : extrairArray(res.dados);
  const pros = (res.dados && Array.isArray(res.dados.prospects)) ? res.dados.prospects : [];
  const lkup = (res.dados && Array.isArray(res.dados.solicitacoes_linkup)) ? res.dados.solicitacoes_linkup : [];
  const stmts = [];

  for (const c of cart) {
    const f = normSig(c.filial || filial);
    const cid = c.codigo_cliente != null ? String(c.codigo_cliente) : '';
    if (!f || !cid) continue;
    const h = [c.cnpj, c.fantasia, c.vendedor_id, c.cidade, c.latitude, c.longitude, c.segmento, c.data_ultima_compra].join('|');
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_carteira (filial, codigo_cliente, cnpj, razao_social, fantasia, vendedor_id, cidade, uf, latitude, longitude, segmento, ativo, data_ultima_compra, hash, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (filial, codigo_cliente) DO UPDATE SET
           cnpj = excluded.cnpj, razao_social = excluded.razao_social, fantasia = excluded.fantasia, vendedor_id = excluded.vendedor_id,
           cidade = excluded.cidade, uf = excluded.uf, latitude = COALESCE(excluded.latitude, ceven_api_carteira.latitude),
           longitude = COALESCE(excluded.longitude, ceven_api_carteira.longitude), segmento = COALESCE(excluded.segmento, ceven_api_carteira.segmento),
           ativo = excluded.ativo, data_ultima_compra = excluded.data_ultima_compra, hash = excluded.hash, sincronizado_em = excluded.sincronizado_em
         WHERE ceven_api_carteira.hash IS NOT excluded.hash`
      ).bind(f, cid, normCnpj(c.cnpj) || null, s200(c.razao_social, 140), s200(c.fantasia, 140), c.vendedor_id != null ? String(c.vendedor_id) : null, s200(c.cidade, 80), s200(c.uf, 4), c.latitude ?? null, c.longitude ?? null, s200(c.segmento, 60), c.ativo === false || c.ativo === 0 ? 0 : 1, s200(c.data_ultima_compra, 10), h, agora)
    );
  }
  for (const p of pros) {
    const f = normSig(p.filial || filial);
    const pid = String(p.id || p.prospect_id || p.cnpj || '');
    if (!f || !pid) continue;
    const dj = JSON.stringify(p);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_prospects (filial, prospect_id, cnpj, nome, vendedor_id, status, criado_em, dados_json, hash, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (filial, prospect_id) DO UPDATE SET status = excluded.status, dados_json = excluded.dados_json, hash = excluded.hash, sincronizado_em = excluded.sincronizado_em WHERE ceven_api_prospects.hash IS NOT excluded.hash`
      ).bind(f, pid, normCnpj(p.cnpj) || null, s200(p.nome || p.fantasia, 140), p.vendedor_id != null ? String(p.vendedor_id) : null, s200(p.status, 40), s200(p.createdAt || p.criado_em, 32), dj, dj, agora)
    );
  }
  for (const l of lkup) {
    const f = normSig(l.filial || filial);
    const lid = String(l.id || l.solicitacao_id || '');
    if (!f || !lid) continue;
    const dj = JSON.stringify(l);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_linkup (filial, solicitacao_id, cnpj, vendedor_id, status, criado_em, dados_json, hash, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?,?)
         ON CONFLICT (filial, solicitacao_id) DO UPDATE SET status = excluded.status, dados_json = excluded.dados_json, hash = excluded.hash, sincronizado_em = excluded.sincronizado_em WHERE ceven_api_linkup.hash IS NOT excluded.hash`
      ).bind(f, lid, normCnpj(l.cnpj) || null, l.vendedor_id != null ? String(l.vendedor_id) : null, s200(l.status, 40), s200(l.createdAt || l.criado_em, 32), dj, dj, agora)
    );
  }

  await execLotes(env.DB, stmts);
  await gravarCursor(env.DB, 'prospects_cadastros', filial, { geradoEm: agora, status: 'ok', linhas: cart.length + pros.length + lkup.length, duracaoMs: res.duracao_ms });
  return { bloco: 'prospects_cadastros', filial, carteira: cart.length, prospects: pros.length, linkup: lkup.length, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

async function syncHistoricoIncremental(env, filial, dia) {
  const cur = await lerCursor(env.DB, 'historico_compras', filial);
  const desde = (cur && cur.cursor_desde) || new Date(Date.now() - 48 * 3600e3).toISOString();
  const res = await buscarBlocoPartner(env, 'historico_compras', { filial, desde, timeoutMs: 60000 });
  const arr = extrairArray(res.dados, 'historico_compras', 'itens');
  const agora = res.gerado_em;
  const agg = new Map(), cpMapa = new Map();
  const stmts = [];

  for (const x of arr) {
    const f = normSig(x.filial || filial);
    const dLinha = String(x.data || dia).slice(0, 10);
    const ped = String(x.numero_pedido || '').trim();
    const cod = String(x.codigo_produto || '').trim();
    const cn = normCnpj(x.cnpj);
    const forn = s200(x.fornecedor || 'OUTROS', 120);
    if (!f || !ped || !cod) continue;
    const qtd = Number(x.quantidade) || 0;
    const val = Number(x.valor) || 0;
    marcaCP(cpMapa, f, cn, cod, forn, dLinha);

    stmts.push(
      env.DB.prepare(
        `INSERT OR REPLACE INTO ceven_api_historico_compras (filial, dia, numero_pedido, codigo_produto, vendedor_id, codigo_cliente, cnpj, fornecedor, quantidade, valor, numero_nota, sincronizado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(f, dLinha, ped, cod, x.vendedor_id != null ? String(x.vendedor_id) : null, x.codigo_cliente != null ? String(x.codigo_cliente) : null, cn || null, forn, qtd, val, x.numero_nota || null, agora)
    );

    if (cn) {
      const mes = dLinha.slice(0, 7);
      const ka = `${mes}|${f}|${cn}|${forn}`;
      let a = agg.get(ka);
      if (!a) {
        a = { mes, filial: f, cnpj: cn, fornecedor: forn, vendedor_id: x.vendedor_id != null ? String(x.vendedor_id) : null, codigo_cliente: x.codigo_cliente != null ? String(x.codigo_cliente) : null, peds: new Set(), skus: new Set(), qtd: 0, val: 0, ult: dLinha };
        agg.set(ka, a);
      }
      a.peds.add(ped);
      a.skus.add(cod);
      a.qtd += qtd;
      a.val += val;
      if (dLinha > a.ult) a.ult = dLinha;
    }
  }

  for (const a of agg.values()) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ceven_api_hist_cliente_forn_mes (mes, filial, cnpj, fornecedor, vendedor_id, codigo_cliente, qtd_pedidos, qtd_skus, quantidade, valor, ultima_compra, atualizado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (mes, filial, cnpj, fornecedor) DO UPDATE SET
           qtd_pedidos = ceven_api_hist_cliente_forn_mes.qtd_pedidos + excluded.qtd_pedidos,
           qtd_skus = MAX(ceven_api_hist_cliente_forn_mes.qtd_skus, excluded.qtd_skus),
           quantidade = ceven_api_hist_cliente_forn_mes.quantidade + excluded.quantidade,
           valor = ceven_api_hist_cliente_forn_mes.valor + excluded.valor,
           ultima_compra = MAX(ceven_api_hist_cliente_forn_mes.ultima_compra, excluded.ultima_compra),
           atualizado_em = excluded.atualizado_em`
      ).bind(a.mes, a.filial, a.cnpj, a.fornecedor, a.vendedor_id, a.codigo_cliente, a.peds.size, a.skus.size, Math.round(a.qtd * 100) / 100, Math.round(a.val * 100) / 100, a.ult, agora)
    );
  }

  // Retencao FinOps: janela quente de 90 dias em item-a-item
  stmts.push(env.DB.prepare("DELETE FROM ceven_api_historico_compras WHERE dia < date('now', '-90 days')"));
  await gravarClienteProduto(env.DB, cpMapa, agora).catch(() => 0);
  stmts.push(env.DB.prepare("DELETE FROM ceven_api_pedidos_itens WHERE dia < date('now', '-90 days')"));

  await execLotes(env.DB, stmts);
  await gravarCursor(env.DB, 'historico_compras', filial, { geradoEm: agora, desde: agora, status: 'ok', linhas: arr.length, duracaoMs: res.duracao_ms });
  return { bloco: 'historico_compras', filial, linhas: arr.length, agregados: agg.size, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

// 08/12/2026 (Vitorio: "puxa agora" os 12 meses): o GEROT so tem pedido por cliente desde ago/2026; a Partner
// devolve 12 meses de historico_compras quando chamada SEM 'desde'. Carga por filial (?bloco=historico_12m&filial=X):
//  - cliente_pedido_hist: 1 linha por pedido (base do preditivo: ritmo de compra, dia da semana, ticket, mix)
//  - ceven_api_hist_cliente_forn_mes: agregado REGRAVADO com o valor do mes inteiro (SET, nao soma: a carga ve o mes todo)
// Idempotente (INSERT OR REPLACE / upsert por chave); rodar de novo nao duplica. Item a item NAO e guardado (custo D1).
// 17/12/2026 (+MIX 2027): primeira e ultima compra de cada cliente x produto (base da lista propria do +MIX, sem o banco do Drive).
//   So grava quando muda (primeira mais antiga ou ultima mais nova). Tabela criada aqui (CREATE IF NOT EXISTS).
async function gravarClienteProduto(db, mapa, agora) {
  if (!mapa.size) return 0;
  await db.prepare('CREATE TABLE IF NOT EXISTS ceven_cliente_produto (filial TEXT NOT NULL, cnpj TEXT NOT NULL, codigo_produto TEXT NOT NULL, fornecedor TEXT, primeira TEXT, ultima TEXT, atualizado_em TEXT, PRIMARY KEY (filial, cnpj, codigo_produto))').run();
  const L = [...mapa.values()].map((x) => [x.f, x.cn, x.cod, x.forn, x.pri, x.ult, agora]);
  const porCmd = Math.floor(100 / 7), st = [];
  for (let i = 0; i < L.length; i += porCmd) {
    const parte = L.slice(i, i + porCmd);
    st.push(db.prepare(`INSERT INTO ceven_cliente_produto (filial, cnpj, codigo_produto, fornecedor, primeira, ultima, atualizado_em) VALUES ${parte.map(() => '(?,?,?,?,?,?,?)').join(',')}
      ON CONFLICT (filial, cnpj, codigo_produto) DO UPDATE SET
        primeira = MIN(ceven_cliente_produto.primeira, excluded.primeira), ultima = MAX(ceven_cliente_produto.ultima, excluded.ultima),
        fornecedor = COALESCE(excluded.fornecedor, ceven_cliente_produto.fornecedor), atualizado_em = excluded.atualizado_em
      WHERE excluded.ultima > ceven_cliente_produto.ultima OR excluded.primeira < ceven_cliente_produto.primeira`).bind(...parte.flat()));
  }
  await execLotes(db, st);
  return L.length;
}
const marcaCP = (mapa, f, cn, cod, forn, d) => {
  if (!f || !cn || !cod || !/^\d{4}-\d{2}-\d{2}$/.test(d) || cod === '12229') return;
  const k = f + '|' + cn + '|' + cod, x = mapa.get(k);
  if (!x) mapa.set(k, { f, cn, cod, forn, pri: d, ult: d });
  else { if (d < x.pri) x.pri = d; if (d > x.ult) x.ult = d; }
};

async function syncHistorico12m(env, filial, soCP = false) {
  const db = env.DB;
  await db.prepare(`CREATE TABLE IF NOT EXISTS cliente_pedido_hist (filial TEXT NOT NULL, numero_pedido TEXT NOT NULL, dia TEXT NOT NULL, dow INTEGER, codigo_cliente TEXT, cnpj TEXT, vendedor_id TEXT, valor REAL, itens INTEGER, skus INTEGER, industrias INTEGER, fonte TEXT DEFAULT 'partner_historico_compras', em TEXT, PRIMARY KEY (filial, numero_pedido, dia))`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_cph_cliente ON cliente_pedido_hist (filial, cnpj, dia)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_cph_vend ON cliente_pedido_hist (filial, vendedor_id, dia)`).run();
  const res = await buscarBlocoPartner(env, 'historico_compras', { filial, timeoutMs: 90000 });
  const arr = extrairArray(res.dados, 'historico_compras', 'itens');
  const agora = res.gerado_em || new Date().toISOString();
  const peds = new Map(), agg = new Map(), cpMapa = new Map();
  for (const x of arr) {
    const f = normSig(x.filial || filial);
    const d = String(x.data || '').slice(0, 10);
    const ped = String(x.numero_pedido || '').trim();
    const cod = String(x.codigo_produto || '').trim();
    if (!f || !ped || !/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const cn = normCnpj(x.cnpj) || null;
    const forn = s200(x.fornecedor || 'OUTROS', 120);
    const val = Number(x.valor) || 0, qtd = Number(x.quantidade) || 0;
    const vend = x.vendedor_id != null ? String(x.vendedor_id) : null;
    const cli = x.codigo_cliente != null ? String(x.codigo_cliente) : null;
    const kp = `${f}|${ped}|${d}`;
    let p = peds.get(kp);
    if (!p) { p = { f, ped, d, cli, cn, vend, val: 0, itens: 0, skus: new Set(), ind: new Set() }; peds.set(kp, p); }
    p.val += val; p.itens += 1; if (cod) p.skus.add(cod); p.ind.add(forn);
    marcaCP(cpMapa, f, cn, cod, forn, d);
    if (cn) {
      const ka = `${d.slice(0, 7)}|${f}|${cn}|${forn}`;
      let a = agg.get(ka);
      if (!a) { a = { mes: d.slice(0, 7), f, cn, forn, vend, cli, peds: new Set(), skus: new Set(), qtd: 0, val: 0, ult: d }; agg.set(ka, a); }
      a.peds.add(ped); if (cod) a.skus.add(cod); a.qtd += qtd; a.val += val; if (d > a.ult) a.ult = d;
    }
  }
  const r2 = (n) => Math.round(n * 100) / 100;
  // multi-linha respeitando o limite de 100 parametros por comando do D1
  const multi = (cab, cols, fim, linhas) => {
    const porCmd = Math.floor(100 / cols), out = [];
    for (let i = 0; i < linhas.length; i += porCmd) {
      const parte = linhas.slice(i, i + porCmd);
      out.push(db.prepare(`${cab} VALUES ${parte.map(() => '(' + Array(cols).fill('?').join(',') + ')').join(',')} ${fim}`).bind(...parte.flat()));
    }
    return out;
  };
  const lp = [...peds.values()].map((p) => [p.f, p.ped, p.d, new Date(p.d + 'T12:00:00Z').getUTCDay(), p.cli, p.cn, p.vend, r2(p.val), p.itens, p.skus.size, p.ind.size, agora]);
  const la = [...agg.values()].map((a) => [a.mes, a.f, a.cn, a.forn, a.vend, a.cli, a.peds.size, a.skus.size, r2(a.qtd), r2(a.val), a.ult, agora]);
  const stmts = [
    ...multi('INSERT OR REPLACE INTO cliente_pedido_hist (filial, numero_pedido, dia, dow, codigo_cliente, cnpj, vendedor_id, valor, itens, skus, industrias, em)', 12, '', lp),
    ...multi('INSERT INTO ceven_api_hist_cliente_forn_mes (mes, filial, cnpj, fornecedor, vendedor_id, codigo_cliente, qtd_pedidos, qtd_skus, quantidade, valor, ultima_compra, atualizado_em)', 12,
      'ON CONFLICT (mes, filial, cnpj, fornecedor) DO UPDATE SET vendedor_id = excluded.vendedor_id, codigo_cliente = excluded.codigo_cliente, qtd_pedidos = excluded.qtd_pedidos, qtd_skus = excluded.qtd_skus, quantidade = excluded.quantidade, valor = excluded.valor, ultima_compra = excluded.ultima_compra, atualizado_em = excluded.atualizado_em', la),
  ];
  const cpLinhas = await gravarClienteProduto(db, cpMapa, agora);
  if (soCP) return { bloco: 'historico_12m', so: 'cliente_produto', filial, itens: arr.length, cliente_produto: cpLinhas, falhas: res.falhas, duracao_ms: res.duracao_ms };
  await execLotes(db, stmts, 80);
  const dias = [...peds.values()].map((p) => p.d).sort();
  await gravarCursor(db, 'historico_12m', filial, { geradoEm: agora, desde: dias[0] || null, status: 'ok', linhas: arr.length, duracaoMs: res.duracao_ms });
  return { bloco: 'historico_12m', filial, itens: arr.length, pedidos: peds.size, agregados: agg.size, de: dias[0] || null, ate: dias.at(-1) || null, falhas: res.falhas, duracao_ms: res.duracao_ms };
}

async function calcularColocadoCanonico(db, dia) {
  const [clRowsRaw, pRows, digVd] = await Promise.all([
    db.prepare(
      `SELECT UPPER(filial) AS filial, pedido, pedido_winthor, COALESCE(total, 0) AS total
         FROM clube_pedido
        WHERE dia = ? AND COALESCE(UPPER(excluido), '') NOT IN ('SIM', 'S', '1') AND COALESCE(UPPER(operacao), '') NOT LIKE '%BONIF%'`
    ).bind(dia).all().catch(() => null),
    db.prepare(
      `SELECT UPPER(filial) AS filial, numero, COALESCE(valor_digitado, 0) AS valor
         FROM ceven_api_pedidos
        WHERE dia = ? AND COALESCE(UPPER(status), '') NOT LIKE '%CANCEL%'`
    ).bind(dia).all().catch(() => ({ results: [] })),
    digitadoPorFilial(db, dia).catch(() => null),
  ]);

  let clRows = clRowsRaw && clRowsRaw.results;
  if (!clRows) {
    const alt = await db.prepare('SELECT UPPER(filial) AS filial, pedido, pedido_winthor, COALESCE(total, 0) AS total FROM clube_pedido WHERE dia = ?').bind(dia).all().catch(() => ({ results: [] }));
    clRows = alt.results || [];
  }

  const porFil = new Map();
  const erpKeys = new Set();
  const acc = (f) => {
    let e = porFil.get(f);
    if (!e) { e = { clube: 0, partnerExtra: 0, qtd: 0 }; porFil.set(f, e); }
    return e;
  };

  for (const r of clRows) {
    const f = normSig(r.filial);
    if (!f) continue;
    const e = acc(f);
    e.clube += Number(r.total) || 0;
    e.qtd++;
    if (r.pedido_winthor) erpKeys.add(`${f}|${String(r.pedido_winthor).trim()}`);
    if (r.pedido) erpKeys.add(`${f}|${String(r.pedido).trim()}`);
  }

  for (const p of (pRows && pRows.results) || []) {
    const f = normSig(p.filial);
    const num = String(p.numero || '').trim();
    if (!f || !num || erpKeys.has(`${f}|${num}`)) continue;
    const e = acc(f);
    e.partnerExtra += Number(p.valor) || 0;
    e.qtd++;
  }

  // Se nao houver clube_pedido granular no dia, usa soma do clube_venda_dia
  if (!clRows.length && digVd && digVd.porFilial) {
    for (const [f, df] of digVd.porFilial) {
      const e = acc(f);
      e.clube = Number(df.digitado) || 0;
      e.qtd = Math.max(e.qtd, Number(df.pedidos) || 0);
    }
  }

  return { porFil, digVd };
}

async function gravarSnapshotOuFechamento(env, dia, modo = 'snapshot') {
  const mes = dia.slice(0, 7);
  const rel = R.relogioSP();
  const horaBrt = `${String(rel.h).padStart(2, '0')}:00`;
  const agora = new Date().toISOString();
  const [K, col, fontes] = await Promise.all([
    kpisMes(env.DB, { nivel: 'brasil', mes }).catch(() => null),
    calcularColocadoCanonico(env.DB, dia),
    statusFontes(env.DB, dia).catch(() => null),
  ]);

  const stmts = [];
  let totCl = 0, totPe = 0, totQtd = 0, totProg = 0, totFeitas = 0;

  for (const f of FILIAIS) {
    const kf = K && K.porFilial && K.porFilial[f];
    const df = col.digVd && col.digVd.porFilial && col.digVd.porFilial.get(f);
    const cf = col.porFil.get(f) || { clube: 0, partnerExtra: 0, qtd: 0 };
    const canon = Math.round((cf.clube + cf.partnerExtra) * 100) / 100;
    const prog = (df && Number(df.programadas)) || 0;
    const feitas = (df && Number(df.feitas)) || 0;
    const efic = prog > 0 ? Math.round((feitas / prog) * 1000) / 10 : null;

    totCl += cf.clube;
    totPe += cf.partnerExtra;
    totQtd += cf.qtd;
    totProg += prog;
    totFeitas += feitas;

    if (modo === 'snapshot') {
      stmts.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO hist_intraday_snapshot
           (dia, hora_brt, nivel, chave, colocado_canonico, colocado_clube, colocado_partner_extra, pedidos_qtd, fat_mtd, cart_mtd, meta_mes, pos_mes, meta_pos, ritmo_pct, visitas_prog, visitas_feitas, eficacia_pct, fonte_intraday, criado_em)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(dia, horaBrt, 'filial', f, canon, Math.round(cf.clube * 100) / 100, Math.round(cf.partnerExtra * 100) / 100, cf.qtd, kf ? kf.fat : null, kf ? kf.cart : null, kf ? kf.meta : null, kf ? kf.pos : null, kf ? kf.metaPos : null, kf ? kf.ritmo : null, prog, feitas, efic, fontes ? fontes.melhor_intraday : null, agora)
      );
    } else {
      stmts.push(
        env.DB.prepare(
          `INSERT INTO hist_fechamento_dia
           (dia, nivel, chave, colocado_canonico, colocado_clube, colocado_partner_extra, pedidos_qtd, fat_dia, fat_mtd, cart_mtd, meta_mes, pos_mes, meta_pos, visitas_prog, visitas_feitas, checkins, devolucao_dia, congelado_em)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT (dia, nivel, chave) DO UPDATE SET
             colocado_canonico = excluded.colocado_canonico, colocado_clube = excluded.colocado_clube, colocado_partner_extra = excluded.colocado_partner_extra,
             pedidos_qtd = excluded.pedidos_qtd, fat_mtd = excluded.fat_mtd, cart_mtd = excluded.cart_mtd, meta_mes = excluded.meta_mes,
             pos_mes = excluded.pos_mes, meta_pos = excluded.meta_pos, visitas_prog = excluded.visitas_prog, visitas_feitas = excluded.visitas_feitas,
             revisado_d1_em = CASE WHEN hist_fechamento_dia.congelado_em IS NOT NULL THEN excluded.congelado_em ELSE NULL END`
        ).bind(dia, 'filial', f, canon, Math.round(cf.clube * 100) / 100, Math.round(cf.partnerExtra * 100) / 100, cf.qtd, null, kf ? kf.fat : null, kf ? kf.cart : null, kf ? kf.meta : null, kf ? kf.pos : null, kf ? kf.metaPos : null, prog, feitas, null, null, agora)
      );
      if (kf) {
        stmts.push(
          env.DB.prepare(
            `INSERT OR REPLACE INTO hist_fechamento_mes (mes, nivel, chave, fat_liq, fat_bruto, devolucao, meta, carteira, captacao, margem, positivados, meta_pos, dias_uteis, fechado_em)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
          ).bind(mes, 'filial', f, kf.fat, kf.bruto, kf.dev, kf.meta, kf.cart, kf.cap, kf.margem, kf.pos, kf.metaPos, kf.dias ? kf.dias.total : null, agora)
        );
      }
    }
  }

  const totCanon = Math.round((totCl + totPe) * 100) / 100;
  const eficBr = totProg > 0 ? Math.round((totFeitas / totProg) * 1000) / 10 : null;
  if (modo === 'snapshot') {
    stmts.push(
      env.DB.prepare(
        `INSERT OR REPLACE INTO hist_intraday_snapshot
         (dia, hora_brt, nivel, chave, colocado_canonico, colocado_clube, colocado_partner_extra, pedidos_qtd, fat_mtd, cart_mtd, meta_mes, pos_mes, meta_pos, ritmo_pct, visitas_prog, visitas_feitas, eficacia_pct, fonte_intraday, criado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(dia, horaBrt, 'brasil', 'BRASIL', totCanon, Math.round(totCl * 100) / 100, Math.round(totPe * 100) / 100, totQtd, K ? K.fat : null, K ? K.cart : null, K ? K.meta : null, K ? K.pos : null, K ? K.metaPos : null, K ? K.ritmo : null, totProg, totFeitas, eficBr, fontes ? fontes.melhor_intraday : null, agora)
    );
  } else {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO hist_fechamento_dia
         (dia, nivel, chave, colocado_canonico, colocado_clube, colocado_partner_extra, pedidos_qtd, fat_dia, fat_mtd, cart_mtd, meta_mes, pos_mes, meta_pos, visitas_prog, visitas_feitas, checkins, devolucao_dia, congelado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (dia, nivel, chave) DO UPDATE SET
           colocado_canonico = excluded.colocado_canonico, colocado_clube = excluded.colocado_clube, colocado_partner_extra = excluded.colocado_partner_extra,
           pedidos_qtd = excluded.pedidos_qtd, fat_mtd = excluded.fat_mtd, cart_mtd = excluded.cart_mtd, meta_mes = excluded.meta_mes,
           pos_mes = excluded.pos_mes, meta_pos = excluded.meta_pos, visitas_prog = excluded.visitas_prog, visitas_feitas = excluded.visitas_feitas,
           revisado_d1_em = excluded.congelado_em`
      ).bind(dia, 'brasil', 'BRASIL', totCanon, Math.round(totCl * 100) / 100, Math.round(totPe * 100) / 100, totQtd, null, K ? K.fat : null, K ? K.cart : null, K ? K.meta : null, K ? K.pos : null, K ? K.metaPos : null, totProg, totFeitas, null, null, agora)
    );
    if (K) {
      stmts.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO hist_fechamento_mes (mes, nivel, chave, fat_liq, fat_bruto, devolucao, meta, carteira, captacao, margem, positivados, meta_pos, dias_uteis, fechado_em)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(mes, 'brasil', 'BRASIL', K.fat, K.bruto, K.dev, K.meta, K.cart, K.cap, K.margem, K.pos, K.metaPos, K.dias ? K.dias.total : null, agora)
      );
    }
  }

  await execLotes(env.DB, stmts, 40);
  return { modo, dia, hora_brt: horaBrt, colocado_canonico: totCanon, registros: stmts.length };
}

export async function onRequestGet({ request, env, waitUntil }) {
  if (!env.DB) return resp({ erro: 'D1 nao configurado' }, 503);
  if (!(await autorizado(request, env))) return resp({ erro: 'nao autorizado' }, 401);

  const u = new URL(request.url);
  const tier = String(u.searchParams.get('tier') || 'hot').toLowerCase();
  const blocoUnico = String(u.searchParams.get('bloco') || '').toLowerCase();
  const filial = String(u.searchParams.get('filial') || 'TODAS').toUpperCase();
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('dia') || '') ? u.searchParams.get('dia') : R.hojeSP();
  const mes = dia.slice(0, 7);
  const full = u.searchParams.get('full') === '1';

  const blocos = blocoUnico
    ? [blocoUnico]
    : tier === 'hot' ? ['pedidos', 'visitas']
    : tier === 'warm' ? ['devolucoes', 'supervisores', 'resumo_mes']
    : tier === 'cold' ? ['equipe', 'rota', 'prospects_cadastros', 'historico_compras']
    : tier === 'all' ? ['equipe', 'pedidos', 'visitas', 'devolucoes', 'supervisores', 'resumo_mes', 'rota']
    : [];

  const resultados = [];
  const erros = [];

  // 28/11/2026: 'TODAS' em pedidos/visitas estourava 45 s na Partner; vai filial a filial (3 por vez), cada uma com o proprio cursor
  const porFilial = async (b, fn) => {
    const fila = [...FILIAIS], saida = [];
    await Promise.all([0, 1, 2].map(async () => {
      while (fila.length) {
        const fx = fila.shift();
        try { saida.push(await fn(fx)); }
        catch (e) { const msg = String((e && e.message) || e).slice(0, 220); erros.push({ bloco: b, filial: fx, erro: msg }); await gravarCursor(env.DB, b, fx, { status: 'erro', linhas: 0, duracaoMs: 0, erro: msg }).catch(() => {}); }
      }
    }));
    const soma = (k) => saida.reduce((t, x) => t + (Number(x && x[k]) || 0), 0);
    return { bloco: b, filial: 'TODAS', por_filial: saida.length, pedidos: soma('pedidos'), iguais: soma('iguais'), itens: soma('itens'), linhas: soma('linhas') };
  };

  for (const b of blocos) {
    if (filial === 'TODAS' && (b === 'pedidos' || b === 'visitas')) {
      resultados.push(await porFilial(b, (fx) => (b === 'pedidos' ? syncPedidos(env, fx, dia, !full) : syncVisitas(env, fx, dia))));
      continue;
    }
    try {
      let r;
      if (b === 'equipe') r = await syncEquipe(env, filial);
      else if (b === 'rota') r = await syncRota(env, filial, dia);
      else if (b === 'visitas') r = await syncVisitas(env, filial, dia);
      else if (b === 'pedidos') r = await syncPedidos(env, filial, dia, !full);
      else if (b === 'resumo_mes') r = await syncResumoMes(env, filial, mes);
      else if (b === 'devolucoes') r = await syncDevolucoes(env, filial, dia);
      else if (b === 'supervisores') r = await syncSupervisores(env, filial, dia);
      else if (b === 'prospects_cadastros') r = await syncProspectsCadastros(env, filial);
      else if (b === 'historico_compras') r = await syncHistoricoIncremental(env, filial, dia);
      else if (b === 'mix_lista') { if (filial === 'TODAS') return resp({ erro: 'mix_lista e por filial (&filial=TBL)' }, 400); const { montarListaFilial } = await import('../_lib/mix/lista_propria.js'); r = await montarListaFilial(env.DB, filial, dia); }
      else if (b === 'historico_12m') { if (filial === 'TODAS') return resp({ erro: 'historico_12m e por filial (&filial=TBL)' }, 400); r = await syncHistorico12m(env, filial, u.searchParams.get('so') === 'cp'); }
      else return resp({ erro: 'bloco invalido: ' + b }, 400);
      resultados.push(r);
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 220);
      erros.push({ bloco: b, erro: msg });
      await gravarCursor(env.DB, b, filial, { status: 'erro', linhas: 0, duracaoMs: 0, erro: msg }).catch(() => {});
    }
  }

  // 18/12/2026 (CUSTO D1: o view cv_venda_dia era recalculado a cada leitura, 163 mil consultas/dia = ~1 bilhao de linhas lidas/dia):
  // cv_venda_dia virou view fino sobre a TABELA cv_venda_dia_t, recalculada aqui so para as filiais lidas, hoje e ontem, e gravando so a linha que mudou.
  if (resultados.some((r) => r && (r.bloco === 'pedidos' || r.bloco === 'visitas'))) {
    const ontem = new Date(Date.parse(dia + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
    const FX = filial === 'TODAS' ? FILIAIS : [filial];
    const st = [];
    for (const fx of FX) for (const d of [dia, ontem]) {
      st.push(env.DB.prepare(`INSERT INTO cv_venda_dia_t (dia, filial, rca, sup_cod, nome, total_pedido, total_faturado, roteiros, visitas_rota, ped_rota, ped_fora, ped_total, media_sku, mudou_em) SELECT dia, filial, rca, sup_cod, nome, total_pedido, total_faturado, roteiros, visitas_rota, ped_rota, ped_fora, ped_total, media_sku, mudou_em FROM cv_venda_dia_calc WHERE dia = ? AND filial = ?
        ON CONFLICT (dia, filial, rca) DO UPDATE SET sup_cod = excluded.sup_cod, nome = excluded.nome, total_pedido = excluded.total_pedido, total_faturado = excluded.total_faturado, roteiros = excluded.roteiros, visitas_rota = excluded.visitas_rota, ped_rota = excluded.ped_rota, ped_fora = excluded.ped_fora, ped_total = excluded.ped_total, media_sku = excluded.media_sku, mudou_em = excluded.mudou_em
        WHERE cv_venda_dia_t.sup_cod IS NOT excluded.sup_cod OR cv_venda_dia_t.nome IS NOT excluded.nome OR cv_venda_dia_t.total_pedido IS NOT excluded.total_pedido OR cv_venda_dia_t.total_faturado IS NOT excluded.total_faturado OR cv_venda_dia_t.roteiros IS NOT excluded.roteiros OR cv_venda_dia_t.visitas_rota IS NOT excluded.visitas_rota OR cv_venda_dia_t.ped_rota IS NOT excluded.ped_rota OR cv_venda_dia_t.ped_fora IS NOT excluded.ped_fora OR cv_venda_dia_t.ped_total IS NOT excluded.ped_total OR cv_venda_dia_t.media_sku IS NOT excluded.media_sku OR cv_venda_dia_t.mudou_em IS NOT excluded.mudou_em`).bind(d, fx));
      st.push(env.DB.prepare(`INSERT INTO cv_lido (dia, filial, lido_em) SELECT dia, filial, MAX(sincronizado_em) FROM ceven_api_pedidos WHERE dia = ? AND filial = ? GROUP BY dia, filial
        ON CONFLICT (dia, filial) DO UPDATE SET lido_em = excluded.lido_em WHERE cv_lido.lido_em IS NOT excluded.lido_em`).bind(d, fx));
    }
    for (let i = 0; i < st.length; i += 8) await env.DB.batch(st.slice(i, i + 8)).catch((e) => erros.push({ bloco: 'cv_venda_dia', erro: String(e && e.message || e).slice(0, 160) }));
  }

  let pedidoStatus = null;
  if (resultados.some((r) => r.bloco === 'pedidos' && (r.pedidos || 0) > 0)) {
    pedidoStatus = await sincronizaPedidoStatus(env, dia).catch((e) => ({ erro: String(e && e.message || e).slice(0, 140) }));
  }

  // 30/11/2026: QUEM FICOU SEM RESPOSTA (Milena 17h47, Cleverson 17h54, Rudinei 18h10): o reprocesso morava na varredura central, desligada em 16/11 junto com
  // a busca no CEVEN, e ficou parado desde entao. Agora roda aqui, no tier hot (a cada 5 min). So RESPOSTA a quem escreveu; no maximo 2 vezes por mensagem.
  let semResposta = null;
  if (tier === 'hot' && !blocoUnico) {
    try { const { respondeQuemFicouSemResposta } = await import('./cron-varredura-central.js'); semResposta = await respondeQuemFicouSemResposta(env, u.origin, waitUntil); } catch (e) { semResposta = { erro: String((e && e.message) || e).slice(0, 120) }; }
    // 02/12/2026: PLANO B do webhook (Evolution para de entregar): busca as mensagens recentes de contatos e entrega ao bot as que faltaram
    // (desligado 02/12: o Evolution 'surdo' nao guarda as mensagens novas e as conversas vem como @lid; so carregava o Evolution a cada 5 min)
    // 01/12/2026: mensagem da manha para vendedores do grupo tratamento, dentro da cota (functions/_lib/monitoria/vendedores_foco.js)
    // 18/12/2026 (Vitorio): sprint de sabado 19/12 — curva negativa para os supervisores de varejo piores, 1 por ciclo, dentro da cota (flag curva_sup_sprint)
    try { const CS = await import('../_lib/monitoria/curva_sup_sprint.js'); semResposta = { ...(semResposta || {}), curva_sup: await CS.passoCurvaSup(env, u.origin) }; } catch (e) { semResposta = { ...(semResposta || {}), curva_sup: { erro: String((e && e.message) || e).slice(0, 120) } }; }
    try { const VF = await import('../_lib/monitoria/vendedores_foco.js'); semResposta = { ...(semResposta || {}), foco_vendedores: await VF.executarFocoVendedores(env, u.origin) }; } catch (e) { /* segue */ }
    // 01/12/2026 (Jota surdo de 13h25 a 16h30 sem ninguem saber): dia util 08h-19h BRT, nenhuma mensagem recebida ha 30 min = avisa o Vitorio (1x por hora)
    try {
      const rl = R.relogioSP(), dw = new Date(rl.dia + 'T12:00:00Z').getUTCDay();
      if (dw >= 1 && dw <= 5 && rl.h >= 8 && rl.h < 19 && env.EVO_URL && env.EVO_KEY) {
        const ui = await env.DB.prepare("SELECT MAX(quando) q FROM bot_msgs WHERE direcao = 'in'").first();
        const minSem = ui && ui.q ? (Date.now() - Date.parse(String(ui.q).replace(' ', 'T') + 'Z')) / 60000 : 999;
        if (minSem >= 30) {
          const av = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'aviso_jota_surdo_em'").first().catch(() => null);
          if (!av || Date.now() - Number(av.valor) > 3600000) {
            await R.enviarTexto(R.evoCfg(env), '554187525605', `🚨 *Jota sem receber mensagens há ${Math.round(minSem)} min* (última às ${String(ui && ui.q || '').slice(11, 16)} UTC). O WhatsApp pode ter parado de entregar ao Jota: no Evolution, desconectar e conectar a instância ceven-noc.`);
            await env.DB.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('aviso_jota_surdo_em', ?)").bind(String(Date.now())).run();
          }
        }
      }
    } catch (e) { /* aviso e so aviso */ }
  }

  let serie = null;
  if (tier === 'snapshot' || tier === 'fechamento') {
    serie = await gravarSnapshotOuFechamento(env, dia, tier);
  }

  return resp({
    ok: erros.length === 0,
    tier,
    filial,
    dia,
    resultados,
    erros,
    pedido_status: pedidoStatus,
    sem_resposta: semResposta,
    serie,
  }, erros.length && !resultados.length && !serie ? 500 : 200);
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return resp({ erro: 'D1 nao configurado' }, 503);
  if (!(await autorizado(request, env))) return resp({ erro: 'nao autorizado' }, 401);

  let body = {};
  try { body = await request.json(); } catch { return resp({ erro: 'json invalido' }, 400); }
  const tipo = String(body.tipo || '');
  const linhas = Array.isArray(body.linhas) ? body.linhas : [];
  const agora = new Date().toISOString();
  const stmts = [];

  if (tipo === 'hist_agg') {
    for (const a of linhas) {
      if (!a || !a.mes || !a.filial || !a.cnpj || !a.fornecedor) continue;
      stmts.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO ceven_api_hist_cliente_forn_mes
           (mes, filial, cnpj, fornecedor, vendedor_id, codigo_cliente, qtd_pedidos, qtd_skus, quantidade, valor, ultima_compra, atualizado_em)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(String(a.mes), normSig(a.filial), normCnpj(a.cnpj), s200(a.fornecedor, 120), a.vendedor_id ? String(a.vendedor_id) : null, a.codigo_cliente ? String(a.codigo_cliente) : null, Number(a.qtd_pedidos) || 0, Number(a.qtd_skus) || 0, Number(a.quantidade) || 0, Number(a.valor) || 0, s200(a.ultima_compra, 10), agora)
      );
    }
  } else if (tipo === 'hist_90d') {
    for (const x of linhas) {
      if (!x || !x.filial || !x.dia || !x.numero_pedido || !x.codigo_produto) continue;
      stmts.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO ceven_api_historico_compras
           (filial, dia, numero_pedido, codigo_produto, vendedor_id, codigo_cliente, cnpj, fornecedor, quantidade, valor, numero_nota, sincronizado_em)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(normSig(x.filial), String(x.dia).slice(0, 10), String(x.numero_pedido), String(x.codigo_produto), x.vendedor_id ? String(x.vendedor_id) : null, x.codigo_cliente ? String(x.codigo_cliente) : null, normCnpj(x.cnpj) || null, s200(x.fornecedor, 120), Number(x.quantidade) || 0, Number(x.valor) || 0, x.numero_nota || null, agora)
      );
    }
  } else if (tipo === 'cursor') {
    await gravarCursor(env.DB, String(body.bloco || 'historico_compras'), String(body.filial || 'TODAS'), {
      geradoEm: agora, desde: body.desde || agora, status: 'ok', linhas: Number(body.linhas) || 0, duracaoMs: Number(body.duracao_ms) || 0,
    });
    return resp({ ok: true, tipo: 'cursor' });
  } else {
    return resp({ erro: 'tipo invalido (use hist_agg, hist_90d ou cursor)' }, 400);
  }

  await execLotes(env.DB, stmts, 60);
  return resp({ ok: true, tipo, gravados: stmts.length });
}
