// Mesmo vendedor com ele mesmo: desvio da conversao de cada faixa contra a media DO VENDEDOR, separado por canal.
import { execFileSync } from 'node:child_process';
const W = process.env.WJS;
const q = (c) => JSON.parse(execFileSync(process.execPath, [W, 'd1', 'execute', 'ceven_noc_d1', '--remote', '--json', '--command', c], { encoding: 'utf8', maxBuffer: 1e8 }))[0].results;
const base = `WITH v AS (SELECT a.*, COALESCE(a.comprou_dia,0) c, CASE WHEN k.canal IN ('VJ','PET VJ') THEN 'VAREJO' WHEN k.canal='AS' THEN 'AS' ELSE 'OUTRO' END canal
  FROM analise_cliente_visita a LEFT JOIN canal_ceven k ON k.filial=a.filial AND k.rca=a.rca WHERE a.tem_pedido_dado=1),
 m AS (SELECT filial, rca, avg(c) mc, count(*) n FROM v GROUP BY 1,2 HAVING n>=50)`;
const F = {
  ciclo: `CASE WHEN ped_90d IS NULL THEN '0 sem hist' WHEN ped_90d<2 THEN '1 so 1 compra' WHEN dias_desde_ult<0.5*intervalo_medio THEN '2 cedo' WHEN dias_desde_ult<0.9*intervalo_medio THEN '3 quase' WHEN dias_desde_ult<=1.5*intervalo_medio THEN '4 VENCE' WHEN dias_desde_ult<=3*intervalo_medio THEN '5 atrasado' ELSE '6 muito atrasado' END`,
  justif_seguidas: `min(justif_seguidas_antes,3)`,
  quinzenas: `min(COALESCE(quinzenas_90d,0),6)`,
  recorrencia: `recorrencia`,
};
for (const [nome, expr] of Object.entries(F)) {
  try {
    const r = q(`${base} SELECT v.canal, ${expr} k, count(*) n, round(100.0*avg(v.c),1) bruto, round(100.0*avg(v.c-m.mc),1) desvio_vs_vendedor
      FROM v JOIN m ON m.filial=v.filial AND m.rca=v.rca WHERE v.canal<>'OUTRO' GROUP BY 1,2 ORDER BY 1,2`);
    console.log('== ' + nome + ' (canal | faixa | visitas | % bruto | pontos acima/abaixo da media do proprio vendedor)\n' + r.map((x) => Object.values(x).join(' | ')).join('\n'));
  } catch (e) { console.log('== ' + nome + ' FALHOU ' + String(e.stdout || e.message).slice(0, 160)); }
  await new Promise((s) => setTimeout(s, 8000));
}
