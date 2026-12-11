// =========================================================================
// FICHA DO ARQUIVO: functions/api/central-auth.js — login pessoal da Central JOTA (ver functions/_lib/central_auth.js)
//   POST ?acao=cadastro  { celular, email, senha }     primeiro acesso: e-mail @triunfante.com.br; fica PENDENTE ate um master aprovar
//   POST ?acao=login     { celular, senha }            aprovado = cookie cj_sessao (30 dias)
//   POST ?acao=sair
//   POST ?acao=trocar    { atual, nova }               troca a propria senha (obrigatorio apos senha provisoria)
//   GET  ?acao=eu                                      quem esta logado
//   GET  ?acao=lista                                   (master) todos os usuarios, pendentes primeiro
//   POST ?acao=aprovar|bloquear  { celular }           (master)
//   POST ?acao=redefinir { celular }                   (master) devolve UMA vez a senha provisoria
// =========================================================================
import { garanteTabelas, soDigitos, aleatorio, hashSenha, iguais, usuarioDaSessao, criaSessao, registra, bloqueado, ehMaster } from '../_lib/central_auth.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200, extra = {}) => new Response(JSON.stringify(o), { status: s, headers: { ...H, ...extra } });
const DOMINIO = /^[a-z0-9._%+-]+@triunfante\.com\.br$/i;
const senhaFraca = (s) => String(s || '').length < 6 ? 'A senha precisa ter pelo menos 6 caracteres.' : null;

export async function onRequestGet({ request, env }) {
  await garanteTabelas(env.DB);
  const acao = new URL(request.url).searchParams.get('acao');
  const u = await usuarioDaSessao(request, env);
  if (acao === 'eu') return u ? j({ ok: true, usuario: { nome: u.nome, celular: u.celular, email: u.email, perfil: u.perfil, papel: u.papel, filial: u.filial, grupo: u.grupo, troca_senha: !!u.troca_senha } }) : j({ ok: false }, 401);
  if (acao === 'lista') {
    if (!ehMaster(u)) return j({ erro: 'só Vitório e Milena' }, 403);
    const r = await env.DB.prepare(`SELECT celular, email, nome, papel, filial, grupo, perfil, status, obs, criado_em, aprovado_por, aprovado_em, ultimo_login
      FROM central_usuarios ORDER BY CASE status WHEN 'pendente' THEN 0 WHEN 'aprovado' THEN 1 WHEN 'pre' THEN 2 ELSE 3 END, perfil, filial, nome`).all();
    return j({ ok: true, usuarios: r.results || [] });
  }
  return j({ erro: 'acao invalida' }, 400);
}

