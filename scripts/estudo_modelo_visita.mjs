// Modelo por visita (09/12/2026, item 17 do Vitorio): probabilidade de compra no dia explicada por varios fatores ao mesmo tempo,
// DENTRO do vendedor (efeito fixo: cada variavel menos a media do proprio vendedor) — regressao linear (pontos percentuais). So leitura.
// Uso: WJS=caminho/wrangler.js node scripts/estudo_modelo_visita.mjs
import { execFileSync } from 'node:child_process';
const W = process.env.WJS; if (!W) throw new Error('defina WJS');
const q = (c) => JSON.parse(execFileSync(process.execPath, [W, 'd1', 'execute', 'ceven_noc_d1', '--remote', '--json', '--command', c], { encoding: 'utf8', maxBuffer: 1 << 28 }))[0].results;
const R = q(`SELECT filial||'|'||rca v, COALESCE(comprou_dia,0) y, CAST(substr(hora_checkin,12,2) AS INTEGER) h, min_visita m, dias_desde_ult d, intervalo_medio iv, quinzenas_90d qz, justif_seguidas_antes js, ped_90d p
  FROM analise_cliente_visita WHERE checkin = 1 AND hora_checkin IS NOT NULL`);
const X = [
  ['check-in 15h ou depois', (r) => r.h >= 15], ['visita < 5 min', (r) => r.m != null && r.m < 5],
  ['compra vencendo (0,9 a 1,5 ciclo)', (r) => r.iv > 0 && r.d != null && r.d / r.iv >= 0.9 && r.d / r.iv <= 1.5],
  ['comprou cedo (< 0,5 ciclo)', (r) => r.iv > 0 && r.d != null && r.d / r.iv < 0.5],
  ['sem compra em 90 dias', (r) => !r.p], ['quinzenas compradas (0-6)', (r) => Number(r.qz) || 0],
  ['justificativas seguidas antes (0-5)', (r) => Math.min(5, Number(r.js) || 0)],
];
const rows = R.map((r) => ({ v: r.v, y: Number(r.y), x: X.map(([, f]) => Number(f(r)) || 0) }));
// efeito fixo do vendedor
const by = new Map(); for (const r of rows) { const o = by.get(r.v) || { n: 0, y: 0, x: X.map(() => 0) }; o.n++; o.y += r.y; r.x.forEach((v, i) => (o.x[i] += v)); by.set(r.v, o); }
const k = X.length, XtX = Array.from({ length: k }, () => Array(k).fill(0)), Xty = Array(k).fill(0);
const D = rows.map((r) => { const o = by.get(r.v); return { y: r.y - o.y / o.n, x: r.x.map((v, i) => v - o.x[i] / o.n) }; });
for (const r of D) for (let i = 0; i < k; i++) { Xty[i] += r.x[i] * r.y; for (let j = 0; j < k; j++) XtX[i][j] += r.x[i] * r.x[j]; }
const inv = (A) => { const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]); for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i]; for (let j = 0; j < 2 * n; j++) M[i][j] /= d; for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i]; for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[i][j]; } } return M.map((r) => r.slice(n)); };
const Ai = inv(XtX), b = Ai.map((r) => r.reduce((s, v, j) => s + v * Xty[j], 0));
const res = D.map((r) => r.y - r.x.reduce((s, v, i) => s + v * b[i], 0)), s2 = res.reduce((s, e) => s + e * e, 0) / (D.length - k - by.size);
console.log('visitas', D.length, '| vendedores', by.size, '| compra media', (100 * rows.reduce((s, r) => s + r.y, 0) / rows.length).toFixed(1) + '%');
X.forEach(([n], i) => { const se = Math.sqrt(s2 * Ai[i][i]); console.log(n.padEnd(38), ((b[i] >= 0 ? '+' : '') + (100 * b[i]).toFixed(1)).padStart(6), 'pts', ' ±', (196 * se).toFixed(1)); });
