// =========================================================================
// FICHA DO ARQUIVO: functions/api/frescor.js
// O QUE É: Frescor real das 3 fontes oficiais (Clube da Venda, CEVEN Partner API,
//   GEROT) via functions/_lib/fontes_dia.js. Zero varredura_central_rca.
// =========================================================================
import R from '../../public/regras.js';
import { statusFontes } from '../_lib/fontes_dia.js';

const CORS = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };

export async function onRequestGet({ env }) {
  if (!env.DB) return new Response(JSON.stringify({ erro: 'D1 indisponivel' }), { status: 503, headers: CORS });
  const dia = R.hojeSP();

  const [fontes, clRodada, cursors, gerotStatus, ultimaRodada] = await Promise.all([
    statusFontes(env.DB, dia),
    env.DB.prepare('SELECT lido_em, vendedores, checkins, justificativas, nao_sinc, falhas, duracao_s FROM clube_rodada WHERE dia = ? ORDER BY id DESC LIMIT 1').bind(dia).first().catch(() => null),
    env.DB.prepare('SELECT bloco, filial, ultimo_sync_em, status, linhas, duracao_ms, erro FROM ceven_api_cursor ORDER BY bloco').all().catch(() => ({ results: [] })),
    env.DB.prepare('SELECT mes, posicao, em FROM gerot_coleta_status ORDER BY id DESC LIMIT 1').first().catch(() => null),
    env.DB.prepare("SELECT valor, atualizado_em FROM config_flags WHERE chave = 'vigia_ultima'").first().catch(() => null),
  ]);

  return new Response(JSON.stringify({
    dia,
    limite_min: fontes.sla_min,
    fontes,
    clube_rodada: clRodada,
    partner_cursors: (cursors && cursors.results) || [],
    gerot_status: gerotStatus,
    vigia_ultima: ultimaRodada ? ultimaRodada.valor : null,
  }), { headers: CORS });
}
