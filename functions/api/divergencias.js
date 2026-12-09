// =========================================================================
// FICHA DO ARQUIVO
// O QUE É: LISTA VIVA de divergências de cadastro entre a PLANILHA (MOSTRA_DISPAROS), o BANCO (representantes) e o CEVEN, para o Vitório decidir
//          se cada divergência é VÁLIDA ou não. Somente leitura. Alimenta public/divergencias.html.
// REGRA DO VITÓRIO (05/10/2026): "essa é uma lista viva e sempre que tiver divergência eu preciso saber para olhar e ver se é válida ou não".
// SEÇÕES:  A) banco_fora_da_planilha  — vendedor ativo no banco/CEVEN que não está na planilha (com o movimento de hoje e a devolução do mês);
//          B) planilha_fora_do_banco  — vendedor da planilha que não está no banco (entra na varredura pela planilha, mas o cadastro precisa ser feito);
//          C) descobertos             — códigos achados pela varredura de descoberta (cron-descobre-codigos.js) com devolução no mês e fora de qualquer lista.
// NUNCA inventa: tudo vem do banco, da planilha e do que o CEVEN devolveu.
// =========================================================================
import { aplicaArvore } from '../_lib/arvore_ceven.js';
import { comCache } from '../_lib/cache_borda.js';
import R from '../../public/regras.js'; // regras unicas (public/regras.js)
import { CEVEN_APP_SECRET } from '../_lib/ceven_auth.js';
const cors = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const resp = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: cors });
const arred = (x) => Math.round((Number(x) || 0) * 100) / 100;

// LEITURA: o que os numeros dizem sobre a divergencia (para o Vitorio decidir se e valida). Nunca decide por ele: so sugere e mostra os sinais.
function leitura(x) {
  const sinais = [];
  const vende = x.fat_mes > 0 || x.pedidos_hoje > 0;
  const temMeta = x.meta_fat > 0 || x.meta_pos > 0;
  if (x.fat_mes > 0 && !(x.meta_fat > 0)) sinais.push('vendeu no mes mas SEM meta cadastrada');
  if (temMeta && !(x.rota_hoje > 0) && !vende) sinais.push('tem meta mas nao tem rota nem venda');
  if (x.dias_sem_acesso != null && x.dias_sem_acesso >= 7 && (vende || x.rota_hoje > 0)) sinais.push('sem abrir o app ha ' + x.dias_sem_acesso + ' dias, mas tem movimento');
  if (x.pedidos_hoje > 0 && !(x.rota_hoje > 0)) sinais.push('vende sem rota (televenda/loja?)');
  let tipo, texto;
  if (vende && x.rota_hoje > 0) { tipo = 'produzindo'; texto = 'Vendedor ativo e produzindo: provavelmente deve entrar na planilha.'; }
  else if (vende) { tipo = 'vende_sem_rota'; texto = 'Vende mas nao tem rota (televenda, loja ou conta de apoio): confirmar se e vendedor.'; }
  else if (x.rota_hoje > 0) { tipo = 'rota_sem_venda'; texto = 'Tem rota hoje e nenhuma venda: vendedor ativo parado ou novo.'; }
  else if (x.devolucao_mes > 0 || x.notas_devolucao_mes > 0) { tipo = 'so_devolucao'; texto = 'So devolucao no mes: provavel ex-vendedor ou conta de apoio.'; }
  else if (temMeta) { tipo = 'meta_sem_atividade'; texto = 'Tem meta mas nenhuma atividade: conferir se esta ativo.'; }
  else { tipo = 'sem_atividade'; texto = 'Sem rota, venda, meta ou devolucao: provavel conta inativa ou vaga (sem decisao necessaria).'; }
  return { tipo, texto, sinais };
}

