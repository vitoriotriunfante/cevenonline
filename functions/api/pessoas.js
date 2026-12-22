// =========================================================================
// FICHA DO ARQUIVO: functions/api/pessoas.js  (Central JOTA, Fase 1 do plano, 11/12/2026)
// O QUE É: a aba PESSOAS = uma ficha por pessoa, juntando os 3 cadastros SEM mover nem apagar dado:
//   - Gestão de Equipe (config_equipe_soberana, a FONTE: filial, RCA, canal, supervisor, gerente, vínculo, mostra, motivo)
//   - Contatos do JOTA (bot_contatos: celular que fala com o JOTA, papel, ativo/situação)
//   - Acessos da Central (central_usuarios: e-mail, perfil, status, último acesso)
// Liga vendedor por filial+RCA; supervisor/gerente/diretoria por nome (e celular quando há).
// GET  = lista (exige Diretoria: sessão master/diretoria ou senha da Diretoria).
// POST = altera UM campo de UMA pessoa e grava no cadastro dono daquele campo (com trilha em pessoas_log):
//   mostra / vinculo / motivo / grupo -> Gestão de Equipe ; celular / ativo -> Contatos do JOTA.
// =========================================================================
import { exigeSenhaEquipe } from '../_lib/senha_equipe.js';
import { usuarioDaSessao } from '../_lib/central_auth.js';
import { ASSUNTOS, estadoPermissoes } from '../_lib/jota/permissoes.js';

const CORS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });
const nrm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const dig = (s) => String(s || '').replace(/\D/g, '');
const fim8 = (s) => dig(s).slice(-8);

async function equipe(env) {
  const r = await env.DB.prepare('SELECT conteudo_json, atualizado_em, atualizado_por FROM config_equipe_soberana WHERE id = 1').first();
  return r ? { c: JSON.parse(r.conteudo_json), em: r.atualizado_em, por: r.atualizado_por } : null;
}
const lista = (v) => (Array.isArray(v) ? v : Object.values(v || {}).flat());

