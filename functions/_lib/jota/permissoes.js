// =========================================================================
// FICHA: functions/_lib/jota/permissoes.js  (28/11/2026)
// PERMISSÕES POR ASSUNTO no JOTA (Vitorio: "painel completo de liberação... vendedor X, vai que eu não quero liberar cortes";
//   "quem vê margem é só diretoria e gerência").
// - ASSUNTOS: catálogo do que pode ser liberado/bloqueado, com o padrão por papel.
// - Exceção por pessoa: bot_contatos.escopo_json = { liberados: ['cortes'], bloqueados: ['liga'], ... }.
// - permissao(c, texto) -> { ok, assunto } ; o bot.js responde "não liberado" quando ok = false.
// Ordem: bloqueio pessoal > liberação pessoal > padrão do papel.
// =========================================================================
const GERENCIA = ['ceo', 'diretoria', 'gerente', 'grupo'];
const TODOS = ['ceo', 'diretoria', 'gerente', 'grupo', 'supervisor', 'vendedor'];

export const ASSUNTOS = [
  { id: 'margem', nome: 'Margem, DRE e rentabilidade', re: /MARGE(M|NS)|\bMC\b|\bDRE\b|RENTABILIDADE|LUCRO|CMV/, padrao: GERENCIA },
  { id: 'cortes', nome: 'Cortes (o que cortou e por quê)', re: /\bCORTES?\b|CORTOU|CORTAD/, padrao: TODOS },
  { id: 'devolucoes', nome: 'Devoluções', re: /DEVOLU/, padrao: TODOS },
  { id: 'liga', nome: 'Liga / Champions (ranking e lances)', re: /\bLIGA\b|CHAMPION|CHANPION|\bLANCES?\b|RANKING|PONTUAC/, padrao: TODOS },
  { id: 'carteira', nome: 'Carteira, bloqueados e a faturar', re: /CARTEIRA|BLOQUEAD|A FATURAR|PENDENTES?\b/, padrao: TODOS },
  { id: 'prospects', nome: 'Prospecção (clientes novos)', re: /PROSPEC|CLIENTES? NOVOS?/, padrao: TODOS },
  { id: 'mix', nome: '+MIX / o que oferecer', re: /\+ ?MIX|\bMIX\b|OFERECER/, padrao: TODOS },
  { id: 'industrias', nome: 'Indústrias e metas por indústria', re: /INDUSTRI|FORNECEDOR/, padrao: TODOS },
  { id: 'rota', nome: 'Rota, visitas e check-in', re: /\bROTA\b|ROTEIRO|VISITA|CHECK.?IN|ZERAD/, padrao: TODOS },
  { id: 'estoque', nome: 'Estoque e validade (FEFO)', re: /ESTOQUE|FEFO|RUPTURA|VALIDADE/, padrao: TODOS },
  { id: 'campanhas', nome: 'Campanhas, combos e TAGs', re: /CAMPANHA|COMBO|\bTAGS?\b|PROMOC/, padrao: TODOS },
  { id: 'premiacao', nome: 'Premiação / RV (vai para o app do CEVEN)', re: /COMISS|PREMIACAO|\bRV\b|REMUNERA/, padrao: TODOS },
];

function esc(c) { try { return c && c.escopo_json ? JSON.parse(c.escopo_json) || {} : {}; } catch { return {}; } }
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

/** Estado de cada assunto para uma pessoa: { id: { liberado, origem: 'papel'|'pessoal' } } */
export function estadoPermissoes(c) {
  const e = esc(c), lib = new Set(e.liberados || []), blq = new Set(e.bloqueados || []), papel = String((c && c.papel) || '').toLowerCase();
  const o = {};
  for (const a of ASSUNTOS) {
    if (blq.has(a.id)) o[a.id] = { liberado: false, origem: 'pessoal' };
    else if (lib.has(a.id)) o[a.id] = { liberado: true, origem: 'pessoal' };
    else o[a.id] = { liberado: a.padrao.includes(papel), origem: 'papel' };
  }
  return o;
}

/** A pergunta toca algum assunto não liberado para esta pessoa? */
export function permissao(c, texto) {
  if (!c) return { ok: true };
  const papel = String(c.papel || '').toLowerCase();
  if (papel === 'industria') return { ok: true };   // o JOTA Industria tem escopo proprio (industria_exec.js)
  const t = sem(texto), st = estadoPermissoes(c);
  for (const a of ASSUNTOS) if (a.re.test(t) && st[a.id] && !st[a.id].liberado) return { ok: false, assunto: a };
  return { ok: true };
}

export function msgNaoLiberado(a) {
  const quem = a.id === 'margem' ? ' (restrita à diretoria e à gerência)' : ' (restrita no seu acesso)';
  return `🔒 *${a.nome}*: informação${quem}.\n\nSe precisar, fale com o seu gestor. Para o resto, é só perguntar (ou mande *menu*).`;
}
