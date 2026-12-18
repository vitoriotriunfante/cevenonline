// Baixa TODOS os lances da temporada exatamente como a pontuacao os usou (/api/brasileirao-lances por dia; dia fechado = congelado)
// e os lances retirados pela auditoria (lances_excluidos_liga via /api/cron-auditoria-lances). Saida: lances_temporada.jsonl.gz
const zlib = require('zlib'), fs = require('fs');
const FER = new Set(['2026-11-02', '2026-11-20']);
(async () => {
  const out = [], ret = [], dias = [];
  for (let d = new Date('2026-10-13T12:00:00Z'); d <= new Date('2026-12-18T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
    const dia = d.toISOString().slice(0, 10), w = d.getUTCDay(); if (w === 0 || w === 6 || FER.has(dia)) continue;
    let j = null; for (let t = 0; t < 4 && !j; t++) { try { j = await (await fetch(`https://ceven-cftv-matrix.pages.dev/api/brasileirao-lances?dia=${dia}`)).json(); } catch { await new Promise((r) => setTimeout(r, 3000)); } }
    if (!j || !Array.isArray(j.lances)) throw new Error('falhou ' + dia);
    for (const l of j.lances) out.push(JSON.stringify({ dia, ...l }));
    const a = await (await fetch(`https://ceven-cftv-matrix.pages.dev/api/cron-auditoria-lances?dia=${dia}`)).json().catch(() => ({}));
    for (const r of a.retirados || []) ret.push(JSON.stringify({ dia, ...r }));
    dias.push({ dia, lances: j.lances.length, fechado: !!(j.fechado || j.congelado || j.dia_fechado), auditados: a.auditados, com_falha: a.com_falha, retirados: (a.retirados || []).length });
    console.log(dia, j.lances.length);
  }
  fs.writeFileSync(__dirname + '/05_lances_temporada.jsonl.gz', zlib.gzipSync(out.join('\n')));
  fs.writeFileSync(__dirname + '/05_lances_retirados_pela_auditoria.jsonl', ret.join('\n'));
  fs.writeFileSync(__dirname + '/05_resumo_por_dia.json', JSON.stringify(dias, null, 1));
  console.log('total', out.length, 'retirados', ret.length);
})();
