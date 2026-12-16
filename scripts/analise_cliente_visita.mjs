// Roda scripts/analise_cliente_visita.sql por DIA e FILIAL com --command (consulta normal, NAO import:
// --file trava o D1 e derruba o JOTA - 09/12/2026). Pausa entre pedacos e checa se o JOTA responde.
// Uso: WJS=caminho/wrangler.js node scripts/analise_cliente_visita.mjs [de] [ate]
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const W = process.env.WJS; if (!W) throw new Error('defina WJS=caminho do wrangler.js');
const sql = fs.readFileSync('scripts/analise_cliente_visita.sql', 'utf8');
const ins = sql.slice(sql.indexOf('INSERT OR REPLACE')).trim().replace(/;\s*$/, '');
const de = process.argv[2] || '2026-11-18'; const ate = process.argv[3] || new Date().toISOString().slice(0, 10);
const q = (c) => JSON.parse(execFileSync(process.execPath, [W, 'd1', 'execute', 'ceven_noc_d1', '--remote', '--json', '--command', c], { encoding: 'utf8', maxBuffer: 1e8 }))[0];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const dias = q(`SELECT DISTINCT dia FROM clube_roteiro WHERE dia BETWEEN '${de}' AND '${ate}' ORDER BY dia`).results.map((r) => r.dia);
for (const d of dias) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
  const fils = q(`SELECT DISTINCT filial FROM clube_roteiro WHERE dia='${d}'`).results.map((r) => r.filial).filter((f) => /^[A-Z]{3}$/.test(f));
  let tot = 0;
  for (const f of fils) {
    const c = ins.split(':DIA').join(d)
      .replace(`FROM cliente_pedido_hist WHERE dia='${d}'`, `FROM cliente_pedido_hist WHERE filial='${f}' AND dia='${d}'`)
      .replace(`WHERE dia='${d}' AND motivo<>'PEDIDO A DIGITAR'`, `WHERE filial='${f}' AND dia='${d}' AND motivo<>'PEDIDO A DIGITAR'`)
      .replace(`FROM cliente_pedido_hist WHERE dia<'${d}'`, `FROM cliente_pedido_hist WHERE filial='${f}' AND dia<'${d}'`)
      .replace(`WHERE r.dia='${d}'`, `WHERE r.dia='${d}' AND r.filial='${f}'`);
    for (let t = 1; t <= 3; t++) { try { const r = q(c); tot += (r.meta && r.meta.changes) || 0; break; } catch (e) { console.log(d, f, 'tentativa', t, String(e.stdout || e.message).slice(-120).replace(/s+/g, ' ')); await espera(15000 * t); } }
    await espera(10000);
  }
  const j = q("SELECT sum(direcao='in') i, sum(direcao='out') o FROM bot_msgs WHERE quando>=datetime('now','-10 minutes')").results[0];
  console.log(d, 'linhas', tot, '| JOTA 10min in/out', j.i, j.o);
}
