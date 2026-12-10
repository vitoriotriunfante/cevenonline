// =========================================================================
// FICHA: functions/api/central-resumo.js — cards do Inicio da /centraljota (Vitorio, 08/12/2026)
// SO LEITURA DO D1 (nunca chama o CEVEN). Senha da Diretoria (X-Equipe-Senha).
// Vendas/tendencia = GEROT (gerot_filial_mes, "Tendência estatística" do proprio GEROT, nada estimado aqui).
// JOTA/Evolution/adocao = bot_msgs + bot_contatos; pendencias = bot_contatos, bot_sugestoes, monitoria_eventos, jota_dev_tarefas.
// Saude, fontes, TVs: a tela le /api/saude e /api/tv-ping direto (ja existem).
// =========================================================================
import { exigeSenhaEquipe } from '../_lib/senha_equipe.js';
import { diasUteis } from '../_lib/fatos/index.js';
import R from '../../public/regras.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const safe = async (p, d = null) => { try { return await p; } catch { return d; } };

export async function onRequestGet({ request, env }) {
  const negado = await exigeSenhaEquipe(request, env, H);
  if (negado) return negado;
  const db = env.DB, hoje = R.hojeSP(), mes = hoje.slice(0, 7);
  const d7 = new Date(Date.parse(hoje + 'T12:00:00Z') - 6 * 864e5).toISOString().slice(0, 10);
  const q = (sql, ...b) => safe(db.prepare(sql).bind(...b).all().then((r) => r.results || []), []);
  const q1 = (sql, ...b) => safe(db.prepare(sql).bind(...b).first(), null);

  const [fil, msgs, contatos, uso7, sug, mon, fila] = await Promise.all([
    q(`SELECT filial, dados, em FROM gerot_filial_mes WHERE mes = ?`, mes),
    q(`SELECT CASE WHEN date(quando, '-3 hours') = ? THEN 'dia' WHEN date(quando, '-3 hours') >= ? THEN 'semana' ELSE 'mes' END p, direcao, COUNT(*) n, COUNT(DISTINCT celular) pessoas
       FROM bot_msgs WHERE quando >= ? GROUP BY p, direcao`, hoje, d7, mes + '-01 03:00:00'),   // 10/12/2026: quando e UTC; dia/semana/mes contados no horario de Brasilia
    q(`SELECT COALESCE(papel,'') papel, COALESCE(situacao,'') situacao, COUNT(*) n FROM bot_contatos GROUP BY 1, 2`),
    q(`SELECT COALESCE(c.papel,'') papel, COUNT(DISTINCT m.celular) n FROM bot_msgs m JOIN bot_contatos c ON c.celular = m.celular
       WHERE m.direcao = 'in' AND m.quando >= ? GROUP BY 1`, d7 + ' 03:00:00'),
    q(`SELECT COALESCE(situacao,'') s, COUNT(*) n FROM bot_sugestoes GROUP BY 1`),
    // 09/12/2026: o card lia monitoria_eventos (so os eventos) e mostrava 0 com o cerebro enviando; agora le os ENVIOS de todas as regras
    q(`SELECT CASE WHEN regra_id LIKE 'CEREBRO:%' THEN 'CEREBRO' ELSE status END status, COUNT(*) n FROM monitoria_envios WHERE data = ? AND status = 'ENVIADO' GROUP BY 1 UNION ALL SELECT status, COUNT(*) FROM monitoria_envios WHERE data = ? AND status <> 'ENVIADO' GROUP BY 1`, hoje, hoje),
    q(`SELECT status, COUNT(*) n, MIN(criado_em) mais_antiga FROM jota_dev_tarefas WHERE status NOT IN ('feita') AND status NOT LIKE 'arquivada%' GROUP BY status`),
  ]);

  // VENDAS (GEROT) — soma das filiais, sem rateio
  const K = { fat: 'Faturado líquido (R$)', meta: 'Meta (R$)', tend: 'Tendência estatística (R$)', cart: 'Carteira pendente (R$)', cap: 'Captação (R$)',
    pos: 'Positivação (filial + CNPJ)', metaPos: 'Meta de positivação', posDia: 'Positivação do dia', fatDia: 'Faturado Dia (R$)', capDia: 'Captação Dia (R$)' };
  const tot = {}; let em = null; const porFilial = [];
  for (const r of fil) {
    let d = {}; try { d = JSON.parse(r.dados || '{}'); } catch {}
    const o = { filial: r.filial };
    for (const [k, lab] of Object.entries(K)) { const v = d[lab]; o[k] = v == null || v === '' ? null : Number(v); if (o[k] != null) tot[k] = (tot[k] || 0) + o[k]; }
    porFilial.push(o); if (!em || r.em > em) em = r.em;
  }
  const du = diasUteis();
  const vendas = fil.length ? {
    ...tot, filiais: porFilial.length, atualizado_em: em,
    pct_meta: tot.meta ? tot.fat / tot.meta : null, pct_tend: tot.meta && tot.tend != null ? tot.tend / tot.meta : null,
    necessidade_dia: tot.meta != null && du.restantes > 0 ? Math.max(0, tot.meta - (tot.cap || 0)) / du.restantes : null,
    dias_uteis_restantes: du.restantes,
    filiais_tend: porFilial.filter((x) => x.tend != null).length,   // 10/12/2026 (revisao QA): filial sem tendencia nao vira 0%
    pior: porFilial.filter((x) => x.meta && x.tend != null).map((x) => ({ filial: x.filial, pct_tend: x.tend / x.meta })).sort((a, b) => a.pct_tend - b.pct_tend).slice(0, 3),
  } : null;

  // EVOLUTION / JOTA — mensagens recebidas (in) e enviadas (out), acumulado
  const m = { dia: { in: 0, out: 0, pessoas: 0 }, semana: { in: 0, out: 0 }, mes: { in: 0, out: 0 } };
  for (const r of msgs) { const dir = r.direcao === 'in' ? 'in' : (r.direcao === 'out' ? 'out' : null); if (!dir) continue;
    for (const p of ['dia', 'semana', 'mes']) { if (p === 'mes' || (p === 'semana' && r.p !== 'mes') || (p === 'dia' && r.p === 'dia')) m[p][dir] += r.n; }
    if (r.p === 'dia' && dir === 'in') m.dia.pessoas = r.pessoas; }
  const ult = await q1(`SELECT MAX(quando) u FROM bot_msgs WHERE direcao = 'out'`);

  // ADOCAO — quem escreveu ao JOTA nos ultimos 7 dias / cadastrados ativos, por papel
  const ativos = {}; for (const c of contatos) if (c.situacao === 'ativo' || (c.situacao === '' && c.papel)) ativos[c.papel] = (ativos[c.papel] || 0) + c.n;
  const adocao = ['gerente', 'supervisor', 'vendedor'].map((p) => { const u = (uso7.find((x) => x.papel === p) || {}).n || 0; return { papel: p, usaram_7d: u, ativos: ativos[p] || 0, pct: ativos[p] ? u / ativos[p] : null }; });

  const cnt = (arr, k, v) => (arr.find((x) => x[k] === v) || {}).n || 0;
  // 09/12/2026: placar dos planos de acao (aba Vendedores do estudo)
  let planos = null;
  try { planos = await env.DB.prepare("SELECT COUNT(*) n, SUM(status = 'aberto') ab, SUM(status = 'vencido') ve, SUM(status = 'fechado') fe, (SELECT COUNT(*) FROM estudo_flags WHERE prioridade = 1) pri FROM estudo_planos").first(); } catch (e) { planos = null; }
  let custos = null;
  try {
    const T = (await env.DB.prepare("SELECT data_ref d, SUM(total_chamadas) ch, SUM(total_linhas_lidas) li FROM d1_telemetria_rotas WHERE data_ref >= date('now', '-7 days') GROUP BY 1 ORDER BY 1 DESC").all()).results || [];
    const top = (await env.DB.prepare("SELECT rota, SUM(total_linhas_lidas) li FROM d1_telemetria_rotas WHERE data_ref = date('now') GROUP BY 1 ORDER BY 2 DESC LIMIT 3").all()).results || [];
    if (T.length) custos = { dias: T, top };
  } catch (e) { custos = null; }
  // 10/12/2026 (numero restrito pelo WhatsApp): estado REAL da conexao do JOTA no Evolution + modo da trava de envios
  let wa = { estado: null, trava: null, conferido_em: new Date().toISOString() };
  try { const r = await R.evolutionGet(R.evoCfg(env), '/instance/connectionState', null, 6000); wa.estado = r && r.ok && r.resposta && r.resposta.instance ? r.resposta.instance.state : (r && r.status ? 'erro ' + r.status : 'sem resposta'); } catch (e) { wa.estado = 'sem resposta'; }
  try { const t = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'wa_trava_total'").first(); wa.trava = t ? t.valor : 'on'; } catch (e) {}
  return new Response(JSON.stringify({
    wa,
    gerado_em: new Date().toISOString(), hoje,
    vendas,
    mensagens: { ...m, ultima_resposta_em: ult && ult.u },
    adocao,
    pendencias: {
      acesso_pendente: contatos.filter((c) => c.situacao === 'pendente').reduce((a, c) => a + c.n, 0),
      sugestoes_abertas: sug.filter((s) => !['feita', 'nao_vai'].includes(s.s)).reduce((a, s) => a + s.n, 0),
      sugestoes_atencao: cnt(sug, 's', 'atencao'),
      monitoria_hoje: Object.fromEntries(mon.map((x) => [x.status, x.n])),
      fila_dev: fila,
    },
    planos,
    custos,   // 09/12/2026: leituras/chamadas do D1 por dia (d1_telemetria_rotas); R$ da fatura nao e gravado
  }), { headers: H });
}
