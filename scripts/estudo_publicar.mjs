// Publica um estudo (markdown do repositorio) na aba Estudos da Central JOTA: grava em D1 estudo_docs.
// Uso: node scripts/estudo_publicar.mjs influencia_venda docs/ESTUDO_O_QUE_INFLUENCIA_A_VENDA.md
// NUNCA usar --file (import trava o D1 e o JOTA para de responder - 09/12/2026): grava em pedacos com --command.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [id, arq] = process.argv.slice(2);
if (!id || !arq) { console.error('uso: node scripts/estudo_publicar.mjs <id> <arquivo.md>'); process.exit(1); }
function acharWrangler() {
  if (process.env.WJS) return process.env.WJS;
  const loc = path.join(RAIZ, 'node_modules', 'wrangler', 'bin', 'wrangler.js'); if (fs.existsSync(loc)) return loc;
  const npx = path.join(os.homedir(), 'AppData', 'Local', 'npm-cache', '_npx');
  for (const d of fs.existsSync(npx) ? fs.readdirSync(npx) : []) { const p = path.join(npx, d, 'node_modules', 'wrangler', 'bin', 'wrangler.js'); if (fs.existsSync(p)) return p; }
  throw new Error('wrangler nao encontrado (defina WJS)');
}
const W = acharWrangler();
const cmd = (c) => execFileSync(process.execPath, [W, 'd1', 'execute', 'ceven_noc_d1', '--remote', '--command', c], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 1e8 });
const md = fs.readFileSync(path.resolve(RAIZ, arq), 'utf8');
const titulo = (md.match(/^#\s+(.+)$/m) || [])[1] || id;
const versao = new Date().toISOString().slice(0, 16).replace('T', ' ');
const esc = (s) => "'" + String(s).replace(/'/g, "''") + "'";
cmd('CREATE TABLE IF NOT EXISTS estudo_docs (id TEXT PRIMARY KEY, titulo TEXT, md TEXT, versao TEXT, em TEXT)');
cmd(`CREATE TABLE IF NOT EXISTS estudo_docs_tmp (id TEXT PRIMARY KEY, md TEXT)`);
cmd(`INSERT OR REPLACE INTO estudo_docs_tmp (id, md) VALUES (${esc(id)}, '')`);
const cps = [...md]; const P = 6000;
for (let i = 0; i < cps.length; i += P) cmd(`UPDATE estudo_docs_tmp SET md = md || ${esc(cps.slice(i, i + P).join(''))} WHERE id = ${esc(id)}`);
cmd(`INSERT OR REPLACE INTO estudo_docs (id, titulo, md, versao, em) SELECT id, ${esc(titulo)}, md, ${esc(versao)}, ${esc(new Date().toISOString())} FROM estudo_docs_tmp WHERE id = ${esc(id)} AND length(md) = ${cps.length}`);
const ok = JSON.parse(execFileSync(process.execPath, [W, 'd1', 'execute', 'ceven_noc_d1', '--remote', '--json', '--command', `SELECT versao FROM estudo_docs WHERE id = ${esc(id)}`], { encoding: 'utf8' }))[0].results[0];
console.log(ok && ok.versao === versao ? 'publicado: ' + id + ' - ' + titulo + ' - ' + versao : 'FALHOU: versao no D1 nao bate (texto incompleto?)');
