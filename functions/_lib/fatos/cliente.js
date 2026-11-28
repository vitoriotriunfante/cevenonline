// =========================================================================
// FATOS · functions/_lib/fatos/cliente.js
// O QUE É: Visão 360° e histórico de 12 meses do cliente (Tri-Fonte).
//   Merge de Clube Carteira (GPS, comprador, telefone, dias sem visita),
//   CEVEN Partner API Carteira + Histórico 12m por fornecedor, e GEROT Mês.
// =========================================================================
import { hojeBRT } from './dias.js';

const normCnpj = (c) => String(c || '').replace(/\D/g, '');

async function allSeguro(db, sql, ...binds) {
  try {
    const { results } = await db.prepare(sql).bind(...binds).all();
    return results || [];
  } catch {
    return [];
  }
}

export async function buscarClienteUnificado(db, { filial = null, cnpj = null, codigo = null, termo = null, mes = hojeBRT().slice(0, 7) } = {}) {
  if (!db) return null;
  const f = filial ? String(filial).toUpperCase().slice(0, 3) : null;
  const cn = normCnpj(cnpj);
  const cod = codigo ? String(codigo).trim() : null;
  const lk = termo ? `%${String(termo).trim().toUpperCase()}%` : null;

  const whereClube = [];
  const bindClube = [];
  if (f) { whereClube.push('UPPER(filial) = ?'); bindClube.push(f); }
  if (cn) { whereClube.push("REPLACE(REPLACE(REPLACE(cnpj,'.',''),'/',''),'-','') = ?"); bindClube.push(cn); }
  else if (cod) { whereClube.push('cliente = ?'); bindClube.push(cod); }
  else if (lk) { whereClube.push('(UPPER(fantasia) LIKE ? OR UPPER(razao) LIKE ?)'); bindClube.push(lk, lk); }

  if (!whereClube.length) return [];

  const [clRows, partRows, gerRows] = await Promise.all([
    allSeguro(
      db,
      `SELECT UPPER(filial) AS filial, rca, cliente, cnpj, razao, fantasia, atividade_comercial, cidade, bairro, endereco, latitude, longitude, comprador, telefone, frequencia, visita, dias_sem_visita, status
         FROM clube_carteira_cliente
        WHERE ${whereClube.join(' AND ')}
        LIMIT 25`,
      ...bindClube
    ),
    cn || cod
      ? allSeguro(
          db,
          `SELECT UPPER(filial) AS filial, codigo_cliente AS cliente, cnpj, razao_social AS razao, fantasia, vendedor_id AS rca, cidade, uf, latitude, longitude, segmento, data_ultima_compra, ativo
             FROM ceven_api_carteira
            WHERE ${f ? 'UPPER(filial) = ? AND ' : ''}${cn ? 'cnpj = ?' : 'codigo_cliente = ?'}
            LIMIT 25`,
          ...(f ? [f, cn || cod] : [cn || cod])
        )
      : Promise.resolve([]),
    cn || cod || lk
      ? allSeguro(
          db,
          `SELECT UPPER(filial) AS filial, rca, cliente, cnpj, COALESCE(fat_liq, json_extract(dados, '$."Faturado líquido (R$)"')) AS fat, COALESCE(carteira, json_extract(dados, '$."Carteira pendente (R$)"')) AS cart, json_extract(dados, '$."Última compra"') AS ultima_compra
             FROM gerot_cliente_mes
            WHERE mes = ?${f ? ' AND UPPER(filial) = ?' : ''}
              AND ${cn ? "REPLACE(REPLACE(REPLACE(cnpj,'.',''),'/',''),'-','') = ?" : cod ? 'cliente = ?' : 'UPPER(cliente) LIKE ?'}
            LIMIT 25`,
          ...(f ? [mes, f, cn || cod || lk] : [mes, cn || cod || lk])
        )
      : Promise.resolve([]),
  ]);

  const mapa = new Map();
  const key = (r) => `${r.filial}|${normCnpj(r.cnpj) || r.cliente}`;

  for (const r of partRows) {
    mapa.set(key(r), {
      filial: r.filial,
      codigo_cliente: r.cliente,
      cnpj: normCnpj(r.cnpj) || null,
      razao: r.razao || null,
      fantasia: r.fantasia || null,
      rca: r.rca || null,
      cidade: r.cidade || null,
      latitude: r.latitude ?? null,
      longitude: r.longitude ?? null,
      segmento: r.segmento || null,
      ultima_compra: r.data_ultima_compra || null,
      ativo: r.ativo !== 0,
      fontes: ['partner'],
    });
  }

  for (const r of clRows) {
    const k = key(r);
    const cur = mapa.get(k) || { filial: r.filial, codigo_cliente: r.cliente, cnpj: normCnpj(r.cnpj) || null, fontes: [] };
    cur.razao = r.razao || cur.razao || null;
    cur.fantasia = r.fantasia || cur.fantasia || null;
    cur.rca = r.rca || cur.rca || null;
    cur.atividade_comercial = r.atividade_comercial || cur.segmento || null;
    cur.cidade = r.cidade || cur.cidade || null;
    cur.bairro = r.bairro || null;
    cur.endereco = r.endereco || null;
    cur.latitude = r.latitude ?? cur.latitude ?? null;
    cur.longitude = r.longitude ?? cur.longitude ?? null;
    cur.comprador = r.comprador || null;
    cur.telefone = r.telefone || null;
    cur.frequencia = r.frequencia || null;
    cur.visita = r.visita || null;
    cur.dias_sem_visita = r.dias_sem_visita ?? null;
    cur.status_clube = r.status || null;
    if (!cur.fontes.includes('clube')) cur.fontes.push('clube');
    mapa.set(k, cur);
  }

  for (const r of gerRows) {
    const k = key(r);
    const cur = mapa.get(k) || { filial: r.filial, codigo_cliente: r.cliente, cnpj: normCnpj(r.cnpj) || null, fontes: [] };
    cur.fat_mes = (Number(cur.fat_mes) || 0) + (Number(r.fat) || 0);
    cur.cart_mes = (Number(cur.cart_mes) || 0) + (Number(r.cart) || 0);
    if (!cur.ultima_compra && r.ultima_compra) cur.ultima_compra = String(r.ultima_compra).slice(0, 10);
    if (!cur.fontes.includes('gerot')) cur.fontes.push('gerot');
    mapa.set(k, cur);
  }

  return [...mapa.values()];
}

