// =========================================================================
// FICHA DO ARQUIVO: analises/gerar_dinheiro_ferramentas_out.mjs
// O QUE É: OUTUBRO/2026 FECHADO — uso do +MIX x dinheiro do vendedor (Vitório, 28/11/2026: "quem usa ferramenta tem performance maior e mais grana;
//          se não for verdade, podemos abandonar o projeto"). Mês fechado = foto única (não roda de novo, não depende do PC no dia a dia).
// FONTES: public/dados_mix_2026-10.json (estudo oficial do +MIX: uso, % meta fat/posit, prêmio G1/G2, Liga) + D1 varredura_central_rca 17/10 (gatilho 1).
// DINHEIRO: (1) incentivo de outubro REAL: G1 R$150 (≥60% da positivação até 17/10) + G2 R$350 (≥110% no fechamento);
//           (2) RV de faturamento + positivação pela regra (functions/_lib/rv_modelo.js).
// ESCREVE: public/dinheiro_ferramentas_2026-10.json (lido pelo Painel do JOTA).
// Uso: node analises/gerar_dinheiro_ferramentas_out.mjs
// =========================================================================
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { rvFatPos } from '../functions/_lib/rv_modelo.js';

const D = JSON.parse(fs.readFileSync('public/dados_mix_2026-10.json', 'utf8'));
const sql = "SELECT filial_sigla f, rca_codigo r, json_extract(dashboard_json,'$.positivacao.meta') m, json_extract(dashboard_json,'$.positivacao.realizado') p FROM varredura_central_rca WHERE data_ref='2026-10-17'";
const out = execSync(`npx wrangler d1 execute ceven_noc_d1 --remote --json --command "${sql.replace(/"/g, '\\"')}"`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
const v17 = new Map(JSON.parse(out)[0].results.map((x) => [`${String(x.f).toUpperCase()}|${String(Number(x.r) || x.r)}`, x]));

const k = (f, r) => `${String(f).toUpperCase()}|${String(Number(r) || r)}`;
const med = (a) => { const v = a.filter((x) => x != null && isFinite(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10), r0 = (x) => (x == null ? null : Math.round(x));

const V = D.vendedores.filter((v) => v.pct_meta_fat != null).map((v) => {
  const s = v17.get(k(v.filial, v.rca)), g1 = !!(s && Number(s.m) > 0 && Number(s.p) >= Number(s.m) * 0.6), g2 = v.premio === 2;
  const inc = v.premio == null ? null : (g1 || v.premio === 1 ? 150 : 0) + (g2 ? 350 : 0);
  const rv = rvFatPos(v.pct_meta_fat, v.pct_meta_pos);
  return { filial: v.filial, rca: String(v.rca), nome: v.nome, uso: v.uso_pct, novos: v.skus_mix_vendidos, pct_fat: v.pct_meta_fat, pct_pos: v.pct_meta_pos, aprov: v.liga_aprov,
    incentivo: inc, rv: rv ? rv.total : null, total: rv ? rv.total + (inc || 0) : null };
});
const grupo = (nome, L) => ({ nome, n: L.length, pct_fat: r1(med(L.map((x) => x.pct_fat))), pct_pos: r1(med(L.map((x) => x.pct_pos))), aprov: r1(med(L.map((x) => x.aprov))),
  com_premio_pct: r1(L.filter((x) => x.incentivo > 0).length / Math.max(1, L.filter((x) => x.incentivo != null).length) * 100),
  incentivo: r0(med(L.map((x) => x.incentivo))), rv: r0(med(L.map((x) => x.rv))), total: r0(med(L.map((x) => x.total))) });
const quartis = (campo, nomes) => { const L = V.filter((x) => x[campo] != null).sort((a, b) => a[campo] - b[campo]), q = L.length / 4;
  return nomes.map((n, i) => grupo(n, L.slice(Math.round(q * i), Math.round(q * (i + 1))))); };

const porMix = quartis('novos', ['25% que menos convertem +MIX', '2º quartil', '3º quartil', '25% que mais convertem +MIX']);
const porLiga = quartis('aprov', ['25% piores na Champions', '2º quartil', '3º quartil', '25% melhores na Champions']);
// pareado por filial: dentro de cada filial, metade de cima x metade de baixo de conversão +MIX (tira o efeito "filial boa")
let s = 0, w = 0; const fil = [...new Set(V.map((x) => x.filial))];
for (const f of fil) { const L = V.filter((x) => x.filial === f && x.novos != null && x.total != null).sort((a, b) => a.novos - b.novos); if (L.length < 6) continue;
  const h = Math.floor(L.length / 2), alto = med(L.slice(-h).map((x) => x.total)), baixo = med(L.slice(0, h).map((x) => x.total)); s += (alto - baixo) * h; w += h; }

fs.writeFileSync('public/dinheiro_ferramentas_2026-10.json', JSON.stringify({
  mes: '2026-10', gerado_em: new Date().toISOString(), vendedores: V.length,
  regra: 'Dinheiro do mês por vendedor = incentivo de outubro pago pela regra (G1 R$150 + G2 R$350) + RV de faturamento e positivação pela regra da RV de Varejo (R$1.000 + R$750, escada 85/90/100/110). Recorrência e mix fora (sem meta por vendedor na base).',
  por_mix: porMix, por_champions: porLiga, mix_mesma_filial_rs: r0(w ? s / w : null),
  jota: 'Em outubro só supervisores usavam o JOTA (nenhum vendedor): a comparação do JOTA começa em novembro.',
}, null, 1));
console.log(JSON.stringify({ porMix, porLiga, mesmaFilial: w ? s / w : null }, null, 1));
