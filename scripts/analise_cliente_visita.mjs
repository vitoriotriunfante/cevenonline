// Roda scripts/analise_cliente_visita.sql dia a dia. Uso: node scripts/analise_cliente_visita.mjs [de] [ate]
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import path from 'node:path';
const W = process.env.WJS; if (!W) throw new Error('defina WJS=caminho do wrangler.js');
const base = fs.readFileSync('scripts/analise_cliente_visita.sql', 'utf8');
const de = process.argv[2] || '2026-11-18'; const ate = process.argv[3] || new Date().toISOString().slice(0, 10);
const run = (args) => execFileSync(process.execPath, [W, 'd1', 'execute', 'ceven_noc_d1', '--remote', ...args], { encoding: 'utf8', maxBuffer: 1e8 });
const dias = JSON.parse(run(['--json', '--command', `SELECT DISTINCT dia FROM clube_roteiro WHERE dia BETWEEN '${de}' AND '${ate}' ORDER BY dia`]))[0].results.map((r) => r.dia);
for (const d of dias) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
  fs.writeFileSync('.acv_tmp.sql', base.split(':DIA').join(d));
  try { const o = run(['--file', '.acv_tmp.sql']); const w = (o.match(/"Rows written": (\d+)/) || [])[1]; console.log(d, 'ok', w); }
  catch (e) { const t=String(e.stdout||''); if (t.includes('Processed')) { console.log(d,'ok'); continue; } console.log(d, 'ERRO', String(e.stdout || e.message).slice(-300)); }
}
fs.rmSync('.acv_tmp.sql', { force: true });
