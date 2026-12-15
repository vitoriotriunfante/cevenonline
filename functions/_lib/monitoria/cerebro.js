// =========================================================================
// FICHA: functions/_lib/monitoria/cerebro.js   (08/12/2026 — o CEREBRO do MONITOR.IA, em modo SO MONITORAR: nao envia nada)
// DECISOES DO VITORIO (08/12/2026):
//   - persegue a CADEIA inteira: visita -> conversao -> positivacao -> faturamento; mostra onde a cadeia quebra em cada vendedor;
//   - "problema" = NOTA SOMADA de 3 criterios por sinal: (a) fora do normal DELE, (b) pior que os COLEGAS (mesma filial, varejo),
//     (c) REPETICAO (o mesmo sinal em 2+ dos ultimos 5 dias trabalhados). "1 devolucao nao e problema": sinal isolado nao pontua;
//   - quem recebe (quando ligar o envio): o VENDEDOR; o SUPERVISOR se for repetitivo; o GERENTE se o supervisor nao agiu (persistiu 3+ dias);
//   - incentivo ADAPTAVEL (nao engessado): a proposta muda conforme o elo que quebrou (ex.: faltam N pedidos para voltar ao seu normal; o cliente X
//     costuma comprar R$ Y quando compra);
//   - hoje so MONITORA: grava a leitura e a 1a hora em que "teria alertado" (cerebro_dia) para medir a pontaria no fim do dia.
// FONTES (so D1, so leitura, nada estimado): normal = fato_visita dos ultimos 20 dias trabalhados; ao vivo = ceven_api_rota (rota do dia),
//   clube_checkin (entrada/saida), clube_pedido (pedido com hora), clube_justificativa; devolucao = ceven_api_devolucoes (Partner);
//   mes = gerot_vendedor_mes; equipe = Gestao de Equipe (oculto fora; so varejo).
// CONVERSAO (Vitorio, 08/12): na cadeia do dia o denominador e a ROTA PLANEJADA ("eu conto VISITAS que deveriam ser feitas").
// =========================================================================
import R from '../../../public/regras.js';

const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const horaSP = () => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':'); return Number(p[0]) + Number(p[1]) / 60; };
const todos = async (db, sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (e) { return []; } };
const hDe = (s) => { const m = /(\d{2}):(\d{2})/.exec(String(s || '').slice(11)); return m ? Number(m[1]) + Number(m[2]) / 60 : null; };
const minEntre = (a, b) => { const x = Date.parse(String(a).replace(' ', 'T')), y = Date.parse(String(b).replace(' ', 'T')); return isNaN(x) || isNaN(y) ? null : (y - x) / 60000; };
const pct = (a, b) => (b ? (a / b) * 100 : null);
const r1 = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 10) / 10);
const quartil = (arr, q) => { const a = arr.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (!a.length) return null; return a[Math.min(a.length - 1, Math.floor(q * (a.length - 1) + 0.5))]; };
const curto = (n) => String(n || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).split(' ').filter((w) => !/^(De|Da|Do|Dos|Das|E)$/.test(w)).slice(0, 2).join(' ');
const DDL = `CREATE TABLE IF NOT EXISTS cerebro_dia (dia TEXT NOT NULL, filial TEXT NOT NULL, rca TEXT NOT NULL, nome TEXT, sup TEXT, nota INTEGER,
  leitura_json TEXT, hash TEXT, em TEXT, primeiro_alerta_em TEXT, primeiro_motivo TEXT, destino TEXT, toques_vend INTEGER, toques_sup INTEGER, toques_ger INTEGER, ultimo_toque_em TEXT, nivel TEXT, PRIMARY KEY (dia, filial, rca))`;
const LIMIAR = 4;   // nota a partir da qual o cerebro "teria alertado"

// dias trabalhados anteriores (seg-sab com rota)
async function diasBase(db, filial, hoje, n = 20) {
  return (await todos(db, "SELECT DISTINCT dia FROM fato_visita WHERE filial = ? AND dia >= date(?, '-60 days') AND dia < ? AND planejada = 1 ORDER BY dia DESC LIMIT ?", filial, hoje, hoje, n)).map((x) => x.dia);
}

