// =========================================================================
// FICHA DO ARQUIVO: functions/api/central-snapshot.js
// O QUE É: Snapshot unificado dos RCAs por filial para consumidores internos
//   (WhatsApp / matriz / telas). Sprint 1: 100% Tri-Fonte (GEROT mês + Clube
//   dia/rota/checkin/pedido + CEVEN Partner API equipe/rota/visitas/devolucoes).
//   ZERO varredura_central_rca, cascata_dia ou meta_hierarquia.
// =========================================================================
import { lerClubeFilial, diaDoClube } from '../_lib/clube.js';
import { vendedoresGerot } from '../_lib/fatos/index.js';
import R from '../../public/regras.js';

const cors = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const hojeSP = () => R.hojeSP();
const memSnap = new Map();

export async function onRequestGet({ env, request }) {
  if (!env.DB) return new Response(JSON.stringify({ erro: 'D1 nao configurado' }), { status: 503, headers: cors });
  const u = new URL(request.url);
  const filial = String(u.searchParams.get('filial') || '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(filial)) return new Response(JSON.stringify({ erro: 'filial (sigla de 3 letras) obrigatoria' }), { status: 400, headers: cors });
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('dia') || '') ? u.searchParams.get('dia') : hojeSP();
  const mes = String(dia).slice(0, 7);
  const chaveMem = `${filial}|${dia}`;
  const hit = memSnap.get(chaveMem);
  if (hit && Date.now() < hit.exp && !u.searchParams.has('fresco')) {
    return new Response(hit.json, { headers: cors });
  }
  // 30/11/2026 (D1 "overloaded": 12.596 montagens/dia, ~7 mil linhas cada): cache COMPARTILHADO de 90 s (Cache API da Cloudflare) alem da memoria do isolate
  const cacheKey = new Request(`https://cache.interno/central-snapshot/${filial}/${dia}`);
  if (!u.searchParams.has('fresco')) { try { const c0 = await caches.default.match(cacheKey); if (c0) { const tj = await c0.text(); memSnap.set(chaveMem, { exp: Date.now() + 90000, json: tj }); return new Response(tj, { headers: cors }); } } catch (e) { /* sem cache: monta */ } }

  try {
    const [
      vg, stGerot, gVend, cartRows, clFil,
      eqPartner, rotClube, rotPartner, ckRows, juRows, pdClRows, pdPartRows, dvRows, fcRows,
    ] = await Promise.all([
      vendedoresGerot(env.DB, filial, mes).catch(() => []),
      env.DB.prepare('SELECT MAX(em) AS em FROM gerot_coleta_status WHERE mes = ?').bind(mes).first().catch(() => null),
      env.DB.prepare("SELECT rca, SUM(COALESCE(json_extract(dados,'$.\"Faturado líquido (R$)\"'),0)) fat, SUM(COALESCE(json_extract(dados,'$.\"Carteira pendente (R$)\"'),0)) cart, SUM(COALESCE(json_extract(dados,'$.\"Devolução (R$)\"'),0)) dev FROM gerot_vendas WHERE mes = ? AND filial = ? GROUP BY rca").bind(mes, filial).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT CAST(rca AS INTEGER) AS rca, SUM(valor) AS cart FROM gerot_carteira WHERE filial = ? GROUP BY CAST(rca AS INTEGER)').bind(filial).all().catch(() => ({ results: [] })),
      lerClubeFilial(env, filial, dia).catch(() => null),
      env.DB.prepare('SELECT vendedor_id, vendedor_nome, meta_faturamento_mes, meta_positivacao_mes FROM ceven_api_equipe WHERE filial = ? AND ativo = 1').bind(filial).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT rca, cliente, nome, razao, fantasia, cnpj, endereco, bairro, cidade, recorrencia FROM clube_roteiro WHERE dia = ? AND filial = ?').bind(dia, filial).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT vendedor_id AS rca, codigo_cliente AS cliente, cnpj, fantasia, latitude, longitude, data_ultima_compra FROM ceven_api_rota WHERE dia = ? AND filial = ?').bind(dia, filial).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT rca, cliente, tipo, data_hora FROM clube_checkin WHERE dia = ? AND filial = ?').bind(dia, filial).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT rca, cliente, motivo, obs FROM clube_justificativa WHERE dia = ? AND filial = ?').bind(dia, filial).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT rca, cliente FROM clube_pedido WHERE dia = ? AND filial = ?').bind(dia, filial).all().catch(() => ({ results: [] })),
      env.DB.prepare("SELECT vendedor_id AS rca, codigo_cliente AS cliente FROM ceven_api_pedidos WHERE dia = ? AND filial = ? AND COALESCE(UPPER(status),'') NOT LIKE '%CANCEL%'").bind(dia, filial).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT vendedor_id AS rca, numero_nota, valor_total, motivo_principal, dia FROM ceven_api_devolucoes WHERE filial = ? AND dia >= ?').bind(filial, mes + '-01').all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT rca, id_cliente, tag FROM cliente_focos WHERE filial = ?').bind(filial).all().catch(() => ({ results: [] })),
    ]);

    const rcas = {};
    const ensureRca = (rca) => {
      const k = String(rca).trim();
      if (!k) return null;
      if (!rcas[k]) rcas[k] = { rca: k, idade_s: 0, produtividade: null, dashboard: null, devolucoes: null, roteiro: null, roteiro_mes: null, reserva: {} };
      return rcas[k];
    };

    // ROTEIRO DO MES pelo Clube (28/11/2026, gabarito V041/V042): a reescrita da Onda 1 deixou roteiro_mes sempre null e o JOTA nao achava
    //   o cliente na carteira do vendedor ("Cliente 157655 historico"). Clientes distintos do roteiro do Clube no mes, com o ultimo dia de visita.
    try {
      const { results: RMc } = await env.DB.prepare('SELECT rca, cliente, MAX(fantasia) fantasia, MAX(razao) razao, MAX(nome) nome, MAX(cnpj) cnpj, MAX(dia) dia FROM clube_roteiro WHERE filial = ? AND dia >= ? GROUP BY rca, cliente').bind(filial, mes + '-01').all();
      for (const x of RMc || []) {
        const e = ensureRca(x.rca); if (!e) continue;
        if (!Array.isArray(e.roteiro_mes)) e.roteiro_mes = [];
        e.roteiro_mes.push({ id_cliente: String(x.cliente), nome_cliente: x.fantasia || x.nome || x.razao || null, razao_social: x.razao || null, cnpj: x.cnpj || null, data_visita: x.dia });
        e.reserva = { ...(e.reserva || {}), roteiro_mes: { fonte: 'Clube da Venda (roteiro do mes)' } };
      }
    } catch (e) { /* sem roteiro do Clube */ }

    const gEm = (stGerot && stGerot.em) || null;
    const gVendasMap = new Map((gVend && gVend.results || []).map((x) => [String(Number(x.rca) || x.rca), x]));
    const cartMap = new Map((cartRows && cartRows.results || []).map((x) => [String(x.rca), Number(x.cart) || 0]));
    const eqPartMap = new Map((eqPartner && eqPartner.results || []).map((x) => [String(x.vendedor_id), x]));

    // GEROT Mês por vendedor
    const vgPorRca = new Map();
    for (const x of vg || []) {
      const k = String(x.rca);
      if (!vgPorRca.has(k)) vgPorRca.set(k, []);
      vgPorRca.get(k).push(x);
    }
    for (const [rca, L] of vgPorRca) {
      const e = ensureRca(rca);
      if (!e) continue;
      const soma = (campo) => L.reduce((s, r) => s + (Number(r.d && r.d[campo]) || 0), 0);
      const maxC = (campo) => { let b = 0; for (const r of L) { const v = Number(r.d && r.d[campo]); if (Number.isFinite(v) && v > b) b = v; } return b; };
      const gv = gVendasMap.get(rca);
      const ep = eqPartMap.get(rca);
      const fat = gv ? Number(gv.fat) || 0 : soma('Faturado líquido (R$)');
      const pend = gv ? Number(gv.cart) || 0 : (soma('Carteira pendente (R$)') || cartMap.get(rca) || 0);
      const dev = gv ? Number(gv.dev) || 0 : soma('Devolução (R$)');
      const meta = soma('Meta (R$)') || (ep ? Number(ep.meta_faturamento_mes) || 0 : 0);
      const pos = maxC('Positivação (filial + CNPJ)') || maxC('Positivação (filial)');
      const metaPos = maxC('Meta de positivação') || maxC('Meta clientes') || (ep ? Number(ep.meta_positivacao_mes) || 0 : 0);

      e.dashboard_reserva = {
        nome: String((L[0] && L[0].vendedor) || (ep && ep.vendedor_nome) || '').replace(/^\s*\d+\s*-\s*/, '').trim() || null,
        financeiro: { faturado: fat, pendente: pend, devolucao: dev, meta },
        positivacao: { realizado: pos, meta: metaPos },
      };
      e.meta_hier = meta;
      e.meta_pos_hier = metaPos;
      e.reserva.dashboard = { fonte: 'GEROT', em: gEm };
    }

    // Garante RCAs presentes no Clube ou no Partner API equipe
    let clube_lido_em = null;
    const clube_falhou = !clFil || !!clFil.erro;
    if (clFil && !clFil.erro && clFil.rcas) {
      clube_lido_em = clFil.lido_em;
      for (const [rca, c] of clFil.rcas) {
        const e = ensureRca(rca);
        if (!e) continue;
        e.clube = {
          total_pedido: c.total_pedido, ped_total: c.ped_total, ped_rota: c.ped_rota, ped_fora: c.ped_fora,
          roteiros: c.roteiros, visitas_rota: c.visitas_rota, eficiencia: c.eficiencia, eficacia: c.eficacia, lido_em: c.lido_em,
        };
        e.produtividade = { dia: diaDoClube(c), mes: {} };
        e.reserva.dia_clube = { fonte: 'Clube da Venda', em: c.lido_em };
      }
    }
    for (const [rca, ep] of eqPartMap) {
      const e = ensureRca(rca);
      if (e && !e.dashboard_reserva) {
        e.dashboard_reserva = {
          nome: ep.vendedor_nome || null,
          financeiro: { faturado: 0, pendente: cartMap.get(rca) || 0, devolucao: 0, meta: Number(ep.meta_faturamento_mes) || 0 },
          positivacao: { realizado: 0, meta: Number(ep.meta_positivacao_mes) || 0 },
        };
      }
    }

    // Check-in, justificativa, pedido e focos -> roteiro do dia por RCA
    const CK = new Map();
    for (const x of (ckRows && ckRows.results) || []) {
      const k = `${x.rca}|${x.cliente}`;
      const y = CK.get(k) || { ci: null, co: null };
      const h = String(x.data_hora || '').slice(11, 16);
      if (x.tipo === 'CHECKIN' && (!y.ci || h < y.ci)) y.ci = h;
      if (x.tipo === 'CHECKOUT' && (!y.co || h > y.co)) y.co = h;
      CK.set(k, y);
    }
    const JU = new Map((juRows && juRows.results || []).map((j) => [`${j.rca}|${j.cliente}`, { mot: j.motivo || '', obs: j.obs || '' }]));
    const PD = new Set();
    for (const x of (pdClRows && pdClRows.results) || []) if (x.rca && x.cliente) PD.add(`${x.rca}|${x.cliente}`);
    for (const x of (pdPartRows && pdPartRows.results) || []) if (x.rca && x.cliente) PD.add(`${x.rca}|${x.cliente}`);
    const FC = new Map();
    for (const fc of (fcRows && fcRows.results) || []) {
      const k = `${fc.rca}|${fc.id_cliente}`;
      if (!FC.has(k)) FC.set(k, []);
      FC.get(k).push({ industria_foco: fc.tag });
    }

    const RT = new Map();
    for (const x of (rotClube && rotClube.results) || []) {
      const k = String(x.rca);
      if (!RT.has(k)) RT.set(k, new Map());
      RT.get(k).set(String(x.cliente), {
        id_cliente: String(x.cliente), nome_cliente: x.fantasia || x.razao || null, razao_social: x.razao || null,
        cnpj: x.cnpj || null, endereco: [x.endereco, x.bairro, x.cidade].filter(Boolean).join(', ') || null,
        recorrencia: x.recorrencia || null, data_visita: dia, _rota: 'clube',
      });
    }
    for (const x of (rotPartner && rotPartner.results) || []) {
      const k = String(x.rca);
      if (!RT.has(k)) RT.set(k, new Map());
      const mR = RT.get(k);
      const cur = mR.get(String(x.cliente)) || { id_cliente: String(x.cliente), data_visita: dia, _rota: 'partner' };
      mR.set(String(x.cliente), {
        ...cur,
        nome_cliente: cur.nome_cliente || x.fantasia || null,
        cnpj: cur.cnpj || x.cnpj || null,
        latitude: x.latitude ?? null,
        longitude: x.longitude ?? null,
        data_ultima_compra: x.data_ultima_compra || null,
      });
    }

    for (const [rca, clientesMap] of RT) {
      const e = ensureRca(rca);
      if (!e) continue;
      e.roteiro = [...clientesMap.values()].map((c) => {
        const kc = `${rca}|${c.id_cliente}`;
        const y = CK.get(kc);
        const ju = JU.get(kc);
        const focos = FC.get(kc) || null;
        const pdC = PD.has(kc);
        if (y && y.ci) {
          return {
            ...c,
            ...(focos ? { focos } : {}),
            status: pdC ? 'POSITIVADO' : 'VISITADO',
            checkin_horario: y.ci,
            checkout_horario: y.co,
            ...(ju ? { motivo_nao_visita: ju.mot, observacao_nao_visita: ju.obs } : {}),
          };
        }
        if (pdC) return { ...c, ...(focos ? { focos } : {}), status: 'POSITIVADO', checkin_horario: null, checkout_horario: null, _visita: 'pedido' };
        if (ju) return { ...c, ...(focos ? { focos } : {}), status: 'JUSTIFICADO', checkin_horario: null, checkout_horario: null, motivo_nao_visita: ju.mot, observacao_nao_visita: ju.obs };
        return { ...c, ...(focos ? { focos } : {}), status: 'ABERTO', checkin_horario: null, checkout_horario: null };
      });
      e.rota_clube = true;
      e.reserva.rota_clube = { fonte: 'Clube ∪ Partner', em: clube_lido_em };
    }

    for (const d of (dvRows && dvRows.results) || []) {
      const e = ensureRca(d.rca);
      if (!e) continue;
      if (!Array.isArray(e.devolucoes)) e.devolucoes = [];
      e.devolucoes.push({ numero_nota: d.numero_nota, vl_devolvido: d.valor_total, motivo: d.motivo_principal, data: d.dia });
    }

    const outJson = JSON.stringify({
      filial, dia, gerado_em: new Date().toISOString(),
      total: Object.keys(rcas).length, rcas, macro_fora: null, clube_lido_em, clube_falhou,
    });
    if (Object.keys(rcas).length > 0 && !clube_falhou) { memSnap.set(chaveMem, { exp: Date.now() + 90000, json: outJson }); try { await caches.default.put(cacheKey, new Response(outJson, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=90' } })); } catch (e) {} }
    return new Response(outJson, { headers: cors });
  } catch (e) {
    return new Response(JSON.stringify({ erro: String(e.message || e).slice(0, 300) }), { status: 500, headers: cors });
  }
}
