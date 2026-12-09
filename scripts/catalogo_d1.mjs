// =========================================================================
// CATALOGO DO D1 — o que JA ESTA POPULADO (Vitorio, 09/12/2026: "nao tem uma arquitetura? tudo que ta populado? um readme... estamos parecendo amadores")
// Le o D1 de producao e gera docs/CATALOGO_DADOS.md: cada tabela com linhas, periodo coberto (mes/dia), niveis, colunas
// e a descricao curada em docs/catalogo_descricoes.json (o que e, de onde vem, para que serve).
// Rodar: node scripts/catalogo_d1.mjs   (le o D1 remoto; so leitura)
// REGRA: antes de dizer que um dado nao existe ou de propor coletar algo, ler docs/CATALOGO_DADOS.md.
// =========================================================================
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WJS = (() => {
  const cands = [path.join(RAIZ, 'node_modules/wrangler/bin/wrangler.js')];
  const npx = path.join(process.env.LOCALAPPDATA || '', 'npm-cache/_npx');
  try { for (const d of fs.readdirSync(npx)) cands.push(path.join(npx, d, 'node_modules/wrangler/bin/wrangler.js')); } catch (e) {}
  return cands.find((f) => fs.existsSync(f));
})();
if (!WJS) { console.error('wrangler nao encontrado (rode npx wrangler --version uma vez)'); process.exit(1); }
const q = (sql) => {
  const out = execFileSync(process.execPath, [WJS, 'd1', 'execute', 'ceven_noc_d1', '--remote', '--json', '--command', sql], { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 2e8 });
  return JSON.parse(out.slice(out.indexOf('[')) ).at(-1).results;
};
const DESC = JSON.parse(fs.readFileSync(path.join(RAIZ, 'docs/catalogo_descricoes.json'), 'utf8'));

const tabs = q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").map((r) => r.name);
const cols = {};
for (const r of q("SELECT m.name t, p.name c FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type='table' AND m.name NOT LIKE '_cf_%' AND m.name NOT LIKE 'sqlite_%'")) (cols[r.t] ||= []).push(r.c);

const linhas = [];
for (const t of tabs) {
  const cs = cols[t] || [];
  const per = ['mes', 'dia', 'data', 'periodo'].find((c) => cs.includes(c));
  const sel = [`COUNT(*) n`];
  if (per) sel.push(`MIN(${per}) de`, `MAX(${per}) ate`, `COUNT(DISTINCT ${per}) qtd`);
  if (cs.includes('filial')) sel.push('COUNT(DISTINCT filial) fil');
  let r = {};
  try { r = q(`SELECT ${sel.join(', ')} FROM "${t}"`)[0] || {}; } catch (e) { r = { erro: true }; }
  let niveis = '';
  if (cs.includes('nivel') && r.n) { try { niveis = q(`SELECT nivel, COUNT(*) n FROM "${t}" GROUP BY 1`).map((x) => `${x.nivel}:${x.n}`).join(' '); } catch (e) {} }
  linhas.push({ t, n: r.n ?? null, per, de: r.de, ate: r.ate, qtd: r.qtd, fil: r.fil, niveis, cs });
  process.stdout.write('.');
}
console.log('');

const grupo = (t) => (DESC[t] && DESC[t].grupo) || (t.startsWith('gerot_') ? 'GEROT (oficial: faturamento, metas, campo)' : t.startsWith('ceven_api_') || t === 'cliente_pedido_hist' ? 'CEVEN Partner (API oficial do CEVEN)' : t.startsWith('clube_') ? 'Clube da Venda (atividade ao vivo)' : t.startsWith('bot_') || t.startsWith('jota_') || t.startsWith('wa_') ? 'JOTA / WhatsApp' : t.startsWith('monitoria_') || t.startsWith('cerebro_') ? 'MONITOR.IA / Cérebro' : t.startsWith('tv_') || t.startsWith('liga_') ? 'TV / Liga' : 'Outros');
const G = new Map();
for (const l of linhas) { const g = grupo(l.t); if (!G.has(g)) G.set(g, []); G.get(g).push(l); }
const agora = new Date().toISOString().slice(0, 16).replace('T', ' ');
const md = [`# CATÁLOGO DOS DADOS — O QUE JÁ ESTÁ NO D1`, '',
  `> **Não editar à mão.** Gerado por \`node scripts/catalogo_d1.mjs\` em ${agora} UTC, lendo o D1 de produção. Descrições: \`docs/catalogo_descricoes.json\` (essa sim se edita).`,
  `> **Regra:** antes de dizer que um dado não existe, de propor coletar algo ou de responder de onde vem um número, procurar aqui. Quem grava cada tabela: [MAPA_DADOS_GERADO.md](MAPA_DADOS_GERADO.md).`, '',
  `**${linhas.length} tabelas · ${linhas.filter((l) => l.n > 0).length} com dado · ${linhas.filter((l) => !l.n).length} vazias.**`, '',
  '## Índice', ...[...G.keys()].sort().map((g) => `- ${g} (${G.get(g).length})`), ''];
for (const g of [...G.keys()].sort()) {
  md.push(`## ${g}`, '', '| Tabela | Linhas | Período (coluna: de → até, nº) | Filiais | O que é / para que serve |', '|---|---|---|---|---|');
  for (const l of G.get(g).sort((a, b) => (b.n || 0) - (a.n || 0))) {
    const d = DESC[l.t] || {};
    const per = l.per && l.n ? `${l.per}: ${l.de} → ${l.ate} (${l.qtd})` : (l.n ? 'sem coluna de período' : '—');
    const txt = [d.o_que || '', d.fonte ? `Fonte: ${d.fonte}.` : '', d.uso ? `Uso: ${d.uso}.` : '', l.niveis ? `Níveis: ${l.niveis}.` : ''].filter(Boolean).join(' ') || `_sem descrição_ · colunas: ${l.cs.slice(0, 12).join(', ')}${l.cs.length > 12 ? '…' : ''}`;
    md.push(`| \`${l.t}\` | ${l.n == null ? 'erro' : l.n.toLocaleString('pt-BR')} | ${per} | ${l.fil ?? ''} | ${txt.replace(/\|/g, '/')} |`);
  }
  md.push('');
}
fs.writeFileSync(path.join(RAIZ, 'docs/CATALOGO_DADOS.md'), md.join('\n'));
console.log('docs/CATALOGO_DADOS.md:', linhas.length, 'tabelas');
