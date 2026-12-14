// =========================================================================
// FICHA DO ARQUIVO: functions/api/brasileirao-lances.js
// O QUE É: Consulta todos os lances de auditoria no D1 para a tela /brasileirao
//          Aba "Lances do Dia — Auditoria Completa"
// =========================================================================

const CORS = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const resp = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: CORS });

function agoraSP() { return R.hojeSP(); }

// CHAVE DA REGRA DO REGULAMENTO (config/pontuacao_brasileirao.json -> pontos_por_lance) de cada lance. O gabarito casa por ESTA chave, nao por nome: o nome da API
// ('Pênalti', 'Impedimento', 'Defesa (Recorrência)') nao era igual ao do regulamento e 8 lances de 13/10/2026 (-21 pts) caiam em 'Outros (sem regra no gabarito)'.
function regraDoRegulamento(chave, nivel) {
  const c = String(chave || '').replace(/^[A-Z]{3}[|]/, '');
  const [t, sub] = c.split('|');
  if (t === 'pen') return sub === 'fechado' ? 'penalti_fechado' : 'penalti_estoque';
  if (t === 'def' || t === 'defesa') return 'defesa';
  if (t === 'imp' || t === 'impedimento') return 'impedimento';
  if (t === 'ver_dev') return 'ver_dev';
  if (t === 'golcontra_dev' || t === 'golcontra') return 'golcontra';
  if (t === 'ven10' || t === 'amarelo') return 'amarelo';
  if (t === 'vis10' || t === 'vis11' || t === 'visita10' || t === 'venda10') return 'visita10';
  if (t === 'hattrick') return 'gol_hattrick';
  if (t === 'pedido_rota') return 'pedido_rota';
  if (/^gol_/.test(t)) return t;
  if (nivel === 'penalti') return 'penalti_estoque';
  return t || null;
}
const REGRAS_PONTOS = {
  gol_campeao: { nome: 'Campeão da Rodada', pontos: 8, motivo: 'Bateu 100% da meta do mês' },
  gol_mp_tripla: { nome: '🌟 Tripla de Marca Própria', pontos: 10, motivo: '3 clientes no dia com R$ 50+ de Marca Própria cada' },
  gol_marca_propria: { nome: '⭐ Gol de Marca Própria', pontos: 8, motivo: 'Pedido com R$ 50 ou mais de Marca Própria (foco da empresa)' },
  gol_goleada: { nome: 'Goleada', pontos: 7, motivo: 'Volume excepcional de clientes positivados no dia' },
  gol_meta1t: { nome: 'Meta do 1º Tempo', pontos: 6, motivo: 'Bateu a meta do dia antes das 14h' },
  gol_inativo: { nome: 'Resgate de Inativo / Drible da Vaca', pontos: 6, motivo: 'Recuperou cliente parado >30d no varejo (AS: só >90d; Drible da Vaca >90d), sem a tag RECORRÊNCIA (com a tag o lance é a Defesa)' },
  gol_hattrick: { nome: 'Hat-Trick', pontos: 6, motivo: '3 pedidos seguidos em curto intervalo' },
  hattrick: { nome: 'Hat-Trick', pontos: 6, motivo: '3 pedidos seguidos em curto intervalo' },
  gol_super: { nome: 'Super Pedido', pontos: 5, motivo: 'Pedido de valor muito acima do padrão do vendedor' },
  gol_conversao: { nome: 'Máquina de Conversão', pontos: 5, motivo: 'Alto aproveitamento de visitas em vendas (>=50%)' },
  gol_relampago: { nome: 'Gol Relâmpago', pontos: 4, motivo: 'Pedido fechado logo no início do dia' },
  gol_acrescimos: { nome: 'Gol nos Acréscimos', pontos: 4, motivo: 'Pedido fechado no fim do expediente, sem desistir' },
  gol_mix: { nome: 'Dobrou o Mix', pontos: 4, motivo: 'Vendeu o dobro de SKUs do que costuma no cliente' },
  gol_quinzenas: { nome: 'Dobradinha das Quinzenas', pontos: 3, motivo: 'Comprou na 1ª e na 2ª quinzena do mês' },
  gol_acao: { nome: '⚡ Ação Especial', pontos: 3, motivo: 'Bloco de clientes da ação especial da semana (ex.: Goleada Relâmpago: 10 clientes que não tinham comprado no mês = +3)' },
  defesa: { nome: 'Defesa (Recorrência)', pontos: 3, motivo: 'Cliente recorrente positivado, mantendo a base ativa' },
  pedido_rota: { nome: 'Pedido Feito na Rota', pontos: 1, motivo: 'Pedido faturado/positivado em cliente da rota do dia com visita/check-in' },
  amarelo: { nome: 'Cartão Amarelo', pontos: -3, motivo: 'Rota ativa sem nenhum check-in até 10h' },
  ven10: { nome: 'Cartão Amarelo', pontos: -3, motivo: 'Rota ativa sem nenhum check-in até 10h' },
  golcontra: { nome: 'Gol Contra', pontos: -4, motivo: 'Devolução com motivo comercial: CLIENTE RECUSOU MERC.S/JUSTIF., CLIENTE SEM DINHEIRO, PEDIDO DUPLICADO, COND. PAGTO. DIF. DO NEGOCIADO, PRECO DIFERENTE DO NEGOCIADO ou REPR. EMITIU CODIGO\\QT ERRADA' },
  golcontra_dev: { nome: 'Gol Contra', pontos: -4, motivo: 'Devolução com motivo comercial: CLIENTE RECUSOU MERC.S/JUSTIF., CLIENTE SEM DINHEIRO, PEDIDO DUPLICADO, COND. PAGTO. DIF. DO NEGOCIADO, PRECO DIFERENTE DO NEGOCIADO ou REPR. EMITIU CODIGO\\QT ERRADA' },
  impedimento: { nome: 'Impedimento', pontos: -5, motivo: 'Check-in fora do local (GPS) ou às 00:00' },
  penalti_estoque: { nome: 'Pênalti (Estoque)', pontos: -6, motivo: 'Cliente sem visita há dias por falta de estoque' },
  penalti_fechado: { nome: 'Pênalti (Cliente Fechado)', pontos: -6, motivo: 'Cliente sem visita há dias por estar fechado' },
  penalti: { nome: 'Pênalti', pontos: -6, motivo: 'Justificativa de não-visita em cliente parado' },
  ver_dev: { nome: 'Cartão Vermelho (Devolução "Não Pediu")', pontos: -10, motivo: 'Devolução com o motivo CLIENTE NAO PEDIU' },
  ver_bonif: { nome: 'Cartão Vermelho (Bonificação Disfarçada)', pontos: -10, motivo: 'Pedido com 2+ itens e soma de valor R$0' },
  vis11: { nome: 'Cartão Vermelho (Abandono de Campo)', pontos: -10, motivo: 'Nenhuma visita feita até às 11h com rota ativa (regra de 06/10/2026)' },
  vis10: { nome: 'Cartão Vermelho (Abandono de Campo)', pontos: -10, motivo: 'Nenhuma visita feita até às 10h com rota ativa' },
  venda10: { nome: 'Cartão Vermelho (Sem Venda)', pontos: -10, motivo: 'Rota completa sem nenhuma venda até o fim do dia' },
  visita10: { nome: 'Expulsão (Sem Visita)', pontos: -10, motivo: 'Nenhuma visita registrada no dia inteiro' },
  vermelho: { nome: 'Cartão Vermelho', pontos: -10, motivo: 'Infração grave disciplinar de rota' }
};