export async function rodaCerebro(env, { filial, grava = true } = {}) {
  const db = env.DB, hoje = hojeSP(), agoraH = horaSP(), mes = hoje.slice(0, 7);
  const F = String(filial || '').toUpperCase().slice(0, 3);
  if (!F) return { erro: 'filial obrigatoria' };
  // ---- equipe (Gestao): varejo, sem oculto
  let eq = new Map();
  try {
    const c = JSON.parse(((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()) || {}).conteudo_json || '{}');
    for (const [k, L] of Object.entries(c.filiais || {})) if (k.split('_')[0].toUpperCase() === F) for (const v of L || []) if (v && v.mostra !== false && R.ehVarejo(v.canal)) eq.set(String(Number(v.rca)), v);
  } catch (e) { /* sem Gestao */ }
  if (!eq.size) return { filial: F, vendedores: 0, aviso: 'sem equipe de varejo na Gestao' };
  // ---- normal: ultimos 20 dias trabalhados
  const D = await diasBase(db, F, hoje, 20);
  if (!D.length) return { filial: F, aviso: 'sem historico' };
  const d0 = D[D.length - 1];
  const H = await todos(db, `SELECT dia, rca, CAST(substr(checkin, 12, 2) AS INTEGER) h, COUNT(*) vis, SUM(converteu) conv, SUM(CASE WHEN dur_min IS NOT NULL AND dur_min <= 3 THEN 1 ELSE 0 END) curtas
    FROM fato_visita WHERE filial = ? AND dia >= ? AND dia < ? AND visitou = 1 AND checkin IS NOT NULL GROUP BY 1, 2, 3`, F, d0, hoje);
  const HD = await todos(db, `SELECT dia, rca, SUM(planejada) plan, SUM(CASE WHEN planejada = 1 AND converteu = 1 THEN 1 ELSE 0 END) convp, SUM(visitou) vis, SUM(CASE WHEN visitou = 1 AND converteu = 1 THEN 1 ELSE 0 END) convv,
    SUM(converteu) ped, MIN(checkin) prim, SUM(CASE WHEN dur_min IS NOT NULL AND dur_min <= 3 AND visitou = 1 THEN 1 ELSE 0 END) curtas FROM fato_visita WHERE filial = ? AND dia >= ? AND dia < ? GROUP BY 1, 2`, F, d0, hoje);
  // cliente x vendedor: em quantas vezes que esteve na rota (ou foi visitado) comprou, e o ticket quando compra (toda a fato_visita, ate 60 dias)
  const CL = await todos(db, `SELECT rca, cliente, COUNT(*) v, SUM(converteu) c, AVG(CASE WHEN converteu = 1 THEN COALESCE(NULLIF(valor_clube, 0), NULLIF(valor_ceven, 0)) END) tk, MAX(dias_sem_compra) dsc
    FROM fato_visita WHERE filial = ? AND dia >= date(?, '-60 days') AND dia < ? GROUP BY 1, 2`, F, hoje, hoje);
  // ---- ao vivo (hoje)
  const RO = await todos(db, 'SELECT CAST(vendedor_id AS TEXT) rca, CAST(codigo_cliente AS TEXT) cli, MAX(data_ultima_compra) ult, MAX(fantasia) nome, MAX(cnpj) cnpj FROM ceven_api_rota WHERE dia = ? AND filial = ? GROUP BY 1, 2', hoje, F);
  const CK = await todos(db, "SELECT CAST(rca AS TEXT) rca, CAST(cliente AS TEXT) cli, MIN(CASE WHEN tipo = 'CHECKIN' THEN data_hora END) ci, MAX(CASE WHEN tipo = 'CHECKOUT' THEN data_hora END) co, MAX(COALESCE(NULLIF(fantasia, ''), razao)) nome FROM clube_checkin WHERE dia = ? AND filial = ? GROUP BY 1, 2", hoje, F);
  const PE = await todos(db, 'SELECT CAST(rca AS TEXT) rca, CAST(cliente AS TEXT) cli, MIN(data_inicial) h, SUM(total) v FROM clube_pedido WHERE dia = ? AND filial = ? GROUP BY 1, 2', hoje, F);
  const JU = await todos(db, 'SELECT CAST(rca AS TEXT) rca, CAST(cliente AS TEXT) cli, MAX(motivo) m, MAX(dias_sem_comprar) dsc FROM clube_justificativa WHERE dia = ? AND filial = ? GROUP BY 1, 2', hoje, F);
  const DV = await todos(db, 'SELECT CAST(CAST(vendedor_id AS INTEGER) AS TEXT) rca, codigo_cliente cli, valor_total v, nao_pediu np FROM ceven_api_devolucoes WHERE filial = ? AND dia >= ? AND valor_total > 0', F, mes + '-01');
  const GE = await todos(db, 'SELECT CAST(CAST(rca AS INTEGER) AS TEXT) rca, SUM(fat_liq) fat, SUM(meta) meta, SUM(carteira) cart, SUM(pos) pos, SUM(meta_pos) mpos FROM gerot_vendedor_mes WHERE mes = ? AND filial = ? GROUP BY 1', mes, F);
  // RITMO DE COMPRA (08/12/2026, preditivo): para cada cliente da rota de hoje, as datas de pedido do historico (Partner, desde mai-ago/2026).
  // Intervalo mediano entre compras = o ciclo dele; se os dias desde a ultima compra ja passaram do ciclo (e nao mais que 2,5x, senao e outro caso),
  // a compra "vence" hoje: entra primeiro na lista de clientes a salvar. So historico real; menos de 3 pedidos = sem ritmo.
  let RIT = new Map();
  try {
    const RP = await todos(db, `SELECT r.cli, GROUP_CONCAT(DISTINCT h.dia) ds, ROUND(AVG(h.valor)) tk FROM (SELECT DISTINCT CAST(codigo_cliente AS TEXT) cli, cnpj FROM ceven_api_rota WHERE dia = ? AND filial = ? AND cnpj IS NOT NULL) r
      JOIN cliente_pedido_hist h ON h.filial = ? AND h.cnpj = r.cnpj AND h.dia < ? AND h.dia >= date(?, '-210 days') GROUP BY 1`, hoje, F, F, hoje, hoje);
    const t0 = Date.parse(hoje + 'T12:00:00Z');
    for (const r of RP) {
      const ds = String(r.ds || '').split(',').filter(Boolean).sort();
      if (ds.length < 3) continue;
      const iv = []; for (let i = 1; i < ds.length; i++) iv.push((Date.parse(ds[i] + 'T12:00:00Z') - Date.parse(ds[i - 1] + 'T12:00:00Z')) / 864e5);
      iv.sort((a, b) => a - b);
      const ciclo = iv[Math.floor(iv.length / 2)];
      const desde = Math.round((t0 - Date.parse(ds.at(-1) + 'T12:00:00Z')) / 864e5);
      RIT.set(String(Number(r.cli)), { ciclo: Math.round(ciclo), desde, pedidos: ds.length, tk: Number(r.tk) || null, vence: ciclo > 0 && desde >= ciclo && desde <= ciclo * 2.5 });
    }
  } catch (e) { RIT = new Map(); }
  // JUSTIFICATIVAS SEGUIDAS (09/12/2026, Vitorio: "nao abro mao da visita... se tem justificativas seguidas do mesmo cliente preciso saber"):
  // dias com justificativa (fora 'PEDIDO A DIGITAR') nos ultimos 60 dias, por cliente; conta so os dias DEPOIS da ultima compra (data da rota do CEVEN).
  let JSEG = new Map();
  try {
    const JS = await todos(db, "SELECT CAST(cliente AS TEXT) cli, GROUP_CONCAT(DISTINCT dia) ds FROM clube_justificativa WHERE filial = ? AND dia >= date(?, '-60 days') AND dia < ? AND motivo <> 'PEDIDO A DIGITAR' GROUP BY 1", F, hoje, hoje);
    JSEG = new Map(JS.map((r) => [String(Number(r.cli)), String(r.ds || '').split(',').filter(Boolean)]));
  } catch (e) { JSEG = new Map(); }
  const seguidas = (cli, ult) => { const ds = JSEG.get(String(Number(cli))) || []; const u = String(ult || '').slice(0, 10); return ds.filter((d) => !u || d > u).length; };
  const k = (x) => String(Number(x));
  const by = (A, f) => { const M = new Map(); for (const x of A) { const key = f(x); (M.get(key) || M.set(key, []).get(key)).push(x); } return M; };
  const Hm = by(H, (x) => k(x.rca)), HDm = by(HD, (x) => k(x.rca)), CLm = by(CL, (x) => k(x.rca));
  const ROm = by(RO, (x) => k(x.rca)), CKm = by(CK, (x) => k(x.rca)), PEm = by(PE, (x) => k(x.rca)), JUm = by(JU, (x) => k(x.rca)), DVm = by(DV, (x) => k(x.rca));
  const GEm = new Map(GE.map((x) => [k(x.rca), x]));
  // dias uteis do mes (para o ritmo da positivacao/faturamento: fracao do mes que ja passou, sem projetar)
  let du = null; try { const { diasUteisMes } = await import('../jota/respostas/gestao.js'); du = diasUteisMes(); } catch (e) { du = null; }
  const fracMes = du && du.tot ? Math.min(1, (du.pass || 0) / du.tot) : null;

  // ---- 1a passada: metricas de cada vendedor
  const V = [];
  for (const [rca, g] of eq) {
    const hd = (HDm.get(rca) || []).filter((x) => Number(x.plan) > 0);
    const diasTrab = hd.length;
    const rota = ROm.get(rca) || [];
    const ck = (CKm.get(rca) || []).filter((x) => x.ci);
    const ped = PEm.get(rca) || [], ju = JUm.get(rca) || [];
    if (!rota.length && !ck.length && !ped.length) continue;   // sem rota e sem atividade hoje: fora
    // normal por hora: visitas acumuladas ate agora, media dos dias trabalhados
    const hh = Hm.get(rca) || [];
    const visAteAgoraHist = diasTrab ? hh.filter((x) => x.h != null && x.h < agoraH).reduce((a, x) => a + Number(x.vis), 0) / diasTrab : null;
    const visDiaHist = diasTrab ? hd.reduce((a, x) => a + Number(x.vis), 0) / diasTrab : null;
    const convVisNormal = pct(hd.reduce((a, x) => a + Number(x.convv), 0), hd.reduce((a, x) => a + Number(x.vis), 0));
    const convPlanNormal = pct(hd.reduce((a, x) => a + Number(x.convp), 0), hd.reduce((a, x) => a + Number(x.plan), 0));
    const curtasNormal = pct(hd.reduce((a, x) => a + Number(x.curtas), 0), hd.reduce((a, x) => a + Number(x.vis), 0));
    const prims = hd.map((x) => hDe(x.prim)).filter((x) => x != null).sort((a, b) => a - b);
    const primNormal = prims.length ? prims[Math.floor(prims.length / 2)] : null;
    // hoje
    const cliPed = new Set(ped.map((x) => String(x.cli)));
    const visHoje = ck.length;
    const convHoje = ck.filter((x) => cliPed.has(String(x.cli))).length;
    const curtasHoje = ck.filter((x) => { const m = x.co ? minEntre(x.ci, x.co) : null; return m != null && m >= 0 && m <= 3; }).length;
    const prim = ck.map((x) => hDe(x.ci)).filter((x) => x != null).sort((a, b) => a - b)[0] ?? null;
    const histCli = new Map((CLm.get(rca) || []).map((x) => [String(x.cliente), x]));
    const jusEmComprador = ju.filter((x) => { const h = histCli.get(String(x.cli)); return h && Number(h.v) >= 2 && Number(h.c) / Number(h.v) >= 0.5 && !cliPed.has(String(x.cli)); });
    const dv = DVm.get(rca) || [];
    const dvCli = by(dv, (x) => String(x.cli));
    const dvRepete = [...dvCli.values()].filter((L) => L.length >= 2).length;
    const ge = GEm.get(rca) || {};
    // repeticao: nos ultimos 5 dias trabalhados, quantos tiveram o mesmo sinal (mesma regra contra o normal dele)
    const ult5 = hd.slice().sort((a, b) => (a.dia < b.dia ? 1 : -1)).slice(0, 5);
    const rep = {
      conversao: ult5.filter((x) => Number(x.vis) >= 4 && convVisNormal != null && pct(Number(x.convv), Number(x.vis)) < convVisNormal - 15).length,
      curtas: ult5.filter((x) => Number(x.curtas) >= 3).length,
      sem_pedido: ult5.filter((x) => Number(x.vis) >= 5 && Number(x.ped) === 0).length,
      inicio: ult5.filter((x) => primNormal != null && hDe(x.prim) != null && hDe(x.prim) > primNormal + 1).length,
      cobertura: ult5.filter((x) => Number(x.plan) > 0 && Number(x.vis) / Number(x.plan) < 0.6).length,
    };
    V.push({ rca, g, diasTrab, rota, ck, ped, ju, histCli, cliPed, visHoje, convHoje, curtasHoje, prim, jusEmComprador, dv, dvRepete, ge, rep,
      visAteAgoraHist, visDiaHist, convVisNormal, convPlanNormal, curtasNormal, primNormal,
      ritmoRatio: visAteAgoraHist ? visHoje / visAteAgoraHist : null,
      convVisHoje: visHoje >= 4 ? pct(convHoje, visHoje) : null,
      curtasPct: visHoje ? pct(curtasHoje, visHoje) : null,
      dvValor: dv.reduce((a, x) => a + (Number(x.v) || 0), 0), dvNp: dv.filter((x) => Number(x.np) === 1).length,
      posPct: Number(ge.mpos) > 0 ? pct(Number(ge.pos) || 0, Number(ge.mpos)) : null,
      fatPct: Number(ge.meta) > 0 ? pct((Number(ge.fat) || 0) + (Number(ge.cart) || 0), Number(ge.meta)) : null });
  }
  // ---- colegas (mesma filial, varejo): quartis de hoje
  const Q = {
    ritmo: quartil(V.map((x) => x.ritmoRatio), 0.25),
    conv: quartil(V.map((x) => x.convVisHoje), 0.25),
    curtas: quartil(V.map((x) => x.curtasPct), 0.75),
    jus: quartil(V.map((x) => x.jusEmComprador.length), 0.75),
    dv: quartil(V.map((x) => x.dvValor), 0.9),
    convMed: quartil(V.map((x) => x.convVisHoje), 0.5),
  };
  // ---- ESCADA (08/12/2026, Vitorio: "primeiro temos que falar com o vendedor... 1, 2, 3 vezes... se nao fizer vai para o supervisor... mesma coisa com o gerente")
  //   estado de hoje e dos dias anteriores em que o vendedor TERMINOU em risco (dia bom zera a escada)
  try { for (const c of ['toques_vend INTEGER', 'toques_sup INTEGER', 'toques_ger INTEGER', 'ultimo_toque_em TEXT', 'nivel TEXT']) { try { await db.prepare('ALTER TABLE cerebro_dia ADD COLUMN ' + c).run(); } catch (e) { /* ja existe */ } } } catch (e) { /* sem tabela ainda */ }
  const EST = new Map();
  for (const r of await todos(db, "SELECT dia, rca, nota, COALESCE(toques_vend, 0) tv, COALESCE(toques_sup, 0) ts, COALESCE(toques_ger, 0) tg, ultimo_toque_em u FROM cerebro_dia WHERE filial = ? AND dia >= date(?, '-6 days') ORDER BY dia DESC", F, hoje)) {
    const k0 = String(Number(r.rca)), e = EST.get(k0) || { tv: 0, ts: 0, tg: 0, ult: null, corta: false, tvHoje: 0, tsHoje: 0, tgHoje: 0 };
    if (r.dia === hoje) { e.tvHoje = r.tv; e.tsHoje = r.ts; e.tgHoje = r.tg; e.ult = r.u; e.tv += r.tv; e.ts += r.ts; e.tg += r.tg; }
    else if (!e.corta) { if (Number(r.nota) >= LIMIAR) { e.tv += r.tv; e.ts += r.ts; e.tg += r.tg; if (!e.ult) e.ult = r.u; } else e.corta = true; }
    EST.set(k0, e);
  }
  const MAX_VEND = 3, MAX_SUP = 2;
  // JANELAS (08/12/2026, Vitorio: "nao adianta mandar mensagem a noite... concentrar 80% dos alertas ate as 13:00"), pela hora LOCAL da filial (TCG, MCD e TCA = 1 h a menos):
  //   antes das 8h: so le · 8h-13h: JANELA PRINCIPAL (toda nota de risco, 60 min entre toques, ate 2 toques por pessoa) ·
  //   13h-16h: so o grave ou o de nota alta (6+), 90 min entre toques, 1 toque por pessoa · depois das 16h: nada sai (a rota acabou; o que ficou vai para o dia seguinte).
  const horaLocal = agoraH - (['TCG', 'MCD', 'TCA'].includes(F) ? 1 : 0);
  const janela = horaLocal < 8 ? 'antes' : horaLocal < 13 ? 'manha' : horaLocal < 16 ? 'tarde' : 'encerrada';
  const INTERVALO_MIN = janela === 'manha' ? 60 : 90, MAX_TOQUES_DIA = janela === 'manha' ? 2 : 1;
  // ---- 2a passada: sinais, nota, cadeia, acao
  const out = [];
  for (const x of V) {
    const S = [];
    const sinal = (id, nome, crit, detalhe) => { const n = crit.filter(Boolean).length; if (n >= 2) S.push({ id, nome, pontos: n, criterios: { normal: !!crit[0], colegas: !!crit[1], repeticao: !!crit[2] }, detalhe }); };
    // S1 ritmo de visitas
    if (x.visAteAgoraHist != null && x.visAteAgoraHist >= 3) sinal('ritmo', 'Ritmo de visitas abaixo', [x.ritmoRatio < 0.6, Q.ritmo != null && x.ritmoRatio <= Q.ritmo, x.rep.cobertura >= 2],
      `${x.visHoje} visitas até agora; o normal dele a esta hora é ${r1(x.visAteAgoraHist)}`);
    // S2 conversao das visitas de hoje
    if (x.convVisHoje != null && x.convVisNormal != null) sinal('conversao', 'Visita não vira pedido', [x.convVisHoje < x.convVisNormal - 15, Q.conv != null && x.convVisHoje <= Q.conv, x.rep.conversao >= 2],
      `${x.convHoje} pedido${x.convHoje === 1 ? '' : 's'} em ${x.visHoje} visitas (${r1(x.convVisHoje)}%); normal dele ${r1(x.convVisNormal)}%, mediana da filial hoje ${r1(Q.convMed)}%`);
    // S3 visitas relampago (0 a 3 min)
    if (x.curtasHoje >= 3) sinal('curtas', 'Visitas relâmpago (0 a 3 min)', [x.curtasNormal != null && x.curtasPct > x.curtasNormal + 20, Q.curtas != null && x.curtasPct > Q.curtas, x.rep.curtas >= 2],
      `${x.curtasHoje} de ${x.visHoje} visitas com até 3 min (${r1(x.curtasPct)}%); normal dele ${r1(x.curtasNormal)}%`);
    // S4 muitos check-ins e nenhum pedido
    if (x.visHoje >= 5 && x.convHoje === 0) sinal('sem_pedido', 'Visitando e não vendendo', [x.convVisNormal != null && x.convVisNormal >= 20, (Q.convMed || 0) >= 20, x.rep.sem_pedido >= 2],
      `${x.visHoje} check-ins hoje e nenhum pedido; normal dele ${r1(x.convVisNormal)}% de conversão`);
    // S5 inicio tardio
    if (x.primNormal != null && agoraH > x.primNormal + 1) {
      const atraso = x.prim == null ? agoraH - x.primNormal : x.prim - x.primNormal;
      if (atraso > 1) sinal('inicio', x.prim == null ? 'Ainda não começou a rota' : 'Começou tarde', [true, x.prim == null || (Q.ritmo != null && x.ritmoRatio <= Q.ritmo), x.rep.inicio >= 2],
        x.prim == null ? `sem check-in até agora; costuma começar ${Math.floor(x.primNormal)}h${String(Math.round((x.primNormal % 1) * 60)).padStart(2, '0')}` : `1º check-in ${Math.floor(x.prim)}h${String(Math.round((x.prim % 1) * 60)).padStart(2, '0')}; costuma ${Math.floor(x.primNormal)}h${String(Math.round((x.primNormal % 1) * 60)).padStart(2, '0')}`);
    }
    // S6 justificativa em cliente que costuma comprar
    if (x.jusEmComprador.length >= 2) sinal('justifica_comprador', 'Justificou cliente que compra', [true, Q.jus != null && x.jusEmComprador.length >= Q.jus, x.jusEmComprador.length >= 3],
      `${x.jusEmComprador.length} justificativas em clientes que compram em metade ou mais das visitas`);
    // S7 devolucao: 1 nota NAO e problema (Vitorio); so pontua com volume, valor alto na filial ou repeticao
    if (x.dv.length >= 3 || x.dvNp >= 2) sinal('devolucao', 'Devolução acima do normal', [x.dv.length >= 3, Q.dv != null && x.dvValor >= Q.dv && x.dvValor > 0, x.dvRepete >= 1 || x.dvNp >= 2],
      `${x.dv.length} notas no mês (R$ ${Math.round(x.dvValor).toLocaleString('pt-BR')}), ${x.dvNp} "cliente não pediu", ${x.dvRepete} cliente(s) com 2+ notas`);
    const nota = S.reduce((a, s) => a + s.pontos, 0);
    // cadeia: visita -> conversao -> positivacao -> faturamento (o 1o elo vermelho e onde quebra)
    const cad = [
      { elo: 'visita', ok: x.ritmoRatio == null ? null : x.ritmoRatio >= 0.8, txt: x.visAteAgoraHist ? `${x.visHoje} de ~${r1(x.visAteAgoraHist)} esperadas a esta hora` : `${x.visHoje} visitas` },
      { elo: 'conversão', ok: x.convVisHoje == null ? null : x.convVisHoje >= (x.convVisNormal ?? 0) - 10, txt: x.convVisHoje == null ? 'poucas visitas ainda' : `${r1(x.convVisHoje)}% (normal ${r1(x.convVisNormal)}%)` },
      { elo: 'positivação', ok: x.posPct == null || fracMes == null ? null : x.posPct >= fracMes * 100 - 10, txt: x.posPct == null ? 'sem meta' : `${r1(x.posPct)}% da meta${fracMes != null ? ` (mês ${r1(fracMes * 100)}% passado)` : ''}` },
      { elo: 'faturamento', ok: x.fatPct == null || fracMes == null ? null : x.fatPct >= fracMes * 100 - 10, txt: x.fatPct == null ? 'sem meta' : `${r1(x.fatPct)}% da meta (fat.+carteira)` },
    ];
    const quebra = (cad.find((c) => c.ok === false) || {}).elo || null;
    // clientes a salvar: da rota de hoje, ainda sem visita, que mais compram com ele (historico real)
    const visitados = new Set(x.ck.map((c) => String(c.cli)));
    // ordem: primeiro quem tem a compra vencendo hoje pelo proprio ciclo (preditivo), depois quem mais compra quando visitado
    const salvar = x.rota.filter((c) => !visitados.has(String(c.cli))).map((c) => { const h = x.histCli.get(String(c.cli)) || {}; const p = Number(h.v) ? Number(h.c) / Number(h.v) : null; const rt = RIT.get(k(c.cli)) || null; const tk = Number(h.tk) || (rt && rt.tk) || null; return { cli: String(c.cli), nome: c.nome || null, cnpj: c.cnpj ? String(c.cnpj).replace(/\D/g, '') : null, prob: p, tk, valor: (p != null && tk ? p * tk : 0), dsc: h.dsc ?? (rt ? rt.desde : null), rt }; })
      .filter((c) => c.prob > 0 || (c.rt && c.rt.vence)).sort((a, b) => ((b.rt && b.rt.vence ? 1 : 0) - (a.rt && a.rt.vence ? 1 : 0)) || ((b.valor || (b.rt && b.rt.tk) || 0) - (a.valor || (a.rt && a.rt.tk) || 0)) || ((b.prob || 0) - (a.prob || 0))).slice(0, 3)
      .map((c) => ({ cliente: c.cli, nome: c.nome, cnpj: c.cnpj, compra_em_pct_das_visitas: c.prob != null ? r1(c.prob * 100) : null, ticket_medio: c.tk ? Math.round(c.tk) : null, dias_sem_compra: c.dsc,
        ciclo_dias: c.rt ? c.rt.ciclo : null, compra_vence_hoje: !!(c.rt && c.rt.vence) }));
    const dicaCli = (c) => !c ? '' : c.compra_vence_hoje ? `; o cliente #${c.cliente} compra a cada ~${c.ciclo_dias} dias e está há ${c.dias_sem_compra}${c.ticket_medio ? ` (ticket R$ ${c.ticket_medio})` : ''}` : c.compra_em_pct_das_visitas != null ? `; o cliente #${c.cliente} compra em ${c.compra_em_pct_das_visitas}% das vezes${c.ticket_medio ? ` (ticket R$ ${c.ticket_medio})` : ''}` : '';
    // incentivo adaptavel (conforme o elo que quebrou; so numero real)
    let incentivo = null;
    if (quebra === 'conversão' && x.convVisNormal != null && x.visHoje) { const falta = Math.max(1, Math.ceil((x.convVisNormal / 100) * x.visHoje - x.convHoje)); incentivo = `faltam ${falta} pedido${falta === 1 ? '' : 's'} para voltar ao seu normal de ${r1(x.convVisNormal)}% hoje${dicaCli(salvar[0])}`; }
    else if (quebra === 'visita' && x.visAteAgoraHist) incentivo = `mais ${Math.max(1, Math.ceil(x.visAteAgoraHist - x.visHoje))} visita(s) e você volta ao seu ritmo${salvar[0] ? `; comece pelo #${salvar[0].cliente}` : ''}`;
    else if (quebra === 'positivação' && Number(x.ge.mpos) > 0 && fracMes != null) incentivo = `faltam ${Math.max(0, Math.ceil(fracMes * Number(x.ge.mpos) - (Number(x.ge.pos) || 0)))} cliente(s) positivado(s) para ficar no ritmo do mês`;
    else if (!S.length && x.convVisHoje != null && x.convVisNormal != null && x.convVisHoje >= x.convVisNormal + 10) incentivo = `acima do próprio normal hoje (${r1(x.convVisHoje)}% x ${r1(x.convVisNormal)}%): reconhecer`;
    // ESCADA: o gerente senior da a chance a quem esta no campo antes de subir.
    //   1) VENDEDOR: ate 3 toques (no maximo 2 por dia, 2 h entre eles para dar tempo de reagir). Melhorou (nota abaixo do limiar) = escada zera e vira reconhecimento.
    //   2) SUPERVISOR: depois de 3 toques no vendedor sem melhora; 1 mensagem por supervisor com todos os vendedores dele nessa situacao; ate 2 toques.
    //   3) GERENTE: depois de 2 toques no supervisor sem melhora; 1 resumo por filial.
    //   Atalho (caso grave nao espera): ainda sem rota 2 h depois do horario dele, ou nota 9+, comeca no supervisor.
    const e0 = EST.get(x.rca) || { tv: 0, ts: 0, tg: 0, ult: null, tvHoje: 0, tsHoje: 0, tgHoje: 0 };
    const escada = { tv: e0.tvHoje, ts: e0.tsHoje, tg: e0.tgHoje, ult: e0.ult, nivel: null, toque_agora: false, total_vend: e0.tv, total_sup: e0.ts };
    let destino = null;
    if (nota >= LIMIAR) {
      const grave = nota >= 9 || (x.prim == null && x.primNormal != null && agoraH > x.primNormal + 2);
      const nivel = e0.ts >= MAX_SUP ? 'gerente' : (e0.tv >= MAX_VEND || grave) ? 'supervisor' : 'vendedor';
      const toquesHoje = nivel === 'vendedor' ? e0.tvHoje : nivel === 'supervisor' ? e0.tsHoje : e0.tgHoje;
      const naJanela = janela === 'manha' || (janela === 'tarde' && (grave || nota >= 6));
      const pode = naJanela && (!e0.ult || (Date.now() - Date.parse(e0.ult)) / 60000 >= INTERVALO_MIN) && (nivel === 'gerente' ? toquesHoje < 1 : toquesHoje < MAX_TOQUES_DIA);
      escada.janela = janela;
      escada.nivel = nivel;
      if (pode) { escada.toque_agora = true; escada.ult = new Date().toISOString(); if (nivel === 'vendedor') escada.tv++; else if (nivel === 'supervisor') escada.ts++; else escada.tg++; destino = nivel; }
      escada.proximo = nivel === 'vendedor' ? `toque ${e0.tv + (escada.toque_agora ? 1 : 0)} de ${MAX_VEND} no vendedor` : nivel === 'supervisor' ? `toque ${e0.ts + (escada.toque_agora ? 1 : 0)} de ${MAX_SUP} no supervisor` : 'gerente (resumo da filial)';
    } else if (e0.tv + e0.ts > 0) { escada.nivel = 'melhorou'; escada.proximo = 'melhorou depois do aviso: reconhecer'; if (!incentivo) incentivo = 'melhorou depois do aviso: reconhecer'; }
    const justifSeg = (x.rota || []).map((c) => ({ cliente: String(c.cli), vezes: seguidas(c.cli, c.ult) })).filter((c) => c.vezes >= 2).sort((a, b) => b.vezes - a.vezes);
    // 09/12/2026 (Vitorio: "pq nao disse quais os clientes? que hrs foi o check-in e check-out... quanto tempo sem venda? qual a justificativa? justificou ja quantas vezes?"):
    // cada visita de hoje, uma linha por cliente, na ordem do check-in.
    const rotaM = new Map((x.rota || []).map((c) => [k(c.cli), c]));
    const juM = new Map((x.ju || []).map((j) => [k(j.cli), j.m])), jdM = new Map((x.ju || []).map((j) => [k(j.cli), j.dsc]));
    const pedM = new Map((x.ped || []).map((p) => [k(p.cli), Number(p.v) || 0]));
    const hm = (s) => (s ? String(s).slice(11, 16) : null);
    const visitas = (x.ck || []).slice().sort((a, b) => String(a.ci).localeCompare(String(b.ci))).map((c) => {
      const kc = k(c.cli), r = rotaM.get(kc) || {}, rt = RIT.get(kc);
      const u = String(r.ult || '').slice(0, 10);
      const dsc = rt ? rt.desde : jdM.get(kc) != null ? Number(jdM.get(kc)) : (/^\d{4}-\d{2}-\d{2}$/.test(u) ? Math.round((Date.parse(hoje) - Date.parse(u)) / 864e5) : null);
      const m = c.co ? minEntre(c.ci, c.co) : null;
      return { cliente: kc, nome: r.nome || c.nome || null, ci: hm(c.ci), co: hm(c.co), min: m != null && m >= 0 ? Math.round(m) : null, vendeu: pedM.has(kc), valor: pedM.get(kc) || 0,
        motivo: juM.get(kc) || null, dias_sem_compra: dsc, seguidas: juM.get(kc) ? 1 + seguidas(c.cli, r.ult) : seguidas(c.cli, r.ult) };
    });
    out.push({ filial: F, rca: x.rca, nome: `${x.rca} - ${curto(x.g.nome)}`, sup: x.g.supervisor || null, grupo: x.g.grupo || null, nota, sinais: S, cadeia: cad, quebra, salvar, incentivo, destino, escada, justif_seguidas: justifSeg, visitas,
      hoje: { rota: x.rota.length, visitas: x.visHoje, pedidos: x.convHoje, curtas: x.curtasHoje, justificativas: x.ju.length },
      normal: { dias: x.diasTrab, visitas_dia: r1(x.visDiaHist), conv_visitas: r1(x.convVisNormal), conv_rota: r1(x.convPlanNormal), curtas_pct: r1(x.curtasNormal) } });
  }
  out.sort((a, b) => b.nota - a.nota);
  // ---- grava (so o que mudou) + 1a hora em que teria alertado
  if (grava && out.length) {
    try {
      await db.prepare(DDL).run();
      const agora = new Date().toISOString(), hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
      const st = [];
      for (const o of out) {
        const js = JSON.stringify(o), hash = (o.escada.toque_agora ? 'T' + agora : '') + String(js.length) + ':' + o.nota + ':' + o.sinais.map((s) => s.id + s.pontos).join(',') + ':' + o.hoje.visitas + ':' + o.hoje.pedidos;
        const alerta = o.nota >= LIMIAR;
        st.push(db.prepare(`INSERT INTO cerebro_dia (dia, filial, rca, nome, sup, nota, leitura_json, hash, em, primeiro_alerta_em, primeiro_motivo, destino, toques_vend, toques_sup, toques_ger, ultimo_toque_em, nivel) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT (dia, filial, rca) DO UPDATE SET nome = excluded.nome, sup = excluded.sup, nota = excluded.nota, leitura_json = excluded.leitura_json, hash = excluded.hash, em = excluded.em,
            primeiro_alerta_em = COALESCE(cerebro_dia.primeiro_alerta_em, excluded.primeiro_alerta_em), primeiro_motivo = COALESCE(cerebro_dia.primeiro_motivo, excluded.primeiro_motivo),
            destino = COALESCE(excluded.destino, cerebro_dia.destino), toques_vend = excluded.toques_vend, toques_sup = excluded.toques_sup, toques_ger = excluded.toques_ger,
            ultimo_toque_em = excluded.ultimo_toque_em, nivel = excluded.nivel
          WHERE cerebro_dia.hash IS NOT excluded.hash`)
          .bind(hoje, F, o.rca, o.nome, o.sup, o.nota, js, hash, agora, alerta ? hhmm : null, alerta ? o.sinais.map((s) => s.nome).join(' + ') : null, o.destino, o.escada.tv, o.escada.ts, o.escada.tg, o.escada.ult, o.escada.nivel));
      }
      for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    } catch (e) { return { filial: F, hoje, erro_gravar: String(e && e.message || e).slice(0, 200), vendedores: out }; }
  }
  return { filial: F, hoje, hora: r1(agoraH), dias_base: D.length, colegas: { ritmo_q1: r1(Q.ritmo), conv_q1: r1(Q.conv), conv_mediana: r1(Q.convMed), curtas_q3: r1(Q.curtas) }, limiar: LIMIAR, vendedores: out };
}

