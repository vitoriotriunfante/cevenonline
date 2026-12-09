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

export async function montaJogo(db, v, hoje, mix = null) {
  const rota = await todos(db, 'SELECT cliente, nome, cnpj, ult_compra FROM rota_planejada WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) = ?', hoje, v.filial, Number(v.rca));
  if (!rota.length) return null;
  const jaVisitou = new Set((await todos(db, 'SELECT DISTINCT cliente FROM clube_checkin WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) = ?', hoje, v.filial, Number(v.rca))).map((x) => String(x.cliente)));
  const R0 = rota.filter((c) => !jaVisitou.has(String(c.cliente)));
  if (!R0.length) return null;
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
    const t = await montaJogo(db, v, hoje, await mixDe(v.filial)); if (!t) continue;
    if (!ligado) { if (out.amostras.length < (opts.max || 5)) out.amostras.push({ vendedor: `${v.filial} ${v.rca} ${v.nome}`, texto: t }); continue; }
    const cota = await cotaEnvio(env, v.celular, { manual: true }); let st = 'BLOQUEADO_COTA';
    if (cota.ok) { const cfg = env.EVO_URL && env.EVO_KEY ? R.evoCfg(env) : null; const rt = cfg ? await R.enviarTexto(cfg, v.celular, t) : { ok: false }; st = rt && rt.ok ? 'ENVIADO' : 'ERRO';
      if (st === 'ENVIADO') await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'jogo')").bind(v.celular, v.nome, t.slice(0, 2500)).run().catch(() => {}); }
    await db.prepare("INSERT OR IGNORE INTO jogo_envios (dia, celular, filial, rca, status, texto, em) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))").bind(hoje, v.celular, v.filial, String(v.rca), st, t.slice(0, 1500)).run().catch(() => {});
    if (st === 'ENVIADO') { out.enviados++; await new Promise((r) => setTimeout(r, 4000 + Math.random() * 5000)); }   // 4-9 s entre envios
  }
  out.rampa = ramp;
  return out;
}
