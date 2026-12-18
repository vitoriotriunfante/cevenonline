// TRAVA GLOBAL CEVEN (16/11/2026, ordem do Vitorio): bloqueia qualquer chamada de saída para o CEVEN em todas as Functions.
if (!globalThis.__cevenFetchBloqueado) {
  globalThis.__cevenFetchBloqueado = true;
  const _fetchOrig = globalThis.fetch.bind(globalThis);
  // 22/11/2026: so o diagnostico com chave admin (/api/cron-varredura-central?diag=1) usa, e devolve a trava no fim
  globalThis.__fetchCevenOrig = _fetchOrig;
  globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    // 22/11/2026 (Vitorio: 'RETs, compromissos e tags... tinha que vir do admin' e 'CEVEN dos gerentes... deixar a champions rodando 100%'):
    //   liberado SO o admin (login, compromissos, RET, clientes foco) e o gerente (login, roteiro do dia do supervisor). Todo o resto continua bloqueado.
    if (url.includes('ceven.drivetriunfante-locomotiva.com.br') && !/\/(?:mixapi\/mix\/gap|api\/(?:partner\/(token|dados)|notificacoes\/webhook|admin\/(filiais\/hierarquia|login|acessos-mix|supervisores\/matriz-(compromissos|ret)|ret\/periodo|clientes-foco|view-as\/rca\/devolucoes)|rca\/devolucoes|gerente-auth\/login|gerente\/supervisor\/roteiro-hoje|gerente\/supervisor\/roteiro-mes|gerente\/supervisores|gerente\/dashboard-cascata|gerente\/tabelas-cascata|gerente\/supervisor\/action-plans))(\?|$|\/)/.test(url)) {
      return Promise.resolve(new Response(
        JSON.stringify({ ok: false, status: 'CEVEN_DESLIGADO', erro: 'CEVEN desligado por ordem do Vitorio' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      ));
    }
    return _fetchOrig(input, init);
  };
}

// SENHA DO +MIX (Vitorio, 25/10/2026: "so eu deveria ter acesso a esses dados... coloque senha imediatamente").
// A tela /mix e todos os dados de cliente (dados_mix, mix_*, vendas_mes*) exigem o cookie dado por
// /api/mix-login (senha da Diretoria = segredo EQUIPE_SENHA). O public/_routes.json limita este
// middleware a esses caminhos + /api/*, para nao criar requisicao paga nas outras telas.
const PROTEGIDO = /^\/(mix(\.html)?(\/|$)|dados_mix(_\d{4}-\d{2})?\.json|mix_cubo(_\d{4}-\d{2})?\.json|mix_(rec|vend|cli|hist)(_\d{4}-\d{2})?\/|vendas_mes(_anterior)?\/|api\/mix-teste)/;
const MIX_RAW_BASE = 'https://raw.githubusercontent.com/vitoriotriunfante/cevenonline/main/public';
const MIX_DINAMICO = /^\/(dados_mix(_\d{4}-\d{2})?\.json|mix_cubo(_\d{4}-\d{2})?\.json|mix_(rec|vend|cli|hist)(_\d{4}-\d{2})?\/[^/]+\.json)$/;

export async function marcaMix(env) {
  const b = new TextEncoder().encode('mix|' + (env.EQUIPE_SENHA || ''));
  const h = await crypto.subtle.digest('SHA-256', b);
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const LOGIN = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>+MIX — acesso restrito</title>
<style>body{font-family:system-ui;background:#0f172a;color:#e2e8f0;display:grid;place-items:center;height:100vh;margin:0}form{background:#1e293b;padding:28px;border-radius:12px;width:min(320px,90vw)}input,button{width:100%;padding:10px;margin-top:10px;border-radius:8px;border:1px solid #334155;font-size:16px;box-sizing:border-box}button{background:#22c55e;border:0;font-weight:700;cursor:pointer}#e{color:#f87171;min-height:1em;margin-top:8px}</style></head>
<body><form id="f"><b>🔒 +MIX — acesso restrito</b><input id="s" type="password" placeholder="Senha da Diretoria" autofocus><button>Entrar</button><div id="e"></div></form>
<script>f.onsubmit=async(ev)=>{ev.preventDefault();const r=await fetch('/api/mix-login',{method:'POST',headers:{'X-Equipe-Senha':s.value}});if(r.ok)location.reload();else e.textContent=(await r.json().catch(()=>({}))).erro||'Senha incorreta';}</script></body></html>`;

// CHAMPIONS ENCERRADA (Vitorio, 18/12/2026, 18h00): so o Vitorio, com senha extra (config_flags champions_senha). Ver functions/_lib/champions_encerrada.js
const CHAMP = /^\/(brasileirao|championstriunfante|liga-as|champions-final)(\.html)?\/?$|^\/(dados_brasileirao[^/]*|brasileirao_posicoes[^/]*|pontuacao_brasileirao[^/]*)$|^\/api\/(liga-as|liga-clube|brasileirao-lances|placar-semanal|champions-oculta)(\/|$)/;
const LOGIN_CHAMP = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Champions — encerrada</title>
<style>body{font-family:Inter,system-ui;background:#c8102e;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0}.c{background:#fff;color:#111827;padding:28px;border-radius:16px;width:min(360px,90vw);text-align:center}h1{color:#c8102e;font-size:22px;margin:0 0 6px}p{color:#4b5563;font-size:14px}input,button{width:100%;padding:11px;margin-top:10px;border-radius:9px;border:1px solid #e5e7eb;font:inherit;box-sizing:border-box}button{background:#c8102e;color:#fff;border:0;font-weight:700}#e{color:#c8102e;font-size:13px;margin-top:8px}</style></head>
<body><form class="c" id="f"><h1>🏆 Champions Triunfante 2026</h1><p>A temporada foi encerrada. Obrigado pela participação! Os resultados estão sendo apurados. Em 2027 tem mais.</p><input id="s" type="password" placeholder="Senha da Diretoria (Champions)"><button>Entrar</button><div id="e"></div></form>
<script>f.onsubmit=async(ev)=>{ev.preventDefault();const r=await fetch('/api/champions-login',{method:'POST',headers:{'X-Senha':s.value}});if(r.ok)location.reload();else e.textContent='Senha incorreta';}</script></body></html>`;
async function travaChampions(request, env, next, p) {
  const { championsEncerrada, marcaChamp } = await import('./_lib/champions_encerrada.js');
  if (!env.DB) return null;
  const sempre = /^\/champions-final(\.html)?\/?$/.test(p) || p === '/api/champions-login';   // artes da divulgacao: so com senha desde ja
  if (!sempre && !(await championsEncerrada(env.DB))) return null;
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (p === '/api/champions-login' && request.method === 'POST') {
    const sv = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'champions_senha'").first().catch(() => null);
    const dada = request.headers.get('X-Senha') || '';
    if (!sv || !sv.valor || dada !== sv.valor) return J({ erro: 'senha incorreta' }, 401);
    return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'champ_ok=' + (await marcaChamp(sv.valor)) + '; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax' } });
  }
  // TV e Matriz: sem lance nenhum (a ronda de vendas continua)
  if (p === '/api/tv-lances') return request.method === 'GET' ? J({ lances: [], encerrada: true }) : J({ erro: 'Champions encerrada: lance nao e mais gravado' });
  if (!CHAMP.test(p)) return null;
  if (/^\/api\/(brasileirao-lances|liga-as)(\/|$)/.test(p) && !(await (await import('./_lib/champions_encerrada.js')).apiTrancada(env.DB))) return null;   // geracao final da tabela
  const sv = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'champions_senha'").first().catch(() => null);
  const ck = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)champ_ok=([0-9a-f]{64})/);
  if (sv && sv.valor && ck && ck[1] === await marcaChamp(sv.valor)) {
    if (p === '/api/champions-oculta') return null;
    const r = await next(); const h = new Headers(r.headers); h.set('Cache-Control', 'private, no-store');
    return new Response(r.body, { status: r.status, headers: h });
  }
  if (p === '/api/champions-oculta') return J({ oculta: true, encerrada: true });
  if (p.startsWith('/api/') || /\.json$/.test(p)) return J({ erro: 'Champions encerrada' }, 401);
  return new Response(LOGIN_CHAMP, { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export async function onRequest(ctx) {
  const { request, env, next } = ctx;
  const p = new URL(request.url).pathname;
  if (CHAMP.test(p) || p === '/api/tv-lances' || p === '/api/champions-login') { const t = await travaChampions(request, env, next, p); if (t) return t; if (p === '/api/champions-login') return new Response('{}', { status: 404 }); }
  if (!PROTEGIDO.test(p)) return next();
  const ck = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)mix_ok=([0-9a-f]{64})/);
  if (env.EQUIPE_SENHA && ck && ck[1] === await marcaMix(env)) {
    if (MIX_DINAMICO.test(p)) {
      try {
        const gh = await fetch(MIX_RAW_BASE + p, { signal: AbortSignal.timeout(8000) });
        if (gh.ok) {
          return new Response(gh.body, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' } });
        }
      } catch {}
    }
    const r = await next();
    const h = new Headers(r.headers); h.set('Cache-Control', 'private, no-store');
    return new Response(r.body, { status: r.status, headers: h });
  }
  if (/^\/mix(\.html)?\/?$/.test(p)) return new Response(LOGIN, { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  return new Response(JSON.stringify({ erro: 'acesso restrito' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
}
