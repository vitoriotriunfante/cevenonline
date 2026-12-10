// =========================================================================
// COMEÇOU O JOGO (29/11/2026, Vitorio: "focar em alguns vendedores que ja salvaram o contato do Jota e ir dando insights dos proximos clientes...
//   a partir do primeiro check-in: comecou o jogo... lembre-se dos clientes X, Y, Z... o Z ta a tantos dias sem comprar, o X justificou as duas
//   ultimas visitas e o Y nao compra o produto que ele mais vende... a medida que ele vai evoluindo a gente vai ajustando").
// QUEM: vendedor de varejo que USA o Jota (3+ perguntas em 30 dias = ja salvou e conversa) e esta na lista do piloto (config_flags jogo_piloto:
//   'ativos' = todos os que usam, ou lista "FIL|RCA,FIL|RCA"). Liga/desliga: config_flags jogo_vendedor = 'on' (senao so ensaio, nada sai).
// QUANDO: 1a vez que o Clube mostra check-in do vendedor no dia (Clube le de 30 em 30 min). 1 mensagem por vendedor por dia.
// O QUE: 3 clientes da ROTA DE HOJE (rota_planejada, admin do CEVEN): o que esta ha mais dias sem comprar, o que ele justificou nas 2 ultimas
//   visitas sem pedido (clube_justificativa) e um terceiro com +MIX para abrir (o +MIX diz o que oferecer). Nada estimado.
// =========================================================================
import { cotaEnvio, hojeSP, N, titulo } from '../jota/base.js';
import R from '../../../public/regras.js';

const todos = async (db, sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (e) { return []; } };
const flag = async (db, k) => { try { const r = await db.prepare('SELECT valor FROM config_flags WHERE chave = ?').bind(k).first(); return r ? r.valor : null; } catch (e) { return null; } };
const curto = (s) => titulo(String(s || '').toLowerCase()).split(' ').filter((w, i) => w && (i === 0 || !/^(De|Da|Do|Dos|Das|E|A)$/.test(w))).slice(0, 2).join(' ');
const nomeCli = (x) => titulo(String(x.nome || x.fantasia || x.razao || '').toLowerCase()).slice(0, 34);
const sem0 = (x) => String(x || '').toUpperCase().trim();
const dias = (iso, hoje) => iso ? Math.round((Date.parse(hoje + 'T12:00:00Z') - Date.parse(String(iso).slice(0, 10) + 'T12:00:00Z')) / 864e5) : null;

// =========================================================================
// 10/12/2026 (Vitorio, sobre a msg da Tamara: "o Boa Vista e o mais critico? ... pedido a digitar: foi digitado depois? ... o Mercado Popular
//   por que aparece ai? ela vendeu? ... 3 a 5 focos no dia no maximo... precisam ser monitorados... e isso vale para tudo que enviarmos").
// FOCOS (3 a 5), cada um com POR QUE e OBJETIVO, em ordem de gravidade:
//   📝 PEDIDO A DIGITAR que NAO virou pedido em ate 5 dias (cliente_pedido_hist / clube_pedido / ceven_api_pedidos). Se virou, nao e justificativa.
//   ⏳ ATRASO: dias sem comprar acima do ciclo dele (historico 180 d), pesado pelo ticket -> o mais critico e o que mais R$ esta deixando de comprar.
//   🔁 JUSTIFICATIVAS seguidas (2+) que nao sejam pedido a digitar convertido.
//   🧺 +MIX no cliente de maior ticket com lista: o objetivo e vender os itens sugeridos.
// Cada foco vai para jogo_focos; avaliaFocos (19h15 + manha seguinte) marca visitou / pedido / R$ / vendeu sugeridos.
// =========================================================================
const FOCOS_MAX = 5;
export async function montaJogo(db, v, hoje, mix = null, comFocos = false) {
  const rota = await todos(db, 'SELECT cliente, nome, cnpj, ult_compra FROM rota_planejada WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) = ?', hoje, v.filial, Number(v.rca));
  if (!rota.length) return null;
  const jaVisitou = new Set((await todos(db, 'SELECT DISTINCT cliente FROM clube_checkin WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) = ?', hoje, v.filial, Number(v.rca))).map((x) => String(x.cliente)));
  const R0 = rota.filter((c) => !jaVisitou.has(String(c.cliente)));
  if (!R0.length) return null;
  const novo = await montaFocos(db, v, hoje, mix, rota, R0);
  if (novo) return comFocos ? novo : novo.texto;
  return null;
}

