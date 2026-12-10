// =========================================================================
// COBRANCA DO PLANO DE ACAO (29/11/2026, Vitorio: "ja vamos sinalizar isso... joga tambem para o supervisor via Jota... e sinaliza pra mim quem nao fizer").
// REGRA: todo dia util, o supervisor faz plano de acao no CEVEN (Vespertina/RET -> tela PA) para os 2 vendedores de MENOR CONVERSAO do dia anterior
//   (visita que virou pedido, Clube; so quem visitou 5+). As 08h30 (BRT) o Jota manda a cada supervisor: os 2 de ontem, se o plano saiu, e os planos
//   vencidos dele no CEVEN. O Vitorio recebe quem nao fez. Fonte dos planos: plano_acao_dia (leitura do gerente a noite). Nada escreve no CEVEN.
// Liga/desliga: config_flags planos_cobranca = 'on' (senao so ensaio). 1 mensagem por supervisor por dia (tabela planos_cobranca).
// =========================================================================
import { cotaEnvio, hojeSP, N, titulo } from '../jota/base.js';
import { ehFeriado, ehFimDeSemana } from '../feriados.js';
import R from '../../../public/regras.js';

const todos = async (db, sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (e) { return []; } };
const flag = async (db, k) => { try { const r = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(k).first(); return r ? r.valor : null; } catch (e) { return null; } };
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/^CLT\s*-?\s*/, '').replace(/\s+/g, ' ').trim();
const chave2 = (s) => sem(s).split(' ').filter((w) => w.length > 2 && !/^(DOS|DAS|DE|DA|DO)$/.test(w)).slice(0, 2).join(' ');
const curto = (s) => titulo(sem(s).toLowerCase()).split(' ').filter((w, i) => i === 0 || !/^(De|Da|Do|Dos|Das|E|A)$/.test(w)).slice(0, 2).join(' ');
const util = (iso) => !ehFimDeSemana(iso) && !ehFeriado(iso);
function diaUtilAnterior(hoje) { let d = new Date(hoje + 'T12:00:00Z'); do { d = new Date(d.getTime() - 864e5); } while (!util(d.toISOString().slice(0, 10))); return d.toISOString().slice(0, 10); }
const loc = (iso) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10);
const ADMIN = '554187525605';