import { lerQualif } from '../_lib/qualificacao_gol.js';
import { lerDiaFechado } from '../_lib/liga_fechamento.js';
// IMPEDIMENTO SEPARADO POR TIPO (Vitorio, 22/10/2026): GPS fora x check-in/check-out zerado. Mesmos -5 pontos; vale tambem para os dias ja fechados (so o nome).
function separaImpedimento(l) {
  if (!l || l.nivel !== 'impedimento') return l;
  const k = String(l.chave || '');
  if (/[|]gps[|]/.test(k)) return { ...l, pontos_nome: 'Impedimento — fora do local (GPS)', pontos_motivo: 'Check-out a mais de 500 m do cadastro do cliente' };
  if (/[|]visita0[|]/.test(k)) return { ...l, pontos_nome: 'Impedimento — check-in/check-out zerado (00:00)', pontos_motivo: 'Visita de 00:00: check-in e check-out sem permanência' };
  return l;
}
import { ocultosDaEquipe, lanceDeOculto } from '../_lib/equipe_ocultos.js';
import R from '../../public/regras.js'; // regras unicas (public/regras.js)
function achaPontuacao(chave, nivel) {
  const partes = String(chave || '').split('|');
  for (const p of partes) {
    if (REGRAS_PONTOS[p]) return REGRAS_PONTOS[p];
  }
  if (REGRAS_PONTOS[nivel]) return REGRAS_PONTOS[nivel];
  return { nome: nivel ? nivel.toUpperCase() : 'LANCE', pontos: 0, motivo: 'Lance auditado' };
}

