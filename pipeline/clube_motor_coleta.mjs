// =========================================================================
// FICHA DO ARQUIVO: pipeline/clube_motor_coleta.mjs
// O QUE É: Motor Unificado SOMENTE LEITURA do Clube da Venda (TradePro).
//   - TIER 1 (tempo real): relatorioVenda (Filiais + Supervisores + Vendedores + Fornecedores ao vivo),
//     relatorioPedido via .xls (29 colunas por filial), relatorioAcompanhamentoDiarioVenda via .csv (20 colunas),
//     relatorioCheckinCheckout (via .xls), relatorioJustificativaRoteiro (via .xls) e painelPedido (nao_sinc).
//   - Inclui Clube Accounting Gate obrigatorio + logs 100% sem PII (repositório público).
// USO:
//   TP_USER=... TP_PASS=... node pipeline/clube_motor_coleta.mjs [AAAAMMDD] [--tier=1] [--dry-run] [--api]
// =========================================================================
import { chromium } from 'playwright';
import XLSX from 'xlsx';
import fs from 'fs';
import path from 'path';
import os from 'os';

const BASE = 'https://grupotriunfante.tradepro.com.br/grupotriunfante/';
const UNIDADES = { 2: 'TCA', 3: 'ABC', 4: 'TCV', 5: 'API', 6: 'TPA', 7: 'TCG', 9: 'TBL', 10: 'TPH', 11: 'MCD', 12: 'TSJ', 13: 'TBE' };
const FILIAIS = Object.values(UNIDADES);

const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
const diaArg = process.argv.find((a) => /^\d{8}$/.test(a));
const dia = diaArg || hojeSP();
const diaIso = `${dia.slice(0, 4)}-${dia.slice(4, 6)}-${dia.slice(6, 8)}`;
const diaBR = `${dia.slice(6, 8)}/${dia.slice(4, 6)}/${dia.slice(0, 4)}`;

const tierArg = (process.argv.find((a) => a.startsWith('--tier=')) || '--tier=1').split('=')[1];
const TIER = Number(tierArg) || 1;
const DRY_RUN = process.argv.includes('--dry-run');
const ENVIAR_API = process.argv.includes('--api') && !DRY_RUN;

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const semAc = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const num = (s) => {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const t = String(s || '').replace(/[R$\s%]/g, '');
  if (!t) return null;
  const neg = /^-/.test(t);
  const abs = t.replace(/^-/, '');
  const norm = (abs.includes(',') && abs.includes('.')) ? abs.replace(/\./g, '').replace(',', '.')
    : abs.includes(',') ? abs.replace(',', '.')
    : abs;
  const v = Number(norm);
  return Number.isFinite(v) ? (neg ? -v : v) : null;
};
const dataIso = (s) => {
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{2}:\d{2}(?::\d{2})?))?/);
  if (!m) return null;
  const ano = m[3].length === 2 ? '20' + m[3] : m[3];
  return `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}${m[4] ? ' ' + m[4] : ''}`;
};

async function garantirLogin(page) {
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    await page.goto(BASE + 'login.xhtml', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(5000);
    if (!/login\.xhtml/i.test(page.url())) {
      const ok = await page.evaluate(() => /Relat[oó]rio de Vendas|Filiais/i.test((document.body && document.body.innerText) || '')).catch(() => false);
      if (ok) return true;
    }
    for (let t = 0; t < 3; t++) {
      try {
        await page.locator('input[id$=":j_username"], input[name$=":j_username"]').first().fill(process.env.TP_USER, { timeout: 15000 });
        await page.locator('input[id$=":j_password"], input[name$=":j_password"]').first().fill(process.env.TP_PASS, { timeout: 15000 });
        await page.locator('input[type=submit]').click({ noWaitAfter: true, timeout: 15000 });
        break;
      } catch { await page.waitForTimeout(3000); }
    }
    for (let t = 0; t < 100; t++) {
      await page.waitForTimeout(1000);
      const tx = await page.evaluate(() => (document.body && document.body.innerText) || '').catch(() => '');
      if (/Relat[oó]rio de Vendas|Filiais/.test(tx)) return true;
    }
    log(`garantirLogin tentativa ${tentativa} nao entrou (url=${page.url().slice(0, 60)}); retry...`);
  }
  throw new Error('login no Clube nao entrou');
}

async function extrairTabelasVenda(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  if (/login\.xhtml/i.test(page.url())) {
    await garantirLogin(page);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  }
  const fim = Date.now() + 35000;
  while (Date.now() < fim) {
    await page.waitForTimeout(800);
    const T = await page.evaluate(() => [...document.querySelectorAll('table')].map((t) => ({
      cab: [...t.querySelectorAll('thead th')].map((x) => x.innerText.trim().replace(/\s+/g, ' ')),
      linhas: [...t.querySelectorAll('tbody tr')].map((r) => [...r.children].map((c) => c.innerText.trim().replace(/\s+/g, ' '))),
    }))).catch(() => []);
    const princ = T.find((x) => x.cab[0] === 'Código' || x.cab[0] === 'Unidade');
    const forn = T.find((x) => /^Fornecedor/i.test(x.cab[0] || ''));
    const nenhum = princ && princ.linhas.length === 1 && /Nenhum/i.test(princ.linhas[0].join(' '));
    if (princ && (princ.linhas.some((l) => /^\d+$/.test(l[0] || '')) || nenhum)) {
      return {
        principal: princ.linhas.filter((l) => /^\d+$/.test(l[0] || '')),
        fornecedores: forn ? forn.linhas.filter((l) => l.length >= 5 && l[0] && !/^TOTAL$/i.test(l[0])) : [],
      };
    }
  }
  return null;
}

const mapLinhaVenda = (l) => ({
  cod: l[0], nome: l[1], total_pedido: num(l[2]), total_faturado: num(l[3]), roteiros: num(l[4]),
  visitas_rota: num(l[5]), ped_rota: num(l[6]), ped_fora: num(l[7]), ped_total: num(l[8]),
  media_sku: num(l[9]), eficiencia: num(l[10]), eficacia: num(l[11]),
});

const mapFornecedor = (filial, l) => {
  const ehBrasil = filial === 'BRASIL';
  return {
    filial,
    fornecedor: String(l[0] || '').trim(),
    venda: num(l[1]),
    pct_venda: num(l[2]),
    positivacao: num(l[3]),
    pct_positivacao: num(l[4]),
    skus: ehBrasil ? null : num(l[5]),
    skus_total: ehBrasil ? null : num(l[6]),
    skus_vendidos: ehBrasil ? null : num(l[7]),
    filiais_lista: ehBrasil ? String(l[5] || '').trim() || null : null,
  };
};

async function selecionarFilialSelect(page, sig) {
  return page.evaluate((f) => {
    const s = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.text.trim() === 'TRIUNFANTE - ' + f));
    if (!s) return false;
    const opt = [...s.options].find((o) => o.text.trim() === 'TRIUNFANTE - ' + f);
    if (!opt) return false;
    if (s.value !== opt.value) {
      s.value = opt.value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }, sig).catch(() => false);
}

async function preencherDatas(page) {
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll('input')].filter((i) => /data.*_input$/i.test(i.id)).map((i) => i.id)
  ).catch(() => []);
  for (const id of ids) await page.locator(`[id="${id}"]`).fill(diaBR).catch(() => {});
}

function lerPlanilha(arq, anchorRegex) {
  const ext = path.extname(arq).toLowerCase();
  let rows;
  if (ext === '.csv') {
    const buf = fs.readFileSync(arq);
    const txtUtf = buf.toString('utf8');
    const txt = /Ã|/.test(txtUtf) ? buf.toString('latin1') : txtUtf;
    const wb = XLSX.read(txt, { type: 'string', raw: true });
    rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null, raw: false });
  } else {
    const wb = XLSX.readFile(arq);
    rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null, raw: false });
  }
  const hi = rows.findIndex((r) => r && r.some((c) => anchorRegex.test(semAc(c))));
  if (hi < 0) return { cab: [], linhas: [] };
  return { cab: rows[hi].map(semAc), linhas: rows.slice(hi + 1) };
}

