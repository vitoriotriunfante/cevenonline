// Extrato de cada premiado e de quem ficou logo abaixo do corte: posicao, criterios de desempate, saldo por dia e TODOS os lances (CSV)
const fs = require('fs'), z = require('zlib'), P = __dirname;
const D = require(P + '/04_recalculo_FINAL_pos_fechamento.json');
const L = z.gunzipSync(fs.readFileSync(P + '/05_lances_temporada.jsonl.gz')).toString().split('\n').filter(Boolean).map(JSON.parse);
const ord = (a) => [...a].sort((x, y) => (y.pts_tabela - x.pts_tabela) || (y.vitorias - x.vitorias) || ((y.sg || 0) - (x.sg || 0)));
const op = (a, k) => [...a].sort((x, y) => x[k] - y[k]);
fs.mkdirSync(P + '/07_extratos', { recursive: true });
const csv = (rows) => ['dia;hora;filial;rca;vendedor;supervisor;cliente_id;cliente;regra;pontos;multiplicador;prova'].concat(rows.map((l) => [l.dia, l.hora, l.filial, l.rca, l.vendedor, l.supervisor, l.cliente_id, l.cliente, l.pontos_nome || l.regra || l.nivel, l.pontos, l.multiplicador, (l.obs || '').replace(/[;\n]/g, ',')].join(';'))).join('\n');
let md = '# Champions Triunfante 2026 — extratos dos premiados e do corte\n\nGerado de `04_recalculo_FINAL_pos_fechamento.json` (todos os 47 dias fechados) e `05_lances_temporada.jsonl.gz`.\nOrdem da tabela: pontos → vitórias → saldo (SG). AS: pontos → vitórias → pontos de lances → % do dia.\n';
function bloco(titulo, lista, n, nome, filtro, campos) {
  md += `\n## ${titulo} (premiados: ${n})\n\n| Pos | Nome | Filial | ${campos.join(' | ')} | Lances | Situação |\n|---|---|---|${campos.map(() => '---').join('|')}|---|---|\n`;
  lista.slice(0, n + 3).forEach((x, i) => {
    const meus = filtro ? L.filter((l) => filtro(l, x)) : [];
    const arq = `${i + 1}_${(x.filial || '')}_${String(nome(x)).replace(/[^A-Za-z0-9]+/g, '_')}.csv`;
    if (filtro) fs.writeFileSync(`${P}/07_extratos/${titulo.replace(/\W+/g, '_')}__${arq}`, csv(meus));
    md += `| ${i + 1}º | ${nome(x)} | ${x.filial || x.sigla || ''} | ${campos.map((c) => x[c] ?? '').join(' | ')} | ${filtro ? meus.length + ' (' + meus.reduce((s, l) => s + (Number(l.pontos) || 0) * (Number(l.multiplicador) || 1), 0) + ' pts)' : '-'} | ${i < n ? '**PREMIADO**' : 'fora do corte'} |\n`;
  });
}
const C = ['pts_tabela', 'vitorias', 'empates', 'derrotas', 'sg'];
bloco('Filiais', ord(D.filiais), 3, (x) => x.sigla, (l, x) => l.filial === x.sigla, C);
bloco('Gerentes', ord(D.gerentes), 3, (x) => x.nome + ' (' + (x.filiais || []).join('/') + ')', null, C);
bloco('Supervisores Varejo', ord(D.supervisores.filter((s) => s.canal === 'VAREJO')), 5, (x) => x.supervisor, (l, x) => l.supervisor === x.supervisor && l.filial === x.filial, C);
bloco('Vendedores Varejo', ord(D.vendedores.filter((s) => s.canal === 'VAREJO')), 7, (x) => x.rca + ' - ' + x.nome, (l, x) => String(l.rca) === String(x.rca) && l.filial === x.filial, C.concat(['semanas_invictas']));
const CA = ['pts_tabela', 'vitorias', 'empates', 'derrotas', 'pontos', 'pct_hoje'];
bloco('Supervisores AS', op(D.as.supervisores, 'pos'), 5, (x) => x.supervisor, null, ['pts_tabela', 'vitorias', 'empates', 'derrotas', 'pontos_faseamento', 'pct_hoje']);
bloco('Vendedores AS', op(D.as.vendedores, 'pos_brasil'), 3, (x) => x.rca + ' - ' + x.nome, (l, x) => String(l.rca) === String(x.rca) && l.filial === x.filial, CA);
fs.writeFileSync(P + '/07_EXTRATOS_PREMIADOS.md', md);
console.log(md);
// dia a dia dos vendedores de Varejo premiados e do corte (saida do proprio gerador: BRASILEIRAO_EXTRATO)
const X = require(P + '/08_extrato_dia_a_dia_vendedores.json');
let dd = '# Vendedores Varejo — extrato dia a dia (premiados e corte)\n\nCada dia: soma dos lances do dia (já com o multiplicador do dia) → resultado (V > 10, E 1–10, D ≤ 0) → pontos de tabela (V=3, E=1, × multiplicador do dia).\nTotal = soma dos dias + 3 por semana invicta + bônus de ações especiais.\n';
for (const x of ord(D.vendedores.filter((s) => s.canal === 'VAREJO')).slice(0, 10)) {
  const dias = X[`${x.filial}|${x.rca}`] || [], soma = dias.reduce((s, d) => s + d.pts, 0), tot = soma + (x.bonus_semana_invicta || 0) + (x.bonus_acoes || 0);
  dd += `\n## ${x.rca} - ${x.nome} (${x.filial}) — ${x.pts_tabela} pts\n\nDias: ${soma} + semana invicta ${x.bonus_semana_invicta} (${x.semanas_invictas} semanas) + ações ${x.bonus_acoes} = **${tot}** ${tot === x.pts_tabela ? '✅ confere' : '❌ NÃO CONFERE'}\n\n| Dia | Saldo do dia | Resultado | Pontos |\n|---|---|---|---|\n` + dias.map((d) => `| ${d.dia} | ${d.score_dia} | ${d.resultado} | ${d.pts} |`).join('\n') + '\n';
}
fs.writeFileSync(P + '/08_EXTRATO_DIA_A_DIA_VAREJO.md', dd);
console.log((dd.match(/confere/g) || []).length, 'conferidos', (dd.match(/NÃO CONFERE/g) || []).length, 'falhas');
