import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', '..');

// Carregar .env na raiz
const envPath = path.join(rootDir, '.env');
const envContent = fs.readFileSync(envPath, 'utf-8');
const env = {};
for (const line of envContent.split('\n')) {
  const match = line.match(/^\s*([\w_]+)\s*=\s*(.*)?\s*$/);
  if (match) {
    let val = (match[2] || '').trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[match[1]] = val;
  }
}

const CF_TOKEN = env.CLOUDFLARE_API_TOKEN;
const ACC_ID = 'bd949e0c32a033372ff64b74521e2fe1';
const DB_ID = '6112e60c-3546-41dd-aae1-ef44958596b7';

if (!CF_TOKEN) {
  console.error('CLOUDFLARE_API_TOKEN não encontrado no .env');
  process.exit(1);
}

async function queryD1(sql, params = []) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${ACC_ID}/d1/database/${DB_ID}/query`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CF_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ sql, params })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`D1 HTTP ${res.status}: ${errText}`);
  }
  const data = await res.json();
  if (!data.success) {
    throw new Error(`D1 Query Error: ${JSON.stringify(data.errors)}`);
  }
  return data.result[0].results;
}

async function main() {
  console.log('Iniciando extração do D1...');
  const outDir = path.resolve(__dirname, '..', 'dados');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const snapshot = {
    metadata: {
      data_extracao: new Date().toISOString(),
      origem: 'ceven_noc_d1 (Cloudflare D1)',
      database_id: DB_ID
    },
    equipes: [],
    canal_ceven: [],
    filiais: [],
    supervisores: [],
    vendedores: [],
    vendas_industria: [],
    recorrencia: [],
    dre: []
  };

  // 1. Config Equipes e Canais
  console.log('1. Extraindo config_equipe_soberana e canal_ceven...');
  const equipeRows = await queryD1(`SELECT conteudo_json FROM config_equipe_soberana`);
  if (equipeRows.length > 0 && equipeRows[0].conteudo_json) {
    try {
      snapshot.equipes = JSON.parse(equipeRows[0].conteudo_json);
    } catch (e) {
      snapshot.equipes = equipeRows;
    }
  } else {
    snapshot.equipes = equipeRows;
  }

  snapshot.canal_ceven = await queryD1(`
    SELECT filial, rca, canal, existe
    FROM canal_ceven
  `);

  // 2. Filiais
  console.log('2. Extraindo gerot_filial_mes...');
  snapshot.filiais = await queryD1(`
    SELECT mes, filial, fat_liq, meta, pos, meta_pos, mc_rs, mc_pct, cortes_rs, dados
    FROM gerot_filial_mes
    WHERE mes IN ('2026-08', '2026-09', '2026-10', '2026-11')
    ORDER BY mes, filial
  `);

  // 3. Supervisores
  console.log('3. Extraindo gerot_supervisor_mes...');
  snapshot.supervisores = await queryD1(`
    SELECT mes, filial, cod_sup, supervisor, fat_liq, meta, pos, meta_pos, mc_rs, mc_pct, dados
    FROM gerot_supervisor_mes
    WHERE mes IN ('2026-08', '2026-09', '2026-10', '2026-11')
    ORDER BY mes, cod_sup
  `);

  // 4. Vendedores
  console.log('4. Extraindo gerot_vendedor_mes...');
  snapshot.vendedores = await queryD1(`
    SELECT mes, filial, rca, cod_sup, supervisor, vendedor, fat_liq, meta, pos, meta_pos, mc_rs, mc_pct, dados
    FROM gerot_vendedor_mes
    WHERE mes IN ('2026-08', '2026-09', '2026-10', '2026-11')
      AND rca NOT LIKE '%|%'
    ORDER BY mes, rca
  `);

  // 5. Vendas por Indústria
  console.log('5. Extraindo gerot_vendas...');
  snapshot.vendas_industria = await queryD1(`
    SELECT mes, filial, rca, fornecedor, fat_liq, meta, pos, meta_pos, dados
    FROM gerot_vendas
    WHERE mes IN ('2026-08', '2026-09', '2026-10', '2026-11')
      AND rca NOT LIKE '%|%'
    ORDER BY mes, filial, rca, fornecedor
  `);

  // 6. Recorrência Pasta
  console.log('6. Extraindo gerot_recorrencia_pasta...');
  snapshot.recorrencia = await queryD1(`
    SELECT mes, filial, nivel, cod, sup, nome, objetivo, meta, positivados, faturado, pdvs_afat, vlr_afat, pdvs_vend
    FROM gerot_recorrencia_pasta
    WHERE mes IN ('2026-11')
    ORDER BY filial, cod
  `);

  // 7. DRE
  console.log('7. Extraindo gerot_dre_mes...');
  snapshot.dre = await queryD1(`
    SELECT mes, filial, nivel, cod, nome, fat_bruto, devolucao, receita_liq, comissao, bonif_custo, mc_rs, mc_pct
    FROM gerot_dre_mes
    WHERE mes IN ('2026-11')
    ORDER BY filial, cod
  `);

  const destPath = path.join(outDir, 'snapshot_d1_2026-11-27.json');
  fs.writeFileSync(destPath, JSON.stringify(snapshot, null, 2), 'utf-8');
  console.log(`Snapshot salvo com sucesso em: ${destPath}`);
  console.log(`Resumo extraído:`);
  console.log(` - Equipes: ${snapshot.equipes.length}`);
  console.log(` - Filiais (meses): ${snapshot.filiais.length}`);
  console.log(` - Supervisores (meses): ${snapshot.supervisores.length}`);
  console.log(` - Vendedores (meses): ${snapshot.vendedores.length}`);
  console.log(` - Vendas Indústria (meses): ${snapshot.vendas_industria.length}`);
  console.log(` - Recorrência: ${snapshot.recorrencia.length}`);
  console.log(` - DRE: ${snapshot.dre.length}`);
}

main().catch(err => {
  console.error('Erro na extração:', err);
  process.exit(1);
});
