// TESTE "SEM NaN / undefined / null NA TELA" (10/12/2026, revisao da Central JOTA, item 0.10 do plano do gerente senior)
// Abre cada tela da Central num navegador simulado (jsdom) com a API respondendo vazio ({}), erro 500 e falha de rede,
// e reprova se o texto visivel tiver "NaN", "undefined" ou "null". Nao acessa produção: fetch é simulado.
// Uso: node testes/telas_sem_nan.mjs   (sai 0 = ok, 1 = falhou, 2 = jsdom ausente -> pulado)
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const LOCAIS = [join(RAIZ, 'package.json'), 'C:/tmp/teste-jsdom/package.json', 'C:/tmp/teste-jsdom/x.js'];
let JSDOM = null;
for (const l of LOCAIS) { try { JSDOM = createRequire(l)('jsdom').JSDOM; break; } catch (e) { /* tenta o proximo */ } }
if (!JSDOM) { console.log('PULADO: jsdom nao encontrado (npm i jsdom em C:/tmp/teste-jsdom)'); process.exit(2); }

const TELAS = ['centraljota', 'contatos', 'gestao-equipe', 'divergencias', 'monitoria', 'cerebro', 'estudo', 'estudo-vendedores', 'mix',
  'supervisores', 'saude', 'custos-d1', 'meu-jota', 'justificativas'];
const MODOS = {
  vazio: async () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
  erro500: async () => new Response('{"erro":"falha simulada"}', { status: 500, headers: { 'Content-Type': 'application/json' } }),
  sem_rede: async () => { throw new TypeError('Failed to fetch'); },
};
const RUIM = /\bNaN\b|\bundefined\b|\bnull\b|\[object Object\]/;

let falhas = 0, total = 0, telaAtual = '';
// erro de promessa sem tratamento DENTRO da tela = falha da tela (ex.: login sem rede), nao derruba o teste
process.on('unhandledRejection', (e) => { falhas++; console.log('  FALHOU - ' + telaAtual + ': erro sem tratamento: ' + String(e && e.message || e).slice(0, 120) + (process.env.PILHA ? ' @ ' + String(e && e.stack || '').split('\n').slice(1, 3).join(' ').replace(/https:\/\/ceven-cftv-matrix\.pages\.dev\//g, '') : '')); });
for (const t of TELAS) {
  const arq = join(RAIZ, 'public', t + '.html');
  if (!existsSync(arq)) { console.log(`  --     - ${t}: arquivo nao existe`); continue; }
  const html = readFileSync(arq, 'utf8');
  for (const [modo, fetchFake] of Object.entries(MODOS)) {
    total++; telaAtual = t + ' [' + modo + ']';
    const dom = new JSDOM(html, {
      url: 'https://ceven-cftv-matrix.pages.dev/' + t, runScripts: 'dangerously', pretendToBeVisual: true,
      beforeParse(w) {
        w.fetch = fetchFake; w.Response = Response;
        try { w.sessionStorage.setItem('equipe_senha', 'teste'); w.sessionStorage.setItem('ceven_senha_dir', 'teste'); } catch (e) {}
        w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
        w.scrollTo = () => {}; w.alert = () => {}; w.confirm = () => false; w.prompt = () => null;
        w.HTMLCanvasElement.prototype.getContext = () => null;
        w.console.error = () => {}; w.console.warn = () => {};
      },
    });
    await new Promise((r) => setTimeout(r, 700));
    const w = dom.window;
    // texto VISIVEL: ignora script/style/template e elementos com hidden / display:none no atributo style
    const clone = w.document.body ? w.document.body.cloneNode(true) : null;
    if (clone) clone.querySelectorAll('script,style,template,[hidden],[style*="display:none"],[style*="display: none"]').forEach((e) => e.remove());
    const txt = clone ? clone.textContent : '';
    const m = txt.match(RUIM);
    if (m) { falhas++; const i = txt.indexOf(m[0]); console.log(`  FALHOU - ${t} [${modo}]: "${txt.slice(Math.max(0, i - 50), i + 30).replace(/\s+/g, ' ').trim()}"`); }
    else console.log(`  ok     - ${t} [${modo}]`);
    try { w.close(); } catch (e) {}
  }
}
console.log(`TELAS: ${total - falhas} de ${total} sem NaN/undefined/null`);
process.exit(falhas ? 1 : 0);