async function montaFocos(db, v, hoje, mix, rota, R0) {
  const ids = R0.map((c) => `'${String(c.cliente).replace(/\D/g, '')}'`).join(',');
  // historico 180 d por cliente: pedidos, ticket, ciclo
  // indice de cliente_pedido_hist e (filial, cnpj, dia): busca por CNPJ e devolve pelo codigo
  const CN = new Map(R0.filter((c) => String(c.cnpj || '').replace(/\D/g, '')).map((c) => [String(c.cnpj).replace(/\D/g, ''), String(c.cliente)]));
  const cns = [...CN.keys()].map((x) => `'${x}'`).join(',') || "''";
  const HX = await todos(db, `SELECT cnpj, COUNT(DISTINCT dia) n, AVG(valor) tk, MIN(dia) a, MAX(dia) b, group_concat(DISTINCT dia) ds FROM cliente_pedido_hist WHERE filial = ? AND cnpj IN (${cns}) AND dia >= date(?, '-180 days') GROUP BY 1`, v.filial, hoje);
  const H = new Map(HX.map((x) => [CN.get(String(x.cnpj).replace(/\D/g, '')), x]));
  // pedidos posteriores (para saber se o "pedido a digitar" virou pedido): historico + Clube ao vivo + Partner
  const P = await todos(db, `SELECT cliente c, dia FROM clube_pedido WHERE filial = ? AND cliente IN (${ids}) AND dia >= date(?, '-50 days') AND COALESCE(excluido, 0) = 0
    UNION SELECT codigo_cliente, dia FROM ceven_api_pedidos WHERE dia >= date(?, '-50 days') AND filial = ? AND codigo_cliente IN (${ids})`, v.filial, hoje, hoje, v.filial);
  const PED = new Map(); for (const p of P) { const k = String(p.c); if (!PED.has(k)) PED.set(k, []); PED.get(k).push(String(p.dia).slice(0, 10)); }
  for (const h of HX) { const k = CN.get(String(h.cnpj).replace(/\D/g, '')); if (!k) continue; if (!PED.has(k)) PED.set(k, []); for (const d of String(h.ds || '').split(',')) if (d >= new Date(Date.parse(hoje + 'T12:00:00Z') - 50 * 864e5).toISOString().slice(0, 10)) PED.get(k).push(d.slice(0, 10)); }
  const virou = (cli, dia) => (PED.get(String(cli)) || []).some((d) => d >= dia && d <= new Date(Date.parse(dia + 'T12:00:00Z') + 5 * 864e5).toISOString().slice(0, 10));
  const J = await todos(db, `SELECT cliente, dia, motivo FROM clube_justificativa WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND dia >= date(?, '-45 days') AND dia < ? AND cliente IN (${ids}) ORDER BY dia DESC`, v.filial, Number(v.rca), hoje, hoje);
  const JJ = new Map(); for (const j of J) { const k = String(j.cliente); if (!JJ.has(k)) JJ.set(k, []); JJ.get(k).push(j); }
  const ehPAD = (m) => /PEDIDO\s*A\s*DIGITAR/i.test(String(m || ''));
  const reais = (k) => (JJ.get(k) || []).filter((j) => !(ehPAD(j.motivo) && virou(k, j.dia)));   // pedido a digitar que virou pedido nao conta
  const seguidas = (k) => { let n = 0; for (const j of reais(k)) { if ((PED.get(k) || []).some((d) => d > j.dia)) break; n++; } return n; };
  const R$ = (x) => 'R$ ' + N(Math.round(Number(x) || 0));
  const usados = new Set(), F = [];
  const add = (c, tipo, linha, objetivo, produtos = null) => { usados.add(String(c.cliente)); F.push({ cliente: String(c.cliente), nome: nomeCli(c), cnpj: String(c.cnpj || '').replace(/\D/g, ''), tipo, linha, objetivo, produtos }); };
  // 1) PEDIDO A DIGITAR sem pedido depois
  for (const c of R0) { const k = String(c.cliente), u = (JJ.get(k) || [])[0]; if (F.length >= 2) break;
    if (u && ehPAD(u.motivo) && !virou(k, u.dia) && dias(u.dia, hoje) >= 2) add(c, 'pedido_a_digitar', `📝 *${nomeCli(c)}* (#${k}): em ${u.dia.slice(8)}/${u.dia.slice(5, 7)} você justificou *"pedido a digitar"* e o pedido *não entrou* até hoje. Feche esse pedido hoje.`, 'pedido hoje'); }
  // 2) ATRASO x ticket (o que mais R$ esta deixando de comprar)
  const atr = R0.filter((c) => !usados.has(String(c.cliente))).map((c) => { const h = H.get(String(c.cliente)); const d = c.ult_compra ? dias(c.ult_compra, hoje) : null;
    const ciclo = h && Number(h.n) >= 2 ? Math.max(7, Math.round(dias(h.a, h.b) / (Number(h.n) - 1))) : null; return { c, d, ciclo, tk: h ? Number(h.tk) : 0, atraso: d != null && ciclo ? d - ciclo : null }; })
    .filter((x) => x.d != null && x.d <= 730 && x.atraso != null && x.atraso > 0).sort((a, b) => (b.atraso / b.ciclo) * b.tk - (a.atraso / a.ciclo) * a.tk);
  for (const x of atr.slice(0, 2)) add(x.c, 'atraso', `⏳ *${nomeCli(x.c)}* (#${x.c.cliente}): compra a cada *~${N(x.ciclo)} dias* e está há *${N(x.d)}* (ticket ${R$(x.tk)}). É o que mais está deixando de comprar na sua rota de hoje. Chegue com oferta.`, 'pedido hoje');
  // 3) JUSTIFICATIVAS seguidas reais
  const js = R0.filter((c) => !usados.has(String(c.cliente)) && seguidas(String(c.cliente)) >= 2).sort((a, b) => seguidas(String(b.cliente)) - seguidas(String(a.cliente)))[0];
  if (js) { const k = String(js.cliente), L2 = reais(k).slice(0, seguidas(k)); add(js, 'justificativas', `🔁 *${nomeCli(js)}* (#${k}): *${N(L2.length)} visitas seguidas sem pedido* (${[...new Set(L2.map((j) => String(j.motivo || '').toLowerCase()))].join(', ')}). Hoje é dia de virar pedido.`, 'pedido hoje'); }
  // 4) +MIX no cliente de maior ticket com lista
  const recDe = (c) => { const m = mix && mix[String(c.cnpj || '').replace(/\D/g, '')]; return m && Array.isArray(m.rec) && m.rec.length ? m : null; };
  const ym = R0.filter((c) => !usados.has(String(c.cliente)) && recDe(c)).sort((a, b) => ((H.get(String(b.cliente)) || {}).tk || 0) - ((H.get(String(a.cliente)) || {}).tk || 0))[0];
  if (ym && F.length < FOCOS_MAX) { const m = recDe(ym), vis = new Set(), r = m.rec.filter((p) => { const k = sem0(p[1]); if (vis.has(k)) return false; vis.add(k); return true; }).slice(0, 3), tipo = String(m.a || 'clientes').toLowerCase();
    add(ym, 'mix', `🧺 *${nomeCli(ym)}* (#${ym.cliente}): é o maior ticket da sua rota com sugestão do +MIX. Leve ${r.map((p) => `*${titulo(String(p[1]).toLowerCase())}* (cód. ${p[0]}${Number(p[3]) ? `, ${Math.round(Number(p[3]))}% dos ${tipo} parecidos compram` : ''})`).join(', ')}. Ele não compra.`, 'vender 1+ item sugerido', r.map((p) => String(p[0]))); }
  const L = F.slice(0, FOCOS_MAX);
  if (!L.length) return null;
  const texto = [`⚽ *Começou o jogo, ${curto(v.nome)}!*`, `Sua rota de hoje tem *${N(rota.length)} clientes*. ${L.length} foco${L.length > 1 ? 's' : ''} do dia (eu confiro no fim do dia):`, '', ...L.map((f) => f.linha), '', '🎯 _Meta até 18/12: 50% das visitas virando pedido. Me pergunte qualquer cliente pelo código. Bom jogo!_'].join('\n');
  return { texto, focos: L };
}