export async function historico12mCliente(db, { filial = null, cnpj = null, codigo = null, hoje = hojeBRT() } = {}) {
  if (!db) return null;
  const f = filial ? String(filial).toUpperCase().slice(0, 3) : null;
  let cn = normCnpj(cnpj);

  if (!cn && codigo) {
    const cli = await buscarClienteUnificado(db, { filial: f, codigo });
    if (cli && cli.length && cli[0].cnpj) cn = normCnpj(cli[0].cnpj);
  }
  if (!cn) return { erro: 'cnpj nao encontrado', fornecedores: [], parou_de_comprar: [] };

  const corte60 = new Date(Date.parse(hoje + 'T12:00:00Z') - 60 * 86400e3).toISOString().slice(0, 10);
  const rows = await allSeguro(
    db,
    `SELECT mes, filial, fornecedor, SUM(qtd_pedidos) AS qtd_pedidos, MAX(qtd_skus) AS qtd_skus,
            SUM(quantidade) AS quantidade, SUM(valor) AS valor, MAX(ultima_compra) AS ultima_compra
       FROM ceven_api_hist_cliente_forn_mes
      WHERE cnpj = ?${f ? ' AND UPPER(filial) = ?' : ''}
      GROUP BY mes, filial, fornecedor
      ORDER BY mes DESC, valor DESC`,
    ...(f ? [cn, f] : [cn])
  );

  const porForn = new Map();
  const porMes = new Map();
  for (const r of rows) {
    const m = porMes.get(r.mes) || { mes: r.mes, valor: 0, qtd_pedidos: 0 };
    m.valor += Number(r.valor) || 0;
    m.qtd_pedidos += Number(r.qtd_pedidos) || 0;
    porMes.set(r.mes, m);

    const fn = String(r.fornecedor || 'OUTROS');
    const e = porForn.get(fn) || { fornecedor: fn, valor_12m: 0, meses_ativos: 0, qtd_pedidos: 0, ultima_compra: null };
    e.valor_12m += Number(r.valor) || 0;
    e.meses_ativos++;
    e.qtd_pedidos += Number(r.qtd_pedidos) || 0;
    if (!e.ultima_compra || (r.ultima_compra && r.ultima_compra > e.ultima_compra)) e.ultima_compra = r.ultima_compra;
    porForn.set(fn, e);
  }

  const fornecedores = [...porForn.values()]
    .map((x) => ({ ...x, valor_12m: Math.round(x.valor_12m * 100) / 100 }))
    .sort((a, b) => b.valor_12m - a.valor_12m);

  const parou_de_comprar = fornecedores.filter(
    (x) => x.ultima_compra && x.ultima_compra < corte60 && (x.meses_ativos >= 2 || x.valor_12m >= 300)
  );

  return {
    cnpj: cn,
    filial: f,
    meses: [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes)),
    fornecedores,
    parou_de_comprar,
  };
}
