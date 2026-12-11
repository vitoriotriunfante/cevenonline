// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/central_auth.js
// O QUE E: login PESSOAL da Central JOTA (Vitorio, 11/12/2026: "o login sera o numero do telefone com DDD... so para quem tem e-mail
//   @triunfante.com.br... chega para nos, eu e a Milena, aprovamos... ela ja cria a senha (repete duas vezes)... comecar pela diretoria").
// TABELAS (D1, criadas aqui se faltarem):
//   central_usuarios  celular (so digitos, PK) · email · nome · papel · filial · grupo · perfil (master|diretoria|gerente|supervisor)
//                     status (pre = e-mail pre-cadastrado, ainda sem senha | pendente = criou a senha, espera aprovacao | aprovado | bloqueado)
//                     senha_hash + sal (PBKDF2-SHA256, 100 mil voltas; ninguem le a senha) · troca_senha (1 = senha provisoria)
//                     telas_json (excecoes por pessoa, Fase 3) · criado_em · aprovado_por · aprovado_em · ultimo_login
//   central_sessoes   token_hash (SHA-256 do token do cookie cj_sessao) · celular · criado_em · expira_em (30 dias)
//   central_login_log quando · celular · evento · ip
// MASTER = Vitorio e Milena: veem tudo e aprovam/redefinem. Diretoria = tudo (por enquanto). Gerente/supervisor = Fase 3.
// =========================================================================
const DIAS_SESSAO = 30, MAX_ERROS = 5, JANELA_MS = 10 * 60 * 1000;

export async function garanteTabelas(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS central_usuarios (celular TEXT PRIMARY KEY, email TEXT, nome TEXT, papel TEXT, filial TEXT, grupo TEXT,
      perfil TEXT, status TEXT, senha_hash TEXT, sal TEXT, troca_senha INTEGER DEFAULT 0, telas_json TEXT, obs TEXT,
      criado_em TEXT DEFAULT (datetime('now')), aprovado_por TEXT, aprovado_em TEXT, ultimo_login TEXT)`),
    db.prepare('CREATE TABLE IF NOT EXISTS central_sessoes (token_hash TEXT PRIMARY KEY, celular TEXT, criado_em TEXT, expira_em TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS central_login_log (quando TEXT DEFAULT (datetime(\'now\')), celular TEXT, evento TEXT, ip TEXT)')
  ]);
}

export const soDigitos = (c) => { let d = String(c || '').replace(/\D/g, ''); if (d.length === 10 || d.length === 11) d = '55' + d; if (d.length === 13 && d.startsWith('55') && d[4] === '9') d = d.slice(0, 4) + d.slice(5); return d; };   // formato do JOTA: 55+DDD+8 (sem o 9)
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
export async function sha256(t) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(t)))); }
export function aleatorio(n = 32) { const b = new Uint8Array(n); crypto.getRandomValues(b); return hex(b); }
export async function hashSenha(senha, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(senha)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: 100000 }, k, 256);
  return hex(bits);
}
export function iguais(a, b) { const x = String(a || ''), y = String(b || ''); let d = x.length ^ y.length; for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0); return d === 0; }

// Usuario da sessao (cookie cj_sessao) ou null. Nunca lanca.
export async function usuarioDaSessao(request, env) {
  try {
    const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)cj_sessao=([0-9a-f]{64})/);
    if (!m || !env.DB) return null;
    const u = await env.DB.prepare(`SELECT u.* FROM central_sessoes s JOIN central_usuarios u ON u.celular = s.celular
      WHERE s.token_hash = ? AND s.expira_em > datetime('now') AND u.status = 'aprovado'`).bind(await sha256(m[1])).first();
    if (!u) return null;
    delete u.senha_hash; delete u.sal;
    return u;
  } catch (e) { return null; }
}

export async function criaSessao(env, celular) {
  const token = aleatorio(32);
  await env.DB.prepare(`INSERT INTO central_sessoes (token_hash, celular, criado_em, expira_em) VALUES (?, ?, datetime('now'), datetime('now', '+${DIAS_SESSAO} days'))`)
    .bind(await sha256(token), celular).run();
  return `cj_sessao=${token}; Path=/; Max-Age=${DIAS_SESSAO * 86400}; HttpOnly; Secure; SameSite=Strict`;
}

export async function registra(env, celular, evento, request) {
  try { await env.DB.prepare('INSERT INTO central_login_log (celular, evento, ip) VALUES (?, ?, ?)').bind(celular || '', evento, (request && request.headers.get('CF-Connecting-IP')) || '').run(); } catch (e) {}
}

// Bloqueio por excesso de erro (mesma regra da senha da diretoria): 5 erros em 10 min no IP
export async function bloqueado(env, request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'desconhecido';
  const r = await env.DB.prepare("SELECT COUNT(*) n FROM central_login_log WHERE ip = ? AND evento = 'erro_senha' AND quando > datetime('now', ?)").bind(ip, `-${JANELA_MS / 60000} minutes`).first().catch(() => null);
  return r && r.n >= MAX_ERROS;
}

export const ehMaster = (u) => !!u && u.perfil === 'master';
export const veTudo = (u) => !!u && (u.perfil === 'master' || u.perfil === 'diretoria');