// CANAL (regra fixa do projeto: so canais de varejo entram em cobranca de rota/eficacia; AS, G e S fora). Fonte: Gestao de Equipe.
async function canaisGestao(db) { const M = new Map(); try { const g = JSON.parse((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()).conteudo_json); for (const [f, L] of Object.entries(g.filiais || {})) for (const v of L || []) M.set(f + '|' + String(Number(v.rca) || v.rca), String(v.canal || '').toUpperCase()); } catch (e) {} return M; }
const varejo = (M, f, r) => { const c = M.get(f + '|' + String(Number(r) || r)); return c == null ? true : R.ehVarejo(c); };   // fora da Gestao: nao barra (o filtro de meta ja segura)
export async function cobrarPlanos(env, opts = {}) {
  const db = env.DB, hoje = opts.dia || hojeSP();
  if (!opts.forcar && !util(hoje)) return { silencio: 'fim de semana ou feriado' };
  const ligado = (await flag(db, 'planos_cobranca')) === 'on' && !opts.ensaio, ontem = diaUtilAnterior(hoje);
  await db.prepare('CREATE TABLE IF NOT EXISTS planos_cobranca (dia TEXT NOT NULL, celular TEXT NOT NULL, filial TEXT, supervisor TEXT, fez INTEGER, vencidos INTEGER, status TEXT, texto TEXT, em TEXT, PRIMARY KEY (dia, celular))').run().catch(() => {});
  // planos (ultimo retrato) por supervisor
  const PR = await todos(db, 'SELECT filial, json FROM plano_acao_dia WHERE data_ref = (SELECT MAX(data_ref) FROM plano_acao_dia)');
  const P = new Map(); for (const r of PR) { let j = []; try { j = JSON.parse(r.json); } catch (e) {} for (const x of (Array.isArray(j) ? j : (j.items || j.data || []))) { const k = r.filial + '|' + chave2(x.supervisor_name); if (!P.has(k)) P.set(k, []); P.get(k).push(x); } }
  // equipes de ontem (Clube): supervisor -> vendedores com conversao
  // 29/11/2026: equipes pela GESTAO DE EQUIPE (o acompanhamento do Clube gravava a TSJ com a copia da MCD); conversao de ontem do Clube por RCA
  const VC = new Map((await todos(db, 'SELECT filial, CAST(rca AS INTEGER) r, MAX(nome) nome, SUM(visitas_rota) v, SUM(ped_rota) p FROM clube_venda_dia WHERE dia = ? GROUP BY 1, 2', ontem)).map((x) => [x.filial + '|' + x.r, x]));
  let GE = {}; try { GE = JSON.parse((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()).conteudo_json).filiais || {}; } catch (e) {}
  // 01/12/2026 (Vitorio: a arvore e a do CEVEN admin): equipe = arvore_supervisores (igual a tela Filiais do admin); canal continua o da Gestao
  try {
    const AR = await todos(db, 'SELECT filial, rca, sup_nome FROM arvore_supervisores');
    if (AR.length > 100) { const canal = new Map(); for (const [fil, L] of Object.entries(GE)) for (const v of L || []) canal.set(fil.slice(0, 3) + '|' + Number(v.rca), v.canal); const G2 = {}; for (const a of AR) { if (!a.sup_nome) continue; (G2[a.filial] = G2[a.filial] || []).push({ rca: a.rca, supervisor: a.sup_nome, canal: canal.get(a.filial + '|' + Number(a.rca)) || '' }); } GE = G2; }
  } catch (e) { /* fica a Gestao */ }
  const SM = new Map(); for (const [fil, L] of Object.entries(GE)) for (const v of L || []) { const sp = String(v.supervisor || '').trim(); if (!sp) continue; const k = fil + '|' + chave2(sp); if (!SM.has(k)) SM.set(k, { filial: fil, sup: sp, vend: [] }); SM.get(k).vend.push(v); }
  // 02/12/2026 (Vitorio: "nao respeitou a arvore do CEVEN"; Rosival Jesuino na TCV vinha so da lista de planos): so supervisor da arvore do admin
  if (false) for (const k of P.keys()) if (!SM.has(k)) { const L = P.get(k); SM.set(k, { filial: k.split('|')[0], sup: L[0].supervisor_name, vend: [] }); }   // so no CEVEN: cobra os vencidos
  const S = [...SM.values()];
  // VENDEDOR PJ (Vitorio, 30/11/2026: 'foque nos CLTs'): PJ nao tem rota definida; fica fora dos 2 de menor conversao
  const PJ = new Set((await todos(db, 'SELECT filial, rca FROM vendedor_pj WHERE ativo = 1').catch(() => [])).map((x) => x.filial + '|' + Number(x.rca)));
  const C = await todos(db, "SELECT celular, nome, filial FROM bot_contatos WHERE papel = 'supervisor' AND COALESCE(situacao, CASE WHEN ativo = 1 THEN 'ativo' END) = 'ativo'");
  const contato = new Map(C.map((c) => [c.filial + '|' + chave2(c.nome), c]));
  const ja = new Set((await todos(db, 'SELECT celular FROM planos_cobranca WHERE dia = ?', hoje)).map((x) => x.celular));
  const out = { dia: hoje, ontem, ligado, supervisores: 0, enviados: 0, nao_fizeram: [], sem_contato: [], amostras: [] };
  for (const s of S) {
    if (/GERENTE|VAGO|INATIV|VENDA/.test(sem(s.sup))) continue;
    const kS = s.filial + '|' + chave2(s.sup), L = P.get(kS) || [];
    const piores = s.vend.filter((v) => R.ehVarejo(String(v.canal || '').toUpperCase()) && !PJ.has(s.filial + '|' + Number(v.rca))).map((v) => VC.get(s.filial + '|' + Number(v.rca))).filter((x) => x && Number(x.v) >= 5 && chave2(x.nome) !== chave2(s.sup)).map((x) => ({ ...x, conv: Number(x.p) / Number(x.v) })).sort((a, b) => a.conv - b.conv).slice(0, 2);
    const vencidos0 = L.filter((x) => x.status !== 'completed' && x.overdue);
    if (!piores.length && !vencidos0.length) continue;
    out.supervisores++;
    const criadosOntem = L.filter((x) => x.created_at && loc(x.created_at) >= ontem), alvo = new Set(piores.map((x) => chave2(x.nome)));
    const cobertos = piores.filter((x) => criadosOntem.some((p) => chave2(p.vendedor_name) === chave2(x.nome)));
    const vencidos = L.filter((x) => x.status !== 'completed' && x.overdue);
    const fez = cobertos.length === piores.length;   // sem vendedor com 5+ visitas ontem = nada a cobrar de plano novo, so os vencidos
    const t = [`📝 *Plano de ação — ${curto(s.sup)}* (${s.filial})`, `Regra: todo dia, plano no CEVEN (Vespertina → PA) para os 2 de menor conversão do dia anterior.`, '',
      ...(piores.length ? [`*Ontem (${ontem.slice(8)}/${ontem.slice(5, 7)}), menor conversão da sua equipe:*`] : []),
      ...piores.map((x) => `• *${x.r} - ${curto(x.nome)}*: ${Math.round(x.conv * 100)}% (${N(x.p)} pedidos em ${N(x.v)} visitas) · plano ${cobertos.includes(x) ? '✅ feito' : '❌ não encontrado'}`), ''];
    if (vencidos.length) t.push(`⏰ Você tem *${N(vencidos.length)} plano(s) vencido(s)* no CEVEN sem conclusão${vencidos[0] ? `, ex.: "${String(vencidos[0].title || '').slice(0, 50)}" (${curto(vencidos[0].vendedor_name)})` : ''}. Conclua ou atualize na tela PA.`, '');
    t.push(fez ? '✅ Obrigado! Hoje de novo na Vespertina.' : '👉 Lance hoje no CEVEN e faça a Vespertina no fim do dia. A diretoria acompanha.', '🎯 _Meta até 18/12: 50% das visitas virando pedido._');
    const texto = t.join('\n'), c = contato.get(kS);
    if (!fez || vencidos.length) out.nao_fizeram.push({ filial: s.filial, supervisor: curto(s.sup), fez, faltou: piores.filter((x) => !cobertos.includes(x)).map((x) => `${x.r} - ${curto(x.nome)}`), vencidos: vencidos.length });
    if (!c) { out.sem_contato.push(`${s.filial} ${curto(s.sup)}`); continue; }
    // 10/12/2026 (Vitorio: "foca nos vendedores... toda mensagem precisa ter um por que e um objetivo"): supervisor que FEZ o plano nao recebe nada
    // (era "obrigado" + vencidos para todos = 46 msgs/dia); vencidos sozinhos vao so no resumo do Vitorio
    if (fez) continue;
    if (!ligado) { if (out.amostras.length < (opts.max || 4)) out.amostras.push(texto); continue; }
    if (ja.has(c.celular)) continue;
    let st = 'BLOQUEADO_COTA'; const q = await cotaEnvio(env, c.celular, { manual: true });
    if (q.ok) { const cfg = env.EVO_URL && env.EVO_KEY ? R.evoCfg(env) : null; const rt = cfg ? await R.enviarTexto(cfg, c.celular, texto) : { ok: false }; st = rt && rt.ok ? 'ENVIADO' : 'ERRO';
      if (st === 'ENVIADO') { out.enviados++; await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'plano_acao')").bind(c.celular, c.nome, texto.slice(0, 2500)).run().catch(() => {}); await new Promise((r) => setTimeout(r, 3000 + Math.random() * 4000)); } }
    await db.prepare("INSERT OR IGNORE INTO planos_cobranca (dia, celular, filial, supervisor, fez, vencidos, status, texto, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))").bind(hoje, c.celular, s.filial, s.sup, fez ? 1 : 0, vencidos.length, st, texto.slice(0, 1500)).run().catch(() => {});
  }
  // para o Vitorio: quem nao fez (1 por dia)
  const resumo = [`📝 *Plano de ação — quem não fez* (ontem ${ontem.slice(8)}/${ontem.slice(5, 7)})`, `${N(out.nao_fizeram.filter((x) => !x.fez).length)} de ${N(out.supervisores)} supervisores sem plano para os 2 de menor conversão · ${N(out.nao_fizeram.reduce((a, x) => a + x.vencidos, 0))} planos vencidos no CEVEN`, ''];
  const porF = new Map(); for (const x of out.nao_fizeram) { if (!porF.has(x.filial)) porF.set(x.filial, []); porF.get(x.filial).push(x); }
  for (const [f, L] of [...porF].sort()) { resumo.push(`*${f}*`); for (const x of L) resumo.push(`• ${x.supervisor}: ${x.fez ? 'plano ✅' : '❌ sem plano (' + x.faltou.join(', ') + ')'}${x.vencidos ? ` · ⏰ ${x.vencidos} vencidos` : ''}`); }
  if (out.sem_contato.length) resumo.push('', `_Sem WhatsApp no Jota (não receberam): ${out.sem_contato.join(', ')}_`);
  out.resumo_admin = resumo.join('\n');
  if (ligado && !(await todos(db, "SELECT 1 FROM planos_cobranca WHERE dia = ? AND celular = 'ADMIN'", hoje)).length) {
    const adm = String((await flag(db, 'jota_admins')) || ADMIN).split(',')[0].replace(/\D/g, '') || ADMIN, cfg = env.EVO_URL && env.EVO_KEY ? R.evoCfg(env) : null;
    const rt = cfg ? await R.enviarTexto(cfg, adm, out.resumo_admin.slice(0, 3800)) : { ok: false };
    await db.prepare("INSERT OR IGNORE INTO planos_cobranca (dia, celular, status, texto, em) VALUES (?, 'ADMIN', ?, ?, datetime('now'))").bind(hoje, rt && rt.ok ? 'ENVIADO' : 'ERRO', out.resumo_admin.slice(0, 1500)).run().catch(() => {});
  }
  return out;
}
