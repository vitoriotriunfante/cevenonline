/**
 * FICHA DO ARQUIVO: analises/gerar_dados_mix.js
 * O QUE É: base do acompanhamento do +MIX (Vitório, 20/10/2026: "preciso de dados, fatos e análises para provar que vendedores que usam a ferramenta
 *          têm mais mix, fidelizam melhor o cliente... e se não for, talvez mudar a estratégia"). Dados ATÉ ONTEM (não é ao vivo).
 * COMO:
 *   1) Equipe de VAREJO = Gestão de Equipe (/api/tv-mostra, canais VJ, FARMA, PET VJ, ESP).
 *   2) Pedidos do mês e dos 90 dias anteriores = banco do Drive (analises/pedidos_historico_ceven.db), item a item.
 *   3) Recomendação do +MIX de cada cliente positivado no mês = o MESMO cálculo do app (/mixapi/mix/gap): universo = carteira do vendedor
 *      (roteiro do mês) num raio de 3 km, no mínimo os 8 mais próximos. Guarda a resposta inteira em analises/mix_gap_hist.db (vai para o Drive).
 *   4) "USOU O +MIX" = o cliente comprou no mês um produto NOVO para ele (não comprou nos 60 dias antes do mês) que ESTÁ na recomendação do +MIX dele.
 *   5) Compara os vendedores por faixa de uso: mix por cliente, SKUs novos, recompra (fidelização), dobradinha das quinzenas, faturado por cliente.
 *   6) Estudo das quinzenas: nos clientes que compraram nas duas quinzenas, quanto do pedido da 2ª é produto novo em relação à 1ª.
 * ESCREVE: public/dados_mix.json (lido pela tela /mix via GitHub) + analises/mix_gap_hist.db (histórico completo das recomendações).
 * RESSALVA (escrita no próprio JSON): a recomendação é buscada hoje (o CEVEN calcula na hora); para o passado ela é uma aproximação.
 * Uso: node --require ./pipeline/ceven_header.js analises/gerar_dados_mix.js [AAAA-MM]
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const CEVEN = 'https://ceven.drivetriunfante-locomotiva.com.br';
const SITE = 'https://ceven-cftv-matrix.pages.dev';
const FILIAIS = ['TBL', 'TPH', 'TCV', 'ABC', 'TCA', 'MCD', 'TCG', 'API', 'TBE', 'TPA', 'TSJ'];
const CF_TOKEN = process.env.CF_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN || '';
const CF_ACC = process.env.CLOUDFLARE_ACCOUNT_ID || 'bd949e0c32a033372ff64b74521e2fe1';
const CF_D1 = process.env.CEVEN_D1_ID || '6112e60c-3546-41dd-aae1-ef44958596b7';
const INICIO_REAL = '2026-10-21';   // primeiro dia com a lista gravada ANTES das visitas
const hojeSP = require('../public/regras.js').hojeSP();
const MES = process.argv[2] || hojeSP.slice(0, 7);
const ehMesAtual = MES === hojeSP.slice(0, 7);
const SUF = ehMesAtual ? '' : '_' + MES;
const fimMes = new Date(Date.UTC(Number(MES.slice(0, 4)), Number(MES.slice(5, 7)), 0)).toISOString().slice(0, 10);
const ATE = (() => {
  if (!ehMesAtual) return fimMes;
  const d = new Date(hojeSP + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1);
  const o = d.toISOString().slice(0, 10);
  return o.slice(0, 7) === MES ? o : hojeSP;
})();   // dia 1: hoje, nunca o dia 31 (01/11/2026: 'ate 2026-11-31' deixava entrar pedido com data futura)
const INI = `${MES}-01`;
// PRODUTO NOVO = nao comprou nos 60 dias antes do mes (Vitorio, 20/10/2026: "produto tem que ser recomprado a cada 60 dias no maximo; 90 dias ja e galinha morta")
const ANTES = (() => { const d = new Date(INI + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 60); return d.toISOString().slice(0, 10); })();
const VAREJO = require('../public/regras.js').CANAIS_VAREJO; // regras unicas
// industria de cada produto (catalogo da Relacao de itens por filial) para comparar PORTFOLIO POR INDUSTRIA entre vendedores
// ATIVIDADE DO CLIENTE (cadastro do CEVEN: A02 Padarias, A14 Mercearias, A33 Mercados, A40 Lanchonetes...) para provar se dois vendedores atendem o mesmo perfil (20/10/2026)
const ATV = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'atividade_por_cnpj.json'), 'utf8')); } catch (e) { return { nomes: {}, cnpj: {} }; } })();
// TIPO DE CLIENTE: pelo arquivo (nome no cadastro de 12/09); cliente novo, que nao esta no arquivo, e classificado pelo nome que vem do CEVEN (22/10/2026: "o que e cliente sem cadastro?")
const NOMECLI = new Map();
const TIPOS_NOME = [['Farmácia', /FARMAC|DROGA|MEDICAMENT/], ['Padaria', /PANIFIC|PADARIA|CONFEITAR|\bPAO\b|PAES/], ['Posto / conveniência', /\bPOSTO|COMBUST|CONVENIENC/],
  ['Pet / agropecuária', /\bPET\b|RACO|AGROPEC|AVIARIO|VETERIN/], ['Bar / lanchonete / restaurante', /LANCHON|LANCHES|RESTAUR|\bBAR\b|CHURRASC|PIZZAR|HOTEL|CAFE|BEER|CHOPP|BEBIDAS/],
  ['Supermercado', /SUPERMERC|\bSUPER\b|HIPER/], ['Mercado / mercearia', /MERCAD|MERCEAR|MINIMERC|EMPORIO|ARMAZEM|SACOLAO|HORTIFRUT|ACOUGUE|CARNES/],
  ['Distribuidora / atacado', /DISTRIBU|ATACAD/], ['Utilidades / loja', /UTILIDAD|PAPELAR|PRESENTE|\bLOJA|BAZAR|EMBALAG|VAREJO/]];
const atv = (cnpj) => { if (ATV.cnpj[cnpj]) return ATV.cnpj[cnpj]; const n = String(NOMECLI.get(cnpj) || '').toUpperCase(); if (!n) return 'Outros'; const t = TIPOS_NOME.find(([, r]) => r.test(n)); return t ? t[0] : 'Outros'; };
const IND = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'catalogo_industrias.json'), 'utf8')).i || {}; } catch (e) { return {}; } })();
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, opts = {}, tent = 4) {
  for (let t = 1; t <= tent; t++) {
    try {
      const r = await fetch(url, { ...opts, headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json', ...(opts.headers || {}) }, signal: AbortSignal.timeout(45000) });
      if (r.status === 429) { await espera(((Number(r.headers.get('x-ratelimit-reset')) || 20) + 2) * 1000); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { await espera(2000 * t); }
  }
  return null;
}
async function d1Query(sql, params = [], tent = 4) {
  if (!CF_TOKEN) throw new Error('CF_API_TOKEN / CLOUDFLARE_API_TOKEN ausente no ambiente');
  const url = `https://api.cloudflare.com/client/v4/accounts/${CF_ACC}/d1/database/${CF_D1}/query`;
  for (let t = 1; t <= tent; t++) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${CF_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql, params }),
        signal: AbortSignal.timeout(45000)
      });
      const txt = await r.text();
      if (!r.ok) throw new Error(`D1 HTTP ${r.status}: ${txt.slice(0, 160)}`);
      const j = JSON.parse(txt);
      if (!j.success || !j.result || !j.result[0]) throw new Error('D1 query falhou: ' + txt.slice(0, 160));
      return j.result[0].results || [];
    } catch (e) {
      if (t === tent) throw e;
      await espera(2500 * t);
    }
  }
  return [];
}
function janelasDatas(de, ate, passoDias = 15) {
  const out = [];
  let cur = new Date(de + 'T12:00:00Z');
  const fim = new Date(ate + 'T12:00:00Z');
  while (cur <= fim) {
    const ini = cur.toISOString().slice(0, 10);
    const d2 = new Date(cur); d2.setUTCDate(d2.getUTCDate() + passoDias - 1);
    const f = d2 <= fim ? d2.toISOString().slice(0, 10) : ate;
    out.push([ini, f]);
    cur.setUTCDate(cur.getUTCDate() + passoDias);
  }
  return out;
}
const coordOk = (la, lo) => la != null && lo != null && !isNaN(la) && !isNaN(lo) && la >= -35 && la <= 6 && lo >= -75 && lo <= -30;
function calcTempoVisita(ci, co) {
  if (!ci || !co) return '';
  const parse = (s) => { const m = /^(\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s).trim()); return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0)) : null; };
  const a = parse(ci), b = parse(co);
  if (a == null || b == null || b < a) return '';
  const d = b - a;
  return String(Math.floor(d / 60)).padStart(2, '0') + ':' + String(d % 60).padStart(2, '0');
}
const dist = (a, b, c, d) => { const R = 6371, x = (c - a) * Math.PI / 180, y = (d - b) * Math.PI / 180, h = Math.sin(x / 2) ** 2 + Math.cos(a * Math.PI / 180) * Math.cos(c * Math.PI / 180) * Math.sin(y / 2) ** 2; return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)); };
const so = (x) => String(x || '').replace(/\D/g, '');
const media = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
function corr(a, b) {
  { const ok = a.map((x, i) => x != null && b[i] != null && !isNaN(x) && !isNaN(b[i])); a = a.filter((_, i) => ok[i]); b = b.filter((_, i) => ok[i]); }
  const n = a.length; if (n < 3) return null;
  const ma = media(a), mb = media(b);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? r2(num / Math.sqrt(da * db)) : null;
}

async function main() {
  console.log(`+MIX: mês ${MES} (${INI} a ${ATE}); histórico desde ${ANTES}`);
  // 1) equipe de varejo
  const eq = await getJson(`${SITE}/api/tv-mostra`);
  if (!eq || !eq.filiais) throw new Error('sem a Gestão de Equipe');
  const vend = new Map();
  for (const [k, lst] of Object.entries(eq.filiais)) for (const v of lst) if (VAREJO.includes(String(v.canal || '').toUpperCase())) vend.set(`${k.split('_')[0].toUpperCase()}|${v.rca}`, { filial: k.split('_')[0].toUpperCase(), rca: String(v.rca), nome: v.nome, supervisor: v.supervisor || '', mostra: v.mostra !== false, canal: String(v.canal || '').toUpperCase() });
  console.log(`vendedores de varejo: ${vend.size}`);

  // 1b) RESULTADO DE CADA VENDEDOR (Vitorio, 20/10/2026: "verificar se quem usa bate a meta... ganha mais dinheiro e tudo mais"):
  //     % da meta de faturamento e positivacao (GEROT oficial no D1: gerot_vendedor_mes) e Liga (pontos, aproveitamento, gols).
  const res = new Map();
  const gvm = await d1Query(
    `SELECT filial, CAST(COALESCE(rca_int, CAST(rca AS INTEGER)) AS TEXT) rca,
            SUM(COALESCE(fat_liq, 0)) fat, SUM(COALESCE(carteira, 0)) pend,
            SUM(COALESCE(meta, 0)) meta, SUM(COALESCE(pos, 0)) pos_real, SUM(COALESCE(meta_pos, 0)) pos_meta
     FROM gerot_vendedor_mes WHERE mes = ? GROUP BY filial, COALESCE(rca_int, CAST(rca AS INTEGER))`,
    [MES]
  );
  for (const x of gvm) {
    const f = String(x.filial || '').toUpperCase(), r = String(x.rca || '');
    if (!f || !r) continue;
    res.set(`${f}|${r}`, { meta: Number(x.meta) || 0, fat_pend: (Number(x.fat) || 0) + (Number(x.pend) || 0), pos_meta: Number(x.pos_meta) || 0, pos_real: Number(x.pos_real) || 0 });
  }
  const inc = MES === '2026-10' ? await getJson(`${SITE}/api/incentivo-outubro`) : null;
  for (const x of (inc && inc.vendedores) || []) { const k = `${String(x.filial).toUpperCase()}|${x.rca}`; const o = res.get(k) || {}; o.inc_pct = Number(x.pct); o.premio_g1 = !!x.g1; o.premio_g2 = !!x.g2; res.set(k, o); }
  const liga = await getJson('https://raw.githubusercontent.com/vitoriotriunfante/cevenonline/main/public/dados_brasileirao.json');
  for (const x of (liga && liga.vendedores) || []) { const k = `${String(x.filial).toUpperCase()}|${x.rca}`; const o = res.get(k) || {}; o.liga_pts = Number(x.pts_tabela) || 0; o.liga_aprov = Number(x.aprov) || 0; o.liga_gols = Number(x.gp) || 0; res.set(k, o); }
  console.log(`resultados por vendedor (GEROT D1 ${MES}): ${res.size} (liga ${((liga && liga.vendedores) || []).length})`);

  // 1c) CLIQUES REAIS NO +MIX (CEVEN Admin /api/admin/acessos-mix -> ceven_admin_acessos_mix_dia / _resumo)
  const cliquesMes = new Map(), cliquesTot = new Map();
  let acessosMixOk = false;
  try {
    const ateCliques = MES === hojeSP.slice(0, 7) ? hojeSP : ATE;
    const rowsDia = await d1Query(
      `SELECT filial, CAST(rca AS TEXT) rca, COUNT(DISTINCT dia) dias_mes, SUM(COALESCE(qtd_mix, 0)) cliques_mes, MAX(dia) ult_mes
       FROM ceven_admin_acessos_mix_dia WHERE dia >= ? AND dia <= ? GROUP BY filial, rca`,
      [INI, ateCliques]
    );
    for (const x of rowsDia) {
      const f = String(x.filial || '').toUpperCase();
      const r = /^\d+$/.test(String(x.rca || '').trim()) ? String(Number(x.rca)) : String(x.rca || '').trim();
      if (!f || !r) continue;
      cliquesMes.set(`${f}|${r}`, { dias_mes: Number(x.dias_mes) || 0, cliques_mes: Number(x.cliques_mes) || 0, ult_mes: x.ult_mes || null });
    }
    const rowsRes = await d1Query(
      `SELECT filial, CAST(rca AS TEXT) rca, dias, total_mix, media_mix, ultimo_acesso FROM ceven_admin_acessos_mix_resumo`
    );
    for (const x of rowsRes) {
      const f = String(x.filial || '').toUpperCase();
      const r = /^\d+$/.test(String(x.rca || '').trim()) ? String(Number(x.rca)) : String(x.rca || '').trim();
      if (!f || !r) continue;
      cliquesTot.set(`${f}|${r}`, { dias: Number(x.dias) || 0, total_mix: Number(x.total_mix) || 0, media_mix: Number(x.media_mix) || 0, ultimo_acesso: x.ultimo_acesso || null });
    }
    acessosMixOk = rowsDia.length > 0 || rowsRes.length > 0;
    console.log(`acessos +MIX Admin (D1): ${cliquesMes.size} vendedores clicaram no mês (${MES}), ${cliquesTot.size} no histórico`);
  } catch (e) { console.log(`aviso acessos +MIX Admin (D1): ${e.message}`); }

  // 2) pedidos e itens: fonte principal = D1 (ceven_api_pedidos + ceven_api_pedidos_itens); complemento historico = SQLite do Drive (para datas anteriores ao D1)
  const mesAnt = (() => { const d = new Date(INI + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
  const iniAnt = (() => { const d = new Date(INI + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); })();
  const fimAnt = (() => { const d = new Date(INI + 'T12:00:00Z'); d.setUTCDate(0); return d.toISOString().slice(0, 10); })();
  const deBusca = ANTES < iniAnt ? ANTES : iniAnt;

  const itensUnicos = new Map(); // f|ped|cod -> row
  const dbPath = path.join(__dirname, 'pedidos_historico_ceven.db');
  if (fs.existsSync(dbPath)) {
    try {
      const db = new Database(dbPath, { readonly: true });
      const rowsDb = db.prepare(`SELECT ph.filial_sigla f, CAST(ph.rca_id AS TEXT) r, CAST(ph.id_cliente AS TEXT) c, ph.cnpj_cliente cnpj, ph.nome_cliente nome, substr(ph.data_pedido,1,10) d, CAST(ph.num_pedido AS TEXT) p, CAST(i.codprod AS TEXT) cod, i.descricao des, '' forn, i.quantidade q, i.valor_total v
        FROM pedidos_historico ph JOIN pedidos_historico_itens i ON i.chave_pedido = ph.chave
        WHERE i.tipo_registro = 'VENDA' AND i.codprod <> '12229' AND i.codprod <> '' AND COALESCE(ph.status_pedido, '') NOT LIKE '%CANCEL%' AND substr(ph.data_pedido,1,10) >= ? AND substr(ph.data_pedido,1,10) <= ?`).all(deBusca, ATE);
      db.close();
      for (const x of rowsDb) itensUnicos.set(`${x.f}|${x.p}|${x.cod}`, x);
      console.log(`pedidos SQLite Drive (${deBusca}..${ATE}): ${rowsDb.length} itens`);
    } catch (e) { console.log(`aviso SQLite Drive ignorado: ${e.message}`); }
  }

  let itensD1Count = 0;
  for (const f of FILIAIS) {
    for (const [jIni, jFim] of janelasDatas(deBusca, ATE, 15)) {
      const rowsD1 = await d1Query(
        `SELECT p.filial f, CAST(p.vendedor_id AS TEXT) r, CAST(p.codigo_cliente AS TEXT) c,
                p.cnpj cnpj, COALESCE(NULLIF(c.fantasia,''), NULLIF(c.razao_social,''), '') nome,
                p.dia d, CAST(p.numero AS TEXT) p, CAST(i.codigo_produto AS TEXT) cod,
                i.descricao des, i.fornecedor forn,
                COALESCE(i.qt_faturada, i.qt_pedida, 0) q, COALESCE(i.valor, 0) v
         FROM ceven_api_pedidos p
         JOIN ceven_api_pedidos_itens i ON i.filial = p.filial AND i.numero = p.numero
         LEFT JOIN ceven_api_carteira c ON c.filial = p.filial AND c.codigo_cliente = p.codigo_cliente
         WHERE p.filial = ? AND p.dia >= ? AND p.dia <= ?
           AND COALESCE(p.status, '') NOT LIKE '%CANCEL%'
           AND i.codigo_produto != '12229' AND i.codigo_produto != ''`,
        [f, jIni, jFim]
      );
      for (const x of rowsD1) { itensUnicos.set(`${x.f}|${x.p}|${x.cod}`, x); itensD1Count++; }
    }
  }
  let itensHistD1 = 0;
  try {
    for (const f of FILIAIS) {
      for (const [jIni, jFim] of janelasDatas(deBusca, ATE, 15)) {
        const rowsH = await d1Query(
          `SELECT h.filial f, CAST(h.vendedor_id AS TEXT) r, CAST(h.codigo_cliente AS TEXT) c,
                  h.cnpj cnpj, COALESCE(NULLIF(c.fantasia,''), NULLIF(c.razao_social,''), '') nome,
                  h.dia d, CAST(h.numero_pedido AS TEXT) p, CAST(h.codigo_produto AS TEXT) cod,
                  '' des, COALESCE(h.fornecedor,'') forn, COALESCE(h.quantidade, 0) q, COALESCE(h.valor, 0) v
           FROM ceven_api_historico_compras h
           LEFT JOIN ceven_api_carteira c ON c.filial = h.filial AND c.codigo_cliente = h.codigo_cliente
           WHERE h.filial = ? AND h.dia >= ? AND h.dia <= ?
             AND h.codigo_produto != '12229' AND h.codigo_produto != ''`,
          [f, jIni, jFim]
        );
        for (const x of rowsH) {
          const kh = `${x.f}|${x.p}|${x.cod}`;
          if (!itensUnicos.has(kh)) { itensUnicos.set(kh, x); itensHistD1++; }
        }
      }
    }
  } catch (e) { console.log(`aviso ceven_api_historico_compras: ${e.message}`); }
  console.log(`pedidos D1 Partner API (${deBusca}..${ATE}): ${itensD1Count} itens (+${itensHistD1} hist_compras) -> total unicos: ${itensUnicos.size}`);

  const linhas = [...itensUnicos.values()];
  const nomeProd = new Map();
  const cli = new Map();   // filial|cliente -> {rca, cnpj, nome, mes:{q1:Set,q2:Set, peds:Set, valor, skusPed: Map(p->Set)}, antes:Set, antesMes:Set(mes anterior)}
  const rowsMes = [], rowsAnt = [];
  for (const x of linhas) {
    const cod = String(x.cod);
    if (x.forn && !IND[cod]) IND[cod] = String(x.forn);
    if (x.d >= INI && x.d <= ATE) rowsMes.push(x);
    else if (x.d >= iniAnt && x.d <= fimAnt) rowsAnt.push(x);
    if (x.d < ANTES || x.d > ATE) continue;
    const k = x.f + '|' + x.c;
    let o = cli.get(k);
    if (!o) cli.set(k, (o = { filial: x.f, id: String(x.c), rca: null, cnpj: so(x.cnpj), nome: x.nome, q1: new Set(), q2: new Set(), peds: new Set(), pedsQ: { q1: new Set(), q2: new Set() }, valor: 0, antes: new Set(), comprouMesAnt: false, skusPed: new Map() }));
    nomeProd.set(cod, x.des); if (x.nome && so(x.cnpj).length === 14 && !NOMECLI.has(so(x.cnpj))) NOMECLI.set(so(x.cnpj), x.nome);
    if (x.d >= INI) {
      o.rca = x.r; if (!o.cnpj) o.cnpj = so(x.cnpj); if (!o.nome && x.nome) o.nome = x.nome;
      const q = Number(x.d.slice(8, 10)) <= 15 ? 'q1' : 'q2';
      o[q].add(cod); o.peds.add(x.p); o.pedsQ[q].add(x.p); o.dPed = o.dPed || new Map(); o.dPed.set(x.p, x.d); o.valor += Number(x.v) || 0; o.vsku = o.vsku || new Map(); o.vsku.set(cod, (o.vsku.get(cod) || 0) + (Number(x.v) || 0));
      if (!o.skusPed.has(x.p)) o.skusPed.set(x.p, new Set()); o.skusPed.get(x.p).add(cod);
    } else { o.antes.add(cod); o.antesD = o.antesD || new Map(); if ((o.antesD.get(cod) || '') < x.d) o.antesD.set(cod, x.d); if (x.d.slice(0, 7) === mesAnt) o.comprouMesAnt = true; }
  }
  // Recompra oficial via GEROT (cobre 100% do mes anterior mesmo quando ha janela entre Drive e D1)
  try {
    const gcmAnt = await d1Query(`SELECT DISTINCT filial, cnpj FROM gerot_cliente_mes WHERE mes = ? AND length(cnpj) >= 14`, [mesAnt]);
    const setAnt = new Set(gcmAnt.map((g) => `${String(g.filial || '').toUpperCase()}|${so(g.cnpj)}`));
    for (const o of cli.values()) if (o.cnpj && setAnt.has(`${o.filial}|${o.cnpj}`)) o.comprouMesAnt = true;
    console.log(`recompra GEROT (${mesAnt}): ${setAnt.size} clientes no D1`);
  } catch (e) { console.log(`aviso gerot_cliente_mes: ${e.message}`); }

  const alvo = [...cli.values()].filter((o) => o.rca && vend.has(o.filial + '|' + o.rca) && o.cnpj.length === 14);
  console.log(`clientes positivados no mês por vendedores de varejo: ${alvo.length}`);

  // 3) carteira, coordenadas GPS e visitas via D1 (ceven_api_carteira + ceven_api_rota + ceven_api_visitas + ceven_gps_visita)
  const hist = new Database(path.join(__dirname, 'mix_gap_hist.db'));
  hist.exec('CREATE TABLE IF NOT EXISTS mix_gap (dia TEXT, filial TEXT, rca TEXT, cnpj TEXT, id_cliente TEXT, universo_json TEXT, resposta_json TEXT, PRIMARY KEY (dia, filial, cnpj))');
  // HORA DA CAPTURA (auditoria 22/10/2026: so o dia era gravado; sem a hora nao da para provar que a lista foi pega ANTES da visita)
  try { hist.exec('ALTER TABLE mix_gap ADD COLUMN capturado_em TEXT'); } catch (e) { /* coluna ja existe */ }
  const insH = hist.prepare('INSERT OR REPLACE INTO mix_gap (dia, filial, rca, cnpj, id_cliente, universo_json, resposta_json, capturado_em) VALUES (?,?,?,?,?,?,?,?)');
  const carteira = new Map(), infoCli = new Map(), geoCache = new Map();
  // Fallback GPS 1: snapshot historico 2026-10
  try {
    const d10 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'dados_mix_2026-10.json'), 'utf8'));
    for (const v of d10.vendedores || []) for (const p of v.pontos || []) {
      const la = Number(p[0]), lo = Number(p[1]), cn = so(p[3]);
      if (cn.length === 14 && coordOk(la, lo)) geoCache.set(`${v.filial}|${cn}`, { lat: la, lon: lo, nome: p[5] || '' });
    }
    console.log(`geoCache base 2026-10: ${geoCache.size} CNPJs`);
  } catch (e) { /* sem snapshot 2026-10 */ }

  const rotaIni = (() => { const d = new Date(hojeSP + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 35); return d.toISOString().slice(0, 10); })();
  const maxDiaRotaRow = await d1Query(`SELECT MAX(dia) d FROM ceven_api_rota WHERE dia <= ?`, [hojeSP]);
  const diaRotaHoje = (maxDiaRotaRow[0] && maxDiaRotaRow[0].d) || hojeSP;

  for (const f of FILIAIS) {
    const cartRows = await d1Query(
      `SELECT CAST(codigo_cliente AS TEXT) id, cnpj, COALESCE(NULLIF(fantasia,''), NULLIF(razao_social,''), '') nome, CAST(vendedor_id AS TEXT) rca, data_ultima_compra uc
       FROM ceven_api_carteira WHERE filial = ?`, [f]
    );
    const cliToCnpj = new Map();
    for (const c of cartRows) {
      const cn = so(c.cnpj);
      if (cn.length === 14) {
        cliToCnpj.set(String(c.id), cn);
        if (c.nome && !NOMECLI.has(cn)) NOMECLI.set(cn, c.nome);
        const k = f + '|' + cn;
        const x = infoCli.get(k) || { rca: String(c.rca || ''), uv: '', uh: '', um: '', pv: '', uc: '', ut: '', uo: '', nv: 0 };
        if (c.uc && String(c.uc).slice(0, 10) > x.uc) x.uc = String(c.uc).slice(0, 10);
        infoCli.set(k, x);
      }
    }
    // Fallback GPS 2: ceven_gps_visita
    const gpsRows = await d1Query(`SELECT CAST(cliente AS TEXT) id, cli_lat, cli_lon FROM ceven_gps_visita WHERE filial = ? AND cli_lat IS NOT NULL AND cli_lat != 0`, [f]);
    for (const g of gpsRows) {
      const cn = cliToCnpj.get(String(g.id));
      const la = Number(g.cli_lat), lo = Number(g.cli_lon);
      if (cn && coordOk(la, lo)) geoCache.set(`${f}|${cn}`, { ...(geoCache.get(`${f}|${cn}`) || {}), lat: la, lon: lo });
    }
    // Fallback GPS 3 + Visitas: ceven_api_visitas
    const visRows = await d1Query(
      `SELECT dia, CAST(vendedor_id AS TEXT) rca, CAST(codigo_cliente AS TEXT) id, status, checkin_horario ci, checkout_horario co, checkin_lat la, checkin_lng lo, motivo_nao_venda mot
       FROM ceven_api_visitas WHERE filial = ? AND dia >= ? AND dia <= ?`, [f, INI, ATE]
    );
    for (const v of visRows) {
      const cn = cliToCnpj.get(String(v.id));
      if (!cn) continue;
      if (coordOk(Number(v.la), Number(v.lo))) geoCache.set(`${f}|${cn}`, { ...(geoCache.get(`${f}|${cn}`) || {}), lat: Number(v.la), lon: Number(v.lo) });
      const k = f + '|' + cn, x = infoCli.get(k) || { rca: String(v.rca || ''), uv: '', uh: '', um: '', pv: '', uc: '', ut: '', uo: '', nv: 0 };
      const d = String(v.dia || '').slice(0, 10);
      const stTxt = v.status === 2 ? 'POSITIVADO' : v.status === 1 ? 'VISITADO' : v.status === 4 ? 'JUSTIFICADO' : 'AGENDADO';
      const feita = !!(v.ci || v.mot || v.status === 1 || v.status === 2);
      if (d && d <= hojeSP && feita) x.nv++;
      if (d && d <= hojeSP && feita && d >= x.uv) {
        x.uv = d; x.uh = v.ci || ''; x.um = v.mot || (v.ci ? '' : stTxt); x.uo = v.co || ''; x.ut = calcTempoVisita(v.ci, v.co);
      }
      infoCli.set(k, x);
    }
    // Fonte primaria GPS + Rota: ceven_api_rota
    const rotaRows = await d1Query(
      `SELECT dia, CAST(vendedor_id AS TEXT) rca, CAST(codigo_cliente AS TEXT) id, cnpj, fantasia nome, latitude la, longitude lo, data_ultima_compra uc
       FROM ceven_api_rota WHERE filial = ? AND dia >= ?`, [f, rotaIni]
    );
    for (const r of rotaRows) {
      const cn = so(r.cnpj) || cliToCnpj.get(String(r.id)) || '';
      if (cn.length !== 14) continue;
      cliToCnpj.set(String(r.id), cn);
      if (r.nome && !NOMECLI.has(cn)) NOMECLI.set(cn, r.nome);
      const la = Number(r.la), lo = Number(r.lo);
      if (coordOk(la, lo)) geoCache.set(`${f}|${cn}`, { lat: la, lon: lo, nome: r.nome || (geoCache.get(`${f}|${cn}`) || {}).nome || '' });
      const d = String(r.dia || '').slice(0, 10);
      const k = f + '|' + cn, x = infoCli.get(k) || { rca: String(r.rca || ''), uv: '', uh: '', um: '', pv: '', uc: '', ut: '', uo: '', nv: 0 };
      if (d && d > hojeSP && (!x.pv || d < x.pv)) x.pv = d;
      if (r.uc && String(r.uc).slice(0, 10) > x.uc) x.uc = String(r.uc).slice(0, 10);
      infoCli.set(k, x);

      const kr = `${f}|${r.rca}`;
      if (!vend.has(kr)) continue;
      const g = geoCache.get(`${f}|${cn}`);
      if (!g || !coordOk(g.lat, g.lon)) continue;
      const m = carteira.get(kr) || carteira.set(kr, new Map()).get(kr);
      const prev = m.get(cn);
      m.set(cn, { cnpj: cn, nome: r.nome || g.nome || (prev && prev.nome) || '', lat: g.lat, lon: g.lon, id: String(r.id || (prev && prev.id) || ''), hoje: (d === hojeSP || d === diaRotaHoje) || (prev && prev.hoje) || false });
    }
    // Completa carteira com os clientes da ceven_api_carteira que possuem GPS no geoCache
    for (const c of cartRows) {
      const kr = `${f}|${c.rca}`;
      if (!vend.has(kr)) continue;
      const cn = so(c.cnpj);
      if (cn.length !== 14) continue;
      const g = geoCache.get(`${f}|${cn}`);
      if (!g || !coordOk(g.lat, g.lon)) continue;
      const m = carteira.get(kr) || carteira.set(kr, new Map()).get(kr);
      if (!m.has(cn)) m.set(cn, { cnpj: cn, nome: c.nome || g.nome || '', lat: g.lat, lon: g.lon, id: String(c.id || ''), hoje: false });
    }
    console.log(`  D1 ${f}: carteira=${cartRows.length}, rota=${rotaRows.length}, visitas=${visRows.length}`);
  }
  // Completa nomes e coordenadas de clientes positivados no mes via geoCache caso faltem na carteira do vendedor atual
  for (const o of alvo) {
    if (o.nome && !NOMECLI.has(o.cnpj)) NOMECLI.set(o.cnpj, o.nome);
    const kr = `${o.filial}|${o.rca}`;
    const g = geoCache.get(`${o.filial}|${o.cnpj}`);
    if (g && coordOk(g.lat, g.lon)) {
      const m = carteira.get(kr) || carteira.set(kr, new Map()).get(kr);
      if (!m.has(o.cnpj)) m.set(o.cnpj, { cnpj: o.cnpj, nome: o.nome || g.nome || '', lat: g.lat, lon: g.lon, id: o.id, hoje: false });
    }
  }
  // MEDICAO CORRETA (Vitorio, 20/10/2026: "o +MIX nao deveria constar os produtos que o cliente ja compra... se o cara comprar o D, amanha so aparece o E"):
  // a recomendacao tem que ser a do DIA DA VISITA, gravada ANTES dela. Entram como alvo tambem os clientes da ROTA DE HOJE (mesmo sem compra no mes).
  // CARTEIRA TODA EM 7 DIAS: 1/7 da carteira por dia; a lista dos outros dias fica guardada em mix_rec
  const diaRodizio = Math.floor(Date.parse(hojeSP + 'T12:00:00Z') / 864e5) % 7, vezDoCliente = (cn) => Number(String(cn).slice(-6, -2)) % 7 === diaRodizio;
  if (ehMesAtual) { const ja = new Set(alvo.map((o) => o.filial + '|' + o.cnpj));
    for (const [k, m] of carteira) { const [f, r] = k.split('|'); for (const c of m.values()) if ((c.hoje || vezDoCliente(c.cnpj)) && !ja.has(f + '|' + c.cnpj)) { ja.add(f + '|' + c.cnpj); alvo.push({ filial: f, id: c.id, rca: r, cnpj: c.cnpj, nome: c.nome, rota_hoje: true, q1: new Set(), q2: new Set(), peds: new Set(), pedsQ: { q1: new Set(), q2: new Set() }, valor: 0, antes: new Set(), skusPed: new Map() }); } } }
  console.log(`alvos do +MIX (${ehMesAtual ? 'positivados no mes + rota de hoje' : 'fechamento ' + MES}): ${alvo.length}`);
  console.log(`carteiras lidas: ${carteira.size} (${[...carteira.values()].filter((m) => m.size).length} com clientes)`);
  let ok = 0, semCoord = 0, falha = 0, idx = 0, reus = 0;
  const selHoje = hist.prepare('SELECT resposta_json FROM mix_gap WHERE dia = ? AND filial = ? AND cnpj = ?');
  const selHistAntes = hist.prepare('SELECT resposta_json FROM mix_gap WHERE filial = ? AND cnpj = ? AND dia <= ? ORDER BY dia DESC LIMIT 1');
  const selHistQualquer = hist.prepare('SELECT resposta_json FROM mix_gap WHERE filial = ? AND cnpj = ? ORDER BY dia DESC LIMIT 1');
  const rec = new Map();
  const d1GapMap = new Map();
  const worker = async () => {
    while (idx < alvo.length) {
      const o = alvo[idx++];
      const cart = carteira.get(o.filial + '|' + o.rca) || new Map();
      const eu = cart.get(o.cnpj);
      if (!eu) { semCoord++; continue; }
      const todos = [...cart.values()].map((c) => ({ ...c, d: dist(eu.lat, eu.lon, c.lat, c.lon) }));
      let uni = todos.filter((c) => c.d <= 3);
      if (uni.length < 8) uni = todos.sort((a, b) => a.d - b.d).slice(0, 8);
      const cnpjs = uni.map((c) => c.cnpj).slice(0, 400);
      // CAPTURA DA MADRUGADA (Vitorio, 22/10/2026: "pq nao grava junto com a das 03h?"): se a lista de hoje ja foi gravada (ou do historico em mes fechado), usa a gravada
      const jaHoje = ehMesAtual ? selHoje.get(hojeSP, o.filial, o.cnpj) : (selHistAntes.get(o.filial, o.cnpj, ATE) || selHistQualquer.get(o.filial, o.cnpj));
      if (jaHoje) { let g0 = null; try { g0 = JSON.parse(jaHoje.resposta_json); } catch (e) {} if (g0 && g0.disponivel) { ok++; reus++; usaG(o, g0); continue; } }
      const g = await getJson(`${CEVEN}/mixapi/mix/gap`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target_cnpj: o.cnpj, universo_cnpjs: cnpjs, limite: 100, raio_km: 3, cod_rca: Number(o.rca) }) }, 3);
      if (!g || !g.disponivel) { falha++; continue; }
      ok++;
      insH.run(hojeSP, o.filial, o.rca, o.cnpj, o.id, JSON.stringify(uni.filter((c) => c.cnpj !== o.cnpj).map((c) => ({ cnpj: c.cnpj, nome: c.nome, km: r1(c.d) }))), JSON.stringify(g), new Date().toISOString());
      usaG(o, g);
      if ((ok + falha + semCoord) % 500 === 0) console.log(`  +MIX ${ok + falha + semCoord}/${alvo.length} | ok ${ok} | sem coordenada ${semCoord} | falha ${falha}`);
    }
  };
  function usaG(o, g) {
      const cods = new Map();
      for (const ind of g.industrias_gap || []) for (const p of ind.produtos || []) cods.set(String(p.codprod), { ind: ind.industria, pen: p.penetracao, n: p.n_clientes, nome: p.produto });
      for (const p of g.produtos_top || []) if (!cods.has(String(p.codprod))) cods.set(String(p.codprod), { ind: p.industria, pen: p.penetracao, n: p.n_clientes, nome: p.produto });
      for (const [c, v] of cods) if (v.nome) nomeProd.set(c, v.nome);
      rec.set(o.filial + '|' + o.id, { cods, universo: g.total_universo, impacto: g.impacto_total_estimado });
      if (MES === hojeSP.slice(0, 7) && o.cnpj && o.cnpj.length === 14 && o.rca != null) {
        const topInds = [...(g.industrias_gap || [])]
          .sort((a, b) => (Number(b.impacto_estimado ?? b.impacto ?? 0) - Number(a.impacto_estimado ?? a.impacto ?? 0)) || (Number(b.penetracao || 0) - Number(a.penetracao || 0)))
          .slice(0, 5);
        for (const ind of topInds) {
          const indNome = String(ind.industria || '').trim().slice(0, 100);
          if (!indNome) continue;
          const kGap = `${hojeSP}|${o.rca}|${o.cnpj}|${indNome}`;
          d1GapMap.set(kGap, {
            data_snapshot: hojeSP,
            rca_codigo: String(o.rca),
            filial_id: String(o.filial),
            target_cnpj: String(o.cnpj),
            id_cliente: String(o.id || ''),
            razao_social: String(o.nome || NOMECLI.get(o.cnpj) || '').slice(0, 120),
            total_universo: Number(g.total_universo) || 0,
            impacto_total_estimado: r2(Number(g.impacto_total_estimado) || 0) || 0,
            industria: indNome,
            n_vizinhos_compram: Number(ind.n_clientes ?? ind.n_vizinhos ?? 0) || 0,
            penetracao_pct: r1(Number(ind.penetracao) || 0) || 0,
            impacto_industria: r2(Number(ind.impacto_cliente ?? ind.impacto_estimado ?? ind.impacto ?? 0) || 0) || 0,
            produtos_top_json: JSON.stringify((ind.produtos || []).slice(0, 8).map((p) => ({ codprod: String(p.codprod), produto: String(p.produto || '').slice(0, 80), penetracao: r1(Number(p.penetracao) || 0) || 0, n_clientes: Number(p.n_clientes) || 0 }))),
            vizinhos_compram_json: '[]'
          });
        }
      }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  // LISTAS GRAVADAS ANTES DA COMPRA (medida REAL do uso, Vitorio 22/10/2026: "SIM SIM"): desde 21/10 a lista e gravada de manha/madrugada.
  // Uso real = o cliente comprou, num dia D, um produto NOVO (nao comprado nos 60 dias antes do mes nem antes no mes) que estava na ultima lista gravada ate D.
  const capt = new Map();   // filial|cnpj -> [{dia, cods:Set}] em ordem
  for (const r of hist.prepare("SELECT dia, filial, cnpj, resposta_json FROM mix_gap WHERE dia >= ? AND dia <= ? ORDER BY dia").iterate(INICIO_REAL, ehMesAtual ? hojeSP : ATE)) {
    let g = null; try { g = JSON.parse(r.resposta_json); } catch (e) {}
    if (!g || !g.disponivel) continue;
    const cs = new Set(); for (const i of g.industrias_gap || []) for (const p of i.produtos || []) cs.add(String(p.codprod)); for (const p of g.produtos_top || []) cs.add(String(p.codprod));
    const k = r.filial + '|' + r.cnpj; if (!capt.has(k)) capt.set(k, []); capt.get(k).push({ dia: r.dia, cods: cs });
  }
  hist.close();
  console.log(`+MIX buscado: ok ${ok} (reaproveitados da madrugada ${reus}) | sem coordenada na carteira ${semCoord} | falha ${falha} | clientes com lista gravada antes (desde ${INICIO_REAL}): ${capt.size}`);
  if (process.env.MIX_SO_CAPTURA === '1') { console.log('modo so captura: listas gravadas, dataset nao e gerado'); return; }
  // TRAVA: se falharem mais de 10% das chamadas ao motor +MIX ou menos de 70% dos alvos tiverem coordenada GPS, preserva o dataset anterior
  const comGeo = ok + falha;
  if (!ok) throw new Error('nenhuma recomendação do +MIX lida: não é sucesso');
  if (comGeo < alvo.length * 0.7 || (comGeo > 0 && falha > comGeo * 0.1)) throw new Error(`+MIX incompleto: ${falha} falhas (${comGeo} com GPS, ${semCoord} sem coordenada) em ${alvo.length} clientes. Dataset anterior mantido.`);

  // 3b) Popula oportunidades_mix_gap no D1 via /api/mix-gap-carga (recomendação vigente; grava só o que mudou)
  if (MES === hojeSP.slice(0, 7) && d1GapMap.size > 0) {
    const evoKey = process.env.EVO_KEY || '';
    if (!evoKey) {
      console.log('aviso oportunidades_mix_gap: EVO_KEY ausente');
    } else {
      try {
        const postCarga = async (payload) => {
          let lastErr = null;
          for (let t = 1; t <= 2; t++) {
            try {
              const r = await fetch(`${SITE}/api/mix-gap-carga`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Evo-Key': evoKey },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(25000)
              });
              const txt = await r.text();
              if (!r.ok) throw new Error(`HTTP ${r.status}: ${txt.slice(0, 160)}`);
              const j = JSON.parse(txt);
              if (!j.ok) throw new Error(`Falha: ${txt.slice(0, 160)}`);
              return j;
            } catch (e) { lastErr = e; if (t < 2) await espera(1500); }
          }
          throw lastErr;
        };
        await postCarga({ limpar_antes_de: hojeSP });
        const rows = [...d1GapMap.values()];
        const lotes = [];
        // 02/01/2027: o cliente vai inteiro no mesmo lote, para o site tirar a industria que deixou de ser oportunidade
        for (const x of rows) { const u = lotes[lotes.length - 1], a = u && u[u.length - 1], k = (o) => `${o.filial_id}|${o.rca_codigo}|${o.target_cnpj}`;
          if (!u || (u.length >= 100 && k(a) !== k(x))) lotes.push([x]); else u.push(x); }
        let lIdx = 0, gravados = 0, iguaisD1 = 0, errosLote = 0;
        const d1Worker = async () => {
          while (lIdx < lotes.length) {
            const lote = lotes[lIdx++];
            try {
              const resCarga = await postCarga({ linhas: lote, clientes_inteiros: true });
              gravados += Number(resCarga.gravados) || 0; iguaisD1 += Number(resCarga.iguais) || 0;
            } catch (e) { errosLote++; if (errosLote <= 5) console.log(`  erro lote /api/mix-gap-carga (${lote.length} linhas):`, String(e.message || e).slice(0, 220)); }
          }
        };
        await Promise.all(Array.from({ length: 3 }, d1Worker));
        console.log(`oportunidades_mix_gap (D1 via /api/mix-gap-carga): ${gravados} recomendacoes mudaram e foram gravadas, ${iguaisD1} iguais (nao regravadas) em ${hojeSP}${errosLote ? ` (${errosLote} lotes com falha)` : ''}`);
      } catch (e) { console.log(`aviso oportunidades_mix_gap (D1 via /api/mix-gap-carga): ${e.message}`); }
    }
  }

  // 4) métricas por cliente
  const porV = new Map();
  const cuboVI = new Map(), cuboFP = new Map();
  const itensMix = new Map();   // codprod -> {nome, clientes, valor}
  const estudoQ = { clientes: 0, skus_q1: [], skus_q2: [], novos_q2: [], repetidos: [] };
  for (const o of alvo) {
    if (o.rota_hoje) continue;   // cliente da rota de hoje sem compra no mes: so gravado para a medicao correta
    const r = rec.get(o.filial + '|' + o.id);
    const mesSkus = new Set([...o.q1, ...o.q2]);
    const novos = [...mesSkus].filter((c) => !o.antes.has(c));
    // USO REAL: so conta produto novo que estava na lista gravada ANTES daquela compra
    const caps = capt.get(o.filial + '|' + o.cnpj) || [];
    const novosMix = []; let elegivel = false;
    if (caps.length) {
      const vistos = new Set(o.antes);
      const pedsOrd = [...o.skusPed.entries()].map(([p, S]) => [(o.dPed && o.dPed.get(p)) || '', S]).sort((a, b) => a[0].localeCompare(b[0]));
      for (const [d, S] of pedsOrd) {
        let cap = null; for (const c of caps) if (c.dia <= d) cap = c;
        if (cap) { elegivel = true; for (const c of S) if (!vistos.has(c) && cap.cods.has(c) && !novosMix.includes(c)) novosMix.push(c); }
        for (const c of S) vistos.add(c);
      }
    }
    const dob = o.pedsQ.q1.size > 0 && o.pedsQ.q2.size > 0;
    if (dob) {
      estudoQ.clientes++; estudoQ.skus_q1.push(o.q1.size); estudoQ.skus_q2.push(o.q2.size);
      const nq2 = [...o.q2].filter((c) => !o.q1.has(c)).length; estudoQ.novos_q2.push(nq2); estudoQ.repetidos.push(o.q2.size - nq2);
    }
    const k = o.filial + '|' + o.rca;
    let v = porV.get(k);
    if (!v) porV.set(k, (v = { ...vend.get(k), clientes: 0, com_mix: 0, clientes_usou: 0, skus_mix_vendidos: 0, mix: [], novos: [], valor: 0, recompra_base: 0, recompra: 0, dobradinha: 0, skus_ped: [] }));
    v.clientes++; if (elegivel) v.com_mix++;
    v.peds_cli = v.peds_cli || []; v.peds_cli.push(o.peds.size);
    v.compCnt = v.compCnt || new Map(); for (const c of mesSkus) v.compCnt.set(c, (v.compCnt.get(c) || 0) + 1);
    { const at = atv(o.cnpj); v.porAtv = v.porAtv || {}; const x = v.porAtv[at] || (v.porAtv[at] = { clientes: 0, comp: {}, rec: {} }); x.clientes++; for (const c of mesSkus) x.comp[c] = (x.comp[c] || 0) + 1;
      if (r) for (const c of r.cods.keys()) if (!o.antes.has(c) && !mesSkus.has(c)) x.rec[c] = (x.rec[c] || 0) + 1; }
    if (r) { let n = 0; for (const c of r.cods.keys()) if (!o.antes.has(c)) n++; v.rec_total = (v.rec_total || 0) + n; }
    if (r) { v.recCnt = v.recCnt || new Map(); for (const c of r.cods.keys()) if (!o.antes.has(c) && !mesSkus.has(c)) v.recCnt.set(c, (v.recCnt.get(c) || 0) + 1); }
    o.novosMix = novosMix;
    if (novosMix.length) v.clientes_usou++;
    v.skus_mix_vendidos += novosMix.length;
    v.mix.push(mesSkus.size); v.novos.push(novos.length); v.valor += o.valor;
    if (o.comprouMesAnt) { v.recompra_base++; }
    if (dob) v.dobradinha++;
    for (const s of o.skusPed.values()) v.skus_ped.push(s.size);
    // COMPARATIVO ENTRE VENDEDORES (20/10/2026, estilo da apresentacao de 18/09: "clientes do mesmo perfil, vendas diferentes"): penetracao de cada produto na carteira positivada
    v.skus = v.skus || new Map();
    for (const [c, val] of (o.vsku || new Map())) { const it = v.skus.get(c) || { cli: 0, val: 0 }; it.cli++; it.val += val; v.skus.set(c, it); }
    // PRODUTOS QUE O VENDEDOR MAIS INTRODUZIU (Vitorio, 10/11/2026): produto novo para o cliente (nao comprado nos 60 dias antes); via_mix = estava na lista do +MIX gravada antes da compra
    v.intro = v.intro || new Map();
    for (const c of novos) { const it = v.intro.get(c) || { cli: 0, mix: 0 }; it.cli++; if (novosMix.includes(c)) it.mix++; v.intro.set(c, it); }
    v.cnpjsPos = v.cnpjsPos || new Map(); v.cnpjsPos.set(o.cnpj, novosMix.length ? 2 : 1);
    v.inds = v.inds || new Map();
    for (const ind of new Set([...(o.vsku || new Map()).keys()].map((c) => IND[c]).filter(Boolean))) v.inds.set(ind, (v.inds.get(ind) || 0) + 1);
    v.indVal = v.indVal || new Map();
    for (const [c, val] of (o.vsku || new Map())) { const ind = IND[c]; if (ind) v.indVal.set(ind, (v.indVal.get(ind) || 0) + val); }
    // CUBO (Vitorio, 20/10/2026: "quero ver partindo por vendedor, produto, industria, regiao e todas as possibilidades"):
    // fato vendedor x industria e fato filial x produto, com clientes, faturado e o que o +MIX recomendou/converteu
    for (const [c, val] of (o.vsku || new Map())) {
      const ind = IND[c] || 'SEM INDUSTRIA NO CATALOGO';
      const kv = `${o.filial}|${o.rca}|${ind}`; const x = cuboVI.get(kv) || { cli: new Set(), val: 0, skus: new Set() }; x.cli.add(o.cnpj); x.val += val; x.skus.add(c); cuboVI.set(kv, x);
      const kp = `${o.filial}|${c}`; const y = cuboFP.get(kp) || { cli: new Set(), val: 0, vend: new Set(), rec: 0, conv: 0 }; y.cli.add(o.cnpj); y.val += val; y.vend.add(o.rca); cuboFP.set(kp, y);
    }
    if (r) for (const c of r.cods.keys()) { if (o.antes.has(c)) continue; const kp = `${o.filial}|${c}`; const y = cuboFP.get(kp) || { cli: new Set(), val: 0, vend: new Set(), rec: 0, conv: 0 }; y.rec++; if (novosMix.includes(c)) y.conv++; cuboFP.set(kp, y); }
    for (const c of novosMix) { const it = itensMix.get(c) || { cod: c, nome: nomeProd.get(c) || '', clientes: 0, industria: (r && r.cods.get(c) && r.cods.get(c).ind) || IND[c] || '' }; it.clientes++; itensMix.set(c, it); }
  }
  // fidelizacao: dos clientes positivados no mes ANTERIOR por esse vendedor, quantos voltaram a comprar neste mes
  const voltou = new Map();
  for (const o of cli.values()) if (o.comprouMesAnt) { const k = o.filial + '|' + (o.rca || ''); if (o.rca) voltou.set(k, (voltou.get(k) || 0) + 1); }
  const vendedores = [...porV.values()].filter((v) => v.clientes >= 5).map((v) => ({
    filial: v.filial, rca: v.rca, nome: v.nome, supervisor: v.supervisor, clientes: v.clientes, clientes_com_mix: v.com_mix,
    uso_pct: v.com_mix >= 3 ? r1(v.clientes_usou / v.com_mix * 100) : null, clientes_com_lista: v.com_mix, clientes_usou: v.clientes_usou, skus_mix_vendidos: v.skus_mix_vendidos,
    rec_total: v.rec_total || 0, conversao_pct: v.rec_total ? r1(v.skus_mix_vendidos / v.rec_total * 100) : null,
    mix_medio: r1(media(v.mix)), skus_novos_medio: r1(media(v.novos)), skus_por_pedido: r1(media(v.skus_ped)),
    faturado_total: Math.round(v.valor), faturado_por_cliente: Math.round(v.valor / v.clientes), dobradinha_pct: r1(v.dobradinha / v.clientes * 100),
    ja_eram_clientes_pct: r1(v.recompra_base / v.clientes * 100),
    carteira: (carteira.get(v.filial + '|' + v.rca) || new Map()).size || null,
    cobertura_pct: (carteira.get(v.filial + '|' + v.rca) || new Map()).size ? r1(v.clientes / carteira.get(v.filial + '|' + v.rca).size * 100) : null,
    top_introduzidos: [...(v.intro || new Map()).entries()].sort((a, b) => b[1].cli - a[1].cli || b[1].mix - a[1].mix).slice(0, 5).map(([c, x]) => ({ c, n: nomeProd.get(c) || '', cli: x.cli, via_mix: x.mix })),
    top_skus: [...(v.skus || new Map()).entries()].sort((a, b) => b[1].cli - a[1].cli).slice(0, 15).map(([c, x]) => ({ c, n: nomeProd.get(c) || '', cli: x.cli, pct: r1(x.cli / v.clientes * 100), val: Math.round(x.val) })),
    industrias: [...(v.inds || new Map()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([n, cli]) => ({ n, cli, pct: r1(cli / v.clientes * 100), val: Math.round((v.indVal || new Map()).get(n) || 0) })),
    // pontos do mapa: [lat, lon, 0 = carteira sem compra no mes | 1 = positivado | 2 = positivado com produto novo do +MIX]
    pontos: [...(carteira.get(v.filial + '|' + v.rca) || new Map()).values()].map((c) => [Math.round(c.lat * 1e4) / 1e4, Math.round(c.lon * 1e4) / 1e4, (v.cnpjsPos && v.cnpjsPos.get(c.cnpj)) || 0, c.cnpj, atv(c.cnpj), c.nome || '']),
    canal: v.canal || '',
    // perfil da carteira por atividade do cliente (cadastro do CEVEN)
    atividades: (() => { const m = new Map(); const cart = [...(carteira.get(v.filial + '|' + v.rca) || new Map()).values()]; for (const c of cart) { const a = atv(c.cnpj); m.set(a, (m.get(a) || 0) + 1); }
      return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([c, n]) => ({ c, nome: ATV.nomes[c] || '', n, pct: r1(n / (cart.length || 1) * 100) })); })(),
    pedidos_por_cliente: r1((v.peds_cli || []).length ? v.peds_cli.reduce((a, b) => a + b, 0) / v.peds_cli.length : null),
    // o que o +MIX recomenda aos clientes DESTE vendedor (produto -> quantos clientes), para cruzar com o top do outro vendedor no comparativo
    rec_top: [...(v.recCnt || new Map()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 80).map(([c, n]) => [c, n]),
    ...(() => { const x = res.get(v.filial + '|' + v.rca) || {}; return {
      fat_gerot: x.fat_pend != null ? Math.round(x.fat_pend) : null, meta_fat_gerot: x.meta ? Math.round(x.meta) : null,
      pct_meta_fat: x.meta ? r1(x.fat_pend / x.meta * 100) : null, pct_meta_pos: x.pos_meta ? r1(x.pos_real / x.pos_meta * 100) : null,
      incentivo_pct: x.inc_pct == null || isNaN(x.inc_pct) ? null : r1(x.inc_pct), premio: x.premio_g2 ? 2 : x.premio_g1 ? 1 : (x.inc_pct == null ? null : 0),
      liga_pts: x.liga_pts == null ? null : x.liga_pts, liga_aprov: x.liga_aprov == null ? null : x.liga_aprov, liga_gols: x.liga_gols == null ? null : x.liga_gols }; })(),
    ...(() => {
      const rNorm = /^\d+$/.test(String(v.rca || '').trim()) ? String(Number(v.rca)) : String(v.rca || '').trim();
      const cm = cliquesMes.get(`${v.filial}|${rNorm}`) || cliquesMes.get(`${v.filial}|${v.rca}`) || null;
      const ct = cliquesTot.get(`${v.filial}|${rNorm}`) || cliquesTot.get(`${v.filial}|${v.rca}`) || null;
      const clMes = cm ? Number(cm.cliques_mes) || 0 : 0;
      const perfil = clMes > 0 && v.clientes_usou > 0 ? 'clicou_e_converteu' : clMes > 0 ? 'clicou_sem_conv' : v.clientes_usou > 0 ? 'converteu_sem_clicar' : 'sem_uso';
      return { cliques_mix_mes: clMes, dias_clique_mix_mes: cm ? Number(cm.dias_mes) || 0 : 0, cliques_mix_total: ct ? Number(ct.total_mix) || 0 : 0, ultimo_acesso_mix: (cm && cm.ult_mes) || (ct && ct.ultimo_acesso) || null, perfil_mix: perfil };
    })()
  })).sort((a, b) => (b.uso_pct ?? -1) - (a.uso_pct ?? -1));
  // 5) faixas de uso (quartis)
  const ord = vendedores.filter((v) => v.uso_pct != null).sort((a, b) => a.uso_pct - b.uso_pct), q = Math.ceil(ord.length / 4);
  const faixas = [0, 1, 2, 3].map((i) => {
    const g = ord.slice(i * q, (i + 1) * q);
    return { faixa: ['25% que MENOS usam', '2º quartil', '3º quartil', '25% que MAIS usam'][i], vendedores: g.length, uso_pct: r1(media(g.map((x) => x.uso_pct))), mix_medio: r1(media(g.map((x) => x.mix_medio))), skus_novos_medio: r1(media(g.map((x) => x.skus_novos_medio))), skus_por_pedido: r1(media(g.map((x) => x.skus_por_pedido))), faturado_por_cliente: Math.round(media(g.map((x) => x.faturado_por_cliente))), dobradinha_pct: r1(media(g.map((x) => x.dobradinha_pct))), ja_eram_clientes_pct: r1(media(g.map((x) => x.ja_eram_clientes_pct))), clientes: g.reduce((s, x) => s + x.clientes, 0),
      pct_meta_fat: r1(media(g.filter((x) => x.pct_meta_fat != null).map((x) => x.pct_meta_fat))), pct_meta_pos: r1(media(g.filter((x) => x.pct_meta_pos != null).map((x) => x.pct_meta_pos))),
      com_premio_pct: (() => { const h = g.filter((x) => x.premio != null); return h.length ? r1(h.filter((x) => x.premio > 0).length / h.length * 100) : null; })(),
      liga_pts: r1(media(g.filter((x) => x.liga_pts != null).map((x) => x.liga_pts))), liga_gols: r1(media(g.filter((x) => x.liga_gols != null).map((x) => x.liga_gols))) };
  });
  const U = vendedores.map((v) => v.uso_pct);
  const grupos_acesso = !acessosMixOk ? [] : [
    ['clicou_e_converteu', 'Clicou no +MIX (Admin) e converteu', false],
    ['clicou_sem_conv', 'Clicou no +MIX (Admin), ainda sem conversão', true],
    ['converteu_sem_clicar', 'Converteu itens do +MIX sem clicar (Jota/carteira)', false],
    ['sem_uso', 'Nem clicou no +MIX nem converteu', false]
  ].map(([id, grupo, soSeHouver]) => {
    const g = vendedores.filter((v) => v.perfil_mix === id);
    if (soSeHouver && !g.length) return null;
    const medCampo = (k) => { const a = g.map((x) => x[k]).filter((y) => y != null && !isNaN(y)); return a.length ? r1(media(a)) : null; };
    return {
      id, grupo, vendedores: g.length,
      cliques_mes: g.reduce((s, x) => s + (x.cliques_mix_mes || 0), 0),
      clientes: g.reduce((s, x) => s + (x.clientes || 0), 0),
      uso_pct: medCampo('uso_pct'),
      skus_mix_vendidos: g.reduce((s, x) => s + (x.skus_mix_vendidos || 0), 0),
      mix_medio: medCampo('mix_medio'),
      faturado_por_cliente: g.length ? Math.round(media(g.map((x) => x.faturado_por_cliente)) || 0) : null,
      pct_meta_fat: medCampo('pct_meta_fat'),
      pct_meta_pos: medCampo('pct_meta_pos'),
      liga_pts: medCampo('liga_pts')
    };
  }).filter(Boolean);
  const cubo = {
    // vendedor x industria: [filial, rca, industria, clientes que compram, faturado, produtos diferentes]
    vi: [...cuboVI.entries()].map(([k, x]) => { const [f, r, i] = k.split('|'); return [f, r, i, x.cli.size, Math.round(x.val), x.skus.size]; }),
    // filial x produto: [filial, cod, nome, industria, clientes, faturado, vendedores, +MIX recomendou (clientes), +MIX virou compra (clientes)]
    fp: [...cuboFP.entries()].filter(([, x]) => x.cli.size >= 2 || x.rec >= 5).map(([k, x]) => { const [f, c] = k.split('|'); return [f, c, nomeProd.get(c) || '', IND[c] || '', x.cli.size, Math.round(x.val), x.vend.size, x.rec, x.conv]; })
  };
  // CUBO DE VENDAS (21/10/2026: "se eu ver produto quero ver onde ele impacta, se eu ver vendedor quero ver o que ele faz"): um fato por cliente x produto do mes
  { const cliL = [], prodIdx = new Map(), prods = [], f = [];
    for (const o of alvo) {
      if (o.rota_hoje || !o.vsku || !o.vsku.size) continue;
      const r = rec.get(o.filial + '|' + o.id); const ci = cliL.length; cliL.push([o.filial, String(o.rca), atv(o.cnpj), o.cnpj, o.peds.size, o.pedsQ.q1.size && o.pedsQ.q2.size ? 1 : 0, o.comprouMesAnt ? 1 : 0]);   // + pedidos no mes, dobradinha, recompra (Quinzenas com filtros, 22/10/2026)
      for (const [c, val] of o.vsku) {
        let pi = prodIdx.get(c); if (pi == null) { pi = prods.length; prodIdx.set(c, pi); prods.push([c, nomeProd.get(c) || '', IND[c] || 'SEM INDUSTRIA NO CATALOGO']); }
        f.push([ci, pi, Math.round(val), o.novosMix && o.novosMix.includes(c) ? 1 : 0]);   // venda nova via +MIX pela medida REAL
      }
    }
    fs.writeFileSync(path.join(__dirname, '..', 'public', `mix_cubo${SUF}.json`), JSON.stringify({ gerado_em: new Date().toISOString(), atv_nomes: ATV.nomes || {}, cli: cliL, prods, f }));
    console.log(`cubo de vendas: ${cliL.length} clientes, ${prods.length} produtos, ${f.length} fatos`); }
  { const porF = new Map();
    for (const [k, x] of infoCli) { const [f, cn] = k.split('|'); const m = porF.get(f) || porF.set(f, {}).get(f); m[cn] = [x.uv, x.uh, x.um, x.pv, x.uc, x.ut, x.uo, x.nv]; }
    fs.mkdirSync(path.join(__dirname, '..', 'public', `mix_cli${SUF}`), { recursive: true });
    for (const [f, m] of porF) fs.writeFileSync(path.join(__dirname, '..', 'public', `mix_cli${SUF}`, f + '.json'), JSON.stringify({ gerado_em: new Date().toISOString(), campos: ['ultima_visita', 'hora_checkin', 'motivo_ou_status', 'proxima_visita', 'ultima_compra', 'tempo_visita', 'hora_checkout', 'visitas_no_mes'], c: m })); }
  // HISTORICO DO PRODUTO (22/10/2026: "ver se o cara nao vendeu para um cliente que tem historico desse produto"): produtos que o cliente comprou nos 60 dias
  // antes do mes e NAO comprou no mes (parou de comprar), com a data da ultima compra. Um arquivo por filial: cnpj -> "cod:AAMMDD,cod:AAMMDD"
  { const porF = new Map();
    for (const o of cli.values()) {
      if (!o.antesD || !o.cnpj || o.cnpj.length !== 14) continue;
      const mes = new Set([...o.q1, ...o.q2]); const L = [];
      for (const [c, d] of o.antesD) if (!mes.has(c)) L.push(c + ':' + d.slice(2, 10).replace(/-/g, ''));
      if (!L.length) continue;
      const m = porF.get(o.filial) || porF.set(o.filial, {}).get(o.filial); m[o.cnpj] = L.join(',');
    }
    fs.mkdirSync(path.join(__dirname, '..', 'public', `mix_hist${SUF}`), { recursive: true });
    for (const [f, m] of porF) fs.writeFileSync(path.join(__dirname, '..', 'public', `mix_hist${SUF}`, f + '.json'), JSON.stringify({ gerado_em: new Date().toISOString(), c: m })); }
  // VENDAS DO MES ITEM A ITEM, para o JOTA (Vitorio, 25/10/2026: "quais os clientes que mais compraram Snickers Original ontem da vendedora Giovana 181?"; ok no item 2).
  // Um arquivo por filial em public/vendas_mes/<FIL>.json: cada linha = [data AAAAMMDD, rca, cliente, produto, quantidade, valor] (pedidos de VENDA do mes, SKU 12229 fora),
  // com o nome de cada cliente e de cada produto e a INDUSTRIA (fornecedor do catalogo da filial). Lido pelo JOTA direto do GitHub (zero gravacao na Cloudflare).
  if (ehMesAtual) try {
    const forn = new Map();   // FIL|cod -> fornecedor
    try { const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'catalogo_produtos_por_filial.json'), 'utf8')); const C = cat.campos; const iS = C.indexOf('sigla'), iC = C.indexOf('codprod'), iF = C.indexOf('fornecedor');
      for (const l of cat.linhas || []) { forn.set(String(l[iS]).toUpperCase() + '|' + String(l[iC]), String(l[iF] || '')); if (l[iF] && !forn.has('*|' + String(l[iC]))) forn.set('*|' + String(l[iC]), String(l[iF])); } } catch (e) { console.log('catalogo sem fornecedor:', e.message); }   /* '*|cod' = fornecedor do mesmo produto em qualquer filial (catalogo da filial pode nao ter) */
    const porF = new Map();
    for (const x of rowsMes) {
      const m = porF.get(x.f) || porF.set(x.f, { clientes: {}, produtos: {}, l: [] }).get(x.f);
      m.clientes[String(x.c)] = x.nome || '';
      if (!m.produtos[String(x.cod)]) m.produtos[String(x.cod)] = [x.des || '', x.forn || forn.get(String(x.f).toUpperCase() + '|' + String(x.cod)) || forn.get('*|' + String(x.cod)) || ''];
      m.l.push([Number(x.d.replace(/-/g, '')), x.r, String(x.c), String(x.cod), Number(x.q) || 0, Math.round((Number(x.v) || 0) * 100) / 100]);
    }
    fs.mkdirSync(path.join(__dirname, '..', 'public', 'vendas_mes'), { recursive: true });
    for (const [f, m] of porF) fs.writeFileSync(path.join(__dirname, '..', 'public', 'vendas_mes', f + '.json'), JSON.stringify({ gerado_em: new Date().toISOString(), de: INI, ate: ATE, campos: ['data', 'rca', 'cliente', 'produto', 'qtd', 'valor'], produtos_campos: ['descricao', 'industria'], ...m }));
    console.log(`vendas do mes item a item: ${rowsMes.length} itens em ${porF.size} filiais (public/vendas_mes)`);
    const porA = new Map();
    for (const x of rowsAnt) {
      const m = porA.get(x.f) || porA.set(x.f, { clientes: {}, produtos: {}, l: [] }).get(x.f);
      m.clientes[String(x.c)] = x.nome || '';
      if (!m.produtos[String(x.cod)]) m.produtos[String(x.cod)] = [x.des || '', x.forn || forn.get(String(x.f).toUpperCase() + '|' + String(x.cod)) || forn.get('*|' + String(x.cod)) || ''];
      m.l.push([Number(x.d.replace(/-/g, '')), x.r, String(x.c), String(x.cod), Number(x.q) || 0, Math.round((Number(x.v) || 0) * 100) / 100]);
    }
    fs.mkdirSync(path.join(__dirname, '..', 'public', 'vendas_mes_anterior'), { recursive: true });
    for (const [f, m] of porA) fs.writeFileSync(path.join(__dirname, '..', 'public', 'vendas_mes_anterior', f + '.json'), JSON.stringify({ gerado_em: new Date().toISOString(), de: iniAnt, ate: fimAnt, campos: ['data', 'rca', 'cliente', 'produto', 'qtd', 'valor'], produtos_campos: ['descricao', 'industria'], ...m }));
    console.log(`mes anterior item a item: ${rowsAnt.length} itens (${iniAnt} a ${fimAnt}) em ${porA.size} filiais (public/vendas_mes_anterior)`);
  } catch (e) { console.log('⚠️ vendas_mes nao gerado:', e.message); }
  // +MIX DE CADA CLIENTE (clique no cliente no mapa: "o que falta ele comprar que esta no +MIX"): um arquivo por filial em public/mix_rec/
  { const porF = new Map();
    for (const o of alvo) {
      const r = rec.get(o.filial + '|' + o.id); if (!r) continue;
      const lista = [...r.cods.entries()].filter(([c]) => !o.antes.has(c) && !(o.q1.has(c) || o.q2.has(c))).sort((a, b) => (b[1].pen || 0) - (a[1].pen || 0)).slice(0, 15)
        .map(([c, x]) => [c, x.nome || nomeProd.get(c) || '', x.ind || '', x.pen == null ? null : r1(x.pen)]);
      let m = porF.get(o.filial);
      if (!m) { let velho = {}; try { velho = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', `mix_rec${SUF}`, o.filial + '.json'), 'utf8')).clientes || {}; } catch (e) { /* primeira vez */ } m = velho; porF.set(o.filial, m); }   /* mantem a lista dos clientes de outros dias do rodizio */
      m[o.cnpj] = { n: o.nome || '', a: atv(o.cnpj), rca: o.rca, rec: lista, all: [...r.cods.keys()].filter((c) => !o.antes.has(c) && !(o.q1.has(c) || o.q2.has(c))) };
    }
    fs.mkdirSync(path.join(__dirname, '..', 'public', `mix_rec${SUF}`), { recursive: true });
    for (const [f, m] of porF) fs.writeFileSync(path.join(__dirname, '..', 'public', `mix_rec${SUF}`, f + '.json'), JSON.stringify({ gerado_em: new Date().toISOString(), clientes: m }));
    console.log(`+MIX por cliente gravado para ${porF.size} filiais (public/mix_rec${SUF})`); }
  // POR VENDEDOR, TODOS OS PRODUTOS: quantos clientes compraram no mes e em quantos o +MIX recomendou (o cliente nao comprava) -> comparativo "o que um vende e o outro nao" x "a ferramenta mostrou?"
  { const porF = new Map();
    for (const v of porV.values()) {
      const m = porF.get(v.filial) || porF.set(v.filial, { vend: {}, nomes: {} }).get(v.filial);
      const comp = {}, rc = {};
      for (const [c, n] of v.compCnt || []) { comp[c] = n; m.nomes[c] = nomeProd.get(c) || ''; }
      for (const [c, n] of v.recCnt || []) { rc[c] = n; m.nomes[c] = m.nomes[c] || nomeProd.get(c) || ''; }
      m.vend[v.rca] = { clientes: v.clientes, comp, rec: rc, atv: v.porAtv || {} };
    }
    fs.mkdirSync(path.join(__dirname, '..', 'public', `mix_vend${SUF}`), { recursive: true });
    for (const [f, m] of porF) fs.writeFileSync(path.join(__dirname, '..', 'public', `mix_vend${SUF}`, f + '.json'), JSON.stringify({ gerado_em: new Date().toISOString(), ...m })); }
  console.log(`cubo: ${cubo.vi.length} linhas vendedor x industria, ${cubo.fp.length} linhas filial x produto`);
  // QUEM TEM MAIS MIX COMPRA MAIS VEZES? (Vitorio, 20/10/2026: "a tela das quinzenas nao serve pra nada do jeito que ta"): por faixa de mix do cliente e por filial
  const clis = alvo.filter((o) => !o.rota_hoje && o.peds.size);
  const linhaQ = (L) => ({ clientes: L.length, mix: r1(media(L.map((o) => new Set([...o.q1, ...o.q2]).size))), pedidos: r2(media(L.map((o) => o.peds.size))),
    dobradinha_pct: r1(L.filter((o) => o.pedsQ.q1.size && o.pedsQ.q2.size).length / (L.length || 1) * 100), rs: Math.round(media(L.map((o) => o.valor)) || 0),
    recompra_pct: r1(L.filter((o) => o.comprouMesAnt).length / (L.length || 1) * 100) });
  const FX = [[1, 3], [4, 7], [8, 12], [13, 20], [21, 40], [41, 9999]];
  const quinz_faixas = FX.map(([a, b]) => ({ faixa: b === 9999 ? `${a}+ produtos` : `${a} a ${b} produtos`, ...linhaQ(clis.filter((o) => { const n = new Set([...o.q1, ...o.q2]).size; return n >= a && n <= b; })) }));
  const quinz_filiais = [...new Set(clis.map((o) => o.filial))].sort().map((f) => { const L = clis.filter((o) => o.filial === f); return { filial: f, ...linhaQ(L), corr_mix_pedidos: corr(L.map((o) => new Set([...o.q1, ...o.q2]).size), L.map((o) => o.peds.size)) }; });
  const saida = {
    gerado_em: new Date().toISOString(), mes: MES, dados_ate: ATE, historico_desde: ANTES,
    definicoes: {
      usou_mix: 'MEDIDA REAL (desde 21/10): o cliente comprou um produto NOVO para ele (não comprado nos 60 dias antes) que estava na lista do +MIX gravada ANTES daquela compra (de madrugada/manhã)',
      uso_pct: '% dos clientes que compraram depois de ter a lista gravada (desde 21/10) e levaram ao menos 1 produto novo dessa lista; vendedor com menos de 3 clientes nessa condição fica sem uso',
      mix_medio: 'produtos diferentes comprados pelo cliente no mês', skus_novos_medio: 'produtos novos por cliente (não comprados nos 60 dias antes)',
      dobradinha_pct: '% dos clientes que compraram nas duas quinzenas', pct_meta_fat: '(faturado + pendente) / meta de faturamento do mês, igual ao app', pct_meta_pos: 'positivados / meta de positivação do mês',
      premio: 'incentivo de outubro: 0 = sem prêmio, 1 = gatilho 1, 2 = gatilho 2', liga_pts: 'pontos na tabela da Liga (Champions Triunfante)', ja_eram_clientes_pct: '% dos clientes do mês que também compraram no mês anterior (fidelização)',
      cliques_mix_mes: 'cliques monitorados no botão +MIX do app CEVEN no mês (fonte: Admin /api/admin/acessos-mix)',
      ressalva: 'o uso conta só compras feitas a partir de 21/10, com a lista gravada antes; com poucos dias ainda é pouca base e o número fica mais firme a cada dia'
    },
    resumo: { vendedores: vendedores.length, clientes: alvo.length, clientes_com_mix: vendedores.reduce((s2, v) => s2 + (v.clientes_com_lista || 0), 0), listas_lidas_hoje: ok, sem_coordenada: semCoord, falha_mix: falha,
      clientes_que_usaram: vendedores.reduce((s, v) => s + v.clientes_usou, 0), skus_mix_vendidos: vendedores.reduce((s, v) => s + v.skus_mix_vendidos, 0),
      acessos_mix_disponivel: acessosMixOk,
      vendedores_clicaram_mes: vendedores.filter((v) => (v.cliques_mix_mes || 0) > 0).length,
      cliques_mix_mes_total: vendedores.reduce((s, v) => s + (v.cliques_mix_mes || 0), 0),
      vendedores_clicaram_e_conv: vendedores.filter((v) => v.perfil_mix === 'clicou_e_converteu').length,
      vendedores_conv_sem_clicar: vendedores.filter((v) => v.perfil_mix === 'converteu_sem_clicar').length,
      vendedores_sem_uso: vendedores.filter((v) => v.perfil_mix === 'sem_uso').length,
      correlacao_uso_x_mix: corr(U, vendedores.map((v) => v.mix_medio)), correlacao_uso_x_faturado_cliente: corr(U, vendedores.map((v) => v.faturado_por_cliente)),
      correlacao_uso_x_dobradinha: corr(U, vendedores.map((v) => v.dobradinha_pct)), correlacao_uso_x_fidelizacao: corr(U, vendedores.map((v) => v.ja_eram_clientes_pct)),
      ...(() => { const par = (k) => { const L = vendedores.filter((v) => v[k] != null); return corr(L.map((v) => v.uso_pct), L.map((v) => v[k])); };
        return { correlacao_uso_x_meta_fat: par('pct_meta_fat'), correlacao_uso_x_meta_pos: par('pct_meta_pos'), correlacao_uso_x_incentivo: par('incentivo_pct'), correlacao_uso_x_liga_pts: par('liga_pts') }; })() },
    faixas,
    grupos_acesso,
    estudo_quinzenas: { clientes_dobradinha: estudoQ.clientes, skus_q1_medio: r1(media(estudoQ.skus_q1)), skus_q2_medio: r1(media(estudoQ.skus_q2)), skus_novos_na_q2_medio: r1(media(estudoQ.novos_q2)), skus_repetidos_na_q2_medio: r1(media(estudoQ.repetidos)),
      pct_q2_que_e_novo: r1(media(estudoQ.novos_q2) / media(estudoQ.skus_q2) * 100) },
    itens_mais_vendidos_via_mix: [...itensMix.values()].sort((a, b) => b.clientes - a.clientes).slice(0, 60),
    vendedores,
    cubo,
    quinz_faixas, quinz_filiais, quinz_corr_mix_pedidos: corr(clis.map((o) => new Set([...o.q1, ...o.q2]).size), clis.map((o) => o.peds.size))
  };
  fs.writeFileSync(path.join(__dirname, '..', 'public', `dados_mix${SUF}.json`), JSON.stringify(saida));
  console.log(JSON.stringify({ resumo: saida.resumo, faixas, estudo_quinzenas: saida.estudo_quinzenas }, null, 1));
}
main().catch((e) => { console.error('❌', e.message); process.exit(1); });