// PONTARIA: dos que o cerebro teria alertado no dia, quantos terminaram o dia abaixo do proprio normal (fato_visita final x normal dos 20 dias)
export async function avaliaCerebro(env, dia) {
  const db = env.DB;
  await db.prepare(DDL).run();
  const C = await todos(db, 'SELECT filial, rca, nota, primeiro_alerta_em FROM cerebro_dia WHERE dia = ?', dia);
  if (!C.length) return { dia, sem_dado: true };
  const res = { dia, alertados: { n: 0, terminaram_mal: 0 }, nao_alertados: { n: 0, terminaram_mal: 0 } };
  const porFil = by2(C, (x) => x.filial);
  for (const [F, L] of porFil) {
    const D = await diasBase(db, F, dia, 20); if (!D.length) continue;
    const N = await todos(db, 'SELECT rca, SUM(CASE WHEN planejada = 1 AND converteu = 1 THEN 1 ELSE 0 END) c, SUM(planejada) p FROM fato_visita WHERE filial = ? AND dia >= ? AND dia < ? GROUP BY 1', F, D[D.length - 1], dia);
    const T = await todos(db, 'SELECT rca, SUM(CASE WHEN planejada = 1 AND converteu = 1 THEN 1 ELSE 0 END) c, SUM(planejada) p FROM fato_visita WHERE filial = ? AND dia = ? GROUP BY 1', F, dia);
    const nm = new Map(N.map((x) => [String(Number(x.rca)), Number(x.p) ? Number(x.c) / Number(x.p) : null])), tm = new Map(T.map((x) => [String(Number(x.rca)), Number(x.p) ? Number(x.c) / Number(x.p) : null]));
    for (const x of L) {
      const n = nm.get(String(x.rca)), t = tm.get(String(x.rca)); if (n == null || t == null) continue;
      const g = x.primeiro_alerta_em ? res.alertados : res.nao_alertados; g.n++; if (t < n - 0.10) g.terminaram_mal++;
    }
  }
  const p = (g) => (g.n ? Math.round(g.terminaram_mal / g.n * 1000) / 10 : null);
  res.alertados.pct = p(res.alertados); res.nao_alertados.pct = p(res.nao_alertados);
  res.leitura = res.alertados.pct != null && res.nao_alertados.pct != null ? `dos que o cérebro apontou, ${res.alertados.pct}% terminaram o dia 10+ pontos abaixo do próprio normal; dos não apontados, ${res.nao_alertados.pct}%` : null;
  return res;
}
function by2(A, f) { const M = new Map(); for (const x of A) { const key = f(x); (M.get(key) || M.set(key, []).get(key)).push(x); } return M; }