// MONITORAMENTO dos focos: visitou? pedido? R$? vendeu item sugerido? (roda 19h15 e de novo na manha seguinte, porque o Partner chega depois)
export async function avaliaFocos(db, dia) {
  const F = await todos(db, 'SELECT filial, rca, cliente, cnpj, tipo, produtos FROM jogo_focos WHERE dia = ?', dia);
  for (const f of F) {
    const vis = await todos(db, 'SELECT 1 FROM clube_checkin WHERE dia = ? AND filial = ? AND cliente = ? LIMIT 1', dia, f.filial, f.cliente);
    const pc = await todos(db, 'SELECT SUM(total) v, COUNT(*) n FROM clube_pedido WHERE dia = ? AND filial = ? AND cliente = ? AND COALESCE(excluido, 0) = 0', dia, f.filial, f.cliente);
    const pp = await todos(db, 'SELECT numero, valor_digitado v FROM ceven_api_pedidos WHERE dia = ? AND filial = ? AND codigo_cliente = ?', dia, f.filial, f.cliente);
    const ped = Number((pc[0] || {}).n) > 0 || pp.length > 0, valor = Math.max(Number((pc[0] || {}).v) || 0, pp.reduce((a, x) => a + (Number(x.v) || 0), 0));
    let sug = null;
    if (f.tipo === 'mix' && f.produtos) { const prods = String(f.produtos).split(',').filter(Boolean); sug = 0;
      if (pp.length && prods.length) { const it = await todos(db, `SELECT COUNT(DISTINCT codigo_produto) n FROM ceven_api_pedidos_itens WHERE dia = '${String(dia).replace(/[^\d-]/g, '')}' AND filial = ? AND numero IN (${pp.map((x) => `'${String(x.numero).replace(/\D/g, '')}'`).join(',')}) AND codigo_produto IN (${prods.map((p) => `'${p.replace(/\D/g, '')}'`).join(',')})`, f.filial); sug = Number((it[0] || {}).n) || 0; } }
    const ok = f.tipo === 'mix' ? (sug || 0) > 0 : ped;
    await db.prepare("UPDATE jogo_focos SET visitou = ?, pedido = ?, valor = ?, vendeu_sug = ?, cumpriu = ?, avaliado_em = datetime('now') WHERE dia = ? AND filial = ? AND rca = ? AND cliente = ?")
      .bind(vis.length ? 1 : 0, ped ? 1 : 0, valor, sug, ok ? 1 : 0, dia, f.filial, f.rca, f.cliente).run().catch(() => {});
  }
  return F.length;
}
export const DDL_FOCOS = 'CREATE TABLE IF NOT EXISTS jogo_focos (dia TEXT NOT NULL, filial TEXT NOT NULL, rca TEXT NOT NULL, cliente TEXT NOT NULL, celular TEXT, nome TEXT, cnpj TEXT, tipo TEXT, objetivo TEXT, produtos TEXT, visitou INTEGER, pedido INTEGER, valor REAL, vendeu_sug INTEGER, cumpriu INTEGER, avaliado_em TEXT, PRIMARY KEY (dia, filial, rca, cliente))';

