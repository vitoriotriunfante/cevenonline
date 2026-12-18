// =========================================================================
// FICHA: functions/api/envios-painel.js   (Vitorio, 18/12/2026: "onde esta o painel com o envio das msg? quem recebeu? o que recebeu e por que
//   recebeu? e a analise se foi feito alguma coisa? precisamos controlar isso para ir calibrando o cerebro")
// Painel "Envios do JOTA" (Central). Le so o D1, do dia pedido:
//   - jogo_envios (Comecou o jogo) e monitoria_envios (Foco do dia, Cerebro vendedor/supervisor/gerente, Plano): quem, quando, texto, status e MOTIVO do barrado;
//   - o porque: % da meta do mes (analise_vendedor_mes), nota do cerebro / conversao 5d, focos do jogo (jogo_focos);
//   - o depois: respondeu no WhatsApp (bot_msgs in), pedidos do vendedor que apareceram no CEVEN depois da mensagem (ceven_api_pedidos.primeiro_visto_em),
//     e os focos do jogo avaliados as 19h15 (visitou, pedido, cumpriu).
// GET ?dia=AAAA-MM-DD. Acesso: chave admin ou senha da Central.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const all = async (db, q, ...b) => { try { return (await db.prepare(q).bind(...b).all()).results || []; } catch (e) { return []; } };
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const iso = (s) => { if (!s) return null; const x = String(s); return /T/.test(x) ? x : x.replace(' ', 'T') + 'Z'; };
const fim8 = (c) => String(c || '').replace(/\D/g, '').slice(-8);
const TIPO = (r) => /^CEREBRO:vendedor/.test(r) ? 'Cérebro → vendedor' : /^CEREBRO:supervisor/.test(r) ? 'Cérebro → supervisor' : /^CEREBRO:gerente/.test(r) ? 'Cérebro → gerente'
  : /^VENDEDOR:foco/.test(r) ? 'Foco do dia' : /^PLANO/.test(r) ? 'Plano de ação' : r;

