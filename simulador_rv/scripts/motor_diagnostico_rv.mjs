import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataPath = path.resolve(__dirname, '..', 'dados', 'snapshot_d1_2026-11-27.json');
if (!fs.existsSync(dataPath)) {
  console.error(`Snapshot não encontrado em ${dataPath}`);
  process.exit(1);
}

const rawData = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
console.log('Snapshot carregado com sucesso.');

// Helper para parse de dados em JSON se colunas promovidas forem nulas
function extrairCampos(row) {
  let fat_liq = row.fat_liq;
  let meta = row.meta;
  let pos = row.pos;
  let meta_pos = row.meta_pos;
  let mix = row.mix;
  let mc_rs = row.mc_rs;

  if (row.dados) {
    try {
      const d = typeof row.dados === 'string' ? JSON.parse(row.dados) : row.dados;
      if (fat_liq == null) fat_liq = d['Faturado líquido (R$)'] ?? d.fat_liq;
      if (meta == null) meta = d['Meta (R$)'] ?? d.meta;
      if (pos == null) pos = d['Realizado meta'] ?? d['Positivação realizada'] ?? d.pos;
      if (meta_pos == null) meta_pos = d['Meta de positivação'] ?? d.meta_pos;
      if (mix == null) mix = d['SKU / Cliente (mix)'] ?? d.mix;
      if (mc_rs == null) mc_rs = d['Margem de contribuição (R$)'] ?? d.mc_rs;
    } catch (e) {}
  }

  return {
    fat_liq: Number(fat_liq || 0),
    meta: Number(meta || 0),
    pos: Number(pos || 0),
    meta_pos: Number(meta_pos || 0),
    mix: Number(mix || 0),
    mc_rs: Number(mc_rs || 0)
  };
}

// 1. Mapear Canais e CLT vs PJ
const mapCanal = new Map();
for (const c of rawData.canal_ceven) {
  mapCanal.set(String(c.rca), c.canal);
}

// DRE Nov/26 para mapear CLT vs PJ
// Se comissao / fat_bruto >= 0.025 => PJ, senão CLT
const mapRegime = new Map(); // rca -> 'CLT' | 'PJ'
const mapDRE_Nov = new Map();
for (const d of rawData.dre) {
  if (d.nivel === 'RCA' || (!d.nivel && d.cod)) {
    const rca = String(d.cod);
    const fat = Number(d.fat_bruto || d.receita_liq || 0);
    const com = Number(d.comissao || 0);
    const pctCom = fat > 0 ? com / fat : 0;
    const regime = pctCom >= 0.025 ? 'PJ' : 'CLT';
    mapRegime.set(rca, regime);
    mapDRE_Nov.set(rca, {
      fat_bruto: fat,
      receita_liq: Number(d.receita_liq || 0),
      comissao: com,
      mc_rs: Number(d.mc_rs || 0),
      bonif_custo: Number(d.bonif_custo || 0),
      pctCom,
      regime
    });
  }
}

// 2. Mapear Recorrência Nov/26
const mapRecorrencia = new Map(); // rca -> { carteira_total, positivados, pct }
for (const r of rawData.recorrencia) {
  if (r.nivel === 'RCA' || (!r.nivel && r.cod)) {
    const rca = String(r.cod);
    const obj = Number(r.objetivo || r.meta || 0);
    const pos = Number(r.positivados || 0);
    const pct = obj > 0 ? (pos / obj) * 100 : 100;
    mapRecorrencia.set(rca, {
      meta: obj,
      positivados: pos,
      pct
    });
  }
}

// 3. Função de Cálculo da RV Varejo Atual
// Regra oficial:
// Fat: R$ 1.000 (40%)
// Pos: R$ 750 (30%)
// Rec: R$ 500 (20%)
// Mix: R$ 250 (10%)
// Faixas: <85% (0%), 85-89.9% (30%), 90-99.9% (60%), 100-109.9% (130%), >=110% (150%)
// Gatilho: 85% fat zera tudo, exceto positivação
// Positivação é independente
// Recorrência e mix presos ao faturamento (pagam pelo menor % entre o próprio e o do faturamento)
// Recorrência teto 100% (R$ 500). Vendedor sem meta tem 100%.
function calcFaixaPct(pct) {
  if (pct < 85) return 0;
  if (pct < 90) return 0.30;
  if (pct < 100) return 0.60;
  if (pct < 110) return 1.30;
  return 1.50;
}

