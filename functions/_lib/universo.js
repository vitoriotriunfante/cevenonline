// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/universo.js  (Central JOTA, 11/12/2026 — plano docs/CENTRAL_JOTA_PLANO_ESPECIALISTAS.md §1)
// FINALIDADE: UMA regra de contagem de pessoas para todas as telas ("de onde vem cada número"). Antes cada tela contava um grupo
//   diferente (651 / 655 / 416 / 388 vendedores; 61 / 67 / 85 supervisores) e nenhuma dizia qual.
// DEFINIÇÕES (aprovadas pelo Vitório em 11/12/2026):
//   cadastrado  = RCA na Gestão de Equipe (config_equipe_soberana), inclui vago e oculto
//   ativo       = RCA com venda/atividade no mês (analise_vendedor_mes.ativo = 1, base GEROT); quem é ativo e não está na Gestão
//                 entra marcado "fora da Gestão" (número é número)
//   na_champions= ativo e cadastrado com mostra SIM
//   supervisor  = filial|código de supervisor da árvore do CEVEN (arvore_supervisores) com pelo menos um vendedor cadastrado
// Cadastro vivo: a Gestão muda sempre (CEVEN, GEROT, decisões em Pessoas); o universo é recalculado e guardado 30 min em config_flags.
// =========================================================================
import { NAO_SUPERVISORES, normNome } from './nao_supervisores.js';
// supervisor ficticio da arvore do CEVEN: 'GERENTE XXX' (vendedor ligado direto ao gerente) e 'VENDA EMPRESA (INTERNO)'
const FICTICIO = /^(GERENTE|VENDA EMPRESA)/i;
const lista = (v) => (Array.isArray(v) ? v : Object.values(v || {}).flat());
const mesSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);

export async function calculaUniverso(env, mes = mesSP()) {
  const eq = await env.DB.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first();
  const E = eq ? JSON.parse(eq.conteudo_json) : { filiais: {} };
  const cad = new Map();
  for (const f of Object.keys(E.filiais || {})) for (const v of lista(E.filiais[f])) cad.set(f + '|' + String(v.rca), { mostra: v.mostra !== false, sup: String(v.sup_cod || '') });
  let ativos = [];
  try { ativos = (await env.DB.prepare('SELECT filial, rca FROM analise_vendedor_mes WHERE mes = ? AND ativo = 1').bind(mes).all()).results || []; } catch (e) {}
  // mes sem linha ainda (virada do mes): usa o anterior e avisa
  let mesUsado = mes;
  if (!ativos.length) { const d = new Date(mes + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); mesUsado = d.toISOString().slice(0, 7);
    try { ativos = (await env.DB.prepare('SELECT filial, rca FROM analise_vendedor_mes WHERE mes = ? AND ativo = 1').bind(mesUsado).all()).results || []; } catch (e) {} }
  const at = new Set(ativos.map((a) => a.filial + '|' + String(a.rca)));
  let foraGestao = 0, champions = 0; for (const k of at) { const c = cad.get(k); if (!c) foraGestao++; else if (c.mostra) champions++; }
  let arv = [];
  try { arv = (await env.DB.prepare("SELECT replace(filial, '1', '') filial, rca, sup_id, sup_nome FROM arvore_supervisores WHERE sup_id IS NOT NULL AND sup_id <> ''").all()).results || []; } catch (e) {}
  // fictício (GERENTE XXX, VENDA EMPRESA, NAO_SUPERVISORES) sai pelo ID: o mesmo sup_id aparece em outras linhas com nome vazio/diferente
  const fict = new Set(arv.filter((a) => FICTICIO.test(String(a.sup_nome || '').trim()) || NAO_SUPERVISORES.some((x) => x.filial === a.filial && x.nome === normNome(a.sup_nome))).map((a) => a.filial + '|' + String(a.sup_id)));
  // supervisor de hoje = tem ao menos 1 vendedor ATIVO no mes (a arvore guarda ligacoes antigas)
  const sups = new Set(); for (const a of arv) { const k = a.filial + '|' + String(a.sup_id); if (!fict.has(k) && at.has(a.filial + '|' + String(a.rca))) sups.add(k); }
  const porFilial = {};
  for (const k of cad.keys()) { const f = k.split('|')[0]; (porFilial[f] = porFilial[f] || { cadastrados: 0, ativos: 0, champions: 0, supervisores: 0 }).cadastrados++; }
  for (const k of at) { const f = k.split('|')[0], c = cad.get(k); const o = (porFilial[f] = porFilial[f] || { cadastrados: 0, ativos: 0, champions: 0, supervisores: 0 }); o.ativos++; if (c && c.mostra) o.champions++; }
  for (const s of sups) { const f = s.split('|')[0]; if (porFilial[f]) porFilial[f].supervisores++; }
  const u = { mes: mesUsado, calculado_em: new Date().toISOString(),
    vendedores: { cadastrados: cad.size, ativos: at.size, fora_da_gestao: foraGestao, na_champions: champions },
    supervisores: sups.size, por_filial: porFilial };
  u.legenda = `${u.vendedores.ativos} ativos de ${u.vendedores.cadastrados} cadastrados · ${u.vendedores.na_champions} na Champions`
    + (foraGestao ? ` · ${foraGestao} ativos fora da Gestão` : '') + ` · ${u.supervisores} supervisores`;
  u.definicoes = { cadastrado: 'vendedor na Gestão de Equipe (inclui vago e oculto)', ativo: 'com venda ou atividade no mês (GEROT)',
    na_champions: 'ativo com "aparece" SIM', supervisor: 'código de supervisor da árvore do CEVEN com ao menos um vendedor (sem os fictícios "GERENTE XXX" e "VENDA EMPRESA" e sem os 3 decididos como não-supervisores)' };
  return u;
}

// lê do cache (30 min); recalcula quando vencido. Uma linha de config_flags.
export async function universo(env, { fresco = false } = {}) {
  if (!fresco) { try { const c = await env.DB.prepare("SELECT valor FROM config_flags WHERE chave = 'cache_universo'").first();
    if (c) { const u = JSON.parse(c.valor); if (Date.now() - Date.parse(u.calculado_em) < 30 * 60e3) return u; } } catch (e) {} }
  const u = await calculaUniverso(env);
  try { await env.DB.prepare("INSERT INTO config_flags (chave, valor) VALUES ('cache_universo', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").bind(JSON.stringify(u)).run(); } catch (e) {}
  return u;
}