// Multiplicadores oficiais da Champions (negativos continuam 1x; apenas pontos positivos e extras multiplicam)
const MULTIPLICADORES_DIA = {
  '2026-12-04': 2, // Sexta Maluca — Rodada 1
  '2026-12-14': 2, // Semana Final — Seg 14/12
  '2026-12-15': 2, // Semana Final — Ter 15/12
  '2026-12-16': 3, // Semana Final — Qua 16/12
  '2026-12-17': 4, // Semana Final — Qui 17/12
  '2026-12-18': 5, // Semana Final — Sex 18/12 Grande Final
};

export async function onRequestGet({ request, env }) {
  if (!env.DB) return resp({ erro: 'banco indisponivel' }, 503);
  const u = new URL(request.url);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('dia') || '') ? u.searchParams.get('dia') : agoraSP();
  const filial = (u.searchParams.get('filial') || '').toUpperCase();

  // DIA FECHADO (congelado as 19h30, ver _lib/liga_fechamento.js): devolve o que foi gravado no fechamento, sem recalcular. ?ao_vivo=1 ignora o congelamento (so o proprio fechamento usa).
  if (u.searchParams.get('ao_vivo') !== '1') {
    const f = await lerDiaFechado(env, dia, filial);
    if (f) { const oc = await ocultosDaEquipe(u.origin); const fl = f.lances.filter((l) => !lanceDeOculto(l, oc)).map(separaImpedimento); /* dia fechado: so o NOME do impedimento e separado; pontos congelados nao mudam */ const porNivel = {}; for (const l of fl) porNivel[l.nivel] = (porNivel[l.nivel] || 0) + 1; return resp({ dia, filial: filial || 'TODAS', total: fl.length, ocultos_fora: f.lances.length - fl.length, duplicados_removidos: 0, porNivel, lances: fl, fechado: true, fechado_em: f.cab.fechado_em, regras_versao: f.cab.regras_versao }); }
  }

  try {
    let query = `SELECT chave, filial, nivel, rca, vendedor, supervisor, cliente_id, cliente, motivo, dias_sem_compra, ultima_compra, tempo_visita, obs, hora_sp, baseline
                 FROM tv_lances WHERE dia = ? AND nivel != 'marker'`;
    const params = [dia];

    if (filial && filial !== 'TODAS' && /^[A-Z]{3}$/.test(filial)) {
      query += ` AND filial = ?`;
      params.push(filial);
    }

    query += ` ORDER BY hora_sp DESC LIMIT 8000`;

    const { results } = await env.DB.prepare(query).bind(...params).all();
    // Campeao da Rodada (gol_campeao) vale UMA vez por vendedor no mes: some do dia se a mesma chave ja apareceu em dia anterior.
    // LANCES RETIRADOS DA LIGA COM TRILHA (tabela lances_excluidos_liga: dia, chave, motivo, em): continuam no registro, nao pontuam. Auditavel.
    const excluidos = new Set();
    try {
      const { results: ex } = await env.DB.prepare('SELECT chave, motivo FROM lances_excluidos_liga WHERE dia = ?').bind(dia).all();
      for (const e of ex || []) if (e && e.motivo) excluidos.add(e.chave); // exclusao sempre tem motivo (trilha)
    } catch (e) { /* tabela ainda nao existe: nada excluido */ }
    const campeaoAntes = new Set();
    try {
      const { results: ant } = await env.DB.prepare("SELECT DISTINCT filial, chave FROM tv_lances WHERE chave LIKE '%gol_campeao|%' AND dia < ? AND dia >= ?").bind(dia, dia.slice(0, 7) + '-01').all();
      for (const a of ant || []) campeaoAntes.add(a.filial + '#' + a.chave);
    } catch (e) { /* sem historico: nao filtra */ }
    // Impedimento de GPS anterior a 05/10/2026 nao tem comprovacao (auditoria do GPS de check-out: ~metade dos
    // check-outs vinha com ponto-padrao/endereco da empresa e o lance antigo nao guarda distancia, entao nao da
    // para separar o legitimo). Fica no banco, mas nao conta na liga. Decisao do Vitorio: "quero tudo corrigido".
    const GPS_CONFIAVEL_DESDE = '2026-10-06';
    // Devolucao (cartao vermelho / gol contra) anterior a 06/10 tambem sai: sem cliente nem prova gravada, e a rotina que gerava parou em 29/09.
    // Devolucao: vale quando tem a PROVA gravada (nota, cliente, valor e motivo oficial em obs); sem prova nao conta, em qualquer dia.
    const GPS_ANTIGO = /(^|\|)imp\|gps\|/, DEVOLUCAO = /(^|\|)(ver_dev|golcontra_dev)\|/;
    const ocultos = await ocultosDaEquipe(u.origin);
    const lancesBrutos = (results || []).filter(l => {
      const ch = String(l.chave || '');
      if (lanceDeOculto(l, ocultos)) return false; // vendedor oculto na Gestao de Equipe (afastado, ferias, conta de teste) nao gera lance
      if (dia < GPS_CONFIAVEL_DESDE && GPS_ANTIGO.test(ch)) return false;
      if (excluidos.size && excluidos.has(ch.replace(/^[A-Z]{3}[|]/, ''))) return false;
      if (l.nivel === 'semanainvicta') return false; // aviso da Semana Invicta e so para a TV; o +3 do ranking vem da conta semanal do gerador, nunca desta linha
      if (/gol_campeao[|]/.test(ch) && campeaoAntes.has((l.filial || '') + '#' + ch)) return false;
      if (DEVOLUCAO.test(ch)) {
        const o = String(l.obs || '');
        if (!/motivo oficial/.test(o)) return false;
        if (/ [|] R[$] 0 [|] /.test(o)) return false; // bonificacao voltando (nota de R$ 0)
        if (/golcontra_dev/.test(ch) && !/SEM DINHEIRO|COND.{1,3}PAGTO|EMITIU COD|PEDIDO DUPLICADO|RECUSOU MERC|PRECO DIFERENTE/.test(o)) return false; // so motivo comercial
      }
      return true;
    });

    // Um mesmo lance pode estar gravado duas vezes: pela TV da matriz (filial MTZ, chave com prefixo
    // "SIG|") e pela TV de filial ou pelo cron (filial real, chave sem prefixo). Conta cada lance UMA
    // vez. Identidade = filial real + chave sem prefixo (a filial entra para nao juntar, por exemplo,
    // o lance de supervisor de filiais diferentes). Fica a linha da filial real, com a menor hora.
    const prefixo = (c) => { const m = /^([A-Z]{3})\|/.exec(String(c || '')); return m ? m[1] : null; };
    const grupos = new Map();
    for (const l of lancesBrutos) {
      const pre = prefixo(l.chave);
      const filialReal = (l.filial === 'MTZ' && pre) ? pre : (l.filial || pre || '');
      const canon = String(l.chave || '').replace(/^[A-Z]{3}\|/, '');
      const id = filialReal + '|' + canon;
      const g = grupos.get(id);
      if (!g) { grupos.set(id, { ...l, _real: l.filial !== 'MTZ' }); continue; }
      const menor = String(g.hora_sp || '') <= String(l.hora_sp || '') ? g.hora_sp : l.hora_sp;
      const base = (l.filial !== 'MTZ' && !g._real) ? { ...l, _real: true } : g;
      grupos.set(id, { ...base, hora_sp: menor });
    }
    // HAT-TRICK = UM POR VENDEDOR POR DIA (08/10/2026): o check-in sincronizado tarde faz o coletor achar outra trinca no mesmo dia (3o check-in com outra hora) e gravar outro lance;
    // vale so o PRIMEIRO registrado (Monica Saldanha/TSJ e Luciene/TSJ tinham 3 hat-tricks, +18 cada, no mesmo dia)
    { const horaDe = (g) => String(g.hora_sp || ''); const vistos = new Set();
      for (const [id, g] of [...grupos.entries()].sort((a, b) => horaDe(a[1]).localeCompare(horaDe(b[1])))) {
        const m = /(?:^|[|])gol_hattrick[|]([^|]+)[|]/.exec(String(g.chave || '')); if (!m) continue;
        const k = id.split('|')[0] + '|' + (g.rca != null ? g.rca : m[1]);
        if (vistos.has(k)) grupos.delete(id); else vistos.add(k);
      } }
    // 04/12/2026 (Vitorio: "Mantem so o vermelho se teve os dois"): se o vendedor tem vis11/vis10 no dia, remove ven10 do mesmo (filial, rca)
    { const temVermRota = new Set();
      for (const [id, g] of grupos.entries()) {
        const m = /(?:^|[|])vis1[01][|]([^|]+)/.exec(String(g.chave || ''));
        if (m) temVermRota.add(id.split('|')[0] + '|' + String(g.rca != null ? g.rca : m[1]));
      }
      if (temVermRota.size) {
        for (const [id, g] of [...grupos.entries()]) {
          const m = /(?:^|[|])ven10[|]([^|]+)/.exec(String(g.chave || ''));
          if (m && temVermRota.has(id.split('|')[0] + '|' + String(g.rca != null ? g.rca : m[1]))) grupos.delete(id);
        }
      }
    }
    const lancesRaw = [...grupos.values()].sort((a, b) => String(b.hora_sp || '').localeCompare(String(a.hora_sp || '')));
    const duplicadosRemovidos = lancesBrutos.length - lancesRaw.length;

    // NOME DO VENDEDOR (13/10/2026): 21 lances gravados entre 10h47 e 11h11 (coleta travada pelo CEVEN) ficaram sem o nome; a auditoria os reprovava e o fechamento
    // os retiraria. O RCA esta gravado: o nome e o supervisor vem da arvore do CEVEN (dado real, nunca inventado). Sem RCA na arvore, continua sem nome (e reprovado).
    const nomeArv = new Map();
    if (lancesRaw.some((l) => !String(l.vendedor || '').trim() && l.rca != null)) {
      try { const { results: av } = await env.DB.prepare('SELECT filial, rca, nome, sup_nome FROM arvore_supervisores').all(); for (const a of av || []) nomeArv.set(String(a.filial).toUpperCase() + '|' + a.rca, a); } catch (e) { /* sem arvore: fica sem nome */ }
    }
    const porNivel = {};
    const lances = lancesRaw.map(l => {
      if (!String(l.vendedor || '').trim() && l.rca != null) {
        const fr = (l.filial === 'MTZ' && prefixo(l.chave)) ? prefixo(l.chave) : String(l.filial || '').toUpperCase();
        const a = nomeArv.get(fr + '|' + l.rca);
        if (a && a.nome) l = { ...l, vendedor: a.nome, supervisor: l.supervisor || a.sup_nome || null };
      }
      porNivel[l.nivel] = (porNivel[l.nivel] || 0) + 1;
      const pont0 = achaPontuacao(l.chave, l.nivel);
      const q = lerQualif(l.obs); // gol qualificado: so existe em lance gravado de 05/10/2026 em diante
      let pont = q ? { ...pont0, pontos: pont0.pontos + q.extra, nome: pont0.nome + ' ' + q.nivel } : pont0;
      // Penalti vale -4 a partir de 06/10/2026 (Vitorio); os dias anteriores continuam -6 (nao se refaz o passado)
      if (dia >= '2026-10-06' && (l.nivel === 'penalti' || /^pen[|]/.test(String(l.chave || '').replace(/^[A-Z]{3}[|]/, '')))) pont = { ...pont, pontos: -4 };
      const multDia = MULTIPLICADORES_DIA[dia] || 1;
      const mult = multDia > 1 && pont.pontos > 0 ? multDia : 1;
      if (mult > 1) {
        const selo = dia === '2026-12-04'
          ? ' · 🔥 Sexta Maluca 04/12: pontuação positiva em dobro (2x)'
          : (dia === '2026-12-18'
            ? ' · 🏆 Grande Final 18/12: pontuação positiva em 5x'
            : ` · 🔥 Semana Final (${mult}x na Champions)`);
        pont = {
          ...pont,
          pontos: pont.pontos * mult,
          motivo: pont.motivo + selo
        };
      }
      return {
        hora: l.hora_sp,
        filial: (l.filial === 'MTZ' && prefixo(l.chave)) ? prefixo(l.chave) : (l.filial || (l.chave ? l.chave.split('|')[0] : '—')), // lance gravado pela tela da Matriz mostra a filial REAL do vendedor (chave TCA|...), nao 'MTZ'
        nivel: l.nivel,
        rca: l.rca,
        vendedor: l.vendedor,
        supervisor: l.supervisor || 'Direto ao gerente',
        cliente: l.cliente,
        cliente_id: l.cliente_id,
        ultima_compra: l.ultima_compra,
        tempo_visita: l.tempo_visita,
        motivo: l.motivo,
        dias_sem_compra: l.dias_sem_compra,
        obs: l.obs,
        chave: l.chave,
        pontos: pont.pontos,
        // IMPEDIMENTO SEPARADO POR TIPO (Vitorio, 22/10/2026: "manter a punicao, so separar os tipos; os gerentes pediram para apurar separado"). Mesmos -5 pontos.
        pontos_nome: l.nivel === 'impedimento' && /[|]gps[|]/.test(String(l.chave || '')) ? 'Impedimento — fora do local (GPS)' : l.nivel === 'impedimento' && /[|]visita0[|]/.test(String(l.chave || '')) ? 'Impedimento — check-in/check-out zerado (00:00)' : pont.nome,
        regra: regraDoRegulamento(l.chave, l.nivel),
        pontos_motivo: l.nivel === 'impedimento' && /[|]gps[|]/.test(String(l.chave || '')) ? 'Check-out a mais de 500 m do cadastro do cliente' : l.nivel === 'impedimento' && /[|]visita0[|]/.test(String(l.chave || '')) ? 'Visita de 00:00: check-in e check-out sem permanência' : pont.motivo,
        qualificacao: q ? q.nivel : null,
        extra_qualificacao: q ? q.extra * mult : 0,
        multiplicador: mult
      };
    });

    return resp({ dia, filial: filial || 'TODAS', dobro: (MULTIPLICADORES_DIA[dia] || 1) >= 2, multiplicador_dia: MULTIPLICADORES_DIA[dia] || 1, total: lances.length, duplicados_removidos: duplicadosRemovidos, porNivel, lances });
  } catch (e) {
    return resp({ erro: 'falha ao ler lances: ' + e.message }, 500);
  }
}