function calcRV_Varejo(vendedor, mes, histMixAvg) {
  const fields = extrairCampos(vendedor);
  const metaFat = fields.meta;
  const fatLiq = fields.fat_liq;
  const pctFat = metaFat > 0 ? (fatLiq / metaFat) * 100 : 0;

  // Positivação arredondada a inteiro antes do cálculo
  const posInt = Math.round(fields.pos);
  const metaPosInt = Math.round(fields.meta_pos);
  const pctPos = metaPosInt > 0 ? (posInt / metaPosInt) * 100 : 0;

  // Recorrência
  let pctRec = 100;
  const recData = mapRecorrencia.get(String(vendedor.rca));
  if (recData && recData.meta > 0) {
    pctRec = recData.pct;
  }

  // Mix
  const mixReal = Math.round(fields.mix);
  const mixMeta = histMixAvg ? Math.round(histMixAvg) : (mixReal > 0 ? mixReal : 10);
  const pctMix = mixMeta > 0 ? (mixReal / mixMeta) * 100 : 100;

  const gatilhoBatido = pctFat >= 85;

  // 1. Faturamento
  const multFat = calcFaixaPct(pctFat);
  const vlrFat = gatilhoBatido ? 1000 * multFat : 0;

  // 2. Positivação (Independente!)
  const multPos = calcFaixaPct(pctPos);
  const vlrPos = 750 * multPos;

  // 3. Recorrência (Presa ao faturamento, teto 100%)
  const effPctRec = Math.min(pctRec, pctFat);
  let multRec = calcFaixaPct(effPctRec);
  if (multRec > 1.0) multRec = 1.0; // teto 100%
  const vlrRec = gatilhoBatido ? 500 * multRec : 0;

  // 4. Mix (Preso ao faturamento)
  const effPctMix = Math.min(pctMix, pctFat);
  const multMix = calcFaixaPct(effPctMix);
  const vlrMix = gatilhoBatido ? 250 * multMix : 0;

  const totalRV = vlrFat + vlrPos + vlrRec + vlrMix;

  return {
    rca: vendedor.rca,
    filial: vendedor.filial,
    mes,
    metaFat,
    fatLiq,
    pctFat,
    posInt,
    metaPosInt,
    pctPos,
    pctRec,
    mixReal,
    mixMeta,
    pctMix,
    gatilhoBatido,
    vlrFat,
    vlrPos,
    vlrRec,
    vlrMix,
    totalRV
  };
}

// 4. Calcular médias de mix histórico por RCA para meta de mix
const rcaMixHist = new Map();
for (const v of rawData.vendedores) {
  const fields = extrairCampos(v);
  if (fields.mix > 0) {
    if (!rcaMixHist.has(v.rca)) rcaMixHist.set(v.rca, []);
    rcaMixHist.get(v.rca).push(fields.mix);
  }
}

// 5. Agrupar Vendas por Indústria (gerot_vendas)
// Mapear vendas por [mes][rca] -> array de { fornecedor, fat_liq, meta, pos, meta_pos }
const vendasPorMesRca = new Map();
// Mapear vendas por [mes][filial][fornecedor] para Top 5 Filial
const vendasPorMesFilialForn = new Map();

for (const gv of rawData.vendas_industria) {
  const mes = gv.mes;
  const rca = String(gv.rca);
  const filial = gv.filial;
  const fornecedor = gv.fornecedor;
  const fields = extrairCampos(gv);

  // Chave RCA
  const kRca = `${mes}|${rca}`;
  if (!vendasPorMesRca.has(kRca)) vendasPorMesRca.set(kRca, []);
  vendasPorMesRca.get(kRca).push({
    filial,
    fornecedor,
    fat_liq: fields.fat_liq,
    meta: fields.meta,
    pos: fields.pos,
    meta_pos: fields.meta_pos
  });

  // Chave Filial Fornecedor
  const kFilial = `${mes}|${filial}|${fornecedor}`;
  if (!vendasPorMesFilialForn.has(kFilial)) {
    vendasPorMesFilialForn.set(kFilial, { mes, filial, fornecedor, fat_liq: 0, meta: 0 });
  }
  const curr = vendasPorMesFilialForn.get(kFilial);
  curr.fat_liq += fields.fat_liq;
  curr.meta += fields.meta;
}

