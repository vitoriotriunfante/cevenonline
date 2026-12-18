// Compara dois datasets da Champions: ranking de filiais, gerentes, supervisores e vendedores (Varejo e AS) e cortes
const [a, b] = process.argv.slice(2).map((f) => require(require('path').resolve(f)));
const ord = (L) => [...L].sort((x, y) => (y.pts_tabela - x.pts_tabela) || ((y.sg || 0) - (x.sg || 0)));
const op = (L, k) => [...L].sort((x, y) => (x[k] || 999) - (y[k] || 999));
const grupos = {
  filiais: [(D) => ord(D.filiais), (x) => x.sigla, 3], gerentes: [(D) => ord(D.gerentes), (x) => x.nome, 3],
  sup_varejo: [(D) => ord(D.supervisores.filter((s) => s.canal === 'VAREJO')), (x) => x.supervisor, 5], sup_as: [(D) => op(D.as.supervisores, 'pos'), (x) => x.supervisor, 5],
  vend_varejo: [(D) => ord(D.vendedores.filter((s) => s.canal === 'VAREJO')), (x) => x.rca + ' ' + x.nome, 7], vend_as: [(D) => op(D.as.vendedores, 'pos_brasil'), (x) => x.rca + ' ' + x.nome, 3],
};
let dif = 0;
for (const [g, [f, nm, n]] of Object.entries(grupos)) {
  const A = f(a), B = f(b), ka = new Map(A.map((x) => [nm(x), x])), kb = new Map(B.map((x) => [nm(x), x]));
  console.log(`\n== ${g} (top ${n}) ==`);
  B.slice(0, n + 3).forEach((x, i) => { const o = ka.get(nm(x)); const pa = o ? A.indexOf(o) + 1 : '-'; console.log(`${i < n ? '✔' : ' '} ${i + 1}º ${nm(x)} ${x.filial || x.sigla || ''} pts=${x.pts_tabela} sg=${x.sg ?? ''} | antes: ${pa}º pts=${o ? o.pts_tabela : '-'}`); });
  for (const x of [...A, ...B]) { const o = ka.get(nm(x)), p = kb.get(nm(x)); if (!o || !p || o.pts_tabela !== p.pts_tabela) dif++; }
  const topA = A.slice(0, n).map(nm).sort().join('|'), topB = B.slice(0, n).map(nm).sort().join('|');
  console.log(topA === topB ? 'MESMOS NOMES NO TOP' : '!!! TOP MUDOU');
}
console.log('\nlinhas com pontos diferentes:', dif);