async function semCache({ env, request }) {
  if (!env.DB) return resp({ erro: 'D1 não configurado' }, 503);
  const origin = new URL(request.url).origin;
  const dia = R.hojeSP();
  try {
    // PLANILHA
    const planilha = new Map(); // filial|codigo -> {nome, mostra, canal, supervisor}
    const porCodigoPlanilha = new Set();
    let planilhaOk = true;
    try {
      const mp = await (await fetch(`${origin}/api/tv-mostra?completo=1`, { signal: AbortSignal.timeout(8000) })).json();
      for (const [sg, lista] of Object.entries((mp && mp.filiais) || {})) for (const x of Array.isArray(lista) ? lista : []) {
        if (!x || x.rca == null) continue;
        planilha.set(String(sg).toUpperCase() + '|' + x.rca, { nome: x.nome, mostra: x.mostra, canal: x.canal, supervisor: x.supervisor });
        porCodigoPlanilha.add(String(x.rca));
      }
    } catch { planilhaOk = false; }

    // BANCO
    const { results: reps } = await env.DB.prepare(
      'SELECT r.codigo, r.nome, r.ativo, r.setor, r.versao_app, r.ultimo_acesso, r.dias_sem_acesso, UPPER(COALESCE(f.codigo, r.filial_id)) AS filial FROM representantes r LEFT JOIN filiais f ON r.filial_id = f.id'
    ).all();

    // MOVIMENTO DE HOJE + MÊS (Tri-Fonte: Clube + GEROT + Partner API, zero varredura_central_rca)
    const mes = dia.slice(0, 7);
    const [clMov, gerVend, partDev] = await Promise.all([
      env.DB.prepare('SELECT UPPER(filial) AS f, rca, COALESCE(ped_total, 0) AS ped, COALESCE(total_pedido, 0) AS dig, COALESCE(roteiros, 0) AS rota, COALESCE(visitas_rota, 0) AS vis FROM clube_venda_dia WHERE dia = ?').bind(dia).all().catch(() => ({ results: [] })),
      env.DB.prepare(`SELECT UPPER(filial) AS f, rca, SUM(COALESCE(json_extract(dados, '$."Meta (R$)"'), 0)) AS meta_fat, SUM(COALESCE(json_extract(dados, '$."Faturado líquido (R$)"'), 0)) AS fat_mes, SUM(COALESCE(json_extract(dados, '$."Carteira pendente (R$)"'), 0)) AS pendente, MAX(COALESCE(json_extract(dados, '$."Meta de positivação"'), 0)) AS meta_pos, MAX(COALESCE(json_extract(dados, '$."Positivação (filial + CNPJ)"'), 0)) AS pos_mes FROM gerot_vendedor_mes WHERE mes = ? GROUP BY UPPER(filial), rca`).bind(mes).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT UPPER(filial) AS f, vendedor_id AS rca, COUNT(*) AS notas, COALESCE(SUM(valor_total), 0) AS dev FROM ceven_api_devolucoes WHERE dia >= ? GROUP BY UPPER(filial), vendedor_id').bind(mes + '-01').all().catch(() => ({ results: [] })),
    ]);
    const movDe = new Map();
    const accMov = (f, rca) => {
      const k = `${f}|${String(rca)}`;
      let e = movDe.get(k);
      if (!e) { e = { ped: 0, dig: 0, rota: 0, vis: 0, meta_fat: 0, fat_mes: 0, pendente: 0, meta_pos: 0, pos_mes: 0, notas: 0, dev: 0 }; movDe.set(k, e); }
      return e;
    };
    for (const x of (clMov && clMov.results) || []) Object.assign(accMov(x.f, x.rca), { ped: x.ped, dig: x.dig, rota: x.rota, vis: x.vis });
    for (const x of (gerVend && gerVend.results) || []) Object.assign(accMov(x.f, x.rca), { meta_fat: x.meta_fat, fat_mes: x.fat_mes, pendente: x.pendente, meta_pos: x.meta_pos, pos_mes: x.pos_mes });
    for (const x of (partDev && partDev.results) || []) Object.assign(accMov(x.f, x.rca), { notas: x.notas, dev: x.dev });
    const getMov = (f, rca) => movDe.get(`${String(f || '').toUpperCase()}|${String(rca)}`) || {};

    const bancoSet = new Set();
    const bancoForaDaPlanilha = [];
    for (const r of reps || []) {
      const chave = r.filial + '|' + r.codigo;
      bancoSet.add(chave);
      if (!r.ativo || planilha.has(chave) || !planilhaOk) continue;
      const m = getMov(r.filial, r.codigo);
      bancoForaDaPlanilha.push({
        filial: r.filial, codigo: String(r.codigo), nome: r.nome || null,
        rota_hoje: Number(m.rota) || 0, visitas_hoje: Number(m.vis) || 0, pedidos_hoje: Number(m.ped) || 0, digitado_hoje: arred(m.dig),
        meta_fat: arred(m.meta_fat), fat_mes: arred(m.fat_mes), pendente: arred(m.pendente), meta_pos: Number(m.meta_pos) || 0, pos_mes: Number(m.pos_mes) || 0,
        notas_devolucao_mes: Number(m.notas) || 0, devolucao_mes: arred(m.dev),
        setor: r.setor || null, versao_app: r.versao_app || null, ultimo_acesso: r.ultimo_acesso || null, dias_sem_acesso: r.dias_sem_acesso == null ? null : Number(r.dias_sem_acesso),
        com_movimento: !!((Number(m.rota) || 0) > 0 || (Number(m.ped) || 0) > 0 || (Number(m.notas) || 0) > 0)
      });
    }
    for (const x of bancoForaDaPlanilha) x.leitura = leitura(x);
    bancoForaDaPlanilha.sort((a, b) => Number(b.com_movimento) - Number(a.com_movimento) || b.digitado_hoje - a.digitado_hoje || b.devolucao_mes - a.devolucao_mes);

    const planilhaForaDoBanco = [];
    for (const [chave, p] of planilha) {
      if (bancoSet.has(chave)) continue;
      const [filial, codigo] = chave.split('|');
      const m = getMov(filial, codigo);
      const it = { filial, codigo, nome: p.nome, canal: p.canal, mostra: p.mostra, supervisor: p.supervisor, rota_hoje: Number(m.rota) || 0, visitas_hoje: Number(m.vis) || 0, pedidos_hoje: Number(m.ped) || 0, digitado_hoje: arred(m.dig), meta_fat: arred(m.meta_fat), fat_mes: arred(m.fat_mes), meta_pos: Number(m.meta_pos) || 0, pos_mes: Number(m.pos_mes) || 0, notas_devolucao_mes: Number(m.notas) || 0, devolucao_mes: arred(m.dev), dias_sem_acesso: null };
      it.leitura = leitura(it);
      planilhaForaDoBanco.push(it);
    }

    // DESCOBERTOS
    let descobertos = [], cursor = null;
    try {
      const { results } = await env.DB.prepare(
        "SELECT filial, codigo, nome, meta_fat, fat_mes, meta_pos, notas_mes, devolucao_mes, rota_hoje, pedidos_hoje, dig_hoje, primeira_vez, atualizado_em, CASE WHEN primeira_vez >= datetime('now', '-3 days') THEN 1 ELSE 0 END AS nova FROM codigos_descobertos ORDER BY devolucao_mes DESC"
      ).all();
      descobertos = (results || []).map((d) => {
        const it = { ...d, devolucao_mes: arred(d.devolucao_mes), dig_hoje: arred(d.dig_hoje), meta_fat: arred(d.meta_fat), fat_mes: arred(d.fat_mes), meta_pos: Number(d.meta_pos) || 0, nova: !!d.nova, notas_devolucao_mes: d.notas_mes, digitado_hoje: arred(d.dig_hoje) };
        const nm = String(d.nome || '').toUpperCase();
        if (String(d.codigo) === '2' || /VENDAS? EMPRESA/.test(nm)) it.leitura = { tipo: 'conta_interna', texto: 'Conta interna da empresa (venda empresa): não é vendedor, sem decisão necessária.', sinais: [] };
        else if (/^VAGO/.test(nm)) it.leitura = { tipo: 'vaga', texto: 'Vaga em aberto: rota sem vendedor.', sinais: [] };
        else it.leitura = leitura(it);
        return it;
      });
      cursor = await env.DB.prepare('SELECT pos, ciclo, ciclo_inicio, ciclo_fim FROM descoberta_cursor WHERE id = 1').first();
    } catch { /* tabela ainda não existe: a varredura de descoberta ainda não rodou */ }

    // ÁRVORE VIVA DO CEVEN x GESTÃO (Vitório, 06/10/2026: "coloca aqui as divergências"): vendedores novos que entraram sozinhos, supervisor que o CEVEN trocou e
    // vendedores que só a Gestão tem (fora da cascata do CEVEN). Somente leitura; quem decide mostra / não mostra é a Gestão de Equipe.
    const arvore = { disponivel: false, atualizado_em: null, novos: [], supervisor_mudou: [], so_gestao: [] };
    const decisao = { nao_mostra: [], fora_da_gestao: [], sem_canal: [], canal_divergente: [] };
    const comNumeros = (it, codigo) => { const m = getMov(it.filial, codigo); return { ...it, rota_hoje: Number(m.rota) || 0, visitas_hoje: Number(m.vis) || 0, pedidos_hoje: Number(m.ped) || 0, digitado_hoje: arred(m.dig), meta_fat: arred(m.meta_fat), fat_mes: arred(m.fat_mes), pendente: arred(m.pendente), meta_pos: Number(m.meta_pos) || 0, pos_mes: Number(m.pos_mes) || 0, notas_devolucao_mes: Number(m.notas) || 0, devolucao_mes: arred(m.dev) }; };
    try {
      const row = await env.DB.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first();
      const base = JSON.parse(row.conteudo_json);
      const cop = JSON.parse(JSON.stringify(base));
      await aplicaArvore(env, cop);
      const { results: ar } = await env.DB.prepare('SELECT filial, rca FROM arvore_supervisores').all();
      if (ar && ar.length) {
        arvore.disponivel = true;
        arvore.atualizado_em = cop.arvore_viva && cop.arvore_viva.atualizado_em;
        const naArv = new Set(ar.map((r) => r.filial + '|' + r.rca));
        for (const k of Object.keys(cop.filiais)) {
          const sig = k.split('_')[0].toUpperCase();
          for (const v of cop.filiais[k] || []) {
            if (v.auto_arvore) arvore.novos.push({ filial: sig, codigo: v.rca, nome: v.nome, supervisor: v.supervisor, canal: v.canal || '', gerente: v.gerente || '', grupo: v.grupo || '', mostra: v.mostra !== false });
            else if (v.supervisor_gestao != null) arvore.supervisor_mudou.push({ filial: sig, codigo: v.rca, nome: v.nome, supervisor_gestao: v.supervisor_gestao, supervisor_ceven: v.supervisor, mostra: v.mostra !== false });
          }
        }
        for (const k of Object.keys(base.filiais || {})) {
          const sig = k.split('_')[0].toUpperCase();
          for (const v of base.filiais[k] || []) if (v.mostra === false) decisao.nao_mostra.push(Object.assign(comNumeros({ filial: sig, codigo: String(v.rca), nome: v.nome, supervisor: v.supervisor || '', canal: v.canal || '', motivo: v.motivo || '', no_ceven: naArv.has(sig + '|' + v.rca) }, v.rca), {}));
        }
        // CANAL: o do CEVEN vale (area_atuacao). Vendedor que o CEVEN nao classifica (sem canal) e quem teve o canal trocado em relacao a Gestao aparecem aqui para o Vitório (22/09/2026: sem classificacao fica fora de Varejo e AS)
        for (const k of Object.keys(cop.filiais)) {
          const sig2 = k.split('_')[0].toUpperCase();
          for (const v of cop.filiais[k] || []) {
            if (!v || v.rca == null) continue;
            if (v.canal_gestao !== undefined) decisao.canal_divergente.push(comNumeros({ filial: sig2, codigo: String(v.rca), nome: v.nome, supervisor: v.supervisor || '', canal_gestao: v.canal_gestao || '(vazio)', canal_ceven: v.canal, mostra: v.mostra !== false }, v.rca));
            if (v.mostra !== false && !String(v.canal || '').trim()) { const it = comNumeros({ filial: sig2, codigo: String(v.rca), nome: v.nome, supervisor: v.supervisor || '', canal: '', motivo: 'CEVEN sem canal (sem classificação)' }, v.rca); it.leitura = leitura(it); decisao.sem_canal.push(it); }
          }
        }
        decisao.canal_divergente.sort((a, b) => Number(b.mostra) - Number(a.mostra) || a.filial.localeCompare(b.filial));
        for (const x of decisao.nao_mostra) x.leitura = leitura(x);
        for (const x of arvore.novos) decisao.fora_da_gestao.push(comNumeros({ ...x }, x.codigo));
        for (const x of decisao.fora_da_gestao) x.leitura = leitura(x);
        const ord = (a, b) => (b.fat_mes + b.digitado_hoje) - (a.fat_mes + a.digitado_hoje) || (b.meta_fat - a.meta_fat);
        decisao.nao_mostra.sort(ord); decisao.fora_da_gestao.sort(ord);
        for (const k of Object.keys(base.filiais || {})) {
          const sig = k.split('_')[0].toUpperCase();
          for (const v of base.filiais[k] || []) if (!naArv.has(sig + '|' + v.rca)) arvore.so_gestao.push({ filial: sig, codigo: v.rca, nome: v.nome, supervisor: v.supervisor || '', canal: v.canal || '', mostra: v.mostra !== false, motivo: v.motivo || '' });
        }
      }
    } catch { /* sem arvore: a secao some */ }

    // CANAL REAL NO CEVEN (area_atuacao), ao vivo, para cada linha da decisao (Vitório, 06/10/2026: o CEVEN diz SUP e a Gestão dizia VJ). Guardado 6 h.
    try {
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS canal_ceven (filial TEXT NOT NULL, rca TEXT NOT NULL, canal TEXT, em INTEGER, PRIMARY KEY (filial, rca))').run();
      const linhas = [...decisao.nao_mostra, ...decisao.fora_da_gestao];
      const { results: cache } = await env.DB.prepare('SELECT filial, rca, canal, em FROM canal_ceven').all();
      const mapa = new Map((cache || []).map((c) => [c.filial + '|' + c.rca, c]));
      const velhas = linhas.filter((l) => { const c = mapa.get(l.filial + '|' + l.codigo); return !c || Date.now() - c.em > 6 * 3600e3; }).slice(0, 20); // limite de chamadas por requisicao: completa nas proximas atualizacoes da tela
      const CEVEN_BASE = 'https://ceven.drivetriunfante-locomotiva.com.br';
      for (let i = 0; i < velhas.length; i += 12) {
        await Promise.all(velhas.slice(i, i + 12).map(async (l) => {
          try {
            const x = await fetch(CEVEN_BASE + '/api/filiais/' + l.filial.toLowerCase() + '1/representante/' + l.codigo, { headers: { 'User-Agent': 'Mozilla/5.0', 'X-App-Secret': CEVEN_APP_SECRET }, signal: AbortSignal.timeout(6000) });
            if (!x.ok) return;   // 09/12/2026: recusa/limite do CEVEN gravava canal em branco por cima (204 vendedores sem canal; AS aparecendo no Varejo)
            let canal = '';
            try { const j = await x.json(); canal = String(j.area_atuacao || '').toUpperCase(); } catch { /* corpo vazio: o CEVEN nao tem cadastro desse codigo */ }
            mapa.set(l.filial + '|' + l.codigo, { canal, em: Date.now() });
            await env.DB.prepare('INSERT OR REPLACE INTO canal_ceven (filial, rca, canal, em) VALUES (?,?,?,?)').bind(l.filial, String(l.codigo), canal, Date.now()).run();
          } catch { /* sem resposta: fica sem canal do CEVEN */ }
        }));
      }
      for (const l of linhas) {
        const c = mapa.get(l.filial + '|' + l.codigo);
        l.canal_ceven = c && c.canal ? c.canal : null;
        if (['SUP', 'GER', 'GERENTE'].includes(l.canal_ceven)) l.leitura = { tipo: 'nao_vendedor', texto: 'O CEVEN classifica como ' + l.canal_ceven + ' (supervisão/gerência), não vendedor de campo.', sinais: [] };
      }
    } catch { /* sem canal do CEVEN: a coluna mostra "—" */ }

    return resp({
      gerado_em: new Date().toISOString(), dia, planilha_lida: planilhaOk, arvore, decisao,
      resumo: {
        banco_fora_da_planilha: bancoForaDaPlanilha.length,
        banco_fora_da_planilha_com_movimento: bancoForaDaPlanilha.filter((x) => x.com_movimento).length,
        banco_fora_produzindo: bancoForaDaPlanilha.filter((x) => x.leitura.tipo === 'produzindo').length,
        banco_fora_sem_atividade: bancoForaDaPlanilha.filter((x) => x.leitura.tipo === 'sem_atividade').length,
        faturado_mes_fora_da_planilha: arred(bancoForaDaPlanilha.reduce((s2, x) => s2 + x.fat_mes, 0)),
        planilha_fora_do_banco: planilhaForaDoBanco.length,
        codigos_descobertos: descobertos.length,
        codigos_descobertos_novos: descobertos.filter((d) => d.nova).length,
        devolucao_descoberta_mes: arred(descobertos.reduce((s, d) => s + d.devolucao_mes, 0))
      },
      varredura_descoberta: cursor || { pos: 0, ciclo: 0, aviso: 'ainda não rodou' },
      banco_fora_da_planilha: bancoForaDaPlanilha,
      planilha_fora_do_banco: planilhaForaDoBanco,
      descobertos
    });
  } catch (e) {
    return resp({ erro: String(e).slice(0, 300) }, 500);
  }
}

// CACHE (25/10/2026, custo Cloudflare): varias TVs/telas = 1 consulta ao CEVEN a cada 5 min. ?fresco=1 ignora o cache.
export const onRequestGet = (ctx) => comCache(ctx, 300, semCache);
