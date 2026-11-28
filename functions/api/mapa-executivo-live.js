// =========================================================================
// FICHA DO ARQUIVO: functions/api/mapa-executivo-live.js
// O QUE É: entrega à TV Executiva os pontos do mapa (GPS) e os agregados
//   do dia (visitas, pedidos, digitado por filial) + campos do mês.
//   Sprint 1: 100% conectado às fontes vivas (GEROT + Clube + CEVEN Partner API),
//   eliminando chamada ao cron-mapa-executivo. Preserva integralmente o shape JSON.
// =========================================================================
import { calculaResumoMes } from '../_lib/resumo_base.js';
import { produtividadeDiaRede } from '../_lib/fatos/dia.js';
import R from '../../public/regras.js';

const STATUS_POSITIVADO = ['POSITIVADO', 'EFETIVADO'];

export async function onRequestGet({ env }) {
  const cors = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=20, s-maxage=20, stale-while-revalidate=10' };
  if (!env.DB) return new Response(JSON.stringify({ erro: 'D1 (env.DB) não configurado' }), { status: 503, headers: cors });

  const dataRef = R.hojeSP();

  const [prodRede, rb, ckRows, pedRows, recRows] = await Promise.all([
    produtividadeDiaRede(env.DB, dataRef).catch(() => null),
    calculaResumoMes(env, dataRef).catch(() => null),
    env.DB.prepare('SELECT UPPER(filial) AS f, rca, cliente, tipo FROM clube_checkin WHERE dia = ?').bind(dataRef).all().catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT UPPER(filial) AS f, rca, cliente, SUM(COALESCE(total, 0)) AS valor
         FROM clube_pedido WHERE dia = ? AND COALESCE(UPPER(excluido), '') NOT IN ('SIM', 'S', '1')
        GROUP BY UPPER(filial), rca, cliente`
    ).bind(dataRef).all().catch(() => ({ results: [] })),
    env.DB.prepare('SELECT filial_sigla, na_rota, positivados, pedidos_campo FROM recorrencia_resumo_live WHERE data_ref = ?').bind(dataRef).all().catch(() => ({ results: [] })),
  ]);

  const pedCli = new Map();
  for (const r of (pedRows && pedRows.results) || []) {
    pedCli.set(`${r.f}|${r.cliente}`, Number(r.valor) || 0);
  }
  const visCli = new Set();
  for (const r of (ckRows && ckRows.results) || []) {
    visCli.add(`${r.f}|${r.cliente}`);
  }

  // Pontos GPS: prioriza ceven_api_rota / clube_carteira_cliente; fallback para mapa_executivo_live
  const [rotPartner, cartGps, focRows] = await Promise.all([
    env.DB.prepare('SELECT UPPER(filial) AS f, codigo_cliente AS c, cnpj, fantasia AS nome, latitude AS lat, longitude AS lon FROM ceven_api_rota WHERE dia = ? AND latitude IS NOT NULL AND longitude IS NOT NULL LIMIT 4500').bind(dataRef).all().catch(() => ({ results: [] })),
    env.DB.prepare('SELECT UPPER(filial) AS f, cliente AS c, cnpj, fantasia AS nome, cidade, latitude AS lat, longitude AS lon FROM clube_carteira_cliente WHERE latitude IS NOT NULL AND longitude IS NOT NULL LIMIT 4500').all().catch(() => ({ results: [] })),
    env.DB.prepare("SELECT UPPER(filial) AS f, id_cliente AS c FROM cliente_focos WHERE UPPER(tag) LIKE '%RECORRENCIA%'").all().catch(() => ({ results: [] })),
  ]);

  const ouroSet = new Set((focRows && focRows.results || []).map((x) => `${x.f}|${x.c}`));
  const gpsMap = new Map();
  for (const r of (cartGps && cartGps.results) || []) {
    if (Number(r.lat) && Number(r.lon)) gpsMap.set(`${r.f}|${r.c}`, r);
  }
  for (const r of (rotPartner && rotPartner.results) || []) {
    if (Number(r.lat) && Number(r.lon)) gpsMap.set(`${r.f}|${r.c}`, { ...gpsMap.get(`${r.f}|${r.c}`), ...r });
  }

  const verde = [];
  const azul = [];
  const ouros = [];
  const resgates = [];

  if (gpsMap.size) {
    for (const [kf, r] of gpsMap) {
      const ponto = {
        lt: Math.round(Number(r.lat) * 10000) / 10000,
        ln: Math.round(Number(r.lon) * 10000) / 10000,
        f: r.f,
        c: r.cnpj || r.c,
      };
      const ehOuro = ouroSet.has(kf);
      if (ehOuro) ouros.push(ponto);
      if (pedCli.has(kf)) {
        const val = pedCli.get(kf) || null;
        azul.push(ponto);
        verde.push({ ...ponto, nome: r.nome || null, cidade: r.cidade || null, valor: val });
        if (ehOuro) resgates.push({ f: r.f, nome: r.nome || null, cidade: r.cidade || null, c: r.cnpj || r.c });
      }
    }
  } else {
    const { results: linhas } = await env.DB.prepare(
      'SELECT id_cliente, cnpj, nome_cliente, cidade, filial_sigla, latitude, longitude, status, valor_pedido, eh_resgate_ouro, eh_ouro FROM mapa_executivo_live WHERE data_ref = ?'
    ).bind(dataRef).all().catch(() => ({ results: [] }));
    for (const r of linhas || []) {
      const ponto = {
        lt: Math.round(r.latitude * 10000) / 10000,
        ln: Math.round(r.longitude * 10000) / 10000,
        f: r.filial_sigla,
        c: r.cnpj || r.id_cliente,
      };
      if (r.eh_ouro) ouros.push(ponto);
      if (STATUS_POSITIVADO.includes(String(r.status).toUpperCase())) {
        azul.push(ponto);
        verde.push({ ...ponto, nome: r.nome_cliente, cidade: r.cidade, valor: r.valor_pedido || null });
        if (r.eh_resgate_ouro) resgates.push({ f: r.filial_sigla, nome: r.nome_cliente, cidade: r.cidade, c: r.cnpj || r.id_cliente });
      }
    }
  }

  const recorrencia = {};
  for (const r of (recRows && recRows.results) || []) {
    recorrencia[r.filial_sigla] = { naRota: r.na_rota || 0, positivados: r.positivados || 0, pedidosCampo: r.pedidos_campo || 0 };
  }

  const novaFilial = () => ({
    feitas: 0, rota: 0, comVenda: 0, semVenda: 0, pedidos: 0, digitado: 0,
    vendedoresComVenda: 0, resgatadosHoje: 0, valorResgatadoHoje: 0, mediaSkus: 0, ticketMedio: 0,
    mesFaturado: 0, mesPendente: 0, mesMetaFaturado: 0, mesPositivados: 0, mesMetaPositivados: 0,
  });
  const resumo = { TODAS: novaFilial() };
  let atualizadoEmDados = null;

  if (prodRede && prodRede.porRca) {
    for (const v of prodRede.porRca.values()) {
      const alvo = resumo[v.filial] || (resumo[v.filial] = novaFilial());
      const prog = Number(v.programadas) || 0;
      const feitas = Number(v.feitas) || 0;
      const dig = Number(v.digitado) || 0;
      const peds = Number(v.ped_total) || 0;
      const pos = Number(v.positivados) || 0;
      for (const t of [alvo, resumo.TODAS]) {
        t.feitas += feitas;
        t.rota += prog;
        t.comVenda += pos;
        t.semVenda += Math.max(0, feitas - pos);
        t.pedidos += peds;
        t.digitado += dig;
        if (dig > 0 || peds > 0) t.vendedoresComVenda++;
      }
      if (v.lido_em && (!atualizadoEmDados || v.lido_em > atualizadoEmDados)) atualizadoEmDados = v.lido_em;
    }
  }

  let integridade = null;
  if (rb) {
    const aplica = (sig, a) => {
      const alvo = resumo[sig] || (resumo[sig] = novaFilial());
      alvo.digitado = a.digitado;
      alvo.mesFaturado = a.faturado;
      alvo.mesPendente = a.pendente;
      alvo.mesMetaFaturado = a.metaFaturado;
      alvo.mesPositivados = a.positivados;
      alvo.mesMetaPositivados = a.metaPositivados;
    };
    for (const [sig, a] of Object.entries(rb.porFilial)) aplica(sig, a);
    aplica('TODAS', rb.total);
    integridade = { rcas: rb.rcas, de_hoje: rb.deHoje, leitura_anterior: rb.anteriores, sem_leitura: rb.semLeitura, mais_antiga: rb.maisAntiga };
  }

  return new Response(JSON.stringify({
    integridade,
    atualizadoEm: new Date().toISOString(),
    dadosAtualizadosEm: atualizadoEmDados,
    dataRef,
    totalAzul: azul.length,
    totalHoje: verde.length,
    ouros,
    azul,
    verde,
    resgates,
    recorrencia,
    resumo,
  }), { headers: cors });
}
