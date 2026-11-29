// =========================================================================
// API: GET /api/jota-painel?dias=30   (28/11/2026) — tela /jota-painel
// Monitoramento do JOTA (Vitorio: "dash completo... usuários, msgs dia/semana/mês, horário de maior acesso, perguntas frequentes,
//   notas... linkar quem usa o JOTA com os KPIs... se o cara que usa não está melhor que os outros, vou desligar").
// Blocos: uso (dia, hora x dia da semana, papel, filial, adoção), qualidade (ajudou, nota, sem resposta), temas e perguntas,
//   cota antiban, e IMPACTO: vendedor que usa x que não usa NA MESMA FILIAL (% meta, % positivação, eficiência, eficácia) + antes/depois.
// SENHA: a mesma da Gestão de Equipe (X-Equipe-Senha) ou chave admin. Só lê o D1.
// =========================================================================
import { exigeSenhaEquipe } from '../_lib/senha_equipe.js';
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';

const CORS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Equipe-Senha' };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });
async function todos(db, sql, ...b) { try { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; } catch (e) { return []; } }
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

const TEMAS = [
  ['Como estou / meta', /COMO ESTOU|COMO TO|META|QUANTO FALTA|RESULTADO|FATURA/], ['Rota e visitas', /\bROTA\b|ROTEIRO|VISITA|ZERAD|CHECK/],
  ['Clientes sem compra', /SEM COMPRA|NAO COMPR|CURVA|INATIV|PAROU|POSITIV/], ['Pedidos e bloqueados', /PEDIDO|BLOQUEAD|A FATURAR|PENDENTE/],
  ['Indústrias e produtos', /INDUSTRI|FORNECEDOR|PRODUTO|MARCA|\bSKU/], ['Liga / Champions', /LIGA|CHAMPION|LANCE|RANKING|PONTO/],
  ['+MIX / oferecer', /\bMIX\b|OFERECER/], ['Devoluções e cortes', /DEVOLU|CORTE/], ['Prospecção', /PROSPEC/], ['Premiação / RV', /COMISS|PREMIACAO|\bRV\b/],
  ['Equipe / vendedores', /EQUIPE|VENDEDORES|SUPERVISOR|VENDEDOR \d|SETOR \d/], ['Saudação / menu', /^\W*(OI|OLA|BOM DI[AQ]|BOA TARDE|BOA NOITE|MENU|JOTA|\d{1,4}(\.\d)?)\W*$/],
  // 28/11/2026: "Outros" era o maior grupo — estes cobrem o que caia nele
  ['Matinal / fechamento / vendas do dia', /MATINAL|FECHAMENTO|MEU DIA|COMO FOI|VENDAS? D[OA] (DIA|MES)|VENDA BRASIL|ACUMULADO|ATUALIZ|AGORA\W*$/],
  ['Justificativas', /JUSTIFICATIV/], ['Recorrência e TAGs', /RECORR|\bTAGS?\b|COMBO/], ['Carteira', /CARTEIRA/], ['Sugestões e reclamações', /SUGEST|RECLAM|ERRAD|NAO BATE|DIVERGE/],
  ['Ver mais / navegação', /^\W*("?VER MAIS"?|MAIS|PROXIMO|VOLTAR|LISTA)\W*$/], ['Reação (ok, 👍, sim)', /^\W*(OK|SIM|NAO|OBRIGAD\w*|VALEU|TOP|SHOW|BELEZA|TUDO BEM.*)\W*$|^[^A-Z0-9]*$/],
];

