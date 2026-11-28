// =========================================================================
// FICHA DO ARQUIVO: pipeline/ceven_partner_backfill.mjs
// O QUE É: Backfill 100% online do histórico de 12 meses (historico_compras)
//   da CEVEN Partner API para o Cloudflare D1 (/api/cron-ceven-partner POST):
//   - Grava resumo mensal permanente em `ceven_api_hist_cliente_forn_mes`
//   - Grava janela quente dos últimos 90 dias item-a-item em `ceven_api_historico_compras`
//   Zero PII nos logs (apenas contagens por filial).
// USO:
//   node pipeline/ceven_partner_backfill.mjs [--filial=TBE] [--dry-run]
// =========================================================================
import fs from 'fs';
import path from 'path';

// Carrega .env local caso exista (sem depender de dotenv)
try {
  const envPath = path.resolve('.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2').trim();
    }
  }
} catch {}

const BASE = String(process.env.CEVEN_PARTNER_BASE_URL || '').trim().replace(/\/+$/, '');
const API_KEY = String(process.env.CEVEN_PARTNER_API_KEY || '').trim();
const SITE = String(process.env.CEVEN_SITE_URL || 'https://ceven-cftv-matrix.pages.dev').trim().replace(/\/+$/, '');
const AUTH_KEY = String(process.env.MONITORIA_CRON_KEY || process.env.EVO_KEY || '').trim();

if (!BASE || !API_KEY) {
  console.error('ERRO: CEVEN_PARTNER_BASE_URL e CEVEN_PARTNER_API_KEY obrigatorios');
  process.exit(1);
}

const FILIAIS = ['TBL', 'TPH', 'TCV', 'ABC', 'TCA', 'MCD', 'TCG', 'API', 'TBE', 'TPA', 'TSJ'];
const argFil = (process.argv.find((a) => a.startsWith('--filial=')) || '').split('=')[1];
const alvos = argFil ? [argFil.toUpperCase()] : FILIAIS;
const DRY_RUN = process.argv.includes('--dry-run');
const corte90d = new Date(Date.now() - 90 * 86400e3).toISOString().slice(0, 10);

const normCnpj = (c) => String(c || '').replace(/\D/g, '');
const s200 = (v, n = 120) => (v == null ? null : String(v).slice(0, n));

async function getToken() {
  const r = await fetch(`${BASE}/api/partner/token`, {
    method: 'POST',
    headers: { 'X-Api-Key': API_KEY, Accept: 'application/json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error('token HTTP ' + r.status);
  const j = await r.json();
  if (!j.access_token) throw new Error('token ausente');
  return j.access_token;
}

async function postCron(payload) {
  if (DRY_RUN) return { ok: true, dry_run: true };
  if (!AUTH_KEY) throw new Error('MONITORIA_CRON_KEY ou EVO_KEY obrigatorio para enviar ao D1');
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.MONITORIA_CRON_KEY) headers['x-chave'] = process.env.MONITORIA_CRON_KEY;
  else headers['X-Evo-Key'] = process.env.EVO_KEY;

  const r = await fetch(`${SITE}/api/cron-ceven-partner`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error(`POST /api/cron-ceven-partner HTTP ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return r.json();
}

const token = await getToken();
let totBruto = 0, totAgg = 0, tot90d = 0;

for (const sig of alvos) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}/api/partner/dados?bloco=historico_compras&filial=${sig}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(90000),
  });
  if (!r.ok) throw new Error(`${sig} HTTP ${r.status}`);
  const j = await r.json();
  const arr = Array.isArray(j.dados) ? j.dados : [];

  const aggMap = new Map();
  const q90 = [];

  for (const x of arr) {
    const dia = String(x.data || '').slice(0, 10);
    if (!dia) continue;
    const ped = String(x.numero_pedido || '').trim();
    const cod = String(x.codigo_produto || '').trim();
    if (!ped || !cod) continue;
    const cn = normCnpj(x.cnpj);
    const forn = s200(x.fornecedor || 'OUTROS', 120);
    const qtd = Number(x.quantidade) || 0;
    const val = Number(x.valor) || 0;

    if (dia >= corte90d) {
      q90.push({
        filial: sig,
        dia,
        numero_pedido: ped,
        codigo_produto: cod,
        vendedor_id: x.vendedor_id != null ? String(x.vendedor_id) : null,
        codigo_cliente: x.codigo_cliente != null ? String(x.codigo_cliente) : null,
        cnpj: cn || null,
        fornecedor: forn,
        quantidade: qtd,
        valor: val,
        numero_nota: x.numero_nota || null,
      });
    }

    if (cn) {
      const mes = dia.slice(0, 7);
      const ka = `${mes}|${sig}|${cn}|${forn}`;
      let a = aggMap.get(ka);
      if (!a) {
        a = {
          mes,
          filial: sig,
          cnpj: cn,
          fornecedor: forn,
          vendedor_id: x.vendedor_id != null ? String(x.vendedor_id) : null,
          codigo_cliente: x.codigo_cliente != null ? String(x.codigo_cliente) : null,
          peds: new Set(),
          skus: new Set(),
          quantidade: 0,
          valor: 0,
          ultima_compra: dia,
        };
        aggMap.set(ka, a);
      }
      a.peds.add(ped);
      a.skus.add(cod);
      a.quantidade += qtd;
      a.valor += val;
      if (dia > a.ultima_compra) a.ultima_compra = dia;
    }
  }

  const aggLinhas = [...aggMap.values()].map((a) => ({
    mes: a.mes,
    filial: a.filial,
    cnpj: a.cnpj,
    fornecedor: a.fornecedor,
    vendedor_id: a.vendedor_id,
    codigo_cliente: a.codigo_cliente,
    qtd_pedidos: a.peds.size,
    qtd_skus: a.skus.size,
    quantidade: Math.round(a.quantidade * 100) / 100,
    valor: Math.round(a.valor * 100) / 100,
    ultima_compra: a.ultima_compra,
  }));

  for (let i = 0; i < aggLinhas.length; i += 250) {
    await postCron({ tipo: 'hist_agg', linhas: aggLinhas.slice(i, i + 250) });
  }
  for (let i = 0; i < q90.length; i += 300) {
    await postCron({ tipo: 'hist_90d', linhas: q90.slice(i, i + 300) });
  }
  await postCron({ tipo: 'cursor', bloco: 'historico_compras', filial: sig, desde: j.gerado_em || new Date().toISOString(), linhas: arr.length, duracao_ms: Date.now() - t0 });

  totBruto += arr.length;
  totAgg += aggLinhas.length;
  tot90d += q90.length;
  console.log(`${sig}: ${arr.length} brutos -> ${aggLinhas.length} agregados_12m, ${q90.length} quentes_90d (${Date.now() - t0}ms)${DRY_RUN ? ' [DRY_RUN]' : ''}`);
}

console.log(`BACKFILL_CONCLUIDO brutos=${totBruto} agregados_12m=${totAgg} quentes_90d=${tot90d}`);
