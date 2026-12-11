// =========================================================================
// FICHA DO ARQUIVO: functions/api/jota-conversa.js   (GET ?busca=... | POST { celular, pergunta, anteriores })
// O QUE E: "CONVERSE COMIGO" da Central JOTA (Vitorio, 10/12/2026, numero restrito pelo WhatsApp: "a pessoa vai poder conversar com o jota quando
//   ele cair... botao enviar ao whats ou copiar e colar - URGENTE"). Quem esta na Central escolhe POR QUEM pergunta (contato do bot_contatos) e o JOTA
//   responde com o perfil dessa pessoa — o mesmo motor do WhatsApp (respostaPronta + IA, como em jota-seco). NAO envia nada pelo Evolution:
//   a tela oferece Copiar e "Abrir no WhatsApp" (wa.me) para mandar do celular, que segue funcionando durante a restricao.
// ACESSO: senha da Central (X-Equipe-Senha) ou chave admin. Grava a pergunta/resposta em bot_msgs com tipo 'web_conversa' (direcao web_in/web_out).
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import R from '../../public/regras.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
async function autoriza(request, env) {
  if (await chaveAdminOk(env, request)) return true;
  if (request.headers.get('X-Equipe-Senha')) { const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js'); return !(await exigeSenhaEquipe(request, env, H)); }
  return false;
}

export async function onRequestGet({ request, env }) {
  if (!(await autoriza(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const b = String(new URL(request.url).searchParams.get('busca') || '').trim();
  if (b.length < 2) return j({ contatos: [] });
  const dig = b.replace(/\D/g, '');
  const q = dig.length >= 3
    ? await env.DB.prepare("SELECT * FROM bot_contatos WHERE ativo = 1 AND (celular LIKE ? OR CAST(rca AS TEXT) = ?) ORDER BY nome LIMIT 15").bind('%' + dig + '%', dig).all()
    : await env.DB.prepare("SELECT * FROM bot_contatos WHERE ativo = 1 AND upper(nome) LIKE ? ORDER BY nome LIMIT 15").bind('%' + b.toUpperCase() + '%').all();
  return j({ contatos: (q.results || []).map((c) => ({ celular: c.celular, nome: c.nome, papel: c.papel, filial: c.filial, grupo: c.grupo, rca: c.rca })) });
}

export async function onRequestPost({ request, env }) {
  if (!(await autoriza(request, env))) return j({ erro: 'nao autorizado' }, 401);
  const b = await request.json().catch(() => ({}));
  const pergunta = String(b.pergunta || '').trim().slice(0, 1000);
  if (!pergunta) return j({ erro: 'pergunta vazia' }, 400);
  // A PRINCIPIO SO COM O VITORIO (10/12/2026: 'a principio ele vai simular uma conversa apenas comigo'): sem celular escolhido, responde como o
  // primeiro numero de jota_admins (o dele). A escolha de outra pessoa fica no codigo, mas a tela nao oferece.
  let cel = String(b.celular || '');
  if (!cel) cel = String(((await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'jota_admins'").first().catch(() => null)) || {}).valor || '554187525605').split(',')[0].replace(/\D/g, '');
  const c = await env.DB.prepare('SELECT * FROM bot_contatos WHERE celular = ? AND ativo = 1').bind(cel).first().catch(() => null);
  if (!c || !c.papel) return j({ erro: 'escolha a pessoa (contato ativo do JOTA)' }, 400);
  const { respostaPronta, respondeIA } = await import('../_lib/jota/entende.js');
  const { criaBase } = await import('../_lib/jota/fontes.js');
  const B = criaBase(new URL(request.url).origin, env); B.seco = true;
  const ant = (Array.isArray(b.anteriores) ? b.anteriores : []).map(String).slice(-5);
  const t0 = Date.now();
  let r = null;
  try {
    // 11/12/2026 (Vitorio: "veja meu bom dia ontem e hoje"): saudacao/fechamento = o MESMO momento do WhatsApp (bot.js), por papel
    const { ehSaudacao } = await import('../_lib/jota/persona.js');
    const { FILIAIS, sem, titulo } = await import('../_lib/jota/base.js');
    const tN = sem(pergunta);
    const ehFech = /^\W*(O\s+)?FECHAMENTO(\s+(DO\s+DIA|DE\s+HOJE|HOJE))?\W*$/.test(tN);
    if (ehSaudacao(tN) || ehFech) {
      try {
        const MO = await import('../_lib/jota/respostas/momentos.js'), { carregaEscopo } = await import('../_lib/jota/escopo.js');
        if (await MO.momentosLigados(B)) {
          const momF = ehFech ? 'fechamento' : null, F = String(c.filial || '');
          let m = null;
          if (c.papel === 'diretoria' || c.papel === 'ceo') m = await MO.respMomentoDiretoria(B, c, await carregaEscopo(B, { nome: 'Brasil', filiais: FILIAIS, grupo: null, supervisor: null, rca: null, nacional: true }), momF);
          else if (c.papel === 'gerente' && /^[A-Z]{3}$/.test(F)) m = await MO.respMomentoGerente(B, c, await carregaEscopo(B, { nome: F + (c.grupo ? ' · ' + titulo(c.grupo) : ''), filiais: [F], grupo: c.grupo || null, supervisor: null, nacional: false }), momF);
          else if (c.papel === 'supervisor' && /^[A-Z]{3}$/.test(F)) { const sup = c.supervisor || c.nome; m = await MO.respMomentoSupervisor(B, c, await carregaEscopo(B, { nome: 'Equipe ' + titulo(String(sup).split(' ').slice(0, 2).join(' ')) + ' (' + F + ')', filiais: [F], grupo: null, supervisor: sup, nacional: false }), momF); }
          else if (c.papel === 'vendedor' && c.rca && /^[A-Z]{3}$/.test(F)) m = await MO.respMomento(B, c, await carregaEscopo(B, { nome: c.nome, filiais: [F], grupo: null, supervisor: null, rca: String(c.rca), nacional: false }), momF);
          if (m && m.texto) r = m.texto;
        }
      } catch (e) { r = null; }   // falhou: segue o caminho normal
    }
    if (r == null) r = await respostaPronta(B, { ...c }, pergunta, ant.slice().reverse());
    if (r == null) r = await respondeIA(env, B, { ...c }, pergunta, []);
    if (typeof r === 'string') { const { acabamento } = await import('../_lib/jota/acabamento.js'); r = await acabamento(B, env, r); }
  } catch (e) { return j({ erro: 'o JOTA nao conseguiu responder agora: ' + String((e && e.message) || e).slice(0, 160) }, 500); }
  if (r == null || r === '') return j({ erro: 'o JOTA nao tem resposta para essa pergunta' }, 200);
  r = String(r);
  // PLACAR SECRETO (11/12/2026): mesma regra do envio pelo WhatsApp (public/regras.js ocultaPlacar)
  try { const fl = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'champions_oculta'").first(); if (fl && R.placarOcultoAtivo(fl.valor, R.hojeSP()) && /^(vendedor|supervisor)$/i.test(String(c.papel || ''))) r = R.ocultaPlacar(r); } catch (e) {}
  try {
    await env.DB.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'web_in', ?, 'web_conversa')").bind(c.celular, c.nome, pergunta).run();
    await env.DB.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'web_out', ?, 'web_conversa')").bind(c.celular, c.nome, r.slice(0, 2500)).run();
  } catch (e) { /* registro nao impede a resposta */ }
  return j({ resposta: r, ms: Date.now() - t0, para: { nome: c.nome, papel: c.papel, filial: c.filial, celular: c.celular } });
}
