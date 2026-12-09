// Publica um estudo (markdown do repositorio) na aba Estudos da Central JOTA: grava em D1 estudo_docs.
// Uso: node scripts/estudo_publicar.mjs influencia_venda docs/ESTUDO_O_QUE_INFLUENCIA_A_VENDA.md
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [id, arq] = process.argv.slice(2);
if (!id || !arq) { console.error('uso: node scripts/estudo_publicar.mjs <id> <arquivo.md>'); process.exit(1); }
const md = fs.readFileSync(path.resolve(RAIZ, arq), 'utf8');
const titulo = (md.match(/^#\s+(.+)$/m) || [])[1] || id;
const versao = new Date().toISOString().slice(0, 16).replace('T', ' ');
const esc = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sql = `CREATE TABLE IF NOT EXISTS estudo_docs (id TEXT PRIMARY KEY, titulo TEXT, md TEXT, versao TEXT, em TEXT);
INSERT OR REPLACE INTO estudo_docs (id, titulo, md, versao, em) VALUES (${esc(id)}, ${esc(titulo)}, ${esc(md)}, ${esc(versao)}, ${esc(new Date().toISOString())});`;
const tmp = path.join(RAIZ, '.estudo_tmp.sql');
fs.writeFileSync(tmp, sql);
try {
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'ceven_noc_d1', '--remote', '--file', '.estudo_tmp.sql', '-y'], { cwd: RAIZ, stdio: 'inherit', shell: true });
} finally { fs.unlinkSync(tmp); }
console.log('publicado:', id, '-', titulo, '-', versao);