export async function onRequestPost({ request, env }) {
  await garanteTabelas(env.DB);
  const acao = new URL(request.url).searchParams.get('acao');
  const b = await request.json().catch(() => ({}));
  const db = env.DB;

  if (acao === 'cadastro') {
    const cel = soDigitos(b.celular), email = String(b.email || '').trim().toLowerCase();
    if (cel.length < 12) return j({ erro: 'Celular com DDD, por favor (ex.: 41 99999-9999).' }, 400);
    if (!DOMINIO.test(email)) return j({ erro: 'Use o seu e-mail @triunfante.com.br.' }, 400);
    const f = senhaFraca(b.senha); if (f) return j({ erro: f }, 400);
    const porEmail = await db.prepare('SELECT * FROM central_usuarios WHERE lower(email) = ?').bind(email).first();
    const porCel = await db.prepare('SELECT * FROM central_usuarios WHERE celular = ?').bind(cel).first();
    if ((porCel && ['pendente', 'aprovado'].includes(porCel.status)) || (porEmail && ['pendente', 'aprovado'].includes(porEmail.status))) return j({ erro: 'Este celular ou e-mail já tem cadastro. Use Entrar (ou peça ao Vitório/Milena para redefinir a senha).' }, 409);
    const base = porEmail || porCel || {};
    const obs = [];
    if (porEmail && porEmail.celular && !String(porEmail.celular).startsWith('pre:') && porEmail.celular !== cel) obs.push('celular diferente do pré-cadastro');
    if (!porEmail) obs.push('e-mail fora da lista pré-cadastrada');
    const sal = aleatorio(16), hs = await hashSenha(b.senha, sal);
    // bootstrap: master pre-cadastrado (Vitorio/Milena) com o mesmo celular entra aprovado; os demais esperam
    const auto = base.perfil === 'master' && !obs.length;
    if (porEmail && porEmail.celular !== cel) await db.prepare('DELETE FROM central_usuarios WHERE celular = ?').bind(porEmail.celular).run();
    await db.prepare(`INSERT OR REPLACE INTO central_usuarios (celular, email, nome, papel, filial, grupo, perfil, status, senha_hash, sal, troca_senha, obs, criado_em, aprovado_por, aprovado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'), ?, ?)`).bind(cel, email, base.nome || String(b.nome || '').slice(0, 80) || email, base.papel || null, base.filial || null, base.grupo || null,
      base.perfil || 'diretoria', auto ? 'aprovado' : 'pendente', hs, sal, obs.join('; ') || null, auto ? 'pre-cadastro master' : null, auto ? new Date().toISOString() : null).run();
    await registra(env, cel, 'cadastro', request);
    return j({ ok: true, status: auto ? 'aprovado' : 'pendente', msg: auto ? 'Cadastro pronto. Pode entrar.' : 'Cadastro enviado. Assim que o Vitório ou a Milena aprovarem, você entra com o celular e a senha.' });
  }

  if (acao === 'login') {
    if (await bloqueado(env, request)) return j({ erro: 'Muitas tentativas erradas. Aguarde 10 minutos.' }, 429);
    const cel = soDigitos(b.celular);
    const u = await db.prepare('SELECT * FROM central_usuarios WHERE celular = ?').bind(cel).first();
    if (!u || !u.senha_hash || !iguais(await hashSenha(b.senha || '', u.sal), u.senha_hash)) { await registra(env, cel, 'erro_senha', request); return j({ erro: 'Celular ou senha incorretos.' }, 401); }
    if (u.status === 'pendente') return j({ erro: 'Seu cadastro ainda espera aprovação do Vitório ou da Milena.' }, 403);
    if (u.status !== 'aprovado') return j({ erro: 'Acesso bloqueado. Fale com o Vitório ou a Milena.' }, 403);
    await db.prepare("UPDATE central_usuarios SET ultimo_login = datetime('now') WHERE celular = ?").bind(cel).run();
    await registra(env, cel, 'login', request);
    return j({ ok: true, troca_senha: !!u.troca_senha, perfil: u.perfil, nome: u.nome }, 200, { 'Set-Cookie': await criaSessao(env, cel) });
  }

  if (acao === 'sair') {
    const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)cj_sessao=([0-9a-f]{64})/);
    if (m) { const { sha256 } = await import('../_lib/central_auth.js'); await db.prepare('DELETE FROM central_sessoes WHERE token_hash = ?').bind(await sha256(m[1])).run(); }
    return j({ ok: true }, 200, { 'Set-Cookie': 'cj_sessao=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict' });
  }

  const eu = await usuarioDaSessao(request, env);
  if (acao === 'trocar') {
    if (!eu) return j({ erro: 'entre de novo' }, 401);
    const f = senhaFraca(b.nova); if (f) return j({ erro: f }, 400);
    const u = await db.prepare('SELECT * FROM central_usuarios WHERE celular = ?').bind(eu.celular).first();
    if (!iguais(await hashSenha(b.atual || '', u.sal), u.senha_hash)) return j({ erro: 'Senha atual incorreta.' }, 401);
    const sal = aleatorio(16);
    await db.prepare('UPDATE central_usuarios SET senha_hash = ?, sal = ?, troca_senha = 0 WHERE celular = ?').bind(await hashSenha(b.nova, sal), sal, eu.celular).run();
    await registra(env, eu.celular, 'trocou_senha', request);
    return j({ ok: true });
  }

  if (!ehMaster(eu)) return j({ erro: 'só Vitório e Milena' }, 403);
  const alvo = soDigitos(b.celular);
  if (acao === 'aprovar' || acao === 'bloquear') {
    const st = acao === 'aprovar' ? 'aprovado' : 'bloqueado';
    await db.prepare("UPDATE central_usuarios SET status = ?, aprovado_por = ?, aprovado_em = datetime('now') WHERE celular = ?").bind(st, eu.nome, alvo).run();
    if (st === 'bloqueado') await db.prepare('DELETE FROM central_sessoes WHERE celular = ?').bind(alvo).run();
    await registra(env, alvo, acao + ' por ' + eu.nome, request);
    return j({ ok: true });
  }
  if (acao === 'redefinir') {
    const prov = aleatorio(4).slice(0, 8), sal = aleatorio(16);
    const r = await db.prepare("UPDATE central_usuarios SET senha_hash = ?, sal = ?, troca_senha = 1, status = CASE WHEN status = 'pre' THEN 'aprovado' ELSE status END WHERE celular = ?").bind(await hashSenha(prov, sal), sal, alvo).run();
    if (!r.meta || !r.meta.changes) return j({ erro: 'usuário não encontrado' }, 404);
    await db.prepare('DELETE FROM central_sessoes WHERE celular = ?').bind(alvo).run();
    await registra(env, alvo, 'redefinida por ' + eu.nome, request);
    return j({ ok: true, senha_provisoria: prov, aviso: 'Mostrada só agora. A pessoa troca no primeiro acesso.' });
  }
  return j({ erro: 'acao invalida' }, 400);
}
