// Copia o SQL das bases do estudo (scripts/*.sql = fonte) para um modulo que o site (Functions) consegue importar.
// Rodar sempre que mudar scripts/analise_cliente_visita.sql ou scripts/analise_vendedor_mes.sql:  node scripts/gerar_estudo_bases_sql.mjs
import fs from 'node:fs';
const pega = (f) => { const s = fs.readFileSync(f, 'utf8'); return s.slice(s.indexOf('INSERT OR REPLACE')).split(';')[0].replace(/^\s*--.*$/gm, '').replace(/\r/g, '').replace(/\n\s*\n/g, '\n').trim(); };
const out = '// GERADO por scripts/gerar_estudo_bases_sql.mjs a partir de scripts/*.sql - nao editar aqui.\n'
  + 'export const SQL_VISITA = ' + JSON.stringify(pega('scripts/analise_cliente_visita.sql')) + ';\n'
  + 'export const SQL_VENDEDOR_MES = ' + JSON.stringify(pega('scripts/analise_vendedor_mes.sql')) + ';\n';
fs.writeFileSync('functions/_lib/estudo/bases_sql.js', out);
console.log('ok', out.length);
