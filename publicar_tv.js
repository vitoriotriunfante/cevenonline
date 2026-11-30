/**
 * FICHA DO ARQUIVO
 * O QUE É: publica a TV/CFTV no Cloudflare Pages (ceven-cftv-matrix) e GARANTE que todas as
 *          TVs abertas se atualizem sozinhas.
 * PROJETO: CFTV/TV (não é WhatsApp). Ver CLAUDE.md.
 * COMO: node publicar_tv.js "mensagem curta"   (ou duplo clique em PUBLICAR_TV.bat)
 * REGRA (Vitório, 23/09/2026): toda mudança publicada tem que chegar sozinha nas TVs já conectadas.
 *       Isso funciona porque tv.html consulta /api/version a cada 30s e recarrega quando muda.
 *       Este script troca a versão AUTOMATICAMENTE a cada publicação (ninguém precisa lembrar).
 * FAZ: 1) grava nova versão em functions/api/version.js  2) wrangler pages deploy (produção)
 *      3) confere que /api/version no ar mudou.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const msg = process.argv.slice(2).join(' ') || 'publicacao TV';

// TRAVA DE SEGURANCA (03/10/2026): antes de publicar, roda os testes (sintaxe de tudo, teto de 6 chamadas ao
// CEVEN, equipe no WhatsApp, agenda do Worker, senha, aprovacao, contagem de lances). Se algum falhar, CANCELA.
// Assim, ajustar o CFTV nao quebra o WhatsApp sem avisar. Ver testes/rodar_testes.mjs.
{
  const { spawnSync } = require('child_process');
  const teste = spawnSync(process.execPath, [path.join(__dirname, 'testes', 'rodar_testes.mjs')], { stdio: 'inherit' });
  if (teste.status !== 0) {
    console.error('\nTESTES FALHARAM: publicacao CANCELADA. Corrija o que falhou acima e rode de novo.');
    process.exit(1);
  }
}
const agora = new Date();
const p2 = n => String(n).padStart(2, '0');
const stamp = `${agora.getFullYear()}${p2(agora.getMonth() + 1)}${p2(agora.getDate())}-${p2(agora.getHours())}${p2(agora.getMinutes())}${p2(agora.getSeconds())}`;
const versao = `tv-${stamp}`;

const arq = path.join(__dirname, 'functions', 'api', 'version.js');
const src = fs.readFileSync(arq, 'utf8');
if (!/const RELEASE_VERSION = '[^']*';/.test(src)) { console.error('version.js fora do formato esperado'); process.exit(1); }
fs.writeFileSync(arq, src.replace(/const RELEASE_VERSION = '[^']*';/, `const RELEASE_VERSION = '${versao}';`));
console.log('Versao:', versao);

const cfEnv = { ...process.env };
try {
  for (const linha of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) cfEnv[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2').trim();
  }
} catch {}
cfEnv.CLOUDFLARE_ACCOUNT_ID = 'bd949e0c32a033372ff64b74521e2fe1';

try { execSync('node gerar_mostra_tv.js', { stdio: 'inherit', cwd: __dirname }); } catch { console.warn('AVISO: nao consegui atualizar a lista MOSTRA (mantendo a anterior).'); }

execSync(`npx wrangler pages deploy public --project-name ceven-cftv-matrix --branch main --commit-dirty=true --commit-message "${msg.replace(/"/g, "'")} (${versao})"`, { stdio: 'inherit', cwd: __dirname, env: cfEnv });

(async () => {
  for (let i = 0; i < 12; i++) {
    try {
      const r = await fetch('https://ceven-cftv-matrix.pages.dev/api/version', { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const d = await r.json();
      if (d.version === versao) {
        console.log('NO AR:', d.version, '- as TVs abertas recarregam sozinhas em ate 30s.');
        // REGUA DEPOIS DE PUBLICAR (17/11/2026, plano do JOTA bloco A): auditoria por papel no JOTA ja publicado; se piorar em relacao a ultima, avisa em destaque
        // 21/11/2026: a regua nunca rodava (JOTA_CHAVE so existia no arquivo local da chave admin) -> le de la quando nao vier no ambiente
        if (!cfEnv.JOTA_CHAVE && !cfEnv.EVO_KEY) { try { const k = fs.readFileSync(path.join(require('os').tmpdir(), '.tk'), 'utf8').trim(); if (k) cfEnv.JOTA_CHAVE = k; } catch {} }
        // 30/11/2026 (Jota parou de responder 17h28-17h35 durante o gabarito: 424 perguntas sobrecarregam o D1): de dia NAO roda; gabarito so de madrugada (Vitorio: 'rode a noite... aos poucos')
        const hBR = (new Date().getUTCHours() + 21) % 24;
        if (hBR >= 6 && hBR < 22 && !process.env.GABARITO_AGORA) { console.log('Gabarito fica para a madrugada (de dia sobrecarrega o D1 e o Jota deixa de responder). Forcar: GABARITO_AGORA=1'); return; }
        if ((cfEnv.JOTA_CHAVE || cfEnv.EVO_KEY) && fs.existsSync(path.join(__dirname, 'testes', 'gabarito.mjs'))) {
          try { execSync('node testes/gabarito.mjs', { stdio: 'inherit', cwd: __dirname, env: { ...cfEnv, CI: '1' } }); }
          catch (e) { console.log('\n!!!!! GABARITO DO JOTA FALHOU DEPOIS DESTA PUBLICACAO — corrigir ou voltar a versao anterior !!!!!\n'); process.exitCode = 2; }
        } else if ((cfEnv.JOTA_CHAVE || cfEnv.EVO_KEY) && fs.existsSync(path.join(__dirname, 'testes', 'auditoria_papeis.mjs'))) {
          try { execSync('node testes/auditoria_papeis.mjs', { stdio: 'inherit', cwd: __dirname, env: { ...cfEnv, CI: '1' } }); }
          catch (e) { console.log('\n!!!!! AUDITORIA DO JOTA PIOROU DEPOIS DESTA PUBLICACAO — conferir /api/jota-auditoria e corrigir ou voltar a versao anterior !!!!!\n'); process.exitCode = 2; }
        }
        return;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 5000));
  }
  console.log('Publicado, mas a versao nova ainda nao apareceu em /api/version (pode levar mais alguns segundos).');
})();