export async function onRequestGet(ctx) {
  // D1 sobrecarregado as vezes derruba uma consulta: tenta de novo 1x e, se falhar, responde o erro em JSON (a tela avisa e tenta de novo)
  try { return await lerPessoas(ctx); } catch (e1) {
    try { await new Promise((r) => setTimeout(r, 800)); return await lerPessoas(ctx); } catch (e) { return j({ ok: false, erro: 'banco ocupado agora (' + String(e.message || e).slice(0, 120) + '). Tentando de novo…', tentar: true }, 503); } }
}
async function lerPessoas({ request, env }) {
  const negado = await exigeSenhaEquipe(request, env, CORS); if (negado) return negado;
  await aplicaAgendados(env);
  const hq = new URL(request.url).searchParams.get('historico'); if (hq !== null) return j({ ok: true, ...(await historico(env, hq)) });
  const E = await equipe(env); if (!E) return j({ ok: false, erro: 'Gestão de Equipe sem dado' }, 503);
  const { results: bc } = await env.DB.prepare("SELECT celular, nome, papel, filial, grupo, supervisor, ativo, situacao, rca, salvou_jota, escopo_json FROM bot_contatos WHERE papel <> 'grupo'").all();
  let cu = []; try { cu = (await env.DB.prepare('SELECT celular, email, nome, papel, filial, perfil, status, ultimo_login FROM central_usuarios').all()).results || []; } catch (e) {}
  const usadosBC = new Set(), usadosCU = new Set();
  const cuPorCel = new Map(cu.map((u) => [fim8(u.celular), u])), cuPorNome = new Map(cu.map((u) => [nrm(u.nome), u]));
  const bcVend = new Map(), bcNome = new Map();
  for (const b of bc) { if (b.papel === 'vendedor' && b.rca) bcVend.set(b.filial + '|' + String(b.rca), b); const k = nrm(b.nome); if (!bcNome.has(k) || b.ativo) bcNome.set(k, b); }
  const P = [];
  const acesso = (cel, nome) => { const u = (cel && cuPorCel.get(fim8(cel))) || cuPorNome.get(nrm(nome)); if (u) usadosCU.add(u.celular); return u || null; };
  // 1) vendedores = Gestão de Equipe
  const sups = new Map();
  for (const fil of Object.keys(E.c.filiais || {})) for (const v of lista(E.c.filiais[fil])) {
    const b = bcVend.get(fil + '|' + String(v.rca)) || null; if (b) usadosBC.add(b.celular);
    const u = acesso(b && b.celular, v.nome);
    P.push({ id: 'v|' + fil + '|' + v.rca, papel: 'vendedor', nome: v.nome, rca: String(v.rca), filial: fil, grupo: v.grupo || '', canal: v.canal_gestao || v.canal || '',
      supervisor: v.supervisor_gestao || v.supervisor || '', sup_cod: v.sup_cod || '', gerente: v.gerente || '', vinculo: v.vinculo || '', mostra: v.mostra !== false, motivo: v.motivo || '',
      na_arvore: !!v.na_arvore, ativo_gerot: v.ativo_gerot !== false, carteira: v.carteira || null,
      celular: b ? b.celular : '', jota_ativo: b ? !!b.ativo : null, situacao: b ? b.situacao || '' : '', salvou_jota: b ? b.salvou_jota || '' : '',
      email: u ? u.email || '' : '', acesso: u ? u.status : '', perfil: u ? u.perfil || '' : '', ultimo_login: u ? u.ultimo_login || '' : '' });
    const sk = fil + '|' + nrm(v.supervisor_gestao || v.supervisor); if (v.supervisor) { const s = sups.get(sk) || { nome: v.supervisor_gestao || v.supervisor, filial: fil, cod: v.sup_cod || '', gerente: v.gerente || '', n: 0, sim: 0 }; s.n++; if (v.mostra !== false) s.sim++; sups.set(sk, s); }
  }
  // 2) supervisores = árvore da Gestão (quem tem vendedor) + contatos
  for (const s of sups.values()) {
    if (!s.sim && ![...bc].some((x) => x.papel === 'supervisor' && nrm(x.nome) === nrm(s.nome))) continue; // so vendedor oculto e sem contato: nao e supervisor de hoje
    const b = [...bc].find((x) => x.papel === 'supervisor' && nrm(x.nome) === nrm(s.nome) && !usadosBC.has(x.celular)) || null; if (b) usadosBC.add(b.celular);
    const u = acesso(b && b.celular, s.nome);
    P.push({ id: 's|' + s.filial + '|' + nrm(s.nome), papel: 'supervisor', nome: s.nome, rca: s.cod, filial: s.filial, gerente: s.gerente, equipe: s.n, equipe_sim: s.sim,
      celular: b ? b.celular : '', jota_ativo: b ? !!b.ativo : null, situacao: b ? b.situacao || '' : '',
      email: u ? u.email || '' : '', acesso: u ? u.status : '', perfil: u ? u.perfil || '' : '', ultimo_login: u ? u.ultimo_login || '' : '' });
  }
  // 3) demais contatos do JOTA (gerente, diretoria, supervisor sem equipe, vendedor fora da Gestão, indústria): nada some
  for (const b of bc) { if (usadosBC.has(b.celular)) continue;
    const u = acesso(b.celular, b.nome);
    P.push({ id: 'c|' + b.celular, papel: b.papel || '', nome: u && String(u.nome || '').length > String(b.nome || '').length ? u.nome : b.nome, rca: b.rca || '', filial: b.filial || '', grupo: b.grupo || '', supervisor: b.supervisor || '',
      fora_da_gestao: b.papel === 'vendedor' || b.papel === 'supervisor',
      celular: b.celular, jota_ativo: !!b.ativo, situacao: b.situacao || '', email: u ? u.email || '' : '', acesso: u ? u.status : '', perfil: u ? u.perfil || '' : '', ultimo_login: u ? u.ultimo_login || '' : '' }); }
  // 4) acesso à Central sem contato do JOTA
  for (const u of cu) if (!usadosCU.has(u.celular)) P.push({ id: 'u|' + u.celular, papel: u.papel || '', nome: u.nome, filial: u.filial || '', celular: u.celular, email: u.email || '', acesso: u.status, perfil: u.perfil || '', ultimo_login: u.ultimo_login || '', sem_contato_jota: true });
  // 5) o que a aba Contatos mostra (Vitorio, 11/12/2026: "juntar as coisas... não é omitir informação"): linha corporativa, PJ + aceite, uso do JOTA, piloto.
  //    Vinculo: PJ = lista vendedor_pj (ativo=1, a lista da liberacao de acesso); todo o restante é CLT.
  const q = async (s) => ((await env.DB.prepare(s).all().catch(() => ({ results: [] }))).results || []);
  const [lc, pjs, uso, pil] = await Promise.all([q('SELECT fim8, status FROM linha_corporativa'), q('SELECT filial, rca, aceite_em FROM vendedor_pj WHERE ativo = 1'),
    q("SELECT celular, COUNT(*) n, MAX(quando) ult FROM bot_msgs WHERE direcao = 'in' GROUP BY celular"), q('SELECT celular FROM jota_piloto')]);
  const LC = new Map(lc.map((x) => [String(x.fim8), x.status])), PJA = new Map(pjs.map((x) => [x.filial + '|' + Number(x.rca), x.aceite_em || null]));
  // ATIVO NO MES = mesma regra do universo (analise_vendedor_mes.ativo=1; mes sem linha ainda -> mes anterior)
  const mesA = hojeSP().slice(0, 7); let atv = await q(`SELECT filial, rca FROM analise_vendedor_mes WHERE mes = '${mesA}' AND ativo = 1`);
  if (!atv.length) { const d = new Date(mesA + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); atv = await q(`SELECT filial, rca FROM analise_vendedor_mes WHERE mes = '${d.toISOString().slice(0, 7)}' AND ativo = 1`); }
  const ATV = new Set(atv.map((a) => a.filial + '|' + String(a.rca)));
  for (const p of P) if (p.id.startsWith('v|')) p.ativo_mes = ATV.has(p.filial + '|' + String(p.rca));
  const U = new Map(uso.map((r) => [r.celular, r])), PIL = new Set(pil.map((x) => x.celular)), BC = new Map(bc.map((b) => [b.celular, b]));
  for (const p of P) {
    const cel = dig(p.celular), b = BC.get(cel) || {};
    p.linha = cel ? (LC.get(fim8(cel)) || null) : null;
    p.perguntas = (U.get(cel) || {}).n || 0; p.ultima_pergunta = (U.get(cel) || {}).ult || null; p.piloto = PIL.has(cel);
    if (p.salvou_jota === undefined) p.salvou_jota = b.salvou_jota || '';
    if (b.celular) p.permissoes = estadoPermissoes(b);   // 22/12/2026: assuntos liberados no JOTA, na mesma ficha
    if (p.papel === 'vendedor' && p.rca) { const k = p.filial + '|' + Number(p.rca); p.pj = PJA.has(k); p.pj_aceite = p.pj ? PJA.get(k) : null;
      if (p.id.startsWith('v|')) { p.vinculo_gestao = p.vinculo || ''; p.vinculo = p.pj ? 'PJ' : 'CLT'; } }
  }
  // 22/12/2026 (Vitorio: 'Roberto vira gerente em janeiro, Giani vira supervisor de AS'): mudancas agendadas aparecem no topo da tela
  const NOME = new Map(P.map((x) => [x.id, (x.rca ? x.rca + ' - ' : '') + x.nome]));
  const agenda = (await q('SELECT id, desde, corpo_json, motivo, quem FROM pessoas_agenda WHERE aplicado_em IS NULL ORDER BY desde, id')).map((a) => { let c = {}; try { c = JSON.parse(a.corpo_json); } catch (e) {} return { desde: a.desde, id: c.id, nome: NOME.get(c.id) || (c.pessoa || {}).nome || c.id, campo: c.campo, valor: c.valor, motivo: a.motivo, quem: a.quem }; });
  return j({ ok: true, gerado_em: new Date().toISOString(), equipe_em: E.em, equipe_por: E.por, total: P.length, pessoas: P, assuntos: ASSUNTOS.map((a) => ({ id: a.id, nome: a.nome, padrao: a.padrao })), agenda });
}