// Determinar Top 5 Fornecedores de cada Filial por mês
const top5FilialMes = new Map(); // `${mes}|${filial}` -> Set(fornecedores)
for (const mes of ['2026-08', '2026-09', '2026-10', '2026-11']) {
  const filiaisSet = new Set(rawData.filiais.map(f => f.filial));
  for (const fil of filiaisSet) {
    const list = [];
    for (const [k, v] of vendasPorMesFilialForn.entries()) {
      if (v.mes === mes && v.filial === fil) {
        list.push(v);
      }
    }
    list.sort((a, b) => b.meta - a.meta || b.fat_liq - a.fat_liq);
    const top5 = new Set(list.slice(0, 5).map(x => x.fornecedor));
    top5FilialMes.set(`${mes}|${fil}`, top5);
  }
}

// 6. Executar Diagnóstico e Simulações
const meses = ['2026-08', '2026-09', '2026-10', '2026-11'];
const resultadosDiagnostico = {
  resumo_geral: {},
  por_mes: {},
  por_filial: {},
  simulacao_aceleradores: {
    cenario_1_base: {},
    cenario_2_gatilho_85: {},
    cenario_3_top5_filial: {},
    cenario_4a_split_100_100: {}
  },
  mono_industria_mondelez: {}
};

// Processar cada mês
for (const mes of meses) {
  const vendMes = rawData.vendedores.filter(v => v.mes === mes);
  let totalFatReal = 0;
  let totalMetaFat = 0;
  let countVendedores = 0;
  let countVarejoCLT = 0;
  let countPJ = 0;
  let totalRVAtual = 0;

  // Aceleradores
  let acelC1 = 0; // R$ 200 por ind Top 5 rep
  let acelC2 = 0; // com gatilho 85% fat geral
  let acelC3 = 0; // Top 5 filial
  let acelC4a = 0; // Split R$ 100 fat + R$ 100 pos

  const filialStats = {};

  for (const v of vendMes) {
    const rca = String(v.rca);
    const filial = v.filial;
    const canal = mapCanal.get(rca) || 'VJ';
    const regime = mapRegime.get(rca) || 'CLT';

    const fields = extrairCampos(v);
    if (fields.meta <= 0 && fields.fat_liq <= 0) continue; // Inativo

    countVendedores++;
    totalFatReal += fields.fat_liq;
    totalMetaFat += fields.meta;

    if (regime === 'PJ') {
      countPJ++;
      continue; // PJ não tem RV
    }

    if (canal !== 'VJ' && canal !== 'PET VJ') {
      continue; // Foco do modelo Varejo
    }

    countVarejoCLT++;

    // Histórico de mix para meta
    const histMix = rcaMixHist.get(v.rca);
    const avgMix = histMix ? histMix.reduce((a, b) => a + b, 0) / histMix.length : fields.mix;

    // Calcular RV Atual
    const rv = calcRV_Varejo(v, mes, avgMix);
    totalRVAtual += rv.totalRV;

    // Inicializar stats da filial
    if (!filialStats[filial]) {
      filialStats[filial] = {
        mes,
        filial,
        reps: 0,
        fat_liq: 0,
        meta: 0,
        rv_atual: 0,
        acel_c1: 0,
        acel_c2: 0,
        acel_c3: 0,
        acel_c4a: 0,
        atingimento_industrias_dist: [0, 0, 0, 0, 0, 0] // 0, 1, 2, 3, 4, 5 batidas
      };
    }
    const fs = filialStats[filial];
    fs.reps++;
    fs.fat_liq += fields.fat_liq;
    fs.meta += fields.meta;
    fs.rv_atual += rv.totalRV;

    // SIMULAÇÃO DE ACELERADORES (Top 5 Indústrias)
    const indVendas = vendasPorMesRca.get(`${mes}|${rca}`) || [];

    // Ordenar indústrias do rep por meta/faturamento decrescente
    const indSortedRep = [...indVendas].sort((a, b) => b.meta - a.meta || b.fat_liq - a.fat_liq);
    const top5Rep = indSortedRep.slice(0, 5);

    // Top 5 da filial
    const top5FilSet = top5FilialMes.get(`${mes}|${filial}`) || new Set();
    const top5FilList = indVendas.filter(x => top5FilSet.has(x.fornecedor));

    // Cenario 1: R$ 200 se Fat >= 100% E Pos >= 100% (Top 5 do Rep)
    let hitsC1 = 0;
    let valC4a = 0;
    for (const ind of top5Rep) {
      const batFat = ind.meta > 0 && ind.fat_liq >= ind.meta;
      const batPos = ind.meta_pos > 0 && ind.pos >= ind.meta_pos;
      if (batFat && batPos) {
        hitsC1++;
      }
      // Cenario 4a: R$ 100 por fat + R$ 100 por pos
      if (batFat) valC4a += 100;
      if (batPos) valC4a += 100;
    }
    const valC1 = hitsC1 * 200;
    acelC1 += valC1;
    fs.acel_c1 += valC1;
    fs.atingimento_industrias_dist[hitsC1]++;

    // Cenario 2: Igual C1, mas requer gatilho geral de faturamento >= 85%
    const valC2 = rv.gatilhoBatido ? valC1 : 0;
    acelC2 += valC2;
    fs.acel_c2 += valC2;

    // Cenario 3: Top 5 da Filial
    let hitsC3 = 0;
    for (const ind of top5FilList) {
      const batFat = ind.meta > 0 && ind.fat_liq >= ind.meta;
      const batPos = ind.meta_pos > 0 && ind.pos >= ind.meta_pos;
      if (batFat && batPos) {
        hitsC3++;
      }
    }
    const valC3 = hitsC3 * 200;
    acelC3 += valC3;
    fs.acel_c3 += valC3;

    // Cenario 4a
    acelC4a += valC4a;
    fs.acel_c4a += valC4a;
  }

  resultadosDiagnostico.por_mes[mes] = {
    totalFatReal,
    totalMetaFat,
    pctFatGlobal: totalMetaFat > 0 ? (totalFatReal / totalMetaFat) * 100 : 0,
    countVendedores,
    countVarejoCLT,
    countPJ,
    totalRVAtual,
    mediaRVPorRep: countVarejoCLT > 0 ? totalRVAtual / countVarejoCLT : 0,
    aceleradores: {
      cenario_1_base: { total: acelC1, media_rep: countVarejoCLT > 0 ? acelC1 / countVarejoCLT : 0 },
      cenario_2_gatilho_85: { total: acelC2, media_rep: countVarejoCLT > 0 ? acelC2 / countVarejoCLT : 0 },
      cenario_3_top5_filial: { total: acelC3, media_rep: countVarejoCLT > 0 ? acelC3 / countVarejoCLT : 0 },
      cenario_4a_split_100_100: { total: acelC4a, media_rep: countVarejoCLT > 0 ? acelC4a / countVarejoCLT : 0 }
    },
    filiais: filialStats
  };
}