// (codigo antigo abaixo, mantido so como referencia; nao e mais chamado)
async function montaJogoAntigo(db, v, hoje, mix, rota, R0) {
  const ids = R0.map((c) => `'${String(c.cliente).replace(/'/g, '')}'`).join(',');
  const J = await todos(db, `SELECT cliente, COUNT(DISTINCT dia) n, MAX(dia) ult, MAX(motivo) motivo FROM clube_justificativa WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND dia >= date(?, '-45 days') AND dia < ? AND cliente IN (${ids}) GROUP BY 1`, v.filial, Number(v.rca), hoje, hoje);
  const JJ = new Map(J.map((x) => [String(x.cliente), x]));
  const usados = new Set(), L = [];
  // Z: ha mais dias sem comprar (com data de ultima compra)
  const z = R0.filter((c) => c.ult_compra).map((c) => ({ ...c, d: dias(c.ult_compra, hoje) })).filter((c) => c.d != null && c.d >= 20 && c.d <= 730)   /* data vazia do CEVEN (1900) = sem data: fica de fora */.sort((a, b) => b.d - a.d)[0];
  if (z) { usados.add(String(z.cliente)); L.push(`⏳ *${nomeCli(z)}* (#${z.cliente}): *${N(z.d)} dias sem comprar*. Chegue com uma oferta, não com a visita de rotina.`); }
  // X: justificou 2+ visitas sem pedido
  const x = R0.filter((c) => !usados.has(String(c.cliente)) && JJ.get(String(c.cliente)) && Number(JJ.get(String(c.cliente)).n) >= 2).sort((a, b) => Number(JJ.get(String(b.cliente)).n) - Number(JJ.get(String(a.cliente)).n))[0];
  if (x) { const j = JJ.get(String(x.cliente)); usados.add(String(x.cliente)); L.push(`🔁 *${nomeCli(x)}* (#${x.cliente}): você justificou as *${N(j.n)} últimas visitas* ("${String(j.motivo || '').toLowerCase()}"). Hoje é dia de virar pedido.`); }
  // Y: +MIX (o que oferecer) num terceiro cliente da rota
  const recDe = (c) => { const m = mix && mix[String(c.cnpj || '').replace(/\D/g, '')]; return m && Array.isArray(m.rec) && m.rec.length ? m.rec : null; };
  const yMix = R0.find((c) => !usados.has(String(c.cliente)) && recDe(c));
  const y = yMix || R0.filter((c) => !usados.has(String(c.cliente)) && c.ult_compra && dias(c.ult_compra, hoje) <= 90).sort((a, b) => dias(a.ult_compra, hoje) - dias(b.ult_compra, hoje))[0] || R0.find((c) => !usados.has(String(c.cliente)));
  if (y && yMix) { const vis = new Set(), r = recDe(y).filter((p) => { const k = sem0(p[1]); if (vis.has(k)) return false; vis.add(k); return true; }).slice(0, 2), tipo = String((mix[String(y.cnpj || '').replace(/\D/g, '')] || {}).a || 'clientes').toLowerCase();
    L.push(`🧺 *${nomeCli(y)}* (#${y.cliente}): argumento pronto — ${r.map((p) => `*${titulo(String(p[1]).toLowerCase())}*${Number(p[3]) ? ` (${Math.round(Number(p[3]))}% dos ${tipo} parecidos compram)` : ''}`).join(' e ')}, ele não. Peça *oferecer cliente ${y.cliente}* para a lista.`); }
  else if (y) L.push(`🧺 *${nomeCli(y)}* (#${y.cliente}): antes de entrar, peça *oferecer cliente ${y.cliente}* e eu te digo o que levar.`);
  if (!L.length) return null;
  return [`⚽ *Começou o jogo, ${curto(v.nome)}!*`, `Sua rota de hoje tem *${N(rota.length)} clientes*. ${L.length === 1 ? "Um" : L.length === 2 ? "Dois" : "Três"} para não passar batido:`, '', ...L, '', '🎯 _Meta até 18/12: 50% das visitas virando pedido. Me pergunte qualquer cliente pelo código. Bom jogo!_'].join('\n');
}

