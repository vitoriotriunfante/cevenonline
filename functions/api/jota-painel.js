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
import { rvFatPos } from '../_lib/rv_modelo.js';

const CORS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Equipe-Senha' };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });
async function todos(db, sql, ...b) { try { const { results } = await db.prepare(sql).bind(...b).all(); return results || []; } catch (e) { return []; } }
const num = (v) => (v == null || v === '' || !isFinite(Number(v)) ? null : Number(v));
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
  // 01/12/2026 (Vitorio: 'se zerar a meta do mes... primeira semana vamos ter uma distorcao'): nos 7 primeiros dias o RESULTADO (GEROT) e o do mes que acabou de fechar;
  //   o USO do Jota continua o do mes atual (mesAtualP)
  const hojeP = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), mesAtualP = hojeP.slice(0, 7);
  const mesFechado = Number(hojeP.slice(8, 10)) <= 7, mes = mesFechado ? new Date(Date.parse(mesAtualP + '-15T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 7) : mesAtualP;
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
  // 29/11/2026 (comite de dados: -1.803% e 5.300% contaminavam as medias): MEDIANA de % meta e % positivacao, so valores entre 0% e 300%
  const mediana = (a) => { const v = a.filter((x) => Number.isFinite(x) && x >= 0 && x <= 300).sort((p, q) => p - q); if (!v.length) return null; const m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
  const grupo = (L) => ({ n: L.length, pct_meta: mediana(L.map((x) => x.pct_meta)), pct_pos: mediana(L.map((x) => x.pct_pos)), eficiencia: media(L.map((x) => x.eficiencia)), eficacia: media(L.map((x) => x.eficacia)) });
  const filiais = [...new Set(vend.map((v) => v.filial))].sort();
  const porFil = filiais.map((f) => { const L = vend.filter((v) => v.filial === f); return { filial: f, usa: grupo(L.filter((v) => v.usa)), nao: grupo(L.filter((v) => !v.usa)) }; }).filter((x) => x.usa.n && x.nao.n);
  // consolidado pareado por filial (media das diferencas ponderada pelo n de usuarios)
  const dif = (k) => { let s = 0, w = 0; for (const f of porFil) { if (f.usa[k] == null || f.nao[k] == null) continue; s += (f.usa[k] - f.nao[k]) * f.usa.n; w += f.usa.n; } return w ? s / w : null; };
  const AD = vend.filter((v) => v.antes != null);
  const impacto = { mes, usuarios: grupo(vend.filter((v) => v.usa)), nao_usuarios: grupo(vend.filter((v) => !v.usa)),
    diferenca_mesma_filial: { pct_meta: dif('pct_meta'), pct_pos: dif('pct_pos'), eficiencia: dif('eficiencia'), eficacia: dif('eficacia') },
    por_filial: porFil, antes_depois: { n: AD.length, eficacia_antes: media(AD.map((x) => x.antes)), eficacia_depois: media(AD.map((x) => x.depois)) },
    vendedores: vend.filter((v) => v.liberado).sort((a, b) => b.msgs - a.msgs).slice(0, 80) };

  // ===== COMPORTAMENTO -> RESULTADO (28/11/2026, Vitorio: "ligar com os IVs... cadastros... tabelas de relacionamento de comportamento com resultado")
  // Para cada comportamento: 25% que mais fazem x 25% que menos fazem (varejo, com meta), nos resultados % meta, % positivacao e aproveitamento na Champions.
  let comportamento = null, dinheiro = null;
  try {
    const [cm, cad, mx] = await Promise.all([
      todos(db, "SELECT filial, cod, eficiencia_pct, eficacia_pct, hora_checkin, min_visita, cobertura_pdv_pct, carteira_visitada_pct, pct_sem_visita, pct_ped18 FROM gerot_campo_mes WHERE mes = ? AND nivel = 'vendedor'", mes),
      todos(db, 'SELECT filial, rca, SUM(cadastrados) cad, SUM(ja_compraram) comp FROM gerot_cadastro_clientes WHERE mes = ? GROUP BY filial, rca', mes),
      todos(db, "SELECT UPPER(filial) filial, vendedor_id rca, json_extract(mix_mes, '$.soma_skus_por_cliente') mix FROM ceven_api_resumo_mes WHERE mes = ?", mes),
    ]);
    let champ = new Map();
    try { const dj = await (await fetch(new URL('/dados_brasileirao.json', request.url), { signal: AbortSignal.timeout(15000) })).json(); for (const v of dj.vendedores || []) champ.set(`${v.filial}|${String(Number(v.rca) || v.rca)}`, v); } catch (e) {}
    const kk = (f, r) => `${String(f).toUpperCase()}|${String(Number(r) || r)}`;
    const CM = new Map(cm.map((x) => [kk(x.filial, x.cod), x])), CAD = new Map(cad.map((x) => [kk(x.filial, x.rca), x])), MX = new Map(mx.map((x) => [kk(x.filial, x.rca), Number(x.mix)]));
    const hm = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : null; };
    const base = gv.filter((g) => Number(g.meta) > 0).map((g) => { const k = kk(g.filial, g.rca), c = CM.get(k) || {}, ch = champ.get(k), us = usoRca.get(k), cd = CAD.get(k);
      return { filial: String(g.filial).toUpperCase(), usa: !!(us && us.msgs >= 3), pct_meta: (Number(g.fat) + Number(g.cart)) / Number(g.meta) * 100, pct_pos: Number(g.meta_pos) > 0 ? Number(g.pos) / Number(g.meta_pos) * 100 : null, aprov: ch && ch.canal === 'VAREJO' ? Number(ch.aprov) : null,
        b: { jota: us ? us.msgs : 0, eficiencia: num(c.eficiencia_pct), eficacia: num(c.eficacia_pct), checkin_cedo: hm(c.hora_checkin) != null ? -hm(c.hora_checkin) : null, min_visita: num(c.min_visita), cobertura: num(c.cobertura_pdv_pct), carteira: num(c.carteira_visitada_pct), com_visita: c.pct_sem_visita != null ? 100 - Number(c.pct_sem_visita) : null, cadastros: cd ? Number(cd.cad) : null, mix: MX.has(k) && isFinite(MX.get(k)) ? MX.get(k) : null } }; });
    const NOMES = { jota: 'Usa o Jota (perguntas no período)', eficiencia: 'Eficiência (visitas feitas ÷ rota)', eficacia: 'Eficácia (visitas com venda)', checkin_cedo: '1º check-in mais cedo', min_visita: 'Tempo de visita', cobertura: 'Cobertura de PDV', carteira: 'Carteira visitada', com_visita: 'Venda com visita (não só por telefone)', cadastros: 'Cadastros de clientes novos', mix: 'Mix vendido (SKUs por cliente)' };
    const spear = (pares) => { const n = pares.length; if (n < 8) return null; const rk = (a) => { const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = new Array(n); o.forEach(([, i], j) => { r[i] = j; }); return r; }; const ra = rk(pares.map((p) => p[0])), rb = rk(pares.map((p) => p[1])); let d = 0; for (let i = 0; i < n; i++) d += (ra[i] - rb[i]) ** 2; return 1 - 6 * d / (n * (n * n - 1)); };
    const linhas = Object.keys(NOMES).map((id) => {
      const L = base.filter((v) => v.b[id] != null && isFinite(v.b[id])).sort((a, b) => a.b[id] - b.b[id]); if (L.length < 20) return { id, nome: NOMES[id], n: L.length, sem_dado: true };
      const q = Math.floor(L.length / 4), baixo = L.slice(0, q), alto = L.slice(-q);
      const m = (A, k) => media(A.map((x) => x[k]));
      return { id, nome: NOMES[id], n: L.length, alto: { pct_meta: m(alto, 'pct_meta'), pct_pos: m(alto, 'pct_pos'), aprov: m(alto, 'aprov') }, baixo: { pct_meta: m(baixo, 'pct_meta'), pct_pos: m(baixo, 'pct_pos'), aprov: m(baixo, 'aprov') },
        corr_meta: spear(L.filter((x) => isFinite(x.pct_meta)).map((x) => [x.b[id], x.pct_meta])), corr_aprov: spear(L.filter((x) => x.aprov != null).map((x) => [x.b[id], x.aprov])) };
    });
    // ===== DINHEIRO (28/11/2026, Vitorio: "temos o modelo de remuneracao e todos os dados... e so calcular"): RV de faturamento + positivacao pela regra
    // (functions/_lib/rv_modelo.js), se o mes fechasse hoje. JOTA: usa (>=3 perguntas) x nao usa, MESMA FILIAL. Champions: quartis de aproveitamento.
    try {
      const B = base.map((v) => ({ ...v, rv: (rvFatPos(v.pct_meta, v.pct_pos) || {}).total })).filter((v) => v.rv != null);
      const g = (L) => ({ n: L.length, pct_meta: media(L.map((x) => x.pct_meta)), pct_pos: media(L.map((x) => x.pct_pos)), aprov: media(L.map((x) => x.aprov)), rv: media(L.map((x) => x.rv)) });
      let s2 = 0, w2 = 0; for (const f of [...new Set(B.map((x) => x.filial))]) { const U = B.filter((x) => x.filial === f && x.usa), N = B.filter((x) => x.filial === f && !x.usa); if (!U.length || !N.length) continue; s2 += (media(U.map((x) => x.rv)) - media(N.map((x) => x.rv))) * U.length; w2 += U.length; }
      const C = B.filter((x) => x.aprov != null).sort((a, b) => a.aprov - b.aprov), q4 = C.length / 4;
      let outubro = null; try { outubro = await (await fetch(new URL('/dinheiro_ferramentas_2026-10.json', request.url), { signal: AbortSignal.timeout(10000) })).json(); } catch (e) {}
      dinheiro = { mes, jota: { usa: g(B.filter((x) => x.usa)), nao: g(B.filter((x) => !x.usa)), mesma_filial_rs: w2 ? s2 / w2 : null },
        champions: ['25% piores na Champions', '2º quartil', '3º quartil', '25% melhores na Champions'].map((nome, i) => ({ nome, ...g(C.slice(Math.round(q4 * i), Math.round(q4 * (i + 1)))) })), outubro };
    } catch (e) { dinheiro = { erro: String(e && e.message || e).slice(0, 160) }; }
    comportamento = { mes, vendedores: base.length, champions_ligados: base.filter((v) => v.aprov != null).length, linhas, observacao: 'Uso do +MIX (dias de acesso) e o R$ da premiação não estão na base: o primeiro fica no app do CEVEN, o segundo no arquivo da Adm. de Vendas.' };
  } catch (e) { comportamento = { erro: String(e && e.message || e).slice(0, 160) }; }

  const q = qual[0] || {};
  const semResposta = tipos.filter((t) => /seguro|reserva|sem_resposta|nao_entend|fallback/i.test(t.tipo)).reduce((s, t) => s + t.n, 0);
  // ===== ADOCAO: QUEM NAO USA O JOTA (29/11/2026, Vitorio: "quem nao esta usando o Jota... por filial, gerente, supervisor... mesmas comparacoes dos outros")
  // Universo = vendedores com meta no GEROT do mes; supervisor/gerente/grupo da Gestao de Equipe. Usa = 3+ perguntas no periodo (mesma regra do impacto).
  let adocao = null;
  try {
    const ge = await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first(), G = new Map();
    try { const j = JSON.parse(ge.conteudo_json); for (const [fil, L] of Object.entries(j.filiais || {})) for (const v of L || []) G.set(`${fil}|${String(Number(v.rca) || v.rca)}`, v); } catch (e) {}
    const supUso = new Map(); for (const c of contatos) if (c.papel === 'supervisor') supUso.set(String(c.nome || '').toUpperCase().split(' ').slice(0, 2).join(' '), Number(c.msgs) || 0);
    const V = vend.filter((v) => { const g = G.get(`${v.filial}|${v.rca}`); return g && g.supervisor && !/VAGO|INATIV|GERENTE/i.test(String(g.nome || v.nome || '')); }).map((v) => { const g = G.get(`${v.filial}|${v.rca}`) || {};   /* 29/11: so quem esta na Gestao, com supervisor e nao e setor vago */ return { ...v, nome: v.nome || g.nome || null, supervisor: g.supervisor || 'Sem supervisor', gerente: (g.grupo || g.gerente || '').toString().toUpperCase() || 'FORA DA GESTÃO' }; });
    const agrega = (chave) => { const M = new Map(); for (const v of V) { const k = chave(v); if (!M.has(k)) M.set(k, []); M.get(k).push(v); }
      return [...M].map(([k, L]) => { const U = L.filter((x) => x.usa), N = L.filter((x) => !x.usa), gu = grupo(U), gn = grupo(N);
        return { chave: k, filial: L[0].filial, vendedores: L.length, usam: U.length, nao_usam: N.length, liberados_sem_uso: N.filter((x) => x.liberado).length, sem_cadastro: L.filter((x) => !x.liberado).length,
          pct_uso: L.length ? U.length / L.length * 100 : null, meta_usa: gu.pct_meta, meta_nao: gn.pct_meta, d_meta: gu.pct_meta != null && gn.pct_meta != null ? gu.pct_meta - gn.pct_meta : null, d_pos: gu.pct_pos != null && gn.pct_pos != null ? gu.pct_pos - gn.pct_pos : null, d_efic: gu.eficacia != null && gn.eficacia != null ? gu.eficacia - gn.eficacia : null, pos_usa: gu.pct_pos, pos_nao: gn.pct_pos, eficacia_usa: gu.eficacia, eficacia_nao: gn.eficacia }; })
        .sort((a, b) => (/FORA DA GEST|Sem supervisor/.test(a.chave) - /FORA DA GEST|Sem supervisor/.test(b.chave)) || (a.pct_uso ?? 0) - (b.pct_uso ?? 0)); };   // 29/11: sem gerente/supervisor no fim
    const porSup = agrega((v) => `${v.filial} · ${v.supervisor}`).map((x) => { const nm = x.chave.split(' · ')[1].toUpperCase().split(' ').slice(0, 2).join(' '); return { ...x, supervisor_usa: supUso.has(nm) ? supUso.get(nm) >= 3 : null }; });
    // SEMANAS + FUNIL (29/11/2026, Vitorio: "olha o nivel do GEROT e do nosso painel... o que um especialista em dados diria?"):
    // ativo na semana = mandou 1+ mensagem ao JOTA naquela semana (seg-dom, horario de Brasilia). 8 semanas. Universo de vendedor = com meta no GEROT.
    const SW = await todos(db, `SELECT date(m.quando, '-3 hours', '-6 days', 'weekday 1') sem, c.papel, c.filial, CAST(c.rca AS TEXT) rca, m.celular FROM bot_msgs m JOIN bot_contatos c ON c.celular = m.celular
      WHERE m.direcao = 'in' AND m.quando >= datetime('now', '-63 days') GROUP BY 1, 2, 3, 4, 5`);
    const univ = new Set(V.map((v) => `${v.filial}|${v.rca}`)), papeis = { vendedor: V.length, supervisor: contatos.filter((x) => x.papel === 'supervisor').length, gerente: contatos.filter((x) => x.papel === 'gerente').length };
    const semanas = [...new Set(SW.map((x) => x.sem))].sort().slice(-8);
    const porSem = semanas.map((w) => { const L = SW.filter((x) => x.sem === w), cnt = (p) => new Set(L.filter((x) => x.papel === p && (p !== 'vendedor' || univ.has(`${x.filial}|${String(Number(x.rca) || x.rca)}`))).map((x) => x.celular)).size;
      const fil = {}; for (const x of L) if (x.papel === 'vendedor' && univ.has(`${x.filial}|${String(Number(x.rca) || x.rca)}`)) { fil[x.filial] = fil[x.filial] || new Set(); fil[x.filial].add(x.celular); }
      return { semana: w, vendedor: cnt('vendedor'), supervisor: cnt('supervisor'), gerente: cnt('gerente'), por_filial: Object.fromEntries(Object.entries(fil).map(([k, st]) => [k, st.size])) }; });
    // 30/11/2026: a semana que acabou de comecar nao e "a semana" dos KPIs (segunda cedo dava 28 ativos e -120). KPI e linha = ultima semana FECHADA.
    const hojeL = new Date(Date.now() - 3 * 3600e3), segAtual = new Date(hojeL.getTime() - ((hojeL.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
    for (const w of porSem) w.parcial = w.semana >= segAtual;
    const fechadas = porSem.filter((w) => !w.parcial), ult = fechadas.at(-1) || null, ant = fechadas.at(-2) || null;
    const semAtual = porSem.find((w) => w.parcial) || null;
    const hojeResumo = porDia.find((x) => x.d === hojeP) || { d: hojeP, entrada: 0, saida: 0, pessoas: 0 };
    const funil = [{ etapa: 'Vendedores com meta', n: V.length }, { etapa: 'Cadastrados no JOTA', n: V.filter((x) => x.liberado).length },
      { etapa: 'Já perguntaram alguma vez', n: V.filter((x) => x.liberado && contatos.some((c) => c.papel === 'vendedor' && c.filial === x.filial && String(Number(c.rca) || c.rca) === x.rca && c.primeiro)).length },
      { etapa: `Usam (3+ perguntas)`, n: V.filter((x) => x.usa).length }, { etapa: 'Ativos na última semana fechada', n: ult ? ult.vendedor : 0 },
      ...(semAtual ? [{ etapa: 'Ativos nesta semana (em curso)', n: semAtual.vendedor }] : [])];
    const univFil = {}; for (const v of V) univFil[v.filial] = (univFil[v.filial] || 0) + 1;
    // 30/11/2026 (Vitorio: "clicar nos 33% de ABC e ver quem usa e quem nao usa... ordenar as semanas... do lado um resumao das metas... TEM NO JOTA"):
    // quem usou em cada semana (rca) + o GEROT da filial (indicadores que o Jota responde) + a posicao da filial na Liga
    const ativosRca = {}; for (const x of SW) { const k = `${x.filial}|${String(Number(x.rca) || x.rca)}`; if (x.papel !== 'vendedor' || !univ.has(k)) continue; ((ativosRca[x.sem] = ativosRca[x.sem] || {})[x.filial] = ativosRca[x.sem][x.filial] || []).includes(k) || ativosRca[x.sem][x.filial].push(k); }
    const vendLista = V.map((v) => ({ k: `${v.filial}|${v.rca}`, filial: v.filial, rca: v.rca, nome: v.nome, supervisor: v.supervisor, liberado: v.liberado, pct_meta: v.pct_meta }));
    const GF = {}; for (const r of await todos(db, 'SELECT filial, dados FROM gerot_filial_mes WHERE mes = ?', mes)) { let d = {}; try { d = JSON.parse(r.dados); } catch (e) {}
      GF[r.filial] = { fat: d['% Meta'], fat_cart: d['% Meta (Fat + Cart)'], tend: d['% Tendência Meta'], pos: d['% Meta positivação'], mix: d['SKU / Cliente (mix)'], corte: d['% Corte s/ bruto'], dev: d['% Devolução s/ bruto'] }; }
    let ligaFil = {}; try { const lg = await (await (env.ASSETS ? env.ASSETS.fetch(new Request(new URL('/dados_brasileirao.json', request.url))) : fetch(new URL('/dados_brasileirao.json', request.url)))).json(); for (const x of lg.filiais || []) ligaFil[x.sigla] = { pos: x.pos, pts: x.pts_tabela }; } catch (e) {}
    // USO NO MES e +MIX NO JOTA (30/11/2026): vendedores do universo que usaram o Jota no mes / que pediram +MIX ou "oferecer" no mes
    const ini = mesAtualP + '-01', UM = await todos(db, `SELECT c.filial, CAST(c.rca AS TEXT) rca, MAX(CASE WHEN UPPER(m.texto) LIKE '%OFERECER%' OR UPPER(m.texto) LIKE '%MIX%' THEN 1 ELSE 0 END) mx
      FROM bot_msgs m JOIN bot_contatos c ON c.celular = m.celular WHERE m.direcao = 'in' AND c.papel = 'vendedor' AND m.quando >= ? GROUP BY 1, 2`, ini);
    const mesUso = {}, mixUso = {}; for (const x of UM) { const k = `${x.filial}|${String(Number(x.rca) || x.rca)}`; if (!univ.has(k)) continue; mesUso[x.filial] = (mesUso[x.filial] || 0) + 1; if (Number(x.mx)) mixUso[x.filial] = (mixUso[x.filial] || 0) + 1; }
    adocao = { semanas: porSem, papeis, funil, univ_filial: univFil, ultima: ult, anterior: ant, semana_atual: semAtual, hoje: hojeResumo, ativos_rca: ativosRca, mes_uso: mesUso, mix_uso: mixUso, mes_ref: mes, mes_fechado: mesFechado, mes_uso_ref: mesAtualP, vend_lista: vendLista, gerot_fil: GF, liga_fil: ligaFil,
      regra: 'usa = 3+ perguntas no periodo; universo = vendedores com meta no GEROT; equipe pela Gestao de Equipe',
      total: { vendedores: V.length, usam: V.filter((x) => x.usa).length },
      por_filial: agrega((v) => v.filial), por_gerente: agrega((v) => `${v.filial} · ${v.gerente}`), por_supervisor: porSup,
      nao_usam: V.filter((x) => !x.usa).sort((a, b) => (a.pct_meta ?? 0) - (b.pct_meta ?? 0)).map((x) => ({ filial: x.filial, rca: x.rca, nome: x.nome, supervisor: x.supervisor, liberado: x.liberado, msgs: x.msgs, pct_meta: x.pct_meta, pct_pos: x.pct_pos })) };
  } catch (e) { adocao = { erro: String(e && e.message || e).slice(0, 160) }; }
  // ===== PLANO DE ACAO DO SUPERVISOR NO CEVEN (29/11/2026, Vitorio: "impor ele fazer o check no final do dia com as duas primeiras performances
  // e obrigar fazer plano de acao e vamos monitorar... colocamos o plano no proprio CEVEN"). Fonte: /api/gerente/supervisor/action-plans (plano_acao_dia).
  let planos = null;
  try {
    const PR = await todos(db, 'SELECT filial, json FROM plano_acao_dia WHERE data_ref = (SELECT MAX(data_ref) FROM plano_acao_dia)');
    const A = []; for (const r of PR) { let j = []; try { j = JSON.parse(r.json); } catch (e) {} for (const x of (Array.isArray(j) ? j : (j.items || j.data || []))) A.push({ ...x, filial: r.filial }); }
    const hojeS = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), d7 = new Date(Date.now() - 3 * 3600e3 - 7 * 864e5).toISOString().slice(0, 10);
    const M = new Map(); for (const x of A) { const k = `${x.filial} · ${String(x.supervisor_name || '?').replace(/^CLT\s*-\s*/i, '')}`; if (!M.has(k)) M.set(k, []); M.get(k).push(x); }
    const loc = (x) => new Date(Date.parse(x.created_at) - 3 * 3600e3).toISOString().slice(0, 10);
    planos = { total: A.length, atrasados: A.filter((x) => x.status !== 'completed' && x.overdue).length, concluidos: A.filter((x) => x.status === 'completed').length,
      semana: A.filter((x) => loc(x) >= d7).length, hoje: A.filter((x) => loc(x) === hojeS).length, da_vespertina: A.filter((x) => x.source === 'vespertina').length,
      por_supervisor: [...M].map(([k, L]) => ({ chave: k, total: L.length, semana: L.filter((x) => loc(x) >= d7).length, atrasados: L.filter((x) => x.status !== 'completed' && x.overdue).length, concluidos: L.filter((x) => x.status === 'completed').length, ultimo: L.map(loc).sort().at(-1) || null })).sort((a, b) => b.atrasados - a.atrasados) };
  } catch (e) { planos = { erro: String(e && e.message || e).slice(0, 160) }; }
  // ===== COMECOU O JOGO: EFETIVIDADE (29/11/2026, Vitorio: "precisamos monitorar se esta sendo efetivo")
  // Por dia: quantos receberam, quantos escreveram ao Jota depois, e se os CLIENTES CITADOS compraram (pedido no Clube) no dia e em 7 dias,
  // contra os OUTROS clientes da mesma rota (mesmo vendedor, mesmo dia) que nao foram citados. Se citado nao compra mais que o resto, nao funciona.
  let jogo = null;
  try {
    const EV = await todos(db, "SELECT dia, celular, filial, rca, status, texto, em FROM jogo_envios WHERE dia >= date('now', '-3 hours', ?) ORDER BY dia", '-' + Math.max(1, dias) + ' days');
    const porDia = new Map();
    for (const e of EV) {
      const o = porDia.get(e.dia) || { dia: e.dia, enviados: 0, responderam: 0, citados: 0, cit_dia: 0, cit_7d: 0, outros: 0, out_dia: 0 }; porDia.set(e.dia, o);
      if (e.status !== 'ENVIADO') continue; o.enviados++;
      if ((await todos(db, "SELECT 1 FROM bot_msgs WHERE celular = ? AND direcao = 'in' AND quando >= ? LIMIT 1", e.celular, e.em)).length) o.responderam++;
      const cit = [...String(e.texto || '').matchAll(/\(#(\d+)\)/g)].map((m) => m[1]);
      const comp = new Set((await todos(db, "SELECT DISTINCT cliente FROM clube_pedido WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND dia = ?", e.filial, Number(e.rca), e.dia)).map((x) => String(x.cliente)));
      const comp7 = new Set((await todos(db, "SELECT DISTINCT cliente FROM clube_pedido WHERE filial = ? AND CAST(rca AS INTEGER) = ? AND dia >= ? AND dia <= date(?, '+7 days')", e.filial, Number(e.rca), e.dia, e.dia)).map((x) => String(x.cliente)));
      o.citados += cit.length; o.cit_dia += cit.filter((c) => comp.has(c)).length; o.cit_7d += cit.filter((c) => comp7.has(c)).length;
      const rota = (await todos(db, 'SELECT cliente FROM rota_planejada WHERE dia = ? AND filial = ? AND CAST(rca AS INTEGER) = ?', e.dia, e.filial, Number(e.rca))).map((x) => String(x.cliente)).filter((c) => !cit.includes(c));
      o.outros += rota.length; o.out_dia += rota.filter((c) => comp.has(c)).length;
    }
    jogo = { regra: 'citado = cliente na mensagem; compra = pedido no Clube do mesmo vendedor; outros = demais clientes da rota do dia', dias: [...porDia.values()] };
  } catch (e) { jogo = { erro: String(e && e.message || e).slice(0, 160) }; }
  // ===== MONITOR.IA: avisos e respostas dos supervisores (so no painel; Vitorio 29/11: "primeiro tratamos direto com os supervisores")
  let monitor = null;
  try {
    const E = await todos(db, "SELECT dia, filial, sup_nome, tipo, rca, vendedor, status, resolvido_em, tratativa, tratativa_em FROM monitoria_eventos WHERE dia >= date('now', '-3 hours', ?) ORDER BY dia DESC", '-' + Math.max(1, dias) + ' days');
    const M = new Map(); for (const e of E) { const k = `${e.filial} · ${e.sup_nome || 'Sem supervisor'}`; if (!M.has(k)) M.set(k, []); M.get(k).push(e); }
    monitor = { avisos: E.length, por_supervisor: [...M].map(([k, L]) => ({ chave: k, avisos: L.length, enviados: L.filter((e) => e.status === 'ENVIADO').length, respondeu: L.filter((e) => e.tratativa).length, resolvidos: L.filter((e) => e.resolvido_em).length,
      ultima_resposta: (L.find((e) => e.tratativa) || {}).tratativa || null })).sort((a, b) => b.avisos - a.avisos) };
  } catch (e) { monitor = { erro: String(e && e.message || e).slice(0, 160) }; }
  return J({ dias, gerado_em: new Date().toISOString(),
    resumo: { msgs_in: porDia.reduce((s, x) => s + x.entrada, 0), msgs_out: porDia.reduce((s, x) => s + x.saida, 0), pessoas: new Set(contatos.filter((c) => c.msgs > 0).map((c) => c.celular)).size,
      liberados: contatos.length, ativos7: porFilial.reduce((s, x) => s + x.ativos7, 0), ajudou_sim: q.ajudou_sim || 0, ajudou_nao: q.ajudou_nao || 0, nota_media: q.nota_media, notas: q.notas || 0, respostas: q.respostas || 0, sem_resposta: semResposta },
    por_dia: porDia, por_hora: porHora, por_papel: porPapel, por_filial: porFilial, tipos, temas: [...temas].map(([tema, n]) => ({ tema, n })).concat([{ tema: 'Outros', n: outros }]).sort((a, b) => b.n - a.n),
    top_perguntas: topPerguntas, perguntas_raras: raras, cota, sugestoes: notas.map((x) => String(x.texto || '').slice(0, 220)), impacto, comportamento, dinheiro, adocao, monitor, jogo, planos });
}