// 7. Análise Específica Filiais Mono-Indústria (TBE e TCG - Mondelez)
for (const fil of ['TBE', 'TCG']) {
  const vendFilNov = rawData.vendas_industria.filter(x => x.filial === fil && x.mes === '2026-11');
  const repsUnicos = new Set(vendFilNov.map(x => x.rca));
  let fatTot = 0;
  let metaTot = 0;
  let posTot = 0;
  let metaPosTot = 0;
  let repsBatendoFat = 0;
  let repsBatendoPos = 0;
  let repsBatendoAmbos = 0;

  for (const rca of repsUnicos) {
    const list = vendFilNov.filter(x => x.rca === rca);
    let rFat = 0, rMeta = 0, rPos = 0, rMetaPos = 0;
    for (const item of list) {
      const f = extrairCampos(item);
      rFat += f.fat_liq;
      rMeta += f.meta;
      rPos += f.pos;
      rMetaPos += f.meta_pos;
    }
    fatTot += rFat;
    metaTot += rMeta;
    posTot += rPos;
    metaPosTot += rMetaPos;

    const bFat = rMeta > 0 && rFat >= rMeta;
    const bPos = rMetaPos > 0 && rPos >= rMetaPos;
    if (bFat) repsBatendoFat++;
    if (bPos) repsBatendoPos++;
    if (bFat && bPos) repsBatendoAmbos++;
  }

  resultadosDiagnostico.mono_industria_mondelez[fil] = {
    total_reps: repsUnicos.size,
    fat_total: fatTot,
    meta_total: metaTot,
    pct_fat: metaTot > 0 ? (fatTot / metaTot) * 100 : 0,
    pos_total: posTot,
    meta_pos_total: metaPosTot,
    pct_pos: metaPosTot > 0 ? (posTot / metaPosTot) * 100 : 0,
    reps_batendo_fat: repsBatendoFat,
    reps_batendo_pos: repsBatendoPos,
    reps_batendo_ambos: repsBatendoAmbos
  };
}

const outPath = path.resolve(__dirname, '..', 'dados', 'diagnostico_resultados.json');
fs.writeFileSync(outPath, JSON.stringify(resultadosDiagnostico, null, 2), 'utf-8');
console.log(`Resultados salvos com sucesso em: ${outPath}`);