// RAMPA (29/11/2026, Vitorio: "comecar aos poucos... nao ferrar o servidor nem o antispam"; pesquisa: crescer devagar, exigir resposta ~30%,
//   espacar envios, texto sempre diferente). config_flags jogo_rampa = {"base":20,"max":200}. Dia 1 = base; cada dia util seguinte DOBRA
//   se o anterior teve 0 erro/bloqueio e 30%+ dos que receberam escreveram ao Jota depois; senao repete o tamanho; com bloqueio, volta a metade.
const POR_RODADA = 12;
async function rampaDoDia(db, hoje) {
  let cfg = { base: 20, max: 200 }; try { cfg = { ...cfg, ...JSON.parse((await flag(db, 'jogo_rampa')) || '{}') }; } catch (e) {}
  const H = await todos(db, "SELECT dia, COUNT(*) n, SUM(status = 'ENVIADO') ok, SUM(status IN ('ERRO','BLOQUEADO_COTA')) ruim, SUM(CASE WHEN status = 'ENVIADO' AND EXISTS (SELECT 1 FROM bot_msgs m WHERE m.celular = jogo_envios.celular AND m.direcao = 'in' AND m.quando >= jogo_envios.em) THEN 1 ELSE 0 END) resp FROM jogo_envios WHERE dia < ? GROUP BY 1 ORDER BY 1 DESC LIMIT 1", hoje);
  const u = H[0]; let tam = cfg.base;
  if (u) { const ult = await todos(db, "SELECT valor FROM config_flags WHERE chave = 'jogo_rampa_tam'"); const ant = Number(ult[0] && ult[0].valor) || cfg.base;
    const taxa = Number(u.ok) ? Number(u.resp) / Number(u.ok) : 0;
    tam = Number(u.ruim) > 0 ? Math.max(cfg.base, Math.floor(ant / 2)) : taxa >= 0.3 ? Math.min(cfg.max, ant * 2) : ant;
    if (!(await todos(db, "SELECT 1 FROM config_flags WHERE chave = 'jogo_rampa_dia' AND valor = ?", hoje)).length) {
      await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('jogo_rampa_tam', ?)").bind(String(tam)).run().catch(() => {});
      await db.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('jogo_rampa_dia', ?)").bind(hoje).run().catch(() => {});
    } else tam = ant;
    return { hoje: tam, ontem: { dia: u.dia, enviados: Number(u.ok), responderam: Number(u.resp), taxa: Math.round(taxa * 100), problemas: Number(u.ruim) } };
  }
  return { hoje: tam, ontem: null };
}
// CANAL (regra fixa do projeto: so canais de varejo entram em cobranca de rota/eficacia; AS, G e S fora). Fonte: Gestao de Equipe.
async function canaisGestao(db) { const M = new Map(); try { const g = JSON.parse((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()).conteudo_json); for (const [f, L] of Object.entries(g.filiais || {})) for (const v of L || []) M.set(f + '|' + String(Number(v.rca) || v.rca), String(v.canal || '').toUpperCase()); } catch (e) {} return M; }
const varejo = (M, f, r) => { const c = M.get(f + '|' + String(Number(r) || r)); return c == null ? true : R.ehVarejo(c); };   // fora da Gestao: nao barra (o filtro de meta ja segura)
export async function rodarJogo(env, opts = {}) {
  const mixCache = {}; const mixDe = async (fil) => { if (fil in mixCache) return mixCache[fil]; mixCache[fil] = null; try { const gr = await fetch(`https://raw.githubusercontent.com/vitoriotriunfante/cevenonline/main/public/mix_rec/${fil}.json`, { headers: { 'User-Agent': 'ceven-jogo' }, signal: AbortSignal.timeout(6000) }); if (gr.ok) { mixCache[fil] = (await gr.json()).clientes || null; return mixCache[fil]; } } catch (e) {} if (opts.origin) { try { const q = new Request(`${opts.origin}/mix_rec/${fil}.json`), r = env.ASSETS ? await env.ASSETS.fetch(q) : await fetch(q);   /* ASSETS: arquivo estatico direto, sem a senha do +MIX */ if (r.ok) mixCache[fil] = (await r.json()).clientes || null; } catch (e) {} } return mixCache[fil]; };
  const db = env.DB, hoje = opts.dia || hojeSP(), ligado = (await flag(db, 'jogo_vendedor')) === 'on' && !opts.ensaio;
  await db.prepare('CREATE TABLE IF NOT EXISTS jogo_envios (dia TEXT NOT NULL, celular TEXT NOT NULL, filial TEXT, rca TEXT, status TEXT, texto TEXT, em TEXT, PRIMARY KEY (dia, celular))').run().catch(() => {});
  const piloto = String((await flag(db, 'jogo_piloto')) || 'ativos'), lista = piloto === 'ativos' ? null : new Set(piloto.split(',').map((s) => s.trim().toUpperCase()));
  // vendedor que usa: 3+ perguntas em 30 dias
  const V = await todos(db, `SELECT c.celular, c.nome, c.filial, c.rca, (SELECT COUNT(*) FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in' AND m.quando >= datetime('now', '-30 days')) msgs FROM bot_contatos c WHERE c.papel = 'vendedor' AND COALESCE(c.situacao, CASE WHEN c.ativo = 1 THEN 'ativo' END) = 'ativo' AND c.rca IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vendedor_pj p WHERE p.ativo = 1 AND p.filial = c.filial AND p.rca = CAST(c.rca AS INTEGER)) /* 30/11/2026 PJ: sem rota definida (advogado) */
    AND (SELECT COUNT(*) FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in' AND m.quando >= datetime('now', '-30 days')) >= 3 ORDER BY msgs DESC`);
  const ramp = opts.ensaio ? null : await rampaDoDia(db, hoje), quota = ramp ? ramp.hoje : Infinity;
  const elegiveis = new Set(V.slice(0, quota).map((v) => v.celular));
  const C = new Set((await todos(db, 'SELECT DISTINCT filial, CAST(rca AS INTEGER) r FROM clube_checkin WHERE dia = ?', hoje)).map((x) => `${x.filial}|${x.r}`));
  const CAN = await canaisGestao(db);
  const ja = new Set((await todos(db, 'SELECT celular FROM jogo_envios WHERE dia = ?', hoje)).map((x) => x.celular));
  const out = { dia: hoje, ligado, candidatos: 0, enviados: 0, amostras: [] };
  for (const v of V) {
    const k = `${v.filial}|${Number(v.rca)}`;
    if (lista && !lista.has(k)) continue;
    if (!varejo(CAN, v.filial, v.rca)) continue;   // AS nao tem rota de visita semanal
    if (!opts.ensaio && !elegiveis.has(v.celular)) continue;
    if (ligado && out.enviados >= POR_RODADA) break;   // espaca: no maximo POR_RODADA por rodada de 15 min
    if (!opts.ensaio && (!C.has(k) || ja.has(v.celular))) continue;
    out.candidatos++;
    const mj = await montaJogo(db, v, hoje, await mixDe(v.filial), true); if (!mj) continue; const t = mj.texto;
    if (!ligado) { if (out.amostras.length < (opts.max || 5)) out.amostras.push({ vendedor: `${v.filial} ${v.rca} ${v.nome}`, texto: t }); continue; }
    const cota = await cotaEnvio(env, v.celular, { manual: true }); let st = 'BLOQUEADO_COTA';
    if (cota.ok) { const cfg = env.EVO_URL && env.EVO_KEY ? R.evoCfg(env) : null; const rt = cfg ? await R.enviarTexto(cfg, v.celular, t) : { ok: false }; st = rt && rt.ok ? 'ENVIADO' : 'ERRO';
      if (st === 'ENVIADO') await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'jogo')").bind(v.celular, v.nome, t.slice(0, 2500)).run().catch(() => {}); }
    await db.prepare("INSERT OR IGNORE INTO jogo_envios (dia, celular, filial, rca, status, texto, em) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))").bind(hoje, v.celular, v.filial, String(v.rca), st, t.slice(0, 1500)).run().catch(() => {});
    if (st === 'ENVIADO') { await db.prepare(DDL_FOCOS).run().catch(() => {});
      for (const f of mj.focos) await db.prepare('INSERT OR IGNORE INTO jogo_focos (dia, filial, rca, cliente, celular, nome, cnpj, tipo, objetivo, produtos) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(hoje, v.filial, String(Number(v.rca)), f.cliente, v.celular, f.nome, f.cnpj, f.tipo, f.objetivo, f.produtos ? f.produtos.join(',') : null).run().catch(() => {}); }
    if (st === 'ENVIADO') { out.enviados++; await new Promise((r) => setTimeout(r, 4000 + Math.random() * 5000)); }   // 4-9 s entre envios
  }
  out.rampa = ramp;
  return out;
}