async function coletarPedidosFilial(page, sig, tmpDir) {
  await page.goto(BASE + 'relatorioPedido.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2000);
  if (/login\.xhtml/i.test(page.url())) {
    await garantirLogin(page);
    await page.goto(BASE + 'relatorioPedido.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(2000);
  }
  await preencherDatas(page);
  const okFil = await selecionarFilialSelect(page, sig);
  if (!okFil) throw new Error('sem select filial');
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Gerar' }).first().click({ noWaitAfter: true, timeout: 15000 });

  let temDados = false, nenhum = false;
  for (let t = 0; t < 90; t++) {   // 28/11/2026: ABC/API/TBE estouravam 45 s (CLUBE_GATE 11:20)
    await page.waitForTimeout(1000);
    const st = await page.evaluate(() => {
      const pag = document.querySelector('.ui-paginator-current')?.innerText || '';
      const txt = (document.body && document.body.innerText) || '';
      const hasTbl = [...document.querySelectorAll('table')].some((tb) =>
        tb.querySelectorAll('thead th').length >= 10 && tb.querySelectorAll('tbody tr').length > 0 && !/Nenhum/i.test(tb.innerText || '')
      );
      return { hasTbl, nenhum: /Nenhum registro|Nenhum pedido/i.test(txt), pag };
    }).catch(() => ({ hasTbl: false, nenhum: false }));
    if (st.nenhum) { nenhum = true; break; }
    if (st.hasTbl) { temDados = true; break; }
  }
  if (nenhum) return [];
  if (!temDados) throw new Error('timeout consulta');

  const btnExcel = page.locator('button, a, input[type=submit]').filter({ hasText: /^\s*(Excel|Exportar para Excel|Exportar Excel)\s*$/i }).first();
  if (!(await btnExcel.count())) throw new Error('sem botao Excel');
  const dlProm = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
  await btnExcel.click({ timeout: 15000 }).catch(() => {});
  const dl = await dlProm;
  if (!dl) throw new Error('download .xls falhou');

  const arq = path.join(tmpDir, `ped_${sig}.xls`);
  await dl.saveAs(arq);
  try {
    const { cab, linhas } = lerPlanilha(arq, /^(PEDIDO|ID DO REPRESENTANTE)$/);
    const ix = (n) => cab.indexOf(n);
    const I = {
      id: ix('ID DO REPRESENTANTE'), rep: ix('REPRESENTANTE'), ped: ix('PEDIDO'), pw: ix('PEDIDO WINTHOR'),
      cli: ix('CLIENTE'), raz: ix('RAZAO SOCIAL'), ativ: ix('ATIVIDADE COMERCIAL'), mov: ix('MOVIMENTO'),
      p1: ix('PRAZO 1'), p2: ix('PRAZO 2'), p3: ix('PRAZO 3'), p4: ix('PRAZO 4'), p5: ix('PRAZO 5'),
      op: ix('OPERACAO'), port: ix('PORTADOR'), desc: ix('TOTAL DESCONTO'), dm: ix('SALDO DM'),
      tot: ix('TOTAL'), bloq: ix('TIPO BLOQUEIO'), sinc: ix('SINCRONIZADO'), conf: ix('CONFIRMADO'),
      exc: ix('EXCLUIDO'), ori: ix('ORIGEM'), di: ix('DATA INICIAL'), de: ix('DATA EMISSAO'),
      dr: ix('DATA DE RECEBIMENTO'), dl: ix('DATA LIBERACAO'), tel: ix('TELEFONE'), cint: ix('CODIGO INTEGRACAO'),
    };
    const out = [];
    for (const r of linhas) {
      const pedRaw = String(r[I.ped] ?? '').replace(/\D/g, '');
      const idRaw = String(r[I.id] ?? '').replace(/\D/g, '');
      if (!pedRaw && !idRaw) continue;
      const repStr = String(r[I.rep] || '').trim();
      const mRep = repStr.match(/^\s*(\d+)\s*-\s*(.*)$/);
      out.push({
        filial: sig,
        id: idRaw || null,
        rca_xls: idRaw || (mRep ? mRep[1] : ''),
        nome: (mRep ? mRep[2] : repStr).trim(),
        pedido: pedRaw || null,
        pedido_winthor: String(r[I.pw] ?? '').replace(/\D/g, '') || null,
        cliente: String(r[I.cli] ?? '').replace(/\D/g, '') || null,
        razao: r[I.raz] ? String(r[I.raz]).trim() : null,
        atividade_comercial: I.ativ >= 0 && r[I.ativ] ? String(r[I.ativ]).trim() : null,
        movimento: I.mov >= 0 && r[I.mov] ? String(r[I.mov]).trim() : null,
        prazo_1: I.p1 >= 0 && r[I.p1] != null ? String(r[I.p1]).trim() : null,
        prazo_2: I.p2 >= 0 && r[I.p2] != null ? String(r[I.p2]).trim() : null,
        prazo_3: I.p3 >= 0 && r[I.p3] != null ? String(r[I.p3]).trim() : null,
        prazo_4: I.p4 >= 0 && r[I.p4] != null ? String(r[I.p4]).trim() : null,
        prazo_5: I.p5 >= 0 && r[I.p5] != null ? String(r[I.p5]).trim() : null,
        operacao: I.op >= 0 && r[I.op] ? String(r[I.op]).trim() : null,
        portador: I.port >= 0 && r[I.port] ? String(r[I.port]).trim() : null,
        total_desconto: I.desc >= 0 ? num(r[I.desc]) : null,
        saldo_dm: I.dm >= 0 ? num(r[I.dm]) : null,
        total: num(r[I.tot]) || 0,
        tipo_bloqueio: I.bloq >= 0 && r[I.bloq] ? String(r[I.bloq]).trim() : null,
        sincronizado: I.sinc >= 0 && r[I.sinc] ? String(r[I.sinc]).trim() : null,
        confirmado: I.conf >= 0 && r[I.conf] ? String(r[I.conf]).trim() : null,
        excluido: I.exc >= 0 && r[I.exc] ? String(r[I.exc]).trim() : null,
        origem: I.ori >= 0 && r[I.ori] ? String(r[I.ori]).trim() : null,
        data_inicial: I.di >= 0 ? dataIso(r[I.di]) : null,
        data_emissao: I.de >= 0 ? dataIso(r[I.de]) : null,
        data_recebimento: I.dr >= 0 ? dataIso(r[I.dr]) : null,
        data_liberacao: I.dl >= 0 ? dataIso(r[I.dl]) : null,
        telefone: I.tel >= 0 && r[I.tel] ? String(r[I.tel]).trim() : null,
        codigo_integracao: I.cint >= 0 && r[I.cint] ? String(r[I.cint]).trim() : null,
      });
    }
    return out;
  } finally {
    fs.rmSync(arq, { force: true });
  }
}

async function coletarAcompFilial(page, sig, tmpDir, espera = 1200) {
  await page.goto(BASE + 'relatorioAcompanhamentoDiarioVenda.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2000);
  if (/login\.xhtml/i.test(page.url())) {
    await garantirLogin(page);
    await page.goto(BASE + 'relatorioAcompanhamentoDiarioVenda.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(2000);
  }
  await preencherDatas(page);
  const okFil = await selecionarFilialSelect(page, sig);
  if (!okFil) throw new Error('sem select filial');
  await page.waitForTimeout(espera);

  const btnCsv = page.locator('button, a, input[type=submit]').filter({ hasText: /^\s*Exportar para CSV\s*$/i }).first();
  if (!(await btnCsv.count())) throw new Error('sem botao CSV');
  const dlProm = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
  await btnCsv.click({ timeout: 15000 }).catch(() => {});
  const dl = await dlProm;
  if (!dl) throw new Error('download .csv falhou');

  const arq = path.join(tmpDir, `acomp_${sig}.csv`);
  await dl.saveAs(arq);
  try {
    const { cab, linhas } = lerPlanilha(arq, /^CODIGO VENDEDOR$/);
    const ix = (n) => cab.indexOf(n);
    const I = {
      sc: ix('CODIGO COORDENADOR'), sn: ix('COORDENADOR'), rca: ix('CODIGO VENDEDOR'), nome: ix('VENDEDOR'),
      cart: ix('CARTEIRA'), obj: ix('OBJECTIVO VISITAS') >= 0 ? ix('OBJECTIVO VISITAS') : ix('OBJETIVO VISITAS'),
      vis: ix('VISITAS'), pv: ix('PEDIDOS VENDA'), pr: ix('PEDIDOS NA ROTA'), pf: ix('PEDIDOS FORA DE ROTA'),
      tot: ix('TOTAL'), nv: ix('NAO VISITA'), nvd: ix('NAO VENDA'), p1: ix('PRIMEIRO PEDIDO'),
      pu: ix('ULTIMO PEDIDO'), val: ix('VALOR'), ef1: ix('EFICIECIA') >= 0 ? ix('EFICIECIA') : ix('EFICIENCIA'), ef2: ix('EFICACIA'),
    };
    const out = [];
    for (const r of linhas) {
      const rca = String(r[I.rca] ?? '').replace(/\D/g, '');
      if (!rca) continue;
      out.push({
        filial: sig,
        rca,
        sup_cod: I.sc >= 0 ? String(r[I.sc] ?? '').replace(/\D/g, '') || null : null,
        sup_nome: I.sn >= 0 && r[I.sn] ? String(r[I.sn]).trim() : null,
        nome: I.nome >= 0 && r[I.nome] ? String(r[I.nome]).trim() : null,
        carteira: I.cart >= 0 ? num(r[I.cart]) : null,
        objetivo_visitas: I.obj >= 0 ? num(r[I.obj]) : null,
        visitas: I.vis >= 0 ? num(r[I.vis]) : null,
        pedidos_venda: I.pv >= 0 ? num(r[I.pv]) : null,
        pedidos_rota: I.pr >= 0 ? num(r[I.pr]) : null,
        pedidos_fora: I.pf >= 0 ? num(r[I.pf]) : null,
        total_pedidos: I.tot >= 0 ? num(r[I.tot]) : null,
        nao_visita: I.nv >= 0 ? num(r[I.nv]) : null,
        nao_venda: I.nvd >= 0 ? num(r[I.nvd]) : null,
        primeiro_pedido: I.p1 >= 0 && r[I.p1] ? String(r[I.p1]).trim() : null,
        ultimo_pedido: I.pu >= 0 && r[I.pu] ? String(r[I.pu]).trim() : null,
        valor: I.val >= 0 ? num(r[I.val]) : null,
        eficiencia: I.ef1 >= 0 ? num(r[I.ef1]) : null,
        eficacia: I.ef2 >= 0 ? num(r[I.ef2]) : null,
      });
    }
    return out;
  } finally {
    fs.rmSync(arq, { force: true });
  }
}

async function lerTabelaDaTela(pg) {
  const rows = []; let cab = [], paginas = 0, ultimaAssin = '';
  for (let p = 0; p < 200; p++) {
    const fot = await pg.evaluate(() => {
      const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
      const tb = [...document.querySelectorAll('table')].filter((x) => x.querySelectorAll('thead th').length > 3 && x.querySelectorAll('tbody tr').length > 0)
        .sort((a, b) => b.querySelectorAll('tbody tr').length - a.querySelectorAll('tbody tr').length)[0];
      if (!tb) return null;
      const cab = [...tb.querySelectorAll('thead th')].map((th) => semAcento(th.innerText));
      const linhas = [...tb.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => String(td.innerText || '').trim())).filter((l) => l.length > 1);
      return { cab, linhas };
    });
    if (!fot) break;
    const assin = JSON.stringify(fot.linhas[0] || []) + fot.linhas.length;
    if (assin === ultimaAssin) break;          // pagina nao mudou: acabou
    ultimaAssin = assin; paginas++;
    if (!cab.length) cab = fot.cab;
    rows.push(...fot.linhas);
    const prox = pg.locator('.ui-paginator-next:not(.ui-state-disabled)').first();
    if (!(await prox.count())) break;
    await prox.click({ timeout: 10000 }).catch(() => {});
    await pg.waitForTimeout(1500);
  }
  return { cab, rows, paginas };
}

async function coletarExcelRelatorio(pg, nomePg, tmpDir, anchorRegex) {
  await pg.goto(BASE + nomePg + '.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  await pg.waitForTimeout(3000);
  await preencherDatas(pg);
  // 28/11/2026: nem toda tela chama o botao de 'Gerar' (CombosPromocionais estourava 15 s)
  let clicou = null;
  for (const nome of ['Gerar', 'Pesquisar', 'Consultar', 'Buscar', 'Filtrar']) {
    const b = pg.getByRole('button', { name: nome }).first();
    if (await b.count().catch(() => 0)) { await b.click({ noWaitAfter: true, timeout: 15000 }).catch(() => {}); clicou = nome; break; }
  }
  if (!clicou) console.log(`[rel] ${nomePg}: sem botao Gerar/Pesquisar — botoes: ${(await pg.evaluate(() => [...document.querySelectorAll('button, input[type=submit]')].map((b) => (b.innerText || b.value || '').trim()).filter(Boolean).slice(0, 15).join(' | ')).catch(() => '?'))}`);

  let status = 'wait';
  for (let t = 0; t < 180; t++) {
    await pg.waitForTimeout(1000);
    const st = await pg.evaluate(() => {
      const txt = (document.body && document.body.innerText) || '';
      const hasTbl = [...document.querySelectorAll('table')].some((x) => x.querySelectorAll('thead th').length > 3 && !/^D$/.test((x.querySelector('thead th') || {}).innerText || '') && x.querySelectorAll('tbody tr').length > 0 && !/Nenhum/i.test(x.innerText || ''));
      const pag = document.querySelector('.ui-paginator-current')?.innerText || '';
      return { hasTbl, nenhum: /Nenhum registro|Nenhum dado/i.test(txt), pag };
    }).catch(() => ({ hasTbl: false, nenhum: false, pag: '' }));
    if (st.nenhum) { status = 'vazio'; break; }
    if (st.hasTbl) { status = st.pag; break; }
  }
  // 28/11/2026: zero silencioso no Tier 2/3 — registra o motivo de cada relatorio
  if (status === 'vazio') { console.log(`[rel] ${nomePg}: tela diz 'Nenhum registro'`); return { rows: [], cab: [], total: 0 }; }
  if (status === 'wait') { console.log(`[rel] ${nomePg}: sem tabela em 180 s`); return null; }

  const totalPag = Number((status.match(/\((\d+)\s*regi/) || [])[1]) || 0;
  const btnExcel = pg.locator('button, a, input[type=submit]').filter({ hasText: /^\s*(Excel|Exportar para Excel|Exportar Excel)\s*$/i }).first();
  if (await btnExcel.count()) {
    const dlProm = pg.waitForEvent('download', { timeout: 60000 }).catch(() => null);
    await btnExcel.click({ timeout: 15000 }).catch(() => {});
    const dl = await dlProm;
    if (dl) {
      const arq = path.join(tmpDir, `${nomePg}.xls`);
      await dl.saveAs(arq);
      try {
        const p = lerPlanilha(arq, anchorRegex);
        console.log(`[rel] ${nomePg}: tela '${status}', excel ${p.cab.length ? p.linhas.length + ' linhas, cab=' + p.cab.slice(0, 12).join('|') : 'SEM CABECALHO ' + anchorRegex}`);
        if (p.cab.length) return { cab: p.cab, rows: p.linhas, total: p.linhas.length };
      } finally {
        fs.rmSync(arq, { force: true });
      }
    }
  }
  // 28/11/2026: tela sem Excel (ex.: Quilometragem) -> le a tabela da propria tela, pagina por pagina (ate 200)
  const doDom = await lerTabelaDaTela(pg).catch((e) => { console.log(`[rel] ${nomePg}: leitura da tela falhou: ${e && e.message}`); return null; });
  if (doDom && doDom.cab.length) {
    console.log(`[rel] ${nomePg}: sem Excel, lido da tela ${doDom.rows.length} linhas em ${doDom.paginas} pag, cab=${doDom.cab.slice(0, 12).join('|')}`);
    return { cab: doDom.cab, rows: doDom.rows, total: doDom.rows.length, aviso: 'lido_da_tela' };
  }
  console.log(`[rel] ${nomePg}: tela '${status}' mas sem botao/arquivo Excel`);
  return { cab: [], rows: [], total: totalPag, aviso: 'sem_excel' };
}

async function contarPainelPedido(pg) {
  await pg.goto(BASE + 'painelPedido.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  await pg.waitForTimeout(3000);
  await preencherDatas(pg);
  await pg.getByRole('button', { name: 'Gerar' }).first().click({ noWaitAfter: true, timeout: 15000 });
  for (let t = 0; t < 120; t++) {
    await pg.waitForTimeout(1000);
    const st = await pg.evaluate(() => {
      const pag = document.querySelector('.ui-paginator-current')?.innerText || '';
      const txt = (document.body && document.body.innerText) || '';
      const hasTbl = [...document.querySelectorAll('table')].some((x) => x.querySelectorAll('thead th').length > 3 && x.querySelectorAll('tbody tr').length > 0 && !/Nenhum/i.test(x.innerText || ''));
      return { hasTbl, nenhum: /Nenhum/i.test(txt), pag };
    }).catch(() => ({ hasTbl: false, nenhum: false, pag: '' }));
    if (st.nenhum) return 0;
    if (st.hasTbl) return Number((st.pag.match(/\((\d+)\s*regi/) || [])[1]) || 1;
  }
  return null;
}

if (!process.env.TP_USER || !process.env.TP_PASS) throw new Error('TP_USER / TP_PASS nao configurados');
if (![1, 2, 3].includes(TIER)) throw new Error(`Tier invalido (${TIER}). Use --tier=1, 2 ou 3.`);

const t0 = Date.now();
let falhas_raiz_flag = false;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clube-motor-'));
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const pags = await Promise.all([0, 1, 2, 3].map(() => ctx.newPage()));

const postApiClube = async (payload) => {
  if (!ENVIAR_API) return { ok: true, dry_run: true };
  if (!process.env.EVO_KEY) throw new Error('EVO_KEY nao configurada');
  const site = process.env.CEVEN_SITE_URL || 'https://ceven-cftv-matrix.pages.dev';
  const r = await fetch(`${site}/api/clube-carga`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Evo-Key': process.env.EVO_KEY },
    body: JSON.stringify({ dia: diaIso, lido_em: new Date().toISOString(), ...payload }),
    signal: AbortSignal.timeout(90000),
  });
  return r.json();
};

const extrairTabelaHtml = async (pg) => pg.evaluate(() => {
  const t = [...document.querySelectorAll('table')].find((tb) => tb.querySelectorAll('thead th').length >= 3 && tb.querySelectorAll('tbody tr').length > 0);
  if (!t) return { cab: [], rows: [] };
  return {
    cab: [...t.querySelectorAll('thead th')].map((x) => x.innerText.trim().replace(/\s+/g, ' ')),
    rows: [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.innerText.trim().replace(/\s+/g, ' '))),
  };
}).catch(() => ({ cab: [], rows: [] }));

const enviarEmLotes = async (campo, lista, tam = 350) => {
  for (let i = 0; i < lista.length; i += tam) {
    await postApiClube({ [campo]: lista.slice(i, i + tam) });
  }
};

try {
  await garantirLogin(pags[0]);
  log(`Motor Clube TIER ${TIER} | Dia ${diaIso} | dry_run=${DRY_RUN}`);

  if (TIER === 2) {
    const falhasT2 = [];
    // 1) relatorioAtendimento + relatorioQuilometragem + combos + broadcast + carga
    const atendimentos = [], kms = [], comboVenda = [], comboEstoque = [], alertas = [], saudeCarga = [];
    const rAtend = await coletarExcelRelatorio(pags[0], 'relatorioAtendimento', tmpDir, /^(CODIGO|REPRESENTANTE)$/).catch((e) => { falhasT2.push('atendimento:' + e.message); return null; });
    if (rAtend && rAtend.cab.length) {
      const ix = (n) => rAtend.cab.indexOf(n);
      const I = { cod: ix('CODIGO'), rep: ix('REPRESENTANTE'), tp: ix('TOTAL PEDIDO'), tt: ix('TOTAL TROCA'), rot: ix('ROTEIROS'), vis: ix('VISITA NAS ROTAS'), rend: ix('RENDIMENTO'), ini: ix('INICIO ROTA'), fim: ix('TERMINO ROTA'), oci: ix('TEMPO OSCIOSO') >= 0 ? ix('TEMPO OSCIOSO') : ix('TEMPO OCIOSO'), fil: ix('FILIAL') };
      for (const r of rAtend.rows) {
        const rca = String(r[I.cod] ?? '').replace(/\D/g, '');
        const fil = I.fil >= 0 ? (String(r[I.fil] || '').match(/\b([A-Z]{3})\b/) || [])[1] : null;
        if (!rca || !fil) continue;
        atendimentos.push({ filial: fil, rca, nome: I.rep >= 0 ? String(r[I.rep] || '').trim() : null, total_pedido: I.tp >= 0 ? num(r[I.tp]) : null, total_troca: I.tt >= 0 ? num(r[I.tt]) : null, roteiro: I.rot >= 0 ? num(r[I.rot]) : null, visitas_rota: I.vis >= 0 ? num(r[I.vis]) : null, rendimento: I.rend >= 0 ? num(r[I.rend]) : null, inicio_rota: I.ini >= 0 ? String(r[I.ini] || '').trim() || null : null, termino_rota: I.fim >= 0 ? String(r[I.fim] || '').trim() || null : null, tempo_ocioso: I.oci >= 0 ? String(r[I.oci] || '').trim() || null : null });
      }
    }

    const rKm = await coletarExcelRelatorio(pags[1], 'relatorioQuilometragem', tmpDir, /^(REPRESENTANTE|COORDENADOR)$/).catch((e) => { falhasT2.push('km:' + e.message); return null; });
    if (rKm && rKm.cab.length) {
      const ix = (n) => rKm.cab.indexOf(n);
      const I = { co: ix('COORDENADOR'), rep: ix('REPRESENTANTE'), prog: ix('KM PROGRAMADO'), perc: ix('KM PERCORRIDO'), dif: ix('KM DIFERENCA'), fil: ix('FILIAL') };
      for (const r of rKm.rows) {
        const repStr = String(r[I.rep] || ''), m = repStr.match(/^\s*(\d+)\s*-\s*(.*)$/);
        const rca = m ? m[1] : repStr.replace(/\D/g, '');
        const fil = I.fil >= 0 ? (String(r[I.fil] || '').match(/\b([A-Z]{3})\b/) || [])[1] : null;
        if (!rca || !fil) continue;
        kms.push({ filial: fil, rca, sup_cod: I.co >= 0 ? String(r[I.co] || '').split('-')[0].replace(/\D/g, '') || null : null, nome: m ? m[2].trim() : repStr.trim(), km_programado: I.prog >= 0 ? num(r[I.prog]) : null, km_percorrido: I.perc >= 0 ? num(r[I.perc]) : null, km_diferenca: I.dif >= 0 ? num(r[I.dif]) : null });
      }
    }

    const rCbProd = await coletarExcelRelatorio(pags[2], 'relatorioComboProduto', tmpDir, /^(PEDIDO|CODIGO PRODUTO)$/).catch((e) => { console.log('[rel] relatorioComboProduto ERRO: ' + (e && e.message)); return null; });   // 28/11: REPRESENTANTE tambem aparece na linha de filtros
    if (rCbProd && rCbProd.cab.length) {
      const ix = (n) => rCbProd.cab.indexOf(n);
      const ix2 = (...ns) => { for (const n of ns) { const k = ix(n); if (k >= 0) return k; } return -1; };   // 28/11: o xls real usa ID REPRESENTANTE / CPF/CNPJ CLIENTE / NUMERO PEDIDO
      const I = { rep: ix2('REPRESENTANTE', 'ID REPRESENTANTE'), cli: ix2('CLIENTE', 'CPF/CNPJ CLIENTE'), data: ix('DATA'), ped: ix2('PEDIDO', 'NUMERO PEDIDO'), cprod: ix('CODIGO PRODUTO'), dprod: ix('DESCRICAO PRODUTO'), ccb: ix('CODIGO COMBO'), dcb: ix('DESCRICAO COMBO'), qtd: ix('QUANTIDADE'), prc: ix('PRECO'), desc: ix('PERCENTUAL DE DESCONTO DO COMBO'), fil: ix('FILIAL') };
      for (const r of rCbProd.rows) {
        const ped = String(r[I.ped] ?? '').replace(/\D/g, ''), cp = String(r[I.cprod] ?? '').trim(), cc = String(r[I.ccb] ?? '').trim();
        const fil = I.fil >= 0 ? (String(r[I.fil] || '').match(/\b([A-Z]{3})\b/) || [])[1] : 'TODAS';
        if (!ped || !cp || !cc) continue;
        const repStr = String(r[I.rep] || ''); const m = repStr.match(/^\s*(\d+)/);
        comboVenda.push({ dia: dataIso(r[I.data]) || diaIso, filial: fil || 'TODAS', pedido: ped, cod_produto: cp, cod_combo: cc, rca: m ? m[1] : null, cliente: String(r[I.cli] ?? '').replace(/\D/g, '') || null, desc_produto: I.dprod >= 0 ? String(r[I.dprod] || '').trim() : null, desc_combo: I.dcb >= 0 ? String(r[I.dcb] || '').trim() : null, quantidade: num(r[I.qtd]), preco: num(r[I.prc]), pct_desconto: num(r[I.desc]) });
      }
    }

    const rCbEst = await coletarExcelRelatorio(pags[3], 'relatorioCombosPromocionais', tmpDir, /^(RCA|ID COMBO)$/).catch((e) => { console.log('[rel] relatorioCombosPromocionais ERRO: ' + (e && e.message)); return null; });
    if (rCbEst && rCbEst.cab.length) {
      const ix = (n) => rCbEst.cab.indexOf(n);
      const I = { rca: ix('RCA'), nome: ix('NOME'), id: ix('ID COMBO'), desc: ix('DESCRICAO COMBO'), edit: ix('EDITAVEL'), qv: ix('QTD VENDIDA'), verb: ix('VERBA'), ei: ix('ESTOQUE INICIAL'), ea: ix('ESTOQUE ATUAL'), fil: ix('FILIAL') };
      for (const r of rCbEst.rows) {
        const rca = String(r[I.rca] ?? '').replace(/\D/g, ''), cc = String(r[I.id] ?? '').trim();
        if (!rca || !cc) continue;
        const fil = I.fil >= 0 ? ((String(r[I.fil] || '').match(/\b([A-Z]{3})\b/) || [])[1] || 'TODAS') : 'TODAS';
        comboEstoque.push({ filial: fil, rca, cod_combo: cc, nome_rca: I.nome >= 0 ? String(r[I.nome] || '').trim() : null, desc_combo: I.desc >= 0 ? String(r[I.desc] || '').trim() : null, editavel: I.edit >= 0 ? String(r[I.edit] || '').trim() : null, qtd_vendida: num(r[I.qv]), verba: num(r[I.verb]), estoque_inicial: num(r[I.ei]), estoque_atual: num(r[I.ea]) });
      }
    }

    // relatorioBroadcast + relatorioCarga (tabelas HTML)
    for (const [pg, nomePg] of [[pags[0], 'relatorioBroadcast'], [pags[1], 'relatorioCarga']]) {
      await pg.goto(BASE + nomePg + '.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
      await pg.waitForTimeout(2500);
      await preencherDatas(pg);
      await pg.getByRole('button', { name: 'Gerar' }).first().click({ noWaitAfter: true, timeout: 15000 }).catch(() => {});
      await pg.waitForTimeout(6000);
      const t = await extrairTabelaHtml(pg);
      const cab = t.cab.map(semAc);
      const ix = (n) => cab.indexOf(n);
      if (nomePg === 'relatorioBroadcast') {
        const I = { cod: ix('CODIGO'), rep: ix('REPRESENTANTE'), ac: ix('ACAO'), desc: ix('DESCRICAO DA ACAO'), dh: ix('DATA/HORA') >= 0 ? ix('DATA/HORA') : ix('DATA') };
        for (const r of t.rows) {
          const rca = String(r[I.cod] ?? '').replace(/\D/g, '');
          const acao = I.ac >= 0 ? String(r[I.ac] || '').trim() : '';
          const dh = I.dh >= 0 ? (dataIso(r[I.dh]) || String(r[I.dh] || '').trim()) : '';
          if (!rca || !acao || !dh) continue;
          alertas.push({ filial: 'TODAS', rca, acao, data_hora: dh, nome: I.rep >= 0 ? String(r[I.rep] || '').trim() : null, descricao: I.desc >= 0 ? String(r[I.desc] || '').trim() : null });
        }
      } else {
        const I = { arq: ix('ARQUIVO ERRO'), di: ix('DATA INICIAL'), df: ix('DATA FINAL'), st: ix('STATUS CARGA') };
        for (const r of t.rows) {
          const arq = I.arq >= 0 ? String(r[I.arq] || '').trim() : '';
          const di = I.di >= 0 ? String(r[I.di] || '').trim() : '';
          if (!arq || !di) continue;
          saudeCarga.push({ arquivo_erro: arq, data_inicial: di, data_final: I.df >= 0 ? String(r[I.df] || '').trim() : null, status_carga: I.st >= 0 ? String(r[I.st] || '').trim() : null });
        }
      }
    }

    if (ENVIAR_API) {
      await enviarEmLotes('atendimento_dia', atendimentos);
      await enviarEmLotes('km_dia', kms);
      await enviarEmLotes('combo_venda', comboVenda);
      await enviarEmLotes('combo_estoque', comboEstoque);
      await enviarEmLotes('alerta_aparelho', alertas);
      await enviarEmLotes('saude_carga', saudeCarga);
    }
    log('CLUBE_TIER2 ' + JSON.stringify({ dia: diaIso, duracao_s: Math.round((Date.now() - t0) / 1000), atendimentos: atendimentos.length, kms: kms.length, combo_venda: comboVenda.length, combo_estoque: comboEstoque.length, alertas: alertas.length, saude_carga: saudeCarga.length, falhas: falhasT2 }));
  } else if (TIER === 3) {
    const carteiraCli = [], produtos = [], reps = [], mixFoco = [];
    // 1) Carteira Clientes CSV por filial (GPS, dias sem visita, comprador, telefone)
    let kc = 0;
    await Promise.all([pags[0], pags[1]].map(async (pg) => {
      while (kc < FILIAIS.length) {
        const sig = FILIAIS[kc++];
        try {
          await pg.goto(BASE + 'relatorioCarteiraClientes.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 });
          await pg.waitForTimeout(2500);
          if (!(await selecionarFilialSelect(pg, sig))) continue;
          await pg.waitForTimeout(1500);
          const btnCsv = pg.locator('button, a, input[type=submit]').filter({ hasText: /^\s*Exportar para CSV\s*$/i }).first();
          if (!(await btnCsv.count())) continue;
          const dlProm = pg.waitForEvent('download', { timeout: 90000 }).catch(() => null);
          await btnCsv.click({ timeout: 15000 }).catch(() => {});
          const dl = await dlProm;
          if (!dl) continue;
          const arq = path.join(tmpDir, `cart_${sig}.csv`);
          await dl.saveAs(arq);
          try {
            const { cab, linhas } = lerPlanilha(arq, /^CODIGO CLIENTE$/);
            const ix = (n) => cab.indexOf(n);
            const I = { cli: ix('CODIGO CLIENTE'), cnpj: ix('CNPJ'), raz: ix('CLIENTE'), fan: ix('FANTASIA'), ativ: ix('ATIVIDADE COMERCIAL'), cid: ix('CIDADE'), bai: ix('BAIRRO'), end: ix('ENDERECO'), lat: ix('LATITUDE'), lon: ix('LONGITUDE'), comp: ix('COMPRADOR'), tel: ix('TELEFONE'), freq: ix('FREQUENCIA'), vis: ix('VISITA'), dias: ix('DIAS SEM VISITA'), st: ix('STATUS'), rca: ix('ID'), rep: ix('REPRESENTANTE') };
            let n = 0;
            for (const r of linhas) {
              const cli = String(r[I.cli] ?? '').replace(/\D/g, ''), rca = String(r[I.rca] ?? '').replace(/\D/g, '');
              if (!cli || !rca) continue;
              carteiraCli.push({ filial: sig, rca, cliente: cli, cnpj: String(r[I.cnpj] || '').trim(), razao: I.raz >= 0 ? String(r[I.raz] || '').trim() : null, fantasia: I.fan >= 0 ? String(r[I.fan] || '').trim() : null, atividade_comercial: I.ativ >= 0 ? String(r[I.ativ] || '').trim() : null, cidade: I.cid >= 0 ? String(r[I.cid] || '').trim() : null, bairro: I.bai >= 0 ? String(r[I.bai] || '').trim() : null, endereco: I.end >= 0 ? String(r[I.end] || '').trim() : null, latitude: num(r[I.lat]), longitude: num(r[I.lon]), comprador: I.comp >= 0 ? String(r[I.comp] || '').trim() : null, telefone: I.tel >= 0 ? String(r[I.tel] || '').trim() : null, frequencia: I.freq >= 0 ? String(r[I.freq] || '').trim() : null, visita: I.vis >= 0 ? String(r[I.vis] || '').trim() : null, dias_sem_visita: I.dias >= 0 ? num(r[I.dias]) : null, status: I.st >= 0 ? String(r[I.st] || '').trim() : null, nome_rca: I.rep >= 0 ? String(r[I.rep] || '').trim() : null });
              n++;
            }
            log(sig, 'carteira CSV:', n);
          } finally { fs.rmSync(arq, { force: true }); }
        } catch (e) { log(sig, 'carteira FALHOU:', String(e.message || e).slice(0, 80)); }
      }
    }));

    // 28/11/2026: CODFILIAL do representante nao traz a sigla -> filial pela Gestao de Equipe (rca; nome desempata)
    const gestao = new Map();
    try {
      const m = await (await fetch('https://ceven-cftv-matrix.pages.dev/api/tv-mostra', { signal: AbortSignal.timeout(30000) })).json();
      for (const [fil, lista] of Object.entries(m.filiais || {})) for (const v of lista || []) {
        if (!v || v.rca == null) continue; const k = String(v.rca);
        if (!gestao.has(k)) gestao.set(k, []); gestao.get(k).push({ filial: String(fil).toUpperCase().slice(0, 3), nome: v.nome });
      }
    } catch (e) { console.log('[rel] tv-mostra indisponivel: ' + (e && e.message)); }
    const filialPelaGestao = (rca, nome) => {
      const L = gestao.get(String(rca)) || [];
      const fs3 = [...new Set(L.map((x) => x.filial))];
      if (fs3.length === 1) return fs3[0];
      const n = semAc(nome);
      const m = n ? L.find((x) => semAc(x.nome) === n) : null;
      return m ? m.filial : null;
    };
    // 2) produto.xhtml (.xls 8.973 SKUs) e representante.xhtml (.xls Tipo Canal)
    for (const [pg, nomePg] of [[pags[2], 'produto'], [pags[3], 'representante']]) {
      try {
        await pg.goto(BASE + nomePg + '.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await pg.waitForTimeout(3000);
        // 28/11/2026: produto nao baixava em 240 s — o Excel pode exigir a pesquisa antes
        for (const nomeB of ['Pesquisar', 'Gerar', 'Buscar', 'Consultar']) {
          const b = pg.getByRole('button', { name: nomeB }).first();
          if (await b.count().catch(() => 0)) { await b.click({ noWaitAfter: true, timeout: 15000 }).catch(() => {}); console.log(`[rel] ${nomePg}: clicou ${nomeB}`); await pg.waitForTimeout(8000); break; }
        }
        const btnExcel = pg.locator('button, a, input[type=submit]').filter({ hasText: /^\s*(Excel|Exportar para Excel|Exportar Excel)\s*$/i }).first();
        if (!(await btnExcel.count())) { console.log(`[rel] ${nomePg}: sem botao Excel — botoes: ${(await pg.evaluate(() => [...document.querySelectorAll('button, a, input[type=submit]')].map((b) => (b.innerText || b.value || '').trim()).filter(Boolean).slice(0, 20).join(' | ')).catch(() => '?'))}`); continue; }
        const dlProm = pg.waitForEvent('download', { timeout: 240000 }).catch(() => null);   // 28/11: produto (8.973 SKUs) passava de 90 s
        await btnExcel.click({ timeout: 15000 }).catch(() => {});
        const dl = await dlProm;
        if (!dl) { console.log(`[rel] ${nomePg}: clicou Excel e nao baixou em 240 s`); continue; }
        const arq = path.join(tmpDir, `${nomePg}.xls`);
        await dl.saveAs(arq);
        try {
          if (nomePg === 'produto') {
            const { cab, linhas } = lerPlanilha(arq, /^CODIGO$/);
            console.log(`[rel] produto: ${linhas.length} linhas, cab=${cab.slice(0, 14).join('|')}`);
            const ix = (n) => cab.indexOf(n);
            const I = { cod: ix('CODIGO'), desc: ix('DESCRICAO'), simp: ix('DESCRICAO SIMPLIFICADA'), forn: ix('FORNECEDOR'), prio: ix('PRIORIDADE'), est: ix('ESTOQUE'), qcx: ix('QUANTIDADE CAIXA'), un: ix('UNIDADE'), emb: ix('EMBALAGEM'), ean: ix('EAN 13'), dun: ix('DUN 14') };
            for (const r of linhas) {
              const cod = String(r[I.cod] ?? '').trim();
              if (!cod) continue;
              produtos.push({ codigo: cod, descricao: I.desc >= 0 ? String(r[I.desc] || '').trim() : null, desc_simplificada: I.simp >= 0 ? String(r[I.simp] || '').trim() : null, fornecedor: I.forn >= 0 ? String(r[I.forn] || '').trim() : null, prioridade: I.prio >= 0 ? String(r[I.prio] || '').trim() : null, estoque: num(r[I.est]), qtd_caixa: num(r[I.qcx]), unidade: I.un >= 0 ? String(r[I.un] || '').trim() : null, embalagem: I.emb >= 0 ? String(r[I.emb] || '').trim() : null, ean13: I.ean >= 0 ? String(r[I.ean] || '').trim() : null, dun14: I.dun >= 0 ? String(r[I.dun] || '').trim() : null });
            }
          } else {
            const { cab, linhas } = lerPlanilha(arq, /^CODIGO$/);
            console.log(`[rel] representante: ${linhas.length} linhas · CODFILIAL ex.: ${linhas.slice(0, 3).map((l) => l[cab.indexOf('CODFILIAL')]).join(', ')}`);
            let semFil = 0;
            process.on('exit', () => console.log(`[rel] representante sem filial: ${semFil}`));
            const ix = (n) => cab.indexOf(n);
            const I = { cod: ix('CODIGO'), nome: ix('NOME'), tel: ix('TELEFONE'), imei: ix('IMEI'), ver: ix('VERSAO'), sup: ix('SUPERVISOR'), fil: ix('CODFILIAL'), ef: ix('CALCULA EFICIENCIA / EFICACIA'), ck: ix('CHECKIN E CHECKOUT OBRIGATORIOS'), at: ix('ATIVO'), on: ix('ONLINE'), tc: ix('TIPO CANAL'), cp: ix('CARGA PENDENTE'), em: ix('EMAIL') };
            // CODFILIAL numerico -> sigla, aprendido dos representantes que a Gestao reconhece (so vale se o numero aponta sempre para a mesma sigla)
            const votos = new Map();
            for (const r of linhas) { const cf = String(r[I.fil] ?? '').trim(), sg = filialPelaGestao(String(r[I.cod] ?? '').replace(/\D/g, ''), I.nome >= 0 ? r[I.nome] : ''); if (!cf || !sg) continue; if (!votos.has(cf)) votos.set(cf, new Map()); votos.get(cf).set(sg, (votos.get(cf).get(sg) || 0) + 1); }
            const codParaSigla = new Map();
            for (const [cf, m] of votos) { const ord = [...m.entries()].sort((a, b) => b[1] - a[1]); const tot = ord.reduce((t, x) => t + x[1], 0); if (ord[0][1] / tot >= 0.95) codParaSigla.set(cf, ord[0][0]); }
            console.log(`[rel] CODFILIAL -> sigla: ${[...codParaSigla].map(([a, b]) => a + '=' + b).join(' ')}`);
            for (const r of linhas) {
              const rca = String(r[I.cod] ?? '').replace(/\D/g, '');
              const fil = String((I.fil >= 0 ? r[I.fil] : '') || '').match(/\b([A-Z]{3})\b/)?.[1] || filialPelaGestao(rca, I.nome >= 0 ? r[I.nome] : '') || codParaSigla.get(String(r[I.fil] ?? '').trim()) || null;
              if (!rca || !fil) { semFil++; continue; }
              reps.push({ filial: fil, rca, nome: I.nome >= 0 ? String(r[I.nome] || '').trim() : null, supervisor: I.sup >= 0 ? String(r[I.sup] || '').trim() : null, tipo_canal: I.tc >= 0 ? String(r[I.tc] || '').trim() : null, telefone: I.tel >= 0 ? String(r[I.tel] || '').trim() : null, email: I.em >= 0 ? String(r[I.em] || '').trim() : null, imei: I.imei >= 0 ? String(r[I.imei] || '').trim() : null, versao: I.ver >= 0 ? String(r[I.ver] || '').trim() : null, ativo: I.at >= 0 ? String(r[I.at] || '').trim() : null, online: I.on >= 0 ? String(r[I.on] || '').trim() : null, carga_pendente: I.cp >= 0 ? String(r[I.cp] || '').trim() : null, calcula_eficiencia: I.ef >= 0 ? String(r[I.ef] || '').trim() : null, checkin_obrigatorio: I.ck >= 0 ? String(r[I.ck] || '').trim() : null });
            }
          }
        } finally { fs.rmSync(arq, { force: true }); }
      } catch (e) { log(nomePg, 'FALHOU:', String(e.message || e).slice(0, 80)); }
    }

    // 3) foco_atividade.xhtml (Mix Foco / Promocao / Lancamento)
    await pags[2].goto(BASE + 'foco_atividade.xhtml', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    await pags[2].waitForTimeout(2500);
    const tFoco = await extrairTabelaHtml(pags[2]);
    if (tFoco.cab.length) {
      const cab = tFoco.cab.map(semAc), ix = (n) => cab.indexOf(n);
      const I = { id: ix('ID'), di: ix('DATA INICIAL'), df: ix('DATA FINAL'), desc: ix('DESCRICAO'), prod: ix('PRODUTO'), tp: ix('TIPO') };
      for (const r of tFoco.rows) {
        const id = String(r[I.id] ?? '').trim();
        if (!id || !/^\d+$/.test(id)) continue;
        mixFoco.push({ id, data_inicial: I.di >= 0 ? dataIso(r[I.di]) || String(r[I.di] || '') : null, data_final: I.df >= 0 ? dataIso(r[I.df]) || String(r[I.df] || '') : null, descricao: I.desc >= 0 ? String(r[I.desc] || '').trim() : null, produto: I.prod >= 0 ? String(r[I.prod] || '').trim() : null, tipo: I.tp >= 0 ? String(r[I.tp] || '').trim() : null });
      }
    }

    if (ENVIAR_API) {
      await enviarEmLotes('carteira_cliente', carteiraCli, 300);
      await enviarEmLotes('produto', produtos, 400);
      await enviarEmLotes('representante', reps, 300);
      await enviarEmLotes('mix_foco', mixFoco, 100);
    }
    log('CLUBE_TIER3 ' + JSON.stringify({ dia: diaIso, duracao_s: Math.round((Date.now() - t0) / 1000), carteira: carteiraCli.length, produtos: produtos.length, representantes: reps.length, mix_foco: mixFoco.length }));
  } else {

  // TIER 1: relatorioVenda: Raiz + 11 Filiais (Fornecedores ao vivo) + Supervisores + Vendedores
  // 27/11/2026 (dry-run 46053791238): a 1a leitura da raiz logo apos o login estourava 35s -> ate 3 tentativas
  let raiz = null;
  for (let tr = 0; tr < 3 && !raiz; tr++) {
    raiz = await extrairTabelasVenda(pags[0], `${BASE}relatorioVenda.xhtml?di=${dia}&df=${dia}&fo=-1`);
    if (!raiz) { log(`Raiz tentativa ${tr + 1} sem tabela; repetindo`); await pags[0].waitForTimeout(3000); }
  }
  if (!raiz) falhas_raiz_flag = true;
  const filiaisRaiz = new Map();
  const fornecedoresDia = [];
  if (raiz) {
    for (const l of raiz.principal) {
      const m = String(l[1] || '').match(/TRIUNFANTE\s*-\s*([A-Z]{3})\b/i);
      if (m) filiaisRaiz.set(m[1].toUpperCase(), num(l[3]) || 0); // col 3 = Total Pedido
    }
    for (const f of raiz.fornecedores) fornecedoresDia.push(mapFornecedor('BRASIL', f));
    log('Raiz filiais:', filiaisRaiz.size, '| Fornecedores Brasil:', raiz.fornecedores.length);
  }

  const tarefas = [], falhas = [];
  if (falhas_raiz_flag) falhas.push('raiz');
  for (const [fi, sig] of Object.entries(UNIDADES)) {
    let rFil = await extrairTabelasVenda(pags[0], `${BASE}relatorioVenda.xhtml?di=${dia}&df=${dia}&fo=-1&fi=${fi}&n=PAUTA`);
    if (!rFil) rFil = await extrairTabelasVenda(pags[0], `${BASE}relatorioVenda.xhtml?di=${dia}&df=${dia}&fo=-1&fi=${fi}&n=PAUTA`);
    if (!rFil) { falhas.push(`${sig}:pauta`); log(sig, 'PAUTA FALHOU'); continue; }
    for (const s of rFil.principal) tarefas.push({ sig, fi, sup: s[0], supNome: s[1] });
    for (const f of rFil.fornecedores) fornecedoresDia.push(mapFornecedor(sig, f));
    log(sig, rFil.principal.length + ' sups |', rFil.fornecedores.length + ' fornecedores');
  }

  const vendedores = [], pendSup = [];
  let k = 0;
  await Promise.all(pags.map(async (pg) => {
    while (k < tarefas.length) {
      const x = tarefas[k++];
      let rV = await extrairTabelasVenda(pg, `${BASE}relatorioVenda.xhtml?di=${dia}&df=${dia}&fo=-1&fi=${x.fi}&n=REPRESENTANTE&co=${x.sup}`);
      if (!rV) rV = await extrairTabelasVenda(pg, `${BASE}relatorioVenda.xhtml?di=${dia}&df=${dia}&fo=-1&fi=${x.fi}&n=REPRESENTANTE&co=${x.sup}`);
      if (!rV) { pendSup.push(x); continue; }
      for (const l of rV.principal) vendedores.push({ filial: x.sig, sup_cod: x.sup, sup_nome: x.supNome, ...mapLinhaVenda(l), rca: l[0] });
    }
  }));
  // 27/11/2026: repescagem sequencial (sem concorrencia) dos supervisores que falharam nas 2 tentativas paralelas
  for (const x of pendSup) {
    let rV = null;
    for (let tr = 0; tr < 2 && !rV; tr++) {
      await pags[0].waitForTimeout(2000);
      rV = await extrairTabelasVenda(pags[0], `${BASE}relatorioVenda.xhtml?di=${dia}&df=${dia}&fo=-1&fi=${x.fi}&n=REPRESENTANTE&co=${x.sup}`);
    }
    if (!rV) { falhas.push(`${x.sig}:sup_${x.sup}`); continue; }
    log(`${x.sig} sup_${x.sup} recuperado na repescagem`);
    for (const l of rV.principal) vendedores.push({ filial: x.sig, sup_cod: x.sup, sup_nome: x.supNome, ...mapLinhaVenda(l), rca: l[0] });
  }

  // 2) Pedidos (.xls por filial, 29 colunas) + Acompanhamento Diario (.csv por filial, 20 colunas) em 2 abas
  const pedidosRaw = [], acompMap = new Map();
  let kf = 0;
  await Promise.all([pags[0], pags[1]].map(async (pg) => {
    while (kf < FILIAIS.length) {
      const sig = FILIAIS[kf++];
      try {
        let ps; try { ps = await coletarPedidosFilial(pg, sig, tmpDir); } catch (e1) { log(sig, 'pedidos .xls 2a tentativa:', String(e1.message || e1).slice(0, 60)); ps = await coletarPedidosFilial(pg, sig, tmpDir); }
        pedidosRaw.push(...ps);
        log(sig, 'pedidos .xls:', ps.length);
      } catch (e) {
        falhas.push(`${sig}:pedidos_xls(${String(e.message || e).slice(0, 40)})`);
        log(sig, 'pedidos .xls FALHOU:', String(e.message || e).slice(0, 80));
      }
      try {
        // 29/11/2026: a TSJ gravava a copia da MCD (53 linhas iguais, supervisores da MCD). Trava: o CSV tem que ter os vendedores DESTA filial
        // (lista de vendedores do Clube). Errado = tenta 1 vez com mais espera; continua errado = descarta (nunca grava dado de outra filial).
        const daFil = new Set(vendedores.filter((v) => v.filial === sig).map((v) => String(v.rca).replace(/\D/g, '')));
        const confere = (L) => !daFil.size || !L.length || L.filter((x) => daFil.has(String(x.rca))).length / L.length >= 0.5;
        let acs = await coletarAcompFilial(pg, sig, tmpDir);
        if (!confere(acs)) { log(sig, 'acomp .csv de OUTRA filial; tentando de novo'); await pg.waitForTimeout(4000); acs = await coletarAcompFilial(pg, sig, tmpDir, 5000); }
        if (!confere(acs)) { falhas.push(`${sig}:acomp_csv(filial errada)`); log(sig, 'acomp .csv DESCARTADO: vendedores nao batem com a filial'); acs = []; }
        for (const a of acs) acompMap.set(`${a.filial}|${a.rca}`, a);
        log(sig, 'acomp .csv:', acs.length);
      } catch (e) {
        falhas.push(`${sig}:acomp_csv(${String(e.message || e).slice(0, 40)})`);
        log(sig, 'acomp .csv FALHOU:', String(e.message || e).slice(0, 80));
      }
    }
  }));

  // Resolver RCA definitivo para pedidos
  const vendFilRca = new Set(vendedores.map((v) => `${v.filial}|${v.rca}`));
  const pedidos = pedidosRaw.map((p) => {
    const pwCand = p.pedido_winthor && p.pedido_winthor.length >= 7 ? p.pedido_winthor.slice(0, -6) : '';
    const pedCand = p.pedido && p.pedido.length >= 7 ? p.pedido.slice(0, -6) : '';
    let rca = p.rca_xls || '';
    if (!vendFilRca.has(`${p.filial}|${rca}`)) {
      if (pwCand && vendFilRca.has(`${p.filial}|${pwCand}`)) rca = pwCand;
      else if (pedCand && vendFilRca.has(`${p.filial}|${pedCand}`)) rca = pedCand;
    }
    return { ...p, rca: rca || p.rca_xls || '' };
  });

  // 3) Checkin/Checkout (.xls), Justificativas (.xls) e Painel de Pedidos (nao_sinc)
  const [ckRes, juRes, naoSinc] = await Promise.all([
    coletarExcelRelatorio(pags[1], 'relatorioCheckinCheckout', tmpDir, /^CODIGO$/),
    coletarExcelRelatorio(pags[2], 'relatorioJustificativaRoteiro', tmpDir, /^(ID|REPRESENTANTE)$/),
    contarPainelPedido(pags[3]),
  ]);

  const porCodVend = new Map();
  for (const v of vendedores) { if (!porCodVend.has(v.rca)) porCodVend.set(v.rca, []); porCodVend.get(v.rca).push(v); }
  const filialDe = (cod, nome) => {
    const L = porCodVend.get(String(cod)) || [];
    if (L.length === 1) return L[0].filial;
    const m = L.find((v) => semAc(v.nome) === semAc(nome));
    return m ? m.filial : null;
  };

  const checkins = [];
  if (ckRes && ckRes.cab.length) {
    const ix = (n) => ckRes.cab.indexOf(n);
    const I = { cod: ix('CODIGO'), tipo: ix('TIPO'), dh: ix('DATA E HORA'), rep: ix('REPRESENTANTE'), cli: ix('CODIGO CLIENTE'), cnpj: ix('CNPJ'), raz: ix('RAZAO SOCIAL'), fan: ix('FANTASIA') };
    for (const r of ckRes.rows) {
      if (!r[I.cod]) continue;
      const repStr = String(r[I.rep] || ''), m = repStr.match(/^\s*(\d+)\s*-\s*(.*)$/);
      const rca = m ? m[1] : '';
      const nomeR = (m ? m[2] : repStr).trim();
      checkins.push({ codigo: String(r[I.cod]).trim(), tipo: String(r[I.tipo] || '').trim(), data_hora: dataIso(r[I.dh]), rca, nome: nomeR, filial: filialDe(rca, nomeR), cliente: String(r[I.cli] || '').replace(/\D/g, ''), cnpj: String(r[I.cnpj] || '').trim(), razao: String(r[I.raz] || '').trim(), fantasia: String(r[I.fan] || '').trim() });
    }
  }
  const justificativas = [];
  if (juRes && juRes.cab.length) {
    const ix = (n) => juRes.cab.indexOf(n);
    const I = { id: ix('ID'), co: ix('COORDENADOR'), rep: ix('REPRESENTANTE'), cli: ix('CODIGO CLIENTE'), cnpj: ix('CPF/CNPJ'), raz: ix('RAZAO SOCIAL'), fan: ix('FANTASIA'), dias: ix('DIAS SEM COMPRAR'), mot: ix('MOTIVO NAO VISITA'), dh: ix('DATA'), obs: ix('OBSERVACAO') };
    for (const r of juRes.rows) {
      if (!r[I.id]) continue;
      const [rc, ...rn] = String(r[I.rep] || '').split(' - '), [sc] = String(r[I.co] || '').split(' - ');
      const rca = rc.trim(), nomeR = rn.join(' - ').trim();
      justificativas.push({ id: String(r[I.id]).trim(), sup_cod: sc.trim(), rca, nome: nomeR, filial: filialDe(rca, nomeR), cliente: String(r[I.cli] || '').replace(/\D/g, ''), cnpj: String(r[I.cnpj] || '').trim(), razao: String(r[I.raz] || '').trim(), fantasia: String(r[I.fan] || '').trim(), dias_sem_comprar: num(r[I.dias]), motivo: String(r[I.mot] || '').trim(), data_hora: dataIso(r[I.dh]), obs: r[I.obs] ? String(r[I.obs]).trim() : null });
    }
  }

  // 4) Clube Accounting Gate (zero PII)
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const somaVendedores = round2(vendedores.reduce((s, v) => s + (v.total_pedido || 0), 0));
  const somaFiliaisRaiz = round2([...filiaisRaiz.values()].reduce((s, v) => s + (v || 0), 0));
  const somaFornBrasil = round2(fornecedoresDia.filter((f) => f.filial === 'BRASIL').reduce((s, f) => s + (f.venda || 0), 0));
  const pedValidos = pedidos.filter((p) => !/BONIF/i.test(p.operacao || '') && !/^SIM$/i.test(p.excluido || ''));
  const somaPedidosXls = round2(pedValidos.reduce((s, p) => s + (p.total || 0), 0));
  const acompLista = [...acompMap.values()];
  const somaAcomp = round2(acompLista.reduce((s, a) => s + (a.valor || 0), 0));

  const gate = {
    dia: diaIso,
    tier: TIER,
    duracao_s: Math.round((Date.now() - t0) / 1000),
    vendedores: vendedores.length,
    fornecedores_dia: fornecedoresDia.length,
    acompanhamento_dia: acompLista.length,
    pedidos_xls: pedidos.length,
    pedidos_venda_validos: pedValidos.length,
    pct_pedidos_com_rca: pedidos.length ? round2((pedidos.filter((p) => p.rca).length / pedidos.length) * 100) : 100,
    checkins: checkins.length,
    justificativas: justificativas.length,
    nao_sinc: naoSinc,
    soma_vendedores: somaVendedores,
    soma_filiais_raiz: somaFiliaisRaiz,
    soma_fornecedores_brasil: somaFornBrasil,
    soma_pedidos_xls_venda: somaPedidosXls,
    soma_acompanhamento_csv: somaAcomp,
    falhas,
    aprovado: falhas.length === 0 && vendedores.length >= 300,
  };
  console.log('CLUBE_GATE ' + JSON.stringify(gate));

  if (ENVIAR_API) {
    if (!process.env.EVO_KEY) throw new Error('EVO_KEY nao configurada');
    const site = process.env.CEVEN_SITE_URL || 'https://ceven-cftv-matrix.pages.dev';
    const lidoEm = new Date().toISOString();
    const postClube = (payload) => fetch(`${site}/api/clube-carga`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Evo-Key': process.env.EVO_KEY },
      body: JSON.stringify({ dia: diaIso, lido_em: lidoEm, ...payload }),
      signal: AbortSignal.timeout(60000),
    }).then((x) => x.json());

    await postClube({
      vendedores,
      fornecedores_dia: fornecedoresDia.slice(0, 300),
      acompanhamento_dia: acompLista.slice(0, 300),
      rodada: { vendedores: vendedores.length, checkins: checkins.length, justificativas: justificativas.length, nao_sinc: naoSinc, falhas: falhas.join(', '), duracao_s: gate.duracao_s, gate_json: gate },
    });
    for (let i = 300; i < fornecedoresDia.length; i += 400) await postClube({ fornecedores_dia: fornecedoresDia.slice(i, i + 400) });
    for (let i = 300; i < acompLista.length; i += 400) await postClube({ acompanhamento_dia: acompLista.slice(i, i + 400) });
    for (let i = 0; i < pedidos.length; i += 300) await postClube({ pedidos: pedidos.slice(i, i + 300), sem_sync_status: i + 300 < pedidos.length });
    for (let i = 0; i < checkins.length; i += 600) await postClube({ checkins: checkins.slice(i, i + 600) });
    for (let i = 0; i < justificativas.length; i += 600) await postClube({ justificativas: justificativas.slice(i, i + 600) });
    log('API /api/clube-carga concluida');
  }
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  await browser.close();
}