const CAMPOS_EQUIPE = { mostra: (x) => x === true || x === 'true' || x === 'SIM', vinculo: (x) => (['CLT', 'PJ', ''].includes(String(x).toUpperCase()) ? String(x).toUpperCase() : null), motivo: (x) => String(x || '').slice(0, 200), grupo: (x) => String(x || '').toUpperCase().slice(0, 30) };

export async function onRequestPost({ request, env }) {
  const negado = await exigeSenhaEquipe(request, env, CORS); if (negado) return negado;
  let quem = 'Diretoria'; try { const u = await usuarioDaSessao(request, env); if (u) quem = u.nome; } catch (e) {}
  const b = await request.json().catch(() => ({}));
  // CADASTRO VIVO (Vitorio, 11/12/2026: "controle unico e centralizado, mas entendendo que temos ajustes sempre"): mudanca com data futura fica AGENDADA
  // e vale sozinha no dia (aplicada na primeira leitura de Pessoas daquele dia); todas ficam no historico com motivo.
  if (b.desde && /^\d{4}-\d{2}-\d{2}$/.test(b.desde) && b.desde > hojeSP()) {
    await garanteVig(env);
    await env.DB.prepare("INSERT INTO pessoas_agenda (desde, corpo_json, quem, motivo, criado_em) VALUES (?, ?, ?, ?, datetime('now'))").bind(b.desde, JSON.stringify(b), quem, String(b.motivo || '').slice(0, 300)).run();
    return j({ ok: true, agendado: b.desde });
  }
  return aplica(env, quem, b);
}
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
async function garanteVig(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS pessoas_log (em TEXT, quem TEXT, pessoa TEXT, campo TEXT, antes TEXT, depois TEXT)').run();
  try { await env.DB.prepare('ALTER TABLE pessoas_log ADD COLUMN motivo TEXT').run(); } catch (e) {}
  try { await env.DB.prepare('ALTER TABLE pessoas_log ADD COLUMN vale_desde TEXT').run(); } catch (e) {}
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS pessoas_agenda (id INTEGER PRIMARY KEY AUTOINCREMENT, desde TEXT, corpo_json TEXT, quem TEXT, motivo TEXT, criado_em TEXT, aplicado_em TEXT, resultado TEXT)').run();
}
export async function aplicaAgendados(env) {
  try { await garanteVig(env);
    const { results } = await env.DB.prepare('SELECT id, corpo_json, quem FROM pessoas_agenda WHERE aplicado_em IS NULL AND desde <= ? ORDER BY id').bind(hojeSP()).all();
    for (const x of results || []) { const r = await aplica(env, x.quem + ' (agendado)', JSON.parse(x.corpo_json)); const d = await r.json().catch(() => ({}));
      await env.DB.prepare("UPDATE pessoas_agenda SET aplicado_em = datetime('now'), resultado = ? WHERE id = ?").bind(d.ok ? 'ok' : String(d.erro || 'erro'), x.id).run(); }
  } catch (e) {}
}
async function aplica(env, quem, b) {
  const { id, campo } = b; let valor = b.valor;
  await garanteVig(env);
  const log = (antes, depois) => env.DB.prepare("INSERT INTO pessoas_log (em, quem, pessoa, campo, antes, depois, motivo, vale_desde) VALUES (datetime('now'), ?, ?, ?, ?, ?, ?, ?)").bind(quem, id, campo, String(antes ?? ''), String(depois ?? ''), String(b.motivo || ''), b.desde || hojeSP()).run();
  if (CAMPOS_EQUIPE[campo]) {
    const m = /^v\|([A-Z]{3})\|(.+)$/.exec(String(id || '')); if (!m) return j({ ok: false, erro: 'esse campo é só de vendedor da Gestão de Equipe' }, 400);
    valor = CAMPOS_EQUIPE[campo](valor); if (valor === null) return j({ ok: false, erro: 'valor inválido' }, 400);
    const E = await equipe(env); const arr = lista(E.c.filiais[m[1]]); const v = arr.find((x) => String(x.rca) === m[2]);
    if (!v) return j({ ok: false, erro: 'vendedor não encontrado na Gestão de Equipe' }, 404);
    const antes = v[campo]; v[campo] = valor; if (campo === 'vinculo') v.vinculo_fonte = 'pessoas'; v.decidido_em = new Date().toISOString(); v.decidido_por = quem;
    let sim = 0, nao = 0; for (const f in E.c.filiais) for (const x of lista(E.c.filiais[f])) (x.mostra !== false ? sim++ : nao++); E.c.total_sim = sim; E.c.total_nao = nao;
    await env.DB.prepare("UPDATE config_equipe_soberana SET conteudo_json = ?, atualizado_por = ?, atualizado_em = datetime('now') WHERE id = 1").bind(JSON.stringify(E.c), quem + ' (Pessoas)').run();
    // 18/12/2026 (Vitorio: 'coloque para eu poder ajustar se o cara e PJ ou CLT'): a lista que vale para envio e acesso e vendedor_pj
    if (campo === 'vinculo' && valor) {
      if (valor === 'PJ') await env.DB.prepare("INSERT INTO vendedor_pj (filial, rca, nome, supervisor, fonte, ativo, desde) VALUES (?, ?, ?, ?, ?, 1, date('now')) ON CONFLICT(filial, rca) DO UPDATE SET ativo = 1, fonte = excluded.fonte").bind(m[1], Number(m[2]), v.nome || '', v.supervisor || '', 'pessoas: ' + quem).run();
      else await env.DB.prepare('UPDATE vendedor_pj SET ativo = 0, fonte = ? WHERE filial = ? AND rca = ?').bind('pessoas CLT: ' + quem, m[1], Number(m[2])).run();
    }
    await log(antes, valor); return j({ ok: true });
  }
  if (campo === 'celular' || campo === 'jota_ativo') {
    const pessoa = b.pessoa || {};
    if (campo === 'jota_ativo') { const cel = dig(pessoa.celular); if (!cel) return j({ ok: false, erro: 'sem celular cadastrado' }, 400);
      await env.DB.prepare("UPDATE bot_contatos SET ativo = ?, situacao = ?, atualizado_em = datetime('now') WHERE celular = ?").bind(valor ? 1 : 0, valor ? 'ativo' : 'inativo', cel).run(); await log(!valor, !!valor); return j({ ok: true }); }
    let novo = dig(valor); if (novo.length === 11 || novo.length === 10) novo = '55' + novo; if (novo.length === 13 && novo[4] === '9') novo = novo.slice(0, 4) + novo.slice(5);
    if (novo.length !== 12) return j({ ok: false, erro: 'celular inválido: use DDD + número' }, 400);
    const outro = await env.DB.prepare('SELECT nome FROM bot_contatos WHERE substr(celular, -8) = ? AND celular <> ?').bind(novo.slice(-8), dig(pessoa.celular)).first();
    if (outro) return j({ ok: false, erro: 'esse celular já é de ' + outro.nome }, 409);
    const tem = pessoa.celular ? await env.DB.prepare('SELECT 1 FROM bot_contatos WHERE celular = ?').bind(dig(pessoa.celular)).first() : null;
    if (tem) await env.DB.prepare("UPDATE bot_contatos SET celular = ?, atualizado_em = datetime('now') WHERE celular = ?").bind(novo, dig(pessoa.celular)).run();
    else await env.DB.prepare("INSERT INTO bot_contatos (celular, nome, papel, filial, grupo, supervisor, rca, ativo, situacao, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'ativo', datetime('now'))").bind(novo, pessoa.nome || '', pessoa.papel || 'vendedor', pessoa.filial || '', pessoa.grupo || null, pessoa.supervisor || null, pessoa.rca || null).run();
    await log(pessoa.celular, novo); return j({ ok: true, celular: novo });
  }
  if (['papel', 'filial_contato', 'grupo_contato'].includes(campo)) {
    const pessoa = b.pessoa || {}, cel = dig(pessoa.celular); if (!cel) return j({ ok: false, erro: 'pessoa sem celular: grave o celular antes' }, 400);
    const col = campo === 'papel' ? 'papel' : campo === 'filial_contato' ? 'filial' : 'grupo';
    valor = col === 'papel' ? String(valor || '').toLowerCase() : String(valor || '').toUpperCase();
    if (col === 'papel' && !['vendedor', 'supervisor', 'gerente', 'diretoria', 'ceo', 'industria'].includes(valor)) return j({ ok: false, erro: 'papel inválido' }, 400);
    const ant = await env.DB.prepare(`SELECT ${col} v FROM bot_contatos WHERE celular = ?`).bind(cel).first();
    // 22/12/2026: quem so tinha acesso a Central (ex.: gerente pre-cadastrado) ganha o contato do JOTA quando recebe o cargo
    if (!ant) { if (col !== 'papel') return j({ ok: false, erro: 'sem contato no JOTA: defina o cargo primeiro' }, 400);
      await env.DB.prepare("INSERT INTO bot_contatos (celular, nome, papel, filial, grupo, supervisor, rca, ativo, situacao, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'ativo', datetime('now'))").bind(cel, String(pessoa.nome || '').toUpperCase(), valor, String(pessoa.filial || '').toUpperCase(), pessoa.grupo || null, pessoa.supervisor || null, pessoa.rca || null).run(); }
    else await env.DB.prepare(`UPDATE bot_contatos SET ${col} = ?, atualizado_em = datetime('now') WHERE celular = ?`).bind(valor, cel).run();
    try { await env.DB.prepare(`UPDATE central_usuarios SET ${col} = ? WHERE substr(celular, -8) = ?`).bind(valor, cel.slice(-8)).run(); } catch (e) {}
    // cargo novo de gestao = perfil novo na Central (o master nunca muda por aqui); quem deixa a gestao continua com o acesso que tem ate alguem bloquear
    if (col === 'papel' && ['gerente', 'diretoria', 'ceo'].includes(valor)) try { await env.DB.prepare("UPDATE central_usuarios SET perfil = ? WHERE substr(celular, -8) = ? AND perfil <> 'master'").bind(valor === 'gerente' ? 'gerente' : 'diretoria', cel.slice(-8)).run(); } catch (e) {}
    await log(ant && ant.v, valor); return j({ ok: true });
  }
  return j({ ok: false, erro: 'campo não editável aqui' }, 400);
}

// historico e agenda de uma pessoa (ou de todas): GET /api/pessoas?historico=<id>
export async function historico(env, id) {
  await garanteVig(env);
  const h = (await env.DB.prepare('SELECT em, quem, campo, antes, depois, motivo, vale_desde FROM pessoas_log WHERE (? = \'\' OR pessoa = ?) ORDER BY em DESC LIMIT 200').bind(id, id).all()).results || [];
  const ag = (await env.DB.prepare('SELECT id, desde, corpo_json, quem, motivo, criado_em, aplicado_em, resultado FROM pessoas_agenda ORDER BY desde DESC LIMIT 200').all()).results || [];
  return { historico: h, agenda: ag.filter((x) => !id || JSON.parse(x.corpo_json).id === id) };
}
