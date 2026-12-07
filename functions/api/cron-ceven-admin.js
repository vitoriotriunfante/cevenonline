// =========================================================================
// FICHA DO ARQUIVO: functions/api/cron-ceven-admin.js   (GET, chamado pelo worker-cron a cada 15 min, seg-sab 06h-20h)
// O QUE E: o CEVEN do ADMIN, so o que vem dele (Vitorio, 22/11/2026: "os RETs, compromissos e tags... ja tinha falado 5000 vezes que tinha que vir do admin").
//   - compromissos e RET dos supervisores: coletaSupervisores (ela mesma decide se e hora; grava supervisores_dia / supervisores_ret_detalhe)
//   - TAGs (clientes foco): 1x por dia, na 1a rodada depois das 06h, e de novo as 13h (cliente_focos; INSERT OR IGNORE; leitura completa tira o que saiu)
//   - GPS das visitas de hoje, pelo CEVEN de cada gerente (coletaGpsGerentes em functions/_lib/arvore_ceven.js -> ceven_gps_visita), 07h-20h: impedimento por GPS da Liga
// O resto do CEVEN continua bloqueado (functions/_middleware.js libera so estas rotas do admin e o roteiro do gerente).
// Chave: x-chave / ?chave= (jota_admin_token) ou MONITORIA_CRON_KEY do worker.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { coletaSupervisores } from '../_lib/supervisores_coleta.js';
import { cargaClientesFoco } from '../_lib/arvore_ceven.js';
import R from '../../public/regras.js';

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function onRequest({ request, env }) {
  const k = request.headers.get('x-chave') || new URL(request.url).searchParams.get('chave') || '';
  if (!(await chaveAdminOk(env, request)) && !(env.MONITORIA_CRON_KEY && k === env.MONITORIA_CRON_KEY)) return J({ erro: 'nao autorizado' }, 401);
  const u = new URL(request.url), forcar = u.searchParams.get('forcar') === '1', out = { em: new Date().toISOString() };
  // 22/11/2026 (revisao): cada parte e uma chamada propria do agendador (so=sup | tags | gps | dev); sem 'so' roda tudo (uso manual).
  //   As TAGs (120 paginas, minutos) juntas das outras estouravam o tempo e cortavam compromisso/GPS/devolucao.
  const so = u.searchParams.get('so') || '', quer = (x) => !so || so === x;
  const rel = R.relogioSP(), marca = rel.dia + (rel.h >= 13 ? 'T' : 'M');
  // 01/12/2026: FATURAMENTO DO CEVEN ADMIN (tela Filiais) junto do 'sup' (a cada 15 min, 06h-20h, sem mexer no agendador) ou ?so=fat
  if (quer('sup') || so === 'fat') { try { out.fat = await (await import('../_lib/arvore_ceven.js')).gravaHierarquiaAdmin(env); } catch (e) { out.fat = { erro: String(e.message || e).slice(0, 80) }; } }
  if (quer('sup')) { try { out.supervisores = await coletaSupervisores(env, forcar, u.searchParams.get('dia')); } catch (e) { out.supervisores = { erro: String(e.message || e).slice(0, 80) }; } }
  if (quer('tags')) {
    let ult = null; try { ult = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'tags_admin_carga'").first(); } catch (e) {}
    if (u.searchParams.get('tags') === '1' || (rel.h >= 6 && (!ult || ult.valor !== marca))) {
      try {
        const r = await cargaClientesFoco(env, true);
        out.tags = { ativos: r.ativos, gravados: r.gravados, completo: r.completo, paginas: r.paginas, erros: (r.erros || []).slice(0, 3) };
        if (r.completo) await env.DB.prepare("INSERT INTO config_flags (chave, valor) VALUES ('tags_admin_carga', ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor").bind(marca).run();
      } catch (e) { out.tags = { erro: String(e.message || e).slice(0, 80) }; }
    } else out.tags = 'ja_carregadas_neste_turno';
  }
  const A = await import('../_lib/arvore_ceven.js');
  if (quer('sup') && so !== 'noite') {
    const hora = `${rel.dia}:${rel.h}`;
    let ultMix = null; try { ultMix = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'ceven_admin_acessos_mix_hora'").first(); } catch (e) {}
    if (!ultMix || ultMix.valor !== hora) {
      try {
        out.acessos_mix = await A.gravaAcessosMixAdmin(env);
        if (out.acessos_mix && !out.acessos_mix.erro) {
          await env.DB.prepare("INSERT INTO config_flags (chave, valor) VALUES ('ceven_admin_acessos_mix_hora', ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor").bind(hora).run();
        }
      } catch (e) { out.acessos_mix = { erro: String(e.message || e).slice(0, 80) }; }
    }
  }
  if (so === 'mix_acessos') {
    try { out.acessos_mix = await A.gravaAcessosMixAdmin(env); } catch (e) { out.acessos_mix = { erro: String(e.message || e).slice(0, 80) }; }
  }
  if (quer('gps') && (u.searchParams.get('gps') === '1' || (rel.h >= 7 && rel.h <= 20))) { try { out.gps = await A.coletaGpsGerentes(env, rel.dia, 200000); } catch (e) { out.gps = { erro: String(e.message || e).slice(0, 80) }; } }
  if (quer('dev') && (u.searchParams.get('dev') === '1' || (rel.h >= 6 && rel.h <= 20))) { try { out.devolucoes = await A.coletaDevolucoesAdmin(env, rel.dia, Number(u.searchParams.get('max')) || 40, 200000); } catch (e) { out.devolucoes = { erro: String(e.message || e).slice(0, 80) }; } }
  // ROTA PLANEJADA (hoje a +7 dias) pelo roteiro do mes dos gerentes: rodizio a cada 15 min, 05h-20h (filial mais antiga primeiro) ou ?rota=1
  if (quer('rota') && (u.searchParams.get('rota') === '1' || (rel.h >= 5 && rel.h <= 20))) { try { out.rota = await A.coletaRotaPlanejada(env, rel.dia, 220000); } catch (e) { out.rota = { erro: String(e.message || e).slice(0, 80) }; } }
  // VARREDURA NOTURNA (Vitorio, 29/11/2026: "amanhecia com tudo populado, ajustado, auditado, inclusive as arvores... comecar a 01h, filial por filial, pelos acessos dos gerentes";
  //   "faz sentido... ter redundancia, uma segunda comparacao"). So com so=noite (worker 01h e 03h BRT). Arvore (quem e de quem), cascata do gerente e rota do dia de cada supervisor.
  //   Grava so o que mudou (upsert); nada le daqui sem conferencia contra Clube/GEROT.
  // 01/12/2026: CAMADA 1 DO MONITOR.IA (fato_visita): na noite grava ontem e hoje; ?so=fato&dia=AAAA-MM-DD (ou &de=&ate=) para preencher o historico
  if (so === 'fato' || so === 'noite') {
    const FV = await import('../_lib/fatos/fato_visita.js'), dias = [];
    const de = u.searchParams.get('de'), ate = u.searchParams.get('ate'), d1 = u.searchParams.get('dia');
    if (de && ate) { for (let d = new Date(de + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= ate && dias.length < 40; d = new Date(d.getTime() + 864e5)) dias.push(d.toISOString().slice(0, 10)); }
    else if (d1) dias.push(d1);
    else { dias.push(new Date(Date.parse(rel.dia + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10), rel.dia); }
    out.fato_visita = [];
    for (const d of dias) { try { out.fato_visita.push(await FV.gravaFatoVisita(env, d)); } catch (e) { out.fato_visita.push({ dia: d, erro: String(e.message || e).slice(0, 160) }); } }
  }
  if (so === 'poll') { const WP = await import('../_lib/whatsapp_poll.js'); out.poll = await WP.pollWhatsApp({ ...env, __pollPage: u.searchParams.get('page') || 1 }, u.origin, null, { ensaio: u.searchParams.get('ensaio') === '1' }); }   // 02/12/2026: plano B do webhook
  if (so === 'sorteio') { const EX = await import('../_lib/monitoria/experimento.js'); out.sorteio = await EX.sorteia(env.DB, u.searchParams.get('refaz') === '1'); }   // 01/12/2026: grupo de controle do MONITOR.IA
  if (so === 'prospects') { const AR = await import('../_lib/arvore_ceven.js'); out.prospects = await AR.coletaProspectsGerente(env, 200000); }   // 29/11: prospects pelo gerente (tambem na noite)
  if (so === 'planos') { const AR = await import('../_lib/arvore_ceven.js'); out.planos = await AR.coletaPlanosAcao(env, rel.dia, 90000); }   // 29/11: plano de acao (19h30 + noite)
  if (so === 'noite') {
    const AR = await import('../_lib/arvore_ceven.js'), t0 = Date.now();
    out.noite = {};
    try { out.noite.cascata = await AR.gravaCascatas(env, rel.dia, 60000); } catch (e) { out.noite.cascata = { erro: String(e.message || e).slice(0, 80) }; }
    try { out.noite.rotas = await AR.gravaRotasGerente(env, rel.dia, 150000); } catch (e) { out.noite.rotas = { erro: String(e.message || e).slice(0, 80) }; }
    try { out.noite.arvore = await AR.atualizaArvore(env); } catch (e) { out.noite.arvore = { erro: String(e.message || e).slice(0, 80) }; }   // depois da cascata: 11 logins juntos davam 429 em 6 filiais (29/11)
    try { out.noite.planos = await AR.coletaPlanosAcao(env, rel.dia, 60000); } catch (e) { out.noite.planos = { erro: String(e.message || e).slice(0, 80) }; }
    try { out.noite.acessos_mix = await AR.gravaAcessosMixAdmin(env); } catch (e) { out.noite.acessos_mix = { erro: String(e.message || e).slice(0, 80) }; }
    out.noite.ms = Date.now() - t0;
    try { await env.DB.prepare("INSERT OR REPLACE INTO config_flags (chave, valor) VALUES ('varredura_noite_ultima', ?)").bind(JSON.stringify({ em: out.em, ...out.noite }).slice(0, 1800)).run(); } catch (e) {}
  }
  return J(out);
}