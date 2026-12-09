// Estudo +MIX (Vitorio, 09/12/2026: "o importante e vender o que esta na sugestao"; "tem que usar os dois"): uso = app (cliques) OU JOTA (pediu +mix);
// resultado = % dos clientes que compraram produto NOVO da lista (uso_pct de public/dados_mix_AAAA-MM.json). So leitura no D1.
// Uso: WJS=caminho/wrangler.js node scripts/estudo_mix_uso.mjs
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const W = process.env.WJS; if (!W) throw new Error('defina WJS');
const q = (c) => JSON.parse(execFileSync(process.execPath, [W, 'd1', 'execute', 'ceven_noc_d1', '--remote', '--json', '--command', c], { encoding: 'utf8', maxBuffer: 1e8 }))[0].results;
const k = (f, r) => f + '|' + Number(r);
const app = new Map(); for (const r of q("SELECT substr(dia,1,7) m, filial, rca, SUM(qtd_mix) n FROM ceven_admin_acessos_mix_dia WHERE dia>='2026-10-01' GROUP BY 1,2,3")) app.set(r.m + '|' + k(r.filial, r.rca), r.n);
const jota = new Map(); for (const r of q("SELECT substr(x.quando,1,7) m, upper(substr(c.filial,1,3)) f, c.rca r, COUNT(*) n FROM bot_msgs x JOIN bot_contatos c ON c.celular=x.celular WHERE x.quando>='2026-10-01' AND c.rca IS NOT NULL AND ((x.direcao='in' AND lower(x.texto) LIKE '%mix%') OR (x.direcao='out' AND x.texto LIKE '%🧺%')) GROUP BY 1,2,3")) jota.set(r.m + '|' + k(r.f, r.r), r.n);
const met = new Map(); for (const r of q("SELECT mes, filial, rca, pct_fat_cap f, pct_pos p, mix_sku_cli mx, canal FROM analise_vendedor_mes WHERE mes>='2026-10'")) met.set(r.mes + '|' + k(r.filial, r.rca), r);
const L = [];
for (const [m, arq] of [['2026-10', 'public/dados_mix_2026-10.json'], ['2026-11', 'public/dados_mix_2026-11.json'], ['2026-12', 'public/dados_mix.json']]) {
  for (const v of JSON.parse(fs.readFileSync(arq, 'utf8')).vendedores) {
    const kk = m + '|' + k(v.filial, v.rca), a = app.get(kk) || 0, j = jota.get(kk) || 0, mt = met.get(kk) || {};
    if (!['VJ', 'PET VJ'].includes(mt.canal)) continue;
    L.push({ m, a, j, uso: v.uso_pct, lista: v.clientes_com_lista || 0, usou: v.clientes_usou || 0, f: mt.f, p: mt.p, mx: mt.mx });
  }
}
const g = (nome, F) => { const X = L.filter(F); const s = (key) => { const y = X.filter((x) => x[key] != null); return y.length ? y.reduce((t, x) => t + x[key], 0) / y.length : null; };
  const lis = X.reduce((t, x) => t + x.lista, 0), us = X.reduce((t, x) => t + x.usou, 0);
  console.log(nome.padEnd(22), 'vend-mes', String(X.length).padStart(4), '| sugestao vendida', lis ? (100 * us / lis).toFixed(1) + '%' : '—', `(${us}/${lis})`, '| fat', s('f') != null ? (100 * s('f')).toFixed(1) + '%' : '—', '| pos', s('p') != null ? (100 * s('p')).toFixed(1) + '%' : '—', '| mix', s('mx') != null ? s('mx').toFixed(2) : '—'); };
for (const m of ['2026-10', '2026-11', '2026-12']) {
  console.log('== ' + m);
  g('app e JOTA', (x) => x.m === m && x.a > 0 && x.j > 0); g('so app', (x) => x.m === m && x.a > 0 && !x.j); g('so JOTA', (x) => x.m === m && !x.a && x.j > 0); g('nenhum', (x) => x.m === m && !x.a && !x.j);
}