export async function onRequestGet({ request, env }) {
  if (!(await chaveAdminOk(env, request))) { const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js'); const n = await exigeSenhaEquipe(request, env, H); if (n) return n; }
  const db = env.DB, u = new URL(request.url), dia = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('dia') || '') ? u.searchParams.get('dia') : hojeSP();
  const [JG, ME, FO, IN, PE, AV, CT] = await Promise.all([
    all(db, 'SELECT celular, filial, rca, status, motivo, texto, em FROM jogo_envios WHERE dia = ?', dia),
    all(db, "SELECT regra_id, celular, destino_real, papel, filial, rca, status, motivo, texto_preview, bonequinho, enviado_em FROM monitoria_envios WHERE data = ? AND status <> 'SIMULADO'", dia),
    all(db, 'SELECT filial, rca, cliente, nome, tipo, objetivo, visitou, pedido, valor, vendeu_sug, cumpriu, avaliado_em FROM jogo_focos WHERE dia = ?', dia),
    all(db, "SELECT celular, quando, substr(texto, 1, 160) texto FROM bot_msgs WHERE direcao = 'in' AND quando >= ? AND quando < datetime(?, '+1 day', '+3 hours') ORDER BY quando", dia + ' 03:00:00', dia),
    all(db, 'SELECT filial, CAST(vendedor_id AS INTEGER) rca, primeiro_visto_em em, valor_digitado v FROM ceven_api_pedidos WHERE dia = ?', dia),
    all(db, 'SELECT upper(filial) f, CAST(rca AS INTEGER) r, pct_fat, pct_pos FROM analise_vendedor_mes WHERE mes = ?', dia.slice(0, 7)),
    all(db, "SELECT celular, nome, papel, filial, rca FROM bot_contatos WHERE papel IN ('vendedor','supervisor','gerente')"),
  ]);
  const nomeDe = new Map(CT.map((c) => [fim8(c.celular), c.nome]));
  const meta = new Map(AV.map((a) => [`${a.f}|${a.r}`, a]));
  const focosDe = new Map(); for (const f of FO) { const k = `${String(f.filial).toUpperCase()}|${Number(f.rca)}`; if (!focosDe.has(k)) focosDe.set(k, []); focosDe.get(k).push(f); }
  const inDe = new Map(); for (const m of IN) { const k = fim8(m.celular); if (!inDe.has(k)) inDe.set(k, []); inDe.get(k).push(m); }
  const pedDe = new Map(); for (const p of PE) { const k = `${String(p.filial).toUpperCase()}|${p.rca}`; if (!pedDe.has(k)) pedDe.set(k, []); pedDe.get(k).push(p); }

  const linhas = [];
  const monta = (o) => {
    const k = o.rca != null && o.rca !== '' ? `${String(o.filial || '').toUpperCase().slice(0, 3)}|${Number(o.rca)}` : null;
    const t = Date.parse(iso(o.em) || '') || null;
    const m = k ? meta.get(k) : null;
    const r = { ...o, em: iso(o.em), nome: o.nome || nomeDe.get(fim8(o.celular)) || '', pct_fat: m ? m.pct_fat : null, pct_pos: m ? m.pct_pos : null };
    if (o.status === 'ENVIADO' && t) {
      const resp = (inDe.get(fim8(o.celular)) || []).find((x) => Date.parse(iso(x.quando)) > t);
      r.respondeu = resp ? { em: iso(resp.quando), texto: resp.texto } : null;
      if (k && r.papel === 'vendedor') {
        const P = (pedDe.get(k) || []).filter((p) => Date.parse(p.em) > t);
        const P0 = (pedDe.get(k) || []).filter((p) => !(Date.parse(p.em) > t));
        r.pedidos_antes = P0.length; r.pedidos_depois = P.length; r.valor_depois = Math.round(P.reduce((s, p) => s + Number(p.v || 0), 0));
      }
    }
    if (k && o.tipo === 'Começou o jogo') {
      const F = focosDe.get(k) || [];
      r.focos = F.map((f) => ({ cliente: f.cliente, nome: f.nome, tipo: f.tipo, objetivo: f.objetivo, visitou: f.visitou, pedido: f.pedido, valor: f.valor, vendeu_sug: f.vendeu_sug, cumpriu: f.cumpriu }));
      r.focos_avaliados = F.some((f) => f.avaliado_em);
    }
    linhas.push(r);
  };
  for (const x of JG) monta({ tipo: 'Começou o jogo', papel: 'vendedor', celular: x.celular, filial: x.filial, rca: x.rca, status: x.status, motivo: x.motivo, texto: x.texto, em: x.em, porque: 'abertura do dia: focos da rota de hoje' });
  for (const x of ME) monta({ tipo: TIPO(x.regra_id), papel: x.papel, celular: x.celular, nome: x.destino_real, filial: x.filial, rca: x.rca, status: x.status, motivo: x.motivo, texto: x.texto_preview, em: x.enviado_em,
    porque: /^nota:/.test(x.bonequinho || '') ? `nota de risco ${String(x.bonequinho).slice(5)} no cérebro` : /^conv5d:/.test(x.bonequinho || '') ? `pior conversão de visita em 5 dias (${x.bonequinho.slice(7) === '-' ? 'sem dado' : Math.round(Number(x.bonequinho.slice(7)) * 100) + '%'})` : (x.bonequinho || '') });
  linhas.sort((a, b) => String(a.em || '').localeCompare(String(b.em || '')));
  const env_ = linhas.filter((x) => x.status === 'ENVIADO');
  const motivos = {}; for (const x of linhas) if (x.status !== 'ENVIADO' && x.status !== 'CONTROLE') { const m = x.motivo || x.status; motivos[m] = (motivos[m] || 0) + 1; }
  const vend = env_.filter((x) => x.papel === 'vendedor');
  const FA = FO.filter((f) => f.avaliado_em);
  return j({ ok: true, dia, linhas, resumo: {
    enviados: env_.length, barrados: linhas.filter((x) => x.status !== 'ENVIADO' && x.status !== 'CONTROLE').length, controle: linhas.filter((x) => x.status === 'CONTROLE').length,
    responderam: env_.filter((x) => x.respondeu).length, vendedores: vend.length, com_pedido_depois: vend.filter((x) => x.pedidos_depois > 0).length,
    focos: FO.length, focos_avaliados: FA.length, focos_cumpridos: FA.filter((f) => f.cumpriu).length, focos_visitados: FA.filter((f) => f.visitou).length, focos_com_pedido: FA.filter((f) => f.pedido).length,
    motivos } });
}