export async function onRequestGet({ request, env }) {
  if (!(await chaveAdminOk(env, request))) { const neg = await exigeSenhaEquipe(request, env, CORS); if (neg) return neg; }
  const db = env.DB, u = new URL(request.url), dias = Math.min(120, Math.max(7, Number(u.searchParams.get('dias')) || 30));
  const desde = `-${dias} days`;
  const [porDia, porHora, porPapel, porFilial, contatos, qual, tipos, entradas, cota, notas] = await Promise.all([
    todos(db, `SELECT date(quando, '-3 hours') d, SUM(direcao = 'in') entrada, SUM(direcao = 'out') saida, COUNT(DISTINCT CASE WHEN direcao = 'in' THEN celular END) pessoas FROM bot_msgs WHERE quando >= datetime('now', ?) GROUP BY 1 ORDER BY 1`, desde),
    todos(db, `SELECT CAST(strftime('%w', quando, '-3 hours') AS INTEGER) dow, CAST(strftime('%H', quando, '-3 hours') AS INTEGER) h, COUNT(*) n FROM bot_msgs WHERE direcao = 'in' AND quando >= datetime('now', ?) GROUP BY 1, 2`, desde),
    todos(db, `SELECT COALESCE(c.papel, 'sem cadastro') papel, COUNT(*) msgs, COUNT(DISTINCT m.celular) pessoas FROM bot_msgs m LEFT JOIN bot_contatos c ON c.celular = m.celular WHERE m.direcao = 'in' AND m.quando >= datetime('now', ?) GROUP BY 1 ORDER BY 2 DESC`, desde),
    todos(db, `SELECT c.filial, c.papel, COUNT(DISTINCT c.celular) liberados, COUNT(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in' AND m.quando >= datetime('now', '-7 days')) THEN c.celular END) ativos7,
       COUNT(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in' AND m.quando >= datetime('now', ?)) THEN c.celular END) ativos_periodo
       FROM bot_contatos c WHERE COALESCE(c.situacao, CASE WHEN c.ativo = 1 THEN 'ativo' END) = 'ativo' AND c.filial IS NOT NULL AND length(c.filial) = 3 GROUP BY 1, 2`, desde),
    todos(db, `SELECT c.celular, c.nome, c.papel, c.filial, c.rca, (SELECT COUNT(*) FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in' AND m.quando >= datetime('now', ?)) msgs,
       (SELECT MIN(date(quando, '-3 hours')) FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in') primeiro, (SELECT MAX(date(quando, '-3 hours')) FROM bot_msgs m WHERE m.celular = c.celular AND m.direcao = 'in') ultimo
       FROM bot_contatos c WHERE COALESCE(c.situacao, CASE WHEN c.ativo = 1 THEN 'ativo' END) = 'ativo'`, desde),
    todos(db, `SELECT SUM(ajudou = 1) ajudou_sim, SUM(ajudou = 0) ajudou_nao, AVG(CASE WHEN nota BETWEEN 1 AND 5 THEN nota END) nota_media, SUM(CASE WHEN nota BETWEEN 1 AND 5 THEN 1 ELSE 0 END) notas, SUM(direcao = 'out') respostas FROM bot_msgs WHERE quando >= datetime('now', ?)`, desde),
    todos(db, `SELECT COALESCE(tipo, 'pronta') tipo, COUNT(*) n FROM bot_msgs WHERE direcao = 'out' AND quando >= datetime('now', ?) GROUP BY 1 ORDER BY 2 DESC`, desde),
    todos(db, `SELECT texto FROM bot_msgs WHERE direcao = 'in' AND quando >= datetime('now', ?) AND texto IS NOT NULL AND texto NOT LIKE '%enviado no grupo%' AND texto NOT LIKE '%enviada no grupo%' AND texto NOT LIKE '👤%' LIMIT 20000`, desde),
    todos(db, `SELECT dia d, COUNT(DISTINCT celular) pessoas, SUM(n) msgs FROM wa_cota WHERE dia >= date('now', '-3 hours', ?) GROUP BY 1 ORDER BY 1`, desde),
    todos(db, `SELECT texto FROM bot_sugestoes WHERE quando >= datetime('now', ?) ORDER BY id DESC LIMIT 15`, desde),
  ]);
  // temas e perguntas mais frequentes
  const temas = new Map(TEMAS.map(([n]) => [n, 0])); let outros = 0; const freq = new Map();
  for (const r of entradas) {
    const t = sem(r.texto).replace(/^\[AUDIO\]\s*/, '').trim(); if (!t) continue;
    const tm = TEMAS.find(([, re]) => re.test(t)); if (tm) temas.set(tm[0], temas.get(tm[0]) + 1); else outros++;
    const chave = t.replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); if (chave.length >= 4 && !/^\d+$/.test(chave)) freq.set(chave, (freq.get(chave) || 0) + 1);
  }
  const topPerguntas = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([p, n]) => ({ pergunta: p, n }));
  const raras = [...freq].filter(([, n]) => n === 1).slice(0, 10).map(([p]) => p);

  // IMPACTO: vendedores (Gestao/bot_contatos com rca) usuarios x nao usuarios, MESMA FILIAL
  const mes = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
  const [gv, cv] = await Promise.all([
    todos(db, 'SELECT filial, rca, SUM(fat_liq) fat, SUM(carteira) cart, SUM(meta) meta, MAX(pos) pos, MAX(meta_pos) meta_pos FROM gerot_vendedor_mes WHERE mes = ? GROUP BY filial, rca', mes),
    todos(db, `SELECT UPPER(filial) filial, rca, dia, eficiencia, eficacia, roteiros, visitas_rota, ped_rota FROM clube_venda_dia WHERE dia >= date('now', '-3 hours', ?) AND roteiros > 0`, desde),
  ]);
  const usoRca = new Map();
  for (const c of contatos) if (c.papel === 'vendedor' && c.rca && c.filial) usoRca.set(`${c.filial}|${String(Number(c.rca) || c.rca)}`, { msgs: Number(c.msgs) || 0, primeiro: c.primeiro, nome: c.nome });
  const campo = new Map();
  for (const r of cv) { const k = `${r.filial}|${String(Number(r.rca) || r.rca)}`; if (!campo.has(k)) campo.set(k, []); campo.get(k).push(r); }
  const media = (a) => { const v = a.filter((x) => Number.isFinite(x)); return v.length ? v.reduce((t, x) => t + x, 0) / v.length : null; };
  const vend = gv.filter((g) => Number(g.meta) > 0).map((g) => {
    const k = `${g.filial}|${String(Number(g.rca) || g.rca)}`, us = usoRca.get(k), C = campo.get(k) || [];
    const efic = media(C.map((x) => Number(x.eficiencia))), efca = media(C.map((x) => Number(x.eficacia)));
    let antes = null, depois = null;
    if (us && us.primeiro) { const A = C.filter((x) => x.dia < us.primeiro), D = C.filter((x) => x.dia >= us.primeiro); if (A.length >= 3 && D.length >= 3) { antes = media(A.map((x) => Number(x.eficacia))); depois = media(D.map((x) => Number(x.eficacia))); } }
    return { filial: g.filial, rca: String(g.rca), nome: us ? us.nome : null, usa: !!(us && us.msgs >= 3), msgs: us ? us.msgs : 0, liberado: !!us,
      pct_meta: (Number(g.fat) + Number(g.cart)) / Number(g.meta) * 100, pct_pos: Number(g.meta_pos) > 0 ? Number(g.pos) / Number(g.meta_pos) * 100 : null, eficiencia: efic, eficacia: efca, antes, depois };
  });
  const grupo = (L) => ({ n: L.length, pct_meta: media(L.map((x) => x.pct_meta)), pct_pos: media(L.map((x) => x.pct_pos)), eficiencia: media(L.map((x) => x.eficiencia)), eficacia: media(L.map((x) => x.eficacia)) });
  const filiais = [...new Set(vend.map((v) => v.filial))].sort();
  const porFil = filiais.map((f) => { const L = vend.filter((v) => v.filial === f); return { filial: f, usa: grupo(L.filter((v) => v.usa)), nao: grupo(L.filter((v) => !v.usa)) }; }).filter((x) => x.usa.n && x.nao.n);
  // consolidado pareado por filial (media das diferencas ponderada pelo n de usuarios)
  const dif = (k) => { let s = 0, w = 0; for (const f of porFil) { if (f.usa[k] == null || f.nao[k] == null) continue; s += (f.usa[k] - f.nao[k]) * f.usa.n; w += f.usa.n; } return w ? s / w : null; };
  const AD = vend.filter((v) => v.antes != null);
  const impacto = { mes, usuarios: grupo(vend.filter((v) => v.usa)), nao_usuarios: grupo(vend.filter((v) => !v.usa)),
    diferenca_mesma_filial: { pct_meta: dif('pct_meta'), pct_pos: dif('pct_pos'), eficiencia: dif('eficiencia'), eficacia: dif('eficacia') },
    por_filial: porFil, antes_depois: { n: AD.length, eficacia_antes: media(AD.map((x) => x.antes)), eficacia_depois: media(AD.map((x) => x.depois)) },
    vendedores: vend.filter((v) => v.liberado).sort((a, b) => b.msgs - a.msgs).slice(0, 80) };

  const q = qual[0] || {};
  const semResposta = tipos.filter((t) => /seguro|reserva|sem_resposta|nao_entend|fallback/i.test(t.tipo)).reduce((s, t) => s + t.n, 0);
  return J({ dias, gerado_em: new Date().toISOString(),
    resumo: { msgs_in: porDia.reduce((s, x) => s + x.entrada, 0), msgs_out: porDia.reduce((s, x) => s + x.saida, 0), pessoas: new Set(contatos.filter((c) => c.msgs > 0).map((c) => c.celular)).size,
      liberados: contatos.length, ativos7: porFilial.reduce((s, x) => s + x.ativos7, 0), ajudou_sim: q.ajudou_sim || 0, ajudou_nao: q.ajudou_nao || 0, nota_media: q.nota_media, notas: q.notas || 0, respostas: q.respostas || 0, sem_resposta: semResposta },
    por_dia: porDia, por_hora: porHora, por_papel: porPapel, por_filial: porFilial, tipos, temas: [...temas].map(([tema, n]) => ({ tema, n })).concat([{ tema: 'Outros', n: outros }]).sort((a, b) => b.n - a.n),
    top_perguntas: topPerguntas, perguntas_raras: raras, cota, sugestoes: notas.map((x) => String(x.texto || '').slice(0, 220)), impacto });
}
